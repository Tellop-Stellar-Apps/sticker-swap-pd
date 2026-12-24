//! The shared album, its pile and its swaps. Wallets here are `G...` addresses,
//! as on the test network, because a record's length depends on that.
extern crate std;

use std::{vec, vec::Vec as List};

use super::*;
use soroban_sdk::{
    testutils::{
        storage::Persistent as _, AuthorizedFunction, AuthorizedInvocation, Deployer as _,
        EnvTestConfig, Events as _, Ledger as _, MockAuthInvoke,
    },
    xdr::{self, WriteXdr as _},
    Event as _, IntoVal, InvokeError, Symbol, TryFromVal, Val,
};

const HOUR: u64 = 3_600;
const HOURS: u32 = 24;
/// The test network's own numbers on 2026-12-24.
const NOW: u64 = 1_798_100_000;
const LEDGER: u32 = 6_415_122;

/// A test environment with the test network's clock and lives, that writes no snapshot files.
fn new_env() -> Env {
    let e = Env::new_with_config(EnvTestConfig {
        capture_snapshot_at_drop: false,
    });
    e.ledger().with_mut(|ledger| {
        ledger.timestamp = NOW;
        ledger.sequence_number = LEDGER;
        ledger.max_entry_ttl = 180 * DAY;
        ledger.min_persistent_entry_ttl = 7 * DAY;
        ledger.min_temp_entry_ttl = DAY;
    });
    e
}

struct Club {
    e: Env,
    album: StickerAlbumClient<'static>,
}

/// A published contract whose wallets 1 to `started` have opened their albums, in
/// that order. The contract is registered before the signatures are mocked: a
/// constructor that asked for one fails here, as at publish.
fn club_with(hours_between: u32, started: u8) -> Club {
    let e = new_env();
    let id = e.register(
        StickerAlbum,
        StickerAlbumArgs::__constructor(&hours_between),
    );
    e.mock_all_auths();
    let club = Club {
        album: StickerAlbumClient::new(&e, &id),
        e,
    };
    for wallet in 1..=started {
        club.album.start(&club.wallet(wallet));
    }
    club
}

/// Wallet 1 holds one each of kinds 0 to 3, wallet 2 of 4 to 7, wallet 3 of 8 to
/// 11, wallet 4 of 0 to 3 again, and so on.
fn club(started: u8) -> Club {
    club_with(HOURS, started)
}

fn account_id(fill: u8) -> xdr::AccountId {
    let key = xdr::Uint256([fill; 32]);
    xdr::AccountId(xdr::PublicKey::PublicKeyTypeEd25519(key))
}

/// Everything that anyone can read.
#[derive(Clone, Debug, Eq, PartialEq)]
struct Reading {
    taken: u32,
    next: List<u32>,
    swaps: List<Swap>,
    albums: List<Option<Album>>,
}

impl Club {
    fn wallet(&self, fill: u8) -> Address {
        let address = xdr::ScVal::Address(xdr::ScAddress::Account(account_id(fill)));
        Address::try_from_val(&self.e, &address).unwrap()
    }
    /// The wallet `fill` sends the call.
    fn as_sender<T>(&self, fill: u8, call: impl FnOnce(&Address) -> T) -> T {
        self.e.host().set_source_account(account_id(fill)).unwrap();
        call(&self.wallet(fill))
    }
    fn wait(&self, seconds: u64) {
        self.e.ledger().with_mut(|ledger| {
            ledger.timestamp += seconds;
        });
    }
    fn of(&self, wallet: u8) -> Album {
        self.album.album_of(&self.wallet(wallet)).unwrap()
    }
    fn counts(&self, wallet: u8) -> List<u32> {
        self.of(wallet).counts.iter().collect()
    }
    /// The numbers of the wallet's own open swaps, and of everybody's.
    fn open_of(&self, wallet: u8) -> List<u32> {
        numbers(&self.of(wallet).open_swaps)
    }
    fn open(&self) -> List<u32> {
        numbers(&self.album.swaps())
    }
    fn all_of(&self, wallets: core::ops::RangeInclusive<u8>) -> Reading {
        let pile = self.album.pile();
        Reading {
            taken: pile.taken,
            next: pile.next.iter().collect(),
            swaps: self.album.swaps().iter().collect(),
            albums: wallets
                .map(|wallet| self.album.album_of(&self.wallet(wallet)))
                .collect(),
        }
    }
    fn offer(&self, wallet: u8, give: u32, want: u32) -> u32 {
        self.album.offer_swap(&self.wallet(wallet), &give, &want)
    }
    fn try_start(&self, wallet: u8) -> Answer {
        refused(self.album.try_start(&self.wallet(wallet)))
    }
    fn try_take(&self, wallet: u8) -> Answer {
        refused(self.album.try_take_next(&self.wallet(wallet)))
    }
    fn try_offer(&self, wallet: u8, give: u32, want: u32) -> Answer {
        let wallet = self.wallet(wallet);
        refused(self.album.try_offer_swap(&wallet, &give, &want))
    }
    fn try_accept(&self, wallet: u8, number: u32, give: u32, get: u32) -> Answer {
        let wallet = self.wallet(wallet);
        refused(self.album.try_accept_swap(&wallet, &number, &give, &get))
    }
    fn try_cancel(&self, wallet: u8, number: u32) -> Answer {
        refused(self.album.try_cancel_swap(&self.wallet(wallet), &number))
    }
}

fn numbers(swaps: &Vec<Swap>) -> List<u32> {
    swaps.iter().map(|swap| swap.number).collect()
}

/// Why a call was refused: the contract's own number, or somebody did not sign.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
enum Refused {
    Numbered(Error),
    NotSigned,
}

type Answer = Result<(), Refused>;

fn refused<T: core::fmt::Debug, C: core::fmt::Debug>(
    answer: Result<Result<T, C>, Result<Error, InvokeError>>,
) -> Answer {
    match answer {
        Ok(_) => Ok(()),
        Err(Ok(error)) => Err(Refused::Numbered(error)),
        Err(Err(_)) => Err(Refused::NotSigned),
    }
}

fn no(error: Error) -> Answer {
    Err(Refused::Numbered(error))
}

// ---- The pile ----

