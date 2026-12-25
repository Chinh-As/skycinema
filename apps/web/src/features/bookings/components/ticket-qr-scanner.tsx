import { useEffect, useRef, useState } from 'react';
import { BrowserQRCodeReader } from '@zxing/browser';
import { Button } from '@/components/ui/button';

interface TicketQrScannerProps {
  onTicketCode: (ticketCode: string) => void;
  onClose: () => void;
}

function parseTicketCode(value: string): string | null {
  try {
    const payload: unknown = JSON.parse(value);
    if (
      typeof payload === 'object' &&
      payload !== null &&
      'ticketCode' in payload &&
      typeof payload.ticketCode === 'string' &&
      payload.ticketCode.trim()
    ) {
      return payload.ticketCode.trim();
    }
  } catch {
    return null;
  }
  return null;
}

export function TicketQrScanner({
  onTicketCode,
  onClose,
}: TicketQrScannerProps) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const [message, setMessage] = useState('Đang yêu cầu quyền camera…');
  const [cameraError, setCameraError] = useState(false);

  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;
    const reader = new BrowserQRCodeReader();
    let active = true;
    let stopped = false;
    let controls:
      Awaited<ReturnType<typeof reader.decodeFromVideoDevice>> | undefined;
    const stop = () => {
      if (stopped) return;
      stopped = true;
      controls?.stop();
      const stream = video.srcObject;
      if (typeof MediaStream !== 'undefined' && stream instanceof MediaStream) {
        stream.getTracks().forEach((track) => track.stop());
      }
      video.srcObject = null;
    };

    void reader
      .decodeFromVideoDevice(
        undefined,
        video,
        (result, _error, currentControls) => {
          controls = currentControls;
          if (!active || !result) return;
          const ticketCode = parseTicketCode(result.getText());
          if (!ticketCode) {
            setMessage(
              'Mã QR không chứa mã vé hợp lệ. Hãy thử lại hoặc nhập mã thủ công.',
            );
            return;
          }
          stop();
          onTicketCode(ticketCode);
        },
      )
      .then((startedControls) => {
        controls = startedControls;
        if (!active) startedControls.stop();
        else setMessage('Đưa mã QR của vé vào khung hình.');
      })
      .catch((error: unknown) => {
        if (!active) return;
        setCameraError(true);
        const name = error instanceof Error ? error.name : '';
        setMessage(
          name === 'NotAllowedError' || name === 'SecurityError'
            ? 'Bạn đã từ chối quyền camera. Hãy cấp quyền trong trình duyệt hoặc nhập mã vé thủ công.'
            : name === 'NotFoundError'
              ? 'Không tìm thấy camera trên thiết bị này. Hãy nhập mã vé thủ công.'
              : 'Không thể mở camera. Kiểm tra quyền truy cập hoặc nhập mã vé thủ công.',
        );
      });

    return () => {
      active = false;
      stop();
    };
  }, [onTicketCode]);

  return (
    <section
      aria-label="Quét mã QR vé"
      className="space-y-3 rounded-control border border-border bg-muted p-4"
    >
      <video
        ref={videoRef}
        className="max-h-72 w-full rounded-control bg-black object-contain"
        muted
        playsInline
      />
      <p
        role={cameraError ? 'alert' : 'status'}
        className={
          cameraError
            ? 'text-sm text-destructive'
            : 'text-sm text-muted-foreground'
        }
      >
        {message}
      </p>
      <Button type="button" variant="outline" onClick={onClose}>
        Đóng camera
      </Button>
    </section>
  );
}
