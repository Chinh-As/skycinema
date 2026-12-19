import {
  comboCatalogItemSchema,
  type ComboCatalogItem,
} from '@skycinema/contracts';
import type { Knex } from 'knex';
import { z } from 'zod';

export type ComboCatalogSource = 'cinemas_api' | 'seeded_fallback';

export interface ComboCatalogResult {
  source: ComboCatalogSource;
  combos: ComboCatalogItem[];
}

export interface ComboCatalogProvider {
  listActiveCombos(): Promise<ComboCatalogResult>;
}

const DEFAULT_SEEDED_COMBOS: readonly ComboCatalogItem[] = [
  {
    id: 'combo-solo',
    name: 'Combo Sky Solo',
    description: '1 bắp ngọt lớn + 1 nước ngọt 22oz',
    priceVnd: 79_000,
    isActive: true,
  },
  {
    id: 'combo-couple',
    name: 'Combo Sky Couple',
    description: '1 bắp ngọt lớn + 2 nước ngọt 22oz',
    priceVnd: 139_000,
    isActive: true,
  },
  {
    id: 'combo-family',
    name: 'Combo Sky Family',
    description: '2 bắp ngọt lớn + 4 nước ngọt 22oz',
    priceVnd: 229_000,
    isActive: true,
  },
];

export class SeededComboCatalogProvider implements ComboCatalogProvider {
  private readonly combos: ComboCatalogItem[];

  constructor(customCombos?: readonly ComboCatalogItem[]) {
    this.combos = (customCombos ?? DEFAULT_SEEDED_COMBOS).map((item) => ({
      ...item,
    }));
  }

  async listActiveCombos(): Promise<ComboCatalogResult> {
    return {
      source: 'seeded_fallback',
      combos: this.combos
        .filter((item) => item.isActive)
        .map((item) => ({ ...item })),
    };
  }
}

const upstreamCombosPayloadSchema = z.object({
  data: z.union([
    z.array(comboCatalogItemSchema),
    z.object({ combos: z.array(comboCatalogItemSchema) }),
  ]),
});

export class CinemasApiComboCatalogProvider implements ComboCatalogProvider {
  private readonly baseUrl: string;
  private readonly fallback: ComboCatalogProvider;
  private readonly fetchFn: typeof fetch;

  constructor(
    baseUrl: string,
    fallback: ComboCatalogProvider = new SeededComboCatalogProvider(),
    fetchFn: typeof fetch = fetch,
  ) {
    this.baseUrl = baseUrl.replace(/\/+$/, '');
    this.fallback = fallback;
    this.fetchFn = fetchFn;
  }

  async listActiveCombos(): Promise<ComboCatalogResult> {
    const url = `${this.baseUrl}/api/v1/combos`;
    try {
      const response = await this.fetchFn(url, {
        headers: { Accept: 'application/json' },
        signal: AbortSignal.timeout(3000),
      });

      if (!response.ok) {
        return this.fallback.listActiveCombos();
      }

      const json: unknown = await response.json();
      const parsed = upstreamCombosPayloadSchema.safeParse(json);
      if (!parsed.success) {
        return this.fallback.listActiveCombos();
      }

      const rawCombos = Array.isArray(parsed.data.data)
        ? parsed.data.data
        : parsed.data.data.combos;
      const active = rawCombos.filter((c) => c.isActive);
      return {
        source: 'cinemas_api',
        combos: active,
      };
    } catch {
      return this.fallback.listActiveCombos();
    }
  }
}

export class KnexComboCatalogProvider implements ComboCatalogProvider {
  private readonly db: Knex;
  private readonly fallback: ComboCatalogProvider;

  constructor(
    db: Knex,
    fallback: ComboCatalogProvider = new SeededComboCatalogProvider(),
  ) {
    this.db = db;
    this.fallback = fallback;
  }

  async listActiveCombos(): Promise<ComboCatalogResult> {
    try {
      const rows = await this.db('combos')
        .where({ is_active: true })
        .orderBy('code', 'asc')
        .select('id', 'name', 'description', 'price_vnd', 'is_active');

      if (!rows || rows.length === 0) {
        return this.fallback.listActiveCombos();
      }

      return {
        source: 'cinemas_api',
        combos: rows.map((row) => ({
          id: String(row.id),
          name: String(row.name),
          description: String(row.description ?? ''),
          priceVnd: Number(row.price_vnd),
          isActive: Boolean(row.is_active),
        })),
      };
    } catch {
      return this.fallback.listActiveCombos();
    }
  }
}

export function createDefaultComboCatalogProvider(
  cinemasApiBaseUrl?: string,
): ComboCatalogProvider {
  const fallback = new SeededComboCatalogProvider();
  if (cinemasApiBaseUrl && cinemasApiBaseUrl.trim().length > 0) {
    return new CinemasApiComboCatalogProvider(cinemasApiBaseUrl, fallback);
  }
  return fallback;
}
