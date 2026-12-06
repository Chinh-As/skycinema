import type { UIMatch } from 'react-router-dom';
import type { PlaceholderRoute } from './route-owners';

export type RouteHandle = {
  title?: string;
  headerOverlay?: boolean;
  placeholder?: PlaceholderRoute & { area: 'customer' | 'admin' };
};

export function getHandle(match: UIMatch | undefined) {
  return match?.handle as RouteHandle | undefined;
}
