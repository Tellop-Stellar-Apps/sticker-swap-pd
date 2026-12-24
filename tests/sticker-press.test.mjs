/**
 * The working page, pressed as a person presses it, on a stand-in network with
 * a stand-in album contract that keeps what is done: every change goes through
 * once however slow the network is, the page shows the new album after it, and
 * a button that would always be refused rests or is not there.
 */

import assert from 'node:assert/strict';
import { test } from 'node:test';

import { scValToNative } from '@stellar/stellar-sdk';

import { standInAlbum } from './fixtures/press/answers.mjs';
import { browser, leaveAll, openPage, standInNetwork } from './fixtures/press/page.mjs';
import { connected, goesThroughOnce, words } from './fixtures/press/twice.mjs';
import { CONTRACT_ID, FRIEND, WALLET, invocationOf, simulationError, testAccount } from './fixtures/stellar/fake-network.mjs';

const { createElement } = await import('react');
const { t } = await import('../lib/i18n/index.js');
const { AlbumArea } = await import('../app/album-area.tsx');

const ME = WALLET.publicKey();
const ADA = FRIEND.publicKey();
const BO = testAccount(4).publicKey();
const [CRAB, OCTOPUS, WHALE, SEAHORSE, TURTLE, , JELLYFISH] = [0, 1, 2, 3, 4, 5, 6];
const DAY = 86_400;

const area = () => createElement(AlbumArea, { contractId: CONTRACT_ID, locale: 'en' });
const say = (key, params) => t(key, 'en', params);
const said = (page, key, params) => page.text().includes(say(key, params));
const swapButton = (give, get) => `${say('sticker.swap')}: ${say('sticker.swapWords', { give, get })}`;
const cancelButton = (friend) => `${say('sticker.cancel')}: ${friend}`;
const homeButton = (friend) => `${say('sticker.sendHome')}: ${friend}`;

/** This wallet: two crabs, an octopus, a turtle, and an open swap of its own. Ada and Bo offer the rest. */
const usual = () => ({
  taken: 126,
  albums: { [ME]: { held: { [CRAB]: 2, [OCTOPUS]: 1, [TURTLE]: 1 } }, [ADA]: {}, [BO]: {} },
  swaps: [
    { wallet: BO, gives: SEAHORSE, wants: 9, daysAgo: 9 },
    { wallet: ADA, gives: TURTLE, wants: JELLYFISH, daysAgo: 7 },
    { wallet: ADA, gives: WHALE, wants: CRAB, daysAgo: 3 },
    { wallet: ME, gives: 7, wants: JELLYFISH, daysAgo: 1 },
    { wallet: BO, gives: 11, wants: OCTOPUS },
    { wallet: ME, gives: 8, wants: WHALE },
  ],
});

/** Each network gets an album contract of its own. */
function contracts(start = usual) {
  const kept = new WeakMap();
  const albumOf = (state) => {
    if (!kept.has(state)) kept.set(state, standInAlbum(start()));
    return kept.get(state);
  };
  return { albumOf, answer: (call, state) => albumOf(state).answer(call, state) };
}

async function withPage(start, check, { holds, ready = 'sticker.offerAction', answer: other } = {}) {
  const { answer, albumOf } = contracts(start);
  const network = standInNetwork(other === undefined ? answer : other(answer), holds);
  try {
    const page = await connected(browser(), area, ready);
    await check(page, albumOf(network.state), network);
    page.leave();
  } finally {
    leaveAll();
    network.restore();
  }
}

/** The one call a change made, as plain values. */
const callOf = (change) => {
  const { name, args } = invocationOf(change);
  return [name, ...args.map(scValToNative)];
};
/** Presses the first of these buttons that is on the page. */
const pressOne = (page, buttons) => page.press(buttons.find((each) => page.button(each) !== undefined) ?? buttons[0]);
const once = { holds: () => 10_000, left: '10,000 test XLM', element: area, ready: 'sticker.offerAction' };

/**
 * A page opened once the take went through is opened a day later, when the next sticker is ready.
 * A page that was open all the time has nothing more to take.
 */
