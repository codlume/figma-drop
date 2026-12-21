import { act, render, renderHook, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vite-plus/test';
import { App } from './App.tsx';
import type { UpdateRelease, UpdateStatus } from './bridge.ts';
import {
  createSyntheticBridge,
  syntheticRelease,
  type SyntheticOptions,
} from './synthetic/createSyntheticBridge.ts';
import { useUpdates } from './useUpdates.ts';

// jsdom has no modal dialog, so this mirrors what the browser does with open state and focus.
beforeAll(() => {
  const opener = new WeakMap<HTMLDialogElement, Element | null>();
  HTMLDialogElement.prototype.showModal = function showModal() {
    opener.set(this, document.activeElement);
    this.setAttribute('open', '');
  };
  HTMLDialogElement.prototype.close = function close() {
    this.removeAttribute('open');
    const previous = opener.get(this);
    if (previous instanceof HTMLElement) previous.focus();
  };
});

afterEach(() => {
  Reflect.deleteProperty(window, 'figmaDrop');
});

function start(options: SyntheticOptions = {}) {
  const synthetic = createSyntheticBridge(options);
  Object.defineProperty(window, 'figmaDrop', { value: synthetic.bridge, configurable: true });
  render(<App />);
  return { ...synthetic, user: userEvent.setup() };
}

const banner = () => screen.findByRole('status', { name: 'Update' });
const noBanner = () => expect(screen.queryByRole('status', { name: 'Update' })).toBeNull();
const libraryShown = () => screen.findByRole('listbox', { name: 'Library' });

const release = syntheticRelease;
const failed = (origin: 'startup' | 'user', failedRelease: UpdateRelease | null): UpdateStatus => ({
  state: 'failed',
  origin,
  reason: 'network',
  message: "figma-drop couldn't reach the update server. Check your connection and try again.",
  release: failedRelease,
});

describe('quiet states', () => {
  it.each<[string, UpdateStatus]>([
    ['off', { state: 'disabled' }],
    ['idle', { state: 'idle' }],
    ['checking at startup', { state: 'checking', origin: 'startup' }],
    ['current at startup', { state: 'current', origin: 'startup', version: '0.3.0' }],
    ['failed at startup', failed('startup', null)],
  ])('shows nothing while %s', async (_label, update) => {
    start({ update });
    await libraryShown();
    noBanner();
  });
});

describe('an available update', () => {
  it('names the version and shows the notes as plain text', async () => {
    const { user } = start({ update: { state: 'available', release } });
    const shown = await banner();
    expect(shown).toHaveTextContent('figma-drop 9.9.9 is available.');

    await user.click(within(shown).getByText("What's new"));

    const notes = within(shown).getByText(/a release that exists only in this harness/);
    expect(notes.textContent).toBe(
      'Features\n\n• synthetic: a release that exists only in this harness (#1)',
    );
    expect(shown.querySelector('a, [href]')).toBeNull();
  });

  it('downloads, then asks before restarting, and Cancel installs nothing', async () => {
    const { bridge, user } = start({ update: { state: 'available', release } });
    const install = vi.spyOn(bridge.updates, 'install');
    await user.click(within(await banner()).getByRole('button', { name: 'Download' }));
    expect(screen.getByRole('main')).toHaveFocus();

    const ready = await screen.findByText('figma-drop 9.9.9 is ready to install.');
    const restart = within(ready.closest('[role=status]') as HTMLElement).getByRole('button', {
      name: 'Restart to Install…',
    });
    await user.click(restart);

    const dialog = screen.getByRole('dialog', { name: 'Restart to install figma-drop 9.9.9?' });
    expect(dialog).toHaveTextContent('The receiver stops while it restarts');
    expect(within(dialog).getByRole('button', { name: 'Cancel' })).toHaveFocus();
    await user.click(within(dialog).getByRole('button', { name: 'Cancel' }));

    expect(screen.queryByRole('dialog')).toBeNull();
    expect(restart).toHaveFocus();
    expect(install).not.toHaveBeenCalled();
  });

  it('installs only after the confirmation', async () => {
    const { bridge, user } = start({ update: { state: 'ready', release } });
    const install = vi.spyOn(bridge.updates, 'install');
    await user.click(within(await banner()).getByRole('button', { name: 'Restart to Install…' }));
    expect(install).not.toHaveBeenCalled();

    const dialog = screen.getByRole('dialog');
    await user.click(within(dialog).getByRole('button', { name: 'Restart' }));

    expect(install).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(await banner()).toHaveTextContent('Restarting figma-drop to install 9.9.9…');
  });

  it('hides on Later until main sends a status again', async () => {
    const { control, user } = start({ update: { state: 'available', release } });
    await user.click(within(await banner()).getByRole('button', { name: 'Later' }));
    noBanner();
    expect(screen.getByRole('main')).toHaveFocus();

    act(() => control.pushUpdate({ state: 'available', release }));

    expect(await banner()).toHaveTextContent('figma-drop 9.9.9 is available.');
  });
});

describe('a check the user asked for', () => {
  it('reports progress, then that this version is current', async () => {
    const { control, user } = start();
    await libraryShown();

    act(() => control.pushUpdate({ state: 'checking', origin: 'user' }));
    expect(await banner()).toHaveTextContent('Checking for updates…');
    act(() => control.pushUpdate({ state: 'current', origin: 'user', version: '0.3.0' }));
    expect(await banner()).toHaveTextContent('figma-drop 0.3.0 is up to date.');

    await user.click(within(await banner()).getByRole('button', { name: 'Dismiss' }));
    noBanner();
  });

  it('explains a failure and retries the check when no release is known', async () => {
    const { bridge, user } = start({ update: failed('user', null) });
    const check = vi.spyOn(bridge.updates, 'check');
    const download = vi.spyOn(bridge.updates, 'download');
    const shown = await banner();
    expect(shown).toHaveTextContent("figma-drop couldn't reach the update server.");

    await user.click(within(shown).getByRole('button', { name: 'Try again' }));

    expect(check).toHaveBeenCalledTimes(1);
    expect(download).not.toHaveBeenCalled();
    expect(screen.getByRole('main')).toHaveFocus();
  });

  it('retries the download when the failure knows its release', async () => {
    const { bridge, user } = start({ update: failed('user', release) });
    const check = vi.spyOn(bridge.updates, 'check');
    const download = vi.spyOn(bridge.updates, 'download');

    await user.click(within(await banner()).getByRole('button', { name: 'Try again' }));

    expect(download).toHaveBeenCalledTimes(1);
    expect(check).not.toHaveBeenCalled();
  });
});

function answeredByHand() {
  const { bridge } = createSyntheticBridge();
  const listeners = new Set<(status: UpdateStatus) => void>();
  const statusRequest = Promise.withResolvers<UpdateStatus>();
  return {
    bridge: {
      ...bridge,
      updates: {
        ...bridge.updates,
        getStatus: () => statusRequest.promise,
        onStatus: (listener: (status: UpdateStatus) => void) => {
          listeners.add(listener);
          return () => {
            listeners.delete(listener);
          };
        },
      },
    },
    listenerCount: () => listeners.size,
    push: (status: UpdateStatus) =>
      act(() => {
        for (const listener of listeners) listener(status);
      }),
    statusRequest,
  };
}

describe('useUpdates', () => {
  it('lets a pushed status beat an older getStatus reply', async () => {
    const { bridge, push, statusRequest } = answeredByHand();
    const { result } = renderHook(() => useUpdates(bridge));
    expect(result.current.status).toBeNull();

    push({ state: 'available', release });
    await act(async () => statusRequest.resolve({ state: 'idle' }));

    expect(result.current.status).toEqual({ state: 'available', release });
  });

  it('shows nothing when main never answers', async () => {
    const { bridge, statusRequest } = answeredByHand();
    const { result } = renderHook(() => useUpdates(bridge));
    await act(async () => statusRequest.reject(new Error('no reply')));
    expect(result.current.status).toBeNull();
  });

  it('stops listening after unmount', () => {
    const { bridge, listenerCount } = answeredByHand();
    const { unmount } = renderHook(() => useUpdates(bridge));
    unmount();
    expect(listenerCount()).toBe(0);
  });

  it('walks the synthetic flow from check to installing', async () => {
    const { bridge } = createSyntheticBridge();
    const { result } = renderHook(() => useUpdates(bridge));
    await waitFor(() => expect(result.current.status).toEqual({ state: 'idle' }));

    act(() => result.current.check());
    await waitFor(() => expect(result.current.status?.state).toBe('available'));
    act(() => result.current.download());
    await waitFor(() => expect(result.current.status?.state).toBe('ready'));
    act(() => result.current.install());
    await waitFor(() => expect(result.current.status?.state).toBe('installing'));
  });
});
