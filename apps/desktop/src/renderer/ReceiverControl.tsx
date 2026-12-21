import * as stylex from '@stylexjs/stylex';
import type { ReceiverStatus } from './bridge.ts';
import { color, elevation, leading, motion, radius, space, text } from './tokens.stylex.ts';
import { Button, shared } from './ui.tsx';
import type { ReceiverState, UseReceiver } from './useReceiver.ts';

export type ShownReceiver =
  | ReceiverStatus
  | { readonly state: 'loading' }
  | { readonly state: 'unreachable'; readonly message: string };

export function shownReceiver(receiver: ReceiverState): ShownReceiver {
  switch (receiver.kind) {
    case 'known':
      return receiver.status;
    case 'loading':
      return { state: 'loading' };
    case 'unavailable':
      return { state: 'unreachable', message: receiver.message };
  }
}

type ReceiverCopy = {
  readonly title: string;
  readonly hints: readonly string[];
  readonly tone: 'idle' | 'busy' | 'good' | 'bad';
  readonly way: 'tryAgain' | 'reload' | null;
  readonly switchable: boolean;
  readonly isOn: boolean;
  readonly emptyLibrary: { readonly title: string; readonly body: string };
};

const exportHere = {
  title: 'No exports yet',
  body: 'Export from the figma-drop plugin in Figma and it appears here.',
};
const receiverOff = {
  title: 'The receiver is off',
  body: "Exports can't arrive while it's off. Turn it on, then export from the figma-drop plugin in Figma.",
};
const receiverProblem = {
  title: 'The receiver needs attention',
  body: 'Its status at the bottom of the sidebar says what to do.',
};

export function receiverCopy(shown: ShownReceiver): ReceiverCopy {
  switch (shown.state) {
    case 'off':
      return {
        title: 'Receiver off',
        hints: [],
        tone: 'idle',
        way: null,
        switchable: true,
        isOn: false,
        emptyLibrary: receiverOff,
      };
    case 'starting':
      return {
        title: 'Starting…',
        hints: [],
        tone: 'busy',
        way: null,
        switchable: true,
        isOn: true,
        emptyLibrary: exportHere,
      };
    case 'listening':
      return {
        title: `Listening on port ${shown.port}`,
        hints: [],
        tone: 'good',
        way: null,
        switchable: true,
        isOn: true,
        emptyLibrary: exportHere,
      };
    case 'stopping':
      return {
        title: 'Stopping…',
        hints: [],
        tone: 'busy',
        way: null,
        switchable: false,
        isOn: false,
        emptyLibrary: receiverOff,
      };
    case 'port-conflict':
      return {
        title: `Port ${shown.port} is in use`,
        hints: [
          'Another app is using this port. Quit that app, then try again.',
          ...(shown.holder ? [`Held by ${shown.holder.command} (pid ${shown.holder.pid})`] : []),
        ],
        tone: 'bad',
        way: 'tryAgain',
        switchable: true,
        isOn: true,
        emptyLibrary: receiverProblem,
      };
    case 'failed':
      return {
        title: 'Receiver problem',
        hints: [shown.message],
        tone: 'bad',
        way: 'tryAgain',
        switchable: true,
        isOn: shown.enabled !== false,
        emptyLibrary: receiverProblem,
      };
    case 'loading':
      return {
        title: 'Checking receiver…',
        hints: [],
        tone: 'busy',
        way: null,
        switchable: false,
        isOn: false,
        emptyLibrary: exportHere,
      };
    case 'unreachable':
      return {
        title: 'Receiver unavailable',
        hints: [shown.message],
        tone: 'bad',
        way: 'reload',
        switchable: false,
        isOn: false,
        emptyLibrary: receiverProblem,
      };
  }
}

const transition = {
  default: motion.fast,
  [motion.reduced]: '0s',
};

