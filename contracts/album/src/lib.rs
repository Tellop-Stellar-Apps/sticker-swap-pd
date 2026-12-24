//! A sticker album that everybody shares: one pile, and swaps in one step.
//!
//! There are twelve kinds of sticker, and one pile for everybody. Sticker 0 of
//! the pile is kind 0, sticker 1 is kind 1, and after kind 11 comes kind 0
//! again. So there is no luck: anyone can read which kinds come next. A wallet
//! starts with four stickers and then takes one each time its wait is over.
//!
//! A swap needs nobody's trust. The one who offers it hands the sticker over
//! first, and it waits here, in no album. The one who accepts gives the sticker
//! that is asked for and gets the waiting one in the same call: both albums
//! change, or neither does. The one who offered it can cancel it at any time,
//! and after seven days anyone can, so forgotten swaps never keep the board full:
//! the sticker always goes back to the album it came from.
//!
//! No sticker is made or lost after it leaves the pile. For each kind, the
//! stickers in all albums and the ones that wait in open swaps are together the
//! ones that were taken. No money moves here.
#![no_std]

use soroban_sdk::{
    contract, contracterror, contractevent, contractimpl, contracttype, panic_with_error, Address,
    Env, Vec,
};

#[cfg(test)]
mod test;

/// The kinds of sticker are 0 to 11.
pub const KINDS: u32 = 12;
/// How many stickers a new album starts with.
pub const FIRST_STICKERS: u32 = 4;
/// How many of the next kinds the pile shows.
pub const PILE_SHOWN: u32 = 6;
/// The longest wait between two stickers: a week. The shortest is one hour.
pub const MOST_HOURS: u32 = 168;
/// The most open swaps of one wallet, and of everybody together.
pub const MOST_OPEN: u32 = 3;
pub const MOST_SWAPS: u32 = 60;
/// From this many days on, anyone may cancel a swap that nobody accepted.
pub const OLD_SWAP_DAYS: u32 = 7;

/// One day of ledgers: one closes about every five seconds.
const DAY: u32 = 17_280;
/// The life the constructor gives the contract, which the publish pays once.
const PUBLISH_KEEP: u32 = 14 * DAY;
/// A call tops the contract up only when this much or less is left...
const CONTRACT_TOP_UP_BELOW: u32 = 6 * DAY;
/// ...and then to this, so no call pays for more than a week of its life.
const CONTRACT_KEEP: u32 = 7 * DAY;
/// The same for a record a call writes: at 29 days left or less, back to 30.
const RECORD_TOP_UP_BELOW: u32 = 29 * DAY;
const RECORD_KEEP: u32 = 30 * DAY;

/// The network's empty account. Nobody has its key, so it can never offer a swap.
const NOBODY: &str = "GAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAWHF";

/// Every refusal this contract makes, numbered from 900.
#[contracterror]
#[derive(Copy, Clone, Debug, Eq, PartialEq, PartialOrd, Ord)]
#[repr(u32)]
pub enum Error {
    /// The constructor's wait was not 1 to `MOST_HOURS` hours.
    HoursOutOfRange = 900,
    /// This wallet already has an album.
    AlreadyStarted = 901,
    /// This wallet has no album yet.
    NotStarted = 902,
    /// The wait since this wallet's last sticker is not over.
    TooEarly = 903,
    /// A kind is 0 to 11.
    NoSuchKind = 904,
    /// A swap gives one kind and wants another.
    SameKind = 905,
    /// This wallet's album does not hold the sticker it would give.
    NotInAlbum = 906,
    /// This wallet already has `MOST_OPEN` open swaps.
    TooManyOpen = 907,
    /// There are already `MOST_SWAPS` open swaps.
    BoardFull = 908,
    /// No open swap has this number: it was accepted or cancelled, or never made.
    SwapGone = 909,
    /// The swap asks for or gives another kind than the caller named.
    SwapDiffers = 910,
    /// Nobody accepts a swap of their own.
    OwnSwap = 911,
    /// In a swap's first `OLD_SWAP_DAYS` days, only the wallet that offered it cancels it.
    NotYourSwap = 912,
    /// Only a wallet (`G...`) opens an album, never another contract (`C...`).
    NotAWallet = 913,
}

/// One open swap. `gives` waits here, in no album.
#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Swap {
    /// The first swap is 1. A number is never used again.
    pub number: u32,
    pub wallet: Address,
    pub gives: u32,
    pub wants: u32,
    /// When it was offered, in seconds since 1970.
    pub offered_at: u64,
}

