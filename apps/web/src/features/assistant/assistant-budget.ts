import type { SeatType } from '../bookings/seat-map-logic';

export type Combo = {
  id: string;
  name: string;
  description: string;
  priceVnd: number;
};
export type PriceSheet = Partial<Record<SeatType, number>>;
export type CostLine = { label: string; amountVnd: number };

const SEAT_NAMES: Record<SeatType, string> = {
  standard: 'vé ghế thường',
  vip: 'vé ghế VIP',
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

export function ticketLine(
  prices: PriceSheet,
  people: number,
  type: SeatType = 'standard',
): CostLine | null {
  const price = prices[type];
  if (price === undefined) return null;
  const quantity = type === 'couple' ? Math.ceil(people / 2) : people;
  return {
    label: `${quantity} ${SEAT_NAMES[type]}`,
    amountVnd: quantity * price,
  };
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
