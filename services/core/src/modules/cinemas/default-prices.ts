import type { Knex } from 'knex';
import type { PriceSheet } from '@skycinema/contracts';

export async function readDefaultPrices(
  db: Knex,
  cinemaId: string,
): Promise<PriceSheet | null> {
  const row = await db('cinema_default_prices')
    .where({ cinema_id: cinemaId })
    .first('standard', 'vip', 'couple', 'student', 'student_couple');
  if (!row) return null;
  const { standard, vip, couple, student, student_couple } = row;
  return student == null
    ? { standard, vip, couple }
    : {
        adult: standard,
        adultCouple: couple,
        student,
        studentCouple: student_couple,
      };
}
export function physicalRates(prices: PriceSheet) {
  return 'adult' in prices
    ? {
        standard: prices.adult,
        vip: prices.adult,
        couple: prices.adultCouple,
        student: prices.student,
        student_couple: prices.studentCouple,
      }
    : { ...prices, student: null, student_couple: null };
}
