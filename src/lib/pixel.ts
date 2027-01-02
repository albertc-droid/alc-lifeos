// Little Buddy (v1.79.0): Buddy as a tiny pixel figure who hangs from the top of the page when it's pulled down.
// Pure, so Node can test it: poses become a grid of letters, and the grid becomes one SVG path per colour.

/** Room for the body, both arms out, arms straight up and the legs. He stands on the bottom row, in the middle. */
export const COLS = 20;
export const ROWS = 17;

/** B body, W eye white, K ink (pupils, mouth, closed eyes). */
export type Ink = 'B' | 'W' | 'K';
type Arm = 'hang' | 'up' | 'out' | 'down';
export interface Pose {
  /** Left and right arm. */
  arms: [Arm, Arm];
  /** stand; left or right foot lifted; kick left or right (dangling). */
  legs: 'stand' | 'left' | 'right' | 'kickL' | 'kickR';
  /** Where the pupils look, or eyes shut. */
  eyes: 'ahead' | 'left' | 'right' | 'up' | 'down' | 'shut';
  /** `tucked`: a small one, low down, under a moustache. */
  mouth: 'smile' | 'open' | 'small' | 'tucked';
  /** His body shifted over his feet. */
  lean?: -1 | 0 | 1;
}

const BODY = [
  '..BBBBBBBB..',
  '.BBBBBBBBBB.',
  'BBBBBBBBBBBB',
  'BBBBBBBBBBBB',
  'BBBBBBBBBBBB',
  'BBBBBBBBBBBB',
  'BBBBBBBBBBBB',
  'BBBBBBBBBBBB',
  '.BBBBBBBBBB.',
  '..BBBBBBBB..',
];
export const LEFT = (COLS - BODY[0].length) / 2;
const LEG = 2;
/** The row his forehead is on. */
export const TOP = ROWS - LEG - BODY.length;

// Googly like the icon's: the left eye bigger than the right.
const EYES = [{ x: 1, y: 1, rows: ['.WW.', 'WWWW', 'WWWW', '.WW.'] }, { x: 7, y: 1, rows: ['WWW', 'WWW', 'WWW'] }];
const PUPILS: Record<Exclude<Pose['eyes'], 'shut'>, [number, number][]> = {
  ahead: [[1, 1], [1, 1]], left: [[0, 1], [0, 1]], right: [[2, 1], [1, 1]], up: [[1, 0], [1, 0]], down: [[1, 2], [1, 1]],
};

export function draw(p: Pose): string[] {
  const g = Array.from({ length: ROWS }, () => Array<string>(COLS).fill('.'));
  const put = (x: number, y: number, c: Ink) => { if (g[y]?.[x] !== undefined) g[y][x] = c; };
  const box = (x: number, y: number, w: number, h: number, c: Ink = 'B') => { for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) put(x + i, y + j, c); };
  const x0 = LEFT + (p.lean ?? 0);
  const last = BODY[0].length - 1;

  BODY.forEach((row, j) => [...row].forEach((c, i) => { if (c === 'B') put(x0 + i, TOP + j, 'B'); }));

  p.arms.forEach((arm, k) => {
    // Drawn for the left side, mirrored for the right.
    const side = (x: number, y: number, w: number, h: number) => box(k ? x0 + last - x - w + 1 : x0 + x, TOP + y, w, h);
    if (arm === 'hang') side(1, -5, 2, 7);
    else if (arm === 'up') { side(-2, 2, 2, 3); side(-3, 0, 2, 3); }
    else if (arm === 'out') side(-3, 4, 3, 2);
    else { side(-1, 5, 1, 3); side(-2, 6, 1, 3); }
  });

  const feet = TOP + BODY.length;
  [LEFT + 2, LEFT + 8].forEach((x, k) => {
    const lifted = p.legs === (k ? 'right' : 'left');
    const kick = p.legs === 'kickL' ? -1 : p.legs === 'kickR' ? 1 : 0;
    box(x, feet, 2, 1);
    if (!lifted) box(x + kick, feet + 1, 2, 1);
  });

  EYES.forEach((eye, k) => {
    const ex = x0 + eye.x, ey = TOP + eye.y;
    if (p.eyes === 'shut') { box(ex, ey + 2, eye.rows[0].length, 1, 'K'); return; }
    eye.rows.forEach((row, j) => [...row].forEach((c, i) => { if (c === 'W') put(ex + i, ey + j, 'W'); }));
    const [px, py] = PUPILS[p.eyes][k];
    box(ex + px, ey + py, 2, 2, 'K');
  });

  const mx = x0 + 4, my = TOP + 6;
  if (p.mouth === 'smile') { put(mx, my, 'K'); put(mx + 3, my, 'K'); box(mx + 1, my + 1, 2, 1, 'K'); }
  else if (p.mouth === 'open') { box(mx, my, 4, 1, 'K'); box(mx + 1, my + 1, 2, 1, 'K'); }
  else box(mx + 1, my + (p.mouth === 'tucked' ? 2 : 1), 2, 1, 'K');

  return g.map((r) => r.join(''));
}

