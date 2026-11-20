import { useEffect, useRef, useState } from 'react';
import { apiClient } from '../api';
import type { CoachChatMessage } from '../api';
import { useAuth } from '../auth';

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
    'Create a beginner chest workout',
    'Suggest a workout that avoids my injury',
    'How can I improve my recovery?',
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
    <div className="mx-auto max-w-4xl space-y-6 rounded-3xl border border-slate-200 bg-white p-6 shadow-lg">
      <div>
        <p className="text-sm text-slate-500">AI coach assistant</p>
        <h1 className="mt-2 text-3xl font-semibold text-slate-900">Talk to your coach</h1>
        <p className="mt-2 text-slate-600">
          Ask fitness, recovery, workout, or nutrition questions and get practical guidance.
        </p>
      </div>

      {user?.coachProfile && (Object.values(user.coachProfile).some(v => v) || user.coachProfile.experienceLevel) && (
        <div className="rounded-2xl border border-slate-200 bg-slate-50 p-4">
          <p className="text-xs font-medium uppercase tracking-wide text-slate-600 mb-3">Your Profile</p>
          <div className="grid grid-cols-2 gap-3 text-sm">
            {user.coachProfile.goal && (
              <div>
                <span className="font-medium text-slate-700">Goal:</span>
                <span className="text-slate-600"> {user.coachProfile.goal}</span>
              </div>
            )}
            {user.coachProfile.experienceLevel && (
              <div>
                <span className="font-medium text-slate-700">Experience:</span>
                <span className="text-slate-600 capitalize"> {user.coachProfile.experienceLevel}</span>
              </div>
            )}
            {user.coachProfile.dietaryPreferences && (
              <div>
                <span className="font-medium text-slate-700">Diet:</span>
                <span className="text-slate-600"> {user.coachProfile.dietaryPreferences}</span>
              </div>
            )}
            {user.coachProfile.injuriesOrLimitations && (
              <div>
                <span className="font-medium text-slate-700">Limitations:</span>
                <span className="text-slate-600"> {user.coachProfile.injuriesOrLimitations}</span>
              </div>
            )}
          </div>
        </div>
      )}

      <div className="rounded-3xl border border-slate-200 bg-slate-50 p-4 shadow-sm" aria-label="Coach conversation">
        <div className="space-y-4">
          {chat.length === 0 ? (
            <div className="rounded-2xl bg-white p-5">
              <p className="font-medium text-slate-900">What would you like help with?</p>
              <p className="mt-1 text-sm text-slate-600">Choose an example or type your own question below.</p>
              <div className="mt-4 flex flex-wrap gap-2">
                {promptIdeas.map((idea) => (
                  <button key={idea} type="button" onClick={() => setMessage(idea)} className="rounded-full border border-slate-200 bg-slate-50 px-3 py-2 text-left text-sm text-slate-700 transition hover:border-slate-400 hover:bg-white">
                    {idea}
                  </button>
                ))}
              </div>
            </div>
          ) : (
            chat.map((msg, idx) => (
              <div key={idx} className="space-y-3 rounded-3xl border border-slate-200 bg-white p-4">
                <div>
                  <div className="text-xs uppercase tracking-wide text-slate-500">You</div>
                  <div className="mt-2 text-slate-900">{msg.user}</div>
                </div>
                <div>
                  <div className="text-xs uppercase tracking-wide text-slate-500">Coach</div>
                  <div className="mt-2 whitespace-pre-line text-slate-900">{msg.ai}</div>
                </div>
                <div className="flex flex-wrap items-center gap-3 border-t border-slate-100 pt-3">
                  <button
                    type="button"
                    onClick={() => addPlanToWorkoutList(msg.ai, idx)}
                    disabled={saveStatuses[idx] === 'saving' || saveStatuses[idx] === 'saved'}
                    className="inline-flex items-center justify-center rounded-xl bg-slate-900 px-4 py-2 text-sm font-semibold text-white transition hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-60"
                  >
                    {saveStatuses[idx] === 'saving'
                      ? 'Adding plan...'
                      : saveStatuses[idx] === 'saved'
                        ? 'Added to workout list'
                        : 'Add to workout list'}
                  </button>
                  {saveStatuses[idx] === 'saved' && (
                    <a href="/dashboard" className="text-sm font-medium text-slate-600 underline hover:text-slate-900">
                      View workout list
                    </a>
                  )}
                  {saveStatuses[idx] === 'error' && (
                    <span className="text-sm text-rose-600">Could not save this plan. Try again.</span>
                  )}
                </div>
              </div>
            ))
          )}
          <div ref={endRef} />
        </div>
      </div>

      {error && (
        <div role="alert" className="rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">
          {error}
        </div>
      )}

      <form className="grid gap-3 sm:flex sm:items-center" onSubmit={(event) => { event.preventDefault(); void sendMessage(); }}>
        <input
          type="text"
          value={message}
          onChange={(e) => setMessage(e.target.value)}
          placeholder="Ask the coach..."
          className="w-full rounded-2xl border border-slate-300 bg-slate-50 px-4 py-3 text-slate-900 outline-none focus:border-slate-500"
          disabled={loading}
          aria-label="Message your coach"
          autoComplete="off"
        />
        <button
          type="submit"
          disabled={loading}
          className="inline-flex items-center justify-center rounded-2xl bg-slate-900 px-5 py-3 text-sm font-semibold text-white transition hover:bg-slate-800 disabled:opacity-60"
        >
          {loading ? 'Sending...' : 'Send'}
        </button>
      </form>
    </div>
  );
};

export default CoachChat;
