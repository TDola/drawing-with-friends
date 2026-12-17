// T19: the fixed brush palette (R16).
//
// R16: EXACTLY 12 fixed swatches, one-click, no colour-picker control,
// no picker library. This module is the single source of truth — the
// toolbar renders `PALETTE`, the server treats the hex string as opaque.
//
// The eraser is a TOOL (R14), not a swatch: it is selected separately and
// uses `destination-out`, so it is not part of `PALETTE`.

/** The 12 fixed swatches (lowercase `#rrggbb`). Order is the toolbar order. */
export const PALETTE: readonly string[] = [
  '#000000', // black
  '#ffffff', // white
  '#e53935', // red
  '#fb8c00', // orange
  '#fdd835', // yellow
  '#43a047', // green
  '#00acc1', // cyan
  '#1e88e5', // blue
  '#8e24aa', // purple
  '#f48fb1', // pink
  '#6d4c41', // brown
  '#9e9e9e', // gray
];

/**
 * True when `value` is one of the 12 fixed swatches (exact, case-sensitive
 * membership — the client only ever produces these exact strings).
 * Never throws.
 */
export function isValidSwatch(value: unknown): value is string {
  if (typeof value !== 'string') {
    return false;
  }
  for (const swatch of PALETTE) {
    if (swatch === value) {
      return true;
    }
  }
  return false;
}
