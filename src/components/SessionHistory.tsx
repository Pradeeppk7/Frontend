import { useEffect, useRef, useState } from 'react';
import { apiClient } from '../api';
import type { PaginatedWorkoutSessionsResponse, WorkoutPlan, WorkoutSession } from '../api';
import { Spinner } from './ui/Loading';

const PAGE_SIZE_OPTIONS = [5, 10, 20] as const;
const DEFAULT_PAGE_SIZE = 5;

type Props = {
  userId: string;
  plans: WorkoutPlan[];
  /** Bump this to force a reload, e.g. after logging a new session. */
  refreshKey: number;
};

type LoadState =
  | { status: 'loading' }
  | { status: 'error'; message: string }
  | { status: 'ready'; data: PaginatedWorkoutSessionsResponse };

const DAY_MS = 24 * 60 * 60 * 1000;

const formatRelative = (iso: string) => {
  const date = new Date(iso);
  const now = new Date();
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const startOfThat = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  const days = Math.round((startOfToday.getTime() - startOfThat.getTime()) / DAY_MS);
  if (days < 0) return 'Scheduled';
  if (days === 0) return 'Today';
  if (days === 1) return 'Yesterday';
  if (days < 7) return `${days} days ago`;
  if (days < 30) {
    const weeks = Math.round(days / 7);
    return weeks === 1 ? 'Last week' : `${weeks} weeks ago`;
  }
  if (days < 365) {
    const months = Math.round(days / 30);
    return months === 1 ? 'Last month' : `${months} months ago`;
  }
  return date.toLocaleDateString(undefined, { year: 'numeric', month: 'short' });
};

const sessionStats = (session: WorkoutSession) => {
  let sets = 0;
  let reps = 0;
  let volume = 0;
  for (const exercise of session.exercises) {
    for (const set of exercise.sets) {
      sets += 1;
      reps += set.actualReps;
      volume += set.actualReps * set.actualWeight;
    }
  }
  return { sets, reps, volume };
};

/** Builds the page buttons: 1 … 4 5 6 … 12, keeping the control compact. */
const buildPageItems = (current: number, total: number): Array<number | 'gap'> => {
  if (total <= 7) return Array.from({ length: total }, (_, i) => i + 1);
  const pages = new Set<number>([1, total, current - 1, current, current + 1]);
  if (current <= 3) [2, 3, 4].forEach((p) => pages.add(p));
  if (current >= total - 2) [total - 3, total - 2, total - 1].forEach((p) => pages.add(p));
  const sorted = [...pages].filter((p) => p >= 1 && p <= total).sort((a, b) => a - b);
  const items: Array<number | 'gap'> = [];
  sorted.forEach((p, i) => {
    if (i > 0 && p - sorted[i - 1] > 1) items.push('gap');
    items.push(p);
  });
  return items;
};

const SkeletonCard = () => (
  <div aria-hidden="true" className="animate-pulse rounded-3xl border border-slate-200 bg-white p-5">
    <div className="flex gap-4">
      <div className="h-16 w-16 rounded-2xl bg-slate-100" />
      <div className="flex-1 space-y-3">
        <div className="h-4 w-1/3 rounded bg-slate-100" />
        <div className="h-3 w-2/3 rounded bg-slate-100" />
        <div className="flex gap-2">
          <div className="h-6 w-20 rounded-full bg-slate-100" />
          <div className="h-6 w-20 rounded-full bg-slate-100" />
          <div className="h-6 w-24 rounded-full bg-slate-100" />
        </div>
      </div>
    </div>
  </div>
);

const Chip = ({ icon, label, value }: { icon: string; label: string; value: string }) => (
  <span className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-white px-3 py-1 text-xs font-medium text-slate-700">
    <span aria-hidden="true">{icon}</span>
    <span className="sr-only">{label}: </span>
    {value}
  </span>
);