/** One SVG path for every square of a colour, in grid units (rows merged into runs). */
export function pathOf(grid: string[], ink: string): string {
  const out: string[] = [];
  grid.forEach((row, y) => {
    for (let x = 0; x < row.length; x++) {
      if (row[x] !== ink) continue;
      let w = 1;
      while (row[x + w] === ink) w++;
      out.push(`M${x} ${y}h${w}v1h${-w}z`);
      x += w;
    }
  });
  return out.join('');
}

/** One drawing in an act: the pose, how long it stays, and (juggling) how far round the stars are, 0 to 1. */
export interface Frame { pose: Pose; ms: number; stars?: number }
const f = (pose: Partial<Pose>, ms: number, stars?: number): Frame => ({ pose: { arms: ['down', 'down'], legs: 'stand', eyes: 'ahead', mouth: 'smile', ...pose }, ms, stars });

/** Holding on to the edge while the page is pulled, feet dangling. */
export const HANG: Frame[] = [
  f({ arms: ['hang', 'hang'], legs: 'kickL', eyes: 'down', mouth: 'small' }, 160),
  f({ arms: ['hang', 'hang'], legs: 'stand', eyes: 'down', mouth: 'small' }, 110),
  f({ arms: ['hang', 'hang'], legs: 'kickR', eyes: 'down', mouth: 'small' }, 160),
  f({ arms: ['hang', 'hang'], legs: 'stand', eyes: 'down', mouth: 'small' }, 110),
];
export const FALL: Frame = f({ arms: ['up', 'up'], legs: 'stand', eyes: 'down', mouth: 'open' }, 0);
export const LAND: Frame = f({ arms: ['out', 'out'] }, 0);
export const LEAP: Frame = f({ arms: ['up', 'up'], legs: 'kickL', eyes: 'up', mouth: 'open' }, 0);
/** Reduce Motion: he just stands there. */
export const STAND: Frame = f({}, 0);

export type Act = 'dance' | 'juggle' | 'wave' | 'doze';
export const ACTS: Record<Act, Frame[]> = {
  dance: [
    f({ arms: ['up', 'out'], legs: 'right', lean: -1, eyes: 'left' }, 170),
    f({ arms: ['out', 'out'] }, 110),
    f({ arms: ['out', 'up'], legs: 'left', lean: 1, eyes: 'right' }, 170),
    f({ arms: ['out', 'out'] }, 110),
    f({ arms: ['up', 'out'], legs: 'right', lean: -1, eyes: 'left' }, 170),
    f({ arms: ['out', 'out'] }, 110),
    f({ arms: ['up', 'up'], legs: 'left', mouth: 'open', eyes: 'up' }, 170),
    f({ arms: ['up', 'up'], legs: 'right', mouth: 'open', eyes: 'up' }, 170),
    f({ arms: ['up', 'up'], legs: 'left', mouth: 'open', eyes: 'up' }, 170),
    f({ arms: ['out', 'out'] }, 110),
  ],
  juggle: Array.from({ length: 12 }, (_, i) => f({
    arms: i % 4 < 2 ? ['up', 'out'] : ['out', 'up'], eyes: i % 4 < 2 ? 'left' : 'up', mouth: 'small',
  }, 110, i / 12)),
  wave: [
    f({ eyes: 'left' }, 320), f({ eyes: 'right' }, 320), f({ eyes: 'shut' }, 90),
    f({ arms: ['down', 'up'], mouth: 'open' }, 150), f({ arms: ['down', 'out'], mouth: 'open' }, 130),
    f({ arms: ['down', 'up'], mouth: 'open' }, 150), f({ arms: ['down', 'out'], mouth: 'open' }, 130),
    f({ arms: ['down', 'up'], mouth: 'open' }, 150), f({}, 160),
  ],
  doze: [
    f({ eyes: 'shut', mouth: 'small' }, 480), f({ eyes: 'shut', mouth: 'small', lean: 1 }, 480),
    f({ eyes: 'shut', mouth: 'small' }, 380), f({ eyes: 'up', mouth: 'open', arms: ['out', 'out'] }, 260),
    f({ eyes: 'ahead', mouth: 'small' }, 200),
  ],
};
export const actMs = (a: Act) => ACTS[a].reduce((n, x) => n + x.ms, 0);

