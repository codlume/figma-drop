import * as stylex from '@stylexjs/stylex';
import { useState, type ReactNode } from 'react';
import type { UpdateStatus } from './bridge.ts';
import { ConfirmDialog, confirmText } from './ConfirmDialog.tsx';
import { SpinnerIcon } from './Icons.tsx';
import { color, elevation, leading, radius, space, text } from './tokens.stylex.ts';
import { Button, shared } from './ui.tsx';
import type { UseUpdates } from './useUpdates.ts';

// Voice's notice cards, adapted under MIT, see THIRD_PARTY_NOTICES.md. App reuses them for its
// own refresh notice.
export const notice = stylex.create({
  card: {
    borderRadius: radius.large,
    borderStyle: 'solid',
    borderWidth: '1px',
    color: color.foreground,
    display: 'flex',
    flexDirection: 'column',
    flexShrink: 0,
    fontSize: text.sm,
    lineHeight: leading.sm,
    marginInline: space.md,
    marginTop: space.md,
    paddingBlock: space.sm,
    paddingInline: space.base,
    rowGap: space.xxs,
  },
  neutral: {
    backgroundColor: color.card,
    borderColor: `color-mix(in srgb, ${color.border} 60%, transparent)`,
    boxShadow: elevation.xs,
  },
  warning: {
    backgroundColor: color.warningSurface,
    borderColor: `color-mix(in srgb, ${color.warning} 32%, transparent)`,
  },
  error: {
    backgroundColor: color.errorSurface,
    borderColor: `color-mix(in srgb, ${color.error} 24%, transparent)`,
    color: color.errorForeground,
  },
  row: {
    alignItems: 'center',
    columnGap: space.md,
    display: 'flex',
    justifyContent: 'space-between',
    minHeight: '32px',
  },
  text: {
    alignItems: 'center',
    columnGap: space.sm,
    display: 'flex',
    flexGrow: 1,
    margin: 0,
    minWidth: 0,
    overflowWrap: 'anywhere',
  },
  buttons: { columnGap: space.sm, display: 'flex', flexShrink: 0 },
});

type Tone = 'neutral' | 'warning' | 'error';

const styles = stylex.create({
  summary: {
    color: color.mutedForeground,
    cursor: 'default',
    fontSize: text.xs,
    lineHeight: leading.xs,
    width: 'fit-content',
  },
  notes: {
    color: color.mutedForeground,
    fontSize: text.xs,
    lineHeight: leading.xs,
    marginBlock: space.xxs,
    maxHeight: '160px',
    overflowY: 'auto',
    whiteSpace: 'pre-wrap',
  },
});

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

  const focusingFirst = (action: () => void) => () => {
    returnFocus();
    action();
  };
  const line = lineFor(status, {
    dismiss: focusingFirst(updates.dismiss),
    download: focusingFirst(updates.download),
    retry: focusingFirst(
      status.state === 'failed' && status.release ? updates.download : updates.check,
    ),
    restart: () => setConfirming(true),
  });
  if (line === null) return null;

  return (
    <>
      <div {...stylex.props(notice.card, notice[line.tone])} role="status" aria-label="Update">
        <div {...stylex.props(notice.row)}>
          <span {...stylex.props(notice.text)}>
            {line.busy && <SpinnerIcon />}
            {line.text}
          </span>
          {line.buttons && <div {...stylex.props(notice.buttons)}>{line.buttons}</div>}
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
            tone: 'neutral',
            busy: true,
            text: 'Checking for updates…',
            buttons: dismiss('Dismiss'),
          }
        : null;
    case 'current':
      return status.origin === 'user'
        ? {
            tone: 'neutral',
            text: `figma-drop ${status.version} is up to date.`,
            buttons: dismiss('Dismiss'),
          }
        : null;
    case 'available':
      return {
        tone: 'neutral',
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
        tone: 'neutral',
        busy: true,
        text: `Downloading figma-drop ${status.release.version}…`,
      };
    case 'ready':
      return {
        tone: 'neutral',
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
        tone: 'neutral',
        busy: true,
        text: `Restarting figma-drop to install ${status.release.version}…`,
      };
    case 'failed':
      return status.origin === 'user'
        ? {
            tone: 'error',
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
