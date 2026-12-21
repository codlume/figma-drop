import * as NodePath from 'node:path';

import type { Unsubscribe } from '../shared/ipc.ts';
import type { UpdateFailure, UpdateOrigin, UpdateRelease, UpdateStatus } from '../shared/update.ts';
import { isNewer, parseFeed, parseVersion, type UpdateConfig } from './update-source.ts';

// The slice of Electron's `autoUpdater` this module drives. Squirrel.Mac downloads the zip itself,
// checks it against this app's code signature, and installs it as the app quits.
export type Squirrel = {
  setFeedURL(options: { url: string; serverType: 'json' }): void;
  checkForUpdates(): void;
  quitAndInstall(): void;
  on(event: 'update-downloaded', listener: () => void): unknown;
  on(event: 'update-not-available', listener: () => void): unknown;
  on(event: 'error', listener: (error: Error) => void): unknown;
};

export type UpdaterDeps = {
  // Null turns updates off.
  config: UpdateConfig | null;
  currentVersion: string;
  // Resolves the feed body, and rejects when the server cannot be reached or answers an error.
  fetchFeed(url: string): Promise<string>;
  squirrel: Squirrel;
  appBundlePath: string;
  // Resolves the errno code a write to `path` would fail with, or null when it is writable.
  writeError(path: string): Promise<string | null>;
  // Stops the receiver so its port is free before the app quits to install. Never rejects.
  beforeInstall(): Promise<void>;
};

// Each command is a no-op that returns the current status when the current state does not accept it.
export type Updater = {
  status(): UpdateStatus;
  onStatus(listener: (status: UpdateStatus) => void): Unsubscribe;
  // Reads the feed only. It never downloads.
  check(origin: UpdateOrigin): Promise<UpdateStatus>;
  download(): Promise<UpdateStatus>;
  install(): Promise<UpdateStatus>;
};

type UpdateEvent =
  | { type: 'check'; origin: UpdateOrigin }
  | { type: 'checked'; newer: UpdateRelease | null }
  | { type: 'download' }
  | { type: 'downloaded' }
  | { type: 'not-available' }
  | { type: 'install' }
  | { type: 'fail'; reason: UpdateFailure };

const SQUIRREL_ERROR_DOMAIN = 'SQRLUpdaterErrorDomain';
const SQUIRREL_READ_ONLY_VOLUME = 8;

export const FAILURE_MESSAGES: Record<UpdateFailure, string> = {
  'read-only-volume':
    'figma-drop is running from a read-only disk, such as its disk image. Drag it to Applications, open it from there, and try again.',
  translocated:
    'macOS is running figma-drop from a temporary copy. Move it to Applications in Finder, open it from there, and try again.',
  'not-writable':
    "figma-drop can't replace itself in the folder it's in. Move it to Applications, or ask an administrator to install the update.",
  network: "figma-drop couldn't reach the update server. Check your connection and try again.",
  feed: "The update server sent an answer figma-drop couldn't read. Try again later.",
  download: "figma-drop couldn't download the update. Try again later.",
  install:
    "figma-drop couldn't install the update, and the receiver has stopped. Quit figma-drop and open it again.",
};

function transition(status: UpdateStatus, event: UpdateEvent, version: string): UpdateStatus {
  switch (event.type) {
    case 'check':
      return status.state === 'idle' || status.state === 'current' || status.state === 'failed'
        ? { state: 'checking', origin: event.origin }
        : status;
    case 'checked':
      if (status.state !== 'checking') return status;
      return event.newer
        ? { state: 'available', release: event.newer }
        : { state: 'current', origin: status.origin, version };
    case 'download': {
      const release =
        status.state === 'available' || status.state === 'failed' ? status.release : null;
      return release ? { state: 'downloading', release } : status;
    }
    case 'downloaded':
      return status.state === 'downloading' ? { state: 'ready', release: status.release } : status;
    case 'not-available':
      return status.state === 'downloading'
        ? { state: 'current', origin: 'user', version }
        : status;
    case 'install':
      return status.state === 'ready' ? { state: 'installing', release: status.release } : status;
    case 'fail': {
      const failed = (origin: UpdateOrigin, release: UpdateRelease | null): UpdateStatus => ({
        state: 'failed',
        origin,
        reason: event.reason,
        message: FAILURE_MESSAGES[event.reason],
        release,
      });
      if (status.state === 'checking') return failed(status.origin, null);
      if (status.state === 'downloading' || status.state === 'installing') {
        return failed('user', status.release);
      }
      return status;
    }
  }
}

