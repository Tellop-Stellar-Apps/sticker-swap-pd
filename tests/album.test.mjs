/**
 * The app's calls to its album contract (`lib/stellar/album.ts`), against the
 * kit's stand-in networks. Nothing reaches the network.
 *
 * Held here: each reading is one read-only call whose answer is checked part by
 * part; a swap is accepted by its number and by exactly what the wallet gives
 * and gets; refusals keep their numbers; a slow network never takes a second
 * change.
 */

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

import { scValToNative, xdr } from '@stellar/stellar-sdk';

import { list, record, text, times, u32 } from './fixtures/press/answers.mjs';
import { browser, standInNetwork } from './fixtures/press/page.mjs';
import {
  CONTRACT_ID,
  ENDPOINTS,
  FRIEND,
  WALLET,
  installFakeNetwork,
  invocationOf,
  ledgerEntriesForAccount,
  readBack,
  scAddress,
  scI128,
  scU64,
  simulationError,
  simulationSuccess,
} from './fixtures/stellar/fake-network.mjs';

const {
  ALBUM_REFUSALS,
  FIRST_STICKERS,
  HOURS_MOST,
  KINDS,
  OLD_SWAP_DAYS,
  OPEN_MOST,
  PILE_SHOWN,
  SWAPS_MOST,
  acceptSwap,
  cancelSwap,
  isOld,
  offerSwap,
  placesFilled,
  readAlbum,
  readPile,
  readSwaps,
  secondsLeft,
  sortSwaps,
  startAlbum,
  swapFor,
  takeSticker,
} = await import('../lib/stellar/album.ts');

const ME = WALLET.publicKey();
const ADA = FRIEND.publicKey();
const NOW = 1_798_100_000;
const nothing = xdr.ScVal.scvVoid();

/** Swap 7: Ada gives kind 0 and wants kind 4. */
const swapAnswer = (changed = {}) => record({ number: u32(7), wallet: scAddress(ADA), gives: u32(0), wants: u32(4), offered_at: scU64(NOW - 60), ...changed });
const SWAP = { number: 7, wallet: ADA, gives: 0, wants: 4, offeredAt: NOW - 60 };

const COUNTS = [0, 0, 0, 0, 2, 1, 1, 1, 0, 0, 0, 0];
const albumAnswer = (changed = {}) =>
  record({
    counts: list(COUNTS.map(u32)),
    newest: u32(7),
    next_take: scU64(NOW + 3_600),
    open_swaps: list([swapAnswer({ wallet: scAddress(ME) })]),
    ...changed,
  });

const pileAnswer = (changed = {}) =>
  record({ taken: u32(20), next: list([8, 9, 10, 11, 0, 1].map(u32)), hours_between: u32(24), now: scU64(NOW), ...changed });

/** Runs `check` on a network that answers every trial run by `answer(call)`, and gives the calls it was asked. */
async function onNetwork(answer, check) {
  const network = installFakeNetwork();
  const asked = [];
  network.rpc('getLedgerEntries', () => ledgerEntriesForAccount(WALLET));
  network.rpc('simulateTransaction', ({ transaction }) => {
    const call = invocationOf(readBack(transaction));
    asked.push({ name: call.name, args: call.args.map(scValToNative) });
    const value = answer(call);
    return value instanceof xdr.ScVal ? simulationSuccess(value) : value;
  });
  try {
    await check(network);
  } finally {
    network.restore();
  }
  assert.deepEqual(network.unexpected, []);
  return asked;
}

const INVALID = { ok: false, reason: 'invalid-value', hash: null };

/** `read` answers `unexpected-answer` for each of these answers. */
async function refusesEach(read, answers) {
  for (const [what, answer] of answers) {
    await onNetwork(() => answer, async () => assert.deepEqual(await read(), { ok: false, reason: 'unexpected-answer' }, what));
  }
}

/** Each wrong part in turn, in an answer that is right otherwise. */
const eachWrong = (answer, wrong) =>
  Object.entries(wrong).flatMap(([name, values]) => values.map((value, at) => [`${name} ${at}`, answer({ [name]: value })]));

test('the contract and this file agree on every limit and every refusal number', () => {
  const source = readFileSync(new URL('../contracts/album/src/lib.rs', import.meta.url), 'utf8');
  const limit = (name) => Number(new RegExp(`const ${name}: u32 = (\\d+);`, 'u').exec(source)[1]);
  assert.deepEqual(
    ['KINDS', 'FIRST_STICKERS', 'PILE_SHOWN', 'MOST_HOURS', 'MOST_OPEN', 'MOST_SWAPS', 'OLD_SWAP_DAYS'].map(limit),
    [KINDS, FIRST_STICKERS, PILE_SHOWN, HOURS_MOST, OPEN_MOST, SWAPS_MOST, OLD_SWAP_DAYS],
  );
  const refusals = [...source.matchAll(/^ {4}([A-Z]\w+) = (9\d\d),$/gmu)].map(([, name, number]) => [name[0].toLowerCase() + name.slice(1), Number(number)]);
  assert.equal(refusals.length, 14);
  assert.deepEqual(Object.fromEntries(refusals.filter(([, number]) => number > 900)), { ...ALBUM_REFUSALS });
});

