import { useEffect, useRef, useState } from 'react';
import type { FlowView } from '../../server/flows.ts';
import type { Positions } from '../../server/positions.ts';
import { send } from './api.ts';

// Where the user put the steps. A change shows at once and is saved behind it;
// if saving fails, the chart goes back to what is stored.
export function usePositions(view: FlowView) {
  const [draft, setDraft] = useState<{ positions: Positions | null } | null>(null);
  const [failed, setFailed] = useState<{ positions: Positions | null; message: string } | null>(null);
  const saving = useRef(0);
  useEffect(() => { if (!saving.current) setDraft(null); }, [view]);

  const save = (positions: Positions | null) => {
    setDraft({ positions });
    setFailed(null);
    saving.current += 1;
    send('PUT', `/api/projects/${view.project}/flows/${view.flow.id}/positions`, { positions }).then(
      () => { saving.current -= 1; },
      (err: Error) => {
        saving.current -= 1;
        setDraft(null);
        setFailed({ positions, message: err.message });
      },
    );
  };
  return { positions: draft ? draft.positions : view.positions, save, failed };
}
