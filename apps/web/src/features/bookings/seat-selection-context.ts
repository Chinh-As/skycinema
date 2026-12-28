import { createContext, useContext, type Dispatch } from 'react';
import type {
  SeatSelectionAction,
  SeatSelectionState,
} from './seat-selection-reducer';

export const SeatSelectionStateContext =
  createContext<SeatSelectionState | null>(null);
export const SeatSelectionDispatchContext =
  createContext<Dispatch<SeatSelectionAction> | null>(null);

export function useSeatSelectionState() {
  const value = useContext(SeatSelectionStateContext);
  if (!value) throw Error('Seat selection requires SeatSelectionProvider');
  return value;
}
export function useSeatSelectionDispatch() {
  const value = useContext(SeatSelectionDispatchContext);
  if (!value) throw Error('Seat selection requires SeatSelectionProvider');
  return value;
}
