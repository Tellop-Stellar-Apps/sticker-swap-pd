'use client';

/** Everybody's open swaps: first the ones this wallet can do now, then the ones it misses a sticker for. Its own stand in the offer panel. */

import { useState } from 'react';

import { Button } from '@/components/ui/button';

import { t } from '../lib/i18n/index.js';
import type { Locale } from '../lib/i18n/index.js';
import { acceptSwap, cancelSwap, isOld, sortSwaps, swapFor } from '../lib/stellar/album.ts';
import type { Swap } from '../lib/stellar/album.ts';

import type { AlbumDesk } from './album-desk.ts';
import { ageWords } from './album-words.ts';
import { friendName } from './friend-names.ts';
import { LookAgain } from './look-again.tsx';
import { shortAddress } from './short-address.ts';
import { SwapPair } from './swap-pair.tsx';
import { WaitButton } from './wallet-card.tsx';
import { walletFirst } from './wallet-first.ts';

/** How many swaps are drawn before a person asks for all of them. */
const SHOWN_FIRST = 12;

export function SwapBoard({ desk, locale }: { readonly desk: AlbumDesk; readonly locale: Locale }) {
  const [all, setAll] = useState(false);
  const album = desk.album === 'unknown' ? null : desk.album;
  const others = sortSwaps(desk.swaps, desk.me, album).filter((swap) => swap.wallet !== desk.me);
  const shown = all ? others : others.slice(0, SHOWN_FIRST);
  const ready = shown.filter((swap) => swapFor(swap, desk.me, album) === 'ready');
  const rest = shown.filter((swap) => !ready.includes(swap));
  return (
    <section aria-labelledby="board" className="board">
      <div className="sheet-head">
        <h2 id="board">{t('sticker.board', locale)}</h2>
        <p>{t('sticker.boardCount', locale, { count: String(desk.swaps.length) })}</p>
        <LookAgain desk={desk} locale={locale} />
      </div>
      {desk.me === null ? <p>{walletFirst(desk.wallet, t('sticker.connectBoard', locale), locale)}</p> : null}
      {desk.me !== null && desk.album === null ? <p>{t('sticker.no902', locale)}</p> : null}
      {desk.noTestMoney ? <p>{t('sticker.noTestMoney', locale)}</p> : null}
      {desk.me !== null && shown.some((swap) => isOld(swap, desk.pile)) ? <p>{t('sticker.oldWords', locale)}</p> : null}
      {others.length === 0 ? <p className="board-none">{t('sticker.boardNone', locale)}</p> : null}
      {ready.length === 0 ? null : (
        <>
          <h3>{t('sticker.boardReady', locale)}</h3>
          <ul className="board-swaps">
            {ready.map((swap) => (
              <SwapCard desk={desk} key={swap.number} locale={locale} ready swap={swap} />
            ))}
          </ul>
        </>
      )}
      {rest.length === 0 ? null : (
        <>
          {album === null ? null : <h3>{t('sticker.boardMissing', locale)}</h3>}
          <ul className="board-swaps">
            {rest.map((swap) => (
              <SwapCard desk={desk} key={swap.number} locale={locale} ready={false} swap={swap} />
            ))}
          </ul>
        </>
      )}
      {others.length > SHOWN_FIRST ? (
        <Button className="sea-quiet" onClick={() => setAll(!all)} variant="outline">
          {all ? t('sticker.showFewer', locale) : t('sticker.showAll', locale, { count: String(others.length) })}
        </Button>
      ) : null}
    </section>
  );
}

/** One swap of somebody else. `ready`: this wallet's album holds the sticker it wants. */
function SwapCard({ desk, swap, ready, locale }: { readonly desk: AlbumDesk; readonly swap: Swap; readonly ready: boolean; readonly locale: Locale }) {
  const { me, contractId } = desk;
  const album = desk.album === 'unknown' ? null : desk.album;
  const gives = friendName(swap.gives, locale);
  const wants = friendName(swap.wants, locale);
  const rests = desk.busy || desk.noTestMoney;
  return (
    <li className="swap" data-ready={ready}>
      <SwapPair gives={swap.gives} locale={locale} wants={swap.wants} wantsMissing={album !== null && !ready} />
      <p className="swap-who">{t('sticker.offeredBy', locale, { wallet: shortAddress(swap.wallet), age: ageWords(desk.pile.now - swap.offeredAt, locale) })}</p>
      {ready && me !== null ? (
        <>
          {album?.counts[swap.wants] === 1 ? <p>{t('sticker.onlyOne', locale, { friend: wants })}</p> : null}
          <WaitButton
            busy={rests}
            className="swap-button"
            locale={locale}
            onClick={() => desk.press('accept', (onStage) => acceptSwap(contractId, me, swap, onStage), t('sticker.swapped', locale, { got: gives, gave: wants }), { number: swap.number })}
            wait={desk.waitOf('accept', swap.number)}
          >
            {t('sticker.swap', locale)}
            <span className="sr-only">: {t('sticker.swapWords', locale, { give: wants, get: gives })}</span>
          </WaitButton>
        </>
      ) : null}
      {me !== null && isOld(swap, desk.pile) ? (
        <WaitButton
          busy={rests}
          className="sea-quiet"
          locale={locale}
          onClick={() => desk.press('cancel', (onStage) => cancelSwap(contractId, me, swap.number, onStage), t('sticker.sentHome', locale, { friend: gives }), { number: swap.number })}
          variant="outline"
          wait={desk.waitOf('cancel', swap.number)}
        >
          {t('sticker.sendHome', locale)}
          <span className="sr-only">: {gives}</span>
        </WaitButton>
      ) : null}
    </li>
  );
}
