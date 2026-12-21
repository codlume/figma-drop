import * as stylex from '@stylexjs/stylex';
import { useState, type ReactNode } from 'react';
import type { UpdateStatus } from './bridge.ts';
import { ConfirmDialog, confirmText } from './ConfirmDialog.tsx';
import { SpinnerIcon } from './Icons.tsx';
import { color, font, space } from './tokens.stylex.ts';
import { Button, shared } from './ui.tsx';
import type { UseUpdates } from './useUpdates.ts';

type Tone = 'news' | 'progress' | 'problem';

const styles = stylex.create({
  banner: {
    display: 'flex',
    flexDirection: 'column',
    flexShrink: 0,
    fontSize: font.sizeSm,
    marginBottom: space.sm,
    paddingBlock: space.xs,
    paddingInline: space.lg,
    rowGap: space.xs,
  },
  news: { backgroundColor: `color-mix(in srgb, ${color.accent} 10%, transparent)` },
  progress: { backgroundColor: `color-mix(in srgb, ${color.text} 5%, transparent)` },
  problem: { backgroundColor: `color-mix(in srgb, ${color.warning} 12%, transparent)` },
  row: {
    alignItems: 'center',
    columnGap: space.sm,
    display: 'flex',
    justifyContent: 'space-between',
    minHeight: '28px',
  },
  text: {
    alignItems: 'center',
    columnGap: space.xs,
    display: 'flex',
    minWidth: 0,
    overflowWrap: 'anywhere',
  },
  buttons: { columnGap: space.sm, display: 'flex', flexShrink: 0 },
  summary: { color: color.textMuted, cursor: 'default', width: 'fit-content' },
  notes: {
    color: color.textMuted,
    marginBlock: space.xs,
    maxHeight: '160px',
    overflowY: 'auto',
    whiteSpace: 'pre-wrap',
  },
});

// Release notes arrive as Markdown. They render as plain text, so link targets and emphasis marks
// would only be noise.
function plainNotes(markdown: string): string {
  return markdown
    .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/(\*\*|__)(.+?)\1/g, '$2')
    .replace(/^#{1,6}\s+/gm, '')
    .replace(/^(\s*)[*-]\s+/gm, '$1• ')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

type Line = {
  readonly tone: Tone;
  readonly text: string;
  readonly busy?: boolean;
  readonly buttons?: ReactNode;
  readonly notes?: string | null;
};

/**
 * The window's view of an update. A check the user did not ask for stays quiet unless it finds an
 * update. Every button here unmounts as it is pressed, so each hands focus back first.
 */
export function UpdateBanner({
  updates,
  returnFocus,
}: {
  readonly updates: UseUpdates;
  readonly returnFocus: () => void;
}) {
  const [confirming, setConfirming] = useState(false);
  const { status } = updates;
  if (status === null || updates.dismissed) return null;

  const press = (action: () => void) => () => {
    returnFocus();
    action();
  };
  const line = lineFor(status, {
    dismiss: press(updates.dismiss),
    download: press(updates.download),
    retry: press(status.state === 'failed' && status.release ? updates.download : updates.check),
    restart: () => setConfirming(true),
  });
  if (line === null) return null;

  return (
    <>
      <div {...stylex.props(styles.banner, styles[line.tone])} role="status" aria-label="Update">
        <div {...stylex.props(styles.row)}>
          <span {...stylex.props(styles.text)}>
            {line.busy && <SpinnerIcon />}
            {line.text}
          </span>
          {line.buttons && <div {...stylex.props(styles.buttons)}>{line.buttons}</div>}
        </div>
        {line.notes && (
          <details>
            <summary {...stylex.props(styles.summary, shared.focusRing)}>What's new</summary>
            <p {...stylex.props(styles.notes, shared.selectable)}>{plainNotes(line.notes)}</p>
          </details>
        )}
      </div>
      {status.state === 'ready' && confirming && (
        <ConfirmDialog
          title={`Restart to install figma-drop ${status.release.version}?`}
          confirm={{ label: 'Restart', variant: 'primary' }}
          onCancel={() => setConfirming(false)}
          onConfirm={() => {
            setConfirming(false);
            returnFocus();
            updates.install();
          }}
        >
          <p {...stylex.props(confirmText.body)}>
            figma-drop quits, installs the update, and opens again. The receiver stops while it
            restarts, so exports sent in that moment won't arrive.
          </p>
        </ConfirmDialog>
      )}
    </>
  );
}

type Actions = {
  readonly dismiss: () => void;
  readonly download: () => void;
  readonly retry: () => void;
  readonly restart: () => void;
};

function lineFor(status: UpdateStatus, act: Actions): Line | null {
  const dismiss = (label: string) => <Button onClick={act.dismiss}>{label}</Button>;
  switch (status.state) {
    case 'disabled':
    case 'idle':
      return null;
    case 'checking':
      return status.origin === 'user'
        ? {
            tone: 'progress',
            busy: true,
            text: 'Checking for updates…',
            buttons: dismiss('Dismiss'),
          }
        : null;
    case 'current':
      return status.origin === 'user'
        ? {
            tone: 'progress',
            text: `figma-drop ${status.version} is up to date.`,
            buttons: dismiss('Dismiss'),
          }
        : null;
    case 'available':
      return {
        tone: 'news',
        text: `figma-drop ${status.release.version} is available.`,
        notes: status.release.notes,
        buttons: (
          <>
            {dismiss('Later')}
            <Button variant="primary" onClick={act.download}>
              Download
            </Button>
          </>
        ),
      };
    case 'downloading':
      return {
        tone: 'progress',
        busy: true,
        text: `Downloading figma-drop ${status.release.version}…`,
      };
    case 'ready':
      return {
        tone: 'news',
        text: `figma-drop ${status.release.version} is ready to install.`,
        buttons: (
          <>
            {dismiss('Later')}
            <Button variant="primary" onClick={act.restart}>
              Restart to Install…
            </Button>
          </>
        ),
      };
    case 'installing':
      return {
        tone: 'progress',
        busy: true,
        text: `Restarting figma-drop to install ${status.release.version}…`,
      };
    case 'failed':
      return status.origin === 'user'
        ? {
            tone: 'problem',
            text: status.message,
            buttons: (
              <>
                {dismiss('Dismiss')}
                <Button onClick={act.retry}>Try again</Button>
              </>
            ),
          }
        : null;
  }
}
