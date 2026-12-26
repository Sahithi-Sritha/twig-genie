'use client';

import { useEffect, useState } from 'react';
import type { PublicUser } from '@/lib/auth/service';

const TOOLS: [string, string][] = [
  ['search_restaurants', 'Find open restaurants by dish, cuisine, price, rating or ETA.'],
  ['get_menu', 'Read a menu with allergen and diet flags for this user.'],
  ['add_to_cart', 'Add a dish. The server rejects allergens and diet breaks.'],
  ['view_cart', 'See items, totals, ETA and budget checks.'],
  ['preview_order', 'Validate the cart and issue a single-use confirmation id.'],
  ['place_order', 'Place the order with that id. Nothing else works.'],
  ['track_order', 'Follow PLACED to DELIVERED, or check the latest order.'],
  ['cancel_order', 'Cancel while the order is PLACED or ACCEPTED.'],
];

export function DevelopersClient({ user }: { user: PublicUser }) {
  const [origin, setOrigin] = useState('http://localhost:3000');
  const [token, setToken] = useState('');
  const [tokenEndpoint, setTokenEndpoint] = useState('');
  const [tokenNote, setTokenNote] = useState('');
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState('');
  const [copied, setCopied] = useState('');

  useEffect(() => {
    setOrigin(window.location.origin);
  }, []);

  async function copy(label: string, value: string) {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(label);
      setTimeout(() => setCopied(''), 1800);
    } catch {
      setCopied('');
    }
  }

  async function createToken() {
    if (creating) return;
    setCreating(true);
    setError('');
    try {
      const res = await fetch('/api/tokens', { method: 'POST' });
      const data = (await res.json()) as {
        ok?: boolean;
        token?: string;
        endpoint?: string;
        expires_in_days?: number;
        note?: string;
        error?: { message?: string };
      };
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
      setCreating(false);
    }
  }

  const evalCurl = `curl -X POST "${origin}/api/eval/token" \\
  -H 'content-type: application/json' \\
  -d '{"diet":"${user.diet}","allergens":${JSON.stringify(user.allergens)},"city":"${user.city}","budget":${user.budget}}'`;

  const listCurl = `curl -X POST "${origin}/mcp" \\
  -H "Authorization: Bearer $TOKEN" \\
  -H 'content-type: application/json' \\
  -H 'accept: application/json, text/event-stream' \\
  -d '{"jsonrpc":"2.0","id":1,"method":"tools/list"}'`;

  const desktopConfig = `{
  "mcpServers": {
    "twiggy": {
      "command": "npx",
      "args": ["mcp-remote", "${origin}/mcp",
        "--header", "Authorization: Bearer $TOKEN"]
    }
  }
}`;

  return (
    <main className="mx-auto w-full max-w-4xl px-4 py-7 sm:px-6">
      <p className="font-mono text-[0.66rem] uppercase tracking-[0.14em] text-ink-soft">MCP</p>
      <h1 className="mt-2 font-display text-4xl font-semibold tracking-tight sm:text-5xl">Use Twiggy from any assistant</h1>
      <p className="mt-3 max-w-[62ch] text-[0.95rem] leading-relaxed text-ink-soft">
        Point Claude Desktop, Cursor or the MCP Inspector at your account&apos;s MCP endpoint with a bearer token. The token acts as you and expires in 30 days.
        The Genie web chat calls this same endpoint with a short-lived token, so nothing bypasses MCP.
      </p>

      <div className="mt-6 rounded-2xl border border-line bg-paper-3 px-5 py-4">
        <p className="font-mono text-[0.64rem] uppercase tracking-[0.12em] text-ink-soft">MCP endpoint</p>
        <p className="mt-1 break-all font-mono text-[0.85rem] text-ink">{origin}/mcp</p>
      </div>

      <section className="slip mt-5 p-5 sm:p-6" aria-label="Create MCP token">
        <h2 className="font-display text-2xl font-semibold">1. Get a bearer token</h2>
        <p className="mt-1.5 text-sm leading-relaxed text-ink-soft">
          Creates a fresh manual token for your account. Older manual tokens are revoked; the raw value is shown once.
        </p>
        <button type="button" onClick={createToken} disabled={creating} className="btn btn-tomato mt-4 px-6 py-3">
          {creating ? 'Creating…' : token ? 'Create a new token' : 'Create MCP token'}
        </button>

        {token && (
          <div className="mt-4 rounded-xl border border-turmeric/50 bg-paper p-3.5">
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
        {error && (
          <p role="alert" className="mt-3 rounded-xl border border-tomato/40 bg-tomato-soft px-3.5 py-2.5 text-sm">
            {error}
          </p>
        )}
      </section>

      <section className="slip mt-5 p-5 sm:p-6" aria-label="Test tokens with curl">
        <h2 className="font-display text-2xl font-semibold">2. Or get a test token with curl</h2>
        <p className="mt-1.5 text-sm leading-relaxed text-ink-soft">
          Creates a fresh throwaway user with the given profile and returns <code className="font-mono text-[0.85em]">{'{ "token": "twg_..." }'}</code>. The eval harness uses this contract.
        </p>
        <div className="mt-4 rounded-xl border border-line bg-[#0b2736] p-4">
          <div className="flex items-center justify-between gap-3">
            <p className="font-mono text-[0.64rem] uppercase tracking-[0.12em] text-paper-3/55">Create a test token</p>
            <button type="button" onClick={() => copy('eval', evalCurl)} className="font-mono text-[0.66rem] text-turmeric hover:underline">
              {copied === 'eval' ? 'Copied' : 'Copy'}
            </button>
          </div>
          <pre className="code mt-2.5 overflow-x-auto whitespace-pre-wrap break-words text-paper-3/85">{evalCurl}</pre>
        </div>
        <div className="mt-3 rounded-xl border border-line bg-[#0b2736] p-4">
          <div className="flex items-center justify-between gap-3">
            <p className="font-mono text-[0.64rem] uppercase tracking-[0.12em] text-paper-3/55">List the tools</p>
            <button type="button" onClick={() => copy('list', listCurl)} className="font-mono text-[0.66rem] text-turmeric hover:underline">
              {copied === 'list' ? 'Copied' : 'Copy'}
            </button>
          </div>
          <pre className="code mt-2.5 overflow-x-auto whitespace-pre-wrap break-words text-paper-3/85">{listCurl}</pre>
        </div>
      </section>

      <section className="slip mt-5 p-5 sm:p-6" aria-label="Connect a client">
        <h2 className="font-display text-2xl font-semibold">3. Connect Claude Desktop or Cursor</h2>
        <div className="mt-4 rounded-xl border border-line bg-[#0b2736] p-4">
          <div className="flex items-center justify-between gap-3">
            <p className="font-mono text-[0.64rem] uppercase tracking-[0.12em] text-paper-3/55">MCP client config</p>
            <button type="button" onClick={() => copy('config', desktopConfig)} className="font-mono text-[0.66rem] text-turmeric hover:underline">
              {copied === 'config' ? 'Copied' : 'Copy'}
            </button>
          </div>
          <pre className="code mt-2.5 overflow-x-auto whitespace-pre-wrap break-words text-paper-3/85">{desktopConfig}</pre>
        </div>
        <p className="mt-3 text-xs leading-relaxed text-ink-soft">
          Replace <code className="font-mono">$TOKEN</code> with the value from step 1 or step 2.
        </p>
      </section>

      <section className="slip mt-5 p-5 sm:p-6" aria-label="Tool list">
        <h2 className="font-display text-2xl font-semibold">The eight tools</h2>
        <ul className="mt-4">
          {TOOLS.map(([name, desc]) => (
            <li key={name} className="flex flex-col gap-1 border-b border-line-soft py-3 last:border-b-0 sm:flex-row sm:items-baseline">
              <span className="font-mono text-[0.84rem] text-leaf">{name}</span>
              <span className="leader hidden sm:block" />
              <span className="max-w-[40ch] text-sm text-ink-soft">{desc}</span>
            </li>
          ))}
        </ul>
        <p className="mt-4 text-xs leading-relaxed text-ink-soft">
          Every tool checks diet, allergens, open status, budgets and confirmation ids on the server, whoever the caller is.
        </p>
      </section>
    </main>
  );
}
