'use client';

/**
 * The working page once the contract is published: the wallet's album, the
 * pile, the open swaps, and an offer of one's own.
 *
 * It keeps what they share: the three readings, asked again together after
 * every change, and the one change that may be under way.
 */

import { useCallback, useRef, useState } from 'react';

import { Button } from '@/components/ui/button';

import { t } from '../lib/i18n/index.js';
import type { Locale } from '../lib/i18n/index.js';
import { KINDS, placesFilled, readAlbum, readPile, readSwaps, takeSticker } from '../lib/stellar/album.ts';
import type { Album } from '../lib/stellar/album.ts';
import { heldEnded } from '../lib/stellar/held-change.ts';

import { AlbumBook } from './album-book.tsx';
import type { AlbumDesk, What } from './album-desk.ts';
import { refusalWords, tookWords } from './album-words.ts';
import { HeldChangeLine, useHeldChange } from './held-change.tsx';
import { LookAgain } from './look-again.tsx';
import { NoticeLine } from './notice-line.tsx';
import { OfferPanel } from './offer-panel.tsx';
import { PileCard } from './pile-card.tsx';
import { useReading } from './reading.ts';
import { problemWords } from './stellar-problems.ts';
import { SwapBoard } from './swap-board.tsx';
import { SwapLesson } from './swap-lesson.tsx';
import { useChange } from './use-change.ts';
import { OutcomeLine, WalletCard } from './wallet-card.tsx';
import { walletFirst } from './wallet-first.ts';
import type { WalletSeen } from './wallet-seen.ts';

const EMPTY = Array.from({ length: KINDS }, () => 0);