#[test]
fn a_new_album_gets_the_next_four_of_the_one_pile() {
    let c = club(0);
    assert_eq!(c.album.album_of(&c.wallet(1)), None);
    assert_eq!(
        c.album.pile(),
        Pile {
            taken: 0,
            next: Vec::from_array(&c.e, [0, 1, 2, 3, 4, 5]),
            hours_between: HOURS,
            now: NOW,
        }
    );
    let kinds = |list: Vec<u32>| list.iter().collect::<List<_>>();
    assert_eq!(kinds(c.album.start(&c.wallet(1))), vec![0, 1, 2, 3]);
    assert_eq!(kinds(c.album.start(&c.wallet(2))), vec![4, 5, 6, 7]);
    assert_eq!(kinds(c.album.pile().next), vec![8, 9, 10, 11, 0, 1]);
    assert_eq!(
        c.of(2),
        Album {
            counts: Vec::from_array(&c.e, [0, 0, 0, 0, 1, 1, 1, 1, 0, 0, 0, 0]),
            newest: 7,
            next_take: NOW + 24 * HOUR,
            open_swaps: Vec::new(&c.e),
        }
    );
    // Only once, also after the wait.
    let before = c.all_of(1..=2);
    assert_eq!(c.try_start(1), no(Error::AlreadyStarted));
    c.wait(24 * HOUR);
    assert_eq!(c.try_start(1), no(Error::AlreadyStarted));
    assert_eq!(c.all_of(1..=2), before);
}

/// No luck: what the pile showed is what the next wallets get, whoever they are and whenever they come.
#[test]
fn everybody_knows_which_kinds_come_next() {
    let c = club(5);
    c.wait(24 * HOUR);
    for round in 0..5_u64 {
        let shown = c.album.pile().next;
        for (wallet, kind) in [4, 2, 5, 1, 3].into_iter().zip(shown.iter()) {
            c.wait(7 * round);
            assert_eq!(c.album.take_next(&c.wallet(wallet)), kind);
            assert_eq!(c.of(wallet).newest, kind);
        }
        c.wait(24 * HOUR);
    }
    assert_eq!(c.album.pile().taken, 5 * 4 + 5 * 5);
}

#[test]
fn the_wait_ends_exactly_at_its_second() {
    for hours in [1, 24, MOST_HOURS] {
        let c = club_with(hours, 1);
        let wait = u64::from(hours) * HOUR;
        // The first four begin a wait too.
        assert_eq!(c.of(1).next_take, NOW + wait);
        assert_eq!(c.try_take(1), no(Error::TooEarly));
        c.wait(wait - 1);
        let before = c.all_of(1..=1);
        assert_eq!(c.try_take(1), no(Error::TooEarly));
        assert_eq!(c.all_of(1..=1), before);
        c.wait(1);
        assert_eq!(c.try_take(1), Ok(()));
        assert_eq!(c.of(1).next_take, NOW + 2 * wait);
        assert_eq!(c.try_take(1), no(Error::TooEarly));

        // Someone who comes late takes one, not one for each wait that passed, and waits from then on.
        c.wait(3 * wait + 5);
        assert_eq!(c.try_take(1), Ok(()));
        assert_eq!(c.of(1).next_take, NOW + 5 * wait + 5);
        assert_eq!(c.try_take(1), no(Error::TooEarly));
        assert_eq!(c.album.pile().taken, FIRST_STICKERS + 2);
    }
}

// ---- A swap ----

#[test]
fn a_swap_changes_both_albums_in_one_call() {
    let c = club(2);
    // Wallet 1 gives its only kind 0 and wants kind 4. The sticker leaves its album at once.
    assert_eq!(c.offer(1, 0, 4), 1);
    assert_eq!(c.counts(1), [0, 1, 1, 1, 0, 0, 0, 0, 0, 0, 0, 0]);
    let swap = Swap {
        number: 1,
        wallet: c.wallet(1),
        gives: 0,
        wants: 4,
        offered_at: NOW,
    };
    assert_eq!(c.album.swaps(), Vec::from_array(&c.e, [swap.clone()]));
    assert_eq!(c.of(1).open_swaps, Vec::from_array(&c.e, [swap]));
    assert_eq!(c.of(2).open_swaps, Vec::new(&c.e));

    c.album.accept_swap(&c.wallet(2), &1, &4, &0);
    assert_eq!(c.counts(1), [0, 1, 1, 1, 1, 0, 0, 0, 0, 0, 0, 0]);
    assert_eq!(c.counts(2), [1, 0, 0, 0, 0, 1, 1, 1, 0, 0, 0, 0]);
    assert_eq!((c.open(), c.open_of(1)), (vec![], vec![]));
    // A swap is no take: neither the wait nor the newest sticker from the pile moved.
    assert_eq!((c.of(1).newest, c.of(2).newest), (3, 7));
    assert_eq!(c.of(2).next_take, NOW + 24 * HOUR);
    assert_eq!(c.album.pile().taken, 8);
}

#[test]
fn a_cancelled_swap_gives_the_sticker_back() {
    let c = club(1);
    let before = c.all_of(1..=1);
    c.offer(1, 0, 4);
    assert_ne!(c.all_of(1..=1), before);
    c.album.cancel_swap(&c.wallet(1), &1);
    assert_eq!(c.all_of(1..=1), before);
    // The number is not used again.
    assert_eq!(c.offer(1, 0, 4), 2);
}

#[test]
fn after_seven_days_anyone_sends_a_forgotten_sticker_home() {
    let c = club(2);
    // Offered an hour after the albums opened, so the seven days are the swap's own.
    c.wait(HOUR);
    c.offer(1, 0, 4);
    c.wait(7 * 24 * HOUR - 1);
    let before = c.all_of(1..=2);
    // Wallet 9 has no album.
    for other in [2, 9] {
        assert_eq!(c.try_cancel(other, 1), no(Error::NotYourSwap));
    }
    assert_eq!(c.all_of(1..=2), before);

    c.wait(1);
    // It is still a swap that anyone can accept.
    assert_eq!(c.open(), [1]);
    c.album.cancel_swap(&c.wallet(9), &1);
    assert_eq!(c.open().len(), 0);
    // The sticker is in the album it came from, and in no other.
    assert_eq!(c.counts(1), [1, 1, 1, 1, 0, 0, 0, 0, 0, 0, 0, 0]);
    assert_eq!(c.counts(2), [0, 0, 0, 0, 1, 1, 1, 1, 0, 0, 0, 0]);
    assert_eq!(c.album.album_of(&c.wallet(9)), None);
    assert_eq!(c.try_cancel(9, 1), no(Error::SwapGone));
}

