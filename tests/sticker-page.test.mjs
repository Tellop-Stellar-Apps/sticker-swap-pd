/**
 * The twelve drawings, the words, the example that can be pressed and the first
 * page: drawn with nothing asked of the network, in English and in Turkish.
 */

import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

import { leaveAll, openPage } from './fixtures/press/page.mjs';
import { CONTRACT_ID, captureConsole, installFakeNetwork } from './fixtures/stellar/fake-network.mjs';

const { createElement } = await import('react');
const { renderToString } = await import('react-dom/server');
const { t } = await import('../lib/i18n/index.js');
const { KINDS, OPEN_MOST, SWAPS_MOST } = await import('../lib/stellar/album.ts');
const { DRAWINGS } = await import('../app/sea-friends.tsx');
const { Sticker } = await import('../app/sticker.tsx');
const { friendName } = await import('../app/friend-names.ts');
const { BeforePublishing } = await import('../app/before-publishing.tsx');
const { SwapLesson } = await import('../app/swap-lesson.tsx');
const { default: Page } = await import('../app/page.tsx');

const root = fileURLToPath(new URL('../', import.meta.url));
const wordsOf = (locale) => JSON.parse(readFileSync(`${root}lib/i18n/locales/${locale}.json`, 'utf8'));
const look = readFileSync(`${root}app/sea-look.css`, 'utf8');

/** Draws as the server does, and holds that nothing was asked or written to the console meanwhile. */
function drawn(element) {
  const network = installFakeNetwork();
  const quiet = captureConsole();
  try {
    return renderToString(element).replaceAll(/<!--.*?-->/gu, '').replaceAll('&#x27;', "'");
  } finally {
    quiet.restore();
    network.restore();
    assert.deepEqual([network.requests, quiet.seen], [[], []]);
  }
}

test('every kind of the contract has its own friend: a drawing, a name in both languages and its colours', () => {
  assert.equal(DRAWINGS.length, KINDS);
  assert.equal(new Set(DRAWINGS.map(({ name }) => name)).size, KINDS);
  assert.equal(new Set(DRAWINGS.map(({ Drawing }) => renderToString(createElement(Drawing)))).size, KINDS);
  for (const locale of ['en', 'tr']) assert.equal(new Set(DRAWINGS.map((_, kind) => friendName(kind, locale))).size, KINDS);
  DRAWINGS.forEach(({ name }, kind) => {
    assert.ok(look.includes(`.sticker[data-friend="${name}"]`), `${name} has its colours`);
    assert.equal(friendName(kind, 'en').startsWith(name), true, `kind ${kind} is the ${name} in words too`);
  });
});