const SessionCard = ({ session, planName }: { session: WorkoutSession; planName: string }) => {
  const [open, setOpen] = useState(false);
  const date = new Date(session.performedAt);
  const { sets, volume } = sessionStats(session);
  const detailsId = `session-details-${session.id}`;

  return (
    <article className="group rounded-3xl border border-slate-200 bg-white p-5 shadow-sm transition hover:border-slate-300 hover:shadow-md">
      <div className="flex gap-4">
        <div className="flex h-16 w-16 shrink-0 flex-col items-center justify-center rounded-2xl bg-slate-900 text-white">
          <span className="text-2xl font-semibold leading-none">{date.getDate()}</span>
          <span className="mt-1 text-[11px] font-medium uppercase tracking-wide text-slate-300">
            {date.toLocaleDateString(undefined, { month: 'short' })}
          </span>
        </div>

        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-1">
            <div className="min-w-0">
              <h3 className="truncate text-base font-semibold text-slate-900">{planName}</h3>
              <p className="mt-0.5 text-sm text-slate-500">
                <time dateTime={session.performedAt}>
                  {date.toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' })}
                  {' · '}
                  {date.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' })}
                </time>
              </p>
            </div>
            <span className="rounded-full bg-indigo-50 px-2.5 py-1 text-xs font-semibold text-indigo-700">
              {formatRelative(session.performedAt)}
            </span>
          </div>

          <div className="mt-3 flex flex-wrap gap-2">
            <Chip icon="🏋️" label="Exercises" value={`${session.exercises.length} exercise${session.exercises.length === 1 ? '' : 's'}`} />
            <Chip icon="🔁" label="Sets" value={`${sets} set${sets === 1 ? '' : 's'}`} />
            <Chip icon="⚖️" label="Volume" value={`${volume.toLocaleString()} kg`} />
            <Chip icon="⚡" label="Calories" value={session.caloriesBurned !== undefined ? `${session.caloriesBurned.toLocaleString()} kcal` : 'kcal not recorded'} />
          </div>

          {session.notes ? (
            <p className="mt-3 border-l-2 border-slate-200 pl-3 text-sm italic text-slate-600">{session.notes}</p>
          ) : null}

          <button
            type="button"
            onClick={() => setOpen((v) => !v)}
            aria-expanded={open}
            aria-controls={detailsId}
            className="mt-3 inline-flex items-center gap-1 text-sm font-semibold text-indigo-700 hover:text-indigo-900 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400 rounded"
          >
            {open ? 'Hide sets' : 'Show sets'}
            <span aria-hidden="true" className={`transition-transform ${open ? 'rotate-180' : ''}`}>⌄</span>
          </button>
        </div>
      </div>

      {open ? (
        <div id={detailsId} className="mt-4 overflow-hidden rounded-2xl border border-slate-200">
          <table className="w-full text-sm">
            <thead className="bg-slate-50 text-left text-xs uppercase tracking-wide text-slate-500">
              <tr>
                <th scope="col" className="px-4 py-2 font-medium">Exercise</th>
                <th scope="col" className="px-4 py-2 font-medium">Sets (reps × kg)</th>
                <th scope="col" className="px-4 py-2 text-right font-medium">Best set</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {session.exercises.map((exercise) => {
                const best = exercise.sets.reduce(
                  (acc, set) => (set.actualWeight > acc.actualWeight ? set : acc),
                  exercise.sets[0]
                );
                return (
                  <tr key={exercise.exerciseName} className="align-top">
                    <td className="px-4 py-2.5 font-medium text-slate-900">{exercise.exerciseName.trim()}</td>
                    <td className="px-4 py-2.5 text-slate-600">
                      <div className="flex flex-wrap gap-1.5">
                        {exercise.sets.map((set) => (
                          <span key={set.setNumber} className="rounded-md bg-slate-100 px-2 py-0.5 font-mono text-xs text-slate-700">
                            {set.actualReps}×{set.actualWeight}
                          </span>
                        ))}
                      </div>
                    </td>
                    <td className="whitespace-nowrap px-4 py-2.5 text-right text-slate-700">
                      {best ? `${best.actualReps} × ${best.actualWeight} kg` : '—'}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      ) : null}
    </article>
  );
};

const SessionHistory = ({ userId, plans, refreshKey }: Props) => {
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState<number>(DEFAULT_PAGE_SIZE);
  const [planId, setPlanId] = useState('');
  const [state, setState] = useState<LoadState>({ status: 'loading' });
  const [reloadToken, setReloadToken] = useState(0);
  const sectionRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let active = true;
    const load = async () => {
      setState({ status: 'loading' });
      try {
        const response = await apiClient.getUserWorkoutSessions(userId, {
          page,
          pageSize,
          ...(planId ? { planId } : {}),
        });
        if (!active) return;
        const data = response.data;
        // If the page is now out of range (e.g. page size grew), step back to the last page.
        if (data.pagination.totalPages > 0 && page > data.pagination.totalPages) {
          setPage(data.pagination.totalPages);
          return;
        }
        setState({ status: 'ready', data });
      } catch (error) {
        if (!active) return;
        console.error('Failed to load session history', error);
        setState({ status: 'error', message: 'We could not load your sessions. Check your connection and try again.' });
      }
    };
    void load();
    return () => {
      active = false;
    };
  }, [userId, page, pageSize, planId, refreshKey, reloadToken]);

  const goToPage = (next: number) => {
    setPage(next);
    const top = sectionRef.current?.getBoundingClientRect().top ?? 0;
    if (top < 0) sectionRef.current?.scrollIntoView({ block: 'start', behavior: 'smooth' });
  };

  const planName = (id: string) => plans.find((p) => p.id === id)?.name.trim() || 'Unknown plan';

  const pagination = state.status === 'ready' ? state.data.pagination : null;
  const items = state.status === 'ready' ? state.data.items : [];
  const totalItems = pagination?.totalItems ?? 0;
  const totalPages = pagination?.totalPages ?? 0;
  const firstIndex = totalItems === 0 ? 0 : (page - 1) * pageSize + 1;
  const lastIndex = totalItems === 0 ? 0 : Math.min(page * pageSize, totalItems);
  const hasFilter = planId !== '';

  const pageButtonBase =
    'inline-flex h-10 min-w-10 items-center justify-center rounded-xl px-3 text-sm font-semibold transition focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400 disabled:cursor-not-allowed disabled:opacity-40';

  return (
    <div ref={sectionRef} id="recent-sessions" className="scroll-mt-6 rounded-3xl border border-slate-200 bg-white p-6 shadow-lg">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h2 className="text-xl font-semibold text-slate-900">Session history</h2>
          <p className="mt-1 inline-flex items-center gap-2 text-sm text-slate-500" aria-live="polite">
            {state.status === 'loading' ? <Spinner size="sm" className="text-slate-400" /> : null}
            {state.status === 'ready'
              ? totalItems === 0
                ? hasFilter
                  ? 'No sessions for this plan yet.'
                  : 'No sessions logged yet.'
                : `Showing ${firstIndex}–${lastIndex} of ${totalItems} session${totalItems === 1 ? '' : 's'}`
              : state.status === 'loading'
                ? 'Loading your sessions…'
                : 'Could not load sessions.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <label className="flex items-center gap-2 text-sm text-slate-600">
            <span className="sr-only sm:not-sr-only">Plan</span>
            <select
              value={planId}
              onChange={(e) => {
                setPlanId(e.target.value);
                setPage(1);
              }}
              aria-label="Filter sessions by plan"
              className="h-10 rounded-xl border border-slate-300 bg-white px-3 text-sm text-slate-800 outline-none focus:border-slate-500"
            >
              <option value="">All plans</option>
              {plans.map((plan) => (
                <option key={plan.id} value={plan.id}>{plan.name.trim()}</option>
              ))}
            </select>
          </label>
          <label className="flex items-center gap-2 text-sm text-slate-600">
            <span className="sr-only sm:not-sr-only">Per page</span>
            <select
              value={pageSize}
              onChange={(e) => {
                setPageSize(Number(e.target.value));
                setPage(1);
              }}
              aria-label="Sessions per page"
              className="h-10 rounded-xl border border-slate-300 bg-white px-3 text-sm text-slate-800 outline-none focus:border-slate-500"
            >
              {PAGE_SIZE_OPTIONS.map((size) => (
                <option key={size} value={size}>{size}</option>
              ))}
            </select>
          </label>
        </div>
      </div>

      <div className="mt-6 space-y-4" aria-busy={state.status === 'loading'}>
        {state.status === 'loading' ? (
          Array.from({ length: Math.min(pageSize, 3) }, (_, i) => <SkeletonCard key={i} />)
        ) : state.status === 'error' ? (
          <div role="alert" className="rounded-2xl border border-rose-200 bg-rose-50 p-5">
            <p className="font-medium text-rose-800">{state.message}</p>
            <button
              type="button"
              onClick={() => setReloadToken((t) => t + 1)}
              className="mt-3 rounded-xl bg-rose-700 px-4 py-2 text-sm font-semibold text-white hover:bg-rose-800"
            >
              Try again
            </button>
          </div>
        ) : items.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-slate-300 bg-slate-50 p-6 text-center">
            <p className="text-3xl" aria-hidden="true">🗓️</p>
            <p className="mt-2 font-medium text-slate-900">
              {hasFilter ? 'Nothing logged for this plan yet' : 'Your history starts with your first workout'}
            </p>
            <p className="mt-1 text-sm text-slate-600">
              {hasFilter ? 'Try another plan or clear the filter.' : 'Log a session from one of your plans and it will show up here.'}
            </p>
            <div className="mt-4 flex flex-wrap justify-center gap-2">
              {hasFilter ? (
                <button
                  type="button"
                  onClick={() => {
                    setPlanId('');
                    setPage(1);
                  }}
                  className="rounded-xl border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-100"
                >
                  Clear filter
                </button>
              ) : null}
              <a href="#log-workout" className="rounded-xl bg-slate-900 px-4 py-2 text-sm font-semibold text-white hover:bg-slate-800">
                Log a workout
              </a>
            </div>
          </div>
        ) : (
          items.map((session) => <SessionCard key={session.id} session={session} planName={planName(session.planId)} />)
        )}
      </div>

      {totalPages > 1 ? (
        <nav aria-label="Session history pages" className="mt-6 flex flex-col items-center gap-3 border-t border-slate-100 pt-5 sm:flex-row sm:justify-between">
          <p className="text-sm text-slate-500">
            Page <span className="font-semibold text-slate-900">{page}</span> of {totalPages}
          </p>
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => goToPage(page - 1)}
              disabled={page <= 1 || state.status === 'loading'}
              aria-label="Previous page"
              className={`${pageButtonBase} border border-slate-300 bg-white text-slate-700 hover:bg-slate-50`}
            >
              <span aria-hidden="true">←</span>
              <span className="ml-1 hidden sm:inline">Prev</span>
            </button>
            {buildPageItems(page, totalPages).map((item, index) =>
              item === 'gap' ? (
                <span key={`gap-${index}`} aria-hidden="true" className="px-1 text-slate-400">…</span>
              ) : (
                <button
                  key={item}
                  type="button"
                  onClick={() => goToPage(item)}
                  disabled={state.status === 'loading'}
                  aria-label={`Page ${item}`}
                  aria-current={item === page ? 'page' : undefined}
                  className={`${pageButtonBase} ${item === page ? 'bg-slate-900 text-white' : 'text-slate-700 hover:bg-slate-100'}`}
                >
                  {item}
                </button>
              )
            )}
            <button
              type="button"
              onClick={() => goToPage(page + 1)}
              disabled={page >= totalPages || state.status === 'loading'}
              aria-label="Next page"
              className={`${pageButtonBase} border border-slate-300 bg-white text-slate-700 hover:bg-slate-50`}
            >
              <span className="mr-1 hidden sm:inline">Next</span>
              <span aria-hidden="true">→</span>
            </button>
          </div>
        </nav>
      ) : null}
    </div>
  );
};

export default SessionHistory;
