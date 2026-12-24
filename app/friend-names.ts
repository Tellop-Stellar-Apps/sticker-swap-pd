/** The name of each sea friend, by its kind: 0 to 11, in the order of the contract's numbers. */

import { t } from '../lib/i18n/index.js';
import type { Locale } from '../lib/i18n/index.js';

const NAMES: readonly ((locale: Locale) => string)[] = [
  (locale) => t('sticker.crab', locale),
  (locale) => t('sticker.octopus', locale),
  (locale) => t('sticker.whale', locale),
  (locale) => t('sticker.seahorse', locale),
  (locale) => t('sticker.turtle', locale),
  (locale) => t('sticker.puffer', locale),
  (locale) => t('sticker.jellyfish', locale),
  (locale) => t('sticker.starfish', locale),
  (locale) => t('sticker.shrimp', locale),
  (locale) => t('sticker.ray', locale),
  (locale) => t('sticker.seal', locale),
  (locale) => t('sticker.clownfish', locale),
];

export function friendName(kind: number, locale: Locale): string {
  return NAMES[kind]?.(locale) ?? '';
}
