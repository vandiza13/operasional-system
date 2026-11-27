import { redirect } from 'next/navigation';

export default function LegacyResetRedirectPage() {
  redirect('/admin/reset');
}
