import * as stylex from '@stylexjs/stylex';
import { useId, type ReactNode } from 'react';
import type { ProjectId } from './bridge.ts';
import { InboxIcon } from './Icons.tsx';
import type { LibraryView } from './libraryView.ts';
import { color, leading, motion, radius, space, text } from './tokens.stylex.ts';
import { DragStrip, Truncate, shared } from './ui.tsx';
import { useListNavigation } from './useListNavigation.ts';

const INBOX: unique symbol = Symbol('unidentified');
type RowId = ProjectId | typeof INBOX;

// Rows and dividers adapted from Voice's sidebar under MIT, see THIRD_PARTY_NOTICES.md.
const styles = stylex.create({
  sidebar: {
    backgroundColor: color.sidebar,
    display: 'flex',
    flexDirection: 'column',
    minHeight: 0,
    minWidth: 0,
  },
  nav: { display: 'flex', flexDirection: 'column', flexGrow: 1, minHeight: 0 },
  list: { display: 'flex', flexDirection: 'column', flexGrow: 1, minHeight: 0 },
  files: {
    display: 'flex',
    flexDirection: 'column',
    flexGrow: 1,
    minHeight: 0,
    overflowY: 'auto',
    paddingBottom: space.sm,
    paddingInline: space.sm,
    rowGap: space.xxs,
  },
  heading: {
    color: color.mutedForeground,
    fontSize: text.xs,
    fontWeight: 500,
    lineHeight: leading.xs,
    paddingBlock: '6px',
    paddingInline: '10px',
  },
  none: { color: color.mutedForeground, paddingBlock: '6px', paddingInline: '10px' },
  row: {
    alignItems: 'center',
    backgroundColor: { default: 'transparent', ':hover': color.sidebarRowHover },
    borderRadius: radius.medium,
    boxSizing: 'border-box',
    color: { default: color.mutedForeground, ':hover': color.foreground },
    columnGap: space.sm,
    cursor: 'default',
    display: 'flex',
    flexShrink: 0,
    fontWeight: 500,
    minHeight: '32px',
    paddingBlock: '6px',
    paddingInline: '10px',
    transitionDuration: { default: motion.fast, [motion.reduced]: '0s' },
    transitionProperty: 'background-color, color',
    transitionTimingFunction: motion.ease,
  },
  selected: {
    backgroundColor: { default: color.sidebarRowSelected, ':hover': color.sidebarRowSelected },
    color: { default: color.foreground, ':hover': color.foreground },
  },
  rowText: { flexGrow: 1, minWidth: 0 },
  hint: { fontWeight: 400, opacity: 0.8 },
  count: { flexShrink: 0, fontVariantNumeric: 'tabular-nums', fontWeight: 400 },
  inbox: {
    borderTopColor: color.border,
    borderTopStyle: 'solid',
    borderTopWidth: '1px',
    flexShrink: 0,
    marginInline: space.sm,
    paddingBlock: space.sm,
  },
  skeleton: {
    display: 'flex',
    flexDirection: 'column',
    flexGrow: 1,
    paddingBlock: space.sm,
    paddingInline: '18px',
    rowGap: space.md,
  },
  bar: {
    backgroundColor: `color-mix(in srgb, ${color.foreground} 8%, transparent)`,
    borderRadius: radius.xs,
    height: '12px',
  },
  barLong: { width: '85%' },
  barMedium: { width: '70%' },
  barShort: { width: '60%' },
});

export function SidebarShell({
  list,
  receiver,
}: {
  readonly list: ReactNode;
  readonly receiver: ReactNode;
}) {
  return (
    <div {...stylex.props(styles.sidebar)}>
      <DragStrip />
      <nav {...stylex.props(styles.nav)} aria-label="Library">
        {list}
      </nav>
      {receiver}
    </div>
  );
}

export function SidebarSkeleton() {
  return (
    <div {...stylex.props(styles.skeleton)} aria-hidden="true">
      <div {...stylex.props(styles.bar, styles.barMedium)} />
      <div {...stylex.props(styles.bar, styles.barLong)} />
      <div {...stylex.props(styles.bar, styles.barShort)} />
    </div>
  );
}

export function LibraryList({
  view,
  onSelectProject,
  onSelectUnidentified,
}: {
  readonly view: LibraryView;
  readonly onSelectProject: (id: ProjectId) => void;
  readonly onSelectUnidentified: () => void;
}) {
  const headingId = useId();
  const selectedRow: RowId | null =
    view.main.kind === 'unidentified' ? INBOX : view.selectedProjectId;
  const optionProps = useListNavigation<RowId>(
    [...view.projects.map((project) => project.id), INBOX],
    selectedRow,
    (id) => (id === INBOX ? onSelectUnidentified() : onSelectProject(id)),
  );

  return (
    <div {...stylex.props(styles.list)} role="listbox" aria-label="Library">
      <div {...stylex.props(styles.files)} role="group" aria-labelledby={headingId}>
        <div {...stylex.props(styles.heading)} id={headingId}>
          Figma files
        </div>
        {view.projects.length === 0 && <div {...stylex.props(styles.none)}>None yet</div>}
        {view.projects.map((project) => (
          <div
            key={project.id}
            {...optionProps(project.id)}
            {...stylex.props(
              styles.row,
              project.id === selectedRow && styles.selected,
              shared.focusRing,
            )}
          >
            <span {...stylex.props(styles.rowText)}>
              <Truncate text={project.name} />
              {project.keyHint && (
                <Truncate text={project.keyHint} style={[shared.mono, styles.hint]} />
              )}
            </span>
            <span {...stylex.props(styles.count)}>{project.nodeCount}</span>
          </div>
        ))}
      </div>
      <div {...stylex.props(styles.inbox)}>
        <div
          {...optionProps(INBOX)}
          {...stylex.props(styles.row, selectedRow === INBOX && styles.selected, shared.focusRing)}
        >
          <InboxIcon />
          <span {...stylex.props(styles.rowText)}>Unidentified</span>
          <span {...stylex.props(styles.count)}>{view.unidentifiedCount}</span>
        </div>
      </div>
    </div>
  );
}
