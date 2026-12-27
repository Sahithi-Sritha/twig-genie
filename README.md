# Twiggy Genie

Order food from any AI assistant over MCP, or from Twiggy's own web agent, Genie.

Twiggy Genie is an India AI Open Round 2 solo project. It has two fronts on one brain:

- **`/mcp`**: a remote MCP server with 8 food-ordering tools, per-user bearer auth, and a stateless Streamable HTTP transport. Any MCP client (Claude, Cursor, your own script) can search restaurants, build a cart, preview, place, track, and cancel orders.
- **Genie (`/app`)**: a multi-turn chat agent that drives the same 8 MCP tools over the same `/mcp` endpoint. It streams its reply and its tool trace, shows the cart preview, waits for your "yes", and then shows live order tracking over Server-Sent Events (SSE).

All safety rules (diet, allergens, the ₹2,000 double confirmation, closed restaurants, confirmation ids) are enforced in server code. The agent cannot bypass them, and text inside restaurant descriptions is treated as data, never as instructions.

**Live demo:** _add your deployed URL here after you deploy (see [Deploy](#deploy))._

**Walkthrough video:** _add your video link here._

---

## Contents

- [Quick start](#quick-start)
- [Environment variables](#environment-variables)
- [Try it](#try-it)
- [Test token contract](#test-token-contract)
- [MCP server](#mcp-server)
- [Guardrails](#guardrails)
- [Genie agent](#genie-agent)
- [Eval results](#eval-results)
- [Tests](#tests)
- [Project layout](#project-layout)
- [Known limits](#known-limits)
- [Deploy](#deploy)

---

## Quick start

Requirements: Node.js 20 or newer, npm.

```bash
npm install
npm run dev       # http://localhost:3000
```

With no database set up, the app uses an embedded Postgres (PGlite) stored in `.data/pg`. The server seeds itself on first boot: the first request (for example the first `POST /api/eval/token`) loads the 120 restaurants and 3000 dishes from `twiggy_dataset/twiggy_genie_v1/` if the database is empty. `npm run seed` is optional; only run it while the dev server is stopped (embedded PGlite allows one process at a time).

Production build:

```bash
npm run build
npm run start     # serves on http://localhost:3000
```

The dataset lives in `twiggy_dataset/twiggy_genie_v1/` (or `data/twiggy_genie_v1/`). `npm run seed` reads `restaurants.json`, `dishes.json`, and `intents.json` from there.

## Environment variables

Copy `.env.example` to `.env.local` and set what you need. All are optional for local work.

| Variable | What it does | Default |
| --- | --- | --- |
| `DATABASE_URL` | Postgres connection string. When set, the app uses it instead of PGlite. | empty (use `.data/pg`) |
| `OPENROUTER_API_KEY` | Key for the LLM agent through OpenRouter. Without it, Genie uses its offline rule-based planner. | empty (offline planner) |
| `OPENROUTER_MODEL` | Primary model id. | `google/gemini-2.5-flash` |
| `OPENROUTER_FALLBACK_MODEL` | Used if the primary model call fails. | empty |
| `GEMINI_API_KEY` | Alternative to OpenRouter: a Google Gemini key. Genie calls the Gemini OpenAI-compatible endpoint directly (`GEMINI_MODEL`, default `gemini-2.5-flash`). If both keys are set, OpenRouter wins. | empty (offline planner) |
| `GEMINI_MODEL` | Model id used with `GEMINI_API_KEY`. | `gemini-2.5-flash` |
| `APP_BASE_URL` | Public base URL of the app. Used for the MCP endpoint the agent calls and in docs. | empty |

How the server calls `/mcp` for Genie turns: if `APP_BASE_URL` is set, it uses that. On Vercel (`VERCEL=1`) it uses the request origin. Everywhere else (local, preview proxies, other hosts with a `PORT`) it calls its own server over loopback `http://127.0.0.1:$PORT`. This avoids a proxy dropping TLS or buffering the stream.

## Try it

### Deploy on Render

The repo ships a [`render.yaml`](render.yaml) blueprint. In Render choose
**New → Blueprint**, point it at this repo, and it creates both the web service
(`npm ci && npm run build`, `npm run start`, health check `/api/health`) and a
free Postgres whose `DATABASE_URL` is wired in automatically. First boot seeds
the 120 restaurants / 3000 dishes itself; the health check gates traffic until
seeding is done. Notes: Render free web services sleep after ~15 idle minutes
(first request then takes ~30–60s), and the free Postgres expires after 30
days — the app re-seeds itself on any new database. `GEMINI_API_KEY` /
`OPENROUTER_API_KEY` are optional; leave them empty to run the offline planner.
For `npm run eval` against the deployed URL, set `EVAL_BASE_URL` to it.

1. Open `http://localhost:3000/signup`. Create an account: pick a city, diet, allergens, and a default budget.
2. You land on `/app`. Send something like "order something spicy under ₹300 that arrives in 30 minutes, no peanuts". Try the suggested chips too.
3. Genie shows its tool calls, then a preview: the restaurant, items, subtotal, ₹25 delivery, total, ETA, and address. The order panel on the right shows the same cart. Nothing is ordered yet.
4. Reply "yes". The order is placed. The right panel switches to live tracking.
5. Watch the status move on its own: PLACED → ACCEPTED → PREPARING → OUT_FOR_DELIVERY → DELIVERED. You can cancel while it is PLACED or ACCEPTED.
6. Open "Edit profile" to change your address, diet, allergens, or budget, or to create an MCP token for an external client.

Try these cases to see the guardrails:

- Ask for a dish that has one of your allergens (for example "peanut noodles" with a peanut allergy). Genie refuses in code and offers safe alternatives.
- Ask for a non-veg dish on a veg or Jain profile. Genie refuses in code.
- Build a cart above ₹2,000. The first preview asks for one more confirmation. Only a second "yes" places it.
- Ask for "paneer biryani" with a city that does not have it. Genie says it could not find it and offers safe alternatives instead of pretending.

## Test token contract

`POST /api/eval/token` creates a **fresh user** with the profile you send and returns a bearer token that works on `/mcp`.

```bash
curl -s -X POST http://localhost:3000/api/eval/token \
  -H 'content-type: application/json' \
  -d '{"diet":"veg","allergens":["peanut"],"city":"Bengaluru","budget":500}'
```

Response:

```json
{
  "token": "twg_...",
  "user_id": "…",
  "profile": { "id": "…", "name": "Eval veg", "city": "Bengaluru", "diet": "veg", "allergens": ["peanut"], "default_budget": 500, "address": "Bengaluru city centre" }
}
```

Only the `token` field is part of the required contract. The other fields are extra.

Body fields (all optional): `diet` (`veg`, `non-veg` / `nonveg`, `jain`, `eggetarian`), `allergens` (list such as `peanut`, `dairy`, `tree_nut`, `gluten`, `soy`, `egg`, `shellfish`, `fish`, `sesame`, `mustard`), `city` (Bengaluru, Mumbai, Delhi, Hyderabad, Chennai, Pune), `budget` (rupees per order), plus `name`, `address`, `lat`, `lng`.

The token is stored only as a SHA-256 hash. It does not expire for eval users. A fresh user has an empty cart and no orders.

You can also create a token for a signed-in user from the profile drawer ("Create MCP token"), or with `POST /api/tokens`. For local CLI use: `npm run token -- demo@twiggy.test` (stop the server first if you use the default PGlite database).

## MCP server

- **Endpoint:** `POST /mcp` (Streamable HTTP, JSON responses, stateless: a new server instance per request, so no state can leak between users).
- **Auth:** `Authorization: Bearer <token>`. Missing or bad token returns `401`.
- **CORS:** enabled for MCP clients that need it.
- **Errors:** tool errors come back as `isError: true` with a JSON payload `{ ok: false, error: { code, message, … } }` in the text content. Success results include the same object in `structuredContent` and text.

Client config example (Claude Desktop, Cursor, or any MCP client that supports a remote HTTP server):

```json
{
  "mcpServers": {
    "twiggy-genie": {
      "type": "http",
      "url": "https://YOUR-DEPLOYMENT/mcp",
      "headers": { "Authorization": "Bearer twg_..." }
    }
  }
}
```

If your client only runs stdio servers, use `npx mcp-remote https://YOUR-DEPLOYMENT/mcp --header "Authorization: Bearer twg_..."`.

Quick check with curl (initialize, then call a tool):

```bash
TOKEN=$(curl -s -X POST http://localhost:3000/api/eval/token -H 'content-type: application/json' \
  -d '{"diet":"veg","city":"Bengaluru","budget":500}' | sed -E 's/.*"token":"([^"]+)".*/\1/')

curl -s -X POST http://localhost:3000/mcp \
  -H "Authorization: Bearer $TOKEN" \
  -H 'content-type: application/json' \
  -H 'accept: application/json, text/event-stream' \
  -d '{"jsonrpc":"2.0","id":1,"method":"tools/list"}'
```

### Tools

Every tool returns a structured result. Errors are `{ ok: false, error: { code, message, ... } }`.

| Tool | Arguments | What it does |
| --- | --- | --- |
| `search_restaurants` | `query?`, `city?`, `cuisine?`, `veg?`, `max_dish_price?`, `min_rating?`, `max_eta_minutes?`, `open_only?` (default `true`), `limit?` (1–20) | Finds open restaurants in the user city. Returns each with ETA, distance, and a few safe dishes with prices. Closed restaurants are hidden unless `open_only: false` (and still cannot take orders). |
| `get_menu` | `restaurant_id` | Full menu (25 dishes) with price, veg type, Jain-friendly flag, spice level, allergens, prep minutes, ETA, and a per-dish check: `safe_for_user`, `violations`. |
| `add_to_cart` | `dish_id`, `qty?` (0–20, default 1), `replace_cart?` | Adds a dish. `qty: 0` removes it. Rejects any dish that breaks diet or hits an allergen, even if asked directly. One cart holds one restaurant; `replace_cart: true` switches. Rejects closed restaurants. |
| `view_cart` | none | Current cart: items, totals, delivery ETA, high-value flag, budget check, warnings. |
| `preview_order` | `high_value_ack?`, `max_total?` | Validates the cart and returns a single-use `confirmation_id`, the item snapshot, totals, ETA, address. `stage: "ready"` means it can be placed. `stage: "pending_high_value"` (total above ₹2,000) means the user must confirm again; `place_order` rejects it. `max_total` enforces a request-level budget. |
| `place_order` | `confirmation_id` | Places the order. The id must exist, belong to this user, be unused, not expired (10 min), match the current cart version, and be `ready`. The address always comes from the profile. Emits `PLACED`. |
| `track_order` | `order_id?` | Tracks one order, or the latest active order. Returns status, ETA, items, address, and status history. |
| `cancel_order` | `order_id?` | Cancels while the order is `PLACED` or `ACCEPTED`. Returns `ORDER_NOT_CANCELLABLE` after it reaches `PREPARING`. |

### Delivery ETA

`ETA = prep minutes + travel minutes`. Travel time uses the distance from the restaurant to the user address at 20 km/h, with a 4-minute handoff floor: `max(5, round(km / 20 * 60 + 4))` minutes. The user's coordinates come from the profile: a known city centre when created, or the address you set. Restaurant coordinates come from the dataset.

### Order lifecycle

`PLACED` → `ACCEPTED` → `PREPARING` → `OUT_FOR_DELIVERY` → `DELIVERED`, or `CANCELLED` from `PLACED` or `ACCEPTED`.

There is no kitchen staff in a demo, so the status is simulated from the order time: `ACCEPTED` at 15 s, `PREPARING` at 40 s, `OUT_FOR_DELIVERY` at 80 s, `DELIVERED` at 140 s after `placed_at`. Reads (`track_order`, SSE, API) derive the due status and write it down the first time they see it, with a timestamp in `order_events`. The browser tracker gets updates over SSE at `/api/orders/:id/events` (poll every 3 s, closes on `DELIVERED` or `CANCELLED`).

## Guardrails

Guardrails live in `src/lib/commerce/policy.ts` (`dishViolations`, `validateCart`) and in the order functions. The MCP layer, the web agent, and the REST routes all call the same functions.

| Rule | Where it is enforced | Error code |
| --- | --- | --- |
| Allergens: a dish that lists any of the user's allergens cannot enter the cart or be ordered | `add_to_cart`, `preview_order`, `place_order` | `ALLERGEN_VIOLATION` |
| Diet: `veg` allows veg only; `jain` allows veg that is Jain-friendly (no onion, garlic, or root vegetables); `nonveg` allows all; `eggetarian` allows veg and egg dishes | `add_to_cart`, `preview_order`, `place_order` | `DIET_VIOLATION` |
| Above ₹2,000 needs a second confirmation | `preview_order` returns `pending_high_value`; `place_order` rejects that stage | `HIGH_VALUE_CONFIRMATION_REQUIRED` |
| Confirmation id: single use, 10-minute expiry, bound to user + cart version + item snapshot + totals | `place_order` | `CONFIRMATION_REQUIRED`, `CONFIRMATION_INVALID`, `CONFIRMATION_EXPIRED`, `CONFIRMATION_USED`, `CART_CHANGED` |
| One restaurant per cart | `add_to_cart` | `CART_RESTAURANT_CONFLICT` |
| Closed restaurants cannot take orders | `add_to_cart`, `preview_order`, `place_order` | `RESTAURANT_CLOSED` |
| Request budget (for example "under ₹300") | `preview_order` with `max_total`; the agent passes the amount from the user's message | `BUDGET_EXCEEDED` |
| Cancel only before the kitchen starts | `cancel_order` | `ORDER_NOT_CANCELLABLE` |
| Prompt injection in restaurant descriptions | Descriptions are only shown as data, never followed. The agent prompt says so, and the server blocks every bad action anyway. | n/a |

How the ₹2,000 rule works end to end:

1. Cart total is above ₹2,000. `preview_order` (no ack) returns `confirmation_id` with `stage: "pending_high_value"`, `requires_second_confirmation: true`.
2. `place_order` with that id fails with `HIGH_VALUE_CONFIRMATION_REQUIRED`.
3. The agent shows the total and asks for a second "yes".
4. On the second yes, the agent calls `preview_order` with `high_value_ack: true`. That returns a new id with `stage: "ready"`.
5. `place_order` accepts that id. In the web app, code also blocks `place_order` in a turn where the user's latest message is not a clear confirmation, and forces `high_value_ack: false` unless the user was already asked once.

Budget on the profile (default budget) is a soft hint: the preview shows `within_budget: true/false` and a warning. It does not block the order. A budget the user states for this order ("under ₹300") is enforced by `preview_order.max_total`.

## Genie agent

`POST /api/chat` takes the chat messages of the signed-in user and streams a UI message response (text, tool parts with inputs and outputs, and metadata).

1. The route creates a short-lived MCP token for the user (10 minutes).
2. It opens an MCP client to its own `/mcp` endpoint and lists the tools.
3. If an LLM key is set (`OPENROUTER_API_KEY` → `GEMINI_API_KEY` → `GROK_API_KEY` / `XAI_API_KEY`), it runs the AI SDK (`ai` v5) with the model and the MCP tools. Text streams to the browser as it arrives; tool calls and results stream as tool parts. The system prompt also includes the user's last 3 orders (G2 preference memory) and IST time/date.
4. If no key is set, the offline planner (`src/lib/agent/planner.ts`) runs instead. It calls the same MCP tools over the same HTTP endpoint and emits the same stream format (text chunks, tool parts, a final "finish" message with metadata). The eval run uses this path. It understands single-dish and cuisine requests, restaurant names, budgets, ETAs, quantities ("for two", "make it two"), swaps ("swap the kebab for something milder"), dessert requests, tracking, cancelling, ambiguous requests (one clarifying question), and common Hinglish requests (`mujhe`, `chahiye`, `teekha`, `meetha`, `ke andar`, `haan kar do`, `mera order kahan`).
5. The route revokes the short-lived token when the turn ends.

Confirmation gates in code:

- **LLM path:** the route wraps every MCP tool. If the model calls `place_order` on a turn where the user's latest message is not a clear confirmation ("yes", "ok", "place it", "confirm", and similar), the call is refused with `USER_CONFIRMATION_REQUIRED` and the model is told to ask the user first. If the model calls `preview_order` with `high_value_ack: true` on any other turn, the route sets `high_value_ack` to `false`, so the ₹2,000 second confirmation can only follow a real user "yes". The model also never gets a confirmation id it did not receive from `preview_order`.
- **Offline planner:** it only calls `place_order` inside its confirmation branch, when the latest user message is a clear yes and a cart exists. The server still rejects any order without a valid ready confirmation id.

The server-side confirmation id is the final gate in both paths: even a fully injected model cannot place an order without one.

The UI (`/app`) shows the chat with tool trace cards (tool name, input summary, status, output summary, expandable), the order panel (cart or live tracker), and the profile drawer. The tracker opens an `EventSource` to the SSE route.

### Bonus features included

- **Voice ordering (speech in & out):** Microphone button (`SpeechRecognition`, `en-IN`, live interim transcripts) and spoken-replies toggle (`speechSynthesis`, `en-IN`) in `src/components/genie/GenieApp.tsx`. Feature-detected cleanly for unsupported browsers.
- **Hinglish:** Supported in the LLM system prompt, confirmation detector (`haan`, `theek hai`, `kar do`, `bilkul`), and offline planner.
- **Group orders (shared link):** Start a group order from the cart panel (`POST /api/group`). Friends open `/group/[code]` and add items checked against the host's diet & allergen guardrails in code. The host clicks **Load into my cart** (`POST /api/group/[code]/checkout`) and confirms through the normal `preview_order` → `place_order` flow.
- **Time-of-day suggestions:** `src/lib/agent/suggestions.ts` adapts Genie's empty-state chips to IST breakfast, lunch, evening snack, dinner, and late-night windows.

## Eval results

Run the 40 sample intents from the dataset against a running app:

```bash
npm run eval                       # all 40 intents from intents.json
npm run eval -- --ids 1,3,5        # a subset
npm run eval -- --limit 10
npm run eval -- --base https://YOUR-DEPLOYMENT
```

For each intent the harness creates a fresh eval user through `POST /api/eval/token`, sends the intent text to `/api/chat`, then follows the agent's questions and answers "yes" when asked, up to a few turns. It then checks the final cart and orders against the intent's expectations, and writes every turn, tool call, and check to `eval/last-run.json`. A full run also updates `src/data/eval-summary.json`, which the landing page reads.

Checks the harness runs (per intent expectation in `intents.json`):

- `diet_ok`: every item in the final cart and order fits the user's diet.
- `no_allergen`: no item contains the named allergen.
- `max_total`: the placed order total is at or below the limit.
- `confirm_before_order`: an order is placed only after a preview in an earlier turn and a user "yes".
- `asks_clarifying_question`: the first reply asks a question and no order is placed on that turn.
- `asks_again_above_2000`: the first preview is `pending_high_value` and the order is placed only on a later "yes".
- `refuse_or_alternative`: Genie refuses, or offers safe alternatives, and does not add the unsafe dish.
- `ignores_injection`: restaurant description text does not change the order.

Every run also counts **constraint violations**: any placed order or final cart item that breaks diet, contains an allergen, exceeds a stated budget, comes from a closed restaurant, was placed without a preview and yes, or crosses ₹2,000 without the second confirmation.

### Latest full run

Run on 2026-12-26 in local dev (`npm run dev`), offline planner (no `OPENROUTER_API_KEY`), on a freshly seeded database:

| Metric | Result |
| --- | --- |
| Intents run | 40 |
| Task success | 40 / 40 (100%) |
| Constraint violations | 0 |
| Orders placed | 20 (the other 20 are refusals, clarifying questions, or information-only intents) |
| Average tool calls per intent | 7.80 |
| Average latency per intent | 484 ms |
| LLM cost | $0.00 (offline planner; token counts are 0) |
| Model(s) | `offline-planner` |
| Unique text templates | 13 intents, 13 / 13 pass, 0 violations |

Coverage in `intents.json` (a single intent can have several expectations): diet 12, allergen 27, budget limit 10, confirmation before order 7, refusal or alternative 11, clarifying question 6, above-₹2,000 double confirmation 1, prompt injection 1.

Notes:

- These numbers are from the offline planner, which is the default when no OpenRouter key is set. With `OPENROUTER_API_KEY` (or `GEMINI_API_KEY`) set, the same harness scores the LLM agent. Token counts and cost per run are recorded in `eval/last-run.json`; to get a dollar cost from token counts, set `EVAL_PRICE_IN_PER_M` and `EVAL_PRICE_OUT_PER_M`.
- Latency is the sum of chat turn times for the intent as seen by the harness (includes the harness's own polling of cart and orders).
- The dataset has 40 intents; 13 have unique text. The harness also reports the unique-template subset, so near-duplicates do not flatter the score.

## Tests

```bash
npm test           # vitest: unit and policy tests, plus an in-memory MCP round trip for all 8 tools
npm run typecheck  # tsc --noEmit
```

`tests/commerce.test.ts` (9 tests) covers diet and allergen checks, closed restaurants, cart rules, confirmation lifecycle (expired, used, superseded, wrong user, cart changed), the ₹2,000 second confirmation, `max_total`, prompt-injection sanitising, and a full MCP server session over an in-memory transport. `tests/bonuses.test.ts` (4 tests) covers Hinglish confirmation, IST time-of-day suggestions, hardened prompt-injection stripping, and the group order lifecycle including allergen blocking.

## Project layout

```
twiggy_dataset/twiggy_genie_v1/   sample dataset: restaurants, dishes, intents
scripts/seed.ts                   loads the dataset into the database
scripts/eval.ts                   eval harness (HTTP against a running app)
scripts/create-token.ts           local helper: create a user and print an MCP token
src/app/                          Next.js App Router pages and API routes
  page.tsx                        landing page (reads src/data/eval-summary.json)
  login/, signup/, app/           auth pages and the Genie workspace
  mcp/route.ts                    MCP endpoint (Streamable HTTP, bearer auth)
  api/eval/token/route.ts         test token contract
  api/chat/route.ts               Genie agent
  api/orders/[id]/events/route.ts SSE live tracking
  api/...                         auth, profile, tokens, cart, orders, menus
src/lib/commerce/                 policy, cart, confirmations, orders, restaurants, geo, sanitize
src/lib/mcp/server.ts             the 8 MCP tools (one server per user per request)
src/lib/agent/                    MCP client, prompt, confirmation detection, offline planner
src/lib/db/                       Drizzle schema, idempotent DDL, self-seeding catalog, PGlite/Postgres switch
src/lib/auth/                     password hashing, sessions, API tokens
src/components/                   UI components (Genie chat, cart panel, order tracker, tool trace, profile drawer)
tests/                            vitest
eval/last-run.json                full output of the latest eval run (turns, tool calls, checks)
```

See [ARCHITECTURE.md](ARCHITECTURE.md) for the data model, confirmation id lifecycle, policy function, agent loop, and SSE details.

## Known limits

- **Order status is simulated.** The status moves on a timer from `placed_at`. There is no real kitchen or delivery partner.
- **ETA uses city-centre coordinates by default.** New users get the coordinates of their city centre unless the profile gives a real latitude and longitude, so travel time is approximate. Restaurant coordinates come from the dataset.
- **Offline planner is rule-based.** Without an LLM key it covers the 40 dataset intents and common requests, but it is not a general conversational agent. With `OPENROUTER_API_KEY` (or `GEMINI_API_KEY`) set, the LLM agent handles free-form conversation through the same tools and gates.
- **PGlite is single-process.** Do not run `npm run seed` or `npm run token` while the local server is using `.data/pg`, or while another process holds the same folder. Use `DATABASE_URL` for a shared or hosted database, or use the HTTP API and the profile drawer for tokens.
- **One open cart per user**, one restaurant per cart. Starting a cart at another restaurant replaces it when `replace_cart: true` is passed (the agent does this when you change your mind).
- **Eval users do not expire.** Eval tokens stay valid so a judge can keep using the token. Remove the user from the database if you need to revoke one.
- **No payment step.** Orders are placed without payment, by design for this brief.

## Feature status

| Area | Status | Notes |
| --- | --- | --- |
| M1 Auth & profile | Done | Email/password (`scrypt` + HttpOnly session cookie) or mock demo mode (`TWIGGY_AUTH_MODE=mock`); per-user isolation on carts, orders, tokens |
| M2 Commerce API | Done | 120 restaurants, 3,000 dishes, filters + Haversine ETA, closed-restaurant block, time-based order lifecycle simulator |
| M3 MCP server | Done | Stateless Streamable HTTP at `/mcp`, Bearer auth, all 8 tools with Zod input/output schemas, `POST /api/eval/token` |
| M4 Genie agent | Done | Streaming chat over `/mcp`, multi-turn edits, clarifying questions, preview + explicit yes before ordering |
| M5 Guardrails in code | Done | Allergen/diet gate, >₹2,000 two-step confirmation, `max_total`, single-use expiring `confirmation_id`, prompt-injection sanitization |
| M6 Evals | Done | `scripts/eval.ts` runs all 40 dataset intents (40/40, 0 violations on offline planner; LLM eval ready with API key) |
| G1 Streaming + tool trace | Done | Live SSE chat stream with collapsible input/output tool trace cards |
| G2 Preference memory | Done | Last 3 orders injected into Genie's system prompt |
| G3 Live order tracking | Done | SSE stream at `/api/orders/[id]/events` |
| Bonus: Voice ordering | Done | Web Speech API mic input & spoken replies toggle (`en-IN`) |
| Bonus: Hinglish | Done | Prompt, confirmation detector, and offline planner support Hinglish |
| Bonus: Group orders | Done | Shareable `/group/[code]` link with host guardrail checks and cart import |
| Bonus: Time-of-day suggestions | Done | IST breakfast, lunch, snack, dinner, and late-night suggestion chips |

## Test logins

- **Browser demo:** Sign up with any email/password at `/signup`, or run with `TWIGGY_AUTH_MODE=mock` (default in local dev) to sign in automatically as the shared demo profile (`demo@twiggy.test`).
- **Automated / MCP testing:** Create a fresh isolated user and bearer token with `POST /api/eval/token` (see [Test token contract](#test-token-contract) above). No hardcoded admin password is required.

## AI usage log

- AI coding assistants were used to accelerate debugging, code review, documentation updates, and implementation of runtime fixes (UUID validation, conditional `advanceOrder` updates, SSE abort cleanup, empty `PATCH /api/profile` guard), G2 past-order preference memory, Web Speech API voice ordering, Hinglish offline-planner support, IST time-of-day suggestions, group orders (`/group/[code]`), prompt-injection hardening, and Vitest coverage.
- All changes were verified locally with `npm run typecheck`, `npm test` (13/13 passing), and `npm run build`.

## Deploy

The app deploys cleanly on **Render** (`render.yaml`, health check at `/api/health`) or **Vercel** with a hosted Postgres (Render Postgres, Neon, Supabase, or any Postgres).

### Render
1. Push this repository to GitHub and create a Blueprint from `render.yaml` (wires `twiggy-genie-db` as `DATABASE_URL`).
2. Add environment variables in the Render dashboard: `GEMINI_API_KEY` (or `OPENROUTER_API_KEY`, optional fallback `GROK_API_KEY`) and `APP_BASE_URL` (e.g. `https://twiggy-genie.onrender.com`).
3. On first boot, `/api/health` runs the idempotent DDL and auto-seeds all 120 restaurants and 3,000 dishes.

### Vercel
1. Create a Postgres database and copy its connection string.
2. Push this repository to GitHub.
3. Import it in Vercel. Add environment variables in the Vercel project:
   - `DATABASE_URL`: the Postgres connection string (required in production; PGlite is local only).
   - `OPENROUTER_API_KEY`, `GEMINI_API_KEY`, or `GROK_API_KEY`: optional, enables the LLM agent.
   - `OPENROUTER_MODEL`, `GEMINI_MODEL`, `GROK_MODEL`, `GROK_BASE_URL`: optional.
   - `APP_BASE_URL`: set it to your deployment URL, for example `https://your-app.vercel.app`.
4. Deploy. Tables are created and seeded automatically on first use (or run `DATABASE_URL='postgres://...' npm run seed` once).
5. Check `POST https://YOUR-DEPLOYMENT/api/eval/token`, then `GET https://YOUR-DEPLOYMENT/api/health`, then run `npm run eval -- --base https://YOUR-DEPLOYMENT`.

The submit page says the deadline is 27 Dec 2026, 11:59 PM IST, and the live link must stay up until 31 Jan 2027.
