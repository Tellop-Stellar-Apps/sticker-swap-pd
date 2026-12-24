/** What the parts of the published page share: the wallet, what was read, and one change at a time. */

import type { Album, Pile, Swap } from '../lib/stellar/album.ts';
import type { ChangeEnd, OnStage } from '../lib/stellar/change.ts';

import type { WalletSeen } from './wallet-seen.ts';
import type { ChangeWait } from './wallet-wait.ts';

/** The five changes of this app. */
export type What = 'start' | 'take' | 'offer' | 'accept' | 'cancel';

export type AlbumDesk = {
  readonly contractId: string;
  readonly wallet: WalletSeen;
  /** The connected wallet's address, or `null`. */
  readonly me: string | null;
  readonly pile: Pile;
  readonly swaps: readonly Swap[];
  /** The connected wallet's album; `null` when it never started one, `'unknown'` while it is read or could not be. */
  readonly album: Album | null | 'unknown';
  /** A change is under way, or one may still go through: every button for a change rests. */
  readonly busy: boolean;
  /** An earlier change was told late to have gone through, maybe in another tab. It may have been an offer. */
  readonly toldLate: boolean;
  /** The wallet has no test XLM at all, so it cannot pay the network's small fee. */
  readonly noTestMoney: boolean;
  /**
   * Starts a change. `done` says how it ended well; a function is asked once the page was read again.
   * `after` runs once when it went through, also when that is told late. `number` is the swap's.
   */
  readonly press: (what: What, work: (onStage: OnStage) => Promise<ChangeEnd>, done: string | (() => string), more?: { readonly number?: number; readonly after?: () => void }) => void;
  /** The wait of the button that was pressed, for that button only. `number` is the swap's. */
  readonly waitOf: (what: What, number?: number) => ChangeWait | null;
  /** Reads the page once more; `looking` while it does. */
  readonly lookAgain: () => void;
  readonly looking: boolean;
};
