/**
 * Local helper: creates a user (or reuses one) and prints a fresh MCP bearer
 * token for it, straight in the local database.
 *
 *   npm run token -- demo@twiggy.test
 *   npm run token -- demo@twiggy.test --json
 *
 * Stop the dev/prod server first if you use the default PGlite database
 * (embedded Postgres is single-process). On a hosted Postgres (DATABASE_URL)
 * this can run at any time. For a running app, prefer POST /api/eval/token or
 * the "Create MCP token" button in the profile drawer.
 */
import { randomBytes } from 'node:crypto';
import { eq } from 'drizzle-orm';
import { getDb } from '../src/lib/db';
import { users } from '../src/lib/db/schema';
import { createApiToken } from '../src/lib/auth/service';
import { hashPassword } from '../src/lib/auth/crypto';
import { cityCoords, normalizeCity } from '../src/lib/commerce/geo';
import { normalizeDiet } from '../src/lib/commerce/policy';

async function main() {
  const args = process.argv.slice(2);
  const asJson = args.includes('--json');
  const positional = args.filter((a) => !a.startsWith('--'));
  const email = (positional[0] ?? `demo-${Date.now()}@twiggy.test`).toLowerCase();
  const city = normalizeCity(positional[1] ?? 'Bengaluru');

  const db = await getDb();
  let [user] = await db.select().from(users).where(eq(users.email, email)).limit(1);
  if (!user) {
    const loc = cityCoords(city);
    [user] = await db
      .insert(users)
      .values({
        email,
        passwordHash: hashPassword(randomBytes(16).toString('hex')),
        name: 'Demo User',
        city,
        addressText: `${city} city centre`,
        lat: loc.lat,
        lng: loc.lng,
        diet: normalizeDiet('veg'),
        allergens: [],
        defaultBudget: 500,
      })
      .returning();
    console.error(`Created user ${email} (profile: veg, no allergens, ${city}, budget 500).`);
    console.error('Log in with a password? This helper makes a token only; use the sign-up page for a password account.');
  }

  const token = await createApiToken(user.id, { label: 'cli', expiresInMs: 30 * 24 * 60 * 60 * 1000 });
  const endpoint = `${(process.env.APP_BASE_URL ?? 'http://localhost:3000').replace(/\/$/, '')}/mcp`;
  if (asJson) {
    console.log(JSON.stringify({ token, user_id: user.id, email: user.email, endpoint }, null, 2));
  } else {
    console.log(`MCP endpoint: ${endpoint}`);
    console.log(`Bearer token: ${token}`);
    console.log(`User: ${user.email} (${user.id})`);
    console.log('Token expires in 30 days. Only its hash is stored.');
  }
}

main()
  .then(() => process.exit(0))
  .catch((err) => {
    console.error(err);
    process.exit(1);
  });
