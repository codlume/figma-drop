import * as stylex from '@stylexjs/stylex';
import { ConfirmDialog, confirmText } from './ConfirmDialog.tsx';
import { TrashIcon } from './Icons.tsx';
import { color, leading, text } from './tokens.stylex.ts';
import { shared } from './ui.tsx';

export type TrashTarget = {
  readonly label: string;
  readonly labelIsPath: boolean;
  readonly consequence: string;
};

const styles = stylex.create({
  label: {
    color: color.foreground,
    fontSize: text.sm,
    fontWeight: 500,
    lineHeight: leading.sm,
    overflowWrap: 'anywhere',
  },
});

export function ConfirmTrash({
  target,
  onCancel,
  onConfirm,
}: {
  readonly target: TrashTarget;
  readonly onCancel: () => void;
  readonly onConfirm: () => void;
}) {
  return (
    <ConfirmDialog
      title="Move to Trash?"
      confirm={{ label: 'Move to Trash', variant: 'destructive', icon: <TrashIcon /> }}
      onCancel={onCancel}
      onConfirm={onConfirm}
    >
      <div {...stylex.props(styles.label)}>
        <span dir="auto" {...stylex.props(target.labelIsPath && shared.mono)}>
          {target.label}
        </span>
      </div>
      <p {...stylex.props(confirmText.body)}>{target.consequence}</p>
    </ConfirmDialog>
  );
}
