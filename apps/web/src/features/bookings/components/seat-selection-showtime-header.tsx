import {
  ShowtimeInfoHeader,
  type ShowtimeInfoHeaderProps,
} from './showtime-info-header';
import { useSeatSelectionDispatch } from '../seat-selection-context';

/** Presentational header remains reusable outside the booking provider. */
export function SeatSelectionShowtimeHeader(
  props: Omit<ShowtimeInfoHeaderProps, 'onOpenSwitchShowtime'>,
) {
  const dispatch = useSeatSelectionDispatch();
  return (
    <ShowtimeInfoHeader
      {...props}
      onOpenSwitchShowtime={() => dispatch({ type: 'switchDialogOpened' })}
    />
  );
}