test('a missing sticker is the same drawing without the paper, and no drawing names a colour', () => {
  DRAWINGS.forEach(({ name, Drawing }, kind) => {
    const drawing = renderToString(createElement(Drawing));
    const held = drawn(createElement(Sticker, { kind }));
    const missing = drawn(createElement(Sticker, { kind, missing: true }));
    assert.ok(held.includes(drawing) && missing.includes(drawing), name);
    assert.ok(held.includes('class="paper"') && !missing.includes('class="paper"') && missing.includes('is-missing'), name);
    assert.doesNotMatch(drawing, /\b(?:fill|stroke|style)=|#[0-9a-f]{3}/iu, name);
  });
});

/** The places of both albums of the example: true where the friend is there. */
const albums = (page) => {
  const held = page.pieces('li').map((place) => place['data-held']);
  return [held.slice(0, KINDS), held.slice(KINDS)];
};
const [CRAB, WHALE] = [0, 2];

test('the example: one press changes both albums, and with one side missing nothing moves', () => {
  try {
    const page = openPage(createElement(SwapLesson, { locale: 'en' }));
    const [mia, leo] = albums(page);
    assert.deepEqual([mia[WHALE], leo[WHALE], leo[CRAB]], [false, true, false]);
    assert.ok(page.text().includes(t('sticker.example', 'en')));

    page.press(t('sticker.lessonSwap', 'en'));
    const [miaAfter, leoAfter] = albums(page);
    assert.deepEqual([miaAfter[WHALE], leoAfter[WHALE], leoAfter[CRAB]], [true, false, true], 'both at once');
    assert.ok(page.text().includes(t('sticker.lessonSwapped', 'en')));

    page.press(t('sticker.lessonWhatIf', 'en'));
    const [miaStill, leoStill] = albums(page);
    assert.deepEqual(miaStill, mia, 'Mia’s album is as it was');
    assert.deepEqual([leoStill[WHALE], leoStill[CRAB]], [false, false], 'Leo has no whale and gets no crab');
    assert.ok(page.text().includes(t('sticker.lessonMissing', 'en')));

    page.press(t('sticker.lessonAgain', 'en'));
    assert.deepEqual(albums(page), [mia, leo]);
  } finally {
    leaveAll();
  }
});

test('the example before publishing speaks both languages and asks nothing', () => {
  for (const locale of ['en', 'tr']) {
    const page = drawn(createElement(BeforePublishing, { locale }));
    for (const key of ['sticker.example', 'sticker.lessonOffered', 'sticker.miaAlbum', 'sticker.leoAlbum', 'sticker.valueHours', 'guide.title']) assert.ok(page.includes(t(key, locale)), `${locale} ${key}`);
    for (let kind = 0; kind < KINDS; kind += 1) assert.ok(page.includes(friendName(kind, locale)), `${locale} ${kind}`);
  }
});

test('the first page shows the example with no record, and the album once Tellop has written one', async () => {
  const folder = mkdtempSync(path.join(tmpdir(), 'sticker-swap-'));
  const here = process.cwd();
  try {
    process.chdir(folder);
    const before = drawn(await Page());
    assert.ok(before.includes('data-tellop-app-marker="ok"') && before.includes(t('app.title', 'en')) && before.includes(t('stellar.testNetwork', 'en')));
    assert.ok(before.includes(t('sticker.example', 'en')) && before.includes(t('sticker.valueHours', 'en')) && !before.includes(t('sticker.yourAlbum', 'en')));
    mkdirSync('stellar/contracts', { recursive: true });
    writeFileSync('stellar/contracts/album.json', JSON.stringify({ contractId: CONTRACT_ID, publishedAt: '2026-12-01T09:00:00Z', wasmSha256: 'ab'.repeat(32), checked: false }));
    const after = drawn(await Page());
    assert.ok(after.includes(t('sticker.yourAlbum', 'en')) && !after.includes(t('sticker.example', 'en')));
    for (const page of [before, after]) {
      for (const key of ['sticker.knowValue', 'sticker.knowPile', 'sticker.knowOffer', 'sticker.knowOld', 'sticker.knowWallets', 'sticker.knowNetwork']) assert.ok(page.includes(t(key, 'en')), key);
    }
  } finally {
    process.chdir(here);
    rmSync(folder, { recursive: true, force: true });
  }
});

test('the app’s own words: the same names in both languages, each used, each with the same places to fill', () => {
  const [en, tr] = [wordsOf('en'), wordsOf('tr')];
  const own = Object.keys(en).filter((key) => key.startsWith('sticker.'));
  assert.deepEqual(Object.keys(tr).filter((key) => key.startsWith('sticker.')).sort(), [...own].sort());
  const code = readdirSync(`${root}app`).filter((name) => /\.tsx?$/u.test(name)).map((name) => readFileSync(`${root}app/${name}`, 'utf8')).join('\n');
  const places = (words) => (words.match(/\{\w+\}/gu) ?? []).sort();
  for (const key of own) {
    assert.ok(code.includes(`t('${key}'`), `${key} is used`);
    assert.deepEqual(places(tr[key]), places(en[key]), key);
    assert.ok(tr[key] !== en[key] || key === 'sticker.times', `${key} is written in Turkish`);
  }
  // "Twenty wallets fill the board", as the contract's limits have it.
  assert.equal(SWAPS_MOST / OPEN_MOST, 20);
  for (const words of [en, tr]) for (const key of ['sticker.knowWallets', 'sticker.no908']) assert.ok(words[key].includes(String(SWAPS_MOST)), key);
});
