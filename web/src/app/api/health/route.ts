import fs from 'fs';
import path from 'path';
import { NextResponse } from 'next/server';
import { isCloudMode, isSupabaseConfigured } from '@/lib/supabase';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET() {
  const installerPath = path.join(
    process.cwd(),
    'public',
    'downloads',
    'ScanSePrint-Pro-Agent-Setup.exe'
  );
  const externalInstallerUrl =
    process.env.NEXT_PUBLIC_AGENT_DOWNLOAD_URL?.trim() || '';
  const hasLocalInstaller = fs.existsSync(installerPath);

  return NextResponse.json({
    ok: true,
    service: 'ScanSePrint Pro',
    mode: isCloudMode() ? 'supabase' : 'local',
    supabaseConfigured: isSupabaseConfigured(),
    encryption: 'AES-256-GCM',
    installerAvailable: Boolean(externalInstallerUrl || hasLocalInstaller),
    installerSource: externalInstallerUrl ? 'external-release' : hasLocalInstaller ? 'local' : 'none',
    timestamp: new Date().toISOString(),
  });
}
