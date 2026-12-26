import { redirect } from 'next/navigation';
import { AppHeader } from '@/components/AppHeader';
import { ProfilePageClient } from '@/components/profile/ProfilePageClient';
import { getSessionUser } from '@/lib/auth/session';
import { toPublicUser } from '@/lib/auth/service';
import { isMockAuth } from '@/lib/auth/mock';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Profile: Twiggy Genie' };

export default async function ProfilePage() {
  const user = await getSessionUser();
  if (!user) redirect('/login');
  const publicUser = toPublicUser(user);

  return (
    <div className="min-h-dvh">
      <AppHeader user={publicUser} />
      <ProfilePageClient initialUser={publicUser} mock={isMockAuth()} />
    </div>
  );
}
