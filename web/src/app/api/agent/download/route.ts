import fs from 'fs';
import path from 'path';
import { NextResponse } from 'next/server';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const DOWNLOAD_FILENAME = 'ScanSePrint-Pro-Agent-Setup.exe';

function getInstallerPath() {
  return path.join(process.cwd(), 'public', 'downloads', DOWNLOAD_FILENAME);
}

function getExternalUrl() {
  return process.env.NEXT_PUBLIC_AGENT_DOWNLOAD_URL?.trim() || '';
}

export async function HEAD() {
  const external = getExternalUrl();
  if (external) {
    return NextResponse.redirect(external, 302);
  }
  const filePath = getInstallerPath();
  if (!fs.existsSync(filePath)) {
    return new NextResponse(null, { status: 404 });
  }
  const stat = fs.statSync(filePath);
  return new NextResponse(null, {
    status: 200,
    headers: {
      'Content-Length': String(stat.size),
      'Content-Type': 'application/vnd.microsoft.portable-executable',
      'X-Installer-Available': 'true',
    },
  });
}

export async function GET(req: Request) {
  const url = new URL(req.url);
  const external = getExternalUrl();
  const filePath = getInstallerPath();

  if (url.searchParams.get('meta') === '1') {
    if (external) {
      return NextResponse.json({
        available: true,
        filename: DOWNLOAD_FILENAME,
        sizeMb: Number(process.env.NEXT_PUBLIC_AGENT_SIZE_MB || '82.7'),
        directUrl: external,
        source: 'release',
      });
    }
    if (!fs.existsSync(filePath)) {
      return NextResponse.json({ available: false, filename: DOWNLOAD_FILENAME });
    }
    const stat = fs.statSync(filePath);
    return NextResponse.json({
      available: true,
      filename: DOWNLOAD_FILENAME,
      sizeBytes: stat.size,
      sizeMb: Number((stat.size / (1024 * 1024)).toFixed(1)),
      updatedAt: stat.mtime.toISOString(),
      directUrl: `/downloads/${DOWNLOAD_FILENAME}`,
      source: 'local',
    });
  }

  // In cloud deployment (Cloudflare Pages / Vercel), redirect cleanly to GitHub Releases (.exe > 25MB limit)
  if (external) {
    return NextResponse.redirect(external, 302);
  }

  if (!fs.existsSync(filePath)) {
    return NextResponse.json(
      {
        error:
          'Windows installer (.exe) has not been uploaded yet. Set NEXT_PUBLIC_AGENT_DOWNLOAD_URL (GitHub Release URL) or copy ScanSePrint-Pro-Agent-Setup.exe to public/downloads/.',
      },
      { status: 404 }
    );
  }

  const stat = fs.statSync(filePath);
  const buf = fs.readFileSync(filePath);

  return new NextResponse(new Uint8Array(buf), {
    status: 200,
    headers: {
      'Content-Type': 'application/vnd.microsoft.portable-executable',
      'Content-Disposition': `attachment; filename="${DOWNLOAD_FILENAME}"`,
      'Content-Length': String(stat.size),
      'Cache-Control': 'public, max-age=300',
    },
  });
}
