import * as stylex from '@stylexjs/stylex';
import { useId } from 'react';
import type { Revision, RevisionId } from './bridge.ts';
import { formatExactDate } from './format.ts';
import { PreviewImage } from './PreviewImage.tsx';
import { color, elevation, leading, motion, radius, space, text } from './tokens.stylex.ts';
import { shared } from './ui.tsx';
import { useListNavigation } from './useListNavigation.ts';

// Rows, card, and badges adapted from Voice's list and Badge under MIT, see THIRD_PARTY_NOTICES.md.
const styles = stylex.create({
  root: { display: 'flex', flexDirection: 'column', rowGap: space.xs },
  heading: {
    color: color.mutedForeground,
    fontSize: text.xs,
    lineHeight: leading.xs,
    fontWeight: 500,
    margin: 0,
  },
  list: {
    backgroundColor: `color-mix(in srgb, ${color.card} 40%, transparent)`,
    borderColor: `color-mix(in srgb, ${color.border} 60%, transparent)`,
    borderRadius: radius.large,
    borderStyle: 'solid',
    borderWidth: '1px',
    boxShadow: elevation.xs,
    display: 'flex',
    flexDirection: 'column',
    overflow: 'hidden',
  },
  row: {
    alignItems: 'center',
    backgroundColor: { default: 'transparent', ':hover': color.accent },
    borderTopColor: `color-mix(in srgb, ${color.border} 50%, transparent)`,
    borderTopStyle: 'solid',
    borderTopWidth: { default: '1px', ':first-child': 0 },
    color: color.foreground,
    columnGap: space.md,
    cursor: 'default',
    display: 'flex',
    minHeight: '44px',
    paddingBlock: space.sm,
    paddingInline: space.md,
    transitionDuration: { default: motion.fast, [motion.reduced]: '0s' },
    transitionProperty: 'background-color',
  },
  // An inset bar marks the pick, so it reads apart from the hover fill.
  selected: {
    backgroundColor: color.accent,
    boxShadow: `inset 2px 0 ${color.primary}`,
  },
  thumb: { flexShrink: 0, width: '28px' },
  date: {
    flexGrow: 1,
    fontSize: text.sm,
    fontVariantNumeric: 'tabular-nums',
    fontWeight: 500,
    lineHeight: leading.sm,
    minWidth: 0,
  },
  badge: {
    alignItems: 'center',
    backgroundColor: color.secondary,
    borderRadius: radius.xs,
    color: color.mutedForeground,
    display: 'inline-flex',
    flexShrink: 0,
    fontSize: text.xs,
    fontWeight: 500,
    height: '18px',
    lineHeight: leading.xs,
    paddingInline: space.xs,
    whiteSpace: 'nowrap',
  },
  warning: { backgroundColor: color.warningSurface, color: color.warningForeground },
});

export function RevisionHistory({
  revisions,
  selectedId,
  onSelect,
}: {
  readonly revisions: readonly Revision[];
  readonly selectedId: RevisionId;
  readonly onSelect: (id: RevisionId) => void;
}) {
  const headingId = useId();
  const optionProps = useListNavigation(
    revisions.map((revision) => revision.id),
    selectedId,
    onSelect,
  );

  return (
    <section {...stylex.props(styles.root)}>
      <h3 {...stylex.props(styles.heading)} id={headingId}>
        History
      </h3>
      <div {...stylex.props(styles.list)} role="listbox" aria-labelledby={headingId}>
        {revisions.map((revision, index) => (
          <div
            key={revision.id}
            {...optionProps(revision.id)}
            {...stylex.props(
              styles.row,
              revision.id === selectedId && styles.selected,
              shared.focusRing,
            )}
          >
            <div {...stylex.props(styles.thumb)}>
              <PreviewImage revision={revision} alt="" size="row" />
            </div>
            <span {...stylex.props(styles.date)}>{formatExactDate(revision.receivedAt)}</span>
            {revision.state === 'damaged' && (
              <span {...stylex.props(styles.badge, styles.warning)}>Damaged</span>
            )}
            {index === 0 && <span {...stylex.props(styles.badge)}>Latest</span>}
          </div>
        ))}
      </div>
    </section>
  );
}