/// One wallet's album, as a page reads it.
#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Album {
    /// How many stickers of each kind, from kind 0. The ones that wait in a swap are not in it.
    pub counts: Vec<u32>,
    /// The kind of the last sticker this wallet took from the pile.
    pub newest: u32,
    /// From this moment on the wallet can take the next one, in seconds since 1970.
    pub next_take: u64,
    /// The wallet's own open swaps, the oldest first.
    pub open_swaps: Vec<Swap>,
}

/// The shared pile, as a page reads it.
#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Pile {
    /// How many stickers everybody together has taken.
    pub taken: u32,
    /// The next `PILE_SHOWN` kinds, in order.
    pub next: Vec<u32>,
    pub hours_between: u32,
    /// The network's own clock, in seconds since 1970.
    pub now: u64,
}

/// What the contract keeps of one wallet.
#[contracttype]
#[derive(Clone)]
struct AlbumRecord {
    counts: Vec<u32>,
    newest: u32,
    next_take: u64,
}

/// All open swaps, in one record that always has `MOST_SWAPS` places: the open
/// ones first, the oldest in front, then the empty places, which have number 0.
///
/// The network lets a change write only the records, and no more bytes than, its
/// trial run did, and hardly do more work. This record never gets longer, and an
/// offer always looks at every place (`count_open`), so when many people offer and
/// accept at the same moment, none of them fails because another came first.
#[contracttype]
#[derive(Clone)]
struct Board {
    last_number: u32,
    places: Vec<Swap>,
}

// Each key carries the app's own word, so none is one of OpenZeppelin's.
#[contracttype]
#[derive(Clone)]
enum DataKey {
    StickerHours,
    /// How many stickers left the pile.
    StickersTaken,
    StickerBoard,
    StickerAlbum(Address),
}

/// Stickers left the pile: the first ones of a new album, or one more.
#[contractevent]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Taken {
    #[topic]
    pub wallet: Address,
    pub kinds: Vec<u32>,
}

/// A swap opened: `gives` left the album and waits.
#[contractevent]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct SwapOffered {
    #[topic]
    pub number: u32,
    pub wallet: Address,
    pub gives: u32,
    pub wants: u32,
}

/// A swap was done: `gives` went to `accepted_by`, and `wants` to `offered_by`.
#[contractevent]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct SwapDone {
    #[topic]
    pub number: u32,
    pub offered_by: Address,
    pub accepted_by: Address,
    pub gives: u32,
    pub wants: u32,
}

/// A swap was cancelled: `gives` is back in the album of `wallet`, who offered it.
#[contractevent]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct SwapCancelled {
    #[topic]
    pub number: u32,
    pub wallet: Address,
    pub gives: u32,
}

#[contract]
pub struct StickerAlbum;

#[contractimpl]
impl StickerAlbum {
    /// Runs once, when the contract is published: checks and stores the wait between two stickers, lays out the empty board, and keeps the contract alive two weeks.
    pub fn __constructor(e: &Env, hours_between: u32) {
        if hours_between == 0 || hours_between > MOST_HOURS {
            panic_with_error!(e, Error::HoursOutOfRange);
        }
        let mut places = Vec::new(e);
        for _ in 0..MOST_SWAPS {
            places.push_back(empty_place(e));
        }
        let board = Board {
            last_number: 0,
            places,
        };
        keep_board(e, &board);
        let instance = e.storage().instance();
        instance.set(&DataKey::StickerHours, &hours_between);
        instance.set(&DataKey::StickersTaken, &0_u32);
        instance.extend_ttl(PUBLISH_KEEP, PUBLISH_KEEP);
    }

    /// The wallet only, signing this call, and only once: opens its album with the next four stickers of the pile, and answers their kinds. Another contract cannot open one.
    pub fn start(e: &Env, wallet: Address) -> Result<Vec<u32>, Error> {
        wallet.require_auth();
        if !is_wallet(&wallet) {
            return Err(Error::NotAWallet);
        }
        if album(e, &wallet).is_ok() {
            return Err(Error::AlreadyStarted);
        }
        let mut album = AlbumRecord {
            counts: Vec::from_array(e, [0; KINDS as usize]),
            newest: 0,
            next_take: 0,
        };
        let kinds = take(e, &mut album, FIRST_STICKERS);
        keep_album(e, &wallet, &album);
        Taken {
            wallet,
            kinds: kinds.clone(),
        }
        .publish(e);
        keep_contract_alive(e);
        Ok(kinds)
    }

    /// The wallet only, signing this call: takes the next sticker of the pile when its wait is over, and answers its kind.
    ///
    /// When two wallets take at the same moment, both get one: the later wallet
    /// gets the kind that comes after.
    pub fn take_next(e: &Env, wallet: Address) -> Result<u32, Error> {
        wallet.require_auth();
        let mut album = album(e, &wallet)?;
        if e.ledger().timestamp() < album.next_take {
            return Err(Error::TooEarly);
        }
        let kinds = take(e, &mut album, 1);
        keep_album(e, &wallet, &album);
        Taken { wallet, kinds }.publish(e);
        keep_contract_alive(e);
        Ok(album.newest)
    }