/* ---- Readings ---- */

test('an album is one reading, in the page’s own names', async () => {
  const asked = await onNetwork(() => albumAnswer(), async () => {
    assert.deepEqual(await readAlbum(CONTRACT_ID, ME, ENDPOINTS), {
      ok: true,
      album: { counts: COUNTS, newest: 7, nextTake: NOW + 3_600, openSwaps: [{ ...SWAP, wallet: ME }] },
    });
  });
  assert.deepEqual(asked, [{ name: 'album_of', args: [ME] }]);
  await onNetwork(() => nothing, async () => assert.deepEqual(await readAlbum(CONTRACT_ID, ME, ENDPOINTS), { ok: true, album: null }));
  assert.deepEqual(await readAlbum(CONTRACT_ID, 'nobody', ENDPOINTS), { ok: false, reason: 'invalid-address' });
});

test('an album with any wrong part is an unexpected answer', async () => {
  const mine = (number) => swapAnswer({ number: u32(number), wallet: scAddress(ME) });
  const wrong = {
    counts: [u32(1), list([]), list(COUNTS.slice(1).map(u32)), list([...COUNTS, 0].map(u32)), list(COUNTS.map(scI128))],
    newest: [u32(KINDS), scI128(1)],
    next_take: [u32(5), scI128(-1), scU64(8_640_000_000_001)],
    open_swaps: [u32(1), list([swapAnswer()]), list([1, 2, 3, 4].map(mine)), list([mine(2), mine(1)])],
  };
  await refusesEach(() => readAlbum(CONTRACT_ID, ME, ENDPOINTS), [['a list', list([])], ...eachWrong(albumAnswer, wrong)]);
  for (const edge of [{ open_swaps: list([]) }, { open_swaps: list([1, 2, 3].map(mine)) }, { newest: u32(0) }, { newest: u32(11) }]) {
    await onNetwork(() => albumAnswer(edge), async () => assert.equal((await readAlbum(CONTRACT_ID, ME, ENDPOINTS)).ok, true));
  }
});

test('every open swap comes in one reading, the oldest first', async () => {
  const many = (length) => list(Array.from({ length }, (_, at) => swapAnswer({ number: u32(at + 1) })));
  const asked = await onNetwork(() => list([swapAnswer(), swapAnswer({ number: u32(9), wallet: scAddress(ME) })]), async () => {
    assert.deepEqual(await readSwaps(CONTRACT_ID, ENDPOINTS), { ok: true, swaps: [SWAP, { ...SWAP, number: 9, wallet: ME }] });
  });
  assert.deepEqual(asked, [{ name: 'swaps', args: [] }]);
  for (const length of [0, SWAPS_MOST]) {
    await onNetwork(() => many(length), async () => assert.equal((await readSwaps(CONTRACT_ID, ENDPOINTS)).swaps.length, length));
  }
  const wrong = {
    number: [u32(0), scI128(7)],
    wallet: [text('a wallet')],
    gives: [u32(KINDS), u32(4)],
    wants: [u32(KINDS), nothing],
    offered_at: [u32(5), nothing],
  };
  await refusesEach(() => readSwaps(CONTRACT_ID, ENDPOINTS), [
    ['too many', many(SWAPS_MOST + 1)],
    ['not a list', swapAnswer()],
    ['the same number twice', list([swapAnswer(), swapAnswer()])],
    ['the newest first', list([swapAnswer(), swapAnswer({ number: u32(6) })])],
    ...eachWrong(swapAnswer, wrong).map(([what, swap]) => [what, list([swap])]),
  ]);
});

test('the pile tells what comes next, and the next kinds must follow from what was taken', async () => {
  const asked = await onNetwork(() => pileAnswer(), async () => {
    assert.deepEqual(await readPile(CONTRACT_ID, ENDPOINTS), { ok: true, pile: { taken: 20, next: [8, 9, 10, 11, 0, 1], hoursBetween: 24, now: NOW } });
  });
  assert.deepEqual(asked, [{ name: 'pile', args: [] }]);
  const wrong = {
    taken: [u32(21), scI128(20)],
    next: [list([8, 9, 10, 11, 0].map(u32)), list([8, 9, 10, 11, 1, 0].map(u32)), u32(8)],
    hours_between: [u32(0), u32(HOURS_MOST + 1)],
    now: [u32(1), nothing],
  };
  await refusesEach(() => readPile(CONTRACT_ID, ENDPOINTS), [['nothing', nothing], ...eachWrong(pileAnswer, wrong)]);
});

/* ---- Plain sums ---- */

test('an album is full when all twelve places have a sticker', () => {
  assert.equal(placesFilled({ counts: COUNTS }), 4);
  assert.equal(placesFilled({ counts: Array(KINDS).fill(1) }), KINDS);
  assert.equal(placesFilled({ counts: [0, ...Array(KINDS - 1).fill(5)] }), KINDS - 1);
});

