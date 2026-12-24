/**
 * One sticker: white paper with a peeled corner and a sea friend on it. A
 * missing one is the same friend as a pale outline, with no paper.
 *
 * The picture says nothing to a screen reader: the words beside it do.
 */

import { DRAWINGS } from './sea-friends.tsx';

export function Sticker({ kind, missing = false }: { readonly kind: number; readonly missing?: boolean }) {
  const friend = DRAWINGS[kind];
  if (friend === undefined) return null;
  const { name, Drawing } = friend;
  return (
    <svg aria-hidden="true" className={missing ? 'sticker is-missing' : 'sticker'} data-friend={name} viewBox="0 0 144 144">
      {missing ? null : (
        <>
          <path className="paper-shade" d="M 24 6 H 122 Q 140 6 140 24 V 114 L 114 142 H 24 Q 6 142 6 124 V 24 Q 6 6 24 6 Z" />
          <path className="paper" d="M 22 3 H 120 Q 138 3 138 21 V 111 L 111 138 H 22 Q 4 138 4 120 V 21 Q 4 3 22 3 Z" />
        </>
      )}
      <g className="friend" transform={missing ? 'translate(12 12)' : 'translate(13 12) scale(0.97)'}>
        <Drawing />
      </g>
      {missing ? null : <path className="paper-peel" d="M 138 111 L 111 138 C 113.5 130 113 120 109.5 114 C 117 116.5 130 115.5 138 111 Z" />}
    </svg>
  );
}
