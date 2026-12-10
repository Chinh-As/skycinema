import { useSearchParams } from 'react-router-dom';

export const DEMO_STATES = ['loading', 'empty', 'error'] as const;
export type DemoState = (typeof DEMO_STATES)[number];

const DEMO_PAGE_SIZES = [2, 4, 6, 8, 12];

export function useDemoState() {
  const [searchParams] = useSearchParams();
  if (!import.meta.env.DEV) {
    return { state: null, pageSize: null };
  }
  const rawState = searchParams.get('_state');
  const rawPageSize = Number(searchParams.get('_pageSize'));
  return {
    state: (DEMO_STATES as readonly string[]).includes(rawState ?? '')
      ? (rawState as DemoState)
      : null,
    pageSize: DEMO_PAGE_SIZES.includes(rawPageSize) ? rawPageSize : null,
  };
}
