export function escapeHtml(value: string) {
  return value.replace(
    /[&<>"']/g,
    (c) =>
      ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[
        c
      ]!,
  );
}
export function renderDemoEmail(fullName: string) {
  return {
    subject: 'SkyCinema — Email thử nghiệm',
    text:
      'Xin chào ' +
      fullName +
      '! Đây là email thử nghiệm SkyCinema qua Mailpit. Không phải vé hoặc xác thực tài khoản.',
    html:
      '<!doctype html><html lang="vi"><body style="font-family:Arial,sans-serif;background:#f0f9ff;color:#0f172a;padding:24px"><main style="max-width:560px;margin:auto;background:#fff;padding:24px;border-radius:16px"><h1 style="color:#0369a1">SkyCinema</h1><h2>Xin chào ' +
      escapeHtml(fullName) +
      '!</h2><p>Đây là email thử nghiệm gửi qua Mailpit.</p><p>Thư này không phải vé và không xác thực tài khoản.</p><p>Chọn phim hay, đặt vé ngay.</p></main></body></html>',
  };
}
