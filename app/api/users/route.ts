import { getAllUsers, resetAndReseedUsers } from '@/app/actions/user';
import { getVerifiedSession } from '@/lib/session';
import { isDangerousAdminRouteEnabled } from '@/lib/security';

/**
 * GET /api/users - See all users in database (SUPER_ADMIN ONLY)
 * POST /api/users - Reset and reseed database (SUPER_ADMIN + DEV/OPT-IN ONLY)
 */

async function requireSuperAdmin() {
  const session = await getVerifiedSession();
  if (!session || session.userRole !== 'SUPER_ADMIN') return null;
  return session;
}

export async function GET() {
  const admin = await requireSuperAdmin();
  if (!admin) return Response.json({ success: false, message: 'Unauthorized' }, { status: 401 });

  const result = await getAllUsers();
  return Response.json(result);
}

export async function POST(request: Request) {
  const admin = await requireSuperAdmin();
  if (!admin) return Response.json({ success: false, message: 'Unauthorized' }, { status: 401 });

  if (!isDangerousAdminRouteEnabled()) {
    return Response.json(
      { success: false, message: 'Endpoint reset seed dinonaktifkan di environment produksi.' },
      { status: 403 }
    );
  }

  const { action } = await request.json().catch(() => ({}));

  if (action === 'reset') {
    const result = await resetAndReseedUsers();
    return Response.json(result);
  }

  return Response.json(
    {
      success: false,
      message: 'Aksi tidak valid.',
    },
    { status: 400 }
  );
}
