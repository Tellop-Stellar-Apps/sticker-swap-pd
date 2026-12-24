/**
 * The app's calls to its `album` contract (`contracts/album/`): one pile of
 * stickers for everybody, and swaps in which both albums change in one step.
 *
 *  - Readings, nothing signed: {@link readAlbum}, {@link readSwaps} and
 *    {@link readPile}.
 *  - Changes, signed in the connected wallet: {@link startAlbum},
 *    {@link takeSticker}, {@link offerSwap}, {@link acceptSwap} and
 *    {@link cancelSwap}. Each goes through `changeContract`, so a slow network
 *    never makes a person send the same change twice.
 *
 * Every answer from the network is checked for its shape; any other shape is
 * `unexpected-answer`. A kind of sticker is a number from 0 to 11, and times are
 * seconds since 1970. The contract's address comes from
 * `loadContractRecord('album')` on the server; never written here.
 */

import { changeContract } from './change.ts';
import type { ChangeEnd, OnStage } from './change.ts';
import { readContract } from './contract.ts';
import type { ContractArgument } from './contract.ts';
import { isRecord } from './http.ts';
import { isAccountAddress } from './network.ts';
import type { Endpoints, StellarProblem } from './network.ts';

/* The contract's own limits (`contracts/album/src/lib.rs`). */
export const KINDS = 12;
/** How many stickers a new album starts with. */
export const FIRST_STICKERS = 4;
/** How many of the next kinds the pile shows. */
export const PILE_SHOWN = 6;
export const HOURS_MOST = 168;
/** The most open swaps of one wallet, and of everybody together. */
export const OPEN_MOST = 3;
export const SWAPS_MOST = 60;
/** From this many days on, anyone may cancel a swap that nobody accepted. */
export const OLD_SWAP_DAYS = 7;

/** Why the contract said no: the `code` beside `call-refused`. 900 can only meet the one who publishes, 913 only another contract. */
export const ALBUM_REFUSALS = Object.freeze({
  alreadyStarted: 901,
  notStarted: 902,
  tooEarly: 903,
  noSuchKind: 904,
  sameKind: 905,
  notInAlbum: 906,
  tooManyOpen: 907,
  boardFull: 908,
  swapGone: 909,
  swapDiffers: 910,
  ownSwap: 911,
  notYourSwap: 912,
  notAWallet: 913,
});

/** A reading that did not go ahead, and why. `code` is the contract's own number when it refused. */
export type AlbumProblem = { readonly ok: false; readonly reason: StellarProblem; readonly code?: number };

/** One open swap. The sticker it gives waits in the contract, in no album. */
export type Swap = {
  /** From 1. A number is never used again. */
  readonly number: number;
  readonly wallet: string;
  /** The kind that waits, and the kind asked for it. */
  readonly gives: number;
  readonly wants: number;
  /** When it was offered. */
  readonly offeredAt: number;
};

export type Album = {
  /** How many stickers of each kind, from kind 0: always {@link KINDS} numbers. */
  readonly counts: readonly number[];
  /** The kind of the last sticker this wallet took from the pile. */
  readonly newest: number;
  /** From this moment on the wallet can take the next one. */
  readonly nextTake: number;
  /** The wallet's own open swaps, the oldest first: at most {@link OPEN_MOST}. */
  readonly openSwaps: readonly Swap[];
};

export type Pile = {
  /** How many stickers everybody together has taken. */
  readonly taken: number;
  /** The next {@link PILE_SHOWN} kinds, in order. */
  readonly next: readonly number[];
  readonly hoursBetween: number;
  /** The network's own clock. */
  readonly now: number;
};

/** `album` is `null` when the wallet has not started one. */
export type AlbumReading = { readonly ok: true; readonly album: Album | null } | AlbumProblem;
export type SwapsReading = { readonly ok: true; readonly swaps: readonly Swap[] } | AlbumProblem;
export type PileReading = { readonly ok: true; readonly pile: Pile } | AlbumProblem;

const UNEXPECTED: AlbumProblem = Object.freeze({ ok: false, reason: 'unexpected-answer' });

function problemOf(answer: { readonly reason: StellarProblem; readonly code?: number }): AlbumProblem {
  return answer.code === undefined ? { ok: false, reason: answer.reason } : { ok: false, reason: answer.reason, code: answer.code };
}

/* ------------------------------------------------------------------------ */
/* Plain sums                                                               */
/* ------------------------------------------------------------------------ */

/** How many of the {@link KINDS} places have a sticker: all of them is a full album. A sticker that waits in a swap fills no place. */
export function placesFilled(album: Pick<Album, 'counts'>): number {
  return album.counts.filter((count) => count > 0).length;
}

