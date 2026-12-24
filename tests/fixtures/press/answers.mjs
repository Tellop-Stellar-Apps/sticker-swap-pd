/** What the stand-in test network answers to this app's own questions; `state.landed` names the calls that went through. */

import { scValToNative, xdr } from '@stellar/stellar-sdk';

import { scAddress, scU64 } from '../stellar/fake-network.mjs';

export const u32 = (value) => xdr.ScVal.scvU32(value);
export const text = (value) => xdr.ScVal.scvString(value);
export const list = (values) => xdr.ScVal.scvVec(values);
/** A record as a contract answers it: its names in order. */
export const record = (fields) =>
  xdr.ScVal.scvMap(
    Object.keys(fields)
      .sort()
      .map((name) => new xdr.ScMapEntry({ key: xdr.ScVal.scvSymbol(name), val: fields[name] })),
  );
export const XLM = BigInt(10_000_000);
export const times = (state, name) => state.landed.filter((landed) => landed === name).length;

const DAY = 86_400;
const KINDS = 12;

/**
 * A stand-in for the `album` contract that keeps what is done in it, with the
 * contract's own numbers for "no". `albums` start it by wallet, as
 * `{ held: { kind: count }, nextTake }`, and `swaps` as `{ wallet, gives, wants, daysAgo }`,
 * the oldest first. A change is carried out once the network says it went
 * through, so a slow network shows the old album until then.
 */
export function standInAlbum({ taken = 0, hoursBetween = 24, now = 1_795_515_600, albums = {}, swaps = [] } = {}) {
  const kept = new Map(
    Object.entries(albums).map(([wallet, { held = {}, nextTake = 0 }]) => [wallet, { counts: Array.from({ length: KINDS }, (_, kind) => held[kind] ?? 0), nextTake, newest: 0 }]),
  );
  const pile = { taken, now };
  let open = swaps.map(({ daysAgo = 0, ...swap }, at) => ({ ...swap, number: at + 1, at: now - daysAgo * DAY }));
  let numbers = swaps.length;
  let next = null;
  let done = 0;

  const takeOne = (album) => {
    album.newest = pile.taken % KINDS;
    album.counts[album.newest] += 1;
    pile.taken += 1;
  };
  const swapOf = ({ number, wallet, gives, wants, at }) =>
    record({ number: u32(number), wallet: scAddress(wallet), gives: u32(gives), wants: u32(wants), offered_at: scU64(at) });
  const later = (work) => {
    next = work;
    return xdr.ScVal.scvVoid();
  };
  const without = (number) => {
    open = open.filter((swap) => swap.number !== number);
  };

  const answer = ({ name: call, args }, state) => {
    if (state.landed.length > done) {
      done = state.landed.length;
      next?.();
      next = null;
    }
    const [wallet, a, b, c] = args.map((arg) => scValToNative(arg));
    const album = kept.get(wallet);
    if (call === 'pile') {
      return record({ taken: u32(pile.taken), next: list(Array.from({ length: 6 }, (_, at) => u32((pile.taken + at) % KINDS))), hours_between: u32(hoursBetween), now: scU64(pile.now) });
    }
    if (call === 'swaps') return list(open.map(swapOf));
    if (call === 'album_of') {
      if (album === undefined) return xdr.ScVal.scvVoid();
      return record({ counts: list(album.counts.map(u32)), newest: u32(album.newest), next_take: scU64(album.nextTake), open_swaps: list(open.filter((swap) => swap.wallet === wallet).map(swapOf)) });
    }
    if (call === 'start') {
      if (album !== undefined) return { refused: 901 };
      return later(() => {
        const made = { counts: Array(KINDS).fill(0), newest: 0, nextTake: pile.now + hoursBetween * 3_600 };
        kept.set(wallet, made);
        for (let at = 0; at < 4; at += 1) takeOne(made);
      });
    }
    const swap = open.find(({ number }) => number === a);
    if (call === 'cancel_swap') {
      if (swap === undefined) return { refused: 909 };
      if (swap.wallet !== wallet && pile.now < swap.at + 7 * DAY) return { refused: 912 };
      return later(() => {
        without(a);
        kept.get(swap.wallet).counts[swap.gives] += 1;
      });
    }
    if (album === undefined) return { refused: 902 };
    if (call === 'take_next') {
      if (pile.now < album.nextTake) return { refused: 903 };
      return later(() => {
        takeOne(album);
        album.nextTake = pile.now + hoursBetween * 3_600;
      });
    }
    if (call === 'offer_swap') {
      if (album.counts[a] === 0) return { refused: 906 };
      if (open.filter((each) => each.wallet === wallet).length === 3) return { refused: 907 };
      if (open.length === 60) return { refused: 908 };
      return later(() => {
        album.counts[a] -= 1;
        numbers += 1;
        open.push({ number: numbers, wallet, gives: a, wants: b, at: pile.now });
      });
    }
    if (call !== 'accept_swap') throw new Error(`no answer written for ${call}`);
    if (swap === undefined) return { refused: 909 };
    if (swap.wallet === wallet) return { refused: 911 };
    if (swap.wants !== b || swap.gives !== c) return { refused: 910 };
    if (album.counts[b] === 0) return { refused: 906 };
    return later(() => {
      without(a);
      album.counts[b] -= 1;
      album.counts[c] += 1;
      kept.get(swap.wallet).counts[b] += 1;
    });
  };

  return {
    answer,
    counts: (wallet) => kept.get(wallet)?.counts,
    /** What other people do meanwhile. */
    othersTake: (count) => {
      pile.taken += count;
    },
    othersClose: without,
    timePasses: (seconds) => {
      pile.now += seconds;
    },
  };
}
