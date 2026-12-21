import * as stylex from '@stylexjs/stylex';
import type { ReactNode } from 'react';
import { color, elevation, leading, motion, radius, space, text } from './tokens.stylex.ts';

const appear = stylex.keyframes({ from: { opacity: 0 }, to: { opacity: 1 } });

// Adapted from Voice's EmptyState under MIT, see THIRD_PARTY_NOTICES.md.
const styles = stylex.create({
  screen: {
    alignItems: 'center',
    animationDuration: motion.slow,
    animationName: { default: appear, [motion.reduced]: 'none' },
    display: 'flex',
    flexDirection: 'column',
    flexGrow: 1,
    gap: space.base,
    justifyContent: 'center',
    minHeight: 0,
    padding: '24px',
    textAlign: 'center',
    textWrap: 'balance',
  },
  tile: {
    alignItems: 'center',
    backgroundColor: color.card,
    borderColor: color.border,
    borderRadius: radius.small,
    borderStyle: 'solid',
    borderWidth: '1px',
    boxShadow: elevation.sm,
    boxSizing: 'border-box',
    color: color.foreground,
    display: 'flex',
    height: '36px',
    justifyContent: 'center',
    width: '36px',
  },
  text: {
    alignItems: 'center',
    display: 'flex',
    flexDirection: 'column',
    gap: space.xxs,
    maxWidth: '384px',
  },
  title: {
    color: color.foreground,
    fontSize: text.xl,
    fontWeight: 600,
    lineHeight: leading.xl,
    margin: 0,
  },
  body: {
    color: color.mutedForeground,
    fontSize: text.sm,
    lineHeight: leading.sm,
    margin: 0,
    overflowWrap: 'anywhere',
    userSelect: 'text',
  },
  actions: { display: 'flex', flexWrap: 'wrap', gap: space.sm, justifyContent: 'center' },
});

export function StateScreen({
  title,
  icon,
  actions,
  role,
  children,
}: {
  readonly title: string;
  readonly icon?: ReactNode;
  readonly actions?: ReactNode;
  readonly role?: 'alert';
  readonly children: ReactNode;
}) {
  return (
    <div {...stylex.props(styles.screen)} role={role}>
      {icon && (
        <div {...stylex.props(styles.tile)} aria-hidden="true">
          {icon}
        </div>
      )}
      <div {...stylex.props(styles.text)}>
        <h2 {...stylex.props(styles.title)}>{title}</h2>
        <p {...stylex.props(styles.body)}>{children}</p>
      </div>
      {actions && <div {...stylex.props(styles.actions)}>{actions}</div>}
    </div>
  );
}