export function AlbumArea({ contractId, locale }: { readonly contractId: string; readonly locale: Locale }) {
  const [wallet, setWallet] = useState<WalletSeen>({ kind: 'checking' });
  const [working, setWorking] = useState(false);
  const [looking, setLooking] = useState(false);
  const [changes, setChanges] = useState(0);
  const [pressed, setPressed] = useState<{ readonly what: What; readonly number: number | undefined } | null>(null);
  const lastWhat = useRef<What>('start');
  /** The album as it was read right after the last change; `null` when that reading failed. */
  const after = useRef<Album | null>(null);
  /** The take that was told late to have gone through, the sticker its button named, and when that take was ready. */
  const [lateTake, setLateTake] = useState<{ readonly hash: string; readonly shown: number; readonly before: number } | null>(null);
  const me = wallet.kind === 'connected' ? wallet.address : null;

  const { state: pile, again: pileAgain } = useReading(contractId, () => readPile(contractId));
  const { state: swaps, again: swapsAgain } = useReading(contractId, () => readSwaps(contractId));
  const { state: album, again: albumAgain } = useReading(me === null ? null : `${contractId} ${me}`, () => readAlbum(contractId, me ?? ''));
  const readAll = useCallback(async () => {
    setLooking(true);
    const [read] = await Promise.all([albumAgain(), pileAgain(), swapsAgain()]);
    after.current = read?.album ?? null;
    setLooking(false);
  }, [albumAgain, pileAgain, swapsAgain]);
  const onChanged = useCallback(async () => {
    setChanges((count) => count + 1);
    await readAll();
  }, [readAll]);

  const held = useHeldChange(me, () => void onChanged());
  const busy = working || held.hash !== null;
  const change = useChange({ busy, onBusy: setWorking, holds: held.holds, wentThrough: held.wentThrough, onChanged }, (end) => refusalWords(end, lastWhat.current, locale));

  const missed = [pile, swaps, album].map((each) => (each.kind === 'problem' ? each.reason : each.kind === 'read' ? each.missed : null)).find((reason) => reason !== null) ?? null;

  if (missed === 'contract-not-found') {
    return (
      <>
        <div className="sea-missed">
          <NoticeLine kind="flag">{t('sticker.gone', locale)}</NoticeLine>
          <LookAgain desk={{ busy, looking, lookAgain: readAll }} locale={locale} />
        </div>
        <SwapLesson locale={locale} />
      </>
    );
  }

  const mine = album.kind === 'read' ? album.value.album : 'unknown';
  const open = mine === 'unknown' ? null : mine;
  const filled = open === null ? 0 : placesFilled(open);
  const desk: AlbumDesk | null =
    pile.kind !== 'read' || swaps.kind !== 'read'
      ? null
      : {
          contractId,
          wallet,
          me,
          pile: pile.value.pile,
          swaps: swaps.value.swaps,
          album: mine,
          busy,
          toldLate: held.ended?.end === 'went-through',
          noTestMoney: wallet.kind === 'connected' && wallet.testMoney === BigInt(0),
          press(what, work, done, more) {
            lastWhat.current = what;
            setPressed({ what, number: more?.number });
            void change.start(work, done, more?.after);
          },
          waitOf: (what, number) => (pressed !== null && pressed.what === what && pressed.number === number ? change.wait : null),
          lookAgain: readAll,
          looking,
        };
  const take = (shown: number) => {
    if (desk === null || me === null || open === null) return;
    const before = open.nextTake;
    desk.press('take', (onStage) => takeSticker(contractId, me, onStage), () => tookWords(after.current, before, shown, locale), {
      after() {
        const told = heldEnded(me);
        if (told !== null && told.hash !== null) setLateTake({ hash: told.hash, shown, before });
      },
    });
  };
  // Told late, the album is read only afterwards: its words wait for that, and go with the line that tells the end.
  const lateWords = working || looking || lateTake === null || held.ended?.hash !== lateTake.hash ? null : tookWords(open, lateTake.before, lateTake.shown, locale);

  return (
    <>
      {missed === null ? null : (
        <div className="sea-missed">
          <NoticeLine kind="refused">{problemWords(missed, locale)}</NoticeLine>
          <LookAgain desk={{ busy, looking, lookAgain: readAll }} locale={locale} />
        </div>
      )}
      <div className="sea-top" data-wallet={me === null ? 'away' : 'here'}>
        <section aria-labelledby="album" className="sea-album">
          <div className="sea-album-head">
            <h2 id="album">{t('sticker.yourAlbum', locale)}</h2>
            {open === null ? null : filled === KINDS ? (
              <p className="sea-ribbon">{t('sticker.full', locale)}</p>
            ) : (
              <p>{t('sticker.filled', locale, { count: String(filled), places: String(KINDS) })}</p>
            )}
            {me === null ? <p>{walletFirst(wallet, t('sticker.connectAlbum', locale), locale)}</p> : null}
            {album.kind === 'reading' ? <p role="status">{t('sticker.reading', locale)}</p> : null}
          </div>
          <AlbumBook counts={open?.counts ?? EMPTY} locale={locale} waiting={open?.openSwaps.map(({ gives }) => gives)} />
        </section>
        <div className="sea-side">
          {desk === null ? null : <PileCard desk={desk} locale={locale} onTake={take} />}
          <div className="sea-wallet">
            <WalletCard locale={locale} onWallet={setWallet} readAgain={changes} />
          </div>
        </div>
      </div>
      {desk === null ? (
        missed === null ? <p role="status">{t('sticker.readingSwaps', locale)}</p> : null
      ) : (
        <div className="sea-below" data-offer={open !== null}>
          <SwapBoard desk={desk} locale={locale} />
          {open === null ? null : <OfferPanel album={open} desk={desk} locale={locale} />}
        </div>
      )}
      {/* How a change ended stays in view wherever the page stands: the swap it was about has left the board by then. */}
      <div className="sea-told">
        <OutcomeLine locale={locale} outcome={change.outcome} />
        <HeldChangeLine busy={working} held={held} locale={locale} />
        {lateWords === null ? null : <p role="status">{lateWords}</p>}
        {change.outcome === null ? null : (
          <Button className="sea-quiet" onClick={change.clear} variant="outline">
            {t('sticker.close', locale)}
          </Button>
        )}
      </div>
    </>
  );
}
