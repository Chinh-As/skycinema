// @vitest-environment jsdom
import { afterEach, describe, it, expect } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { SeatSelectionProvider } from '../../apps/web/src/features/bookings/seat-selection-provider';
import {
  useSeatSelectionState,
  useSeatSelectionDispatch,
} from '../../apps/web/src/features/bookings/seat-selection-context';

afterEach(cleanup);
function StateReader() {
  const { isSwitchShowtimeOpen, selectionError } = useSeatSelectionState();
  return (
    <output>
      {String(isSwitchShowtimeOpen)}:{selectionError}
    </output>
  );
}
function Commands() {
  const dispatch = useSeatSelectionDispatch();
  return (
    <>
      <button onClick={() => dispatch({ type: 'switchDialogOpened' })}>
        Đổi suất
      </button>
      <button
        onClick={() =>
          dispatch({ type: 'selectionErrorSet', message: 'Ghế vừa được chọn' })
        }
      >
        Xung đột
      </button>
      <button onClick={() => dispatch({ type: 'showtimeChanged' })}>
        Đặt lại
      </button>
    </>
  );
}
describe('booking Flux provider', () => {
  it('synchronizes commands and two independent state consumers, and resets on showtime change', () => {
    render(
      <SeatSelectionProvider>
        <Commands />
        <StateReader />
        <StateReader />
      </SeatSelectionProvider>,
    );
    fireEvent.click(screen.getByText('Đổi suất'));
    expect(screen.getAllByText('true:')).toHaveLength(2);
    fireEvent.click(screen.getByText('Xung đột'));
    expect(screen.getAllByText('true:Ghế vừa được chọn')).toHaveLength(2);
    fireEvent.click(screen.getByText('Đặt lại'));
    expect(screen.getAllByText('false:')).toHaveLength(2);
  });
  it('keeps two booking flows isolated', () => {
    render(
      <>
        <SeatSelectionProvider>
          <Commands />
          <StateReader />
        </SeatSelectionProvider>
        <SeatSelectionProvider>
          <StateReader />
        </SeatSelectionProvider>
      </>,
    );
    fireEvent.click(screen.getByText('Đổi suất'));
    expect(screen.getAllByText('true:')).toHaveLength(1);
    expect(screen.getAllByText('false:')).toHaveLength(1);
  });
});
