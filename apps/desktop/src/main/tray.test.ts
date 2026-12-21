import { chmod, mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import * as NodePath from 'node:path';

import { beforeEach, describe, expect, it, vi } from 'vite-plus/test';

import type { ReceiverController } from '../shared/integration.ts';
import type { UpdateRelease, UpdateStatus } from '../shared/update.ts';
import { createReceiverSwitch } from './receiver-switch.ts';
import { createAppTray } from './tray.ts';
import type { Updater } from './updates.ts';

type Item = {
  id?: string;
  label?: string;
  type?: string;
  checked?: boolean;
  enabled?: boolean;
  click?(item: Item): void;
};

// Labelled fakes: they stand in for Electron's menu bar objects, which cannot run under Node.
vi.mock('electron', () => ({
  Menu: { buildFromTemplate: (template: Item[]) => ({ items: template }) },
  Tray: class {
    setToolTip() {}
    setContextMenu() {}
    isDestroyed = () => false;
  },
}));
vi.mock('./tray-icon.ts', () => ({ createTrayIcon: () => ({}) }));

let settingsDir: string;

const idleController: ReceiverController = {
  start: async () => {},
  stop: async () => {},
  status: () => ({ state: 'off' }),
  onStatus: () => () => {},
};

// Labelled fake: it stands in for the updater, whose own tests cover how it moves between states.
function fakeUpdater(initial: UpdateStatus) {
  let status = initial;
  const listeners = new Set<(status: UpdateStatus) => void>();
  const updater = {
    status: () => status,
    onStatus(listener: (status: UpdateStatus) => void) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    check: vi.fn(async () => status),
    download: vi.fn(async () => status),
    install: vi.fn(async () => status),
  } satisfies Updater;
  const publish = (next: UpdateStatus) => {
    status = next;
    for (const listener of listeners) listener(next);
  };
  return { updater, publish };
}

const openTray = async ({
  controller = idleController,
  update = { state: 'idle' },
}: { controller?: ReceiverController; update?: UpdateStatus } = {}) => {
  const receiver = await createReceiverSwitch({
    settingsPath: NodePath.join(settingsDir, 'settings.json'),
    controller,
  });
  const { updater, publish } = fakeUpdater(update);
  const open = vi.fn();
  const revealUpdate = vi.fn();
  const tray = createAppTray({ receiver, updater, open, revealUpdate, quit: () => {} });
  const items = () => tray.menu().items as unknown as Item[];
  const item = (id: string) => {
    const found = items().find((candidate) => candidate.id === id);
    if (!found) throw new Error(`no ${id} item`);
    return found;
  };
  return { receiver, item, items, updater, publish, open, revealUpdate };
};

beforeEach(async () => {
  settingsDir = await mkdtemp(NodePath.join(tmpdir(), 'tray-'));
  vi.spyOn(console, 'error').mockImplementation(() => {});
});

describe('receiver items', () => {
  it('puts the checkbox back and says so when the setting cannot be saved', async () => {
    const { receiver, item } = await openTray();
    await chmod(settingsDir, 0o500);
    const seen = new Promise((resolve) => receiver.onStatus(resolve));
    const checkbox = item('receiver-on');
    checkbox.click?.({ ...checkbox, checked: false });
    await seen;
    await chmod(settingsDir, 0o700);
    expect(item('receiver-on').checked).toBe(true);
    expect(item('status').label).toMatch(/^Receiver problem: .*could not be saved/);
  });

  it('keeps the checkbox on and shows the cause when the receiver cannot start', async () => {
    const { receiver, item } = await openTray({
      controller: {
        start: () => Promise.reject(new Error('refused')),
        stop: async () => {},
        status: () => ({ state: 'off' }),
        onStatus: () => () => {},
      },
    });
    await receiver.setEnabled(true);
    expect(item('receiver-on').checked).toBe(true);
    expect(item('status').label).toMatch(/^Receiver problem: .*refused/);
  });
});

const RELEASE: UpdateRelease = { version: '0.4.0', name: null, notes: null, pubDate: null };

describe('update item', () => {
  it('is absent when updates are off', async () => {
    const { items } = await openTray({ update: { state: 'disabled' } });
    expect(items().map(({ id, type }) => id ?? type)).toEqual([
      'open',
      'status',
      'receiver-on',
      'separator',
      'quit',
    ]);
  });

  it('sits in its own group above Quit', async () => {
    const { items } = await openTray();
    expect(items().map(({ id, type }) => id ?? type)).toEqual([
      'open',
      'status',
      'receiver-on',
      'separator',
      'updates',
      'separator',
      'quit',
    ]);
  });

  it.each<[UpdateStatus, string, boolean]>([
    [{ state: 'idle' }, 'Check for Updates…', true],
    [{ state: 'current', origin: 'user', version: '0.3.0' }, 'Check for Updates…', true],
    [
      { state: 'failed', origin: 'startup', reason: 'network', message: 'x', release: null },
      'Check for Updates…',
      true,
    ],
    [{ state: 'checking', origin: 'startup' }, 'Checking for Updates…', false],
    [{ state: 'available', release: RELEASE }, 'Update 0.4.0 Available…', true],
    [{ state: 'downloading', release: RELEASE }, 'Downloading Update 0.4.0…', false],
    [{ state: 'ready', release: RELEASE }, 'Restart to Install Update 0.4.0…', true],
    [{ state: 'installing', release: RELEASE }, 'Installing Update…', false],
  ])('shows %j as %s', async (update, label, enabled) => {
    const { item } = await openTray({ update });
    const { label: shown, enabled: clickable = true } = item('updates');
    expect({ shown, clickable }).toEqual({ shown: label, clickable: enabled });
  });

  it('opens the window and checks as the user', async () => {
    const { item, open, updater } = await openTray();
    item('updates').click?.(item('updates'));
    expect(open).toHaveBeenCalledTimes(1);
    expect(updater.check).toHaveBeenCalledWith('user');
  });

  it.each<[UpdateStatus]>([
    [{ state: 'available', release: RELEASE }],
    [{ state: 'ready', release: RELEASE }],
  ])('leads to the window for %j, without downloading or installing', async (update) => {
    const { item, revealUpdate, updater } = await openTray({ update });
    item('updates').click?.(item('updates'));
    expect(revealUpdate).toHaveBeenCalledTimes(1);
    expect(updater.download).not.toHaveBeenCalled();
    expect(updater.install).not.toHaveBeenCalled();
  });

  it('follows the updater', async () => {
    const { item, publish } = await openTray();
    publish({ state: 'checking', origin: 'user' });
    expect(item('updates').label).toBe('Checking for Updates…');
    publish({ state: 'available', release: RELEASE });
    expect(item('updates').label).toBe('Update 0.4.0 Available…');
  });
});
