/**
 * The first page of Sticker Swap. The albums, the pile and the swaps live in
 * the `album` contract; its address comes from the record that Tellop writes
 * when the person publishes it, read here on every request. This server code
 * asks no network: every question to Stellar goes out from the browser.
 */

import { Badge } from '@/components/ui/badge';

import { getLocale, t } from '../lib/i18n/index.js';
import { loadContractRecord } from '../lib/stellar/server.ts';

import { AlbumArea } from './album-area.tsx';
import { BeforePublishing } from './before-publishing.tsx';
import { GoodToKnow } from './good-to-know.tsx';

export const dynamic = 'force-dynamic';

export default async function Page() {
  const locale = getLocale();
  const record = await loadContractRecord('album');

  return (
    <main className="sea" data-tellop-app-marker="ok">
      <div className="sea-shell">
        <header className="sea-head">
          <h1>{t('app.title', locale)}</h1>
          <Badge className="sea-badge" variant="outline">
            {t('stellar.testNetwork', locale)}
          </Badge>
          <p>{t('app.tagline', locale)}</p>
        </header>
        {/* A contract published again has a new address: the working part starts afresh for it. */}
        {record.published ? <AlbumArea contractId={record.contractId} key={record.contractId} locale={locale} /> : <BeforePublishing locale={locale} />}
      </div>
      <GoodToKnow locale={locale} />
    </main>
  );
}
