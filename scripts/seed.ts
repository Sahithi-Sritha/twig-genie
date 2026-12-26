/**
 * Explicit catalog top-up from the Twiggy dataset (120 restaurants, 3000
 * dishes). Idempotent: rows that already exist are left untouched.
 *
 * The dev server also seeds itself on first boot (src/lib/db/seed.ts), so this
 * script is optional. Do NOT run it while an embedded PGlite server is running
 * — one process at a time owns the .data/pg directory.
 *
 *   npm run seed
 */
import { getDb } from '../src/lib/db';
import { seedCatalog } from '../src/lib/db/seed';

async function main() {
  const db = await getDb();
  const result = await seedCatalog(db, {
    log: (message) => console.log(message),
  });
  if (!result.seeded) {
    console.log('Dataset already seeded; nothing to do.');
  }
}

main()
  .then(() => process.exit(0))
  .catch((err) => {
    console.error(err);
    process.exit(1);
  });