    /// The wallet only, signing this call: puts one `give` out of its album and asks for one `want`. Answers the swap's number.
    pub fn offer_swap(e: &Env, wallet: Address, give: u32, want: u32) -> Result<u32, Error> {
        wallet.require_auth();
        if give >= KINDS || want >= KINDS {
            return Err(Error::NoSuchKind);
        }
        if give == want {
            return Err(Error::SameKind);
        }
        let mut album = album(e, &wallet)?;
        remove(&mut album, give)?;
        let mut board = board(e);
        let (open, own) = count_open(&board, &wallet);
        if own >= MOST_OPEN {
            return Err(Error::TooManyOpen);
        }
        if open == MOST_SWAPS {
            return Err(Error::BoardFull);
        }
        let number = board.last_number + 1;
        let swap = Swap {
            number,
            wallet: wallet.clone(),
            gives: give,
            wants: want,
            offered_at: e.ledger().timestamp(),
        };
        board.last_number = number;
        board.places.set(open, swap);
        keep_board(e, &board);
        keep_album(e, &wallet, &album);
        SwapOffered {
            number,
            wallet,
            gives: give,
            wants: want,
        }
        .publish(e);
        keep_contract_alive(e);
        Ok(number)
    }

    /// The accepting wallet only, signing this call: gives one `give`, gets the waiting `get`, and the one who offered gets the `give`, all in one step.
    ///
    /// The caller names the swap and both kinds, and any other swap is refused:
    /// what a wallet signs says exactly what leaves its album and what comes in.
    pub fn accept_swap(
        e: &Env,
        wallet: Address,
        number: u32,
        give: u32,
        get: u32,
    ) -> Result<(), Error> {
        wallet.require_auth();
        let mut board = board(e);
        let (place, swap) = find(&board, number)?;
        if swap.wallet == wallet {
            return Err(Error::OwnSwap);
        }
        if swap.wants != give || swap.gives != get {
            return Err(Error::SwapDiffers);
        }
        let mut mine = album(e, &wallet)?;
        remove(&mut mine, give)?;
        add(&mut mine, get);
        let mut theirs = album(e, &swap.wallet)?;
        add(&mut theirs, give);
        close(e, &mut board, place);
        keep_board(e, &board);
        keep_album(e, &wallet, &mine);
        keep_album(e, &swap.wallet, &theirs);
        SwapDone {
            number,
            offered_by: swap.wallet,
            accepted_by: wallet,
            gives: get,
            wants: give,
        }
        .publish(e);
        keep_contract_alive(e);
        Ok(())
    }

    /// Ends a swap, and its sticker goes back into the album it came from. The wallet that offered it may do this at any time, and any wallet once the swap is `OLD_SWAP_DAYS` days old. `wallet` signs this call.
    pub fn cancel_swap(e: &Env, wallet: Address, number: u32) -> Result<(), Error> {
        wallet.require_auth();
        let mut board = board(e);
        let (place, swap) = find(&board, number)?;
        let old_from = swap.offered_at + u64::from(OLD_SWAP_DAYS) * 86_400;
        if swap.wallet != wallet && e.ledger().timestamp() < old_from {
            return Err(Error::NotYourSwap);
        }
        let mut home = album(e, &swap.wallet)?;
        add(&mut home, swap.gives);
        close(e, &mut board, place);
        keep_board(e, &board);
        keep_album(e, &swap.wallet, &home);
        SwapCancelled {
            number,
            wallet: swap.wallet,
            gives: swap.gives,
        }
        .publish(e);
        keep_contract_alive(e);
        Ok(())
    }

    /// Anyone: the album of `wallet`, or nothing when it has not started one.
    pub fn album_of(e: &Env, wallet: Address) -> Option<Album> {
        let AlbumRecord {
            counts,
            newest,
            next_take,
        } = album(e, &wallet).ok()?;
        let mut mine = Vec::new(e);
        for swap in open_swaps(&board(e)).filter(|swap| swap.wallet == wallet) {
            mine.push_back(swap);
        }
        Some(Album {
            counts,
            newest,
            next_take,
            open_swaps: mine,
        })
    }

    /// Anyone: every open swap, the oldest first, at most `MOST_SWAPS`.
    pub fn swaps(e: &Env) -> Vec<Swap> {
        let board = board(e);
        let open = open_swaps(&board).count() as u32;
        board.places.slice(0..open)
    }

