import { redirect } from 'next/navigation';
import { AppHeader } from '@/components/AppHeader';
import { DevelopersClient } from '@/components/developers/DevelopersClient';
import { getSessionUser } from '@/lib/auth/session';
import { toPublicUser } from '@/lib/auth/service';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Developers: Twiggy Genie' };

export default async function DevelopersPage() {
  const user = await getSessionUser();
  if (!user) redirect('/login');
  const publicUser = toPublicUser(user);

  return (
    <div className="min-h-dvh">
      <AppHeader user={publicUser} />
      <DevelopersClient user={publicUser} />
    </div>
  );
}