/** How many seconds are left until the wallet can take the next sticker: 0 when it can. By the network's clock, not the browser's. */
export function secondsLeft(album: Pick<Album, 'nextTake'>, pile: Pick<Pile, 'now'>): number {
  return Math.max(0, album.nextTake - pile.now);
}

/**
 * What a swap is for this wallet:
 *  - `ready`: the album holds the sticker it asks for, so the wallet can do it;
 *  - `not-held`: the album does not hold that sticker (or there is no album yet);
 *  - `own`: the wallet offered it, and can cancel it.
 *
 * A wallet can also cancel another's swap when {@link isOld} says so.
 */
export type SwapFor = 'ready' | 'not-held' | 'own';

export function swapFor(swap: Swap, wallet: string | null, album: Pick<Album, 'counts'> | null): SwapFor {
  if (swap.wallet === wallet) return 'own';
  return album !== null && (album.counts[swap.wants] ?? 0) > 0 ? 'ready' : 'not-held';
}

/** Whether anyone may cancel the swap now, which sends its sticker back into the album it came from. By the network's clock, not the browser's. */
export function isOld(swap: Pick<Swap, 'offeredAt'>, pile: Pick<Pile, 'now'>): boolean {
  return pile.now >= swap.offeredAt + OLD_SWAP_DAYS * 86_400;
}

/** The swaps this wallet can do first, then the others, then its own. Each group keeps the oldest first. */
export function sortSwaps(swaps: readonly Swap[], wallet: string | null, album: Pick<Album, 'counts'> | null): readonly Swap[] {
  const order: readonly SwapFor[] = ['ready', 'not-held', 'own'];
  return order.flatMap((group) => swaps.filter((swap) => swapFor(swap, wallet, album) === group));
}

/* ------------------------------------------------------------------------ */
/* Shapes                                                                   */
/* ------------------------------------------------------------------------ */

/** A whole number as the network gives a 32-bit one. */
function isWhole(value: unknown, least = 0, most = 4_294_967_295): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= least && value <= most;
}

function isKind(value: unknown): value is number {
  return isWhole(value, 0, KINDS - 1);
}

/** The last second a JavaScript date can hold. */
const LAST_SECOND = BigInt(8_640_000_000_000);

/** A moment as the network gives it, or `null` when it is none. */
function secondsFrom(value: unknown): number | null {
  return typeof value === 'bigint' && value >= BigInt(0) && value <= LAST_SECOND ? Number(value) : null;
}

function swapFrom(value: unknown): Swap | null {
  if (!isRecord(value)) return null;
  const { number, wallet, gives, wants } = value;
  if (!isWhole(number, 1) || !isAccountAddress(wallet)) return null;
  const offeredAt = secondsFrom(value.offered_at);
  if (!isKind(gives) || !isKind(wants) || gives === wants || offeredAt === null) return null;
  return { number, wallet, gives, wants, offeredAt };
}

/** A list of at most `most` swaps, the oldest first. */
function swapsFrom(value: unknown, most: number): readonly Swap[] | null {
  if (!Array.isArray(value) || value.length > most) return null;
  const swaps: Swap[] = [];
  for (const each of value) {
    const swap = swapFrom(each);
    if (swap === null || swap.number <= (swaps.at(-1)?.number ?? 0)) return null;
    swaps.push(swap);
  }
  return swaps;
}

function albumFrom(value: unknown, wallet: string): Album | null {
  if (!isRecord(value)) return null;
  const { counts, newest } = value;
  if (!Array.isArray(counts) || counts.length !== KINDS || !counts.every((count) => isWhole(count)) || !isKind(newest)) return null;
  const nextTake = secondsFrom(value.next_take);
  const openSwaps = swapsFrom(value.open_swaps, OPEN_MOST);
  if (nextTake === null || openSwaps === null || openSwaps.some((swap) => swap.wallet !== wallet)) return null;
  return { counts, newest, nextTake, openSwaps };
}

function pileFrom(value: unknown): Pile | null {
  if (!isRecord(value)) return null;
  const { taken, next, hours_between: hoursBetween } = value;
  const now = secondsFrom(value.now);
  if (!isWhole(taken) || !isWhole(hoursBetween, 1, HOURS_MOST) || now === null) return null;
  // The pile goes round in order, so its next kinds follow from what was taken.
  if (!Array.isArray(next) || next.length !== PILE_SHOWN || next.some((kind, at) => kind !== (taken + at) % KINDS)) return null;
  return { taken, next, hoursBetween, now };
}

const address = (value: string): ContractArgument => ({ type: 'address', value });
const whole = (value: number): ContractArgument => ({ type: 'u32', value: BigInt(value) });

