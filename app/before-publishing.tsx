'use client';

/** The page before its contract is published: the example that can be pressed, and what to do next. No network. */

import { t } from '../lib/i18n/index.js';
import type { Locale } from '../lib/i18n/index.js';

import { PublishGuide } from './publish-guide.tsx';
import { SwapLesson } from './swap-lesson.tsx';

export function BeforePublishing({ locale }: { readonly locale: Locale }) {
  return (
    <>
      <SwapLesson locale={locale} />
      <div className="sheet sea-guide">
        <PublishGuide locale={locale} values={[{ input: 'hours_between', words: t('sticker.valueHours', locale) }]} wallet={{ kind: 'checking' }} />
      </div>
    </>
  );
}