function aDayLater(start) {
  const { albumOf, answer } = contracts(start);
  let network = null;
  return {
    answer: (call, state) => {
      network = state;
      return answer(call, state);
    },
    element: () => {
      if (network !== null && network.landed.length > 0) {
        answer({ name: 'pile', args: [] }, network); // The take itself comes first, then the day.
        albumOf(network).timePasses(DAY);
      }
      return area();
    },
  };
}

goesThroughOnce({
  ...once,
  what: 'a sticker of the pile',
  call: 'take_next',
  ...aDayLater(usual),
  start: (page) => pressOne(page, ['jellyfish', 'starfish', 'shrimp'].map((friend) => say('sticker.take', { friend }))),
});
goesThroughOnce({
  ...once,
  what: 'an accepted swap',
  call: 'accept_swap',
  answer: contracts().answer,
  start: (page) => pressOne(page, [swapButton('crab', 'whale'), swapButton('octopus', 'clownfish')]),
});
/** Doubles enough for a second offer. */
const doubles = () => ({ ...usual(), albums: { ...usual().albums, [ME]: { held: { [CRAB]: 2, [TURTLE]: 3 } } }, swaps: [] });
goesThroughOnce({ ...once, what: 'an offer', call: 'offer_swap', answer: contracts(doubles).answer, start: (page) => page.press(say('sticker.offerAction')) });
goesThroughOnce({ ...once, what: 'a cancelled swap', call: 'cancel_swap', answer: contracts().answer, start: (page) => pressOne(page, [cancelButton('starfish'), cancelButton('shrimp')]) });
goesThroughOnce({ ...once, what: 'a sticker sent home', call: 'cancel_swap', answer: contracts().answer, start: (page) => pressOne(page, [homeButton('seahorse'), homeButton('turtle')]) });

test('a new album: the page names the four that come, and the album holds them after one press', async () => {
  const start = () => ({ ...usual(), taken: 0, albums: { [ADA]: {}, [BO]: {} }, swaps: usual().swaps.filter(({ wallet }) => wallet !== ME) });
  await withPage(
    start,
    async (page, album, { state }) => {
      assert.ok(said(page, 'sticker.startWords', { friends: 'crab, octopus, whale, seahorse' }));
      assert.ok(said(page, 'sticker.no902'), 'the board says what comes first');
      assert.ok(!page.buttons().some((each) => each.startsWith(`${say('sticker.swap')}:`)), 'and no swap can be pressed');
      assert.ok(page.button(homeButton('seahorse')) !== undefined, 'a forgotten sticker can be sent home without an album');
      page.press(say('sticker.start'));
      await page.settle();
      assert.deepEqual(callOf(state.changes[0]), ['start', ME]);
      assert.ok(said(page, 'sticker.started') && said(page, 'sticker.filled', { count: '4', places: '12' }));
      assert.equal(page.button(say('sticker.start')), undefined);
      assert.ok(said(page, 'sticker.inHours', { count: '24' }), 'the wait begins');
    },
    { ready: 'sticker.start' },
  );
});

test('a swap: the wallet signs what it gives and gets, and both albums have changed', async () => {
  await withPage(usual, async (page, album, { state }) => {
    page.press(swapButton('crab', 'whale'));
    await page.settle();
    assert.deepEqual(callOf(state.changes[0]), ['accept_swap', ME, 3, CRAB, WHALE]);
    assert.deepEqual([album.counts(ME)[CRAB], album.counts(ME)[WHALE], album.counts(ADA)[CRAB]], [1, 1, 1]);
    assert.ok(said(page, 'sticker.swapped', { got: 'whale', gave: 'crab' }) && said(page, 'sticker.filled', { count: '4', places: '12' }));
    assert.equal(page.button(swapButton('crab', 'whale')), undefined, 'the swap left the board');
  });
});