#[test]
fn a_swap_ends_once() {
    // Wallets 2 and 5 both hold kind 4.
    let c = club(5);
    c.offer(1, 0, 4);
    c.album.accept_swap(&c.wallet(2), &1, &4, &0);
    let after = c.all_of(1..=5);
    assert_eq!(c.try_accept(5, 1, 4, 0), no(Error::SwapGone));
    assert_eq!(c.try_accept(2, 1, 4, 0), no(Error::SwapGone));
    assert_eq!(c.try_cancel(1, 1), no(Error::SwapGone));
    assert_eq!(c.all_of(1..=5), after);

    c.offer(1, 1, 4);
    c.album.cancel_swap(&c.wallet(1), &2);
    let after = c.all_of(1..=5);
    assert_eq!(c.try_cancel(1, 2), no(Error::SwapGone));
    assert_eq!(c.try_accept(5, 2, 4, 1), no(Error::SwapGone));
    // Numbers that were never given.
    for number in [0, 3, u32::MAX] {
        assert_eq!(c.try_accept(5, number, 4, 1), no(Error::SwapGone));
        assert_eq!(c.try_cancel(1, number), no(Error::SwapGone));
    }
    assert_eq!(c.all_of(1..=5), after);
}

#[test]
fn each_refusal_has_its_number_and_moves_nothing() {
    // Wallet 9 never started. Wallets 2 and 5 hold 4 to 7, wallet 4 holds 0 to 3.
    let c = club(5);
    c.offer(1, 0, 4);
    let refusals = [
        ("take before start", c.try_take(9), Error::NotStarted),
        (
            "offer before start",
            c.try_offer(9, 0, 1),
            Error::NotStarted,
        ),
        (
            "accept before start",
            c.try_accept(9, 1, 4, 0),
            Error::NotStarted,
        ),
        ("give kind 12", c.try_offer(1, KINDS, 4), Error::NoSuchKind),
        ("want kind 12", c.try_offer(1, 1, KINDS), Error::NoSuchKind),
        (
            "no such kinds",
            c.try_offer(1, u32::MAX, u32::MAX),
            Error::NoSuchKind,
        ),
        ("a kind for itself", c.try_offer(1, 1, 1), Error::SameKind),
        ("never held", c.try_offer(1, 11, 4), Error::NotInAlbum),
        // Its only kind 0 already waits in swap 1.
        ("waits in a swap", c.try_offer(1, 0, 5), Error::NotInAlbum),
        ("own swap", c.try_accept(1, 1, 4, 0), Error::OwnSwap),
        (
            "does not hold it",
            c.try_accept(4, 1, 4, 0),
            Error::NotInAlbum,
        ),
        (
            "names another give",
            c.try_accept(2, 1, 5, 0),
            Error::SwapDiffers,
        ),
        (
            "names another get",
            c.try_accept(2, 1, 4, 1),
            Error::SwapDiffers,
        ),
        (
            "the two turned round",
            c.try_accept(2, 1, 0, 4),
            Error::SwapDiffers,
        ),
        ("not the offerer", c.try_cancel(2, 1), Error::NotYourSwap),
    ];
    for (what, answer, error) in refusals {
        assert_eq!(answer, no(error), "{what}");
    }
    let untouched = club(5);
    untouched.offer(1, 0, 4);
    assert_eq!(c.all_of(1..=9), untouched.all_of(1..=9));
    // Kind 11 is the last one there is.
    assert_eq!(c.try_offer(1, 1, 11), Ok(()));
    assert_eq!(c.try_offer(3, 11, 0), Ok(()));
}

// ---- The limits of open swaps ----

#[test]
fn three_open_swaps_for_each_wallet_whatever_it_receives_meanwhile() {
    let c = club(2);
    for (at, give) in [0, 1, 2].into_iter().enumerate() {
        assert_eq!(c.offer(1, give, 4 + give), at as u32 + 1);
    }
    assert_eq!(c.open_of(1), [1, 2, 3]);
    let before = c.all_of(1..=2);
    assert_eq!(c.try_offer(1, 3, 7), no(Error::TooManyOpen));
    assert_eq!(c.all_of(1..=2), before);

    // With three open it still takes from the pile and accepts another wallet's swap.
    c.wait(24 * HOUR);
    assert_eq!(c.album.take_next(&c.wallet(1)), 8);
    c.offer(2, 7, 3);
    c.album.accept_swap(&c.wallet(1), &4, &3, &7);
    assert_eq!(c.counts(1), [0, 0, 0, 0, 0, 0, 0, 1, 1, 0, 0, 0]);
    assert_eq!(c.try_offer(1, 8, 0), no(Error::TooManyOpen));

    // Another wallet accepts one: the sticker comes in, and one more swap fits.
    c.album.accept_swap(&c.wallet(2), &2, &5, &1);
    assert_eq!(c.counts(1), [0, 0, 0, 0, 0, 1, 0, 1, 1, 0, 0, 0]);
    assert_eq!(c.open_of(1), [1, 3]);
    assert_eq!(c.offer(1, 5, 0), 5);
    assert_eq!(c.open_of(1), [1, 3, 5]);
    assert_eq!(c.try_offer(1, 8, 0), no(Error::TooManyOpen));
}

#[test]
fn sixty_open_swaps_and_the_next_one_only_when_a_place_is_free() {
    // Twenty wallets with three each, and wallet 21 that comes last.
    let c = club(21);
    for wallet in 1..=20_u8 {
        let first = u32::from(wallet - 1) * FIRST_STICKERS % KINDS;
        for give in first..first + MOST_OPEN {
            assert!(c.open().len() < MOST_SWAPS as usize);
            c.offer(wallet, give, (give + 6) % KINDS);
        }
    }
    let all: List<u32> = (1..=60).collect();
    assert_eq!(c.open(), all);
    let before = c.all_of(1..=21);
    // Wallet 21 holds kinds 8 to 11 and has no open swap.
    assert_eq!(c.try_offer(21, 8, 0), no(Error::BoardFull));
    // The wallet's own limit is told first: that one it can change itself.
    assert_eq!(c.try_offer(1, 3, 0), no(Error::TooManyOpen));
    assert_eq!(c.all_of(1..=21), before);

    // A full board still swaps. Swap 3 gives kind 2 and wants kind 8.
    c.album.accept_swap(&c.wallet(21), &3, &8, &2);
    assert_eq!(c.open().len(), 59);
    assert_eq!(c.offer(21, 2, 0), 61);
    assert_eq!(c.try_offer(21, 9, 0), no(Error::BoardFull));
    // The first and the last place are found too.
    c.album.cancel_swap(&c.wallet(21), &61);
    c.album.cancel_swap(&c.wallet(1), &1);
    let left: List<u32> = (2..=60).filter(|number| *number != 3).collect();
    assert_eq!(c.open(), left);
}

