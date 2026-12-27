import {
  EMPTY_TICKET_QUANTITIES,
  MAX_SEAT_UNITS,
  countRequestedTicketUnits,
  getSeatGroupIds,
  quantitiesFromSelectedSeats,
  toggleSeatSelection,
  trimSelectedSeatsToQuantities,
  type SeatHoldSession,
  type SeatItem,
  type TicketCategory,
  type TicketQuantities,
} from './seat-map-logic';

export interface SeatSelectionState {
  ticketQuantities: TicketQuantities;
  selectedIds: string[];
  selectionError: string | null;
  conflictMessage: string | null;
  holdSession: SeatHoldSession | null;
  expiredSeatCodes: string[];
  isExpiredDialogOpen: boolean;
  isSwitchShowtimeOpen: boolean;
  pendingSwitchShowtimeId: string | null;
}

export const initialSeatSelectionState: SeatSelectionState = {
  ticketQuantities: EMPTY_TICKET_QUANTITIES,
  selectedIds: [],
  selectionError: null,
  conflictMessage: null,
  holdSession: null,
  expiredSeatCodes: [],
  isExpiredDialogOpen: false,
  isSwitchShowtimeOpen: false,
  pendingSwitchShowtimeId: null,
};

export type SeatSelectionAction =
  | { type: 'showtimeChanged' }
  | {
      type: 'quantityChanged';
      category: TicketCategory;
      quantity: number;
      seats: readonly SeatItem[];
    }
  | { type: 'seatToggled'; seatId: string; seats: readonly SeatItem[] }
  | { type: 'selectionCleared' }
  | { type: 'selectionErrorSet'; message: string }
  | { type: 'mapRefreshRequested' }
  | { type: 'holdSubmitStarted' }
  | { type: 'unavailableSeatsPruned'; seats: readonly SeatItem[] }
  | {
      type: 'seatConflict';
      message: string;
      conflictSeatIds: readonly string[];
      seats: readonly SeatItem[];
    }
  | {
      type: 'holdRestored';
      hold: SeatHoldSession;
      seats: readonly SeatItem[];
    }
  | { type: 'holdCreated'; hold: SeatHoldSession }
  | { type: 'holdReleased' }
  | { type: 'holdExpired'; holdId: string; seatCodes: readonly string[] }
  | { type: 'expiredDialogClosed' }
  | { type: 'switchDialogOpened'; pendingShowtimeId?: string | null }
  | { type: 'switchDialogClosed' }
  | { type: 'switchConfirmed' };

function removeSeatGroups(
  seats: readonly SeatItem[],
  selectedIds: readonly string[],
  removedIds: readonly string[],
): string[] {
  const removed = new Set(
    removedIds.flatMap((id) => {
      const group = getSeatGroupIds(seats, id);
      return group.length > 0 ? group : [id];
    }),
  );
  const next = selectedIds.filter((id) => !removed.has(id));
  return next.length === selectedIds.length ? [...selectedIds] : next;
}

export function seatSelectionReducer(
  state: SeatSelectionState,
  action: SeatSelectionAction,
): SeatSelectionState {
  switch (action.type) {
    case 'showtimeChanged':
      return initialSeatSelectionState;

    case 'quantityChanged': {
      if (state.holdSession) return state;
      const quantity = Math.max(0, Math.floor(action.quantity));
      const ticketQuantities: TicketQuantities = {
        ...state.ticketQuantities,
        [action.category]: quantity,
      };
      if (
        countRequestedTicketUnits(ticketQuantities) > MAX_SEAT_UNITS &&
        quantity > state.ticketQuantities[action.category]
      ) {
        return state;
      }
      return {
        ...state,
        ticketQuantities,
        selectedIds: trimSelectedSeatsToQuantities(
          action.seats,
          state.selectedIds,
          ticketQuantities,
        ),
        selectionError: null,
      };
    }

    case 'seatToggled': {
      if (countRequestedTicketUnits(state.ticketQuantities) <= 0) {
        return {
          ...state,
          selectionError:
            'Vui lòng chọn loại và số lượng vé trước khi chọn ghế.',
        };
      }
      const result = toggleSeatSelection(
        action.seats,
        state.selectedIds,
        action.seatId,
        state.ticketQuantities,
      );
      if (result.error) return { ...state, selectionError: result.error };
      return {
        ...state,
        selectedIds: result.nextSelectedIds,
        selectionError: null,
      };
    }

    case 'selectionCleared':
      return { ...state, selectedIds: [], selectionError: null };

    case 'selectionErrorSet':
      return { ...state, selectionError: action.message };

    case 'mapRefreshRequested':
      return { ...state, conflictMessage: null, selectionError: null };

    case 'holdSubmitStarted':
      return { ...state, conflictMessage: null, selectionError: null };

    case 'unavailableSeatsPruned': {
      const unavailableIds = action.seats
        .filter(
          (seat) =>
            seat.status === 'sold' ||
            seat.status === 'held_by_other' ||
            seat.status === 'unavailable',
        )
        .map((seat) => seat.id);
      const selectedIds = removeSeatGroups(
        action.seats,
        state.selectedIds,
        unavailableIds.filter((id) => state.selectedIds.includes(id)),
      );
      return selectedIds.length === state.selectedIds.length
        ? state
        : { ...state, selectedIds };
    }

    case 'seatConflict':
      return {
        ...state,
        conflictMessage: action.message,
        selectedIds: removeSeatGroups(
          action.seats,
          state.selectedIds,
          action.conflictSeatIds,
        ),
      };

    case 'holdRestored':
      return {
        ...state,
        holdSession: action.hold,
        selectedIds: [...action.hold.seatIds],
        ticketQuantities: quantitiesFromSelectedSeats(
          action.seats,
          action.hold.seatIds,
          action.hold.studentSeatIds,
        ),
      };

    case 'holdCreated':
      return {
        ...state,
        holdSession: action.hold,
        selectedIds: [...action.hold.seatIds],
      };

    case 'holdReleased':
      return {
        ...state,
        holdSession: null,
        selectedIds: [],
        ticketQuantities: EMPTY_TICKET_QUANTITIES,
        selectionError: null,
        conflictMessage: null,
      };

    case 'holdExpired':
      if (state.holdSession?.holdId !== action.holdId) return state;
      return {
        ...state,
        holdSession: null,
        selectedIds: [],
        ticketQuantities: EMPTY_TICKET_QUANTITIES,
        selectionError: null,
        conflictMessage: null,
        expiredSeatCodes: [...action.seatCodes],
        isExpiredDialogOpen: true,
      };

    case 'expiredDialogClosed':
      return { ...state, isExpiredDialogOpen: false };

    case 'switchDialogOpened':
      return {
        ...state,
        isSwitchShowtimeOpen: true,
        pendingSwitchShowtimeId: action.pendingShowtimeId ?? null,
      };

    case 'switchDialogClosed':
      return {
        ...state,
        isSwitchShowtimeOpen: false,
        pendingSwitchShowtimeId: null,
      };

    case 'switchConfirmed':
      return {
        ...state,
        holdSession: null,
        isSwitchShowtimeOpen: false,
        pendingSwitchShowtimeId: null,
      };
  }
}
