import { EventEmitter } from 'node:events';

import { beforeEach, describe, expect, it, vi } from 'vite-plus/test';

import type { UpdateStatus } from '../shared/update.ts';
import type { UpdateConfig } from './update-source.ts';
import { createUpdater, type Squirrel, type UpdaterDeps } from './updates.ts';

const UPDATE_URL = 'https://downloads.example.test';
const CONFIG: UpdateConfig = {
  updateUrl: UPDATE_URL,
  feedUrl: `${UPDATE_URL}/channels/stable/mac-arm64/releases.json`,
};
const BUNDLE = '/Applications/figma-drop.app';

const zipUrl = (version: string) =>
  `${UPDATE_URL}/releases/${version}/mac-arm64/figma-drop-${version}-mac-arm64.zip`;

function feed(version: string) {
  return JSON.stringify({
    currentRelease: version,
    releases: [
      {
        version,
        updateTo: {
          version,
          name: `figma-drop ${version}`,
          notes: `Notes for ${version}`,
          pub_date: '2026-12-01T10:00:00.000Z',
          url: zipUrl(version),
          sha256: 'a'.repeat(64),
          size: 123,
        },
      },
    ],
  });
}

const RELEASE = {
  version: '0.4.0',
  name: 'figma-drop 0.4.0',
  notes: 'Notes for 0.4.0',
  pubDate: '2026-12-01T10:00:00.000Z',
};

// Labelled fake: it stands in for Electron's autoUpdater, which cannot run under Node.
function fakeSquirrel() {
  const events = new EventEmitter();
  const squirrel = {
    setFeedURL: vi.fn(),
    checkForUpdates: vi.fn(),
    quitAndInstall: vi.fn(),
    on: vi.fn((event: string, listener: () => void) => events.on(event, listener)),
  };
  const fail = (code?: number, domain?: string) =>
    events.emit('error', Object.assign(new Error('Squirrel failed'), { code, domain }));
  return {
    squirrel: squirrel satisfies Squirrel,
    emit: (event: string) => events.emit(event),
    fail,
  };
}

function setup(overrides: Partial<UpdaterDeps> = {}) {
  const fake = fakeSquirrel();
  const deps: UpdaterDeps = {
    config: CONFIG,
    currentVersion: '0.3.0',
    fetchFeed: vi.fn(async () => feed('0.4.0')),
    squirrel: fake.squirrel,
    appBundlePath: BUNDLE,
    writeError: vi.fn(async () => null),
    beforeInstall: vi.fn(async () => {}),
    ...overrides,
  };
  const updater = createUpdater(deps);
  const seen: UpdateStatus[] = [];
  updater.onStatus((status) => seen.push(status));
  // Resolves on the next status in `state`, the signal an asynchronous Squirrel event gives.
  const reaches = (state: UpdateStatus['state']) =>
    new Promise<UpdateStatus>((resolve) => {
      const off = updater.onStatus((status) => {
        if (status.state !== state) return;
        off();
        resolve(status);
      });
    });
  return { updater, deps, seen, reaches, ...fake };
}

async function ready() {
  const context = setup();
  await context.updater.check('startup');
  await context.updater.download();
  context.emit('update-downloaded');
  expect(context.updater.status()).toEqual({ state: 'ready', release: RELEASE });
  return context;
}

beforeEach(() => {
  vi.spyOn(console, 'error').mockImplementation(() => {});
});

describe('when updates are off', () => {
  it.each([
    ['there is no config', { config: null }],
    ['the app version is not X.Y.Z', { currentVersion: '0.4.0-beta.1' }],
  ])('stays disabled when %s, and never touches Squirrel', async (_label, overrides) => {
    const { updater, squirrel, deps } = setup(overrides);
    expect(updater.status()).toEqual({ state: 'disabled' });
    expect(await updater.check('user')).toEqual({ state: 'disabled' });
    expect(await updater.download()).toEqual({ state: 'disabled' });
    expect(await updater.install()).toEqual({ state: 'disabled' });
    expect(deps.fetchFeed).not.toHaveBeenCalled();
    expect(squirrel.on).not.toHaveBeenCalled();
    expect(squirrel.setFeedURL).not.toHaveBeenCalled();
  });
});

