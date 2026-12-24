'use client';

/** An offer of one's own: one sticker to give, one to want. And the wallet's open swaps, each with its Cancel. */

import { useState } from 'react';

import { Button } from '@/components/ui/button';

import { t } from '../lib/i18n/index.js';
import type { Locale } from '../lib/i18n/index.js';
import { KINDS, OPEN_MOST, SWAPS_MOST, cancelSwap, offerSwap } from '../lib/stellar/album.ts';
import type { Album } from '../lib/stellar/album.ts';

import type { AlbumDesk } from './album-desk.ts';
import { friendName } from './friend-names.ts';
import { Sticker } from './sticker.tsx';
import { SwapPair } from './swap-pair.tsx';
import { WaitButton } from './wallet-card.tsx';

const ALL_KINDS = Array.from({ length: KINDS }, (_, kind) => kind);

export function OfferPanel({ desk, album, locale }: { readonly desk: AlbumDesk; readonly album: Album; readonly locale: Locale }) {
  const { contractId, me } = desk;
  const [chosenGive, setGive] = useState<number | null>(null);
  const [chosenWant, setWant] = useState<number | null>(null);
  const [offered, setOffered] = useState(false);
  // After an offer nothing is chosen, not even by the page: one more press would offer a second sticker.
  const suggests = !offered && !desk.toldLate;
  const has = (kind: number) => (album.counts[kind] ?? 0) > 0;
  // Until a person chooses: a double to give, a missing friend to want. A last one is never offered by itself.
  const double = suggests ? ALL_KINDS.find((kind) => (album.counts[kind] ?? 0) > 1) : undefined;
  const give = chosenGive !== null && has(chosenGive) ? chosenGive : (double ?? null);
  const missing = suggests ? ALL_KINDS.find((kind) => !has(kind) && kind !== give) : undefined;
  const want = chosenWant !== null && chosenWant !== give ? chosenWant : (missing ?? null);
  const empty = () => {
    setGive(null);
    setWant(null);
    setOffered(true);
  };
  if (me === null) return null;

  const stop =
    album.openSwaps.length >= OPEN_MOST
      ? t('sticker.no907', locale)
      : desk.swaps.length >= SWAPS_MOST
        ? t('sticker.no908', locale)
        : !ALL_KINDS.some(has)
          ? t('sticker.nothingToGive', locale)
          : desk.noTestMoney
            ? t('sticker.noTestMoney', locale)
            : give === null || want === null
              ? t('sticker.chooseTwo', locale)
              : null;

  return (
    <section aria-labelledby="offer" className="sheet offer">
      <h2 id="offer">{t('sticker.offer', locale)}</h2>
      <Picker chosen={give} kinds={ALL_KINDS.filter(has)} locale={locale} onPick={setGive} rests={desk.busy} title={t('sticker.youGive', locale)} />
      <Picker chosen={want} has={has} kinds={ALL_KINDS.filter((kind) => kind !== give)} locale={locale} onPick={setWant} rests={desk.busy} title={t('sticker.youWant', locale)} />
      {give !== null && album.counts[give] === 1 ? <p>{t('sticker.onlyOne', locale, { friend: friendName(give, locale) })}</p> : null}
      <WaitButton
        busy={desk.busy || stop !== null}
        className="swap-button"
        locale={locale}
        onClick={() => {
          if (give === null || want === null) return;
          const done = t('sticker.offered', locale, { gives: friendName(give, locale), wants: friendName(want, locale) });
          desk.press('offer', (onStage) => offerSwap(contractId, me, give, want, onStage), done, { after: empty });
        }}
        wait={desk.waitOf('offer')}
      >
        {t('sticker.offerAction', locale)}
      </WaitButton>
      <p>{stop ?? t('sticker.offerWords', locale)}</p>

      {album.openSwaps.length === 0 ? null : (
        <div className="offer-open">
          <h3>{t('sticker.openSwaps', locale, { count: String(album.openSwaps.length), most: String(OPEN_MOST) })}</h3>
          <ul>
            {album.openSwaps.map((swap) => (
              <li key={swap.number}>
                <SwapPair gives={swap.gives} locale={locale} wants={swap.wants} wantsMissing={!has(swap.wants)} />
                <WaitButton
                  busy={desk.busy || desk.noTestMoney}
                  className="sea-quiet"
                  locale={locale}
                  onClick={() =>
                    desk.press('cancel', (onStage) => cancelSwap(contractId, me, swap.number, onStage), t('sticker.cancelled', locale, { friend: friendName(swap.gives, locale) }), { number: swap.number })
                  }
                  variant="outline"
                  wait={desk.waitOf('cancel', swap.number)}
                >
                  {t('sticker.cancel', locale)}
                  <span className="sr-only">: {friendName(swap.gives, locale)}</span>
                </WaitButton>
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}

/** A row of friends to choose one from. With `has`, the ones the album misses are drawn as outlines. */
function Picker(props: {
  readonly title: string;
  readonly kinds: readonly number[];
  readonly chosen: number | null;
  readonly onPick: (kind: number) => void;
  /** While a change may still go through, what was chosen for it stays as it is. */
  readonly rests: boolean;
  readonly has?: (kind: number) => boolean;
  readonly locale: Locale;
}) {
  return (
    <div aria-label={props.title} className="picker" role="group">
      <p>
        <strong>{props.title}</strong> {props.chosen === null ? null : friendName(props.chosen, props.locale)}
      </p>
      <div className="picker-row">
        {props.kinds.map((kind) => (
          <Button aria-pressed={kind === props.chosen} className="pick" disabled={props.rests} key={kind} onClick={() => props.onPick(kind)} variant="ghost">
            <Sticker kind={kind} missing={props.has !== undefined && !props.has(kind)} />
            <span className="sr-only">
              {props.title}: {friendName(kind, props.locale)}
            </span>
          </Button>
        ))}
      </div>
    </div>
  );
}