test('a take says which sticker it really was, also when somebody took one first or the album cannot be read', async () => {
  const take = say('sticker.take', { friend: 'jellyfish' });
  await withPage(usual, async (page) => {
    page.press(take);
    await page.settle();
    assert.ok(said(page, 'sticker.took', { friend: 'jellyfish' }));
  });
  await withPage(usual, async (page, album) => {
    album.othersTake(1);
    page.press(take);
    await page.settle();
    assert.ok(said(page, 'sticker.tookOther', { shown: 'jellyfish', friend: 'starfish' }) && !said(page, 'sticker.took', { friend: 'jellyfish' }));
  });
  const blind = (answer) => (call, state) => {
    if (call.name === 'album_of' && state.landed.length > 0) return { refused: 902 };
    return answer(call, state);
  };
  await withPage(
    usual,
    async (page) => {
      page.press(take);
      await page.settle();
      assert.ok(said(page, 'sticker.tookUnread'));
    },
    { answer: blind },
  );
  // A part of the network that is a step behind still answers with the album from before the take.
  const behind = (answer) => {
    let before;
    return (call, state) => {
      const now = answer(call, state);
      if (call.name !== 'album_of') return now;
      if (state.landed.length === 0) before = now;
      return before;
    };
  };
  await withPage(
    usual,
    async (page) => {
      page.press(take);
      await page.settle();
      assert.ok(said(page, 'sticker.tookUnread') && !said(page, 'sticker.tookOther', { shown: 'jellyfish', friend: 'crab' }));
    },
    { answer: behind },
  );
});

test('a take told late says which sticker it really was, here and in the tab that was not asked, once the album is read', async () => {
  const sentence = {
    took: say('sticker.took', { friend: 'jellyfish' }),
    other: say('sticker.tookOther', { shown: 'jellyfish', friend: 'starfish' }),
    unread: say('sticker.tookUnread'),
  };
  /** Takes on a slow network; `meanwhile` happens before the take goes through. Its end is told here, or in another tab. */
  const lateTake = async ({ elsewhere = false, meanwhile = () => {}, answer = (same) => same }, check) => {
    const album = contracts();
    const network = standInNetwork(answer(album.answer), () => 10_000);
    try {
      const tabs = browser();
      const page = await connected(tabs, area, 'sticker.offerAction');
      network.state.slow = true;
      page.press(say('sticker.take', { friend: 'jellyfish' }));
      await page.until(() => page.text().includes(words('error.stellarStillPending')), 'it may still go through');
      meanwhile(album.albumOf(network.state));
      const here = globalThis.window;
      const teller = elsewhere ? await connected(tabs, area, 'sticker.offerAction') : page;
      network.land();
      teller.lineButton().onClick();
      await teller.until(() => teller.text().includes(words('wallet.confirmed')), 'its end is told');
      await teller.settle();
      if (elsewhere) {
        assert.ok(!Object.values(sentence).some((each) => teller.text().includes(each)), 'the other tab did not take it, and names no sticker');
        teller.leave();
        globalThis.window = here;
        await page.settle();
      }
      await check((expected) => {
        assert.ok(page.text().includes(words('wallet.confirmed')));
        assert.deepEqual(Object.keys(sentence).filter((name) => page.text().includes(sentence[name])), expected);
      }, page, network);
      page.leave();
    } finally {
      leaveAll();
      network.restore();
    }
  };
  for (const elsewhere of [false, true]) {
    await lateTake({ elsewhere }, async (says) => says(['took']));
    await lateTake({ elsewhere, meanwhile: (album) => album.othersTake(1) }, async (says) => says(['other']));
  }
  // The album cannot be read, or a part of the network still answers with the one from before: "Look again" then finds the sticker.
  let late = true;
  const unread = (same) => (call, state) => (late && call.name === 'album_of' && state.landed.length > 0 ? { refused: 1 } : same(call, state));
  const behind = (same) => {
    let before;
    return (call, state) => {
      const now = same(call, state);
      if (call.name !== 'album_of') return now;
      if (state.landed.length === 0) before = now;
      return late ? before : now;
    };
  };
  for (const answer of [unread, behind]) {
    late = true;
    await lateTake({ answer }, async (says, page, network) => {
      says(['unread']);
      late = false;
      page.press(say('sticker.lookAgain'));
      await page.settle();
      says(['took']);
      // The next change has its own end.
      network.state.slow = false;
      page.press(cancelButton('starfish'));
      await page.settle();
      assert.ok(said(page, 'sticker.cancelled', { friend: 'starfish' }) && !page.text().includes(sentence.took));
    });
  }
});

