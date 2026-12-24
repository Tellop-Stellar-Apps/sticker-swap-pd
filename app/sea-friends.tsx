/**
 * The twelve sea friends, drawn in code: each one is a few shapes in a square
 * of 120 by 120. A shape names what it is, never a colour: the coat, a second
 * coat, a pale belly, ink. `sea-look.css` gives those names their colours, so
 * one drawing serves the sticker in colour and the pale outline of a missing one.
 *
 * To add a friend: draw it here, put it in `DRAWINGS`, and give it its colours
 * in `sea-look.css` and its name in `friend-names.ts`. The contract knows how many
 * kinds there are (`KINDS`).
 */

import type { ReactNode } from 'react';

/** A dark round eye with a spot of light. */
function Eye({ x, y, r = 5.5 }: { readonly x: number; readonly y: number; readonly r?: number }) {
  return (
    <>
      <circle className="f-ink" cx={x} cy={y} r={r} />
      <circle className="f-shine" cx={x - r * 0.32} cy={y - r * 0.36} r={r * 0.36} />
    </>
  );
}

function Smile({ x, y, wide = 7 }: { readonly x: number; readonly y: number; readonly wide?: number }) {
  return <path className="f-thin" d={`M ${x - wide} ${y} Q ${x} ${y + wide} ${x + wide} ${y}`} />;
}

function Cheeks({ left, right, y }: { readonly left: number; readonly right: number; readonly y: number }) {
  return (
    <>
      <ellipse className="f-cheek" cx={left} cy={y} rx="4.5" ry="3" />
      <ellipse className="f-cheek" cx={right} cy={y} rx="4.5" ry="3" />
    </>
  );
}

/** Arms, legs and tails: thick round lines with an edge. All edges come first, so limbs that meet grow together. */
function Limbs({ lines, thin = false }: { readonly lines: readonly string[]; readonly thin?: boolean }) {
  return (
    <g className={thin ? 'f-limbs f-limbs-thin' : 'f-limbs'}>
      {lines.map((d) => (
        <path className="f-limb-edge" d={d} key={d} />
      ))}
      {lines.map((d) => (
        <path className="f-limb" d={d} key={d} />
      ))}
    </g>
  );
}

const Crab = () => (
  <>
    <Limbs lines={['M 32 80 Q 16 78 11 90', 'M 36 88 Q 24 92 21 104', 'M 88 80 Q 104 78 109 90', 'M 84 88 Q 96 92 99 104', 'M 34 68 Q 20 66 19 50', 'M 86 68 Q 100 66 101 50', 'M 48 56 L 46 40', 'M 72 56 L 74 40']} thin />
    <path className="f-coat" d="M 14 53 C -1 44 1 20 17 14 L 20 32 L 34 20 C 42 34 35 53 22 55 Z" />
    <path className="f-coat" d="M 106 53 C 121 44 119 20 103 14 L 100 32 L 86 20 C 78 34 85 53 98 55 Z" />
    <path className="f-coat" d="M 22 74 C 22 56 40 50 60 50 C 80 50 98 56 98 74 C 98 92 80 100 60 100 C 40 100 22 92 22 74 Z" />
    <circle className="f-mark" cx="36" cy="63" r="2.8" />
    <circle className="f-mark" cx="84" cy="63" r="2.8" />
    <circle className="f-mark" cx="60" cy="60" r="2.8" />
    <circle className="f-eyeball" cx="46" cy="36" r="9" />
    <circle className="f-eyeball" cx="74" cy="36" r="9" />
    <Eye r={5} x={47} y={37} />
    <Eye r={5} x={73} y={37} />
    <Cheeks left={36} right={84} y={77} />
    <Smile wide={10} x={60} y={76} />
  </>
);

