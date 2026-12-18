// T34 (C6, R28): the final-scoreboard ranking helper (C6 game-over screen).
//
// R28: scores are per-player cumulative; the scoreboard is sorted score
// DESCENDING with ties keeping JOIN ORDER. The server (`finalScoreboard`)
// already emits that order, so the client helper is a DEFENSIVE stable sort:
// JavaScript's `Array.prototype.sort` is stable (ES2019+), so sorting by
// score desc alone preserves the input (join) order for equal scores —
// matching the server exactly without the client needing join-order data.
// Malformed rows are filtered rather than thrown on (the server is the
// authority; this only ever drives display).

import type { ScoreboardRow } from '../../../shared/src/protocol.ts';

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

/**
 * Rank a scoreboard (C6/R28): score descending, ties keep the input (join)
 * order (stable). Defensive on non-arrays and malformed rows.
 */
export function rankScoreboard(rows: unknown): ScoreboardRow[] {
  const clean: ScoreboardRow[] = [];
  if (Array.isArray(rows)) {
    for (const r of rows) {
      if (!isRecord(r) || typeof r['socketId'] !== 'string') continue;
      const score = typeof r['score'] === 'number' && Number.isFinite(r['score']) ? r['score'] : 0;
      clean.push({
        socketId: r['socketId'],
        name: typeof r['name'] === 'string' ? r['name'] : '',
        score,
      });
    }
  }
  // Stable sort → ties keep their input (join) order (R28).
  return clean.sort((a, b) => b.score - a.score);
}

/**
 * Medal/position labels for a ranked scoreboard (C6): `1st`, `2nd`, `3rd`,
 * then `4th`… Pure and defensive (index-based, no name assumption).
 */
export function placeLabel(index: number): string {
  if (!Number.isFinite(index) || index < 0) return '';
  const n = Math.floor(index);
  if (n === 0) return '1st';
  if (n === 1) return '2nd';
  if (n === 2) return '3rd';
  return `${n + 1}th`;
}
