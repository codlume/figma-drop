import type { UpdateRelease } from '../shared/update.ts';

export type UpdateConfig = {
  readonly updateUrl: string;
  readonly feedUrl: string;
};

type Version = readonly [number, number, number];

const CHANNEL = /^[a-z]+$/;

const FEED_TIMEOUT_MS = 15_000;
const MAX_FEED_BYTES = 1024 * 1024;

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const optionalText = (value: unknown): string | null =>
  typeof value === 'string' && value.trim() !== '' ? value : null;

function canonicalBase(value: unknown, protocol: 'https:' | 'http:'): string | null {
  if (typeof value !== 'string' || value.endsWith('/')) return null;
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return null;
  }
  const printed = url.pathname === '/' ? url.origin : `${url.origin}${url.pathname}`;
  return url.protocol === protocol && printed === value ? value : null;
}

const configFor = (updateUrl: string, channel: string): UpdateConfig => ({
  updateUrl,
  feedUrl: `${updateUrl}/channels/${channel}/mac-arm64/releases.json`,
});

export function readUpdateConfig({
  isPackaged,
  platform,
  arch,
  packageJson,
}: {
  isPackaged: boolean;
  platform: string;
  arch: string;
  packageJson: unknown;
}): UpdateConfig | null {
  if (!isPackaged || platform !== 'darwin' || arch !== 'arm64') return null;
  const release = isRecord(packageJson) ? packageJson.figmaDropRelease : null;
  if (!isRecord(release)) return null;
  const { channel, updateUrl } = release;
  if (typeof channel !== 'string' || !CHANNEL.test(channel)) return null;
  const base = canonicalBase(updateUrl, 'https:');
  return base === null ? null : configFor(base, channel);
}

export function testUpdateConfig(updateUrl: string): UpdateConfig | null {
  const base = canonicalBase(updateUrl, 'http:');
  if (base === null) return null;
  const { hostname, port } = new URL(base);
  return hostname === '127.0.0.1' && port !== '' ? configFor(base, 'stable') : null;
}

export function parseVersion(value: unknown): Version | null {
  const match = typeof value === 'string' ? /^(\d{1,9})\.(\d{1,9})\.(\d{1,9})$/.exec(value) : null;
  return match ? [Number(match[1]), Number(match[2]), Number(match[3])] : null;
}

export function isNewer(candidate: string, current: string): boolean {
  const next = parseVersion(candidate);
  const now = parseVersion(current);
  if (!next || !now) return false;
  for (const index of [0, 1, 2] as const) {
    if (next[index] !== now[index]) return next[index] > now[index];
  }
  return false;
}

function isUnder(url: string, prefix: string): boolean {
  try {
    return url.startsWith(prefix) && new URL(url).href === url;
  } catch {
    return false;
  }
}

export function parseFeed(text: string, updateUrl: string): UpdateRelease | null {
  let feed: unknown;
  try {
    feed = JSON.parse(text);
  } catch {
    return null;
  }
  if (!isRecord(feed)) return null;
  const version = feed.currentRelease;
  if (typeof version !== 'string' || !parseVersion(version)) return null;
  const entry = Array.isArray(feed.releases)
    ? feed.releases.find((candidate) => isRecord(candidate) && candidate.version === version)
    : null;
  const updateTo: unknown = isRecord(entry) ? entry.updateTo : null;
  if (!isRecord(updateTo)) return null;
  const { url } = updateTo;
  if (typeof url !== 'string' || !isUnder(url, `${updateUrl}/releases/`)) return null;
  return {
    version,
    name: optionalText(updateTo.name),
    notes: optionalText(updateTo.notes),
    pubDate: optionalText(updateTo.pub_date),
  };
}

export async function fetchFeedText(
  fetch: (url: string, init: RequestInit) => Promise<Response>,
  url: string,
): Promise<string> {
  const response = await fetch(url, {
    cache: 'no-store',
    signal: AbortSignal.timeout(FEED_TIMEOUT_MS),
  });
  if (!response.ok) throw new Error(`The update feed answered HTTP ${response.status}`);
  const reader = response.body?.getReader();
  if (!reader) return '';
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(value);
    size += value.byteLength;
    if (size > MAX_FEED_BYTES) {
      await reader.cancel();
      return '';
    }
  }
  return Buffer.concat(chunks).toString('utf8');
}
