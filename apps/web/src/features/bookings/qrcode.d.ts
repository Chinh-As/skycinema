declare module 'qrcode' {
  export function create(payload: string): {
    modules: { size: number; data: Uint8Array };
  };
}
