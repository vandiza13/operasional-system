// File: app/api/upload/route.ts
import {
  generateClientTokenFromReadWriteToken,
  handleUpload,
  type HandleUploadBody,
} from '@vercel/blob/client';
import { NextResponse } from 'next/server';
import { getSession, getVerifiedSession } from '@/lib/session';
import { checkActionRateLimit } from '@/lib/rate-limit';

const MAX_UPLOAD_BYTES = 5 * 1024 * 1024; // 5 MB
const MAX_BATCH_FILES = 4;
const ALLOWED_CONTENT_TYPES = ['image/jpeg', 'image/png', 'image/webp'];
const TOKEN_TTL_MS = 5 * 60 * 1000; // 5 minutes

interface BatchTokenRequestBody {
  type: 'batch-tokens';
  pathnames: string[];
}

function isBatchTokenRequest(body: unknown): body is BatchTokenRequestBody {
  return (
    typeof body === 'object' &&
    body !== null &&
    (body as Record<string, unknown>).type === 'batch-tokens' &&
    Array.isArray((body as Record<string, unknown>).pathnames)
  );
}

function isValidUploadPathname(pathname: unknown, userId: string): pathname is string {
  if (typeof pathname !== 'string') return false;
  if (!pathname || pathname.length > 255) return false;
  const expectedPrefix = `claims/${userId}/`;
  if (!pathname.startsWith(expectedPrefix)) return false;
  if (pathname.includes('..') || pathname.includes('\\')) return false;
  return true;
}

async function authorizeUploadRequest() {
  // Fail-fast local JWT check before touching DB or Redis
  const rawSession = await getSession();
  if (!rawSession?.userId) {
    throw new Error('SAFE:Unauthorized — Anda harus login untuk mengunggah file.');
  }

  // Run DB session verification and rate limiting in parallel to cut latency
  const [session, rl] = await Promise.all([
    getVerifiedSession(),
    checkActionRateLimit(`upload:${rawSession.userId}`, 25),
  ]);

  if (!session?.userId) {
    throw new Error('SAFE:Unauthorized — Anda harus login untuk mengunggah file.');
  }

  if (!rl.success) {
    throw new Error('SAFE:Terlalu banyak unggahan dalam 1 menit. Silakan tunggu sebentar.');
  }

  return session;
}

export async function POST(request: Request): Promise<NextResponse> {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: 'Payload upload tidak valid.' }, { status: 400 });
  }

  try {
    // Fast path: 1 request issues scoped client tokens for all 1-4 claim photos
    // (1x DB session verification + 1x rate limit instead of 4x separate HTTP/DB round-trips)
    if (isBatchTokenRequest(body)) {
      const pathnames = body.pathnames;
      if (pathnames.length === 0 || pathnames.length > MAX_BATCH_FILES) {
        return NextResponse.json(
          { error: `Jumlah file unggahan harus antara 1 hingga ${MAX_BATCH_FILES}.` },
          { status: 400 }
        );
      }

      const session = await authorizeUploadRequest();

      for (const pathname of pathnames) {
        if (!isValidUploadPathname(pathname, session.userId)) {
          throw new Error('SAFE:Path unggahan tidak sah.');
        }
      }

      const validUntil = Date.now() + TOKEN_TTL_MS;
      const tokens = await Promise.all(
        pathnames.map(async (pathname) => ({
          pathname,
          clientToken: await generateClientTokenFromReadWriteToken({
            pathname,
            allowedContentTypes: ALLOWED_CONTENT_TYPES,
            maximumSizeInBytes: MAX_UPLOAD_BYTES,
            addRandomSuffix: true,
            validUntil,
          }),
        }))
      );

      return NextResponse.json(
        { tokens },
        {
          headers: {
            'Cache-Control': 'no-store, no-cache, must-revalidate',
          },
        }
      );
    }

    // Standard single-file @vercel/blob/client handleUpload flow (backward-compatible)
    const jsonResponse = await handleUpload({
      body: body as HandleUploadBody,
      request,
      onBeforeGenerateToken: async (pathname) => {
        const session = await authorizeUploadRequest();

        if (!isValidUploadPathname(pathname, session.userId)) {
          throw new Error('SAFE:Path unggahan tidak sah.');
        }

        return {
          allowedContentTypes: ALLOWED_CONTENT_TYPES,
          maximumSizeInBytes: MAX_UPLOAD_BYTES,
          addRandomSuffix: true,
          validUntil: Date.now() + TOKEN_TTL_MS,
        };
      },
    });

    return NextResponse.json(jsonResponse);
  } catch (error) {
    console.error('Upload route error:', error);
    const msg =
      error instanceof Error && error.message.startsWith('SAFE:')
        ? error.message.slice(5)
        : 'Gagal memproses permintaan unggah file.';
    const status = msg.startsWith('Unauthorized') ? 401 : 400;
    return NextResponse.json({ error: msg }, { status });
  }
}