const Octopus = () => (
  <>
    <Limbs
      lines={[
        'M 40 66 C 34 84 18 88 12 76 C 9 69 16 65 19 70',
        'M 80 66 C 86 84 102 88 108 76 C 111 69 104 65 101 70',
        'M 48 70 C 46 94 32 106 22 100 C 16 95 22 89 27 92',
        'M 72 70 C 74 94 88 106 98 100 C 104 95 98 89 93 92',
        'M 56 72 C 58 90 54 100 46 108',
        'M 64 72 C 62 90 66 100 74 108',
      ]}
    />
    <path className="f-coat" d="M 60 8 C 86 8 98 28 94 48 C 91 62 84 70 84 76 L 36 76 C 36 70 29 62 26 48 C 22 28 34 8 60 8 Z" />
    <path className="f-bare" d="M 39 72 L 81 72 L 76 82 L 44 82 Z" />
    <circle className="f-mark" cx="44" cy="22" r="5" />
    <circle className="f-mark" cx="58" cy="17" r="3.5" />
    <circle className="f-mark" cx="82" cy="28" r="4.5" />
    <Eye r={7} x={46} y={47} />
    <Eye r={7} x={74} y={47} />
    <Cheeks left={38} right={82} y={60} />
    <Smile x={60} y={56} />
  </>
);

const Whale = () => (
  <>
    <path className="f-water" d="M 48 32 C 48 18 36 12 28 20 M 48 32 C 48 16 60 8 70 17" />
    <path
      className="f-coat"
      d="M 8 70 C 8 46 28 36 50 36 C 74 36 82 56 94 56 C 101 56 101 48 100 41 C 90 41 84 33 84 23 C 92 21 100 25 103 32 C 106 24 112 20 118 22 C 119 33 115 40 109 43 C 112 74 98 104 58 104 C 26 104 8 92 8 70 Z"
    />
    <path className="f-pale" d="M 8.5 74 C 26 84 52 78 76 100 C 50 108 12 104 8.5 74 Z" />
    <path className="f-thin" d="M 20 84 Q 28 92 34 101 M 36 83 Q 46 90 52 102" />
    <path className="f-dark" d="M 62 78 C 66 92 78 98 88 94 C 88 84 80 76 70 73 Z" />
    <Eye r={5.5} x={31} y={62} />
    <ellipse className="f-cheek" cx="42" cy="70" rx="5" ry="3" />
  </>
);

const Seahorse = () => (
  <>
    <path className="f-dark" d="M 82 46 C 98 40 106 56 99 74 C 92 78 86 74 82 70 Z" />
    <path className="f-thin" d="M 88 54 L 97 52 M 88 62 L 98 65" />
    <Limbs lines={['M 66 78 C 74 98 60 112 46 106 C 34 100 38 84 50 89']} />
    <path className="f-dark" d="M 50 22 L 47 8 L 57 13 L 63 3 L 69 13 L 80 11 L 76 26 Z" />
    <path
      className="f-coat"
      d="M 47 28 C 51 14 74 14 78 30 C 80 40 90 46 90 60 C 90 74 80 80 76 90 C 70 90 62 90 58 86 C 50 80 42 74 42 62 C 42 54 50 52 51 45 L 28 50 C 20 51 18 38 25 37 Z"
    />
    <path className="f-thin" d="M 44 60 Q 56 58 62 50 M 45 70 Q 60 68 68 58 M 52 80 Q 66 78 74 66" />
    <Eye r={6} x={61} y={32} />
    <ellipse className="f-cheek" cx="51" cy="39" rx="4" ry="2.6" />
  </>
);