/// Sixty swaps that everybody forgot do not end the swapping: a newcomer makes a place without their owners.
#[test]
fn a_board_full_of_forgotten_swaps_has_a_place_again() {
    let c = club(21);
    for at in 0..MOST_SWAPS {
        let wallet = (at / MOST_OPEN) as u8 + 1;
        let give = (at / MOST_OPEN * FIRST_STICKERS + at % MOST_OPEN) % KINDS;
        c.offer(wallet, give, (give + 6) % KINDS);
    }
    assert_eq!(c.try_offer(21, 8, 0), no(Error::BoardFull));
    assert_eq!(c.try_cancel(21, 1), no(Error::NotYourSwap));
    c.wait(7 * 24 * HOUR);
    let mine = c.counts(21);
    c.album.cancel_swap(&c.wallet(21), &1);
    assert_eq!((c.counts(1)[0], c.counts(21)), (1, mine));
    assert_eq!(c.offer(21, 8, 0), 61);
    nothing_made_or_lost(&c.all_of(1..=21));
}

// ---- Who signs ----

#[test]
fn a_wallet_signs_exactly_what_it_gives_and_gets_and_nobody_else_signs() {
    let c = club(1);
    let e = &c.e;
    let (one, two) = (c.wallet(1), c.wallet(2));
    let signed = |wallet: &Address, call: &str, args: Vec<Val>| {
        let invocation = AuthorizedInvocation {
            function: AuthorizedFunction::Contract((
                c.album.address.clone(),
                Symbol::new(e, call),
                args,
            )),
            sub_invocations: vec![],
        };
        assert_eq!(e.auths(), vec![(wallet.clone(), invocation)], "{call}");
    };
    c.album.start(&two);
    signed(&two, "start", (&two,).into_val(e));
    c.wait(24 * HOUR);
    c.album.take_next(&two);
    signed(&two, "take_next", (&two,).into_val(e));
    c.album.offer_swap(&one, &0, &4);
    signed(&one, "offer_swap", (&one, 0_u32, 4_u32).into_val(e));
    // Not the one who offered: that sticker already waits here.
    c.album.accept_swap(&two, &1, &4, &0);
    signed(&two, "accept_swap", (&two, 1_u32, 4_u32, 0_u32).into_val(e));
    c.album.offer_swap(&one, &1, &4);
    c.album.cancel_swap(&one, &2);
    signed(&one, "cancel_swap", (&one, 2_u32).into_val(e));
}

#[test]
fn nobody_acts_for_another_wallet() {
    let c = club(0);
    let e = &c.e;
    // Wallet 3 has no album yet.
    for wallet in [1, 2, 4] {
        c.album.start(&c.wallet(wallet));
    }
    c.offer(1, 0, 4);
    c.wait(24 * HOUR);
    let before = c.all_of(1..=4);
    let [one, two, three] = [1, 2, 3].map(|wallet| c.wallet(wallet));
    // Each call, and the wallet it speaks for.
    let calls: [(&str, u8, Vec<Val>); 5] = [
        ("start", 3, (&three,).into_val(e)),
        ("take_next", 1, (&one,).into_val(e)),
        ("offer_swap", 1, (&one, 1_u32, 8_u32).into_val(e)),
        ("accept_swap", 2, (&two, 1_u32, 4_u32, 0_u32).into_val(e)),
        ("cancel_swap", 1, (&one, 1_u32).into_val(e)),
    ];
    let attempt = |call: &str, args: &Vec<Val>| {
        let name = Symbol::new(e, call);
        refused(e.try_invoke_contract::<Val, Error>(&c.album.address, &name, args.clone()))
    };
    // The wallet `sender` sends the call and agrees to it, as Varial does.
    let sent_by = |sender: u8, call: &str, args: &Vec<Val>| {
        let invoke = MockAuthInvoke {
            contract: &c.album.address,
            fn_name: call,
            args: args.clone(),
            sub_invokes: &[],
        };
        let agreed = xdr::SorobanAuthorizationEntry {
            credentials: xdr::SorobanCredentials::SourceAccount,
            root_invocation: (&invoke).into(),
        };
        c.as_sender(sender, |_| {
            e.set_auths(&[agreed]);
            attempt(call, args)
        })
    };
    for (call, _, args) in &calls {
        e.set_auths(&[]);
        assert_eq!(attempt(call, args), Err(Refused::NotSigned), "{call}");
        let forged = sent_by(4, call, args);
        assert_eq!(forged, Err(Refused::NotSigned), "{call}, another signed");
    }
    assert_eq!(c.all_of(1..=4), before);
    // The very same calls go through when the right wallet signs: nothing else was wrong with them.
    for (call, wallet, args) in &calls[..4] {
        assert_eq!(sent_by(*wallet, call, args), Ok(()), "{call}");
    }
}

// ---- As on the test network: a trial run, and then the real one some ledgers later ----

/// What the network's trial run of `call` writes down for its sender to agree to.
fn trial(c: &Club, sender: u8, call: impl FnOnce(&Address)) -> xdr::SorobanAuthorizationEntry {
    c.e.mock_all_auths();
    c.as_sender(sender, call);
    let asked = c.e.host().get_recorded_auth_payloads().unwrap();
    assert_eq!(asked.len(), 1);
    // No address: the network's way to say "the one who sends the call". So one wallet's approval is enough.
    assert_eq!(asked[0].address, None);
    xdr::SorobanAuthorizationEntry {
        credentials: xdr::SorobanCredentials::SourceAccount,
        root_invocation: asked[0].invocation.clone(),
    }
}

/// Some ledgers after the trial run, with exactly what the sender agreed to and nothing else.
fn later<T>(
    c: &Club,
    sender: u8,
    agreed: xdr::SorobanAuthorizationEntry,
    call: impl FnOnce(&Address) -> T,
) -> T {
    c.e.ledger().with_mut(|ledger| {
        ledger.sequence_number += 20;
        ledger.timestamp += 100;
    });
    c.as_sender(sender, |wallet| {
        c.e.set_auths(&[agreed]);
        call(wallet)
    })
}

