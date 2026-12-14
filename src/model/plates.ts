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
