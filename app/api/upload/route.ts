// File: app/api/upload/route.ts
import { handleUpload, type HandleUploadBody } from '@vercel/blob/client';
import { NextResponse } from 'next/server';
import { getVerifiedSession } from '@/lib/session';
import { checkActionRateLimit } from '@/lib/rate-limit';

const MAX_UPLOAD_BYTES = 5 * 1024 * 1024; // 5 MB

export async function POST(request: Request): Promise<NextResponse> {
  let body: HandleUploadBody;
  try {
    body = (await request.json()) as HandleUploadBody;
  } catch {
    return NextResponse.json({ error: 'Payload upload tidak valid.' }, { status: 400 });
  }

  try {
    const jsonResponse = await handleUpload({
      body,
      request,
      onBeforeGenerateToken: async (pathname) => {
        const session = await getVerifiedSession();
        if (!session?.userId) {
          throw new Error('SAFE:Unauthorized — Anda harus login untuk mengunggah file.');
        }

        const rl = await checkActionRateLimit(`upload:${session.userId}`, 25);
        if (!rl.success) {
          throw new Error('SAFE:Terlalu banyak unggahan dalam 1 menit. Silakan tunggu sebentar.');
        }

        const expectedPrefix = `claims/${session.userId}/`;
        if (
          !pathname ||
          !pathname.startsWith(expectedPrefix) ||
          pathname.includes('..') ||
          pathname.includes('\\')
        ) {
          throw new Error('SAFE:Path unggahan tidak sah.');
        }

        return {
          allowedContentTypes: ['image/jpeg', 'image/png', 'image/webp'],
          maximumSizeInBytes: MAX_UPLOAD_BYTES,
          addRandomSuffix: true,
          tokenPayload: JSON.stringify({ userId: session.userId }),
        };
      },
      onUploadCompleted: async ({ blob, tokenPayload }) => {
        console.log('[OK] Upload sukses:', blob.pathname, 'oleh User ID:', JSON.parse(tokenPayload || '{}').userId);
      },
    });

    return NextResponse.json(jsonResponse);
  } catch (error) {
    console.error('Upload route error:', error);
    const msg = error instanceof Error && error.message.startsWith('SAFE:')
      ? error.message.slice(5)
      : 'Gagal memproses permintaan unggah file.';
    const status = msg.startsWith('Unauthorized') ? 401 : 400;
    return NextResponse.json({ error: msg }, { status });
  }
}
