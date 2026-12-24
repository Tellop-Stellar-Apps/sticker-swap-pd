/** A swap told by its two pictures: what it gives, and what it wants for it. */

import { ArrowLeftRight } from 'lucide-react';

import { t } from '../lib/i18n/index.js';
import type { Locale } from '../lib/i18n/index.js';

import { friendName } from './friend-names.ts';
import { Sticker } from './sticker.tsx';

export function SwapPair(props: {
  readonly locale: Locale;
  readonly gives: number;
  readonly wants: number;
  /** A sticker that is not there is drawn as its outline, as in the album: given away already, or not held by the one who looks. */
  readonly givesMissing?: boolean;
  readonly wantsMissing?: boolean;
}) {
  const { locale, gives, wants } = props;
  return (
    <div className="pair">
      <figure>
        <Sticker kind={gives} missing={props.givesMissing} />
        <figcaption>
          <span>{t('sticker.gives', locale)}</span> {friendName(gives, locale)}
        </figcaption>
      </figure>
      <ArrowLeftRight aria-hidden="true" className="pair-arrows" />
      <figure>
        <Sticker kind={wants} missing={props.wantsMissing} />
        <figcaption>
          <span>{t('sticker.wants', locale)}</span> {friendName(wants, locale)}
        </figcaption>
      </figure>
    </div>
  );
}
