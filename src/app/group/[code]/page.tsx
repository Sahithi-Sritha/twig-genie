import { notFound } from 'next/navigation';
import Link from 'next/link';
import { asc, eq } from 'drizzle-orm';
import { AppHeader } from '@/components/AppHeader';
import { Wordmark } from '@/components/Logo';
import { GroupOrderClient } from '@/components/group/GroupOrderClient';
import { getSessionUser } from '@/lib/auth/session';
import { toPublicUser } from '@/lib/auth/service';
import { getGroupOrderView } from '@/lib/commerce/groupOrders';
import { getDb } from '@/lib/db';
import { dishes } from '@/lib/db/schema';

export const dynamic = 'force-dynamic';

export default async function GroupOrderPage({ params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  const db = await getDb();
  let group;
  try {
    group = await getGroupOrderView(db, code);
  } catch {
    notFound();
  }
  const user = await getSessionUser();
  const menu = group.restaurant
    ? await db
        .select({
          id: dishes.id,
          name: dishes.name,
          price: dishes.price,
          veg_type: dishes.vegType,
          spice_level: dishes.spiceLevel,
        })
        .from(dishes)
        .where(eq(dishes.restaurantId, group.restaurant.id))
        .orderBy(asc(dishes.price))
    : [];

  return (
    <div className="min-h-dvh">
      {user ? (
        <AppHeader user={toPublicUser(user)} />
      ) : (
        <header className="border-b border-line bg-paper">
          <div className="mx-auto flex w-full max-w-6xl items-center justify-between gap-4 px-4 py-3 sm:px-6">
            <Link href="/" aria-label="Twiggy Genie home">
              <Wordmark />
            </Link>
            <Link href="/login" className="btn btn-ghost px-3.5 py-1.5 text-sm">
              Log in
            </Link>
          </div>
        </header>
      )}
      <GroupOrderClient initialGroup={group} menu={menu} />
    </div>
  );
}
