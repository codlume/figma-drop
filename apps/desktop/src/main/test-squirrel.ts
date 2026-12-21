import { createHash } from 'node:crypto';
import { EventEmitter } from 'node:events';

import { isNewer } from './update-source.ts';
import type { Squirrel } from './updates.ts';

type MockFeed = {
  currentRelease: string;
  releases: { version: string; updateTo: { url: string; sha256: string; size: number } }[];
};

// Test mode only, which a packaged app never enters. Squirrel.Mac must never run on the development
// Electron binary, so this stands in for it: it downloads the zip the feed names and checks its size
// and SHA-256, but installs nothing. `quitAndInstall` quits through the app's real quit path.
export function createTestSquirrel({
  currentVersion,
  quit,
}: {
  currentVersion: string;
  quit(): void;
}): Squirrel {
  const events = new EventEmitter();
  let feedUrl: string | null = null;

  async function download() {
    if (feedUrl === null) throw new Error('checkForUpdates ran before setFeedURL');
    const feed = (await (await fetch(feedUrl, { cache: 'no-store' })).json()) as MockFeed;
    if (!isNewer(feed.currentRelease, currentVersion)) {
      events.emit('update-not-available');
      return;
    }
    const entry = feed.releases.find(({ version }) => version === feed.currentRelease);
    if (!entry) throw new Error(`The feed has no ${feed.currentRelease} entry`);
    const response = await fetch(entry.updateTo.url);
    if (!response.ok) throw new Error(`The update zip answered HTTP ${response.status}`);
    const zip = Buffer.from(await response.arrayBuffer());
    const sha256 = createHash('sha256').update(zip).digest('hex');
    if (zip.byteLength !== entry.updateTo.size || sha256 !== entry.updateTo.sha256) {
      throw new Error('The update zip does not match the size and SHA-256 in the feed');
    }
    events.emit('update-downloaded');
  }

  return {
    on(event: string, listener: (error: Error) => void) {
      events.on(event, listener);
    },
    setFeedURL({ url }) {
      feedUrl = url;
    },
    checkForUpdates() {
      download().catch((error: unknown) => events.emit('error', error));
    },
    quitAndInstall: quit,
  };
}
