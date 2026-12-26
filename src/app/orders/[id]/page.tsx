import { notFound, redirect } from 'next/navigation';
import { AppHeader } from '@/components/AppHeader';
import { OrderTrackClient } from '@/components/orders/OrderTrackClient';
import { getSessionUser } from '@/lib/auth/session';
import { toPublicUser } from '@/lib/auth/service';
import { trackOrder } from '@/lib/commerce/orders';
import { CommerceError } from '@/lib/commerce/errors';
import { getDb } from '@/lib/db';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Track order: Twiggy Genie' };

export default async function OrderPage({ params }: { params: Promise<{ id: string }> }) {
  const user = await getSessionUser();
  if (!user) redirect('/login');

  const { id } = await params;
  const db = await getDb();
  let order;
  try {
    order = await trackOrder(db, user, id);
  } catch (err) {
    if (err instanceof CommerceError && err.code === 'ORDER_NOT_FOUND') notFound();
    throw err;
  }

  return (
    <div className="min-h-dvh">
      <AppHeader user={toPublicUser(user)} />
      <OrderTrackClient initialOrder={order} />
    </div>
  );
}