test('a swap that is gone is told in words for the one who accepts and for the one who cancels, and leaves the page', async () => {
  await withPage(usual, async (page, album, { state }) => {
    album.othersClose(3);
    page.press(swapButton('crab', 'whale'));
    await page.settle();
    assert.ok(said(page, 'sticker.no909accept') && page.button(swapButton('crab', 'whale')) === undefined);
    album.othersClose(4);
    page.press(cancelButton('starfish'));
    await page.settle();
    assert.ok(said(page, 'sticker.no909cancel') && page.button(cancelButton('starfish')) === undefined);
    assert.equal(state.approvals, 0, 'the wallet was never asked');
  });
});

test('a sticker that left the album in another tab: an offer and a swap each say it in their own words', async () => {
  for (const [button, words] of [[say('sticker.offerAction'), 'sticker.no906offer'], [swapButton('crab', 'whale'), 'sticker.no906accept']]) {
    await withPage(usual, async (page, album, { state }) => {
      album.counts(ME)[CRAB] = 0;
      page.press(button);
      await page.settle();
      assert.ok(said(page, words), words);
      assert.equal(state.approvals, 0, 'the wallet was never asked');
    });
  }
});

test('swaps: the ones to do now come first, a missing sticker is an outline with no button, one’s own stand apart', async () => {
  await withPage(usual, async (page) => {
    const text = page.text();
    assert.ok(text.indexOf(say('sticker.boardReady')) < text.indexOf(say('sticker.boardMissing')));
    const cards = page.pieces('li').filter((props) => props.className === 'swap');
    assert.deepEqual(cards.map((props) => props['data-ready']), [true, true, false, false]);
    // Each card draws what it gives and what it wants: only a sticker that this album misses is an outline.
    const outlines = page.pieces('figure').slice(0, 8).map(({ children: [sticker] }) => sticker.props.missing === true);
    assert.deepEqual(outlines, [false, false, false, false, false, true, false, true]);
    assert.equal(page.buttons().filter((each) => each.startsWith(`${say('sticker.swap')}:`)).length, 2);
    assert.ok(said(page, 'sticker.onlyOne', { friend: 'octopus' }) && !said(page, 'sticker.onlyOne', { friend: 'crab' }));
    assert.ok(said(page, 'sticker.openSwaps', { count: '2', most: '3' }));
    assert.equal(text.split(say('sticker.placeWaits')).length, 3, 'both offered stickers are marked in the album');
    // Seven whole days: Ada's turtle can go home, Ada's whale of three days cannot.
    assert.ok(page.button(homeButton('turtle')) !== undefined && page.button(homeButton('whale')) === undefined);
  });
});

test('an offer: a double and a missing friend are chosen first, a last sticker only by hand', async () => {
  await withPage(usual, async (page, album, { state }) => {
    page.press(say('sticker.offerAction'));
    await page.settle();
    assert.deepEqual(callOf(state.changes[0]), ['offer_swap', ME, CRAB, WHALE]);
    assert.ok(said(page, 'sticker.offered', { gives: 'crab', wants: 'whale' }) && said(page, 'sticker.openSwaps', { count: '3', most: '3' }));
    assert.equal(page.button(say('sticker.offerAction')).disabled, true, 'a fourth would be refused');
    assert.ok(said(page, 'sticker.no907'));
  });
  const singles = () => ({ ...usual(), albums: { ...usual().albums, [ME]: { held: { [CRAB]: 1, [TURTLE]: 1 } } }, swaps: [] });
  await withPage(singles, async (page, album, { state }) => {
    assert.equal(page.button(say('sticker.offerAction')).disabled, true);
    assert.ok(said(page, 'sticker.chooseTwo'));
    page.press(`${say('sticker.youGive')}: turtle`);
    page.press(`${say('sticker.youWant')}: crab`);
    assert.ok(said(page, 'sticker.onlyOne', { friend: 'turtle' }));
    page.press(`${say('sticker.youGive')}: crab`);
    assert.equal(page.button(`${say('sticker.youWant')}: crab`), undefined, 'never the same sticker twice');
    page.press(say('sticker.offerAction'));
    await page.settle();
    assert.deepEqual(callOf(state.changes[0]), ['offer_swap', ME, CRAB, OCTOPUS], 'the crab that was wanted gives way to the first missing friend');
  });
});

