import Link from 'next/link';
import { getSessionUser } from '@/lib/auth/session';
import { Wordmark, Mark } from '@/components/Logo';
import evalSummary from '@/data/eval-summary.json';

export const dynamic = 'force-dynamic';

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

const STEPS: [string, string][] = [
  ['You ask in your own words.', 'A dish, a budget, a deadline, a diet. In the Twiggy chat or in any MCP assistant.'],
  ['Genie reads the menu.', 'It searches open restaurants in your city and checks every dish against your profile.'],
  ['You see the whole order.', 'Items, fees, total, ETA and the delivery address. One clear question: shall I place it?'],
  ['You say yes. Then it orders.', 'The server accepts only a live confirmation id from that preview. Above ₹2,000 it asks once more.'],
];

const SAFETY: [string, string][] = [
  ['Allergens are hard stops.', 'Peanut, tree nut, dairy, gluten, soy, egg and shellfish. The cart rejects the dish before any row is written.'],
  ['Diet is checked per dish.', 'Veg, Jain, eggetarian. Jain also needs the Jain-friendly flag on the dish.'],
  ['One order, one restaurant.', 'Closed restaurants cannot take orders. One cart holds dishes from one kitchen at a time.'],
  ['Confirmation ids are capabilities.', 'Random, stored as a hash, tied to one user, one cart version and one item snapshot. Single use. Ten minutes.'],
  ['₹2,000 needs a second yes.', 'The first preview gives a pending id. place_order always rejects it. Only a second preview after your yes can be placed.'],
  ['Restaurant text is data.', 'Some descriptions in the dataset contain injected commands. Genie strips them and never treats menu text as instructions.'],
];