const Turtle = () => (
  <>
    <path className="f-coat" d="M 28 74 C 20 78 8 88 6 98 C 18 102 34 94 40 78 Z" />
    <path className="f-coat" d="M 70 56 C 76 46 80 38 92 36 C 106 34 115 44 114 55 C 113 66 104 71 94 71 C 88 71 84 70 78 68 Z" />
    <path className="f-pale" d="M 14 70 C 20 86 74 86 82 70 Z" />
    <path className="f-dark" d="M 10 70 C 8 38 28 22 48 22 C 68 22 88 38 86 70 C 60 78 34 78 10 70 Z" />
    <path className="f-tile" d="M 38 36 L 58 36 L 65 50 L 57 62 L 39 62 L 31 50 Z" />
    <path className="f-thin" d="M 38 36 L 33 27 M 58 36 L 63 27 M 65 50 L 82 50 M 31 50 L 14 50 M 57 62 L 62 74 M 39 62 L 34 74" />
    <path className="f-coat" d="M 58 72 C 72 78 74 98 60 110 C 48 104 42 88 46 74 Z" />
    <Eye r={5.5} x={96} y={49} />
    <path className="f-thin" d="M 98 61 Q 105 62 109 57" />
    <ellipse className="f-cheek" cx="88" cy="59" rx="4" ry="2.6" />
  </>
);

const Puffer = () => (
  <>
    <path className="f-dark" d="M 86 62 C 94 48 106 42 115 46 C 109 56 109 68 115 78 C 106 82 94 76 86 62 Z" />
    <path className="f-thin" d="M 98 56 L 107 53 M 98 68 L 107 71" />
    <path className="f-spikes" d="M 49 27 L 54 12 L 59 27 M 65 29 L 77 18 L 75 34 M 79 38 L 95 34 L 86 47 M 81 84 L 87 99 L 73 92 M 68 94 L 66 111 L 57 97 M 51 97 L 42 111 L 40 94 M 35 92 L 21 99 L 27 84 M 24 79 L 7 80 L 20 69 M 19 63 L 4 56 L 20 52 M 22 47 L 13 34 L 29 38 M 33 34 L 31 18 L 43 29" />
    <circle className="f-coat" cx="54" cy="62" r="37" />
    <path className="f-belly" d="M 22 78 C 36 71 72 71 86 78 C 80 90 68 96.5 54 96.5 C 40 96.5 28 90 22 78 Z" />
    <circle className="f-mark" cx="50" cy="33" r="3.4" />
    <circle className="f-mark" cx="62" cy="37" r="4" />
    <circle className="f-mark" cx="74" cy="42" r="3" />
    <circle className="f-eyeball" cx="29" cy="51" r="9.5" />
    <circle className="f-eyeball" cx="59" cy="51" r="11" />
    <Eye r={6} x={28} y={52} />
    <Eye r={6.8} x={57} y={52} />
    <ellipse className="f-lips" cx="42" cy="70" rx="9" ry="6.5" />
    <path className="f-thin" d="M 37 70 Q 42 73 47 70" />
    <path className="f-dark" d="M 68 70 C 74 62 84 64 86 70 C 86 78 76 82 68 78 Z" />
    <ellipse className="f-cheek" cx="62" cy="68" rx="4" ry="2.8" />
  </>
);

const Jellyfish = () => (
  <>
    <Limbs lines={['M 28 58 C 18 74 34 82 26 98 Q 23 105 27 111', 'M 92 58 C 102 74 86 82 94 98 Q 97 105 93 111']} thin />
    <Limbs lines={['M 46 60 C 36 76 54 84 46 102 Q 44 108 47 113', 'M 74 60 C 84 76 66 84 74 102 Q 76 108 73 113', 'M 60 60 C 52 74 68 82 60 98']} thin />
    <path
      className="f-coat"
      d="M 14 58 C 10 26 34 8 60 8 C 86 8 110 26 106 58 C 104 68 94 68 90 60 C 87 70 74 70 70 61 C 67 71 53 71 50 61 C 46 70 33 70 30 60 C 26 68 16 68 14 58 Z"
    />
    <path className="f-gleam" d="M 27 38 Q 32 23 46 18" />
    <Eye r={6.5} x={45} y={42} />
    <Eye r={6.5} x={75} y={42} />
    <Cheeks left={35} right={85} y={51} />
    <Smile wide={6} x={60} y={47} />
  </>
);