/// Everything that can happen to a swap while the wallet of the one who accepts is open.
#[test]
fn a_swap_that_changes_after_the_trial_run_moves_nothing() {
    type Meanwhile = fn(&Club);
    let changes: [(&str, Meanwhile, Answer); 7] = [
        ("nothing", |_| {}, Ok(())),
        (
            "other swaps come and go around it",
            |c| {
                c.offer(3, 8, 0);
                c.offer(1, 1, 4);
                c.album.cancel_swap(&c.wallet(4), &1);
            },
            Ok(()),
        ),
        (
            "someone else was faster",
            |c| c.album.accept_swap(&c.wallet(5), &2, &4, &0),
            no(Error::SwapGone),
        ),
        (
            "cancelled",
            |c| c.album.cancel_swap(&c.wallet(1), &2),
            no(Error::SwapGone),
        ),
        (
            "cancelled, and the same swap offered again",
            |c| {
                c.album.cancel_swap(&c.wallet(1), &2);
                c.offer(1, 0, 4);
            },
            no(Error::SwapGone),
        ),
        (
            "cancelled, and another sticker offered in its place",
            |c| {
                c.album.cancel_swap(&c.wallet(1), &2);
                c.offer(1, 3, 4);
            },
            no(Error::SwapGone),
        ),
        (
            "seven days old, and sent home by another wallet",
            |c| {
                c.wait(7 * 24 * HOUR);
                c.album.cancel_swap(&c.wallet(3), &2);
            },
            no(Error::SwapGone),
        ),
    ];
    for (what, meanwhile, answer) in changes {
        // Swap 1 is wallet 4's, and swap 2 is the one that wallet 2 accepts.
        let make = || {
            let c = club(5);
            c.offer(4, 2, 9);
            c.offer(1, 0, 4);
            c
        };
        let tried = make();
        let agreed = trial(&tried, 2, |two| tried.album.accept_swap(two, &2, &4, &0));

        let c = make();
        meanwhile(&c);
        let before = c.all_of(1..=5);
        let end = later(&c, 2, agreed, |_| c.try_accept(2, 2, 4, 0));
        c.e.mock_all_auths();
        assert_eq!(end, answer, "{what}");
        assert_eq!(c.all_of(1..=5) == before, answer.is_err(), "{what}");
    }
}

/// Which records a call writes and how long each is then, how much the network counts for the whole call, and its work.
fn written(
    c: &Club,
    sender: u8,
    call: fn(&Club),
) -> ((List<(xdr::LedgerKey, usize)>, [u32; 4]), i64) {
    let stored = || c.e.host().get_stored_entries().unwrap();
    let before = stored();
    c.as_sender(sender, |_| call(c));
    let used = c.e.cost_estimate().resources();
    let length = |entry: &xdr::LedgerEntry| entry.to_xdr(xdr::Limits::none()).unwrap().len();
    let changed = stored().into_iter().filter(|now| !before.contains(now));
    let records = changed
        .map(|(key, now)| ((*key).clone(), now.map_or(0, |(entry, _)| length(&entry))))
        .collect();
    let counted = [
        used.disk_read_entries,
        used.memory_read_entries,
        used.write_entries,
        used.write_bytes,
    ];
    ((records, counted), used.instructions)
}

/// The network lets a change touch only the records that its trial run named, write no more bytes than it did, and
/// take hardly more work. So a change that lands after others must need what its trial run needed when it was still the first.
#[test]
fn whoever_comes_second_needs_no_more_than_the_trial_run_named() {
    type Call = fn(&Club);
    // Each call, its sender, and how many records it writes.
    let calls: [(&str, u8, Call, usize); 6] = [
        // The contract with its pile, and the album.
        ("start", 99, |c| c.try_start(99).unwrap(), 2),
        ("take", 2, |c| c.try_take(2).unwrap(), 2),
        // The board and the album.
        ("offer", 2, |c| c.try_offer(2, 5, 0).unwrap(), 2),
        // The board and both albums.
        ("accept", 2, |c| c.try_accept(2, 1, 4, 0).unwrap(), 3),
        ("cancel", 2, |c| c.try_cancel(2, 2).unwrap(), 2),
        // The board and the album of the one who offered.
        ("send home", 5, |c| c.try_cancel(5, 1).unwrap(), 2),
    ];
    for (what, sender, call, records) in calls {
        let make = || {
            let c = club(5);
            c.offer(1, 0, 4);
            c.offer(2, 6, 0);
            c.wait(7 * 24 * HOUR);
            for wallet in 11..=28 {
                c.album.start(&c.wallet(wallet));
            }
            c
        };
        let (named, work) = written(&make(), sender, call);
        assert_eq!(named.0.len(), records, "{what}");

        // Meanwhile others start, take, offer, accept and cancel, and 18 wallets more fill the board but for one place.
        let c = make();
        c.as_sender(8, |eight| c.album.start(eight));
        c.as_sender(4, |four| c.album.take_next(four));
        c.as_sender(1, |one| c.album.take_next(one));
        for (wallet, give, want) in [(1, 1, 4), (1, 2, 4), (3, 8, 0), (3, 9, 0), (4, 0, 8)] {
            c.as_sender(wallet, |_| c.offer(wallet, give, want));
        }
        c.as_sender(4, |four| c.album.accept_swap(four, &5, &0, &8));
        c.as_sender(3, |three| c.album.cancel_swap(three, &6));
        for wallet in 11..=28 {
            for give in (0..KINDS)
                .filter(|&kind| c.counts(wallet)[kind as usize] > 0)
                .take(3)
            {
                c.as_sender(wallet, |_| c.offer(wallet, give, (give + 1) % KINDS));
            }
        }
        assert_eq!(c.open().len(), 59);
        let (needed, more) = written(&c, sender, call);
        assert_eq!(needed, named, "{what}");
        assert!(more <= work + 10_000, "{what}: {work} steps, then {more}");
    }
}

/// A contract's address is shorter than a wallet's. If one could offer, the board would get longer each time its
/// swap closed, and everybody whose trial run came before that would be turned down.
#[test]
fn another_contract_never_gets_an_album() {
    let c = club(1);
    let contract = c.album.address.clone();
    let before = c.all_of(1..=1);
    assert_eq!(refused(c.album.try_start(&contract)), no(Error::NotAWallet));
    assert_eq!(c.all_of(1..=1), before);
    assert_eq!(
        refused(c.album.try_offer_swap(&contract, &0, &1)),
        no(Error::NotStarted)
    );
}

