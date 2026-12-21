import { useEffect, useMemo, useState } from 'react';
import type { FigmaDropApi, UpdateStatus } from './bridge.ts';

type Shown = {
  // Null until main answers, which shows nothing.
  readonly status: UpdateStatus | null;
  readonly dismissed: boolean;
};

export type UseUpdates = Shown & {
  // Hides the banner until main sends a status again. The tray's update item sends one on purpose.
  readonly dismiss: () => void;
  readonly check: () => void;
  readonly download: () => void;
  readonly install: () => void;
};

const ignore = () => {};

export function useUpdates(bridge: FigmaDropApi): UseUpdates {
  const [shown, setShown] = useState<Shown>({ status: null, dismissed: false });

  useEffect(() => {
    let live = true;
    let pushed = false;
    bridge.updates.getStatus().then((status) => {
      if (live && !pushed) setShown({ status, dismissed: false });
    }, ignore);
    const unsubscribe = bridge.updates.onStatus((status) => {
      pushed = true;
      setShown({ status, dismissed: false });
    });
    return () => {
      live = false;
      unsubscribe();
    };
  }, [bridge]);

  // Replies are not applied: main pushes every status it moves to, and the push is the one truth.
  const commands = useMemo(() => {
    const { updates } = bridge;
    return {
      dismiss: () => setShown((previous) => ({ ...previous, dismissed: true })),
      check: () => void updates.check().catch(ignore),
      download: () => void updates.download().catch(ignore),
      install: () => void updates.install().catch(ignore),
    };
  }, [bridge]);

  return { ...shown, ...commands };
}
