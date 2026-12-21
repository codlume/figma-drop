import * as stylex from '@stylexjs/stylex';
import type { ReactNode } from 'react';
import { color, leading, motion, space, text } from './tokens.stylex.ts';

const appear = stylex.keyframes({ from: { opacity: 0 }, to: { opacity: 1 } });

const styles = stylex.create({
  screen: {
    alignItems: 'center',
    animationDuration: motion.slow,
    animationName: { default: appear, [motion.reduced]: 'none' },
    display: 'flex',
    flexDirection: 'column',
    flexGrow: 1,
    justifyContent: 'center',
    minHeight: 0,
    paddingBlock: space.xl,
    paddingInline: space.lg,
    rowGap: space.sm,
    textAlign: 'center',
  },
  icon: { color: color.mutedForeground, marginBottom: space.xxs },
  title: {
    color: color.foreground,
    fontSize: text.base,
    lineHeight: leading.base,
    fontWeight: 600,
    margin: 0,
  },
  body: {
    color: color.mutedForeground,
    margin: 0,
    maxWidth: '380px',
    overflowWrap: 'anywhere',
    userSelect: 'text',
  },
  actions: { display: 'flex', marginTop: space.sm },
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
      {icon && <div {...stylex.props(styles.icon)}>{icon}</div>}
      <h2 {...stylex.props(styles.title)}>{title}</h2>
      <p {...stylex.props(styles.body)}>{children}</p>
      {actions && <div {...stylex.props(styles.actions)}>{actions}</div>}
    </div>
  );
}
