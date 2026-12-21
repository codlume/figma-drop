import * as stylex from '@stylexjs/stylex';
import type { ComponentProps, ReactNode } from 'react';
import { SpinnerIcon } from './Icons.tsx';
import {
  blur,
  color,
  elevation,
  font,
  leading,
  motion,
  radius,
  space,
  text as textSize,
} from './tokens.stylex.ts';

const isDisabled = ':is([aria-disabled="true"])';
const enabledHover = ':hover:not([aria-disabled="true"])';

export const shared = stylex.create({
  // Matches the global :focus-visible outline in style.css, for elements that opt into it here.
  focusRing: {
    outlineColor: color['--ring'],
    outlineOffset: '-2px',
    outlineStyle: { default: 'none', ':focus-visible': 'solid' },
    outlineWidth: '2px',
  },
  selectable: { cursor: 'text', userSelect: 'text' },
  checkerboard: {
    backgroundColor: color.card,
    backgroundImage: `repeating-conic-gradient(color-mix(in srgb, ${color.foreground} 6%, transparent) 0 25%, transparent 0 50%)`,
    backgroundSize: '16px 16px',
  },
  mono: { fontFamily: font.mono, fontSize: textSize.xs, lineHeight: leading.xs },
  visuallyHidden: {
    borderWidth: 0,
    clipPath: 'inset(50%)',
    height: '1px',
    margin: '-1px',
    overflow: 'hidden',
    padding: 0,
    position: 'absolute',
    whiteSpace: 'nowrap',
    width: '1px',
  },
});

// Shared surfaces adapted from Voice under MIT, see THIRD_PARTY_NOTICES.md.
export const surfaces = stylex.create({
  // A bordered control: plain buttons and, later, fields and select triggers.
  control: {
    backgroundColor: { default: color.control, [enabledHover]: color.controlHover },
    borderColor: color.input,
    borderRadius: radius.medium,
    borderStyle: 'solid',
    borderWidth: '1px',
    boxShadow: elevation.xs,
    color: color.foreground,
    position: 'relative',
    '::before': {
      borderRadius: `calc(${radius.medium} - 1px)`,
      boxShadow: elevation.edge,
      content: "''",
      inset: 0,
      pointerEvents: 'none',
      position: 'absolute',
    },
  },
  // A native <dialog> panel: frosted glass over the backdrop.
  dialog: {
    backdropFilter: { default: blur.glass, [motion.dark]: blur.glassDark },
    backgroundColor: color.glass,
    borderColor: color.glassBorder,
    borderRadius: radius.xl,
    borderStyle: 'solid',
    borderWidth: '1px',
    boxShadow: elevation.dialog,
    color: color.foreground,
    outlineStyle: 'none',
  },
  // The dimmed, blurred page behind a modal <dialog>.
  backdrop: {
    '::backdrop': { backdropFilter: blur.backdrop, backgroundColor: color.backdrop },
  },
});

const styles = stylex.create({
  truncate: {
    display: 'block',
    minWidth: 0,
    overflow: 'hidden',
    textOverflow: 'ellipsis',
    whiteSpace: 'nowrap',
  },
  dragStrip: { WebkitAppRegion: 'drag', flexShrink: 0, height: '38px' },
  // 32px controls with a press scale, adapted from Voice's Button.
  button: {
    alignItems: 'center',
    borderColor: 'transparent',
    borderRadius: radius.medium,
    borderStyle: 'solid',
    borderWidth: '1px',
    columnGap: space.sm,
    cursor: { default: 'default', [isDisabled]: 'not-allowed' },
    display: 'inline-flex',
    flexShrink: 0,
    fontFamily: font.sans,
    fontSize: textSize.sm,
    fontWeight: 500,
    height: '32px',
    justifyContent: 'center',
    lineHeight: leading.sm,
    minWidth: 0,
    opacity: { default: 1, [isDisabled]: 0.64 },
    paddingBlock: 0,
    paddingInline: '11px',
    position: 'relative',
    transform: { default: null, ':active:not([aria-disabled="true"])': 'scale(0.97)' },
    transitionDuration: { default: motion.base, [motion.reduced]: '0s' },
    transitionProperty: 'box-shadow, transform, background-color',
    transitionTimingFunction: motion.ease,
    whiteSpace: 'nowrap',
  },
  destructive: {
    backgroundColor: {
      default: color.error,
      [enabledHover]: `color-mix(in srgb, ${color.error} 90%, transparent)`,
    },
    borderColor: color.error,
    boxShadow: {
      default: `${elevation.highlight}, 0 1px 2px 0 color-mix(in srgb, ${color.error} 24%, transparent)`,
      ':active': elevation.pressed,
      [isDisabled]: 'none',
    },
    color: 'white',
  },
  // A destructive action placed beside other actions: red text with no fill until hovered.
  ghostDestructive: {
    backgroundColor: { default: 'transparent', [enabledHover]: color.errorSurface },
    color: color.errorForeground,
  },
  // A 28px square toolbar button with no chrome until hovered.
  icon: {
    backgroundColor: { default: 'transparent', [enabledHover]: color.accent },
    color: { default: color.mutedForeground, [enabledHover]: color.foreground },
    height: '28px',
    paddingInline: 0,
    width: '28px',
  },
  // Dark controls already sit near the accent tint, so a pressed one takes the selected-segment fill.
  pressed: {
    backgroundColor: { default: color.accent, [motion.dark]: color.segmentSelected },
    color: color.foreground,
  },
  // A filled button: a lit top edge at rest that flips to a shade while pressed.
  primary: {
    backgroundColor: {
      default: color.primary,
      [enabledHover]: `color-mix(in srgb, ${color.primary} 90%, transparent)`,
    },
    borderColor: color.primary,
    boxShadow: {
      default: `${elevation.highlight}, ${elevation.primary}`,
      ':active': elevation.pressed,
      [isDisabled]: 'none',
    },
    color: color.primaryForeground,
  },
  fill: { width: '100%' },
  busy: { opacity: { default: 1, [isDisabled]: 1 } },
});

export function Truncate({
  text,
  as: Tag = 'span',
  style,
}: {
  readonly text: string;
  readonly as?: 'span' | 'h1' | 'dd';
  readonly style?: stylex.StyleXStyles;
}) {
  return (
    <Tag {...stylex.props(styles.truncate, style)} dir="auto" title={text}>
      {text}
    </Tag>
  );
}

export function DragStrip() {
  return <div {...stylex.props(styles.dragStrip)} aria-hidden="true" />;
}

type ButtonProps = Omit<ComponentProps<'button'>, 'className' | 'style'> & {
  readonly variant?: 'plain' | 'primary' | 'destructive' | 'ghostDestructive' | 'icon';
  readonly fill?: boolean;
  readonly busy?: boolean;
  readonly icon?: ReactNode;
};

export function Button({
  variant = 'plain',
  fill = false,
  busy = false,
  icon,
  children,
  disabled = false,
  onClick,
  ...rest
}: ButtonProps) {
  return (
    <button
      type="button"
      aria-busy={busy || undefined}
      // A natively disabled button drops keyboard focus to the body while an action runs.
      aria-disabled={disabled || undefined}
      onClick={disabled ? undefined : onClick}
      {...rest}
      {...stylex.props(
        styles.button,
        variant === 'plain' ? surfaces.control : styles[variant],
        rest['aria-pressed'] === true && styles.pressed,
        fill && styles.fill,
        busy && styles.busy,
        shared.focusRing,
      )}
    >
      {busy ? <SpinnerIcon /> : icon}
      {children}
    </button>
  );
}