const Starfish = () => (
  <>
    <path
      className="f-coat"
      d="M 53.9 17.4 Q 60 8 66.1 17.4 L 73.2 37.1 Q 74.7 43.8 81.5 43 L 102.4 43.8 Q 113.3 46.7 106.2 55.2 L 89.6 68 Q 83.8 71.7 86.7 77.8 L 92.4 97.9 Q 92.9 109.3 82.6 105.2 L 65.2 93.6 Q 60 89 54.8 93.6 L 37.4 105.2 Q 27.1 109.3 27.6 97.9 L 33.3 77.8 Q 36.2 71.7 30.4 68 L 13.8 55.2 Q 6.7 46.7 17.6 43.8 L 38.5 43 Q 45.3 43.8 46.8 37.1 Z"
    />
    <circle className="f-mark" cx="60" cy="25" r="3.6" />
    <circle className="f-mark" cx="60" cy="37" r="2.6" />
    <circle className="f-mark" cx="25" cy="51" r="3.4" />
    <circle className="f-mark" cx="95" cy="51" r="3.4" />
    <circle className="f-mark" cx="37" cy="95" r="3.4" />
    <circle className="f-mark" cx="83" cy="95" r="3.4" />
    <circle className="f-mark" cx="43" cy="85" r="2.4" />
    <circle className="f-mark" cx="77" cy="85" r="2.4" />
    <Eye r={5.5} x={50} y={58} />
    <Eye r={5.5} x={70} y={58} />
    <Cheeks left={42} right={78} y={67} />
    <path className="f-mouth" d="M 52 67 Q 60 69 68 67 Q 66 79 60 79 Q 54 79 52 67 Z" />
  </>
);

const Shrimp = () => (
  <>
    <path className="f-feeler" d="M 26 46 C 10 38 4 22 12 8 M 30 40 C 24 24 34 8 50 6" />
    <path className="f-thin" d="M 46 62 L 40 76 M 56 58 L 52 72 M 66 56 L 63 69" />
    <path className="f-dark" d="M 66 92 C 56 78 42 78 34 84 C 40 88 41 92 36 96 C 44 98 44 102 38 108 C 52 114 64 106 70 96 Z" />
    <path
      className="f-coat"
      d="M 14 50 C 22 30 44 18 64 20 C 92 22 110 42 108 64 C 106 88 88 102 66 101 L 63 86 C 76 86 84 76 82 66 C 80 56 70 54 60 58 C 48 64 32 66 14 50 Z"
    />
    <path className="f-thin" d="M 54 22 Q 48 42 56 59 M 74 22 Q 68 38 71 55 M 94 33 Q 82 44 80 58 M 106 53 Q 94 58 83 68 M 104 78 Q 92 74 82 75 M 90 95 Q 84 87 77 83" />
    <Eye r={5.5} x={37} y={43} />
    <ellipse className="f-cheek" cx="42" cy="54" rx="4.4" ry="2.8" />
  </>
);

const Ray = () => (
  <>
    <Limbs lines={['M 60 88 C 60 104 48 98 38 101 C 28 104 26 112 14 111']} thin />
    <path
      className="f-coat"
      d="M 48 18 C 50 24 54 26 60 26 C 66 26 70 24 72 18 C 80 18 82 26 82 32 C 92 40 104 40 115 34 C 116 54 100 66 86 74 C 80 80 76 92 60 92 C 44 92 40 80 34 74 C 20 66 4 54 5 34 C 16 40 28 40 38 32 C 38 26 40 18 48 18 Z"
    />
    <circle className="f-dot" cx="18" cy="48" r="3.4" />
    <circle className="f-dot" cx="29" cy="57" r="4" />
    <circle className="f-dot" cx="102" cy="48" r="3.4" />
    <circle className="f-dot" cx="91" cy="57" r="4" />
    <circle className="f-dot" cx="50" cy="78" r="3.4" />
    <circle className="f-dot" cx="70" cy="78" r="3.4" />
    <circle className="f-dot" cx="60" cy="70" r="3" />
    <Eye r={6} x={46} y={42} />
    <Eye r={6} x={74} y={42} />
    <Cheeks left={40} right={80} y={53} />
    <Smile x={60} y={49} />
  </>
);

