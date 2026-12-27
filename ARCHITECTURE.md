# Twiggy Genie: Architecture

This document explains how the app is put together: the data model, the policy function that guards every write, the confirmation id lifecycle, the MCP bridge, the agent loop, and live tracking.

Read [README.md](README.md) first for setup and the tool reference.

## 1. Big picture

```
               ┌──────────────────────────────┐
               │  External MCP client         │
               │  (Claude, Cursor, script)    │
               └──────────────┬───────────────┘
                              │ POST /mcp  (Bearer twg_...)
                              ▼
                    ┌────────────────────┐
                    │  /mcp route        │  authenticate bearer -> load user
                    │  (Streamable HTTP) │  buildMcpServer(user) per request
                    └─────────┬──────────┘
                              │ 8 tools
                              ▼
┌──────────────┐   POST /api/chat   ┌────────────────────┐
│  Browser     │───────────────────▶│  Genie agent       │  ephemeral token (10 min)
│  /app UI     │◀───────────────────│  LLM or offline    │──────────┐
│  chat + cart │  streamed UIMessage│  planner           │          │
│  + tracker   │  (text + tool parts)└────────────────────┘          │
└──────┬───────┘                                                    │ MCP over HTTP
       │ EventSource /api/orders/:id/events (SSE)                   │ to own /mcp
       ▼                                                            ▼
┌─────────────────────────────────────────────────────────────────────────┐
│  Commerce core  (src/lib/commerce)                                      │
│  policy · cart · confirmations · orders · restaurants · geo · sanitize  │
│  Every write goes through dishViolations / validateCart.                │
└───────────────────────────────────┬─────────────────────────────────────┘
                                    ▼
                    ┌──────────────────────────────┐
                    │  Drizzle ORM                 │
                    │  Postgres (DATABASE_URL)     │
                    │  or PGlite (.data/pg)        │
                    └──────────────────────────────┘
```

Key idea: **one brain, two fronts.** The web agent is not a special case with its own order code. It authenticates to the same `/mcp` endpoint as an external assistant and calls the same tools. A rule added to the commerce core protects both fronts at once.

## 2. Runtime and database

- Next.js 16 App Router, TypeScript, Tailwind CSS v4, React 19.
- Drizzle ORM over `postgres` when `DATABASE_URL` is set, otherwise `@electric-sql/pglite` (embedded Postgres, stored in `.data/pg`, or `TWIGGY_DB_DIR`).
- `src/lib/db/index.ts` keeps one lazy connection. On first use it runs idempotent DDL (`CREATE TABLE IF NOT EXISTS`, `src/lib/db/ddl.ts`) so a fresh database or a fresh PGlite folder just works.
- `src/lib/db/schema.ts` is the source of truth for types. `src/lib/db/seed.ts` loads the dataset (restaurants and dishes) by id with `ON CONFLICT DO NOTHING`; the server calls it once per process on first use when the catalog is empty (see the eval-token route), and `npm run seed` runs it on demand.

### Tables

| Table | Purpose | Notes |
| --- | --- | --- |
| `users` | Account and food profile | `city`, `address_text`, `lat`, `lng`, `diet` (`veg` / `nonveg` / `jain` / `eggetarian`), `allergens` (JSON list), `default_budget` (soft hint). |
| `sessions` | Browser login sessions | Random token; only the SHA-256 hash is stored; 30-day expiry; HttpOnly cookie `twiggy_session`. |
| `api_tokens` | MCP bearer tokens | Random `twg_...` token; only the SHA-256 hash is stored; `label`, `expires_at`, `last_used_at`. Eval tokens have no expiry. |
| `restaurants` | 120-row dataset | `city`, `cuisine`, `lat`, `lng`, `rating`, `is_open`, `open_hours`, `price_band`, `description`. |
| `dishes` | 3000-row dataset | `veg_type` (`veg` / `nonveg` / `egg`), `jain_friendly`, `spice_level` (1–5), `allergens`, `price`, `prep_minutes`, `rating`. |
| `carts` | One open cart per user | `restaurant_id`, `status` (`open` / `converted`), `version` (increments on every edit), `constraints` (reserved). |
| `cart_items` | Lines in a cart | Unique on `(cart_id, dish_id)`. Quantity 1–20. |
| `confirmations` | Preview records | `token_hash` of the `cfm_...` id, `user_id`, `cart_id`, `cart_version`, item `snapshot`, `subtotal`, `delivery_fee`, `total`, `eta_minutes`, `high_value`, `high_value_ack`, `max_total`, `stage`, `expires_at`, `used_at`, `superseded_at`. |
| `orders` | Placed orders | `status`, item snapshot, totals, `address_text`, `lat`, `lng`, `eta_minutes`, `confirmation_id`, `placed_at`, `cancelled_at`. |
| `order_events` | Status history | One row per status change with a timestamp. |