test('the wait ends at its second, by the network’s clock', () => {
  const left = (now) => secondsLeft({ nextTake: NOW }, { now });
  assert.deepEqual([left(NOW - 3_600), left(NOW - 1), left(NOW), left(NOW + 1)], [3_600, 1, 0, 0]);
});

test('anyone may cancel a swap from its seventh day on, by the network’s clock', () => {
  const old = (now) => isOld({ offeredAt: NOW }, { now });
  const week = 7 * 86_400;
  assert.deepEqual([old(NOW), old(NOW + week - 1), old(NOW + week), old(NOW + 2 * week)], [false, false, true, true]);
});

test('the swaps a wallet can do come first, and its own come last', () => {
  const swaps = [
    { number: 1, wallet: ME, gives: 5, wants: 4 },
    { number: 2, wallet: ADA, gives: 1, wants: 9 },
    { number: 3, wallet: ADA, gives: 0, wants: 4 },
    { number: 4, wallet: ADA, gives: 2, wants: 8 },
    { number: 5, wallet: ADA, gives: 3, wants: 7 },
  ];
  const album = { counts: COUNTS };
  assert.deepEqual(swaps.map((swap) => swapFor(swap, ME, album)), ['own', 'not-held', 'ready', 'not-held', 'ready']);
  assert.deepEqual(sortSwaps(swaps, ME, album).map(({ number }) => number), [3, 5, 2, 4, 1]);
  // No wallet, or a wallet that has not started: the order they came in.
  assert.deepEqual(sortSwaps(swaps, null, null).map(({ number }) => number), [1, 2, 3, 4, 5]);
  assert.equal(swapFor(swaps[2], ME, null), 'not-held');
});

/* ---- Changes ---- */

const CHANGES = [
  ['start', (...rest) => startAlbum(CONTRACT_ID, ME, ...rest), [ME]],
  ['take_next', (...rest) => takeSticker(CONTRACT_ID, ME, ...rest), [ME]],
  ['offer_swap', (...rest) => offerSwap(CONTRACT_ID, ME, 4, 0, ...rest), [ME, 4, 0]],
  // Ada gives 0 and wants 4, so this wallet gives 4 and gets 0.
  ['accept_swap', (...rest) => acceptSwap(CONTRACT_ID, ME, SWAP, ...rest), [ME, 7, 4, 0]],
  ['cancel_swap', (...rest) => cancelSwap(CONTRACT_ID, ME, 7, ...rest), [ME, 7]],
];

/** The connected wallet on the stand-in network of the press tests; `calls` are the trial runs' calls in order. */
async function inBrowser(check) {
  const calls = [];
  const network = standInNetwork(({ name, args }) => {
    calls.push({ name, args: args.map(scValToNative) });
    return nothing;
  });
  try {
    browser().openTab();
    await check(network, calls);
  } finally {
    network.restore();
  }
}

for (const [name, change, args] of CHANGES) {
  test(`${name}: one call with one approval, and on a slow network a second press sends no second one`, async () => {
    await inBrowser(async ({ state }, calls) => {
      const stages = [];
      const end = await change((stage) => stages.push(stage));
      assert.equal(end.ok, true);
      assert.deepEqual(calls, [{ name, args }]);
      assert.deepEqual([...new Set(stages)], ['preparing', 'approving', 'sending']);
      assert.equal(state.approvals, 1);
    });
    await inBrowser(async (network) => {
      network.state.slow = true;
      const first = await change();
      const second = await change();
      assert.deepEqual([first.reason, second.reason], ['still-pending', 'another-change']);
      assert.equal(second.hash, first.hash);
      network.land();
      assert.equal(times(network.state, name), 1);
      assert.equal(network.state.approvals, 1);
    });
  });
}

test('a kind or a number that cannot be is refused before the network is asked', async () => {
  await inBrowser(async ({ state }, calls) => {
    for (const [give, want] of [[KINDS, 0], [0, KINDS], [-1, 0], [0.5, 1], [3, 3]]) {
      assert.deepEqual(await offerSwap(CONTRACT_ID, ME, give, want), INVALID);
    }
    for (const wrong of [{ number: 0 }, { number: 1.5 }, { gives: KINDS }, { wants: -1 }]) {
      assert.deepEqual(await acceptSwap(CONTRACT_ID, ME, { ...SWAP, ...wrong }), INVALID);
    }
    for (const number of [0, -1, 1.5]) assert.deepEqual(await cancelSwap(CONTRACT_ID, ME, number), INVALID);
    assert.deepEqual(calls, []);
    assert.equal(state.approvals, 0);
  });
});

test('a refusal keeps its number', async () => {
  for (const [name, change] of CHANGES) {
    for (const code of Object.values(ALBUM_REFUSALS)) {
      await onNetwork(
        () => simulationError(`Error(Contract, #${code})`),
        async () => assert.deepEqual(await change(undefined, ENDPOINTS), { ok: false, reason: 'call-refused', code, hash: null }, `${name} ${code}`),
      );
    }
  }
});