// A Voice Card in the sidebar footer, adapted under MIT, see THIRD_PARTY_NOTICES.md.
const styles = stylex.create({
  root: {
    backgroundColor: `color-mix(in srgb, ${color.card} 40%, transparent)`,
    borderColor: `color-mix(in srgb, ${color.border} 60%, transparent)`,
    borderRadius: radius.large,
    borderStyle: 'solid',
    borderWidth: '1px',
    boxShadow: elevation.xs,
    display: 'flex',
    flexDirection: 'column',
    flexShrink: 0,
    marginBottom: space.sm,
    marginInline: space.sm,
    paddingBlock: space.sm,
    paddingInline: space.md,
    rowGap: space.sm,
  },
  row: { alignItems: 'center', columnGap: space.sm, display: 'flex', minHeight: '20px' },
  dot: { borderRadius: radius.round, flexShrink: 0, height: '8px', width: '8px' },
  idle: { backgroundColor: color.mutedForeground },
  busy: { backgroundColor: color.warning },
  good: { backgroundColor: color.success },
  bad: { backgroundColor: color.error },
  title: {
    color: color.foreground,
    flexGrow: 1,
    fontWeight: 500,
    minWidth: 0,
    overflowWrap: 'anywhere',
  },
  hint: {
    color: color.mutedForeground,
    fontSize: text.xs,
    lineHeight: leading.xs,
    margin: 0,
    overflowWrap: 'anywhere',
    userSelect: 'text',
  },
  error: {
    color: color.errorForeground,
    fontSize: text.xs,
    lineHeight: leading.xs,
    margin: 0,
    overflowWrap: 'anywhere',
  },
  toggle: {
    alignItems: 'center',
    backgroundColor: color.input,
    borderRadius: radius.round,
    borderStyle: 'none',
    boxSizing: 'border-box',
    cursor: { default: 'default', ':is([aria-disabled="true"])': 'not-allowed' },
    display: 'flex',
    flexShrink: 0,
    height: '18px',
    opacity: { default: 1, ':is([aria-disabled="true"])': 0.64 },
    padding: '2px',
    transitionDuration: transition,
    transitionProperty: 'background-color',
    transitionTimingFunction: motion.easeOut,
    width: '30px',
  },
  toggleOn: { backgroundColor: color.primary },
  knob: {
    backgroundColor: color.primaryForeground,
    borderRadius: radius.round,
    boxShadow: elevation.xs,
    height: '14px',
    transitionDuration: transition,
    transitionProperty: 'transform',
    transitionTimingFunction: motion.easeOut,
    width: '14px',
  },
  knobOn: { transform: 'translateX(12px)' },
});

export function ReceiverControl({ receiver }: { readonly receiver: UseReceiver }) {
  const { state, setEnabled, reload } = receiver;
  const copy = receiverCopy(shownReceiver(state));
  const switching = state.kind === 'known' && state.switching;

  return (
    <section {...stylex.props(styles.root)} aria-label="Receiver">
      <div {...stylex.props(styles.row)}>
        <span {...stylex.props(styles.dot, styles[copy.tone])} aria-hidden="true" />
        <span {...stylex.props(styles.title)} role="status">
          {copy.title}
        </span>
        {state.kind === 'known' && (
          <button
            type="button"
            role="switch"
            aria-checked={copy.isOn}
            aria-label="Receiver"
            aria-disabled={switching || !copy.switchable || undefined}
            onClick={switching || !copy.switchable ? undefined : () => setEnabled(!copy.isOn)}
            {...stylex.props(styles.toggle, copy.isOn && styles.toggleOn, shared.focusRing)}
          >
            <span {...stylex.props(styles.knob, copy.isOn && styles.knobOn)} />
          </button>
        )}
      </div>
      {copy.hints.map((hint) => (
        <p key={hint} {...stylex.props(styles.hint)}>
          {hint}
        </p>
      ))}
      {state.kind === 'known' && state.switchError && (
        <p {...stylex.props(styles.error)} role="alert">
          {state.switchError}
        </p>
      )}
      {copy.way === 'tryAgain' && (
        <Button fill disabled={switching} busy={switching} onClick={() => setEnabled(copy.isOn)}>
          Try again
        </Button>
      )}
      {copy.way === 'reload' && (
        <Button fill onClick={reload}>
          Reload
        </Button>
      )}
    </section>
  );
}
