import Link from 'next/link';
import { redirect } from 'next/navigation';
import { getSessionUser } from '@/lib/auth/session';
import { isMockAuth } from '@/lib/auth/mock';
import { Wordmark } from '@/components/Logo';
import { AuthForm } from '@/components/AuthForm';

export const dynamic = 'force-dynamic';

const POINTS = [
  'Tell Genie a dish, a budget and a deadline in plain words.',
  'Diet, allergens and the ₹2,000 double-confirm rule are enforced on the server.',
  'Every order passes through the same eight MCP tools any assistant can call.',
];

export default async function AuthShell({ mode }: { mode: 'login' | 'signup' }) {
  const user = await getSessionUser();
  const mock = isMockAuth();
  // In mock mode the login and signup pages stay reachable so the flow can be seen.
  if (user && !mock) redirect('/app');

  return (
    <div className="grid min-h-screen lg:grid-cols-2">
      <aside className="relative hidden overflow-hidden bg-leaf-deep px-12 py-12 text-paper-3 lg:flex lg:flex-col lg:justify-between">
        <div className="dot-grid absolute inset-0 opacity-[0.1]" aria-hidden="true" />
        <div className="relative">
          <Link href="/" aria-label="Twiggy Genie home">
            <Wordmark light />
          </Link>
        </div>
        <div className="relative max-w-[22ch]">
          <p className="font-display text-[clamp(2.6rem,4.2vw,4.2rem)] font-semibold leading-[0.98] tracking-[-0.03em]">
            Say it. <span className="text-turmeric">Genie checks it.</span> You say yes.
          </p>
          <ul className="mt-10 space-y-4">
            {POINTS.map((point) => (
              <li key={point} className="flex gap-3 text-[0.95rem] leading-relaxed text-paper-3/80">
                <span aria-hidden="true" className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-turmeric" />
                {point}
              </li>
            ))}
          </ul>
        </div>
        <p className="relative font-mono text-[0.7rem] uppercase tracking-[0.14em] text-paper-3/50">
          Twiggy Genie · MCP food ordering
        </p>
      </aside>

      <main className="flex flex-col px-5 py-7 sm:px-10">
        <div className="flex items-center justify-between lg:hidden">
          <Link href="/" aria-label="Twiggy Genie home">
            <Wordmark />
          </Link>
          <Link href="/" className="text-sm font-medium text-ink-soft hover:text-ink">
            Back home
          </Link>
        </div>

        <div className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center py-10">
          <h1 className="font-display text-4xl font-semibold tracking-tight sm:text-[2.75rem]">
            {mode === 'signup' ? 'Set up your Twiggy profile.' : 'Welcome back.'}
          </h1>
          <p className="mt-3 text-ink-soft">
            {mode === 'signup'
              ? 'These details decide what Genie can add to your cart. You can change them later.'
              : 'Log in to open Genie and see your live orders.'}
          </p>
          <div className="mt-8">
            <AuthForm mode={mode} mock={mock} />
          </div>
          <Link href="/" className="mt-8 hidden text-center text-sm font-medium text-ink-soft hover:text-ink lg:block">
            ← Back to home
          </Link>
        </div>
      </main>
    </div>
  );
}
