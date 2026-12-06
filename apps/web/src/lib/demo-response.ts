import type { DemoState } from '../hooks/use-demo-state';

export function demoResponse<T>(state: DemoState, emptyValue: T): Promise<T> {
  if (state === 'loading') return new Promise(() => undefined);
  if (state === 'error') {
    return Promise.reject(new Error('Lỗi mô phỏng (?_state=error)'));
  }
  return Promise.resolve(emptyValue);
}
