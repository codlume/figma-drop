import { useEffect, useMemo, useState } from 'react';
import type { FigmaDropApi, UpdateStatus } from './bridge.ts';

type Shown = {
  readonly status: UpdateStatus | null;
  readonly dismissed: boolean;
};

export type UseUpdates = Shown & {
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