/** Late at night he dozes; otherwise a different act from last time. `roll` is 0 to 1. */
export function pickAct(sleepy: boolean, before: Act | null, roll: number): Act {
  if (sleepy) return 'doze';
  const from = (['dance', 'juggle', 'wave'] as const).filter((a) => a !== before);
  return from[Math.min(from.length - 1, Math.floor(roll * from.length))];
}

/** Where the three juggled stars are, in grid units from the top left of his box (negative = above it). */
export const starsAt = (turn: number): [number, number][] => [0, 1, 2].map((k) => {
  const a = (turn + k / 3) * 2 * Math.PI;
  return [Math.round(COLS / 2 + 8 * Math.cos(a)) - 1, Math.round(-1 + 5 * Math.sin(a)) - 1];
});

// ---- The pull itself, in points ----
// One gesture, two lengths: a short pull opens search (since v1.33.0), a long one brings out Buddy.
/** Past here letting go opens search, even if the finger had stopped... */
export const SEARCH = 44;
/** ...and a pull still moving down counts from here. */
export const SEARCH_MOVING = 26;
/** Buddy's feet start to show here, as the magnifier fades... */
export const PEEK = 66;
/** ...he hangs fully by here... */
export const SHOWN = 92;
/** ...and past here letting go drops him instead of opening search. */
export const DROP = 104;
/** The gap held open under the clock while he plays. Less than SHOWN, so the page is always lower than it when he's let go. */
export const GAP = 76;

/** Whether letting go now drops Buddy. Once on, it stays on until the finger comes back up past SHOWN, so it can't flicker. */
export const dropReady = (pull: number, was: boolean) => pull >= (was ? SHOWN : DROP);

/** What letting go does. `armed`: the pull got past SEARCH at some point. */
export function onLetGo(o: { pull: number; fromTop: boolean; ready: boolean; armed: boolean; movingDown: boolean }): 'buddy' | 'search' | null {
  if (!o.fromTop) return null;
  if (o.ready) return 'buddy';
  return o.pull > SEARCH_MOVING && (o.armed || o.movingDown) ? 'search' : null;
}

// ---- Android (v1.83.0) ----
// Its pages stop dead at the top, so the ones that can be pulled have room above them, out of sight, that a pull scrolls into.
/** How much room, in points of finger travel. */
export const HEADROOM = 360;
/** How far the page follows: [finger, page]. It gives less and less, like the iPhone's. */
export const GIVE = [[0, 0], [80, 48], [210, 108], [HEADROOM, 150]] as const;
/** How far down the page is when the finger has pulled this far. */
export function give(pull: number): number {
  const p = Math.max(0, Math.min(HEADROOM, pull));
  const i = Math.max(1, GIVE.findIndex(([f]) => p <= f));
  const [f0, d0] = GIVE[i - 1], [f1, d1] = GIVE[i];
  return d0 + ((p - f0) / (f1 - f0)) * (d1 - d0);
}
