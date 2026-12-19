import type {
  ComboCatalogItem,
  CreateBookingRequest,
} from '@skycinema/contracts';
import { BookingsError } from './bookings.errors';

const MAX_COMBO_QTY_PER_ITEM = 10;

export function priceCombos(
  items: CreateBookingRequest['combos'],
  catalog: ComboCatalogItem[],
) {
  const comboMap = new Map(catalog.map((c) => [c.id, c]));
  const aggregatedCombos = new Map<string, number>();

  for (const item of items) {
    const catalogItem = comboMap.get(item.comboId);
    if (!catalogItem || !catalogItem.isActive) {
      throw new BookingsError(
        400,
        'INVALID_COMBO_SELECTION',
        `Combo "${item.comboId}" không tồn tại hoặc đã ngừng bán.`,
      );
    }
    const nextQty = (aggregatedCombos.get(item.comboId) ?? 0) + item.quantity;
    if (nextQty > MAX_COMBO_QTY_PER_ITEM) {
      throw new BookingsError(
        400,
        'INVALID_COMBO_SELECTION',
        `Combo "${catalogItem.name}" tối đa ${MAX_COMBO_QTY_PER_ITEM} phần mỗi đơn.`,
      );
    }
    aggregatedCombos.set(item.comboId, nextQty);
  }

  const comboLines = [];
  for (const [comboId, quantity] of aggregatedCombos.entries()) {
    const catalogItem = comboMap.get(comboId)!;
    comboLines.push({
      comboId: catalogItem.id,
      comboName: catalogItem.name,
      quantity,
      unitPriceVnd: catalogItem.priceVnd,
    });
  }
  return comboLines;
}
