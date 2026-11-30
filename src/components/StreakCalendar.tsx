import { useMemo, useState } from 'react';
import type { WorkoutSession } from '../api';
import { cooldownDays, currentStreakInfo, localDateKey, longestStreak, trainedDays } from '../utils/streaks';
import { Skeleton } from './ui/Loading';

type Props = {
  sessions: WorkoutSession[];
  loading?: boolean;
};

const WEEKDAYS = ['M', 'T', 'W', 'T', 'F', 'S', 'S'];

const StreakCalendar = ({ sessions, loading = false }: Props) => {
  const today = new Date();
  const [cursor, setCursor] = useState(() => new Date(today.getFullYear(), today.getMonth(), 1));

  const days = useMemo(() => trainedDays(sessions), [sessions]);
  const rest = useMemo(() => cooldownDays(days), [days]);
  const streak = currentStreakInfo(days, today);
  const best = longestStreak(days);
  const inStreak = (key: string) => days.has(key) || rest.has(key);

  const year = cursor.getFullYear();
  const month = cursor.getMonth();
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const leading = (new Date(year, month, 1).getDay() + 6) % 7; // Monday-first
  const todayKey = localDateKey(today);
  const isCurrentMonth = year === today.getFullYear() && month === today.getMonth();

  const cells: Array<number | null> = [
    ...Array.from({ length: leading }, () => null),
    ...Array.from({ length: daysInMonth }, (_, i) => i + 1),
  ];
  while (cells.length % 7 !== 0) cells.push(null);

  const keyFor = (day: number) => localDateKey(new Date(year, month, day));
  const trainedThisMonth = cells.filter((d): d is number => d !== null && days.has(keyFor(d))).length;

  return (
    <div className="rounded-2xl border border-slate-200 p-4">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => setCursor(new Date(year, month - 1, 1))}
            aria-label="Previous month"
            className="flex h-7 w-7 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-900"
          >
            ‹
          </button>
          <button
            type="button"
            onClick={() => setCursor(new Date(today.getFullYear(), today.getMonth(), 1))}
            disabled={isCurrentMonth}
            aria-label="Jump to this month"
            className="min-w-[5.5rem] rounded-lg px-1 text-sm font-semibold text-slate-900 hover:bg-slate-100 disabled:hover:bg-transparent"
          >
            {cursor.toLocaleDateString(undefined, { month: 'short', year: 'numeric' })}
          </button>
          <button
            type="button"
            onClick={() => setCursor(new Date(year, month + 1, 1))}
            disabled={isCurrentMonth}
            aria-label="Next month"
            className="flex h-7 w-7 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-900 disabled:opacity-30 disabled:hover:bg-transparent"
          >
            ›
          </button>
        </div>
        <p
          className="text-sm font-semibold text-slate-900"
          title={`${streak.trained} workout day${streak.trained === 1 ? '' : 's'}${streak.cooldown ? ` + ${streak.cooldown} cooldown` : ''} · longest ${best}`}
        >
          <span aria-hidden="true">🔥</span> {loading ? <Skeleton className="inline-block h-4 w-6 align-middle" /> : streak.length}
          <span className="ml-1 text-xs font-medium text-slate-500">day streak</span>
        </p>
      </div>

      <div role="grid" aria-label={`Training calendar, ${cursor.toLocaleDateString(undefined, { month: 'long', year: 'numeric' })}`} className="mt-3">
        <div role="row" className="grid grid-cols-7 text-center text-[10px] font-medium uppercase text-slate-400">
          {WEEKDAYS.map((d, i) => (
            <span key={i} role="columnheader">{d}</span>
          ))}
        </div>
        <div className="mt-1 grid grid-cols-7 gap-y-1" aria-busy={loading}>
          {loading
            ? cells.map((day, index) =>
                day === null ? (
                  <span key={`empty-${index}`} aria-hidden="true" />
                ) : (
                  <div key={`skeleton-${index}`} className="flex h-7 items-center justify-center">
                    <span className="h-6 w-6 animate-pulse rounded-full bg-slate-200/80" style={{ animationDelay: `${(index % 7) * 60}ms` }} />
                  </div>
                )
              )
            : cells.map((day, index) => {
            if (day === null) return <span key={`empty-${index}`} aria-hidden="true" />;
            const key = keyFor(day);
            const trained = days.has(key);
            const isToday = key === todayKey;
            const isFuture = key > todayKey;
            const cooldown = rest.has(key);
            const prevInStreak = day > 1 && index % 7 !== 0 && inStreak(keyFor(day - 1));
            const nextInStreak = day < daysInMonth && index % 7 !== 6 && inStreak(keyFor(day + 1));
            const band = trained || cooldown
              ? `bg-indigo-100 ${prevInStreak ? '' : 'rounded-l-full'} ${nextInStreak ? '' : 'rounded-r-full'}`
              : '';
            const count = trained ? sessions.filter((s) => localDateKey(s.performedAt) === key).length : 0;
            return (
              <div key={key} role="gridcell" className={`flex h-7 items-center justify-center ${band}`}>
                <span
                  title={trained ? `${count} session${count === 1 ? '' : 's'}` : cooldown ? 'Cooldown day (streak kept)' : undefined}
                  aria-label={`${new Date(year, month, day).toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' })}${trained ? `, trained, ${count} session${count === 1 ? '' : 's'}` : cooldown ? ', cooldown day, streak kept' : ''}`}
                  className={`flex h-6 w-6 items-center justify-center rounded-full text-xs tabular-nums ${
                    trained
                      ? 'bg-indigo-600 font-semibold text-white'
                      : cooldown
                        ? 'border border-dashed border-indigo-400 font-medium text-indigo-700'
                        : isFuture
                        ? 'text-slate-300'
                        : 'text-slate-600'
                  } ${isToday ? 'ring-2 ring-slate-900 ring-offset-1' : ''}`}
                >
                  {day}
                </span>
              </div>
            );
          })}
        </div>
      </div>

      <div className="mt-3 flex flex-wrap items-center justify-between gap-x-3 gap-y-1 text-xs text-slate-500">
        {loading ? <Skeleton className="h-3 w-48" /> : <p>{`${trainedThisMonth} day${trainedThisMonth === 1 ? '' : 's'} trained this month · best streak ${best}`}</p>}
        <p className="flex items-center gap-2" aria-hidden="true">
          <span className="inline-flex items-center gap-1"><span className="inline-block h-2.5 w-2.5 rounded-full bg-indigo-600" />Trained</span>
          <span className="inline-flex items-center gap-1"><span className="inline-block h-2.5 w-2.5 rounded-full border border-dashed border-indigo-400" />Cooldown</span>
        </p>
      </div>
      {!loading && streak.pendingToday ? (
        <p className="mt-1 text-xs text-amber-700">Train or take a cooldown today to keep your {streak.length}-day streak.</p>
      ) : null}
    </div>
  );
};

export default StreakCalendar;
