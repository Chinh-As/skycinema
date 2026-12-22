declare module 'qrcode' {
  export interface QRCodeToBufferOptions {
    type?: 'png';
    width?: number;
    margin?: number;
    errorCorrectionLevel?: 'L' | 'M' | 'Q' | 'H';
  }
  export function toBuffer(
    text: string,
    options?: QRCodeToBufferOptions,
  ): Promise<Buffer>;
}
