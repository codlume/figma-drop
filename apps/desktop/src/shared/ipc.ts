import type {
  CommandResult,
  CopyToFolderResult,
  FocusTarget,
  LibrarySnapshot,
  RevisionId,
  SnapshotSource,
} from './library';
import type { ReceiverStatus } from './receiver';
import type { UpdateStatus } from './update';

export type Unsubscribe = () => void;

// The whole renderer surface, exposed frozen as `window.figmaDrop`.
export interface FigmaDropApi {
  library: {
    getSnapshot(source: SnapshotSource): Promise<LibrarySnapshot>;
    onChanged(listener: () => void): Unsubscribe;
    reveal(revisionId: RevisionId): Promise<CommandResult>;
    copyPath(revisionId: RevisionId): Promise<CommandResult>;
    copyToFolder(revisionId: RevisionId): Promise<CopyToFolderResult>;
    trash(revisionId: RevisionId): Promise<CommandResult>;
  };
  receiver: {
    getStatus(): Promise<ReceiverStatus>;
    onStatus(listener: (status: ReceiverStatus) => void): Unsubscribe;
    setEnabled(enabled: boolean): Promise<ReceiverStatus>;
  };
  // Commands return the status once main has acted. Every change also arrives through `onStatus`.
  updates: {
    getStatus(): Promise<UpdateStatus>;
    onStatus(listener: (status: UpdateStatus) => void): Unsubscribe;
    check(): Promise<UpdateStatus>;
    download(): Promise<UpdateStatus>;
    install(): Promise<UpdateStatus>;
  };
  app: {
    onFocusExport(listener: (target: FocusTarget) => void): Unsubscribe;
  };
}

declare global {
  interface Window {
    figmaDrop: FigmaDropApi;
  }
}

export const IPC = {
  librarySnapshot: 'library:snapshot',
  libraryChanged: 'library:changed',
  libraryReveal: 'library:reveal',
  libraryCopyPath: 'library:copy-path',
  libraryCopyToFolder: 'library:copy-to-folder',
  libraryTrash: 'library:trash',
  receiverStatus: 'receiver:status',
  receiverStatusChanged: 'receiver:status-changed',
  receiverSetEnabled: 'receiver:set-enabled',
  updateStatus: 'update:status',
  updateStatusChanged: 'update:status-changed',
  updateCheck: 'update:check',
  updateDownload: 'update:download',
  updateInstall: 'update:install',
  appFocusExport: 'app:focus-export',
} as const;