const DISABLED: UpdateStatus = { state: 'disabled' };

const disabledUpdater: Updater = {
  status: () => DISABLED,
  onStatus: () => () => {},
  check: async () => DISABLED,
  download: async () => DISABLED,
  install: async () => DISABLED,
};

type SquirrelError = Error & { code?: unknown; domain?: unknown };

export function createUpdater(deps: UpdaterDeps): Updater {
  const { config, currentVersion, squirrel } = deps;
  if (config === null || parseVersion(currentVersion) === null) return disabledUpdater;

  let status: UpdateStatus = { state: 'idle' };
  const listeners = new Set<(status: UpdateStatus) => void>();

  // Returns whether the event moved the machine. A command runs its effects only when it did.
  const apply = (event: UpdateEvent): boolean => {
    const next = transition(status, event, currentVersion);
    if (next === status) return false;
    status = next;
    for (const listener of listeners) listener(next);
    return true;
  };

  // Squirrel launches a privileged installer for a folder the user cannot write to, so an unwritable
  // folder is the cause only once Squirrel has actually failed.
  const failureOf = async (error: SquirrelError): Promise<UpdateFailure> => {
    if (status.state === 'installing') return 'install';
    if (error.domain === SQUIRREL_ERROR_DOMAIN && error.code === SQUIRREL_READ_ONLY_VOLUME) {
      return 'read-only-volume';
    }
    const parentError = await deps.writeError(NodePath.dirname(deps.appBundlePath));
    return parentError === null ? 'download' : 'not-writable';
  };

  // Checked before Squirrel starts, because Squirrel's own errors for these are vague or late.
  const locationProblem = async (): Promise<UpdateFailure | null> => {
    if (deps.appBundlePath.includes('/AppTranslocation/')) return 'translocated';
    return (await deps.writeError(deps.appBundlePath)) === 'EROFS' ? 'read-only-volume' : null;
  };

  squirrel.on('update-downloaded', () => apply({ type: 'downloaded' }));
  squirrel.on('update-not-available', () => apply({ type: 'not-available' }));
  squirrel.on('error', (error: SquirrelError) => {
    console.error('The update failed', error);
    const during = status;
    void failureOf(error).then((reason) => {
      if (status === during) apply({ type: 'fail', reason });
    });
  });

  return {
    status: () => status,
    onStatus(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    async check(origin) {
      if (!apply({ type: 'check', origin })) return status;
      let text: string;
      try {
        text = await deps.fetchFeed(config.feedUrl);
      } catch (error) {
        console.error('Could not read the update feed', error);
        apply({ type: 'fail', reason: 'network' });
        return status;
      }
      const release = parseFeed(text, config.updateUrl);
      apply(
        release
          ? { type: 'checked', newer: isNewer(release.version, currentVersion) ? release : null }
          : { type: 'fail', reason: 'feed' },
      );
      return status;
    },
    async download() {
      if (!apply({ type: 'download' })) return status;
      const downloading = status;
      const problem = await locationProblem();
      if (status !== downloading) return status;
      if (problem) {
        apply({ type: 'fail', reason: problem });
        return status;
      }
      try {
        squirrel.setFeedURL({ url: config.feedUrl, serverType: 'json' });
        squirrel.checkForUpdates();
      } catch (error) {
        console.error('Could not start the update download', error);
        apply({ type: 'fail', reason: 'download' });
      }
      return status;
    },
    async install() {
      if (!apply({ type: 'install' })) return status;
      await deps.beforeInstall();
      try {
        squirrel.quitAndInstall();
      } catch (error) {
        console.error('Could not install the update', error);
        apply({ type: 'fail', reason: 'install' });
      }
      return status;
    },
  };
}