test('an offer empties the panel, at once or told late: nothing is chosen until the person chooses, and what was chosen rests meanwhile', async () => {
  const give = (friend) => `${say('sticker.youGive')}: ${friend}`;
  const want = (friend) => `${say('sticker.youWant')}: ${friend}`;
  for (const slow of [false, true]) {
    await withPage(doubles, async (page, album, { state, land }) => {
      const chosen = () => page.pieces('Button').filter((props) => props['aria-pressed'] === true).length;
      state.slow = slow;
      page.press(give('turtle'));
      page.press(want('whale'));
      page.press(say('sticker.offerAction'));
      if (slow) {
        await page.until(() => page.text().includes(words('error.stellarStillPending')), 'it may still go through');
        assert.deepEqual([give('crab'), want('octopus')].map((name) => page.press(name)), [false, false], 'nothing else can be chosen');
        assert.equal(chosen(), 2);
        land();
        page.lineButton().onClick();
        await page.until(() => page.lineButton() === undefined, 'its end is known');
      }
      await page.settle();
      assert.deepEqual(callOf(state.changes[0]), ['offer_swap', ME, TURTLE, WHALE]);
      assert.equal(album.counts(ME)[TURTLE], 2, 'two turtles and two crabs are left: a second offer could be made');
      assert.equal(chosen(), 0);
      assert.ok(said(page, 'sticker.chooseTwo'));
      assert.equal(page.press(say('sticker.offerAction')), false);
      state.slow = false;
      page.press(give('crab'));
      assert.equal(page.press(say('sticker.offerAction')), false, 'one of the two is not enough');
      page.press(want('octopus'));
      page.press(say('sticker.offerAction'));
      await page.settle();
      assert.deepEqual(callOf(state.changes.at(-1)), ['offer_swap', ME, CRAB, OCTOPUS]);
      assert.equal(state.landed.length, 2);
    });
  }
});

test('an offer told late in a page that did not make it, loaded again or open beside it: that page chooses nothing for the person either', async () => {
  for (const openBefore of [false, true]) {
    const network = standInNetwork(contracts(doubles).answer, () => 10_000);
    try {
      const tabs = browser();
      const early = openBefore ? await connected(tabs, area, 'sticker.offerAction') : null;
      const earlyTab = globalThis.window;
      if (early !== null) assert.equal(early.button(say('sticker.offerAction')).disabled, false, 'a page just opened chooses a double and a missing friend');
      const first = await connected(tabs, area, 'sticker.offerAction');
      network.state.slow = true;
      first.press(say('sticker.offerAction'));
      await first.until(() => first.text().includes(words('error.stellarStillPending')), 'it may still go through');
      first.leave();
      if (early !== null) globalThis.window = earlyTab;
      const page = early ?? (await connected(tabs, area, 'sticker.offerAction'));
      network.land();
      page.lineButton().onClick();
      await page.until(() => page.text().includes(words('wallet.confirmed')), 'its end is told');
      await page.settle();
      assert.ok(said(page, 'sticker.chooseTwo'));
      assert.equal(page.press(say('sticker.offerAction')), false);
      page.press(`${say('sticker.youGive')}: turtle`);
      page.press(`${say('sticker.youWant')}: whale`);
      assert.equal(page.button(say('sticker.offerAction')).disabled, false, 'both chosen by hand');
      page.leave();
    } finally {
      leaveAll();
      network.restore();
    }
  }
});

test('a full board rests the offer, and all sixty are there to see', async () => {
  const full = () => ({ ...usual(), swaps: Array.from({ length: 60 }, (_, at) => ({ wallet: ADA, gives: at % 12, wants: (at + 1) % 12 })) });
  await withPage(full, async (page) => {
    assert.ok(page.button(say('sticker.offerAction')).disabled && said(page, 'sticker.no908'));
    const cards = () => page.pieces('li').filter((props) => props.className === 'swap').length;
    assert.equal(cards(), 12);
    page.press(say('sticker.showAll', { count: '60' }));
    assert.equal(cards(), 60);
  });
});

test('while a change may still go through, every other change rests', async () => {
  await withPage(usual, async (page, album, { state }) => {
    state.slow = true;
    page.press(swapButton('crab', 'whale'));
    await page.until(() => page.text().includes(words('error.stellarStillPending')), 'it may still go through');
    const names = [swapButton('octopus', 'clownfish'), cancelButton('starfish'), homeButton('seahorse'), say('sticker.offerAction'), say('sticker.take', { friend: 'jellyfish' })];
    for (const name of names) assert.equal(page.button(name).disabled, true, name);
  });
});

