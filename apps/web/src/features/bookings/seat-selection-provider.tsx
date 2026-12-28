import { useReducer, type ReactNode } from 'react';
import {
  SeatSelectionStateContext,
  SeatSelectionDispatchContext,
} from './seat-selection-context';
import {
  initialSeatSelectionState,
  seatSelectionReducer,
} from './seat-selection-reducer';

export function SeatSelectionProvider({ children }: { children: ReactNode }) {
  const [state, dispatch] = useReducer(
    seatSelectionReducer,
    initialSeatSelectionState,
  );
  return (
    <SeatSelectionDispatchContext value={dispatch}>
      <SeatSelectionStateContext value={state}>
        {children}
      </SeatSelectionStateContext>
    </SeatSelectionDispatchContext>
  );
}
