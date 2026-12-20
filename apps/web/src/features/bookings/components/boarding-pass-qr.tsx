import QRCode from 'qrcode';
export function BoardingPassQrGraphic({ payload }: { payload: string }) {
  const { modules } = QRCode.create(payload);
  const path = Array.from(modules.data, (bit, index) =>
    bit
      ? 'M' +
        (index % modules.size) +
        ' ' +
        Math.floor(index / modules.size) +
        'h1v1h-1z'
      : '',
  ).join('');
  return (
    <svg
      width="200"
      height="200"
      viewBox={[-4, -4, modules.size + 8, modules.size + 8].join(' ')}
      role="img"
      aria-label="Mã QR vé điện tử"
      className="mx-auto bg-white"
      shapeRendering="crispEdges"
    >
      <path d={path} fill="black" />
    </svg>
  );
}