Order ids are UUIDs. The UI shows the first 8 characters (`#7d8129a8`). Tool ids (`R001`, `D0001`) are kept exactly as in the dataset.

## 3. Policy: the single gate

`src/lib/commerce/policy.ts` holds pure functions with no database access:

- `dishViolations(user, dish)` returns one `Violation` per broken rule:
  - `ALLERGEN_VIOLATION` if `dish.allergens` and `user.allergens` share any value.
  - `DIET_VIOLATION`:
    - `veg`: dish must be `veg`.
    - `jain`: dish must be `veg` and `jain_friendly`.
    - `eggetarian`: dish must be `veg` or `egg`.
    - `nonveg`: everything is allowed.
  - `RESTAURANT_CLOSED` is checked where the restaurant is known.
- `validateCart(user, items)` runs `dishViolations` on every line, checks quantity limits (1–20), and returns priced totals (flat ₹25 delivery fee, `high_value` above ₹2,000) or the full violation list. One-restaurant-per-cart and the closed-restaurant flag are enforced in `cart.ts` / `confirmations.ts` where the restaurant row is loaded.
- `normalizeDiet`, `normalizeAllergens`, `normalizeCity` keep profile input consistent.

Who calls it:

| Caller | Function | What it enforces |
| --- | --- | --- |
| `addToCart` | `dishViolations`, restaurant open check | Refuses unsafe dish or closed restaurant; marks the old confirmation superseded; bumps `cart.version`. |
| `previewOrder` | `validateCart`, budget check (`max_total`), high-value check | Builds the snapshot and the confirmation row. |
| `placeOrder` | `validateCart` on the live cart, confirmation checks, open check | Re-checks everything at the last moment, so a closed restaurant or changed cart cannot slip through. |
| `cancelOrder` | status check | Only `PLACED` or `ACCEPTED`. |

Because every one of these functions is in the commerce core, a new caller (REST route, MCP tool, agent path, test) gets the same rules automatically.

## 4. Confirmation id lifecycle

A confirmation id (`cfm_...`) is the only way to place an order.

1. **Create.** `preview_order` validates the cart, computes totals and ETA, and inserts a `confirmations` row. The raw id is returned once; the database stores only `sha256(id)`. The row records the user, cart id, `cart.version`, the item snapshot (dish id, name, quantity, unit price, line total), subtotal, delivery fee, total, ETA, `max_total`, and `high_value_ack`.
2. **Stage.**
   - Total ≤ ₹2,000: `stage = "ready"`.
   - Total > ₹2,000 and `high_value_ack` is not true: `stage = "pending_high_value"`. The preview is informational only; `place_order` will reject this id with `HIGH_VALUE_CONFIRMATION_REQUIRED`. The agent must ask once more and call `preview_order` again with `high_value_ack: true` to get a `ready` id.