describe('check', () => {
  it('starts idle and reads the feed this build names', async () => {
    const { updater, deps } = setup();
    expect(updater.status()).toEqual({ state: 'idle' });
    await updater.check('user');
    expect(deps.fetchFeed).toHaveBeenCalledWith(CONFIG.feedUrl);
  });

  it('finds a newer release and downloads nothing', async () => {
    const { updater, squirrel, seen } = setup();
    expect(await updater.check('startup')).toEqual({ state: 'available', release: RELEASE });
    expect(seen).toEqual([
      { state: 'checking', origin: 'startup' },
      { state: 'available', release: RELEASE },
    ]);
    expect(squirrel.setFeedURL).not.toHaveBeenCalled();
    expect(squirrel.checkForUpdates).not.toHaveBeenCalled();
  });

  it.each([
    ['the same', '0.3.0'],
    ['an older', '0.2.9'],
  ])('reports this version as current when the feed names %s one', async (_label, version) => {
    const { updater } = setup({ fetchFeed: async () => feed(version) });
    expect(await updater.check('user')).toEqual({
      state: 'current',
      origin: 'user',
      version: '0.3.0',
    });
  });

  it('compares versions as numbers', async () => {
    const { updater } = setup({ currentVersion: '0.9.0', fetchFeed: async () => feed('0.10.0') });
    expect(await updater.check('user')).toMatchObject({ state: 'available' });
  });

  it('fails as a network problem when the feed cannot be fetched, keeping the origin', async () => {
    const { updater } = setup({ fetchFeed: () => Promise.reject(new Error('HTTP 500')) });
    expect(await updater.check('startup')).toEqual({
      state: 'failed',
      origin: 'startup',
      reason: 'network',
      message: expect.stringMatching(/couldn't reach the update server/),
      release: null,
    });
  });

  it('fails as a feed problem when the feed cannot be read', async () => {
    const { updater } = setup({ fetchFeed: async () => '<html>not a feed</html>' });
    expect(await updater.check('user')).toMatchObject({
      state: 'failed',
      origin: 'user',
      reason: 'feed',
      release: null,
    });
  });

  it('ignores a second check while one runs', async () => {
    const answer = Promise.withResolvers<string>();
    const { updater, deps } = setup({ fetchFeed: vi.fn(() => answer.promise) });
    const first = updater.check('startup');
    expect(await updater.check('user')).toEqual({ state: 'checking', origin: 'startup' });
    answer.resolve(feed('0.4.0'));
    expect(await first).toMatchObject({ state: 'available' });
    expect(deps.fetchFeed).toHaveBeenCalledTimes(1);
  });

  it('checks again from current and from failed', async () => {
    const fetchFeed = vi
      .fn<(url: string) => Promise<string>>()
      .mockRejectedValueOnce(new Error('offline'))
      .mockResolvedValueOnce(feed('0.3.0'))
      .mockResolvedValueOnce(feed('0.4.0'));
    const { updater } = setup({ fetchFeed });
    expect(await updater.check('startup')).toMatchObject({ state: 'failed' });
    expect(await updater.check('user')).toMatchObject({ state: 'current' });
    expect(await updater.check('user')).toMatchObject({ state: 'available' });
  });

  it('does not check over a found update', async () => {
    const { updater, deps } = setup();
    await updater.check('startup');
    expect(await updater.check('user')).toEqual({ state: 'available', release: RELEASE });
    expect(deps.fetchFeed).toHaveBeenCalledTimes(1);
  });
});

describe('download', () => {
  it('does nothing before an update is found', async () => {
    const { updater, squirrel } = setup();
    expect(await updater.download()).toEqual({ state: 'idle' });
    expect(squirrel.checkForUpdates).not.toHaveBeenCalled();
  });

  it('hands the feed to Squirrel and is ready once Squirrel has the update', async () => {
    const { updater, squirrel, emit } = setup();
    await updater.check('startup');
    expect(await updater.download()).toEqual({ state: 'downloading', release: RELEASE });
    expect(squirrel.setFeedURL).toHaveBeenCalledWith({ url: CONFIG.feedUrl, serverType: 'json' });
    expect(squirrel.checkForUpdates).toHaveBeenCalledTimes(1);
    emit('update-downloaded');
    expect(updater.status()).toEqual({ state: 'ready', release: RELEASE });
  });

  it('reports current when Squirrel finds nothing newer', async () => {
    const { updater, emit } = setup();
    await updater.check('startup');
    await updater.download();
    emit('update-not-available');
    expect(updater.status()).toEqual({ state: 'current', origin: 'user', version: '0.3.0' });
  });

  it('refuses a translocated app before Squirrel starts', async () => {
    const { updater, squirrel } = setup({
      appBundlePath: '/private/var/folders/x/T/AppTranslocation/1234/d/figma-drop.app',
    });
    await updater.check('startup');
    expect(await updater.download()).toMatchObject({
      state: 'failed',
      origin: 'user',
      reason: 'translocated',
      release: RELEASE,
    });
    expect(squirrel.checkForUpdates).not.toHaveBeenCalled();
  });

  it('refuses an app on a read-only volume before Squirrel starts', async () => {
    const { updater, squirrel } = setup({ writeError: async () => 'EROFS' });
    await updater.check('startup');
    expect(await updater.download()).toMatchObject({ reason: 'read-only-volume' });
    expect(squirrel.checkForUpdates).not.toHaveBeenCalled();
  });

  it('lets Squirrel try an app the user cannot write to, since it asks for an admin', async () => {
    const { updater, squirrel } = setup({ writeError: async () => 'EACCES' });
    await updater.check('startup');
    expect(await updater.download()).toMatchObject({ state: 'downloading' });
    expect(squirrel.checkForUpdates).toHaveBeenCalledTimes(1);
  });

  it.each([
    ["Squirrel's read-only volume code", 8, 'SQRLUpdaterErrorDomain', null, 'read-only-volume'],
    ['an unwritable folder', 1, 'SQRLUpdaterErrorDomain', 'EACCES', 'not-writable'],
    ['code 8 from another domain', 8, 'NSURLErrorDomain', null, 'download'],
    ['any other error', undefined, undefined, null, 'download'],
  ])('maps %s to %s', async (_label, code, domain, parentError, reason) => {
    const writeError = vi.fn(async (path: string) =>
      path === '/Applications' ? parentError : null,
    );
    const { updater, fail, reaches } = setup({ writeError });
    await updater.check('startup');
    await updater.download();
    const failed = reaches('failed');
    fail(code, domain);
    expect(await failed).toMatchObject({ origin: 'user', reason, release: RELEASE });
  });

  it('fails as a download problem when Squirrel will not take the feed', async () => {
    const { updater, squirrel } = setup();
    squirrel.setFeedURL.mockImplementation(() => {
      throw new Error('Could not get code signature for running application');
    });
    await updater.check('startup');
    expect(await updater.download()).toMatchObject({ state: 'failed', reason: 'download' });
  });

  it('tries the known release again after a failure', async () => {
    const { updater, squirrel, fail, reaches, emit } = setup();
    await updater.check('startup');
    await updater.download();
    const failed = reaches('failed');
    fail();
    await failed;
    expect(await updater.download()).toEqual({ state: 'downloading', release: RELEASE });
    expect(squirrel.checkForUpdates).toHaveBeenCalledTimes(2);
    emit('update-downloaded');
    expect(updater.status()).toMatchObject({ state: 'ready' });
  });

  it('cannot download after a failed check, which knows no release', async () => {
    const { updater, squirrel } = setup({ fetchFeed: () => Promise.reject(new Error('offline')) });
    await updater.check('user');
    expect(await updater.download()).toMatchObject({ state: 'failed', reason: 'network' });
    expect(squirrel.checkForUpdates).not.toHaveBeenCalled();
  });

  it('ignores Squirrel events that arrive outside a download', async () => {
    const { updater, emit, seen } = setup();
    await updater.check('startup');
    emit('update-downloaded');
    emit('update-not-available');
    expect(updater.status()).toEqual({ state: 'available', release: RELEASE });
    expect(seen.map(({ state }) => state)).toEqual(['checking', 'available']);
  });
});

describe('install', () => {
  it('does nothing until the update is ready', async () => {
    const { updater, squirrel, deps } = setup();
    await updater.check('startup');
    expect(await updater.install()).toEqual({ state: 'available', release: RELEASE });
    expect(deps.beforeInstall).not.toHaveBeenCalled();
    expect(squirrel.quitAndInstall).not.toHaveBeenCalled();
  });

  it('stops the receiver before Squirrel quits to install', async () => {
    const { updater, squirrel, deps } = await ready();
    const stopped = Promise.withResolvers<void>();
    vi.mocked(deps.beforeInstall).mockReturnValue(stopped.promise);

    const installing = updater.install();
    expect(updater.status()).toEqual({ state: 'installing', release: RELEASE });
    await Promise.resolve();
    expect(squirrel.quitAndInstall).not.toHaveBeenCalled();

    stopped.resolve();
    await installing;
    expect(squirrel.quitAndInstall).toHaveBeenCalledTimes(1);
  });

  it('installs once when asked twice', async () => {
    const { updater, squirrel, deps } = await ready();
    await Promise.all([updater.install(), updater.install()]);
    expect(deps.beforeInstall).toHaveBeenCalledTimes(1);
    expect(squirrel.quitAndInstall).toHaveBeenCalledTimes(1);
  });

  it('says to quit and reopen when Squirrel fails to install, whatever the error', async () => {
    const { updater, fail, reaches } = await ready();
    await updater.install();
    const failed = reaches('failed');
    fail(8, 'SQRLUpdaterErrorDomain');
    expect(await failed).toEqual({
      state: 'failed',
      origin: 'user',
      reason: 'install',
      message: expect.stringMatching(/Quit figma-drop and open it again/),
      release: RELEASE,
    });
  });

  it('fails the same way when quitAndInstall throws', async () => {
    const { updater, squirrel } = await ready();
    squirrel.quitAndInstall.mockImplementation(() => {
      throw new Error('No update available');
    });
    expect(await updater.install()).toMatchObject({ state: 'failed', reason: 'install' });
  });
});

describe('onStatus', () => {
  it('stops telling a listener after it unsubscribes', async () => {
    const { updater } = setup();
    const listener = vi.fn();
    updater.onStatus(listener)();
    await updater.check('user');
    expect(listener).not.toHaveBeenCalled();
  });
});
