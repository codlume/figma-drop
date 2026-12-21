import * as stylex from '@stylexjs/stylex';
import type { Revision } from './bridge.ts';
import { PreviewImage } from './PreviewImage.tsx';
import { color, elevation, leading, motion, radius, space, text } from './tokens.stylex.ts';
import { Truncate, shared } from './ui.tsx';
import { useListNavigation } from './useListNavigation.ts';

export type GridItem<Id> = {
  readonly id: Id;
  readonly name: string;
  readonly latest: Revision;
  readonly lines: readonly string[];
  readonly badge?: string;
};

// Adapted from Voice's Badge and selectable option card under MIT, see THIRD_PARTY_NOTICES.md.
const styles = stylex.create({
  grid: {
    display: 'grid',
    gap: space.md,
    gridTemplateColumns: 'repeat(auto-fill, minmax(min(100%, 200px), 1fr))',
    padding: { default: space.base, '@media (max-width: 960px)': space.md },
  },
  card: {
    backgroundColor: {
      default: color.card,
      ':hover': color.sidebar,
      [motion.dark]: { default: 'rgb(255 255 255 / 3%)', ':hover': 'rgb(255 255 255 / 5%)' },
    },
    borderColor: `color-mix(in srgb, ${color.border} 60%, transparent)`,
    borderRadius: radius.medium,
    borderStyle: 'solid',
    borderWidth: '1px',
    boxShadow: elevation.xs,
    cursor: 'default',
    display: 'flex',
    flexDirection: 'column',
    minWidth: 0,
    padding: space.xs,
    rowGap: space.xs,
    transitionDuration: { default: motion.base, [motion.reduced]: '0s' },
    transitionProperty: 'background-color, box-shadow',
    transitionTimingFunction: motion.ease,
  },
  selected: {
    backgroundColor: {
      default: `color-mix(in oklab, ${color.primary} 8%, transparent)`,
      [motion.dark]: `color-mix(in oklab, ${color.primary} 15%, transparent)`,
    },
    borderColor: 'transparent',
    boxShadow: `inset 0 0 0 2px ${color.primary}`,
  },
  text: { display: 'flex', flexDirection: 'column', paddingInline: '2px', rowGap: '2px' },
  name: { color: color.foreground, flexGrow: 1, fontWeight: 500 },
  heading: { alignItems: 'center', columnGap: space.xs, display: 'flex', minWidth: 0 },
  line: { color: color.mutedForeground, fontSize: text.xs, lineHeight: leading.xs },
  badge: {
    alignItems: 'center',
    backgroundColor: color.secondary,
    borderRadius: radius.xs,
    color: color.mutedForeground,
    display: 'inline-flex',
    flexShrink: 0,
    fontSize: text.xs,
    fontVariantNumeric: 'tabular-nums',
    fontWeight: 500,
    height: '18px',
    lineHeight: leading.xs,
    paddingInline: space.xs,
    whiteSpace: 'nowrap',
  },
});

export function Badge({ children }: { readonly children: string }) {
  return <span {...stylex.props(styles.badge)}>{children}</span>;
}

export function NodeGrid<Id>({
  label,
  items,
  selectedId,
  onSelect,
}: {
  readonly label: string;
  readonly items: readonly GridItem<Id>[];
  readonly selectedId: Id | null;
  readonly onSelect: (id: Id) => void;
}) {
  const optionProps = useListNavigation(
    items.map((item) => item.id),
    selectedId,
    onSelect,
  );

  return (
    <div {...stylex.props(styles.grid)} role="listbox" aria-label={label}>
      {items.map((item) => (
        <div
          key={String(item.id)}
          {...optionProps(item.id)}
          {...stylex.props(
            styles.card,
            item.id === selectedId && styles.selected,
            shared.focusRing,
          )}
        >
          <PreviewImage revision={item.latest} alt="" size="card" />
          <div {...stylex.props(styles.text)}>
            <span {...stylex.props(styles.heading)}>
              <Truncate text={item.name} style={styles.name} />
              {item.badge && <Badge>{item.badge}</Badge>}
            </span>
            {item.lines.map((line) => (
              <Truncate key={line} text={line} style={styles.line} />
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}