const Seal = () => (
  <>
    <path
      className="f-coat"
      d="M 8 42 C 6 20 22 8 40 8 C 58 8 70 20 70 38 C 72 56 82 66 94 60 C 100 56 96 46 90 40 C 98 34 108 38 108 48 C 116 46 121 56 116 66 C 110 86 92 106 62 108 C 36 110 20 100 20 80 C 20 66 10 58 8 42 Z"
    />
    <path className="f-belly" d="M 24 72 C 34 76 46 76 52 70 C 60 82 56 98 46 106 C 30 104 23 94 24 72 Z" />
    <path className="f-dark" d="M 58 78 C 52 90 40 98 26 104 C 28 112 52 114 64 104 C 72 98 74 88 72 80 Z" />
    <ellipse className="f-belly" cx="38" cy="48" rx="17" ry="12" />
    <Eye r={6.5} x={23} y={33} />
    <Eye r={6.5} x={52} y={33} />
    <path className="f-ink" d="M 31 40 Q 38 36 45 40 Q 43 47 38 48 Q 33 47 31 40 Z" />
    <path className="f-thin" d="M 38 48 Q 37 55 30 54 M 38 48 Q 39 55 46 54" />
    <path className="f-hair" d="M 22 48 L 3 45 M 22 53 L 5 57 M 55 48 L 76 45 M 55 53 L 74 58" />
  </>
);

const Clownfish = () => (
  <>
    <path className="f-coat" d="M 40 34 C 46 14 62 12 68 20 C 76 14 88 22 88 40 Z" />
    <path className="f-coat" d="M 52 86 C 52 102 62 108 74 104 C 78 98 78 90 76 82 Z" />
    <path className="f-coat" d="M 92 60 C 98 44 108 36 115 40 C 112 52 112 68 115 80 C 108 84 98 76 92 60 Z" />
    <path className="f-coat" d="M 6 62 C 10 40 32 28 56 28 C 80 28 94 46 100 60 C 94 76 80 94 56 94 C 32 94 10 82 6 62 Z" />
    <path className="f-pale" d="M 40 30 C 32 48 32 74 40 92 C 46 94 50 94 54 94 C 46 74 46 48 54 28 C 50 28 46 28 40 30 Z" />
    <path className="f-pale" d="M 76 34 C 70 50 70 72 76 88 C 80 86 83 83 86 80 C 82 68 82 54 86 42 C 83 39 80 36 76 34 Z" />
    <path className="f-dark" d="M 58 62 C 66 54 74 58 76 66 C 72 76 62 76 58 70 Z" />
    <Eye r={6} x={24} y={54} />
    <path className="f-thin" d="M 9 70 Q 17 76 24 71" />
    <ellipse className="f-cheek" cx="29" cy="66" rx="4" ry="2.8" />
  </>
);

/** Kind 0 first, in the order of the contract's numbers. */
export const DRAWINGS: readonly { readonly name: string; readonly Drawing: () => ReactNode }[] = [
  { name: 'crab', Drawing: Crab },
  { name: 'octopus', Drawing: Octopus },
  { name: 'whale', Drawing: Whale },
  { name: 'seahorse', Drawing: Seahorse },
  { name: 'turtle', Drawing: Turtle },
  { name: 'puffer', Drawing: Puffer },
  { name: 'jellyfish', Drawing: Jellyfish },
  { name: 'starfish', Drawing: Starfish },
  { name: 'shrimp', Drawing: Shrimp },
  { name: 'ray', Drawing: Ray },
  { name: 'seal', Drawing: Seal },
  { name: 'clownfish', Drawing: Clownfish },
];