test('a wallet with no test XLM reads why its buttons rest', async () => {
  await withPage(
    usual,
    async (page) => {
      assert.ok(said(page, 'sticker.noTestMoney'));
      for (const name of [swapButton('crab', 'whale'), cancelButton('starfish'), homeButton('seahorse'), say('sticker.offerAction'), say('sticker.take', { friend: 'jellyfish' })]) {
        assert.equal(page.button(name).disabled, true, name);
      }
    },
    { holds: () => 0 },
  );
});

test('a full album says so, and an offered last sticker ends it', async () => {
  const held = Object.fromEntries(Array.from({ length: 12 }, (_, kind) => [kind, 1]));
  const full = (offered) => () => ({ ...usual(), swaps: offered, albums: { ...usual().albums, [ME]: { held: offered.length === 0 ? held : { ...held, [CRAB]: 0 }, nextTake: 1_795_515_600 + 1 } } });
  await withPage(full([]), async (page) => {
    assert.ok(said(page, 'sticker.full') && said(page, 'sticker.inSoon'));
    assert.ok(!page.buttons().some((each) => each.startsWith('Take')), 'one second before the time there is no button to take');
  });
  await withPage(full([{ wallet: ME, gives: CRAB, wants: OCTOPUS }]), async (page) => {
    assert.ok(!said(page, 'sticker.full') && said(page, 'sticker.filled', { count: '11', places: '12' }));
  });
});

test('“Look again” finds what somebody else did', async () => {
  await withPage(usual, async (page, album) => {
    assert.ok(said(page, 'sticker.boardCount', { count: '6' }));
    album.othersClose(5);
    page.press(say('sticker.lookAgain'));
    await page.settle();
    assert.ok(said(page, 'sticker.boardCount', { count: '5' }));
  });
});

test('no wallet: the pile and the swaps can be read, and nothing can be pressed but Look again', async () => {
  const network = standInNetwork(contracts().answer);
  try {
    browser().openTab();
    const page = openPage(area());
    await page.until(() => said(page, 'sticker.boardCount', { count: '6' }), 'the swaps are there');
    await page.settle();
    assert.ok(said(page, 'sticker.connectAlbum') && said(page, 'sticker.connectBoard'));
    assert.deepEqual(page.buttons(), [words('wallet.connect'), say('sticker.lookAgain')]);
    page.leave();
  } finally {
    leaveAll();
    network.restore();
  }
});

test('a cleared test network brings the example back; one that does not answer is told in words', async () => {
  const pageOver = async (answer, check) => {
    const network = standInNetwork(answer);
    try {
      browser().openTab();
      const page = openPage(area());
      await page.settle();
      check(page);
      page.leave();
    } finally {
      leaveAll();
      network.restore();
    }
  };
  // The album's own numbers begin at 901: anything else gets the kit's words.
  await pageOver(() => ({ refused: 1 }), (page) => {
    assert.ok(page.text().includes(words('error.stellarCallRefused')) && page.button(say('sticker.lookAgain')) !== undefined);
  });
  const before = globalThis.fetch;
  const network = standInNetwork(contracts().answer);
  try {
    const usualFetch = globalThis.fetch;
    globalThis.fetch = async (input, init) => {
      const asked = init?.body === undefined ? null : JSON.parse(String(init.body));
      if (asked?.method !== 'simulateTransaction') return usualFetch(input, init);
      const missing = 'HostError: Error(Storage, MissingValue)\n\nEvent log (newest first):\n   0: [Diagnostic Event] topics:[error, Error(Storage, MissingValue)], data:["trying to get non-existing value for contract instance"]';
      return Response.json({ jsonrpc: '2.0', id: asked.id, result: simulationError(missing) });
    };
    browser().openTab();
    const page = openPage(area());
    await page.until(() => said(page, 'sticker.gone'), 'the page says that the album is gone');
    assert.ok(said(page, 'sticker.example') && page.button(say('sticker.lessonSwap')) !== undefined);
    page.leave();
  } finally {
    leaveAll();
    network.restore();
    assert.equal(globalThis.fetch, before);
  }
});
