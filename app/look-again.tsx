'use client';

/** "Look again": the page asks nothing on a timer, so a person asks when somebody else may have changed something. */

import { Button } from '@/components/ui/button';

import { t } from '../lib/i18n/index.js';
import type { Locale } from '../lib/i18n/index.js';

import type { AlbumDesk } from './album-desk.ts';

export function LookAgain({ desk, locale }: { readonly desk: Pick<AlbumDesk, 'busy' | 'looking' | 'lookAgain'>; readonly locale: Locale }) {
  return (
    <Button className="sea-quiet" disabled={desk.busy || desk.looking} onClick={desk.lookAgain} variant="outline">
      {desk.looking ? t('sticker.looking', locale) : t('sticker.lookAgain', locale)}
    </Button>
  );
}
