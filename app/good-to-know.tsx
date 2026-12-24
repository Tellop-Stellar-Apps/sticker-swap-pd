/** What the app does not promise, in plain words, on the sand at the foot of the page. */

import { t } from '../lib/i18n/index.js';
import type { Locale } from '../lib/i18n/index.js';

export function GoodToKnow({ locale }: { readonly locale: Locale }) {
  return (
    <footer className="sand">
      <svg aria-hidden="true" className="sand-edge" preserveAspectRatio="none" viewBox="0 0 1200 40">
        <path d="M 0 22 C 100 2 200 2 300 20 S 500 40 600 22 S 800 2 900 18 S 1100 38 1200 20 V 41 H 0 Z" />
      </svg>
      <div className="sand-words">
        <h2>{t('sticker.know', locale)}</h2>
        <ul>
          <li>{t('sticker.knowValue', locale)}</li>
          <li>{t('sticker.knowPile', locale)}</li>
          <li>{t('sticker.knowOffer', locale)}</li>
          <li>{t('sticker.knowOld', locale)}</li>
          <li>{t('sticker.knowWallets', locale)}</li>
          <li>{t('sticker.knowNetwork', locale)}</li>
        </ul>
      </div>
    </footer>
  );
}