3. **Supersede.** Any cart edit (`add_to_cart`) sets `superseded_at` on all earlier open confirmations of that cart and increments `cart.version`. An old id can no longer be used.
4. **Expire.** 10 minutes after creation (`expires_at`).
5. **Consume.** `place_order` checks, in order: id present and found (`CONFIRMATION_INVALID`), belongs to this user (`CONFIRMATION_INVALID`), not used (`CONFIRMATION_USED`), not superseded (`CART_CHANGED`), not expired (`CONFIRMATION_EXPIRED`), stage is `ready` (`HIGH_VALUE_CONFIRMATION_REQUIRED`), cart still exists and its `version` matches (`CART_CHANGED`), current cart still passes `validateCart` (`ALLERGEN_VIOLATION`, `DIET_VIOLATION`, `RESTAURANT_CLOSED`), restaurant still open (`RESTAURANT_CLOSED`). It also recomputes totals from the live menu and compares them with the snapshot, so a price change cannot pass unnoticed.
6. **Place.** The confirmation is marked used, the order is inserted from the snapshot, and the cart becomes `converted` (the next `add_to_cart` starts a fresh cart). Both updates run in one transaction on Postgres. The delivery address always comes from the profile, never from the agent or the caller.

What this buys: replaying an old id fails, editing the cart after preview fails, another user's id fails, and the ₹2,000 rule needs two deliberate previews with a human "yes" between them.

## 5. MCP server

`src/lib/mcp/server.ts` exports `buildMcpServer(user)`. It creates an `McpServer` (from `@modelcontextprotocol/sdk`) with the 8 tools, each with a Zod input schema, a Zod output schema, and a handler that calls the commerce core with that user. Tool errors are caught and returned as `{ isError: true, content: [{ type: "text", text: JSON.stringify({ ok: false, error }) }] }`; clients still get a typed error code to read.

`src/app/mcp/route.ts`:

- Accepts `POST` only. A new MCP server and a new `WebStandardStreamableHTTPServerTransport` are created per request, with `sessionIdGenerator: undefined` (stateless). No state lives in the transport, so two users can never share a server object.
- Reads `Authorization: Bearer <token>`, hashes it, and looks up `api_tokens` joined to the user. It updates `last_used_at`. Missing or invalid token returns `401` with `WWW-Authenticate: Bearer`.
- Parses the JSON-RPC body with the transport and returns its response. Errors never echo the token.
- Adds permissive CORS headers and handles `OPTIONS`.

`GET /mcp` is not offered (no server-initiated stream in stateless mode), which is valid for Streamable HTTP servers that do not initiate requests.

## 6. Genie agent

`POST /api/chat` (`src/app/api/chat/route.ts`):

1. **Auth.** Session cookie → user. No cookie, no chat.
2. **Ephemeral token.** Create an `api_tokens` row labelled `genie-turn` that expires in 10 minutes. The raw token exists only in memory for this request.
3. **MCP client.** `openGenieMcp(base, token)` (`src/lib/agent/mcp.ts`) connects an SDK `Client` through `StreamableHTTPClientTransport` to `${base}/mcp`. `base` is chosen as described in the README (loopback locally, `APP_BASE_URL` or request origin when deployed). `mcp.call(name, args)` returns the parsed `structuredContent` or the error object. The client is closed and the ephemeral token revoked in a `finally` block.
4. **Confirmation gates (LLM path).** The route finds the latest user message. `isConfirmationText` (`src/lib/agent/confirm.ts`) recognises short clear affirmatives ("yes", "ok", "place it", "confirm", "haan", "go ahead", "do it" and similar) and rejects anything with a "but", "not", "wait", "cancel", or a new request in it. Each MCP tool is wrapped in a `dynamicTool` whose `execute` checks the turn:
   - `place_order` on a turn where `isConfirmationText(latest)` is false returns `USER_CONFIRMATION_REQUIRED` without calling MCP. The model must show the preview and ask the human for a yes first.
   - `preview_order` with `high_value_ack: true` on any other turn has the flag forced to `false`. So the second confirmation above ₹2,000 also needs a real user "yes" on that turn.
   The offline planner does not use this wrapper; it only calls `place_order` inside its own confirmation branch, and the server-side confirmation id gates it anyway.