/// Two who take at the same moment: both get one, and the later wallet reads which one it got.
#[test]
fn two_who_take_at_the_same_moment_both_get_one() {
    let make = || {
        let c = club(2);
        c.wait(24 * HOUR);
        c
    };
    let tried = make();
    let shown = tried.album.pile().next.get_unchecked(0);
    let agreed = trial(&tried, 2, |two| {
        assert_eq!(tried.album.take_next(two), shown);
    });
    let c = make();
    assert_eq!(c.album.take_next(&c.wallet(1)), shown);
    assert_eq!(
        later(&c, 2, agreed, |two| c.album.take_next(two)),
        shown + 1
    );
    assert_eq!((c.of(1).newest, c.of(2).newest), (shown, shown + 1));

    // The same for two who start at the same moment.
    let tried = club(0);
    let agreed = trial(&tried, 2, |two| drop(tried.album.start(two)));
    let c = club(1);
    let kinds: List<u32> = later(&c, 2, agreed, |two| c.album.start(two))
        .iter()
        .collect();
    assert_eq!(kinds, [4, 5, 6, 7]);
}

/// Two who offer at the same moment, and one who cancels while others offer: nobody is in the other's way.
#[test]
fn two_who_offer_at_the_same_moment_both_get_a_place() {
    let tried = club(2);
    let agreed = trial(&tried, 2, |_| assert_eq!(tried.offer(2, 5, 0), 1));
    let c = club(2);
    c.offer(1, 0, 4);
    assert_eq!(later(&c, 2, agreed, |_| c.try_offer(2, 5, 0)), Ok(()));
    assert_eq!((c.open_of(1), c.open_of(2)), (vec![1], vec![2]));

    let agreed = trial(&tried, 2, |two| tried.album.cancel_swap(two, &1));
    let c = club(2);
    c.offer(2, 5, 0);
    c.offer(1, 0, 4);
    assert_eq!(later(&c, 2, agreed, |_| c.try_cancel(2, 1)), Ok(()));
    assert_eq!((c.open(), c.counts(2)[5]), (vec![2], 1));
}

/// Of the last free place there is only one: the later offer is refused with its number and keeps its sticker.
#[test]
fn two_who_offer_for_the_last_place_at_the_same_moment() {
    let make = || {
        let c = club(21);
        for at in 0..59_u32 {
            let wallet = (at / MOST_OPEN) as u8 + 1;
            let give = (at / MOST_OPEN * FIRST_STICKERS + at % MOST_OPEN) % KINDS;
            c.offer(wallet, give, (give + 6) % KINDS);
        }
        c
    };
    let tried = make();
    let agreed = trial(&tried, 21, |_| tried.try_offer(21, 8, 0).unwrap());
    let c = make();
    // Wallet 20 holds kinds 4 to 7 and has two open swaps.
    c.offer(20, 6, 0);
    let before = c.all_of(20..=21);
    let end = later(&c, 21, agreed, |_| c.try_offer(21, 8, 0));
    assert_eq!(end, no(Error::BoardFull));
    assert_eq!(c.all_of(20..=21), before);
}

#[test]
fn no_record_grows_after_thousands_of_swaps() {
    let c = club(2);
    let lengths = || {
        let stored = c.e.host().get_stored_entries().unwrap();
        let lengths = stored.into_iter().filter_map(|(key, entry)| {
            let entry = entry?.0;
            let xdr::LedgerEntryData::ContractData(record) = &entry.data else {
                return None;
            };
            // What is not persistent is the network's own note of a signature.
            let kept = record.durability == xdr::ContractDataDurability::Persistent;
            let length = entry.to_xdr(xdr::Limits::none()).unwrap().len();
            kept.then(|| ((*key).clone(), length))
        });
        lengths.collect::<List<_>>()
    };
    let at_first = lengths();
    // The contract, the board and two albums.
    assert_eq!(at_first.len(), 4);
    assert!(at_first.iter().all(|(_, length)| *length < 12_000));
    let (one, two) = (c.wallet(1), c.wallet(2));
    for round in 0..700_u32 {
        // Kinds 0 and 4 change albums, and then change back.
        c.album.offer_swap(&one, &0, &4);
        c.album.accept_swap(&two, &(3 * round + 1), &4, &0);
        c.album.offer_swap(&one, &4, &0);
        c.album.accept_swap(&two, &(3 * round + 2), &0, &4);
        c.album.offer_swap(&one, &1, &5);
        c.album.cancel_swap(&one, &(3 * round + 3));
    }
    assert_eq!(c.offer(1, 0, 4), 2_101);
    assert_eq!(lengths(), at_first);
}

// ---- Any order of calls ----

/// A small generator of numbers with a fixed seed, so a run is the same every time.
struct Numbers(u64);

impl Numbers {
    fn below(&mut self, most: u32) -> u32 {
        self.0 ^= self.0 << 13;
        self.0 ^= self.0 >> 7;
        self.0 ^= self.0 << 17;
        (self.0 % u64::from(most)) as u32
    }
    fn one_in(&mut self, times: u32) -> bool {
        self.below(times) == 0
    }
}

/// A separate count of who holds what, that knows nothing of the contract's records.
#[derive(Default)]
struct Count {
    taken: u32,
    now: u64,
    last_number: u32,
    /// Each started wallet's stickers one by one, and the moment of its last take.
    held: std::collections::BTreeMap<u8, (List<u32>, u64, u32)>,
    /// Number, who offered, gives, wants, when.
    open: List<(u32, u8, u32, u32, u64)>,
}

