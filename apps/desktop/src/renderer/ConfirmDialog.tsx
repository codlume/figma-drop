import * as stylex from '@stylexjs/stylex';
import { useEffect, useId, useRef, type ReactNode } from 'react';
import { color, leading, space, text } from './tokens.stylex.ts';
import { Button, surfaces } from './ui.tsx';

const styles = stylex.create({
  dialog: {
    maxWidth: 'calc(100vw - 32px)',
    padding: space.base,
    width: '340px',
  },
  title: { fontSize: text.base, lineHeight: leading.base, fontWeight: 600, margin: 0 },
  buttons: {
    columnGap: space.sm,
    display: 'flex',
    justifyContent: 'flex-end',
    marginTop: space.base,
  },
});

export const confirmText = stylex.create({
  body: { color: color.mutedForeground, marginBottom: 0, marginTop: space.xxs },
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
    readonly variant: 'primary' | 'danger';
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
      <h2 {...stylex.props(styles.title)} id={titleId}>
        {title}
      </h2>
      {children}
      <div {...stylex.props(styles.buttons)}>
        <Button ref={cancelButton} onClick={() => closeThen(onCancel)}>
          Cancel
        </Button>
        <Button variant={confirm.variant} icon={confirm.icon} onClick={() => closeThen(onConfirm)}>
          {confirm.label}
        </Button>
      </div>
    </dialog>
  );
}
