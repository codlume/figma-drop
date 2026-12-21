import * as stylex from '@stylexjs/stylex';
import { useEffect, useId, useRef, type ReactNode } from 'react';
import { color, font, leading, radius, space, text } from './tokens.stylex.ts';
import { Button, surfaces } from './ui.tsx';

// Header, panel, and footer strip adapted from Voice's ConfirmDialog under MIT, see THIRD_PARTY_NOTICES.md.
const styles = stylex.create({
  dialog: {
    fontFamily: font.sans,
    maxHeight: 'calc(100vh - 32px)',
    maxWidth: 'none',
    padding: 0,
    width: 'min(512px, calc(100vw - 32px))',
    WebkitFontSmoothing: 'antialiased',
  },
  header: { display: 'flex', flexDirection: 'column', gap: space.sm, padding: '24px' },
  title: {
    fontSize: text.xl,
    fontWeight: 600,
    lineHeight: 1.375,
    margin: 0,
    overflowWrap: 'anywhere',
  },
  panel: {
    display: 'flex',
    flexDirection: 'column',
    fontSize: text.sm,
    gap: space.base,
    lineHeight: leading.sm,
    paddingBottom: '24px',
    paddingInline: '24px',
  },
  footer: {
    alignItems: 'center',
    backgroundColor: `color-mix(in srgb, ${color.muted} 72%, transparent)`,
    borderBottomLeftRadius: `calc(${radius.xl} - 1px)`,
    borderBottomRightRadius: `calc(${radius.xl} - 1px)`,
    borderTopColor: color.border,
    borderTopStyle: 'solid',
    borderTopWidth: '1px',
    display: 'flex',
    flexWrap: 'wrap',
    gap: space.sm,
    paddingBlock: space.base,
    paddingInline: '24px',
  },
  actions: {
    display: 'flex',
    flexWrap: 'wrap',
    gap: space.sm,
    justifyContent: 'flex-end',
    marginInlineStart: 'auto',
  },
});

export const confirmText = stylex.create({
  body: { color: color.mutedForeground, fontSize: text.sm, lineHeight: leading.sm, margin: 0 },
});

/** Closing natively before calling out hands focus back to the button that opened the dialog. */
export function ConfirmDialog({
  title,
  confirm,
  onCancel,
  onConfirm,
  children,
}: {
  readonly title: string;
  readonly confirm: {
    readonly label: string;
    readonly variant: 'primary' | 'destructive';
    readonly icon?: ReactNode;
  };
  readonly onCancel: () => void;
  readonly onConfirm: () => void;
  readonly children: ReactNode;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const cancelButton = useRef<HTMLButtonElement>(null);
  const titleId = useId();

  useEffect(() => {
    if (!dialog.current?.open) dialog.current?.showModal();
    cancelButton.current?.focus();
  }, []);

  function closeThen(next: () => void) {
    dialog.current?.close();
    next();
  }

  return (
    <dialog
      ref={dialog}
      {...stylex.props(surfaces.dialog, surfaces.backdrop, styles.dialog)}
      aria-labelledby={titleId}
      onCancel={(event) => {
        event.preventDefault();
        closeThen(onCancel);
      }}
    >
      <div {...stylex.props(styles.header)}>
        <h2 {...stylex.props(styles.title)} id={titleId}>
          {title}
        </h2>
      </div>
      <div {...stylex.props(styles.panel)}>{children}</div>
      <div {...stylex.props(styles.footer)}>
        <div {...stylex.props(styles.actions)}>
          <Button ref={cancelButton} onClick={() => closeThen(onCancel)}>
            Cancel
          </Button>
          <Button
            variant={confirm.variant}
            icon={confirm.icon}
            onClick={() => closeThen(onConfirm)}
          >
            {confirm.label}
          </Button>
        </div>
      </div>
    </dialog>
  );
}
