import type { FormEvent } from 'react';
import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { estimateCaloriesBurned } from '../utils/calories';
import { apiClient } from '../api';
import type { PlanExercise, SessionExercise, WorkoutPlan, WorkoutSession } from '../api';
import { useAuth } from '../auth';
import SessionHistory from './SessionHistory';
import StreakCalendar from './StreakCalendar';
import { LoadingButton, Skeleton } from './ui/Loading';
import { currentStreakInfo, trainedDays } from '../utils/streaks';

const createEmptyPlan = () => ({
  name: '',
  description: '',
  exercises: [
    {
      exerciseName: '',
      order: 1,
      sets: [{ setNumber: 1, targetReps: 8, targetWeight: 0 }],
    },
  ],
});

/** Current local time formatted for a datetime-local input (YYYY-MM-DDTHH:mm). */
const localDateTimeInputValue = (date = new Date()) => {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
};

const createSessionFromPlan = (plan: WorkoutPlan): SessionExercise[] =>
  plan.exercises.map((exercise) => ({
    exerciseName: exercise.exerciseName,
    sets: exercise.sets.map((set) => ({
      setNumber: set.setNumber,
      actualReps: set.targetReps,
      actualWeight: set.targetWeight,
    })),
  }));


const Dashboard = () => {
  const navigate = useNavigate();
  const { user } = useAuth();
  const [plans, setPlans] = useState<WorkoutPlan[]>([]);
  const [sessions, setSessions] = useState<WorkoutSession[]>([]);
  const [totalSessions, setTotalSessions] = useState(0);
  const [selectedProgressExercise, setSelectedProgressExercise] = useState('');
  const [loading, setLoading] = useState(true);
  const [message, setMessage] = useState('');
  const [planForm, setPlanForm] = useState<Omit<WorkoutPlan, 'id' | 'createdAt' | 'updatedAt'>>(createEmptyPlan());
  const [editingPlanId, setEditingPlanId] = useState<string | null>(null);
  const [showPlanForm, setShowPlanForm] = useState(false);
  const [selectedPlanId, setSelectedPlanId] = useState<string>('');
  const [sessionNote, setSessionNote] = useState('');
  const [sessionCalories, setSessionCalories] = useState('');
  const [performedAt, setPerformedAt] = useState(() => localDateTimeInputValue());
  const [sessionExercises, setSessionExercises] = useState<SessionExercise[]>([]);
  const [historyRefreshKey, setHistoryRefreshKey] = useState(0);
  const [savingPlan, setSavingPlan] = useState(false);
  const [creatingSession, setCreatingSession] = useState(false);

  useEffect(() => {
    if (!user) {
      navigate('/login');
      return;
    }

    const loadData = async () => {
      setLoading(true);
      try {
        const plansResponse = await apiClient.getUserWorkoutPlans(user.id, { page: 1, pageSize: 20 });
        const sessionsResponse = await apiClient.getUserWorkoutSessions(user.id, { page: 1, pageSize: 100 });
        const availablePlans = plansResponse.data.items || [];
        setPlans(availablePlans);
        setSessions(sessionsResponse.data.items || []);
        setTotalSessions(sessionsResponse.data.pagination.totalItems);
        setShowPlanForm(availablePlans.length === 0);
        if (availablePlans.length > 0) {
          setSelectedPlanId(availablePlans[0].id);
        }
      } catch (error) {
        console.error('Failed to load dashboard data', error);
        setMessage('Unable to load dashboard data. Please refresh.');
      } finally {
        setLoading(false);
      }
    };

    loadData();
  }, [user, navigate]);

  const selectedPlan = useMemo(
    () => plans.find((plan) => plan.id === selectedPlanId) ?? plans[0] ?? null,
    [plans, selectedPlanId]
  );

  const progressExerciseNames = useMemo(
    () => [...new Set(sessions.flatMap((session) => session.exercises.map((exercise) => exercise.exerciseName)))].sort(),
    [sessions]
  );
  const activeProgressExercise = progressExerciseNames.includes(selectedProgressExercise)
    ? selectedProgressExercise
    : progressExerciseNames[0] || '';
  const progressPoints = useMemo(() => sessions.flatMap((session) => {
    const exercise = session.exercises.find((item) => item.exerciseName === activeProgressExercise);
    if (!exercise) return [];
    return [{
      date: session.performedAt,
      weight: Math.max(0, ...exercise.sets.map((set) => set.actualWeight)),
    }];
  }).sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime()), [sessions, activeProgressExercise]);
  const recentExerciseHistory = useMemo(() => sessions
    .flatMap((session) => session.exercises.map((exercise) => ({ date: session.performedAt, exerciseName: exercise.exerciseName, sets: exercise.sets })))
    .sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime())
    .slice(0, 6), [sessions]);
  const chartPoints = progressPoints.map((point, index) => {
    const minWeight = Math.min(...progressPoints.map((item) => item.weight));
    const maxWeight = Math.max(...progressPoints.map((item) => item.weight));
    const y = 180 - ((point.weight - minWeight) / (maxWeight - minWeight || 1)) * 135;
    const x = progressPoints.length === 1 ? 40 : 40 + (index / (progressPoints.length - 1)) * 520;
    return { ...point, x, y };
  });
  const progressChange = progressPoints.length > 1
    ? progressPoints[progressPoints.length - 1].weight - progressPoints[0].weight
    : null;
  const streak = currentStreakInfo(trainedDays(sessions));
  const totalCaloriesBurned = sessions.reduce((sum, session) => sum + (session.caloriesBurned ?? 0), 0);
  const estimatedSessionCalories = estimateCaloriesBurned(sessionExercises, user?.bodyWeightKg);

  useEffect(() => {
    if (!selectedPlan) {
      setSessionExercises([]);
      return;
    }
    setSessionExercises(createSessionFromPlan(selectedPlan));
  }, [selectedPlan]);

  const refreshData = async () => {
    if (!user) return;
    try {
      const plansResponse = await apiClient.getUserWorkoutPlans(user.id, { page: 1, pageSize: 20 });
      const sessionsResponse = await apiClient.getUserWorkoutSessions(user.id, { page: 1, pageSize: 100 });
      const availablePlans = plansResponse.data.items || [];
      setPlans(availablePlans);
      setSessions(sessionsResponse.data.items || []);
      setTotalSessions(sessionsResponse.data.pagination.totalItems);
      if (availablePlans.length > 0) {
        setSelectedPlanId(availablePlans[0].id);
      }
    } catch (error) {
      console.error('Failed to refresh dashboard data', error);
      setMessage('Unable to refresh dashboard data.');
    }
  };

  const handlePlanFieldChange = (field: keyof typeof planForm, value: string) => {
    setPlanForm((current) => ({ ...current, [field]: value }));
  };

  const handleExerciseChange = (index: number, field: keyof PlanExercise, value: string | number) => {
    setPlanForm((current) => {
      const updated = [...current.exercises];
      updated[index] = { ...updated[index], [field]: value } as PlanExercise;
      return { ...current, exercises: updated };
    });
  };

  const handleSetChange = (exerciseIndex: number, setIndex: number, field: keyof PlanExercise['sets'][0], value: number) => {
    setPlanForm((current) => {
      const updated = [...current.exercises];
      const exercise = { ...updated[exerciseIndex] };
      const sets = [...exercise.sets];
      sets[setIndex] = { ...sets[setIndex], [field]: value };
      exercise.sets = sets;
      updated[exerciseIndex] = exercise;
      return { ...current, exercises: updated };
    });
  };

  const addExercise = () => {
    setPlanForm((current) => ({
      ...current,
      exercises: [
        ...current.exercises,
        {
          exerciseName: '',
          order: current.exercises.length + 1,
          sets: [{ setNumber: 1, targetReps: 8, targetWeight: 0 }],
        },
      ],
    }));
  };

  const addSet = (exerciseIndex: number) => {
    setPlanForm((current) => {
      const updated = [...current.exercises];
      const exercise = { ...updated[exerciseIndex] };
      exercise.sets = [
        ...exercise.sets,
        {
          setNumber: exercise.sets.length + 1,
          targetReps: 8,
          targetWeight: 0,
        },
      ];
      updated[exerciseIndex] = exercise;
      return { ...current, exercises: updated };
    });
  };

  const removeExercise = (index: number) => {
    setPlanForm((current) => {
      const updated = current.exercises.filter((_, idx) => idx !== index).map((exercise, idx) => ({
        ...exercise,
        order: idx + 1,
      }));
      return { ...current, exercises: updated };
    });
  };

  const handleCreateOrUpdatePlan = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!user || savingPlan) return;
    setMessage('');
    setSavingPlan(true);

    const payload = {
      ...planForm,
      userId: user.id,
    };

    try {
      if (editingPlanId) {
        await apiClient.updateWorkoutPlan(editingPlanId, payload);
        setMessage('Workout plan updated successfully.');
      } else {
        await apiClient.createWorkoutPlan(payload);
        setMessage('Workout plan created successfully.');
      }
      setPlanForm(createEmptyPlan());
      setEditingPlanId(null);
      setShowPlanForm(false);
      await refreshData();
    } catch (error) {
      setMessage('Unable to save the workout plan.');
      console.error(error);
    } finally {
      setSavingPlan(false);
    }
  };

  const handleDeletePlan = async (planId: string) => {
    if (!window.confirm('Delete this plan?')) {
      return;
    }
    try {
      await apiClient.deleteWorkoutPlan(planId);
      setMessage('Workout plan deleted successfully.');
      await refreshData();
    } catch (error) {
      setMessage('Unable to delete the plan.');
      console.error(error);
    }
  };

  const handleEditPlan = (plan: WorkoutPlan) => {
    setEditingPlanId(plan.id);
    setShowPlanForm(true);
    setPlanForm({
      name: plan.name,
      description: plan.description || '',
      exercises: plan.exercises.map((exercise) => ({
        exerciseName: exercise.exerciseName,
        order: exercise.order,
        sets: exercise.sets.map((set) => ({
          setNumber: set.setNumber,
          targetReps: set.targetReps,
          targetWeight: set.targetWeight,
        })),
      })),
    });
  };

  const handleSessionExerciseChange = (exerciseIndex: number, setIndex: number, field: keyof SessionExercise['sets'][0], value: number) => {
    setSessionExercises((current) => {
      const updated = [...current];
      const exercise = { ...updated[exerciseIndex] };
      const sets = [...exercise.sets];
      sets[setIndex] = { ...sets[setIndex], [field]: value };
      exercise.sets = sets;
      updated[exerciseIndex] = exercise;
      return updated;
    });
  };

  const handleCreateSession = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!user || !selectedPlan || creatingSession) return;
    setMessage('');
    setCreatingSession(true);

    try {
      await apiClient.createWorkoutSession({
        userId: user.id,
        planId: selectedPlan.id,
        // datetime-local has no timezone; convert from local time to an absolute ISO timestamp.
        performedAt: new Date(performedAt).toISOString(),
        notes: sessionNote,
        ...(sessionCalories.trim() !== '' ? { caloriesBurned: Number(sessionCalories) } : {}),
        exercises: sessionExercises,
      });
      setMessage('Workout session created successfully.');
      setSessionNote('');
      setSessionCalories('');
      setHistoryRefreshKey((key) => key + 1);
      await refreshData();
    } catch (error) {
      setMessage('Unable to create workout session.');
      console.error(error);
    } finally {
      setCreatingSession(false);
    }
  };

  if (!user) {
    return <div>Redirecting...</div>;
  }

  return (
    <div className="space-y-8">
      <section className="rounded-3xl border border-slate-200 bg-white p-6 shadow-lg sm:p-8">
        <div>
          <p className="text-sm font-medium text-indigo-700">Your training dashboard</p>
          <h1 className="mt-2 text-3xl font-semibold text-slate-900">Welcome, {user.name.split(' ')[0]}</h1>
          <p className="mt-2 text-slate-600">Your plans and workout history, all in one place.</p>
        </div>
        <div className="mt-6 grid grid-cols-2 gap-3 sm:max-w-xl sm:grid-cols-3">
          <div className="rounded-2xl bg-slate-50 p-4"><p className="text-2xl font-semibold text-slate-900">{plans.length}</p><p className="mt-1 text-sm text-slate-600">Saved plans</p></div>
          <div className="rounded-2xl bg-slate-50 p-4"><p className="text-2xl font-semibold text-slate-900">{totalSessions}</p><p className="mt-1 text-sm text-slate-600">Logged sessions</p></div>
          <div className="col-span-2 rounded-2xl bg-slate-50 p-4 sm:col-span-1"><p className="text-2xl font-semibold text-slate-900">{plans.reduce((total, plan) => total + plan.exercises.length, 0)}</p><p className="mt-1 text-sm text-slate-600">Planned exercises</p></div>
        </div>
        <nav aria-label="Dashboard shortcuts" className="mt-5 flex flex-wrap gap-2">
          <a href="#workout-plans" className="rounded-xl bg-slate-900 px-4 py-2.5 text-sm font-semibold text-white hover:bg-slate-800">View plans</a>
          <a href="#log-workout" className="rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50">Log a workout</a>
          <Link to="/coach" className="rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50">Ask AI Coach</Link>
        </nav>
      </section>

      {message && (
        <div role="status" aria-live="polite" className="rounded-2xl border border-indigo-100 bg-indigo-50 px-5 py-3 text-sm text-indigo-900">
          {message}
        </div>
      )}

      <div className="rounded-3xl border border-slate-200 bg-white p-6 shadow-lg">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="text-xl font-semibold text-slate-900">Need help from your AI coach?</h2>
            <p className="mt-1 text-sm text-slate-500">Ask about workouts, nutrition, recovery, or progress planning.</p>
          </div>
          <Link
            to="/coach"
            className="inline-flex items-center justify-center rounded-2xl bg-slate-900 px-5 py-3 text-sm font-semibold text-white transition hover:bg-slate-800"
          >
            Open AI Coach
          </Link>
        </div>
      </div>

      <section aria-labelledby="progress-heading" className="rounded-3xl border border-slate-200 bg-white p-6 shadow-lg sm:p-7">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <p className="text-sm font-medium text-indigo-700">Your training history</p>
            <h2 id="progress-heading" className="mt-1 text-2xl font-semibold text-slate-900">Track progress over time</h2>
            <p className="mt-1 text-sm text-slate-600">See your logged sessions and how your working weights change.</p>
          </div>
          {progressExerciseNames.length > 0 && (
            <label className="block w-full sm:max-w-xs">
              <span className="text-sm font-medium text-slate-700">Exercise trend</span>
              <select
                className="mt-1.5 w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-slate-900 outline-none focus:border-indigo-500"
                value={activeProgressExercise}
                onChange={(event) => setSelectedProgressExercise(event.target.value)}
              >
                {progressExerciseNames.map((name) => <option key={name} value={name}>{name}</option>)}
              </select>
            </label>
          )}
        </div>

        <div className="mt-6 grid gap-6 xl:grid-cols-[1.2fr_0.8fr]">
          <div className="min-w-0 rounded-2xl bg-slate-50 p-4 sm:p-5">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <h3 className="font-semibold text-slate-900">{activeProgressExercise ? `${activeProgressExercise} top set` : 'Strength trend'}</h3>
                <p className="mt-1 text-xs text-slate-500">Highest weight logged per session</p>
              </div>
              {progressChange !== null && (
                <p className={`rounded-full px-3 py-1 text-sm font-semibold ${progressChange >= 0 ? 'bg-emerald-100 text-emerald-800' : 'bg-amber-100 text-amber-800'}`}>
                  {progressChange > 0 ? '+' : ''}{progressChange} change
                </p>
              )}
            </div>

            {loading ? (
              <div role="status" aria-label="Loading your progress" className="space-y-3 py-6">
                <div className="flex h-40 items-end gap-2" aria-hidden="true">
                  {[40, 55, 45, 70, 60, 80, 75, 90].map((h, i) => (
                    <span key={i} className="flex-1 animate-pulse rounded-t-lg bg-slate-200/80" style={{ height: `${h}%`, animationDelay: `${i * 80}ms` }} />
                  ))}
                </div>
                <Skeleton className="h-3 w-40" />
              </div>
            ) : chartPoints.length === 0 ? (
              <div className="py-12 text-center">
                <p className="font-medium text-slate-800">Your progress chart will appear here</p>
                <p className="mt-1 text-sm text-slate-500">Log a workout with weights to start building your history.</p>
                <a href="#log-workout" className="mt-3 inline-flex text-sm font-semibold text-indigo-700 hover:text-indigo-900">Log a workout</a>
              </div>
            ) : (
              <div className="mt-3">
                <svg viewBox="0 0 600 230" role="img" aria-label={`${activeProgressExercise} top weight trend across ${chartPoints.length} workout sessions`} className="h-auto w-full overflow-visible">
                  <line x1="40" y1="180" x2="560" y2="180" stroke="#CBD5E1" strokeWidth="2" />
                  <line x1="40" y1="45" x2="560" y2="45" stroke="#E2E8F0" strokeDasharray="5 6" />
                  <line x1="40" y1="112" x2="560" y2="112" stroke="#E2E8F0" strokeDasharray="5 6" />
                  {chartPoints.length > 1 && <polyline points={chartPoints.map((point) => `${point.x},${point.y}`).join(' ')} fill="none" stroke="#315BE8" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round" />}
                  {chartPoints.map((point, index) => (
                    <g key={`${point.date}-${index}`}>
                      <circle cx={point.x} cy={point.y} r="6" fill="#269A78" />
                      <text x={point.x} y={point.y - 13} textAnchor="middle" fill="#334155" fontSize="12">{point.weight}</text>
                    </g>
                  ))}
                  {[chartPoints[0], chartPoints[Math.floor((chartPoints.length - 1) / 2)], chartPoints[chartPoints.length - 1]].filter((point, index, list) => point && list.findIndex((item) => item.date === point.date) === index).map((point, index, labels) => (
                    <text key={`${point.date}-label-${index}`} x={point.x} y="210" textAnchor={index === 0 ? 'start' : index === labels.length - 1 ? 'end' : 'middle'} fill="#64748B" fontSize="12">
                      {new Date(point.date).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}
                    </text>
                  ))}
                </svg>
              </div>
            )}
          </div>

          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-1">
            <div className="flex items-center justify-between rounded-2xl border border-slate-200 p-5">
              <div><p className="text-sm text-slate-600">Workouts completed</p>{loading ? <Skeleton className="mt-2 h-8 w-16" /> : <p className="mt-1 text-3xl font-semibold text-slate-900">{totalSessions}</p>}</div>
              <span aria-hidden="true" className="text-3xl">🏋️</span>
            </div>
            <div className="flex items-center justify-between rounded-2xl border border-slate-200 p-5">
              <div><p className="text-sm text-slate-600">Current training streak</p>{loading ? <Skeleton className="mt-2 h-8 w-24" /> : <p className="mt-1 text-3xl font-semibold text-slate-900">{streak.length}<span className="ml-1 text-sm font-medium text-slate-500">days</span></p>}{!loading && streak.cooldown > 0 ? <p className="mt-1 text-xs text-slate-500">{streak.trained} workouts + {streak.cooldown} cooldown day{streak.cooldown === 1 ? '' : 's'}</p> : null}</div>
              <span aria-hidden="true" className="text-3xl">🔥</span>
            </div>
            <div className="flex items-center justify-between rounded-2xl border border-slate-200 p-5">
              <div><p className="text-sm text-slate-600">Calories burned</p>{loading ? <Skeleton className="mt-2 h-8 w-28" /> : <p className="mt-1 text-3xl font-semibold text-slate-900">{totalCaloriesBurned.toLocaleString()}<span className="ml-1 text-sm font-medium text-slate-500">kcal</span></p>}</div>
              <span aria-hidden="true" className="text-3xl">⚡</span>
            </div>
            <div className="sm:col-span-2 xl:col-span-1">
              <StreakCalendar sessions={sessions} loading={loading} />
            </div>
          </div>
        </div>

        <div className="mt-7">
          <div className="flex items-end justify-between gap-4">
            <div><h3 className="font-semibold text-slate-900">Exercise history</h3><p className="mt-1 text-sm text-slate-600">Recent sets from your completed workouts.</p></div>
            <a href="#recent-sessions" className="shrink-0 text-sm font-semibold text-indigo-700 hover:text-indigo-900">All sessions</a>
          </div>
          {recentExerciseHistory.length === 0 ? (
            <p className="mt-4 rounded-xl bg-slate-50 p-4 text-sm text-slate-600">No exercise history yet. Completed workouts will show here.</p>
          ) : (
            <div className="mt-4 overflow-x-auto rounded-2xl border border-slate-200">
              <table className="w-full min-w-[600px] text-left text-sm">
                <thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
                  <tr><th className="px-4 py-3 font-semibold">Date</th><th className="px-4 py-3 font-semibold">Exercise</th><th className="px-4 py-3 font-semibold">Sets × reps</th><th className="px-4 py-3 text-right font-semibold">Top weight</th></tr>
                </thead>
                <tbody className="divide-y divide-slate-100 bg-white">
                  {recentExerciseHistory.map((item, index) => (
                    <tr key={`${item.date}-${item.exerciseName}-${index}`} className="hover:bg-slate-50">
                      <td className="whitespace-nowrap px-4 py-3 text-slate-600">{new Date(item.date).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}</td>
                      <td className="px-4 py-3 font-medium text-slate-900">{item.exerciseName}</td>
                      <td className="px-4 py-3 text-slate-600">{item.sets.length} × {item.sets.map((set) => set.actualReps).join(', ')}</td>
                      <td className="whitespace-nowrap px-4 py-3 text-right font-medium text-slate-900">{Math.max(0, ...item.sets.map((set) => set.actualWeight))}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </section>

      <section className="grid gap-8 lg:grid-cols-[1.3fr_0.7fr]">
        <div className="space-y-6">
          <div id="workout-plans" className="scroll-mt-6 rounded-3xl border border-slate-200 bg-white p-6 shadow-lg">
            <div className="flex items-center justify-between gap-4">
              <div>
                <h2 className="text-xl font-semibold text-slate-900">Workout plans</h2>
                <p className="mt-1 text-sm text-slate-500">Manage your saved plans and edit them in one place.</p>
              </div>
            </div>
            {loading ? (
              <div role="status" aria-label="Loading your plans" className="mt-6 grid gap-4">
                {[0, 1].map((i) => (
                  <div key={i} className="rounded-3xl border border-slate-200 bg-slate-50 p-5">
                    <Skeleton className="h-5 w-40" />
                    <Skeleton className="mt-3 h-3 w-64" />
                    <div className="mt-4 flex gap-2">
                      <Skeleton className="h-6 w-24 rounded-full" />
                      <Skeleton className="h-6 w-28 rounded-full" />
                      <Skeleton className="h-6 w-20 rounded-full" />
                    </div>
                  </div>
                ))}
              </div>
            ) : plans.length === 0 ? (
              <div className="mt-6 rounded-2xl border border-dashed border-slate-300 bg-slate-50 p-5">
                <p className="font-medium text-slate-900">Your workout list is ready for a plan</p>
                <p className="mt-1 text-sm text-slate-600">Create one below, or ask your AI Coach to suggest a workout and add it here.</p>
                <Link to="/coach" className="mt-3 inline-flex text-sm font-semibold text-indigo-700 hover:text-indigo-900">Get a plan from AI Coach →</Link>
              </div>
            ) : (
              <div className="mt-6 grid gap-4">
                {plans.map((plan) => (
                  <div key={plan.id} className="rounded-3xl border border-slate-200 bg-slate-50 p-5">
                    <div className="flex items-start justify-between gap-4">
                      <div>
                        <h3 className="text-lg font-semibold text-slate-900">{plan.name}</h3>
                        <p className="mt-2 text-sm text-slate-600">{plan.description || 'No description added.'}</p>
                      </div>
                      <div className="flex gap-2">
                        <button
                          type="button"
                          onClick={() => handleEditPlan(plan)}
                          className="rounded-2xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-700 transition hover:bg-slate-100"
                        >
                          Edit
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeletePlan(plan.id)}
                          className="rounded-2xl bg-rose-600 px-3 py-2 text-sm font-semibold text-white transition hover:bg-rose-700"
                        >
                          Delete
                        </button>
                      </div>
                    </div>
                    <p className="mt-4 text-sm text-slate-600">Exercises: {plan.exercises.length}</p>
                  </div>
                ))}
              </div>
            )}
          </div>

          {!showPlanForm && plans.length > 0 && (
            <button type="button" onClick={() => { setEditingPlanId(null); setPlanForm(createEmptyPlan()); setShowPlanForm(true); }} className="w-full rounded-2xl border border-dashed border-slate-300 bg-white px-5 py-4 text-left text-sm font-semibold text-slate-700 transition hover:border-indigo-400 hover:bg-indigo-50">
              + Create a workout plan
            </button>
          )}

          {(showPlanForm || plans.length === 0 || editingPlanId) && (
          <div id="create-plan" className="scroll-mt-6 rounded-3xl border border-slate-200 bg-white p-6 shadow-lg">
            <div className="flex items-start justify-between gap-4">
              <div>
                <h2 className="text-xl font-semibold text-slate-900">{editingPlanId ? 'Edit workout plan' : 'Create a workout plan'}</h2>
                <p className="mt-1 text-sm text-slate-600">Add a name, then list each exercise and its target sets.</p>
              </div>
              {plans.length > 0 && <button type="button" onClick={() => { setShowPlanForm(false); setEditingPlanId(null); setPlanForm(createEmptyPlan()); }} className="rounded-xl px-3 py-2 text-sm font-medium text-slate-600 hover:bg-slate-100">Cancel</button>}
            </div>
            <form className="mt-6 space-y-5" onSubmit={handleCreateOrUpdatePlan}>
              <label className="block text-sm font-medium text-slate-700">
                Plan name
                <input
                  className="mt-2 w-full rounded-2xl border border-slate-300 bg-slate-50 px-4 py-3 text-slate-900 outline-none focus:border-slate-500"
                  value={planForm.name}
                  onChange={(e) => handlePlanFieldChange('name', e.target.value)}
                  required
                />
              </label>
              <label className="block text-sm font-medium text-slate-700">
                Description
                <textarea
                  className="mt-2 w-full rounded-2xl border border-slate-300 bg-slate-50 px-4 py-3 text-slate-900 outline-none focus:border-slate-500"
                  value={planForm.description}
                  onChange={(e) => handlePlanFieldChange('description', e.target.value)}
                  rows={3}
                />
              </label>

              <div className="space-y-4 rounded-3xl bg-slate-50 p-4">
                <div className="flex items-center justify-between">
                  <h3 className="text-base font-semibold text-slate-900">Exercises</h3>
                  <button
                    type="button"
                    onClick={addExercise}
                    className="rounded-2xl bg-slate-900 px-3 py-2 text-sm font-semibold text-white transition hover:bg-slate-800"
                  >
                    Add exercise
                  </button>
                </div>
                <div className="space-y-4">
                  {planForm.exercises.map((exercise, index) => (
                    <div key={index} className="space-y-4 rounded-3xl border border-slate-200 bg-white p-4">
                      <div className="grid gap-4 sm:grid-cols-2">
                        <label className="block text-sm font-medium text-slate-700">
                          Exercise name
                          <input
                            className="mt-2 w-full rounded-2xl border border-slate-300 bg-slate-50 px-4 py-3 text-slate-900 outline-none focus:border-slate-500"
                            value={exercise.exerciseName}
                            onChange={(e) => handleExerciseChange(index, 'exerciseName', e.target.value)}
                            required
                          />
                        </label>
                        <label className="block text-sm font-medium text-slate-700">
                          Order
                          <input
                            className="mt-2 w-full rounded-2xl border border-slate-300 bg-slate-50 px-4 py-3 text-slate-900 outline-none focus:border-slate-500"
                            type="number"
                            min={1}
                            value={exercise.order}
                            onChange={(e) => handleExerciseChange(index, 'order', Number(e.target.value))}
                            required
                          />
                        </label>
                      </div>

                      <div className="space-y-3">
                        {exercise.sets.map((set, setIndex) => (
                          <div key={setIndex} className="grid gap-4 sm:grid-cols-3">
                            <label className="block text-sm font-medium text-slate-700">
                              Set #
                              <input
                                className="mt-2 w-full rounded-2xl border border-slate-300 bg-slate-50 px-4 py-3 text-slate-900 outline-none focus:border-slate-500"
                                type="number"
                                min={1}
                                value={set.setNumber}
                                onChange={(e) => handleSetChange(index, setIndex, 'setNumber', Number(e.target.value))}
                                required
                              />
                            </label>
                            <label className="block text-sm font-medium text-slate-700">
                              Reps
                              <input
                                className="mt-2 w-full rounded-2xl border border-slate-300 bg-slate-50 px-4 py-3 text-slate-900 outline-none focus:border-slate-500"
                                type="number"
                                min={1}
                                value={set.targetReps}
                                onChange={(e) => handleSetChange(index, setIndex, 'targetReps', Number(e.target.value))}
                                required
                              />
                            </label>
                            <label className="block text-sm font-medium text-slate-700">
                              Weight
                              <input
                                className="mt-2 w-full rounded-2xl border border-slate-300 bg-slate-50 px-4 py-3 text-slate-900 outline-none focus:border-slate-500"
                                type="number"
                                min={0}
                                value={set.targetWeight}
                                onChange={(e) => handleSetChange(index, setIndex, 'targetWeight', Number(e.target.value))}
                                required
                              />
                            </label>
                          </div>
                        ))}
                        <button
                          type="button"
                          onClick={() => addSet(index)}
                          className="rounded-2xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-700 transition hover:bg-slate-100"
                        >
                          Add set
                        </button>
                      </div>

                      <button
                        type="button"
                        onClick={() => removeExercise(index)}
                        className="rounded-2xl border border-rose-300 bg-rose-50 px-3 py-2 text-sm font-semibold text-rose-700 transition hover:bg-rose-100"
                      >
                        Remove exercise
                      </button>
                    </div>
                  ))}
                </div>
              </div>

              <LoadingButton
                type="submit"
                loading={savingPlan}
                loadingText={editingPlanId ? 'Updating plan…' : 'Creating plan…'}
                className="w-full rounded-2xl bg-slate-900 px-5 py-3 text-sm font-semibold text-white transition hover:bg-slate-800 disabled:opacity-60"
              >
                {editingPlanId ? 'Update plan' : 'Create plan'}
              </LoadingButton>
            </form>
          </div>
          )}
        </div>

        <div className="space-y-6">
          <div id="log-workout" className="scroll-mt-6 rounded-3xl border border-slate-200 bg-white p-6 shadow-lg">
            <h2 className="text-xl font-semibold text-slate-900">Log a workout</h2>
            <p className="mt-1 text-sm text-slate-600">Choose a saved plan, then enter what you completed.</p>
            <form className="mt-6 space-y-5" onSubmit={handleCreateSession}>
              <label className="block text-sm font-medium text-slate-700">
                Choose plan
                <select
                  className="mt-2 w-full rounded-2xl border border-slate-300 bg-slate-50 px-4 py-3 text-slate-900 outline-none focus:border-slate-500"
                  value={selectedPlanId}
                  onChange={(e) => setSelectedPlanId(e.target.value)}
                >
                  {plans.map((plan) => (
                    <option key={plan.id} value={plan.id}>
                      {plan.name}
                    </option>
                  ))}
                </select>
              </label>

              <label className="block text-sm font-medium text-slate-700">
                Performed at
                <input
                  className="mt-2 w-full rounded-2xl border border-slate-300 bg-slate-50 px-4 py-3 text-slate-900 outline-none focus:border-slate-500"
                  type="datetime-local"
                  value={performedAt}
                  onChange={(e) => setPerformedAt(e.target.value)}
                  required
                />
              </label>

              <label className="block text-sm font-medium text-slate-700">
                Notes
                <textarea
                  className="mt-2 w-full rounded-2xl border border-slate-300 bg-slate-50 px-4 py-3 text-slate-900 outline-none focus:border-slate-500"
                  value={sessionNote}
                  onChange={(e) => setSessionNote(e.target.value)}
                  rows={3}
                />
              </label>

              <label className="block text-sm font-medium text-slate-700">
                Calories burned (kcal)
                <input
                  className="mt-2 w-full rounded-2xl border border-slate-300 bg-slate-50 px-4 py-3 text-slate-900 outline-none focus:border-slate-500"
                  type="number"
                  min={0}
                  max={10000}
                  step={1}
                  placeholder={`Auto: ${estimatedSessionCalories.toLocaleString()} kcal`}
                  value={sessionCalories}
                  onChange={(e) => setSessionCalories(e.target.value)}
                />
                <p className="mt-2 text-xs font-normal text-slate-500">
                  Leave blank to use the automatic estimate of {estimatedSessionCalories.toLocaleString()} kcal, based on the sets, reps, and weight you log{user?.bodyWeightKg ? ` and your body weight of ${user.bodyWeightKg} kg` : ''}.
                </p>
              </label>

              {selectedPlan ? (
                <div className="rounded-3xl border border-slate-200 bg-slate-50 p-4">
                  <h3 className="text-base font-semibold text-slate-900">Session details for {selectedPlan.name}</h3>
                  <div className="mt-4 space-y-4">
                    {sessionExercises.map((exercise, exerciseIndex) => (
                      <div key={exerciseIndex} className="space-y-3 rounded-3xl bg-white p-4 shadow-sm">
                        <h4 className="text-sm font-semibold text-slate-900">{exercise.exerciseName}</h4>
                        <div className="grid gap-4 sm:grid-cols-2">
                          {exercise.sets.map((set, setIndex) => (
                            <div key={setIndex} className="grid gap-3 rounded-2xl border border-slate-200 bg-slate-50 p-3">
                              <label className="text-sm font-medium text-slate-700">Set #{set.setNumber}</label>
                              <label className="block text-sm text-slate-700">
                                Reps
                                <input
                                  className="mt-2 w-full rounded-2xl border border-slate-300 bg-white px-3 py-2 text-slate-900 outline-none focus:border-slate-500"
                                  type="number"
                                  min={0}
                                  value={set.actualReps}
                                  onChange={(e) => handleSessionExerciseChange(exerciseIndex, setIndex, 'actualReps', Number(e.target.value))}
                                />
                              </label>
                              <label className="block text-sm text-slate-700">
                                Weight
                                <input
                                  className="mt-2 w-full rounded-2xl border border-slate-300 bg-white px-3 py-2 text-slate-900 outline-none focus:border-slate-500"
                                  type="number"
                                  min={0}
                                  value={set.actualWeight}
                                  onChange={(e) => handleSessionExerciseChange(exerciseIndex, setIndex, 'actualWeight', Number(e.target.value))}
                                />
                              </label>
                            </div>
                          ))}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              ) : (
                <div className="rounded-2xl border border-dashed border-slate-300 bg-slate-50 p-4 text-sm text-slate-600">Create or add a workout plan first. Your exercises will appear here to log.</div>
              )}

              <LoadingButton
                type="submit"
                loading={creatingSession}
                loadingText="Saving session…"
                disabled={!selectedPlan}
                title={!selectedPlan ? 'Create a workout plan first' : undefined}
                className="w-full rounded-2xl bg-slate-900 px-5 py-3 text-sm font-semibold text-white transition hover:bg-slate-800 disabled:opacity-60"
              >
                Create session
              </LoadingButton>
            </form>
          </div>

          <SessionHistory userId={user.id} plans={plans} refreshKey={historyRefreshKey} />
        </div>
      </section>
    </div>
  );
};

export default Dashboard;
