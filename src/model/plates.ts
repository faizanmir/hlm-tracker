// The bar and plates a lifter owns (profile.bar, profile.plates), for the plate calculator.
import type {Profile} from '../../program.js';

export type Plate = {weight: number; pairs: number};

/** The usual kg plates, heaviest first: the rows of the profile form. */
export const STANDARD_PLATES = [25, 20, 15, 10, 5, 2.5, 1.25, 0.5, 0.25];
/** What the calculator assumes when the profile says nothing: a 20 kg bar and plenty of the usual plates down to 1.25 kg. */
export const DEFAULT_BAR = 20;
export const DEFAULT_PLATES: Plate[] = [25, 20, 15, 10, 5, 2.5, 1.25].map(weight => ({weight, pairs: 10}));

/** The plate rows to show: the standard weights plus any other weight the profile holds, heaviest first. */
export const plateRows = (plates: Profile['plates']) =>
  [...new Set([...STANDARD_PLATES, ...(plates || []).map(p => p.weight)])].sort((a, b) => b - a);

/** The plate list with one weight's pairs changed; null or 0 pairs takes the weight out. Heaviest first. */
export function withPairs(plates: Profile['plates'], weight: number, pairs: number | null): Plate[] {
  const rest = (plates || []).filter(p => p.weight !== weight);
  return (pairs ? [...rest, {weight, pairs}] : rest).sort((a, b) => b.weight - a.weight);
}

export interface PlateSetup {
  bar: number;
  plates: Plate[];
}

/** The lifter's bar and plates, or the defaults for whatever the profile leaves out. */
export function plateSetup(p: Pick<Profile, 'bar' | 'plates'> | undefined): PlateSetup {
  const owned = (p?.plates || []).filter(x => x.pairs > 0);
  return {bar: typeof p?.bar === 'number' ? p.bar : DEFAULT_BAR, plates: owned.length ? owned : DEFAULT_PLATES};
}

export type Loading =
  | {kind: 'bar'}
  | {kind: 'below'; bar: number}
  /** perSide heaviest first; loaded is bar plus both sides; short is how far below the target it is (0 when exact). */
  | {kind: 'plates'; perSide: number[]; loaded: number; short: number};

const gcd = (a: number, b: number): number => (b ? gcd(b, a % b) : a);
/** Whether plate list x, heaviest first, starts with heavier plates than y. */
function heavierFirst(x: number[], y: number[]): boolean {
  const a = [...x].sort((p, q) => q - p), b = [...y].sort((p, q) => q - p);
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return a[i] > b[i];
  return false;
}

/**
 * How to load the bar for a target: per side, the plates that come closest to the target without going over, using
 * only the pairs owned; among equally close loadings, the one with fewest plates. Exact search, not greedy, so a
 * missing plate never hides a loading that works. On a tie in count, the heavier plates win (25 + 25 + 10 over 20 + 20 + 20),
 * as a bar is loaded heaviest first.
 */
export function platesFor(target: number, setup: PlateSetup): Loading {
  const cents = (x: number) => Math.round(x * 100);
  if (cents(target) === cents(setup.bar)) return {kind: 'bar'};
  if (cents(target) < cents(setup.bar)) return {kind: 'below', bar: setup.bar};
  const kinds = setup.plates.filter(p => p.pairs > 0 && p.weight > 0).sort((a, b) => b.weight - a.weight);
  const step = kinds.reduce((g, p) => gcd(g, cents(p.weight)), 0) || 1;
  const need = Math.floor((cents(target) - cents(setup.bar)) / 2 / step);
  // best[a]: the fewest plates making exactly a steps per side, and which ones.
  let best: (number[] | null)[] = Array(need + 1).fill(null);
  best[0] = [];
  for (const p of kinds) {
    const w = cents(p.weight) / step, next = best.slice();
    for (let a = 0; a <= need; a++) {
      const base = best[a];
      if (!base) continue;
      for (let k = 1; k <= p.pairs && a + k * w <= need; k++) {
        const cand = [...base, ...Array(k).fill(p.weight)], cur = next[a + k * w];
        if (!cur || cand.length < cur.length || (cand.length === cur.length && heavierFirst(cand, cur))) next[a + k * w] = cand;
      }
    }
    best = next;
  }
  let a = need;
  while (!best[a]) a--;
  const perSide = best[a]!.sort((x, y) => y - x);
  const loaded = (cents(setup.bar) + 2 * a * step) / 100;
  return {kind: 'plates', perSide, loaded, short: Math.round((target - loaded) * 100) / 100};
}
