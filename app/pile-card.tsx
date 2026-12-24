'use client';

/** The one pile everybody takes from: which friends come next, and this wallet's turn. */

import { t } from '../lib/i18n/index.js';
import type { Locale } from '../lib/i18n/index.js';
import { FIRST_STICKERS, secondsLeft, startAlbum } from '../lib/stellar/album.ts';

import type { AlbumDesk } from './album-desk.ts';
import { momentWords, waitWords } from './album-words.ts';
import { friendName } from './friend-names.ts';
import { LookAgain } from './look-again.tsx';
import { Sticker } from './sticker.tsx';
import { WaitButton } from './wallet-card.tsx';

type PileProps = {
  readonly desk: AlbumDesk;
  readonly locale: Locale;
  /** Takes the next sticker. `shown` is the one that the button names. */
  readonly onTake: (shown: number) => void;
};

export function PileCard({ desk, locale, onTake }: PileProps) {
  const { next } = desk.pile;
  // A new album gets the first four at once, so those are the ones to show large.
  const large = desk.album === null ? FIRST_STICKERS : 1;
  return (
    <section aria-labelledby="pile" className="sheet pile">
      <div className="sheet-head">
        <h2 id="pile">{t('sticker.pile', locale)}</h2>
        <p>{t('sticker.pileNoLuck', locale)}</p>
      </div>
      <ol className="pile-next" data-large={large}>
        {next.map((kind, at) => (
          <li data-large={at < large} key={`${desk.pile.taken + at}`}>
            <Sticker kind={kind} />
            <span className="sr-only">{friendName(kind, locale)}</span>
          </li>
        ))}
      </ol>
      <PileTurn desk={desk} locale={locale} onTake={onTake} />
    </section>
  );
}

function PileTurn({ desk, locale, onTake }: PileProps) {
  const { me, album, pile, contractId } = desk;
  // Without a wallet the card beside this one says what to do first.
  if (me === null || album === 'unknown') return null;
  const [first = 0] = pile.next;
  const rests = desk.busy || desk.noTestMoney;
  const noTestMoney = desk.noTestMoney ? <p>{t('sticker.noTestMoney', locale)}</p> : null;

  if (album === null) {
    const friends = pile.next.slice(0, FIRST_STICKERS).map((kind) => friendName(kind, locale)).join(', ');
    return (
      <>
        <p>{t('sticker.startWords', locale, { friends })}</p>
        <WaitButton
          busy={rests}
          className="sea-main"
          locale={locale}
          onClick={() => desk.press('start', (onStage) => startAlbum(contractId, me, onStage), t('sticker.started', locale))}
          wait={desk.waitOf('start')}
        >
          {t('sticker.start', locale)}
        </WaitButton>
        {noTestMoney}
      </>
    );
  }

  const left = secondsLeft(album, pile);
  if (left > 0) {
    return (
      <>
        <p>{t('sticker.waiting', locale, { wait: waitWords(left, locale), moment: momentWords(album.nextTake, locale) })}</p>
        <LookAgain desk={desk} locale={locale} />
      </>
    );
  }
  return (
    <>
      <WaitButton
        busy={rests}
        className="sea-main"
        locale={locale}
        onClick={() => onTake(first)}
        wait={desk.waitOf('take')}
      >
        {t('sticker.take', locale, { friend: friendName(first, locale) })}
      </WaitButton>
      {noTestMoney ?? <p>{t('sticker.takeWords', locale, { hours: String(pile.hoursBetween) })}</p>}
    </>
  );
}
