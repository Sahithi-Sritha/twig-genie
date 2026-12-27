import { sql } from 'drizzle-orm';
import { getDb } from '@/lib/db';
import { ensureSeeded } from '@/lib/db/seed';

export const dynamic = 'force-dynamic';

/**
 * Liveness + readiness in one endpoint. Reports ok only when the database
 * answers and the catalog is seeded, which makes it safe as a Render health
 * check path: traffic is gated behind first-boot dataset seeding.
 */
export async function GET() {
  try {
    const db = await getDb();
    await db.execute(sql`select 1`);
    await ensureSeeded(db);
    return Response.json({ ok: true, db: 'up', seeded: true });
  } catch (err) {
    return Response.json(
      { ok: false, error: err instanceof Error ? err.message : 'unhealthy' },
      { status: 503 },
    );
  }
}
