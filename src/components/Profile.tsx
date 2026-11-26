import type { FormEvent } from 'react';
import { useState } from 'react';
import axios from 'axios';
import { useAuth } from '../auth';
import type { UpdateUserRequest, User } from '../api';

type ExperienceLevel = NonNullable<NonNullable<User['coachProfile']>['experienceLevel']>;

const inputClass =
  'mt-2 w-full rounded-2xl border border-slate-300 bg-slate-50 px-4 py-3 text-slate-900 outline-none focus:border-slate-500';

const toNumberOrNull = (value: string): number | null => {
  const trimmed = value.trim();
  if (trimmed === '') return null;
  const parsed = Number(trimmed);
  return Number.isFinite(parsed) ? parsed : null;
};

type ApiErrorBody = {
  error?: string | { message?: string };
  details?: unknown;
  message?: string;
};

const describeApiError = (data: ApiErrorBody | undefined, fallback: string): string => {
  if (!data) return fallback;

  const base =
    typeof data.error === 'string'
      ? data.error
      : typeof data.error?.message === 'string'
        ? data.error.message
        : typeof data.message === 'string'
          ? data.message
          : fallback;

  const details = Array.isArray(data.details)
    ? data.details
        .map((item) => {
          if (typeof item === 'string') return item;
          if (item && typeof item === 'object' && 'message' in item) {
            const path = 'instancePath' in item && typeof item.instancePath === 'string' ? item.instancePath.replace(/^\//, '') : '';
            return `${path ? `${path}: ` : ''}${String((item as { message?: unknown }).message ?? '')}`.trim();
          }
          return '';
        })
        .filter(Boolean)
    : [];

  return details.length > 0 ? `${base} ${details.join('. ')}` : base;
};

const bmiFor = (weightKg: number | null, heightCm: number | null) => {
  if (!weightKg || !heightCm) return null;
  const metres = heightCm / 100;
  return weightKg / (metres * metres);
};

const Profile = () => {
  const { user, updateProfile } = useAuth();

  if (!user) return null;

  return <ProfileForm key={user.id} user={user} updateProfile={updateProfile} />;
};

type ProfileFormProps = {
  user: User;
  updateProfile: (input: UpdateUserRequest) => Promise<User>;
};

const ProfileForm = ({ user, updateProfile }: ProfileFormProps) => {
  const [name, setName] = useState(user.name);
  const [email, setEmail] = useState(user.email);
  const [age, setAge] = useState(user.age !== undefined ? String(user.age) : '');
  const [bodyWeight, setBodyWeight] = useState(
    user.bodyWeightKg !== undefined ? String(user.bodyWeightKg) : ''
  );
  const [height, setHeight] = useState(user.heightCm !== undefined ? String(user.heightCm) : '');
  const [goal, setGoal] = useState(user.coachProfile?.goal ?? '');
  const [diet, setDiet] = useState(user.coachProfile?.dietaryPreferences ?? '');
  const [injuries, setInjuries] = useState(user.coachProfile?.injuriesOrLimitations ?? '');
  const [experience, setExperience] = useState<ExperienceLevel>(
    user.coachProfile?.experienceLevel ?? 'beginner'
  );

  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  const populateFromUser = (source: User) => {
    setName(source.name);
    setEmail(source.email);
    setAge(source.age !== undefined ? String(source.age) : '');
    setBodyWeight(source.bodyWeightKg !== undefined ? String(source.bodyWeightKg) : '');
    setHeight(source.heightCm !== undefined ? String(source.heightCm) : '');
    setGoal(source.coachProfile?.goal ?? '');
    setDiet(source.coachProfile?.dietaryPreferences ?? '');
    setInjuries(source.coachProfile?.injuriesOrLimitations ?? '');
    setExperience(source.coachProfile?.experienceLevel ?? 'beginner');
  };

  const handleReset = () => {
    populateFromUser(user);
    setMessage('');
    setError('');
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setMessage('');
    setError('');
    setSaving(true);

    const payload: UpdateUserRequest = {
      name: name.trim(),
      email: email.trim(),
      age: toNumberOrNull(age),
      bodyWeightKg: toNumberOrNull(bodyWeight),
      heightCm: toNumberOrNull(height),
      coachProfile: {
        goal: goal.trim(),
        dietaryPreferences: diet.trim(),
        injuriesOrLimitations: injuries.trim(),
        experienceLevel: experience,
      },
    };

    try {
      const updated = await updateProfile(payload);
      populateFromUser(updated);
      setMessage('Profile updated successfully.');
    } catch (err) {
      if (axios.isAxiosError(err)) {
        setError(describeApiError(err.response?.data as ApiErrorBody | undefined, 'Unable to update your profile.'));
      } else {
        setError(err instanceof Error ? err.message : 'Unable to update your profile.');
      }
    } finally {
      setSaving(false);
    }
  };

  const bmi = bmiFor(user.bodyWeightKg ?? null, user.heightCm ?? null);

  return (
    <div className="mx-auto grid max-w-5xl gap-8 lg:grid-cols-[2fr_1fr]">
      <section className="rounded-3xl border border-slate-200 bg-white p-8 shadow-lg">
        <div className="mb-6">
          <p className="text-sm text-slate-500">Your account</p>
          <h1 className="mt-3 text-3xl font-semibold text-slate-900">Profile</h1>
          <p className="mt-2 text-slate-600">
            Keep your details current. Body weight is used to personalise calorie estimates and the AI coach uses your profile for advice.
          </p>
        </div>

        <form className="space-y-5" onSubmit={handleSubmit}>
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="block text-sm font-medium text-slate-700" htmlFor="profile-name">Name</label>
              <input id="profile-name" className={inputClass} value={name} onChange={(e) => setName(e.target.value)} required maxLength={100} />
            </div>
            <div>
              <label className="block text-sm font-medium text-slate-700" htmlFor="profile-email">Email</label>
              <input id="profile-email" className={inputClass} type="email" value={email} onChange={(e) => setEmail(e.target.value)} required />
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-3">
            <div>
              <label className="block text-sm font-medium text-slate-700" htmlFor="profile-age">Age</label>
              <input id="profile-age" className={inputClass} type="number" min={13} max={120} placeholder="25" value={age} onChange={(e) => setAge(e.target.value)} />
            </div>
            <div>
              <label className="block text-sm font-medium text-slate-700" htmlFor="profile-weight">Body weight (kg)</label>
              <input id="profile-weight" className={inputClass} type="number" min={20} max={400} step={0.1} placeholder="70" value={bodyWeight} onChange={(e) => setBodyWeight(e.target.value)} />
            </div>
            <div>
              <label className="block text-sm font-medium text-slate-700" htmlFor="profile-height">Height (cm)</label>
              <input id="profile-height" className={inputClass} type="number" min={50} max={300} step={0.1} placeholder="175" value={height} onChange={(e) => setHeight(e.target.value)} />
            </div>
          </div>
          <p className="text-xs text-slate-500">Leave age, weight, or height blank to clear them.</p>

          <hr className="my-4 border-slate-200" />

          <div>
            <h2 className="mb-4 text-sm font-semibold text-slate-700">Coach profile</h2>
            <div className="space-y-4">
              <div>
                <label className="block text-sm font-medium text-slate-700" htmlFor="profile-goal">Primary goal</label>
                <input id="profile-goal" className={inputClass} maxLength={500} placeholder="Build strength, lose fat, run a 10k..." value={goal} onChange={(e) => setGoal(e.target.value)} />
              </div>
              <div>
                <label className="block text-sm font-medium text-slate-700" htmlFor="profile-diet">Dietary preferences</label>
                <input id="profile-diet" className={inputClass} maxLength={500} placeholder="Vegetarian, high protein..." value={diet} onChange={(e) => setDiet(e.target.value)} />
              </div>
              <div>
                <label className="block text-sm font-medium text-slate-700" htmlFor="profile-injuries">Injuries or limitations</label>
                <textarea id="profile-injuries" className={inputClass} rows={3} maxLength={500} placeholder="Lower back sensitivity, left knee..." value={injuries} onChange={(e) => setInjuries(e.target.value)} />
              </div>
              <div>
                <label className="block text-sm font-medium text-slate-700" htmlFor="profile-experience">Experience level</label>
                <select id="profile-experience" className={inputClass} value={experience} onChange={(e) => setExperience(e.target.value as ExperienceLevel)}>
                  <option value="beginner">Beginner</option>
                  <option value="intermediate">Intermediate</option>
                  <option value="advanced">Advanced</option>
                </select>
              </div>
            </div>
          </div>

          {error && (
            <div role="alert" className="rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">{error}</div>
          )}
          {message && (
            <div role="status" className="rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-700">{message}</div>
          )}

          <div className="flex flex-wrap gap-3">
            <button
              type="submit"
              disabled={saving}
              className="rounded-2xl bg-slate-900 px-5 py-3 text-sm font-semibold text-white transition hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-60"
            >
              {saving ? 'Saving...' : 'Save changes'}
            </button>
            <button
              type="button"
              onClick={handleReset}
              disabled={saving}
              className="rounded-2xl border border-slate-300 bg-white px-5 py-3 text-sm font-semibold text-slate-700 transition hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-60"
            >
              Reset
            </button>
          </div>
        </form>
      </section>

      <aside className="space-y-4">
        <div className="rounded-3xl border border-slate-200 bg-white p-6 shadow-lg">
          <p className="text-sm text-slate-500">Signed in as</p>
          <p className="mt-1 text-lg font-semibold text-slate-900">{user.name}</p>
          <p className="text-sm text-slate-600">{user.email}</p>
        </div>
        <div className="rounded-3xl border border-slate-200 bg-white p-6 shadow-lg">
          <p className="text-sm text-slate-500">Body stats</p>
          <dl className="mt-3 space-y-2 text-sm">
            <div className="flex justify-between"><dt className="text-slate-600">Weight</dt><dd className="font-medium text-slate-900">{user.bodyWeightKg !== undefined ? `${user.bodyWeightKg} kg` : 'Not set'}</dd></div>
            <div className="flex justify-between"><dt className="text-slate-600">Height</dt><dd className="font-medium text-slate-900">{user.heightCm !== undefined ? `${user.heightCm} cm` : 'Not set'}</dd></div>
            <div className="flex justify-between"><dt className="text-slate-600">BMI</dt><dd className="font-medium text-slate-900">{bmi ? bmi.toFixed(1) : 'Needs weight and height'}</dd></div>
          </dl>
          <p className="mt-4 text-xs text-slate-500">
            {user.bodyWeightKg !== undefined
              ? 'Calorie estimates use your saved body weight.'
              : 'Add your body weight so calorie estimates stop using the 70 kg default.'}
          </p>
        </div>
      </aside>
    </div>
  );
};

export default Profile;
