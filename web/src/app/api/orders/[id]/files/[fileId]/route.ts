import { NextRequest, NextResponse } from 'next/server';
import { readDecryptedOrderFile, verifyAgentToken } from '@/lib/store';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(
  req: NextRequest,
  context: { params: { id: string; fileId: string } }
) {
  const authHeader = req.headers.get('authorization');
  let actor: 'dashboard' | 'agent' = 'dashboard';

  if (authHeader?.startsWith('Bearer ')) {
    const token = authHeader.slice(7);
    const agent = verifyAgentToken(token);
    if (!agent) {
      return NextResponse.json({ error: 'Unauthorized agent token' }, { status: 401 });
    }
    actor = 'agent';
  }

  const result = readDecryptedOrderFile(
    context.params.id,
    context.params.fileId,
    actor
  );

  if (!result) {
    return NextResponse.json(
      { error: 'File has already been purged for privacy or does not exist.' },
      { status: 404 }
    );
  }

  const safeFilename = encodeURIComponent(result.file.originalName);
  const inline = new URL(req.url).searchParams.get('inline') === '1';

  return new NextResponse(new Uint8Array(result.buffer), {
    status: 200,
    headers: {
      'Content-Type': result.file.mimeType || 'application/octet-stream',
      'Content-Disposition': `${inline ? 'inline' : 'attachment'}; filename="${safeFilename}"`,
      'Cache-Control': 'no-store, no-cache, must-revalidate, private',
      'X-Encryption-Algorithm': 'AES-256-GCM',
    },
  });
}
