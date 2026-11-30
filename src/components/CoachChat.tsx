import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { apiClient } from '../api';
import type { CoachChatMessage } from '../api';
import { useAuth } from '../auth';
import { Spinner, TypingDots } from './ui/Loading';

type SaveStatus = 'idle' | 'saving' | 'saved' | 'error';

const parseWorkoutPlan = (reply: string) => {
  const exercises = reply
    .split('\n')
    .map((line) => ({
      text: line.replace(/^\s*(?:[-*•]|\d+[.)])\s*/, '').replace(/[*“”\"]+/g, '').trim(),
      isNumbered: /^\s*\d+[.)]\s+/.test(line),
    }))
    .filter(({ text, isNumbered }) => isNumbered || /\bsets?\b/i.test(text))
    .map((line, index) => {
      const setsMatch = line.text.match(/(\d+)\s+sets?/i);
      const repsMatch = line.text.match(/(?:of\s+)?(\d+)(?:\s*[-–]\s*(\d+))?\s+(?:reps?|repetitions?)/i);
      const textBeforeSets = setsMatch?.index === undefined
        ? line.text
        : line.text.slice(0, setsMatch.index).replace(/\s*[:–—-]\s*$/, '').trim();
      const nameParts = textBeforeSets.split(/\s*[:–—]\s*/).map((part) => part.trim()).filter(Boolean);
      const name = (line.isNumbered ? nameParts[0] : nameParts.at(-1) || textBeforeSets)
        .replace(/^(?:try|do|perform|include)\s+/i, '')
        .trim();

      if (!name || (!setsMatch && !line.isNumbered) || name.length > 100 || /(?:workout|routine|here'?s|try this)/i.test(name)) {
        return null;
      }

      const setCount = Number(setsMatch?.[1] || 3);
      const targetReps = Number(repsMatch?.[1] || 10);

      return {
        exerciseName: name,
        order: index + 1,
        sets: Array.from({ length: setCount }, (_, setIndex) => ({
          setNumber: setIndex + 1,
          targetReps,
          targetWeight: 0,
        })),
      };
    })
    .filter((exercise): exercise is NonNullable<typeof exercise> => Boolean(exercise));

  return {
    name: 'Coach workout plan',
    description: 'Workout plan created from an AI Coach recommendation.',
    exercises,
  };
};

const CoachChat = () => {
  const { user } = useAuth();
  const [message, setMessage] = useState('');
  const [chat, setChat] = useState<{ user: string; ai: string }[]>([]);
  const [saveStatuses, setSaveStatuses] = useState<Record<number, SaveStatus>>({});
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const endRef = useRef<HTMLDivElement | null>(null);
  const promptIdeas = [
    'Build me a beginner workout',
    'Help me work around an injury',
    'How can I improve recovery?',
  ];

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [chat]);

  const sendMessage = async () => {
    const trimmedMessage = message.trim();

    if (!trimmedMessage) return;

    setError('');
    setLoading(true);

    try {
      const history: CoachChatMessage[] = chat.flatMap((entry) => [
        { role: 'user', content: entry.user },
        { role: 'assistant', content: entry.ai },
      ]);

      const response = await apiClient.coachChat({
        message: trimmedMessage,
        userId: user?.id,
        history,
        profile: user?.coachProfile,
      });

      setChat((prev) => [...prev, { user: trimmedMessage, ai: response.data.reply }]);
      setMessage('');
    } catch (err) {
      console.error('Error chatting with coach:', err);
      const apiError = err as {
        response?: { data?: { details?: string; error?: string } };
      };
      setError(
        apiError.response?.data?.details ||
          apiError.response?.data?.error ||
          'Unable to get a response from the coach. Please try again.'
      );
    } finally {
      setLoading(false);
    }
  };

  const addPlanToWorkoutList = async (reply: string, messageIndex: number) => {
    if (!user) return;

    const plan = parseWorkoutPlan(reply);
    if (plan.exercises.length === 0) {
      setSaveStatuses((current) => ({ ...current, [messageIndex]: 'error' }));
      return;
    }

    setSaveStatuses((current) => ({ ...current, [messageIndex]: 'saving' }));

    try {
      await apiClient.createWorkoutPlan({ ...plan, userId: user.id });
      setSaveStatuses((current) => ({ ...current, [messageIndex]: 'saved' }));
    } catch (err) {
      console.error('Error saving coach workout plan:', err);
      setSaveStatuses((current) => ({ ...current, [messageIndex]: 'error' }));
    }
  };

  return (
    <main className="mx-auto max-w-5xl overflow-hidden rounded-[2rem] border border-slate-200 bg-white shadow-xl shadow-slate-200/70">
      <header className="bg-slate-950 px-5 py-6 text-white sm:px-8">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-4">
            <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-indigo-500 text-xl font-bold shadow-lg shadow-indigo-950/30">L</div>
            <div>
              <div className="flex items-center gap-2 text-sm font-medium text-indigo-200"><span className="h-2 w-2 rounded-full bg-emerald-400" /> AI fitness coach</div>
              <h1 className="mt-1 text-2xl font-semibold sm:text-3xl">A plan that fits you</h1>
            </div>
          </div>
          <Link to="/dashboard" className="rounded-xl border border-white/20 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-white/10">My dashboard</Link>
        </div>
        <p className="mt-4 max-w-2xl text-sm leading-6 text-slate-300">Ask about training, recovery, or nutrition. Your coach can use your profile and workout history to tailor suggestions.</p>
      </header>

      <div className="border-b border-slate-100 bg-white px-5 py-4 sm:px-8">
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <span className="mr-1 font-medium text-slate-500">Your context</span>
          {user?.coachProfile?.goal && <span className="rounded-full bg-indigo-50 px-3 py-1.5 text-indigo-800">Goal: {user.coachProfile.goal}</span>}
          {user?.coachProfile?.experienceLevel && <span className="rounded-full bg-slate-100 px-3 py-1.5 capitalize text-slate-700">{user.coachProfile.experienceLevel} level</span>}
          {user?.coachProfile?.injuriesOrLimitations && <span className="rounded-full bg-amber-50 px-3 py-1.5 text-amber-800">Limitations: {user.coachProfile.injuriesOrLimitations}</span>}
          {!user?.coachProfile?.goal && !user?.coachProfile?.experienceLevel && !user?.coachProfile?.injuriesOrLimitations && <span className="text-slate-500">Add goals or limitations to your profile for more tailored guidance.</span>}
        </div>
      </div>

      <section aria-label="Coach conversation" aria-live="polite" className="max-h-[58vh] min-h-[340px] space-y-6 overflow-y-auto bg-slate-50/70 px-4 py-6 sm:px-8">
        {chat.length === 0 ? (
          <div className="mx-auto flex min-h-[290px] max-w-2xl flex-col items-center justify-center text-center">
            <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-indigo-100 text-xl font-bold text-indigo-700">AI</div>
            <h2 className="mt-4 text-xl font-semibold text-slate-900">What would you like to work on?</h2>
            <p className="mt-2 max-w-lg text-sm leading-6 text-slate-600">Start with a goal or choose a suggestion. You can include your equipment, schedule, or anything you need to avoid.</p>
            <div className="mt-5 flex flex-wrap justify-center gap-2">
              {promptIdeas.map((idea) => (
                <button key={idea} type="button" onClick={() => setMessage(idea)} className="rounded-full border border-slate-200 bg-white px-4 py-2.5 text-left text-sm font-medium text-slate-700 shadow-sm transition hover:border-indigo-300 hover:bg-indigo-50 hover:text-indigo-900">
                  {idea}
                </button>
              ))}
            </div>
          </div>
        ) : (
          chat.map((msg, idx) => {
            const hasWorkoutPlan = parseWorkoutPlan(msg.ai).exercises.length > 0;
            return (
              <article key={idx} className="space-y-5">
                <div className="ml-auto flex max-w-[90%] items-start justify-end gap-3 sm:max-w-[78%]">
                  <div className="rounded-2xl rounded-tr-sm bg-indigo-600 px-4 py-3 text-sm leading-6 text-white shadow-sm">{msg.user}</div>
                  <div aria-hidden="true" className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-indigo-100 text-xs font-bold text-indigo-800">{user?.name.slice(0, 1).toUpperCase() || 'Y'}</div>
                </div>
                <div className="flex max-w-[96%] items-start gap-3 sm:max-w-[88%]">
                  <div aria-hidden="true" className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-slate-900 text-xs font-bold text-white">AI</div>
                  <div className="min-w-0 flex-1 rounded-2xl rounded-tl-sm border border-slate-200 bg-white px-4 py-4 shadow-sm sm:px-5">
                    <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">Coach</p>
                    <div className="whitespace-pre-line text-sm leading-6 text-slate-800">{msg.ai}</div>
                    {hasWorkoutPlan && (
                      <div className="mt-4 flex flex-wrap items-center gap-3 border-t border-slate-100 pt-4">
                        <button
                          type="button"
                          onClick={() => addPlanToWorkoutList(msg.ai, idx)}
                          disabled={saveStatuses[idx] === 'saving' || saveStatuses[idx] === 'saved'}
                          className="inline-flex items-center justify-center rounded-xl bg-slate-900 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-60"
                        >
                          {saveStatuses[idx] === 'saving' ? <Spinner size="sm" className="mr-2" /> : null}
                          {saveStatuses[idx] === 'saving' ? 'Saving plan…' : saveStatuses[idx] === 'saved' ? 'Saved to workout plans' : 'Save this workout plan'}
                        </button>
                        {saveStatuses[idx] === 'saved' && <Link to="/dashboard" className="text-sm font-medium text-indigo-700 underline underline-offset-2 hover:text-indigo-900">View workout plans</Link>}
                        {saveStatuses[idx] === 'error' && <span role="alert" className="text-sm text-rose-700">Could not save the plan. Check that it includes exercise names and try again.</span>}
                      </div>
                    )}
                  </div>
                </div>
              </article>
            );
          })
        )}
        {loading && (
          <div role="status" className="flex items-center gap-3 text-sm text-slate-600">
            <span className="flex h-9 w-9 items-center justify-center rounded-full bg-slate-900 text-xs font-bold text-white">AI</span>
            <span className="inline-flex items-center gap-3 rounded-2xl border border-slate-200 bg-white px-4 py-3">
              <TypingDots label="Coach is thinking" />
              <span>Coach is thinking…</span>
            </span>
          </div>
        )}
        <div ref={endRef} />
      </section>

      <div className="border-t border-slate-200 bg-white p-4 sm:px-8 sm:py-5">
        {error && <div role="alert" className="mb-3 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">{error}</div>}
        <form className="rounded-2xl border border-slate-300 bg-slate-50 p-2 shadow-sm transition focus-within:border-indigo-400 focus-within:ring-2 focus-within:ring-indigo-100" onSubmit={(event) => { event.preventDefault(); void sendMessage(); }}>
          <label className="sr-only" htmlFor="coach-message">Message your coach</label>
          <textarea
            id="coach-message"
            rows={2}
            value={message}
            onChange={(event) => setMessage(event.target.value)}
            onKeyDown={(event) => { if (event.key === 'Enter' && !event.shiftKey) { event.preventDefault(); void sendMessage(); } }}
            placeholder="Ask a question or describe your goal…"
            className="max-h-32 min-h-12 w-full resize-y bg-transparent px-3 py-2 text-sm leading-6 text-slate-900 outline-none placeholder:text-slate-400"
            disabled={loading}
            autoComplete="off"
          />
          <div className="flex items-center justify-between gap-3 px-2 pb-1">
            <span className="text-xs text-slate-500">Enter to send · Shift + Enter for a new line</span>
            <button type="submit" disabled={loading || !message.trim()} className="inline-flex shrink-0 items-center gap-2 rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-50">
              {loading ? <Spinner size="sm" /> : null}
              {loading ? 'Sending…' : 'Send'}
              {!loading && <span aria-hidden="true">↑</span>}
            </button>
          </div>
        </form>
        <p className="mt-2 text-center text-xs text-slate-500">For injuries or medical concerns, check with a qualified health professional.</p>
      </div>
    </main>
  );
};

export default CoachChat;
