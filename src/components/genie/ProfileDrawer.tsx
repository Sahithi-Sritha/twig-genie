'use client';

import { useEffect, useState } from 'react';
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

export function ProfileDrawer({
  open,
  user,
  onClose,
  onSaved,
}: {
  open: boolean;
  user: PublicUser;
  onClose: () => void;
  onSaved: (user: PublicUser) => void;
}) {
  const [name, setName] = useState(user.name);
  const [address, setAddress] = useState(user.address);
  const [city, setCity] = useState(user.city);
  const [diet, setDiet] = useState(user.diet);
  const [budget, setBudget] = useState(String(user.budget));
  const [allergens, setAllergens] = useState<string[]>(user.allergens);
  const [saving, setSaving] = useState(false);
  const [savedNote, setSavedNote] = useState('');
  const [error, setError] = useState('');

  const [token, setToken] = useState('');
  const [tokenEndpoint, setTokenEndpoint] = useState('');
  const [tokenNote, setTokenNote] = useState('');
  const [creatingToken, setCreatingToken] = useState(false);
  const [copied, setCopied] = useState('');
  const [origin, setOrigin] = useState('');

  // Reset the form each time the drawer opens.
  useEffect(() => {
    if (!open) return;
    setName(user.name);
    setAddress(user.address);
    setCity(user.city);
    setDiet(user.diet);
    setBudget(String(user.budget));
    setAllergens(user.allergens);
    setSavedNote('');
    setError('');
    setOrigin(window.location.origin);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, user.id]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  const toggleAllergen = (value: string) => {
    setAllergens((prev) => (prev.includes(value) ? prev.filter((a) => a !== value) : [...prev, value]));
  };

  async function saveProfile(e: React.FormEvent) {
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
        onSaved(data.user);
        setSavedNote('Saved. Genie will use the new settings on the next request.');
      }
    } catch {
      setError('Could not reach Twiggy. Try again.');
    } finally {
      setSaving(false);
    }
  }

  async function createToken() {
    if (creatingToken) return;
    setCreatingToken(true);
    setError('');
    try {
      const res = await fetch('/api/tokens', { method: 'POST' });
      const data = (await res.json()) as { ok?: boolean; token?: string; endpoint?: string; expires_in_days?: number; note?: string; error?: { message?: string } };
      if (!res.ok || !data.ok || !data.token) {
        setError(data.error?.message ?? 'Could not create a token.');
      } else {
        setToken(data.token);
        setTokenEndpoint(data.endpoint ?? '');
        setTokenNote(data.note ?? '');
        setCopied('');
      }
    } catch {
      setError('Could not reach Twiggy. Try again.');
    } finally {
      setCreatingToken(false);
    }
  }

  async function copy(label: string, value: string) {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(label);
      setTimeout(() => setCopied(''), 1800);
    } catch {
      setCopied('');
    }
  }

  if (!open) return null;

  const curlExample = `curl -X POST "${origin}/api/eval/token" -H 'content-type: application/json' -d '{"diet":"${diet}","allergens":${JSON.stringify(allergens)},"city":"${city}","budget":${Number(budget) || 500}}'`;

  return (
    <div className="fixed inset-0 z-50 flex justify-end" role="dialog" aria-modal="true" aria-label="Profile and MCP access">
      <button type="button" aria-label="Close profile" onClick={onClose} className="absolute inset-0 bg-ink/45 backdrop-blur-[2px]" />
      <div className="scroll-thin relative h-full w-full max-w-md overflow-y-auto bg-paper px-5 py-6 shadow-[-24px_0_60px_-30px_rgba(19,36,28,0.6)] sm:px-7">
        <div className="flex items-start justify-between gap-4">
          <div>
            <p className="font-mono text-[0.66rem] uppercase tracking-[0.14em] text-ink-soft">Your account</p>
            <h2 className="mt-1 font-display text-3xl font-semibold">Profile</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="grid h-9 w-9 place-items-center rounded-full border border-line bg-paper-3 text-ink transition-colors duration-150 hover:border-ink active:scale-95"
            aria-label="Close profile"
          >
            <svg viewBox="0 0 14 14" className="h-3 w-3" aria-hidden="true" fill="none">
              <path d="M2.5 2.5l9 9m0-9l-9 9" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" />
            </svg>
          </button>
        </div>

        <p className="mt-3 text-sm leading-relaxed text-ink-soft">{user.email}</p>

        <form onSubmit={saveProfile} className="mt-6 space-y-5">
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
            <div className="grid grid-cols-2 gap-2">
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

          <button type="submit" disabled={saving} className="btn btn-primary w-full py-3">
            {saving ? 'Saving…' : 'Save profile'}
          </button>
        </form>

        <hr className="my-8 border-line" />

        <section aria-label="MCP access">
          <h3 className="font-display text-2xl font-semibold">Use Twiggy from any assistant</h3>
          <p className="mt-2 text-sm leading-relaxed text-ink-soft">
            Point Claude Desktop, Cursor or the MCP Inspector at your account&apos;s MCP endpoint with a bearer token. The token acts as you and expires in 30 days.
          </p>

          <div className="mt-4 rounded-xl border border-line bg-paper-3 px-3.5 py-3">
            <p className="font-mono text-[0.64rem] uppercase tracking-[0.12em] text-ink-soft">MCP endpoint</p>
            <p className="mt-1 break-all font-mono text-[0.78rem] text-ink">{origin}/mcp</p>
          </div>

          <button type="button" onClick={createToken} disabled={creatingToken} className="btn btn-tomato mt-4 w-full py-3">
            {creatingToken ? 'Creating…' : token ? 'Create a new token' : 'Create MCP token'}
          </button>

          {token && (
            <div className="mt-4 rounded-xl border border-turmeric/50 bg-paper-3 p-3.5">
              <p className="text-xs font-medium text-ink">Your token (shown once)</p>
              <div className="mt-2 flex items-center gap-2">
                <code className="min-w-0 flex-1 break-all rounded-lg bg-paper-2 px-2.5 py-2 font-mono text-[0.72rem]">{token}</code>
                <button type="button" onClick={() => copy('token', token)} className="btn btn-ghost shrink-0 px-3 py-2 text-xs">
                  {copied === 'token' ? 'Copied' : 'Copy'}
                </button>
              </div>
              {tokenNote && <p className="mt-2 text-xs text-ink-soft">{tokenNote}</p>}
              {tokenEndpoint && <p className="mt-2 break-all font-mono text-[0.7rem] text-ink-soft">Endpoint: {tokenEndpoint}</p>}
            </div>
          )}

          <div className="mt-5 rounded-xl border border-line bg-[#0b2736] p-4">
            <div className="flex items-center justify-between gap-3">
              <p className="font-mono text-[0.64rem] uppercase tracking-[0.12em] text-paper-3/55">Test token with curl</p>
              <button type="button" onClick={() => copy('curl', curlExample)} className="font-mono text-[0.66rem] text-turmeric hover:underline">
                {copied === 'curl' ? 'Copied' : 'Copy'}
              </button>
            </div>
            <pre className="code mt-2.5 overflow-x-auto whitespace-pre-wrap break-words text-paper-3/85">{curlExample}</pre>
          </div>

          <p className="mt-3 text-xs leading-relaxed text-ink-soft">
            Creating a token replaces your previous manual token. Any client that still holds the old one will get 401 until it uses the new one.
          </p>
        </section>
      </div>
    </div>
  );
}
