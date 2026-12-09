const DEFAULT_DELAY_MS = 220;

export function mockResponse<T>(
  produce: () => T,
  delayMs = DEFAULT_DELAY_MS,
): Promise<T> {
  return new Promise((resolve, reject) => {
    window.setTimeout(() => {
      try {
        resolve(produce());
      } catch (error) {
        reject(error);
      }
    }, delayMs);
  });
}