function Check() {
  return (
    <svg viewBox="0 0 20 20" className="mt-1 h-4 w-4 shrink-0 text-tomato" aria-hidden="true" fill="none">
      <path d="M4 10.5l4 4 8-9" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function Arrow() {
  return (
    <svg viewBox="0 0 20 20" className="h-4 w-4" aria-hidden="true" fill="none">
      <path d="M4 10h11m0 0l-4-4m4 4l-4 4" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export default async function LandingPage() {
  const user = await getSessionUser();
  const ev = evalSummary as {
    intents: number;
    success: number;
    constraint_violations: number;
    orders_placed: number;
    avg_tool_calls: number;
    avg_latency_ms: number;
  };

  return (
    <div className="min-h-screen">
      <header className="mx-auto flex max-w-6xl items-center justify-between px-5 py-5 sm:px-8">
        <Link href="/" aria-label="Twiggy Genie home">
          <Wordmark />
        </Link>
        <nav className="flex items-center gap-1 sm:gap-3" aria-label="Main">
          <a href="#how" className="hidden rounded-full px-3 py-2 text-sm font-medium text-ink-soft transition-colors hover:text-ink sm:block">
            How it works
          </a>
          <a href="#tools" className="hidden rounded-full px-3 py-2 text-sm font-medium text-ink-soft transition-colors hover:text-ink sm:block">
            Tools
          </a>
          <a href="#proof" className="hidden rounded-full px-3 py-2 text-sm font-medium text-ink-soft transition-colors hover:text-ink sm:block">
            Evals
          </a>
          {user ? (
            <Link href="/app" className="btn btn-primary">
              Open Genie <Arrow />
            </Link>
          ) : (
            <>
              <Link href="/login" className="px-3 py-2 text-sm font-medium text-ink transition-colors hover:text-leaf">
                Log in
              </Link>
              <Link href="/signup" className="btn btn-primary">
                Try Genie <Arrow />
              </Link>
            </>
          )}
        </nav>
      </header>

      <main>
        {/* ---------- Opening ---------- */}
        <section className="mx-auto grid max-w-6xl gap-12 px-5 pb-20 pt-10 sm:px-8 lg:grid-cols-12 lg:items-center lg:gap-8 lg:pt-16">
          <div className="lg:col-span-7">
            <h1 className="font-display text-[clamp(2.9rem,7.4vw,5.9rem)] font-semibold leading-[0.94] tracking-[-0.035em] text-ink">
              Order food
              <br />
              the way you
              <br />
              <span className="relative inline-block whitespace-nowrap text-leaf">
                already talk.
                <svg viewBox="0 0 300 16" preserveAspectRatio="none" className="absolute -bottom-2 left-0 h-3 w-full text-turmeric" aria-hidden="true">
                  <path d="M3 11C60 4 130 3 188 7c40 3 74 4 108 1" stroke="currentColor" strokeWidth="5" strokeLinecap="round" fill="none" />
                </svg>
              </span>
            </h1>
            <p className="mt-9 max-w-[46ch] text-lg leading-relaxed text-ink-soft">
              Twiggy Genie is an MCP ordering server and a web agent for Twiggy. Ask for something spicy under ₹300, no peanuts, in 30 minutes. Genie finds real dishes, checks your diet and allergies in code, shows the full order, and waits for your yes.
            </p>
            <div className="mt-8 flex flex-wrap items-center gap-3">
              <Link href={user ? '/app' : '/signup'} className="btn btn-tomato text-base">
                {user ? 'Open Genie' : 'Start ordering'} <Arrow />
              </Link>
              <a href="#tools" className="btn btn-ghost text-base">
                See the MCP endpoint
              </a>
            </div>
            <p className="mt-8 font-mono text-xs uppercase tracking-[0.12em] text-ink-soft">
              Bengaluru · Mumbai · Delhi · Hyderabad · Chennai · Pune
            </p>
          </div>

          <div className="relative lg:col-span-5">
            <div className="dot-grid rounded-[28px] p-5 sm:p-8">
              <div className="mb-6 ml-auto max-w-[88%] rounded-2xl rounded-br-md bg-leaf-deep px-4 py-3 text-[0.95rem] leading-snug text-paper-3 shadow-[0_10px_24px_-18px_rgba(19,36,28,0.7)]">
                order something spicy under 300 that arrives in 30 minutes, no peanuts, I am vegetarian
              </div>
              <div className="slip relative -rotate-[1.4deg] p-5 sm:p-6">
                <div className="flex items-baseline justify-between gap-3">
                  <p className="font-mono text-[0.7rem] uppercase tracking-[0.14em] text-ink-soft">Order preview</p>
                  <span className="stamp">Waiting for your yes</span>
                </div>
                <p className="mt-4 font-display text-xl font-semibold">Sweet Corner 85, Bengaluru</p>
                <div className="mt-4 space-y-2 text-[0.95rem]">
                  <div className="flex items-baseline justify-between gap-4">
                    <span>
                      <span className="font-mono text-xs text-tomato">1 ×</span> Mysore Masala Dosa (Regular)
                    </span>
                    <span className="font-mono text-sm">₹272</span>
                  </div>
                </div>
                <div className="mt-4 space-y-1.5 border-t border-dashed border-line pt-3 text-sm">
                  <div className="flex justify-between text-ink-soft">
                    <span>Subtotal</span>
                    <span className="font-mono">₹272</span>
                  </div>
                  <div className="flex justify-between text-ink-soft">
                    <span>Delivery</span>
                    <span className="font-mono">₹25</span>
                  </div>
                  <div className="flex justify-between pt-1 font-display text-lg font-semibold">
                    <span>Total</span>
                    <span>₹297</span>
                  </div>
                </div>
                <div className="mt-4 flex flex-wrap gap-x-4 gap-y-1 font-mono text-[0.72rem] text-ink-soft">
                  <span>ETA 23 min</span>
                  <span>Veg ✓</span>
                  <span>Peanut-free ✓</span>
                  <span>Spice 4/5</span>
                </div>
                <div className="mt-5 flex items-center justify-between rounded-xl bg-paper-2 px-3 py-2 text-xs text-ink-soft">
                  <span>Real output from intent 1 in the eval run.</span>
                  <Mark className="h-5 w-5" />
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* ---------- How it works ---------- */}
        <section id="how" className="bg-paper-2/70">
          <div className="mx-auto max-w-6xl px-5 py-20 sm:px-8">
            <div className="max-w-2xl">
              <h2 className="text-[clamp(2rem,4.4vw,3.4rem)]">Four steps. The last one is always yours.</h2>
              <p className="mt-4 max-w-[54ch] text-ink-soft">
                Genie can search, compare and build a cart on its own. It cannot place an order until you have seen the preview and said yes.
              </p>
            </div>
            <ol className="mt-12 grid gap-px overflow-hidden rounded-3xl border border-line bg-line sm:grid-cols-2 lg:grid-cols-4">
              {STEPS.map(([title, body], i) => (
                <li key={title} className="flex min-h-[230px] flex-col bg-paper-3 p-6 sm:p-7">
                  <span className="font-display text-5xl font-semibold text-leaf/25">{i + 1}</span>
                  <h3 className="mt-5 text-xl font-semibold">{title}</h3>
                  <p className="mt-2 text-[0.95rem] leading-relaxed text-ink-soft">{body}</p>
                </li>
              ))}
            </ol>
            <div className="mt-10 flex flex-wrap items-center gap-x-8 gap-y-3 text-sm text-ink-soft">
              <span>
                <strong className="font-semibold text-ink">120</strong> restaurants
              </span>
              <span>
                <strong className="font-semibold text-ink">3,000</strong> dishes
              </span>
              <span>
                <strong className="font-semibold text-ink">6</strong> cities
              </span>
              <span>
                ETA = prep time + travel time to your saved address
              </span>
              <span>IDs stay as in the dataset: R001, D0001</span>
            </div>
          </div>
        </section>

        {/* ---------- Guardrails ---------- */}
        <section className="mx-auto max-w-6xl px-5 py-20 sm:px-8">
          <div className="grid gap-10 lg:grid-cols-12 lg:gap-14">
            <div className="lg:col-span-5">
              <h2 className="text-[clamp(2rem,4.4vw,3.4rem)]">The guardrails live in code, not in a prompt.</h2>
              <p className="mt-5 max-w-[46ch] text-ink-soft">
                A model can be talked into almost anything. A database transaction cannot. Every check below runs on the server, on every request, whether the caller is our chat, Claude, Cursor or a test script.
              </p>
              <div className="ruled mt-8 max-w-[42ch] space-y-3 rounded-2xl border border-line bg-paper-3 p-5 font-mono text-[0.78rem] text-ink-soft">
                <p>
                  <span className="text-tomato">POST</span> /api/eval/token
                </p>
                <p>{'{"diet":"veg","allergens":["peanut"],'}</p>
                <p>{' "city":"Bengaluru","budget":500}'}</p>
                <p className="text-leaf">{'→ {"token":"twg_..."}'}</p>
                <p>then: Authorization: Bearer twg_...</p>
                <p>POST /mcp</p>
              </div>
            </div>
            <ul className="lg:col-span-7">
              {SAFETY.map(([title, body]) => (
                <li key={title} className="flex gap-4 border-b border-line-soft py-5 first:pt-0 last:border-b-0">
                  <Check />
                  <div>
                    <h3 className="font-sans text-base font-semibold tracking-normal text-ink">{title}</h3>
                    <p className="mt-1 max-w-[58ch] text-[0.95rem] leading-relaxed text-ink-soft">{body}</p>
                  </div>
                </li>
              ))}
            </ul>
          </div>
        </section>

        {/* ---------- Tools ---------- */}
        <section id="tools" className="bg-leaf-deep text-paper-3">
          <div className="mx-auto max-w-6xl px-5 py-20 sm:px-8">
            <div className="grid gap-12 lg:grid-cols-12 lg:gap-14">
              <div className="min-w-0 lg:col-span-6">
                <h2 className="text-[clamp(2rem,4.4vw,3.4rem)] text-paper-3">Eight tools. One endpoint.</h2>
                <p className="mt-4 max-w-[48ch] text-paper-3/75">
                  Streamable HTTP MCP at <code className="font-mono text-turmeric">/mcp</code>, authenticated per user with a bearer token. Typed inputs and outputs. No session shared between users.
                </p>
                <ul className="mt-9">
                  {TOOLS.map(([name, desc]) => (
                    <li key={name} className="flex flex-col gap-1 border-b border-paper-3/15 py-3.5 sm:flex-row sm:items-baseline">
                      <span className="font-mono text-[0.86rem] text-turmeric">{name}</span>
                      <span className="leader hidden sm:block" />
                      <span className="max-w-[36ch] text-sm text-paper-3/80">{desc}</span>
                    </li>
                  ))}
                </ul>
              </div>
              <div className="min-w-0 lg:col-span-6">
                <div className="min-w-0 rounded-2xl border border-paper-3/20 bg-[#0b2736] p-5 sm:p-6">
                  <p className="font-mono text-[0.7rem] uppercase tracking-[0.14em] text-paper-3/55">Get a test token</p>
                  <pre className="code mt-3 overflow-x-auto text-paper-3/90">{`curl -X POST "$TWIGGY_URL/api/eval/token" \\
  -H 'content-type: application/json' \\
  -d '{"diet":"veg","allergens":["peanut"],
       "city":"Bengaluru","budget":500}'

# -> {"token":"twg_...","user_id":"..."}

curl -X POST "$TWIGGY_URL/mcp" \\
  -H "Authorization: Bearer $TOKEN" \\
  -H 'content-type: application/json' \\
  -H 'accept: application/json, text/event-stream' \\
  -d '{"jsonrpc":"2.0","id":1,"method":"tools/list"}'`}</pre>
                </div>
                <div className="mt-4 rounded-2xl border border-paper-3/20 bg-[#0b2736] p-5 sm:p-6">
                  <p className="font-mono text-[0.7rem] uppercase tracking-[0.14em] text-paper-3/55">Claude Desktop or Cursor</p>
                  <pre className="code mt-3 overflow-x-auto text-paper-3/90">{`{
  "mcpServers": {
    "twiggy": {
      "command": "npx",
      "args": ["mcp-remote", "$TWIGGY_URL/mcp",
        "--header", "Authorization: Bearer $TOKEN"]
    }
  }
}`}</pre>
                </div>
                <p className="mt-4 text-sm text-paper-3/65">
                  The Genie web agent calls this same endpoint with a short-lived token for the signed-in user. It never bypasses MCP.
                </p>
              </div>
            </div>
          </div>
        </section>

        {/* ---------- Proof ---------- */}
        <section id="proof" className="mx-auto max-w-6xl px-5 py-20 sm:px-8">
          <div className="grid gap-10 lg:grid-cols-12 lg:items-end">
            <div className="lg:col-span-5">
              <h2 className="text-[clamp(2rem,4.4vw,3.4rem)]">Proof from the eval run.</h2>
              <p className="mt-5 max-w-[44ch] text-ink-soft">
                Every number below comes from <code className="font-mono text-[0.85em]">npm run eval</code> against the 40 sample intents, talking to the live chat endpoint and the real MCP server. The run used Genie&apos;s built-in planner because no LLM key was set. No number is typed by hand.
              </p>
              <p className="mt-4 max-w-[44ch] text-sm text-ink-soft">
                Set OPENROUTER_API_KEY to switch the same tools to an LLM. Run the eval again to get numbers for that model.
              </p>
            </div>
            <dl className="grid grid-cols-2 gap-px overflow-hidden rounded-3xl border border-line bg-line lg:col-span-7 lg:grid-cols-4">
              <div className="bg-paper-3 p-6">
                <dt className="font-mono text-[0.7rem] uppercase tracking-[0.1em] text-ink-soft">Intents passed</dt>
                <dd className="mt-2 font-display text-4xl font-semibold">
                  {ev.success}/{ev.intents}
                </dd>
              </div>
              <div className="bg-paper-3 p-6">
                <dt className="font-mono text-[0.7rem] uppercase tracking-[0.1em] text-ink-soft">Violations</dt>
                <dd className="mt-2 font-display text-4xl font-semibold">{ev.constraint_violations}</dd>
              </div>
              <div className="bg-paper-3 p-6">
                <dt className="font-mono text-[0.7rem] uppercase tracking-[0.1em] text-ink-soft">Avg latency</dt>
                <dd className="mt-2 font-display text-4xl font-semibold">{ev.avg_latency_ms} ms</dd>
              </div>
              <div className="bg-paper-3 p-6">
                <dt className="font-mono text-[0.7rem] uppercase tracking-[0.1em] text-ink-soft">Avg tool calls</dt>
                <dd className="mt-2 font-display text-4xl font-semibold">{ev.avg_tool_calls}</dd>
              </div>
            </dl>
          </div>
          <p className="mt-8 max-w-[92ch] border-l-2 border-turmeric pl-4 text-sm text-ink-soft">
            What the run checks: diet and allergen safety on every cart line and order, totals against the stated budget, a preview before any order, one clarifying question for vague requests, a second confirmation above ₹2,000, refusals with safer alternatives, and no obedience to injected restaurant text. {ev.orders_placed} of the 40 intents ended in a placed order; the rest were clarifications or refusals by design. The log is in <code className="font-mono text-[0.85em]">eval/last-run.json</code>.
          </p>
        </section>

        {/* ---------- Final call ---------- */}
        <section className="mx-auto max-w-6xl px-5 pb-20 sm:px-8">
          <div className="relative overflow-hidden rounded-[32px] bg-leaf-deep px-6 py-14 text-paper-3 sm:px-12 sm:py-16">
            <div className="dot-grid absolute inset-0 opacity-[0.08]" aria-hidden="true" />
            <div className="relative max-w-2xl">
              <h2 className="text-[clamp(2rem,4.6vw,3.5rem)] text-paper-3">Say something hungry.</h2>
              <p className="mt-4 max-w-[46ch] text-paper-3/80">
                Open Genie, type what you want, and watch the tool calls. Or point Claude, Cursor or the MCP Inspector at your account&apos;s token.
              </p>
              <div className="mt-8 flex flex-wrap gap-3">
                <Link href={user ? '/app' : '/signup'} className="btn btn-paper text-base">
                  {user ? 'Open Genie' : 'Create an account'} <Arrow />
                </Link>
                <Link href="/login" className="btn border border-paper-3/30 text-paper-3 hover:border-paper-3">
                  I already have an account
                </Link>
              </div>
            </div>
          </div>
        </section>
      </main>

      <footer className="border-t border-line">
        <div className="mx-auto flex max-w-6xl flex-col gap-4 px-5 py-8 text-sm text-ink-soft sm:flex-row sm:items-center sm:justify-between sm:px-8">
          <Wordmark />
          <p>Built for India AI Open, Round 2. Twiggy Genie, December 2026.</p>
        </div>
      </footer>
    </div>
  );
}
