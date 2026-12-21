import type { Library } from '../shared/integration.ts';
import { type FigmaDropApi, IPC } from '../shared/ipc.ts';
import type { CommandError, RevisionId } from '../shared/library.ts';
import type { ReceiverSwitch } from './receiver-switch.ts';
import { parseRevisionId } from './revision-id.ts';
import type { Updater } from './updates.ts';

type Api = FigmaDropApi;

// Each handler takes `unknown`, because everything crossing IPC is parsed here.
export type Commands = {
  [IPC.librarySnapshot]: (source: unknown) => ReturnType<Api['library']['getSnapshot']>;
  [IPC.libraryReveal]: (revisionId: unknown) => ReturnType<Api['library']['reveal']>;
  [IPC.libraryCopyPath]: (revisionId: unknown) => ReturnType<Api['library']['copyPath']>;
  [IPC.libraryCopyToFolder]: (revisionId: unknown) => ReturnType<Api['library']['copyToFolder']>;
  [IPC.libraryTrash]: (revisionId: unknown) => ReturnType<Api['library']['trash']>;
  [IPC.receiverStatus]: Api['receiver']['getStatus'];
  [IPC.receiverSetEnabled]: (enabled: unknown) => ReturnType<Api['receiver']['setEnabled']>;
  [IPC.updateStatus]: Api['updates']['getStatus'];
  [IPC.updateCheck]: Api['updates']['check'];
  [IPC.updateDownload]: Api['updates']['download'];
  [IPC.updateInstall]: Api['updates']['install'];
};

export type DesktopActions = {
  showInFolder(path: string): void;
  copyText(text: string): void;
  // Resolves null when the user cancels.
  chooseFolder(): Promise<string | null>;
};

export function createCommands({
  library,
  receiver,
  updater,
  desktop,
}: {
  library: Library;
  receiver: ReceiverSwitch;
  updater: Updater;
  desktop: DesktopActions;
}): Commands {
  const onRevision =
    <Result>(run: (library: Library, revisionId: RevisionId) => Promise<Result>) =>
    async (value: unknown): Promise<Result | CommandError> => {
      const revisionId = parseRevisionId(value);
      if (!revisionId) return { ok: false, code: 'not-found', message: 'No such revision.' };
      return run(library, revisionId);
    };

  return {
    [IPC.librarySnapshot]: (source) => library.getSnapshot(source === 'memory' ? 'memory' : 'disk'),
    [IPC.libraryReveal]: onRevision(async (open, revisionId) => {
      const bundle = await open.bundlePath(revisionId);
      if (!bundle.ok) return bundle;
      desktop.showInFolder(bundle.path);
      return { ok: true };
    }),
    [IPC.libraryCopyPath]: onRevision(async (open, revisionId) => {
      const bundle = await open.bundlePath(revisionId);
      if (!bundle.ok) return bundle;
      desktop.copyText(bundle.path);
      return { ok: true };
    }),
    [IPC.libraryCopyToFolder]: onRevision(async (open, revisionId) => {
      const destination = await desktop.chooseFolder();
      if (destination === null) return { ok: true, status: 'cancelled' };
      const copied = await open.copyTo(revisionId, destination);
      return copied.ok ? { ok: true, status: 'copied', path: copied.path } : copied;
    }),
    [IPC.libraryTrash]: onRevision((open, revisionId) => open.trash(revisionId)),
    [IPC.receiverStatus]: async () => receiver.status(),
    [IPC.receiverSetEnabled]: async (enabled) => {
      if (typeof enabled !== 'boolean') throw new TypeError('setEnabled takes a boolean.');
      return receiver.setEnabled(enabled);
    },
    // The window can only ask. The updater decides whether its current state allows the command.
    [IPC.updateStatus]: async () => updater.status(),
    [IPC.updateCheck]: () => updater.check('user'),
    [IPC.updateDownload]: () => updater.download(),
    [IPC.updateInstall]: () => updater.install(),
  };
}
