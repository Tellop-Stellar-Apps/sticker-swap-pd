'use client';

/**
 * The example that teaches the swap: two albums side by side and a sticker
 * that waits on the board between them, as it does in the contract. One press
 * changes both albums at once; the next one shows that nothing moves when one
 * side is missing. No wallet, no network.
 */

import { useState } from 'react';

import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';

import { t } from '../lib/i18n/index.js';
import type { Locale } from '../lib/i18n/index.js';

import { AlbumBook } from './album-book.tsx';
import { SwapPair } from './swap-pair.tsx';

const CRAB = 0;
const WHALE = 2;

/** Mia had two crabs: one of them left her album when she offered it, and waits on the board. */
const MIA = [1, 1, 0, 0, 2, 1, 0, 1, 1, 0, 1, 1];
const LEO = [0, 1, 1, 2, 0, 1, 1, 0, 1, 1, 0, 1];

const withCount = (counts: readonly number[], kind: number, count: number) => counts.map((each, at) => (at === kind ? count : each));

type Scene = 'offered' | 'swapped' | 'missing';

/** Both albums and the board at each step of the example. */
const SCENES: Readonly<Record<Scene, { readonly mia: readonly number[]; readonly leo: readonly number[]; readonly next: Scene }>> = {
  offered: { mia: MIA, leo: LEO, next: 'swapped' },
  swapped: { mia: withCount(MIA, WHALE, 1), leo: withCount(withCount(LEO, WHALE, 0), CRAB, 1), next: 'missing' },
  missing: { mia: MIA, leo: withCount(LEO, WHALE, 0), next: 'offered' },
};

export function SwapLesson({ locale }: { readonly locale: Locale }) {
  const [scene, setScene] = useState<Scene>('offered');
  const { mia, leo, next } = SCENES[scene];
  const said = { offered: t('sticker.lessonOffered', locale), swapped: t('sticker.lessonSwapped', locale), missing: t('sticker.lessonMissing', locale) };
  const press = { offered: t('sticker.lessonSwap', locale), swapped: t('sticker.lessonWhatIf', locale), missing: t('sticker.lessonAgain', locale) };
  return (
    <section aria-labelledby="lesson" className="lesson" data-scene={scene}>
      <div className="lesson-head">
        <h2 id="lesson">{t('sticker.lessonTitle', locale)}</h2>
        <Badge className="sea-badge" variant="outline">
          {t('sticker.example', locale)}
        </Badge>
      </div>
      <div className="lesson-row">
        <div className="lesson-album" data-side="left">
          <h3>{t('sticker.miaAlbum', locale)}</h3>
          <AlbumBook counts={mia} locale={locale} marked={scene === 'swapped' ? [WHALE] : []} small />
        </div>
        <div className="lesson-board">
          <SwapPair gives={CRAB} givesMissing={scene === 'swapped'} locale={locale} wants={WHALE} wantsMissing={scene !== 'offered'} />
          <Button className="sea-main" onClick={() => setScene(next)}>
            {press[scene]}
          </Button>
          <p className="lesson-said" role="status">
            {said[scene]}
          </p>
        </div>
        <div className="lesson-album" data-side="right">
          <h3>{t('sticker.leoAlbum', locale)}</h3>
          <AlbumBook counts={leo} locale={locale} marked={scene === 'swapped' ? [CRAB] : scene === 'missing' ? [WHALE] : []} small />
        </div>
      </div>
    </section>
  );
}
