/** Sentences that need a choice: why the contract said no, how long something waits, how old a swap is. */

import { formatDate, formatTime } from '../lib/format.js';
import { t } from '../lib/i18n/index.js';
import type { Locale } from '../lib/i18n/index.js';
import { ALBUM_REFUSALS } from '../lib/stellar/album.ts';
import type { Album } from '../lib/stellar/album.ts';
import type { ChangeEnd } from '../lib/stellar/change.ts';

import type { What } from './album-desk.ts';
import { friendName } from './friend-names.ts';

/** The app's own words for the contract's number. Two numbers mean something else for another change. `undefined`: the kit's words. */
export function refusalWords(end: Extract<ChangeEnd, { readonly ok: false }>, what: What, locale: Locale): string | undefined {
  switch (end.code) {
    case ALBUM_REFUSALS.alreadyStarted:
      return t('sticker.no901', locale);
    case ALBUM_REFUSALS.notStarted:
      return t('sticker.no902', locale);
    case ALBUM_REFUSALS.tooEarly:
      return t('sticker.no903', locale);
    case ALBUM_REFUSALS.noSuchKind:
      return t('sticker.no904', locale);
    case ALBUM_REFUSALS.sameKind:
      return t('sticker.no905', locale);
    case ALBUM_REFUSALS.notInAlbum:
      return what === 'offer' ? t('sticker.no906offer', locale) : t('sticker.no906accept', locale);
    case ALBUM_REFUSALS.tooManyOpen:
      return t('sticker.no907', locale);
    case ALBUM_REFUSALS.boardFull:
      return t('sticker.no908', locale);
    case ALBUM_REFUSALS.swapGone:
      return what === 'cancel' ? t('sticker.no909cancel', locale) : t('sticker.no909accept', locale);
    case ALBUM_REFUSALS.swapDiffers:
      return t('sticker.no910', locale);
    case ALBUM_REFUSALS.ownSwap:
      return t('sticker.no911', locale);
    case ALBUM_REFUSALS.notYourSwap:
      return t('sticker.no912', locale);
    default:
      return undefined;
  }
}

/**
 * Which sticker a take really gave, from the album read after it: somebody else may have taken the one the page showed.
 * `before` is when the next take was ready until then. Every take moves that on, so an album in which it did not move
 * is still the one from before.
 */
export function tookWords(album: Album | null, before: number, shown: number, locale: Locale): string {
  if (album === null || album.nextTake <= before) return t('sticker.tookUnread', locale);
  const friend = friendName(album.newest, locale);
  return album.newest === shown ? t('sticker.took', locale, { friend }) : t('sticker.tookOther', locale, { shown: friendName(shown, locale), friend });
}

/** "in about 5 hours": the network's clock is not the wall's, so it is never exact. */
export function waitWords(seconds: number, locale: Locale): string {
  const minutes = Math.ceil(seconds / 60);
  if (minutes <= 2) return t('sticker.inSoon', locale);
  if (minutes <= 50) return t('sticker.inMinutes', locale, { count: String(minutes) });
  const hours = Math.round(seconds / 3_600);
  if (hours <= 1) return t('sticker.inHour', locale);
  return hours < 48 ? t('sticker.inHours', locale, { count: String(hours) }) : t('sticker.inDays', locale, { count: String(Math.round(hours / 24)) });
}

/** A moment of the network as a day and a time here. */
export function momentWords(seconds: number, locale: Locale): string {
  const moment = new Date(seconds * 1_000);
  return t('sticker.moment', locale, { date: formatDate(moment, locale), time: formatTime(moment, locale) });
}

export function ageWords(seconds: number, locale: Locale): string {
  const days = Math.floor(Math.max(0, seconds) / 86_400);
  if (days === 0) return t('sticker.agoToday', locale);
  return days === 1 ? t('sticker.agoDay', locale) : t('sticker.agoDays', locale, { count: String(days) });
}
