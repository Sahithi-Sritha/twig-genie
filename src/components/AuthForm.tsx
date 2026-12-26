'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';

const ALLERGEN_OPTIONS: [string, string][] = [
  ['peanut', 'Peanut'],
  ['tree_nut', 'Tree nut'],
  ['dairy', 'Dairy'],
  ['gluten', 'Gluten'],
  ['soy', 'Soy'],
  ['egg', 'Egg'],
  ['shellfish', 'Shellfish'],
];

const CITIES = ['Bengaluru', 'Mumbai', 'Delhi', 'Hyderabad', 'Chennai', 'Pune'];
const DIETS: [string, string][] = [
  ['veg', 'Vegetarian'],
  ['jain', 'Jain'],
  ['eggetarian', 'Eggetarian'],
  ['nonveg', 'Non-vegetarian'],
];

export function AuthForm({ mode, mock = false }: { mode: 'login' | 'signup'; mock?: boolean }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [name, setName] = useState('');
  const [city, setCity] = useState('Bengaluru');
  const [diet, setDiet] = useState('veg');
  const [budget, setBudget] = useState('500');
  const [allergens, setAllergens] = useState<string[]>([]);

  const toggleAllergen = (value: string) => {
    setAllergens((prev) => (prev.includes(value) ? prev.filter((a) => a !== value) : [...prev, value]));
  };

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (busy) return;
    setError('');
    setBusy(true);
    try {
      const payload =
        mode === 'login'
          ? { email, password }
          : { email, password, name, city, diet, budget: Number(budget) || 500, allergens };
      const res = await fetch(`/api/auth/${mode}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = (await res.json()) as { ok?: boolean; error?: { message?: string } };
      if (!res.ok || !data.ok) {
        setError(data.error?.message ?? 'Something went wrong. Please try again.');
        setBusy(false);
        return;
      }
      router.replace('/app');
      router.refresh();
    } catch {
      setError('Could not reach Twiggy. Check your connection and try again.');
      setBusy(false);
    }
  }

  return (
    <form onSubmit={onSubmit} className="space-y-5" noValidate>
      {mode === 'signup' && (
        <div>
          <label htmlFor="name" className="mb-1.5 block text-sm font-medium text-ink">
            Your name
          </label>
          <input id="name" className="field" value={name} onChange={(e) => setName(e.target.value)} placeholder="Sahithi" autoComplete="name" maxLength={60} />
        </div>
      )}

      <div>
        <label htmlFor="email" className="mb-1.5 block text-sm font-medium text-ink">
          Email
        </label>
        <input
          id="email"
          type="email"
          required
          className="field"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          placeholder="you@example.com"
          autoComplete="email"
        />
      </div>

      <div>
        <label htmlFor="password" className="mb-1.5 block text-sm font-medium text-ink">
          Password
        </label>
        <input
          id="password"
          type="password"
          required
          minLength={mode === 'signup' ? 8 : undefined}
          className="field"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          placeholder={mode === 'signup' ? 'At least 8 characters' : 'Your password'}
          autoComplete={mode === 'signup' ? 'new-password' : 'current-password'}
        />
      </div>

      {mode === 'signup' && (
        <>
          <div className="grid gap-5 sm:grid-cols-2">
            <div>
              <label htmlFor="city" className="mb-1.5 block text-sm font-medium text-ink">
                City
              </label>
              <select id="city" className="field" value={city} onChange={(e) => setCity(e.target.value)}>
                {CITIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="budget" className="mb-1.5 block text-sm font-medium text-ink">
                Default budget (₹ per order)
              </label>
              <input
                id="budget"
                type="number"
                min={50}
                max={100000}
                step={50}
                className="field"
                value={budget}
                onChange={(e) => setBudget(e.target.value)}
              />
            </div>
          </div>

          <fieldset>
            <legend className="mb-1.5 block text-sm font-medium text-ink">Diet</legend>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4" role="radiogroup" aria-label="Diet">
              {DIETS.map(([value, label]) => (
                <button
                  key={value}
                  type="button"
                  role="radio"
                  aria-checked={diet === value}
                  onClick={() => setDiet(value)}
                  className={`rounded-xl border px-3 py-2 text-sm font-medium transition-colors duration-150 ${
                    diet === value ? 'border-leaf-deep bg-leaf-deep text-paper-3' : 'border-line bg-paper-3 text-ink hover:border-ink'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </fieldset>

          <fieldset>
            <legend className="mb-1.5 block text-sm font-medium text-ink">
              Allergens <span className="font-normal text-ink-soft">(we block these in code)</span>
            </legend>
            <div className="flex flex-wrap gap-2">
              {ALLERGEN_OPTIONS.map(([value, label]) => {
                const on = allergens.includes(value);
                return (
                  <button
                    key={value}
                    type="button"
                    aria-pressed={on}
                    onClick={() => toggleAllergen(value)}
                    className={`rounded-full border px-3 py-1.5 text-sm font-medium transition-colors duration-150 ${
                      on ? 'border-tomato bg-tomato-soft text-ink' : 'border-line bg-paper-3 text-ink-soft hover:border-ink hover:text-ink'
                    }`}
                  >
                    {on ? '✓ ' : ''}
                    {label}
                  </button>
                );
              })}
            </div>
          </fieldset>
        </>
      )}

      {mock && (
        <p className="rounded-xl border border-turmeric/50 bg-paper-2 px-3.5 py-2.5 text-sm leading-relaxed text-ink">
          <strong className="font-semibold">Mock sign-in is on.</strong> Any email and password signs you in as the demo profile. Set{' '}
          <code className="font-mono text-[0.8em]">TWIGGY_AUTH_MODE=real</code> to use real accounts.
        </p>
      )}

      {error && (
        <p role="alert" className="rounded-xl border border-tomato/40 bg-tomato-soft px-3.5 py-2.5 text-sm text-ink">
          {error}
        </p>
      )}

      <button type="submit" disabled={busy} className="btn btn-primary w-full py-3.5 text-base disabled:opacity-60">
        {busy ? 'One moment…' : mode === 'signup' ? 'Create account and open Genie' : 'Log in and open Genie'}
      </button>

      <p className="text-center text-sm text-ink-soft">
        {mode === 'signup' ? (
          <>
            Already have an account?{' '}
            <Link href="/login" className="font-medium text-leaf underline decoration-turmeric decoration-2 underline-offset-4 hover:text-leaf-deep">
              Log in
            </Link>
          </>
        ) : (
          <>
            New to Twiggy?{' '}
            <Link href="/signup" className="font-medium text-leaf underline decoration-turmeric decoration-2 underline-offset-4 hover:text-leaf-deep">
              Create an account
            </Link>
          </>
        )}
      </p>
    </form>
  );
}
