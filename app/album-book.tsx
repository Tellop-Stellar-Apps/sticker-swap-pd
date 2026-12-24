/**
 * An open album: twelve places on two pages. A held friend is there in colour,
 * with its count when there is more than one; a missing one is its pale outline.
 */

import { t } from '../lib/i18n/index.js';
import type { Locale } from '../lib/i18n/index.js';
import { KINDS } from '../lib/stellar/album.ts';

import { friendName } from './friend-names.ts';
import { Sticker } from './sticker.tsx';

const PAGES = [0, KINDS / 2].map((first) => Array.from({ length: KINDS / 2 }, (_, at) => first + at));

type BookProps = {
  readonly locale: Locale;
  /** How many of each kind, kind 0 first. */
  readonly counts: readonly number[];
  /** Kinds of this album that wait in an open swap: they are in no place. */
  readonly waiting?: readonly number[];
  /** Kinds to point at: something just happened there. */
  readonly marked?: readonly number[];
  /** A small book shows its friends without their names (a screen reader still hears them). */
  readonly small?: boolean;
};

export function AlbumBook({ locale, counts, waiting = [], marked = [], small = false }: BookProps) {
  return (
    <div className="book" data-size={small ? 'small' : 'large'}>
      {PAGES.map((kinds) => (
        <ul className="book-page" key={kinds[0]}>
          {kinds.map((kind) => {
            const count = counts[kind] ?? 0;
            return (
              <li className="place" data-held={count > 0} data-marked={marked.includes(kind)} key={kind}>
                {/* A new count is a new sticker on the page: it is stuck on once more. */}
                <div className="place-sticker" key={count}>
                  <Sticker kind={kind} missing={count === 0} />
                  {count > 1 ? <span className="place-count">{t('sticker.times', locale, { count: String(count) })}</span> : null}
                </div>
                <p className={small ? 'sr-only' : 'place-name'}>
                  {friendName(kind, locale)}
                  <span className="sr-only">: {count > 0 ? t('sticker.placeHeld', locale) : t('sticker.placeMissing', locale)}</span>
                </p>
                {waiting.includes(kind) ? <p className="place-waits">{t('sticker.placeWaits', locale)}</p> : null}
              </li>
            );
          })}
        </ul>
      ))}
    </div>
  );
}
