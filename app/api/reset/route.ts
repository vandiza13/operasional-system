import { completeDeleteAllData, checkDatabaseStatus } from '@/app/actions/database';
import { getVerifiedSession } from '@/lib/session';
import { isDangerousAdminRouteEnabled } from '@/lib/security';

/**
 * GET /api/reset - Check database status (SUPER_ADMIN ONLY)
 * POST /api/reset - Wipe all database data (SUPER_ADMIN + DEV/OPT-IN ONLY)
 */

async function requireSuperAdmin() {
  const session = await getVerifiedSession();
  if (!session || session.userRole !== 'SUPER_ADMIN') return null;
  return session;
}

export async function GET() {
  const admin = await requireSuperAdmin();
  if (!admin) return Response.json({ success: false, message: 'Unauthorized' }, { status: 401 });

  const result = await checkDatabaseStatus();
  return Response.json(result);
}

export async function POST(request: Request) {
  const admin = await requireSuperAdmin();
  if (!admin) return Response.json({ success: false, message: 'Unauthorized' }, { status: 401 });

  if (!isDangerousAdminRouteEnabled()) {
    return Response.json(
      { success: false, message: 'Fitur hapus total database dinonaktifkan di environment produksi.' },
      { status: 403 }
    );
  }

  try {
    const { confirm } = await request.json().catch(() => ({}));

    if (confirm !== 'WIPE_ALL_DATA') {
      return Response.json(
        {
          success: false,
          message: 'Konfirmasi wajib disertakan!',
        },
        { status: 400 }
      );
    }

    const result = await completeDeleteAllData();
    return Response.json(result);
  } catch (error) {
    console.error('Reset API error:', error);
    return Response.json(
      {
        success: false,
        message: 'Terjadi kesalahan saat memproses permintaan.',
      },
      { status: 500 }
    );
  }
}
