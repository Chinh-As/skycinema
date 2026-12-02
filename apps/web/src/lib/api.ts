import { healthSchema } from '@skycinema/contracts';
const base = import.meta.env.VITE_API_URL || '/api/v1';
export async function apiGet(path: string) {
  const response = await fetch(base + path, { credentials: 'include' });
  if (!response.ok)
    throw new Error('Không thể kết nối API (' + response.status + ')');
  return response.json() as Promise<unknown>;
}
export async function getHealth() {
  return healthSchema.parse(await apiGet('/health'));
}