impl Count {
    fn take(&mut self, who: u8, many: u32) {
        let now = self.now;
        let album = self.held.entry(who).or_default();
        for _ in 0..many {
            album.0.push(self.taken % 12);
            album.2 = self.taken % 12;
            self.taken += 1;
        }
        album.1 = now;
    }
    fn start(&mut self, who: u8) -> Answer {
        if self.held.contains_key(&who) {
            return no(Error::AlreadyStarted);
        }
        self.take(who, 4);
        Ok(())
    }
    fn take_next(&mut self, who: u8) -> Answer {
        let Some((_, last, _)) = self.held.get(&who) else {
            return no(Error::NotStarted);
        };
        if self.now - last < u64::from(HOURS) * HOUR {
            return no(Error::TooEarly);
        }
        self.take(who, 1);
        Ok(())
    }
    /// Where the wallet's sticker of this kind is.
    fn holds(&self, who: u8, kind: u32) -> Result<usize, Refused> {
        let Some((stickers, ..)) = self.held.get(&who) else {
            return Err(Refused::Numbered(Error::NotStarted));
        };
        let at = stickers.iter().position(|held| *held == kind);
        at.ok_or(Refused::Numbered(Error::NotInAlbum))
    }
    fn offer(&mut self, who: u8, give: u32, want: u32) -> Answer {
        if give > 11 || want > 11 {
            return no(Error::NoSuchKind);
        }
        if give == want {
            return no(Error::SameKind);
        }
        let at = self.holds(who, give)?;
        if self.open.iter().filter(|swap| swap.1 == who).count() == 3 {
            return no(Error::TooManyOpen);
        }
        if self.open.len() == 60 {
            return no(Error::BoardFull);
        }
        self.held.get_mut(&who).unwrap().0.remove(at);
        self.last_number += 1;
        self.open
            .push((self.last_number, who, give, want, self.now));
        Ok(())
    }
    fn find(&self, number: u32) -> Result<usize, Refused> {
        let at = self.open.iter().position(|swap| swap.0 == number);
        at.ok_or(Refused::Numbered(Error::SwapGone))
    }
    fn accept(&mut self, who: u8, number: u32, give: u32, get: u32) -> Answer {
        let at = self.find(number)?;
        let (_, offerer, gives, wants, _) = self.open[at];
        if offerer == who {
            return no(Error::OwnSwap);
        }
        if (give, get) != (wants, gives) {
            return no(Error::SwapDiffers);
        }
        let sticker = self.holds(who, give)?;
        self.open.remove(at);
        let mine = &mut self.held.get_mut(&who).unwrap().0;
        mine.remove(sticker);
        mine.push(gives);
        self.held.get_mut(&offerer).unwrap().0.push(wants);
        Ok(())
    }
    fn cancel(&mut self, who: u8, number: u32) -> Answer {
        let at = self.find(number)?;
        let (_, offerer, _, _, offered) = self.open[at];
        if offerer != who && self.now - offered < 7 * 24 * HOUR {
            return no(Error::NotYourSwap);
        }
        let (_, _, gives, ..) = self.open.remove(at);
        self.held.get_mut(&offerer).unwrap().0.push(gives);
        Ok(())
    }
    /// What the contract must answer to every question now.
    fn reading(&self, c: &Club, wallets: u8) -> Reading {
        let swap = |&(number, who, gives, wants, offered_at): &(u32, u8, u32, u32, u64)| Swap {
            number,
            wallet: c.wallet(who),
            gives,
            wants,
            offered_at,
        };
        let album = |who: u8| {
            let (stickers, last, newest) = self.held.get(&who)?;
            let mut counts = [0; 12];
            for kind in stickers {
                counts[*kind as usize] += 1;
            }
            let mine = self.open.iter().filter(|open| open.1 == who).map(swap);
            Some(Album {
                counts: Vec::from_array(&c.e, counts),
                newest: *newest,
                next_take: last + u64::from(HOURS) * HOUR,
                open_swaps: Vec::from_iter(&c.e, mine),
            })
        };
        Reading {
            taken: self.taken,
            next: (self.taken..self.taken + 6).map(|n| n % 12).collect(),
            swaps: self.open.iter().map(swap).collect(),
            albums: (1..=wallets).map(album).collect(),
        }
    }
}

/// For every kind: the stickers in all albums and in the open swaps are the ones that left the pile.
fn nothing_made_or_lost(now: &Reading) {
    for kind in 0..KINDS {
        let held = now.albums.iter().flatten();
        let held: u32 = held.map(|album| album.counts.get_unchecked(kind)).sum();
        let waiting = now.swaps.iter().filter(|swap| swap.gives == kind).count() as u32;
        let left_the_pile = (0..now.taken).filter(|n| n % KINDS == kind).count() as u32;
        assert_eq!(held + waiting, left_the_pile, "kind {kind}");
    }
}

#[test]
fn no_order_of_calls_makes_or_loses_a_sticker() {
    let mut met = std::collections::BTreeSet::new();
    let mut done = [0_u32; 6];
    let mut sent_home = 0_u32;
    // Few wallets that swap a lot, and enough wallets with many offers to fill the board.
    for (seed, wallets, offers) in [
        (11, 3, 3),
        (12, 4, 3),
        (13, 6, 3),
        (14, 9, 4),
        (15, 24, 40),
        (16, 26, 40),
    ] {
        let mut random = Numbers(seed);
        let c = club(0);
        let mut count = Count {
            now: NOW,
            ..Default::default()
        };
        // All wallets but one open an album first.
        for who in 1..wallets as u8 {
            assert_eq!((c.try_start(who), count.start(who)), (Ok(()), Ok(())));
        }
        for step in 0..400 {
            let who = random.below(wallets) as u8 + 1;
            // Mostly a swap that is open, sometimes any number, and mostly its own two kinds.
            let open = match random.below(count.open.len().max(1) as u32) as usize {
                at if at < count.open.len() && !random.one_in(8) => count.open[at],
                _ => (random.below(count.last_number + 2), who, 0, 1, 0),
            };
            // Mostly a sticker that the wallet holds.
            let (mut give, mut want) = (random.below(12), random.below(12));
            if let Some((stickers, ..)) = count.held.get(&who) {
                let at = random.below(stickers.len() as u32 + 2) as usize;
                give = stickers.get(at).copied().unwrap_or(give);
            }
            if random.one_in(20) {
                (give, want) = (random.below(14), random.below(14));
            }
            let (call, answer, expected) = match random.below(9 + offers) {
                0 => (0, c.try_start(who), count.start(who)),
                1 | 2 => (1, c.try_take(who), count.take_next(who)),
                3..=6 => {
                    let (number, _, mut get, mut asked, _) = open;
                    if random.one_in(10) {
                        (asked, get) = (give, want);
                    }
                    // Mostly a wallet that can.
                    let can = |other: &u8| *other != open.1 && count.holds(*other, asked).is_ok();
                    let able = (1..=wallets as u8).find(can);
                    let who = able.filter(|_| !random.one_in(3)).unwrap_or(who);
                    (
                        2,
                        c.try_accept(who, number, asked, get),
                        count.accept(who, number, asked, get),
                    )
                }
                7 => {
                    let by = if random.one_in(3) { who } else { open.1 };
                    let answers = (c.try_cancel(by, open.0), count.cancel(by, open.0));
                    sent_home += u32::from(by != open.1 && answers.0.is_ok());
                    (3, answers.0, answers.1)
                }
                8 => {
                    // Now and then a week, so that open swaps get old.
                    let week = u64::from(random.one_in(3)) * 7 * 24 * HOUR;
                    let seconds = week + u64::from(random.below(16 * 3_600));
                    c.wait(seconds);
                    count.now += seconds;
                    (5, Ok(()), Ok(()))
                }
                _ => (
                    4,
                    c.try_offer(who, give, want),
                    count.offer(who, give, want),
                ),
            };
            assert_eq!(answer, expected, "seed {seed}, step {step}");
            match answer {
                Ok(()) => done[call] += 1,
                Err(Refused::Numbered(error)) => drop(met.insert(error)),
                Err(Refused::NotSigned) => panic!("everybody signed"),
            }
            // A difference stays, so in a big club, which is slow to read, a look now and then finds it too.
            if wallets > 10 && step % 20 > 0 && step < 399 {
                continue;
            }
            let now = c.all_of(1..=wallets as u8);
            assert_eq!(
                now,
                count.reading(&c, wallets as u8),
                "seed {seed}, step {step}"
            );
            nothing_made_or_lost(&now);
        }
    }
    // Every call went through many times, and every refusal a call can meet was met.
    assert!(done[1..].iter().all(|times| *times > 50), "{done:?}");
    assert_eq!(met.len(), 12, "{met:?}");
    assert!(sent_home > 5, "{sent_home}");
}

