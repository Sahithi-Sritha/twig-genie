import { redirect } from 'next/navigation';
import { getSessionUser } from '@/lib/auth/session';
import { toPublicUser } from '@/lib/auth/service';
import { GenieApp } from '@/components/genie/GenieApp';

export const dynamic = 'force-dynamic';

export const metadata = {
  title: 'Genie: Twiggy food ordering',
};

export default async function AppPage() {
  const user = await getSessionUser();
  if (!user) redirect('/login');
  return <GenieApp initialUser={toPublicUser(user)} />;
}
