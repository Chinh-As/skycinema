import type { AuthEmailTemplate } from '@skycinema/contracts';
import { escapeHtml } from '../demo-email/template';

function formatExpiryVi(isoDate: string): string {
  const date = new Date(isoDate);
  if (Number.isNaN(date.getTime())) {
    return isoDate;
  }
  return date.toLocaleString('vi-VN', {
    dateStyle: 'short',
    timeStyle: 'short',
    timeZone: 'Asia/Ho_Chi_Minh',
  });
}

export function renderAuthEmail(input: {
  template: AuthEmailTemplate;
  fullName: string;
  actionUrl: string;
  expiresAt: string;
}): { subject: string; text: string; html: string } {
  if (!/^https?:\/\//i.test(input.actionUrl)) {
    throw new Error('Action URL must use http or https');
  }

  const safeName = escapeHtml(input.fullName);
  const safeUrl = escapeHtml(input.actionUrl);
  const formattedExpiry = formatExpiryVi(input.expiresAt);
  const safeExpiry = escapeHtml(formattedExpiry);

  if (input.template === 'verify_email') {
    return {
      subject: '[SkyCinema] Xác thực địa chỉ email tài khoản',
      text:
        `Xin chào ${input.fullName},\n\n` +
        `Cảm ơn bạn đã đăng ký tài khoản SkyCinema. Vui lòng mở liên kết sau để xác thực email (hết hạn lúc ${formattedExpiry}):\n` +
        `${input.actionUrl}\n\n` +
        'Nếu bạn không thực hiện đăng ký này, hãy bỏ qua email này.',
      html:
        '<!doctype html><html lang="vi"><body style="font-family:Arial,sans-serif;background:#f0f9ff;color:#0f172a;padding:24px">' +
        '<main style="max-width:560px;margin:auto;background:#ffffff;padding:24px;border-radius:16px;border:1px solid #bae6fd">' +
        `<h1 style="color:#0369a1;margin-top:0">SkyCinema</h1>` +
        `<h2>Xin chào ${safeName}!</h2>` +
        '<p>Cảm ơn bạn đã đăng ký tài khoản tại SkyCinema. Vui lòng nhấn nút bên dưới để xác thực email và kích hoạt tài khoản:</p>' +
        `<p style="margin:24px 0"><a href="${safeUrl}" style="display:inline-block;background:#0284c7;color:#ffffff;text-decoration:none;padding:12px 20px;border-radius:10px;font-weight:600">Xác thực email</a></p>` +
        `<p style="font-size:13px;color:#475569">Liên kết có hiệu lực đến <strong>${safeExpiry}</strong>. Nếu nút không hoạt động, hãy sao chép đường dẫn sau vào trình duyệt:</p>` +
        `<p style="font-size:12px;word-break:break-all;color:#0369a1">${safeUrl}</p>` +
        '<p style="font-size:12px;color:#64748b">Nếu bạn không yêu cầu đăng ký tài khoản, bạn có thể bỏ qua email này.</p>' +
        '</main></body></html>',
    };
  }

  return {
    subject: '[SkyCinema] Yêu cầu đặt lại mật khẩu',
    text:
      `Xin chào ${input.fullName},\n\n` +
      `Hệ thống nhận được yêu cầu đặt lại mật khẩu cho tài khoản SkyCinema của bạn. Vui lòng mở liên kết sau để tạo mật khẩu mới (hết hạn lúc ${formattedExpiry}):\n` +
      `${input.actionUrl}\n\n` +
      'Nếu bạn không yêu cầu đặt lại mật khẩu, vui lòng bỏ qua email này.',
    html:
      '<!doctype html><html lang="vi"><body style="font-family:Arial,sans-serif;background:#f0f9ff;color:#0f172a;padding:24px">' +
      '<main style="max-width:560px;margin:auto;background:#ffffff;padding:24px;border-radius:16px;border:1px solid #bae6fd">' +
      '<h1 style="color:#0369a1;margin-top:0">SkyCinema</h1>' +
      `<h2>Xin chào ${safeName}!</h2>` +
      '<p>Chúng tôi nhận được yêu cầu đặt lại mật khẩu cho tài khoản SkyCinema của bạn. Nhấn nút bên dưới để đặt mật khẩu mới:</p>' +
      `<p style="margin:24px 0"><a href="${safeUrl}" style="display:inline-block;background:#0284c7;color:#ffffff;text-decoration:none;padding:12px 20px;border-radius:10px;font-weight:600">Đặt lại mật khẩu</a></p>` +
      `<p style="font-size:13px;color:#475569">Liên kết có hiệu lực đến <strong>${safeExpiry}</strong>. Nếu nút không hoạt động, hãy sao chép đường dẫn sau:</p>` +
      `<p style="font-size:12px;word-break:break-all;color:#0369a1">${safeUrl}</p>` +
      '<p style="font-size:12px;color:#64748b">Nếu bạn không yêu cầu đặt lại mật khẩu, hãy bỏ qua thư này để giữ an toàn tài khoản.</p>' +
      '</main></body></html>',
  };
}