// ---- Events ----

#[test]
fn each_change_is_told_to_those_who_follow_the_contract() {
    let c = club(0);
    let (one, two) = (c.wallet(1), c.wallet(2));
    let here = &c.album.address;
    let told = |event: xdr::ContractEvent| {
        let all = c.e.events().all().filter_by_contract(here);
        assert_eq!(all.events(), &[event]);
    };
    let taken = |wallet: &Address, kinds: &[u32]| {
        let (wallet, kinds) = (wallet.clone(), Vec::from_slice(&c.e, kinds));
        Taken { wallet, kinds }.to_xdr(&c.e, here)
    };
    c.album.start(&one);
    told(taken(&one, &[0, 1, 2, 3]));
    c.album.start(&two);
    told(taken(&two, &[4, 5, 6, 7]));
    c.wait(24 * HOUR);
    c.album.take_next(&one);
    told(taken(&one, &[8]));
    c.offer(1, 0, 4);
    let offered = SwapOffered {
        number: 1,
        wallet: one.clone(),
        gives: 0,
        wants: 4,
    };
    told(offered.to_xdr(&c.e, here));
    c.album.accept_swap(&two, &1, &4, &0);
    let swapped = SwapDone {
        number: 1,
        offered_by: one,
        accepted_by: two.clone(),
        gives: 0,
        wants: 4,
    };
    told(swapped.to_xdr(&c.e, here));
    c.offer(2, 5, 1);
    c.album.cancel_swap(&two, &2);
    let cancelled = SwapCancelled {
        number: 2,
        wallet: two,
        gives: 5,
    };
    told(cancelled.to_xdr(&c.e, here));

    // The one who is told about is the one whose sticker went home, whoever sent it.
    c.offer(2, 5, 1);
    c.wait(7 * 24 * HOUR);
    c.album.cancel_swap(&c.wallet(3), &3);
    let sent_home = SwapCancelled {
        number: 3,
        wallet: c.wallet(2),
        gives: 5,
    };
    told(sent_home.to_xdr(&c.e, here));
}

// ---- The value it is published with, and its life ----

/// Publishes with this wait and answers the contract's own refusal, if any.
fn publish_with(hours_between: u32) -> Option<u32> {
    let answer = std::panic::catch_unwind(|| {
        let values = StickerAlbumArgs::__constructor(&hours_between);
        new_env().register(StickerAlbum, values);
    });
    let words = answer.err()?;
    let words = words.downcast_ref::<std::string::String>().unwrap().clone();
    let after = words.split("Error(Contract, #").nth(1).unwrap();
    Some(after.split(')').next().unwrap().parse().unwrap())
}

#[test]
fn a_wait_is_one_hour_to_one_week() {
    for hours in [1, MOST_HOURS] {
        assert_eq!(publish_with(hours), None);
    }
    for hours in [0, MOST_HOURS + 1, u32::MAX] {
        assert_eq!(publish_with(hours), Some(Error::HoursOutOfRange as u32));
    }
}

#[test]
fn no_call_pays_for_weeks_of_the_contracts_life() {
    let c = club(2);
    let life = || c.e.deployer().get_contract_instance_ttl(&c.album.address);
    // The publish gave it two weeks, and a call right after it adds no life.
    assert_eq!(life(), PUBLISH_KEEP);
    let calls: [&dyn Fn(); 5] = [
        &|| c.try_start(3).unwrap(),
        &|| c.try_take(1).unwrap(),
        &|| c.try_offer(1, 0, 4).unwrap(),
        &|| c.album.accept_swap(&c.wallet(2), &1, &4, &0),
        &|| c.album.cancel_swap(&c.wallet(1), &2),
    ];
    let mut others = 10..;
    let mut ends = LEDGER + PUBLISH_KEEP;
    c.wait(24 * HOUR);
    for (at, call) in calls.into_iter().enumerate() {
        // A ledger more than six days left: still nothing added.
        c.e.ledger()
            .set_sequence_number(ends - CONTRACT_TOP_UP_BELOW - 1);
        assert_eq!(life(), CONTRACT_TOP_UP_BELOW + 1);
        c.album.start(&c.wallet(others.next().unwrap()));
        if at == 4 {
            c.offer(1, 1, 5);
        }
        assert_eq!(life(), CONTRACT_TOP_UP_BELOW + 1);
        // Six days left: back to seven, and no more.
        c.e.ledger()
            .set_sequence_number(ends - CONTRACT_TOP_UP_BELOW);
        call();
        assert_eq!(life(), CONTRACT_KEEP);
        ends = ends - CONTRACT_TOP_UP_BELOW + CONTRACT_KEEP;
    }
}

#[test]
fn a_record_lives_thirty_days_from_its_last_change() {
    let c = club(2);
    let life = |name: &DataKey| {
        c.e.as_contract(&c.album.address, || {
            c.e.storage().persistent().get_ttl(name)
        })
    };
    let board = DataKey::StickerBoard;
    let [one, two] = [1, 2].map(|wallet| DataKey::StickerAlbum(c.wallet(wallet)));
    assert_eq!([&board, &one, &two].map(life), [RECORD_KEEP; 3]);
    // A day later, less one ledger: an offer adds nothing.
    c.e.ledger().set_sequence_number(LEDGER + DAY - 1);
    c.offer(1, 0, 4);
    assert_eq!([&board, &one].map(life), [RECORD_TOP_UP_BELOW + 1; 2]);
    // A day later: the board and both albums of a swap are back to thirty days.
    c.e.ledger().set_sequence_number(LEDGER + DAY);
    c.album.accept_swap(&c.wallet(2), &1, &4, &0);
    assert_eq!([&board, &one, &two].map(life), [RECORD_KEEP; 3]);
}
