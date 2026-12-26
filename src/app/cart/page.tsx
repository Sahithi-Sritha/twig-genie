import { redirect } from 'next/navigation';
import { AppHeader } from '@/components/AppHeader';
import { CartPageClient } from '@/components/cart/CartPageClient';
import { getSessionUser } from '@/lib/auth/session';
import { toPublicUser } from '@/lib/auth/service';
import { buildCartView, buildWarnings, getOpenCart } from '@/lib/commerce/cart';
import { getDb } from '@/lib/db';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Cart: Twiggy Genie' };

export default async function CartPage() {
  const user = await getSessionUser();
  if (!user) redirect('/login');
  const db = await getDb();
  const cart = await buildCartView(db, user, await getOpenCart(db, user.id));
  const warnings = buildWarnings(cart, user);

  return (
    <div className="min-h-dvh">
      <AppHeader user={toPublicUser(user)} />
      <CartPageClient user={toPublicUser(user)} initialCart={cart} initialWarnings={warnings} />
    </div>
  );
}