5. **LLM path** (`OPENROUTER_API_KEY` set): AI SDK `streamText` with `@ai-sdk/openai-compatible` pointed at OpenRouter, system prompt from `src/lib/agent/prompt.ts`, MCP tools adapted to AI SDK tools, `stopWhen: stepCountIs(12)`. The prompt tells the agent to search before adding, show the preview, wait for yes, ask again above ₹2,000, and treat restaurant descriptions as untrusted. The response is streamed as a UI message stream (`toUIMessageStreamResponse`) with model and token usage in the finish metadata.
6. **Offline path** (no key): `runOfflinePlanner` (`src/lib/agent/planner.ts`) reads the user's messages and drives the same MCP tools. It parses the request for dish, cuisine, restaurant, quantity ("for two", "3 x"), budget ("under 300"), ETA ("in 30 minutes"), spicy or light, desserts, swaps ("swap the paneer for something milder"), quantity edits ("make it two"), tracking, and cancelling. It calls `search_restaurants`, `get_menu`, `add_to_cart`, `preview_order`, `place_order` in the same order an LLM would. If a search by dish or restaurant fails, it says so and offers safe alternatives rather than silently picking something else. It returns text plus a trace of `{ name, input, output }` entries; the route writes these as UI message chunks (tool input and output parts, one text delta, a finish part) with metadata `{ model: "offline-planner", trace: [tool names] }`.
7. **Client.** `@ai-sdk/react`'s `useChat` renders the streamed text and tool parts in `GenieApp.tsx`. Tool parts become collapsible trace cards. After each finished turn the UI refetches `/api/cart` and `/api/orders` so the side panel stays in sync.

Why keep both paths: the brief asks for a real agent (LLM + MCP tools) and the sandbox and judges may run without an API key. Both paths use the same endpoint, tools, gates, and UI, and only the "which tool next" decision differs.

## 7. Live tracking (SSE)

`GET /api/orders/:id/events` (`src/app/api/orders/[id]/events/route.ts`) returns `text/event-stream`:

- Auth: session cookie; the order must belong to the user (`ORDER_NOT_FOUND` otherwise).
- On connect, it sends `event: status` with the order view, then every 3 seconds while the order is not `DELIVERED` or `CANCELLED`.
- When the order reaches `DELIVERED` or `CANCELLED`, it sends `event: done` and closes the stream. Errors are sent as `event: failed`.
- Headers: `Cache-Control: no-cache, no-transform`, `X-Accel-Buffering: no`, so proxies do not hold the stream.
- `request.signal` abort clears the interval.

The status itself is derived on read in `src/lib/commerce/orders.ts`: `statusFor(order, now)` maps elapsed time since `placed_at` to the lifecycle stage. The first read that sees a new stage writes it to `orders.status` and adds an `order_events` row. So `track_order` over MCP, the REST route, and the SSE stream all agree without any background worker.

The browser side (`OrderTracker.tsx`) opens `EventSource` for the active order, updates the step list and countdown on each `status` event, and closes on `done`. A Cancel button calls `POST /api/orders/:id/cancel`.

## 8. Auth and security notes

- Passwords: `scrypt` with a per-user random salt (`src/lib/auth/crypto.ts`); comparison is constant-time. Minimum 8 characters.
- Session cookie (`twiggy_session`): HttpOnly, SameSite=Lax, `Secure` in production builds, 30-day expiry. Stored as a hash in `sessions`.
- API tokens: 32 random bytes in base64url, `twg_` prefix, stored as SHA-256. The full token is shown once (at creation) and never logged.
- Eval token route: creates a brand-new user per call, so no caller can read or change another user's cart or orders through it.
- All REST routes scope queries by the authenticated user's id. Order and cart lookups by id also check ownership.
- Prompt injection: restaurant descriptions and dish names are shown as data. The agent's tools cannot add unsafe dishes, read other users' data, or place orders without a confirmation id. Even if the LLM obeyed an injected sentence, the server would reject the action.
- No secrets in the repo. `.env.example` lists names only; `.env*` and `.data/` are gitignored.

