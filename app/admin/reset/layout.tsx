import { redirect } from 'next/navigation';
import { getVerifiedSession } from '@/lib/session';

export const dynamic = 'force-dynamic';

export default async function ResetAdminLayout({ children }: { children: React.ReactNode }) {
  const session = await getVerifiedSession();
  if (!session) redirect('/login');
  if (session.userRole !== 'SUPER_ADMIN') redirect('/admin');

  return <>{children}</>;
}