    /// Anyone: how many stickers were taken, which kinds come next, the wait and the network's clock.
    pub fn pile(e: &Env) -> Pile {
        let taken = taken(e);
        let mut next = Vec::new(e);
        for sticker in taken..taken + PILE_SHOWN {
            next.push_back(sticker % KINDS);
        }
        Pile {
            taken,
            next,
            hours_between: hours_between(e),
            now: e.ledger().timestamp(),
        }
    }
}

fn hours_between(e: &Env) -> u32 {
    e.storage().instance().get(&DataKey::StickerHours).unwrap()
}

fn taken(e: &Env) -> u32 {
    e.storage().instance().get(&DataKey::StickersTaken).unwrap()
}

/// Moves the next `how_many` stickers from the pile into the album, starts its wait, and answers their kinds.
fn take(e: &Env, album: &mut AlbumRecord, how_many: u32) -> Vec<u32> {
    let first = taken(e);
    let mut kinds = Vec::new(e);
    for sticker in first..first + how_many {
        let kind = sticker % KINDS;
        add(album, kind);
        album.newest = kind;
        kinds.push_back(kind);
    }
    e.storage()
        .instance()
        .set(&DataKey::StickersTaken, &(first + how_many));
    album.next_take = e.ledger().timestamp() + u64::from(hours_between(e)) * 3_600;
    kinds
}

/// Whether the address is a wallet's (`G...`) and not a contract's (`C...`), which is
/// shorter: on the board it would change the record's length.
fn is_wallet(address: &Address) -> bool {
    address.to_string().to_bytes().first() == Some(b'G')
}

fn album(e: &Env, wallet: &Address) -> Result<AlbumRecord, Error> {
    let name = DataKey::StickerAlbum(wallet.clone());
    e.storage().persistent().get(&name).ok_or(Error::NotStarted)
}

fn add(album: &mut AlbumRecord, kind: u32) {
    let held = album.counts.get_unchecked(kind);
    album.counts.set(kind, held + 1);
}

fn remove(album: &mut AlbumRecord, kind: u32) -> Result<(), Error> {
    let held = album.counts.get_unchecked(kind);
    if held == 0 {
        return Err(Error::NotInAlbum);
    }
    album.counts.set(kind, held - 1);
    Ok(())
}

fn board(e: &Env) -> Board {
    e.storage()
        .persistent()
        .get(&DataKey::StickerBoard)
        .unwrap()
}

/// The open swaps, the oldest first.
fn open_swaps(board: &Board) -> impl Iterator<Item = Swap> {
    board.places.iter().take_while(|swap| swap.number > 0)
}

/// How many swaps are open, and how many of them are the wallet's own.
///
/// It looks at the empty places too, so an offer takes the same work on a full
/// board as on an empty one.
fn count_open(board: &Board, wallet: &Address) -> (u32, u32) {
    let (mut open, mut own) = (0, 0);
    for swap in board.places.iter() {
        open += u32::from(swap.number > 0);
        own += u32::from(swap.wallet == *wallet);
    }
    (open, own)
}

/// An open swap and its place on the board. A swap only ever moves up, so the real
/// run never looks further for it than the trial run did.
fn find(board: &Board, number: u32) -> Result<(u32, Swap), Error> {
    (0..)
        .zip(open_swaps(board))
        .find(|(_, swap)| swap.number == number)
        .ok_or(Error::SwapGone)
}

/// Takes a swap off the board. The later ones move up, and an empty place comes in at the end.
fn close(e: &Env, board: &mut Board, place: u32) {
    board.places.remove_unchecked(place);
    board.places.push_back(empty_place(e));
}

fn empty_place(e: &Env) -> Swap {
    Swap {
        number: 0,
        wallet: Address::from_str(e, NOBODY),
        gives: 0,
        wants: 0,
        offered_at: 0,
    }
}

/// Writes the board and tops up its life.
fn keep_board(e: &Env, board: &Board) {
    let records = e.storage().persistent();
    records.set(&DataKey::StickerBoard, board);
    records.extend_ttl(&DataKey::StickerBoard, RECORD_TOP_UP_BELOW, RECORD_KEEP);
}

/// Writes a wallet's album and tops up its life.
fn keep_album(e: &Env, wallet: &Address, album: &AlbumRecord) {
    let name = DataKey::StickerAlbum(wallet.clone());
    let records = e.storage().persistent();
    records.set(&name, album);
    records.extend_ttl(&name, RECORD_TOP_UP_BELOW, RECORD_KEEP);
}

fn keep_contract_alive(e: &Env) {
    e.storage()
        .instance()
        .extend_ttl(CONTRACT_TOP_UP_BELOW, CONTRACT_KEEP);
}
