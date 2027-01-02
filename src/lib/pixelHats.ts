// What Little Buddy has on (v1.82.0): everything in Buddy's wardrobe, as pixels. Same colours as BuddyArt's outfits, but for
// what would vanish into a dark or white page at this size (the moustache and hair are a lighter brown, the pompom is blue-grey).
// Pure, so Node can test it.
import type { EggId } from './eggs.ts';
import { COLS, LEFT, ROWS, TOP, type Pose } from './pixel.ts';

/** Rows above his own box, so a tall hat can fly up off his head. */
export const HEAD = 3;

export const DYES = {
  b: '#3B82F6', y: '#F6C445', r: '#C0392B', p: '#6D4AC9', n: '#3B5B9A', g: '#4F9D5B', d: '#3C7C47', h: '#5F3F2E', l: '#8A6248', w: '#F6F5F2', c: '#C3CEE3', k: '#1F1E1C',
};
type Dye = keyof typeof DYES;
export const DYE_IDS = Object.keys(DYES) as Dye[];

/** `x` and `y`: where the first letter goes, counted from the top left of his body (12 wide; his forehead is row 0). */
interface Wear { x: number; y: number; rows: string[]; /** Sits loose: it lifts while he falls. */ loose?: boolean }

const WEAR: Partial<Record<EggId, Wear>> = {
  party: { x: 2, y: -5, loose: true, rows: [
    '...yy...',
    '...bb...',
    '..bbbb..',
    '..yyyy..',
    '.bbbbbb.',
    'bbbbbbbb',
  ] },
  crown: { x: 2, y: -4, loose: true, rows: [
    'y..yy..y',
    'yy.yy.yy',
    'yyyyyyyy',
    'ybyrryby',
    'yyyyyyyy',
  ] },
  wizard: { x: -1, y: -5, loose: true, rows: [
    '.......pp.....',
    '......ppp.....',
    '.....pypp.....',
    '....ppppyp....',
    '...pypppppp...',
    'pppppppppppppp',
  ] },
  halo: { x: 2, y: -5, loose: true, rows: [
    '.yyyyyy.',
    'y......y',
    '.yyyyyy.',
  ] },
  nightcap: { x: 1, y: -4, rows: [
    '...nnnnn.....',
    '..nnnnnnnn...',
    '.nnnnnnnnnnn.',
    'nnnnnnnnnn.nn',
    'wwwwwwwwww.nn',
    '...........cc',
    '...........cc',
  ] },
  wreath: { x: -1, y: -2, rows: [
    '...gd....dg...',
    '..gg.g..g.gg..',
    '.gd........dg.',
    'dg..........gd',
    '.g..........g.',
  ] },
  shades: { x: 0, y: 1, rows: [
    '..kkkkkkkk..',
    '.kwkkkkkwkk.',
    '.kkkk..kkkk.',
    '..kk....kk..',
  ] },
  mustache: { x: 1, y: 5, rows: [
    'h..hhhh..h',
    'hhhh..hhhh',
    '.hh....hh.',
  ] },
  cut: { x: 0, y: -3, rows: [
    '.....hhhhh..',
    '...hhhhhhhh.',
    '..hhllllhhhh',
    '.hhhhhhhhhhh',
    'h..........h',
  ] },
};

export const wears = (id: EggId | null | undefined): id is EggId => !!id && !!WEAR[id];
/** Hats tall enough that the stars he juggles go over them. */
export const isTall = (id: EggId | null | undefined) => wears(id) && WEAR[id]!.y <= -3;

/** His outfit on a grid HEAD rows taller than his own, to paint over him. `falling`: a loose hat is off his head. */
export function drawWear(id: EggId, pose: Pose, falling = false): string[] {
  const g = Array.from({ length: ROWS + HEAD }, () => Array<string>(COLS).fill('.'));
  const o = WEAR[id];
  if (!o) return g.map((r) => r.join(''));
  const x0 = LEFT + (pose.lean ?? 0) + o.x;
  const y0 = HEAD + TOP + o.y - (falling && o.loose ? HEAD : 0);
  o.rows.forEach((row, j) => [...row].forEach((c, i) => { if (c !== '.' && g[y0 + j]?.[x0 + i] !== undefined) g[y0 + j][x0 + i] = c; }));
  return g.map((r) => r.join(''));
}

/** A moustache hides his usual mouth, so only a small one shows, under it. */
export const faceFor = (pose: Pose, id: EggId | null | undefined): Pose => (id === 'mustache' ? { ...pose, mouth: 'tucked' } : pose);
