'use client';

import { useState } from 'react';
import Link from 'next/link';
import type { PublicUser } from '@/lib/auth/service';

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

export function ProfilePageClient({ initialUser, mock }: { initialUser: PublicUser; mock: boolean }) {
  const [user, setUser] = useState(initialUser);
  const [name, setName] = useState(initialUser.name);
  const [address, setAddress] = useState(initialUser.address);
  const [city, setCity] = useState(initialUser.city);
  const [diet, setDiet] = useState(initialUser.diet);
  const [budget, setBudget] = useState(String(initialUser.budget));
  const [allergens, setAllergens] = useState<string[]>(initialUser.allergens);
  const [saving, setSaving] = useState(false);
  const [savedNote, setSavedNote] = useState('');
  const [error, setError] = useState('');

  const toggleAllergen = (value: string) => {
    setAllergens((prev) => (prev.includes(value) ? prev.filter((a) => a !== value) : [...prev, value]));
  };

  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (saving) return;
    setSaving(true);
    setError('');
    setSavedNote('');
    try {
      const res = await fetch('/api/profile', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name, address, city, diet, budget: Number(budget) || 500, allergens }),
      });
      const data = (await res.json()) as { ok?: boolean; user?: PublicUser; error?: { message?: string } };
      if (!res.ok || !data.ok || !data.user) {
        setError(data.error?.message ?? 'Could not save your profile.');
      } else {
        setUser(data.user);
        setSavedNote('Saved. Genie will use the new settings on the next request.');
      }
    } catch {
      setError('Could not reach Twiggy. Try again.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <main className="mx-auto w-full max-w-3xl px-4 py-7 sm:px-6">
      <p className="font-mono text-[0.66rem] uppercase tracking-[0.14em] text-ink-soft">Your account</p>
      <h1 className="mt-2 font-display text-4xl font-semibold tracking-tight sm:text-5xl">Profile</h1>
      <p className="mt-2 text-ink-soft">{user.email}</p>

      {mock && (
        <p className="mt-4 rounded-2xl border border-turmeric/60 bg-paper-2 px-4 py-3 text-sm leading-relaxed text-ink">
          <strong className="font-semibold">Mock authentication is on.</strong> You are signed in as the shared demo profile. Changes here update that profile for this workspace. Set{' '}
          <code className="font-mono text-[0.8em]">TWIGGY_AUTH_MODE=real</code> to switch to real accounts.
        </p>
      )}

      <form onSubmit={save} className="slip mt-6 space-y-5 p-5 sm:p-7">
        <div>
          <label htmlFor="p-name" className="mb-1.5 block text-sm font-medium">
            Name
          </label>
          <input id="p-name" className="field" value={name} onChange={(e) => setName(e.target.value)} maxLength={60} />
        </div>

        <div>
          <label htmlFor="p-address" className="mb-1.5 block text-sm font-medium">
            Delivery address
          </label>
          <input id="p-address" className="field" value={address} onChange={(e) => setAddress(e.target.value)} maxLength={240} />
          <p className="mt-1.5 text-xs leading-relaxed text-ink-soft">
            Order delivery always uses this saved address, never an address from a chat or a restaurant description. ETA uses city-centre coordinates.
          </p>
        </div>

        <div className="grid grid-cols-2 gap-4">
          <div>
            <label htmlFor="p-city" className="mb-1.5 block text-sm font-medium">
              City
            </label>
            <select id="p-city" className="field" value={city} onChange={(e) => setCity(e.target.value)}>
              {CITIES.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="p-budget" className="mb-1.5 block text-sm font-medium">
              Default budget (₹)
            </label>
            <input id="p-budget" type="number" min={50} max={100000} step={50} className="field" value={budget} onChange={(e) => setBudget(e.target.value)} />
          </div>
        </div>

        <fieldset>
          <legend className="mb-1.5 block text-sm font-medium">Diet</legend>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            {DIETS.map(([value, label]) => (
              <button
                key={value}
                type="button"
                aria-pressed={diet === value}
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
          <legend className="mb-1.5 block text-sm font-medium">Allergens</legend>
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

        {error && (
          <p role="alert" className="rounded-xl border border-tomato/40 bg-tomato-soft px-3.5 py-2.5 text-sm">
            {error}
          </p>
        )}
        {savedNote && (
          <p role="status" className="rounded-xl border border-leaf/30 bg-paper-2 px-3.5 py-2.5 text-sm">
            {savedNote}
          </p>
        )}

        <div className="flex flex-wrap items-center gap-3">
          <button type="submit" disabled={saving} className="btn btn-primary px-6 py-3">
            {saving ? 'Saving…' : 'Save profile'}
          </button>
          <Link href="/developers" className="btn btn-ghost text-sm">
            MCP and developer tools
          </Link>
        </div>
      </form>
    </main>
  );
}
