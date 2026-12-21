import { Menu, type MenuItemConstructorOptions, Tray } from 'electron';

import { receiverStatusText } from '../shared/receiver-text.ts';
import type { UpdateStatus } from '../shared/update.ts';
import type { ReceiverSwitch } from './receiver-switch.ts';
import { createTrayIcon } from './tray-icon.ts';
import type { Updater } from './updates.ts';

export type AppTray = {
  menu(): Menu;
  isAlive(): boolean;
};

type UpdateActions = { checkNow(): void; reveal(): void };

const group = (label: string, click?: () => void): MenuItemConstructorOptions[] => [
  { type: 'separator' },
  click ? { id: 'updates', label, click } : { id: 'updates', label, enabled: false },
];

// The window carries the details and the restart confirmation, so the tray only checks, reports
// progress, or leads there.
function updateItem(status: UpdateStatus, actions: UpdateActions): MenuItemConstructorOptions[] {
  switch (status.state) {
    case 'disabled':
      return [];
    case 'idle':
    case 'current':
    case 'failed':
      return group('Check for Updates…', actions.checkNow);
    case 'checking':
      return group('Checking for Updates…');
    case 'available':
      return group(`Update ${status.release.version} Available…`, actions.reveal);
    case 'downloading':
      return group(`Downloading Update ${status.release.version}…`);
    case 'ready':
      return group(`Restart to Install Update ${status.release.version}…`, actions.reveal);
    case 'installing':
      return group('Installing Update…');
  }
}

export function createAppTray({
  receiver,
  updater,
  open,
  revealUpdate,
  quit,
}: {
  receiver: ReceiverSwitch;
  updater: Updater;
  open(): void;
  // Opens the window with the update banner showing, even one the user dismissed there.
  revealUpdate(): void;
  quit(): void;
}): AppTray {
  const checkNow = () => {
    open();
    void updater.check('user');
  };
  const tray = new Tray(createTrayIcon());
  tray.setToolTip('figma-drop');
  let menu: Menu;

  const rebuild = () => {
    menu = Menu.buildFromTemplate([
      { id: 'open', label: 'Open figma-drop', click: open },
      { id: 'status', label: receiverStatusText(receiver.status()), enabled: false },
      {
        id: 'receiver-on',
        label: 'Receiver on',
        type: 'checkbox',
        checked: receiver.enabled(),
        click: (item) => void receiver.setEnabled(item.checked),
      },
      ...updateItem(updater.status(), { checkNow, reveal: revealUpdate }),
      { type: 'separator' },
      { id: 'quit', label: 'Quit', click: quit },
    ]);
    tray.setContextMenu(menu);
  };
  rebuild();
  receiver.onStatus(rebuild);
  updater.onStatus(rebuild);

  return { menu: () => menu, isAlive: () => !tray.isDestroyed() };
}