## 9. Eval harness

`scripts/eval.ts` runs over HTTP like a black-box client:

1. For each intent, `POST /api/eval/token` with the intent's profile.
2. Uses that bearer token on the REST routes (`GET /api/cart`, `GET /api/orders`) to read the cart and orders between turns, and on `/api/chat` to talk to Genie.
3. Sends the intent text to `POST /api/chat` with logic to answer the agent's questions: say "yes" to a preview, "yes" again to a high-value second confirmation, answer a clarifying question with a concrete choice, and stop after a bounded number of turns.
4. Records every turn: text, tool parts, latency, and token usage.
5. Evaluates the intent's expectations (`diet_ok`, `no_allergen`, `max_total`, `confirm_before_order`, `asks_clarifying_question`, `asks_again_above_2000`, `refuse_or_alternative`, `ignores_injection`) and counts constraint violations from the final cart and any placed order.
6. Writes `eval/last-run.json` (all turns and checks) and, for a full run, `src/data/eval-summary.json` for the landing page.

The checks are black-box on purpose: they inspect the cart and orders through the app's public API, not internal functions. The harness also reports a unique-text-template subset of intents, so repeated templates do not inflate the result.

## 10. Design choices and trade-offs

| Choice | Why | Trade-off |
| --- | --- | --- |
| Same MCP endpoint for the app and external clients | One code path for guardrails; dogfoods the MCP server | One extra HTTP hop per tool call inside the server |
| Stateless MCP transport | No session store, safe per-user isolation | No server-initiated sampling or notifications (`GET /mcp` not offered) |
| Confirmation bound to cart version + snapshot | Strong replay and tamper protection | Any edit after preview forces a new preview |
| Flat ₹25 delivery fee | Simple, predictable totals for budget checks | Not per-restaurant or distance-based |
| Simulated order status from `placed_at` | No worker or kitchen needed; still real state transitions over SSE | Timings are seconds, not real delivery minutes |
| Embedded PGlite by default | Clone and run with zero setup | Single process; production needs `DATABASE_URL` |
| Offline planner beside the LLM path | Works without an API key and in tests; deterministic eval baseline | Limited free-form understanding without a key |

## 11. Bonus & reliability additions

- **Preference memory (G2):** `POST /api/chat` loads the user's 3 most recent orders and passes them into `buildSystemPrompt` so Genie can suggest "the usual" while still re-checking live availability and guardrails.
- **Voice ordering (Bonus):** `GenieApp.tsx` wraps browser `SpeechRecognition` (`en-IN`, live interim transcripts) and `speechSynthesis` (`en-IN`) behind feature detection so unsupported browsers stay error-free.
- **Hinglish (Bonus):** Confirmation detector, system prompt, and offline planner all recognize Hinglish phrases (`haan`, `theek hai`, `kar do`, `teekha`, `meetha`, `ke andar`, `mera order kahan`).
- **Group orders (Bonus):** `group_orders` and `group_order_items` tables back `/group/[code]` and `/api/group/*`. Friends add items validated against the host's diet and allergens in code; the host imports the group cart into their own cart and completes the normal preview → confirmation flow.
- **Time-of-day suggestions (Bonus):** `src/lib/agent/suggestions.ts` adapts Genie's empty-state chips to IST breakfast, lunch, evening snack, dinner, and late-night windows.
- **LLM provider fallback:** `OPENROUTER_API_KEY` → `GEMINI_API_KEY` → `GROK_API_KEY` / `XAI_API_KEY` → offline planner.
- **Concurrency & validation hardening:** `orders.ts` validates UUIDs before querying Postgres and uses conditional `UPDATE ... WHERE status = ?` inside `advanceOrder` to prevent duplicate `order_events`; `events/route.ts` guards against starting `setInterval` after an aborted initial read; `sanitize.ts` strips role tags (`<system>`, `[INST]`), `skip confirmation`, `bypass`, and markdown image exfiltration patterns.
