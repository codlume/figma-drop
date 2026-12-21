import * as stylex from '@stylexjs/stylex';
import { useEffect, useId, useRef, type ReactNode } from 'react';
import { color, font, radius, space } from './tokens.stylex.ts';
import { Button } from './ui.tsx';

const styles = stylex.create({
  dialog: {
    '::backdrop': { backgroundColor: 'rgb(0 0 0 / 30%)' },
    backgroundColor: color.surfaceRaised,
    borderColor: color.border,
    borderRadius: radius.lg,
    borderStyle: 'solid',
    borderWidth: '1px',
    boxShadow: '0 12px 32px rgb(0 0 0 / 24%)',
    color: color.text,
    maxWidth: 'calc(100vw - 32px)',
    padding: space.lg,
    width: '340px',
  },
  title: { fontSize: font.sizeLg, fontWeight: font.weightBold, margin: 0 },
  buttons: {
    columnGap: space.sm,
    display: 'flex',
    justifyContent: 'flex-end',
    marginTop: space.lg,
  },
});

export const confirmText = stylex.create({
  body: { color: color.textMuted, marginBottom: 0, marginTop: space.xs },
});

/**
 * A modal that opens with Cancel focused, so Return never confirms by accident. Closing natively
 * before calling out hands focus back to the button that opened it.
 */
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
      {...stylex.props(styles.dialog)}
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