/* ------------------------------------------------------------------------ */
/* Readings                                                                 */
/* ------------------------------------------------------------------------ */

/** The album of `wallet`, or `null` when it has not started one. */
export async function readAlbum(contractId: string, wallet: string, endpoints?: Endpoints): Promise<AlbumReading> {
  if (!isAccountAddress(wallet)) return { ok: false, reason: 'invalid-address' };
  const reading = await readContract(contractId, 'album_of', [address(wallet)], endpoints);
  if (!reading.ok) return problemOf(reading);
  if (reading.value === null || reading.value === undefined) return { ok: true, album: null };
  const album = albumFrom(reading.value, wallet);
  return album === null ? UNEXPECTED : { ok: true, album };
}

/** Every open swap, the oldest first: at most {@link SWAPS_MOST}, so one reading has them all. */
export async function readSwaps(contractId: string, endpoints?: Endpoints): Promise<SwapsReading> {
  const reading = await readContract(contractId, 'swaps', [], endpoints);
  if (!reading.ok) return problemOf(reading);
  const swaps = swapsFrom(reading.value, SWAPS_MOST);
  return swaps === null ? UNEXPECTED : { ok: true, swaps };
}

/** How many stickers were taken, which kinds come next, the wait and the network's clock. */
export async function readPile(contractId: string, endpoints?: Endpoints): Promise<PileReading> {
  const reading = await readContract(contractId, 'pile', [], endpoints);
  if (!reading.ok) return problemOf(reading);
  const pile = pileFrom(reading.value);
  return pile === null ? UNEXPECTED : { ok: true, pile };
}

/* ------------------------------------------------------------------------ */
/* Changes                                                                  */
/* ------------------------------------------------------------------------ */

const NO_STAGES: OnStage = () => {};
const INVALID_VALUE: ChangeEnd = Object.freeze({ ok: false, reason: 'invalid-value', hash: null });

/** Opens the connected wallet's album with the next {@link FIRST_STICKERS} stickers of the pile: {@link readAlbum} then shows which. */
export async function startAlbum(contractId: string, wallet: string, onStage: OnStage = NO_STAGES, endpoints?: Endpoints): Promise<ChangeEnd> {
  return changeContract(contractId, 'start', [address(wallet)], wallet, onStage, endpoints);
}

/**
 * Takes the next sticker of the pile. When someone else took one a moment
 * before, this wallet gets the kind after it, so read `newest` of
 * {@link readAlbum} to say which one it got.
 */
export async function takeSticker(contractId: string, wallet: string, onStage: OnStage = NO_STAGES, endpoints?: Endpoints): Promise<ChangeEnd> {
  return changeContract(contractId, 'take_next', [address(wallet)], wallet, onStage, endpoints);
}

/** Puts one `give` out of the connected wallet's album and asks for one `want`. */
export async function offerSwap(
  contractId: string,
  wallet: string,
  give: number,
  want: number,
  onStage: OnStage = NO_STAGES,
  endpoints?: Endpoints,
): Promise<ChangeEnd> {
  if (!isKind(give) || !isKind(want) || give === want) return INVALID_VALUE;
  return changeContract(contractId, 'offer_swap', [address(wallet), whole(give), whole(want)], wallet, onStage, endpoints);
}

/**
 * The connected wallet does somebody's swap: both albums change, or neither.
 * Give it the swap exactly as the page showed it: the call names what this
 * wallet gives and gets, and the contract refuses anything else.
 */
export async function acceptSwap(
  contractId: string,
  wallet: string,
  swap: Pick<Swap, 'number' | 'gives' | 'wants'>,
  onStage: OnStage = NO_STAGES,
  endpoints?: Endpoints,
): Promise<ChangeEnd> {
  const { number, gives, wants } = swap;
  if (!isWhole(number, 1) || !isKind(gives) || !isKind(wants)) return INVALID_VALUE;
  // This wallet gives what the swap wants, and gets what the swap gives.
  const args = [address(wallet), whole(number), whole(wants), whole(gives)];
  return changeContract(contractId, 'accept_swap', args, wallet, onStage, endpoints);
}

/**
 * Ends a swap, and its sticker goes back into the album it came from. The
 * wallet that offered it can do this at any time, and any wallet once
 * {@link isOld} says so.
 */
export async function cancelSwap(
  contractId: string,
  wallet: string,
  number: number,
  onStage: OnStage = NO_STAGES,
  endpoints?: Endpoints,
): Promise<ChangeEnd> {
  if (!isWhole(number, 1)) return INVALID_VALUE;
  return changeContract(contractId, 'cancel_swap', [address(wallet), whole(number)], wallet, onStage, endpoints);
}
