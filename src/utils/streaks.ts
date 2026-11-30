import type { WorkoutSession } from '../api';

/**
 * Streak rules:
 * - Every day with at least one logged session is a trained day.
 * - A single untrained day sandwiched between two trained days is a cooldown
 *   (rest) day. It keeps the streak alive and counts toward its length.
 * - Two untrained days in a row break the streak.
 * - Today never breaks a streak while it is still in progress.
 */

/** Local-time YYYY-MM-DD key for a date or ISO string. */
export const localDateKey = (value: string | Date): string => {
  const d = typeof value === 'string' ? new Date(value) : value;
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${d.getFullYear()}-${m}-${day}`;
};

const parseKey = (key: string) => {
  const [y, m, d] = key.split('-').map(Number);
  return new Date(y, m - 1, d);
};

const addDays = (d: Date, days: number) => {
  const next = new Date(d);
  next.setDate(next.getDate() + days);
  return next;
};

const shift = (key: string, days: number) => localDateKey(addDays(parseKey(key), days));

export const trainedDays = (sessions: WorkoutSession[]): Set<string> =>
  new Set(sessions.map((s) => localDateKey(s.performedAt)));

/** Untrained days that sit between two trained days, so they count as cooldown. */
export const cooldownDays = (days: Set<string>): Set<string> => {
  const rest = new Set<string>();
  for (const key of days) {
    const next = shift(key, 1);
    if (!days.has(next) && days.has(shift(key, 2))) rest.add(next);
  }
  return rest;
};

export type StreakInfo = {
  /** Total streak length in days, including cooldown days. */
  length: number;
  trained: number;
  cooldown: number;
  /** True when the streak is alive only because today has not been logged yet. */
  pendingToday: boolean;
};

/** Current streak ending today (or yesterday if today has not been logged yet). */
export const currentStreakInfo = (days: Set<string>, today = new Date()): StreakInfo => {
  const rest = cooldownDays(days);
  const todayKey = localDateKey(new Date(today.getFullYear(), today.getMonth(), today.getDate()));
  let cursor = todayKey;
  let pendingToday = false;
  if (!days.has(cursor)) {
    cursor = shift(cursor, -1);
    pendingToday = true;
  }

  let trained = 0;
  let cooldown = 0;
  while (days.has(cursor) || rest.has(cursor)) {
    if (days.has(cursor)) trained += 1;
    else cooldown += 1;
    cursor = shift(cursor, -1);
  }

  return { length: trained + cooldown, trained, cooldown, pendingToday: pendingToday && trained > 0 };
};

export const currentStreak = (days: Set<string>, today = new Date()): number =>
  currentStreakInfo(days, today).length;

/** Longest streak across all history, with cooldown days bridged. */
export const longestStreak = (days: Set<string>): number => {
  const rest = cooldownDays(days);
  let best = 0;
  for (const key of days) {
    const prev = shift(key, -1);
    if (days.has(prev) || rest.has(prev)) continue; // not the start of a run
    let run = 0;
    let cursor = key;
    while (days.has(cursor) || rest.has(cursor)) {
      run += 1;
      cursor = shift(cursor, 1);
    }
    best = Math.max(best, run);
  }
  return best;
};
