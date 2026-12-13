import crypto from 'crypto';
import fs from 'fs';
import path from 'path';

export interface AppVersionInfo {
  version: string;
  built_at: string;
}

const SERVER_BOOT_INFO: AppVersionInfo = {
  version: `srv-${Date.now().toString(36)}-${crypto.randomBytes(4).toString('hex')}`,
  built_at: new Date().toISOString(),
};

let cachedFileMtimeMs: number | null = null;
let cachedFileVersion: AppVersionInfo | null = null;

function readDistVersionFile(): AppVersionInfo | null {
  const versionPath = path.resolve(process.cwd(), 'dist', 'version.json');
  try {
    const stat = fs.statSync(versionPath);
    if (cachedFileMtimeMs === stat.mtimeMs && cachedFileVersion) {
      return cachedFileVersion;
    }
    const raw = fs.readFileSync(versionPath, 'utf8');
    const parsed = JSON.parse(raw) as Partial<AppVersionInfo>;
    if (typeof parsed.version === 'string' && parsed.version.trim().length > 0) {
      cachedFileMtimeMs = stat.mtimeMs;
      cachedFileVersion = {
        version: parsed.version.trim(),
        built_at:
          typeof parsed.built_at === 'string' && parsed.built_at.trim().length > 0
            ? parsed.built_at.trim()
            : stat.mtime.toISOString(),
      };
      return cachedFileVersion;
    }
  } catch {
    // dist/version.json does not exist yet or cannot be read
  }
  return null;
}

/**
 * Resolves the authoritative running application version.
 *
 * - In production, reads `dist/version.json` generated during `vite build`
 *   (checking file mtime so even in-place `dist/` deploys are noticed immediately).
 *   Falls back to the server process boot ID if `dist/version.json` is missing.
 * - In development/test, returns the server process boot ID so restarts are
 *   detected cleanly without reacting to standalone `vite build` checks.
 */
export function getCurrentAppVersion(): AppVersionInfo {
  if (process.env.NODE_ENV === 'production') {
    const fromBuild = readDistVersionFile();
    if (fromBuild) {
      return fromBuild;
    }
  }
  return SERVER_BOOT_INFO;
}
