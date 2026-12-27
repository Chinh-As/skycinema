import type { ScheduleItem } from '@skycinema/contracts';
import type { SeatType } from '../bookings/seat-map-logic';

export type Combo = {
  id: string;
  name: string;
  description: string;
  priceVnd: number;
};
export type PriceSheet = ScheduleItem['prices'];
export type TicketGroup = { people: number; students: number };
export type CostLine = { label: string; amountVnd: number };
type Priced = { prices?: PriceSheet; priceFrom: number };

const SEAT_NAMES: Record<SeatType, string> = {
  standard: 'vé ghế thường',
  vip: 'vé ghế VIP',
  couple: 'ghế đôi',
};
const CATEGORY_NAMES: Record<SeatType, string> = {
  standard: 'vé',
  vip: 'vé VIP',
  couple: 'ghế đôi',
};

const SERVINGS: [RegExp, number][] = [
  [/(gia đình|bốn người|4 người)/i, 4],
  [/(ba người|3 người)/i, 3],
  [/(hai người|2 người|đôi|couple)/i, 2],
];

export function comboServings({ name }: Pick<Combo, 'name'>) {
  return SERVINGS.find(([pattern]) => pattern.test(name))?.[1] ?? 1;
}

function rateOf(prices: PriceSheet, type: SeatType) {
  const isPair = type === 'couple';
  const category = isPair ? prices.adultCouple : prices.adult;
  const adult = category ?? prices[type];
  if (adult === undefined) return null;
  return {
    adult,
    student: isPair ? prices.studentCouple : prices.student,
    hasCategories: category !== undefined,
  };
}

export function ticketLines(
  prices: PriceSheet,
  { people, students }: TicketGroup,
  type: SeatType = 'standard',
): CostLine[] | null {
  const rate = rateOf(prices, type);
  if (!rate) return null;
  const isPair = type === 'couple';
  const quantity = isPair ? Math.ceil(people / 2) : people;
  const discounted =
    rate.student === undefined
      ? 0
      : isPair && students < people
        ? Math.floor(students / 2)
        : Math.min(isPair ? quantity : students, quantity);
  const name = rate.hasCategories ? CATEGORY_NAMES[type] : SEAT_NAMES[type];
  return [
    {
      count: quantity - discounted,
      price: rate.adult,
      label: rate.hasCategories ? `${name} người lớn` : name,
    },
    { count: discounted, price: rate.student ?? 0, label: `${name} HSSV-U22` },
  ]
    .filter(({ count }) => count > 0)
    .map(({ count, price, label }) => ({
      label: `${count} ${label}`,
      amountVnd: count * price,
    }));
}

export function sheetOf({ prices, priceFrom }: Priced): PriceSheet {
  return prices ?? { standard: priceFrom };
}

export function ticketCost(
  showtime: Priced,
  group: TicketGroup,
  type: SeatType | null,
) {
  const sheet = sheetOf(showtime);
  if (type === null && sheet.adult === undefined) {
    return showtime.priceFrom * group.people;
  }
  const lines = ticketLines(sheet, group, type ?? 'standard');
  return lines && sumLines(lines);
}

export function hasStudentPrice({ prices }: Priced) {
  return prices?.student !== undefined;
}

export function startingPrice(showtime: Priced, isStudent: boolean) {
  const { adult, student } = sheetOf(showtime);
  return (isStudent ? student : undefined) ?? adult ?? showtime.priceFrom;
}

function toComboLines(combos: Combo[]): CostLine[] {
  const quantities = new Map<Combo, number>();
  for (const combo of combos) {
    quantities.set(combo, (quantities.get(combo) ?? 0) + 1);
  }
  return [...quantities].map(([combo, quantity]) => ({
    label: `${quantity} ${combo.name}`,
    amountVnd: quantity * combo.priceVnd,
  }));
}

export function combosForPeople(combos: Combo[], people: number): CostLine[] {
  const plans: { cost: number; picked: Combo[] }[] = [{ cost: 0, picked: [] }];
  for (let served = 1; served <= people; served += 1) {
    const options = combos.map((combo) => {
      const before = plans[Math.max(served - comboServings(combo), 0)];
      return {
        cost: (before?.cost ?? Infinity) + combo.priceVnd,
        picked: [...(before?.picked ?? []), combo],
      };
    });
    const [best] = options.sort(
      (a, b) => a.cost - b.cost || a.picked.length - b.picked.length,
    );
    if (!best) return [];
    plans.push(best);
  }
  return toComboLines(plans[people]?.picked ?? []);
}

export function combosByCount(
  combos: Combo[],
  count: number,
  people: number,
): CostLine[] {
  const missing = (combo: Combo) =>
    Math.abs(comboServings(combo) * count - people);
  const [best] = [...combos].sort(
    (a, b) => missing(a) - missing(b) || a.priceVnd - b.priceVnd,
  );
  return best ? toComboLines(Array.from({ length: count }, () => best)) : [];
}

export function sumLines(lines: CostLine[]) {
  return lines.reduce((sum, line) => sum + line.amountVnd, 0);
}
