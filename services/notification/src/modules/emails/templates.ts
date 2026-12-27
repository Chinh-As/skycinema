import QRCode from 'qrcode';
import type { EnqueueNotificationEmail } from '@skycinema/contracts';

export interface RenderedEmail {
  subject: string;
  text: string;
  html: string;
  attachments?: Array<{
    filename: string;
    content: Buffer;
    cid: string;
    contentType: string;
  }>;
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function formatVnd(amountVnd: number): string {
  return `${new Intl.NumberFormat('vi-VN').format(Math.trunc(amountVnd))} ₫`;
}

function formatVietnamTime(iso: string): string {
  return new Intl.DateTimeFormat('vi-VN', {
    dateStyle: 'short',
    timeStyle: 'short',
    timeZone: 'Asia/Ho_Chi_Minh',
  }).format(new Date(iso));
}

function wrapLayout(title: string, bodyHtml: string): string {
  return `<!doctype html><html lang="vi"><body style="margin:0;padding:24px;background:#f0f6fc;font-family:'Be Vietnam Pro',Arial,sans-serif;color:#111d30">
  <div style="max-width:560px;margin:0 auto;background:#ffffff;border:1px solid #d5e2f0;border-radius:12px;overflow:hidden">
    <div style="background:#0c2240;color:#ffffff;padding:20px 24px">
      <div style="font-size:12px;letter-spacing:0.12em;text-transform:uppercase;opacity:0.8">SkyCinema</div>
      <h1 style="margin:6px 0 0;font-size:20px;font-weight:600">${escapeHtml(title)}</h1>
    </div>
    <div style="padding:24px;line-height:1.6;font-size:14px">${bodyHtml}</div>
    <div style="padding:14px 24px;background:#f7faff;border-top:1px solid #d5e2f0;font-size:12px;color:#52647e">
      Email tự động từ hệ thống SkyCinema. Vui lòng không trả lời trực tiếp email này.
    </div>
  </div>
</body></html>`;
}

export async function renderNotificationEmail(
  input: EnqueueNotificationEmail,
): Promise<RenderedEmail> {
  switch (input.templateKey) {
    case 'verify_email': {
      const { fullName, verificationUrl, expiresAtIso } = input.payload;
      const expiry = formatVietnamTime(expiresAtIso);
      const subject = '[SkyCinema] Xác thực địa chỉ email của bạn';
      const text = `Xin chào ${fullName},\n\nVui lòng xác thực email tại: ${verificationUrl}\nLiên kết có hiệu lực đến ${expiry} (giờ Việt Nam).`;
      const html = wrapLayout(
        'Xác thực địa chỉ email',
        `<p>Xin chào <strong>${escapeHtml(fullName)}</strong>,</p>
         <p>Cảm ơn bạn đã đăng ký tài khoản SkyCinema. Nhấn nút bên dưới để hoàn tất xác thực email:</p>
         <p style="margin:20px 0"><a href="${escapeHtml(verificationUrl)}" style="display:inline-block;background:#2056ae;color:#ffffff;text-decoration:none;padding:12px 20px;border-radius:8px;font-weight:600">Xác thực email</a></p>
         <p style="font-size:12px;color:#52647e">Liên kết có hiệu lực đến ${escapeHtml(expiry)} (Asia/Ho_Chi_Minh).</p>`,
      );
      return { subject, text, html };
    }

    case 'reset_password': {
      const { fullName, resetUrl, expiresAtIso } = input.payload;
      const expiry = formatVietnamTime(expiresAtIso);
      const subject = '[SkyCinema] Đặt lại mật khẩu tài khoản';
      const text = `Xin chào ${fullName},\n\nTruy cập liên kết sau để đặt lại mật khẩu: ${resetUrl}\nLiên kết có hiệu lực đến ${expiry} (giờ Việt Nam). Nếu bạn không yêu cầu, hãy bỏ qua email này.`;
      const html = wrapLayout(
        'Đặt lại mật khẩu',
        `<p>Xin chào <strong>${escapeHtml(fullName)}</strong>,</p>
         <p>Chúng tôi nhận được yêu cầu đặt lại mật khẩu cho tài khoản SkyCinema của bạn.</p>
         <p style="margin:20px 0"><a href="${escapeHtml(resetUrl)}" style="display:inline-block;background:#2056ae;color:#ffffff;text-decoration:none;padding:12px 20px;border-radius:8px;font-weight:600">Đặt lại mật khẩu</a></p>
         <p style="font-size:12px;color:#52647e">Liên kết có hiệu lực đến ${escapeHtml(expiry)}. Nếu bạn không yêu cầu, vui lòng bỏ qua email này.</p>`,
      );
      return { subject, text, html };
    }

    case 'booking_ticket': {
      const p = input.payload;
      const tickets = p.tickets ?? [
        {
          ticketCode: p.bookingCode,
          seatCode: p.seats.join(', '),
          qrContent: p.qrContent!,
        },
      ];
      const attachments = await Promise.all(
        tickets.map(async (ticket, index) => ({
          filename: `ticket-${p.bookingCode}-${index + 1}.png`,
          content: await QRCode.toBuffer(ticket.qrContent, {
            type: 'png',
            width: 220,
            margin: 1,
            errorCorrectionLevel: 'M',
          }),
          cid: `skycinema-ticket-qr-${index + 1}`,
          contentType: 'image/png',
        })),
      );
      const ticketsHtml = tickets
        .map(
          (ticket, index) => `<div style="text-align:center;margin:20px 0">
        <p><strong>Vé:</strong> ${escapeHtml(ticket.ticketCode)} · <strong>Ghế:</strong> ${escapeHtml(ticket.seatCode)}</p>
        <img src="cid:${attachments[index]!.cid}" alt="Mã QR vé ${escapeHtml(ticket.ticketCode)}" width="200" height="200" style="border:1px solid #d5e2f0;border-radius:8px;padding:8px;background:#fff" />
      </div>`,
        )
        .join('');
      const showtimeLabel = formatVietnamTime(p.startsAtIso);
      const seatsText = p.seats.join(', ');
      const combosHtml =
        p.combos.length > 0
          ? `<p><strong>Combo:</strong> ${p.combos.map((c) => `${escapeHtml(c.name)} × ${c.quantity}`).join(', ')}</p>`
          : '';
      const subject = `[SkyCinema] Vé điện tử ${p.bookingCode} — ${p.movieTitle}`;
      const text = `Vé điện tử SkyCinema\nMã đơn: ${p.bookingCode}\nPhim: ${p.movieTitle}\nRạp: ${p.cinemaName} — ${p.roomName}\nSuất chiếu: ${showtimeLabel}\nGhế: ${seatsText}\n${tickets.map((ticket) => `Vé: ${ticket.ticketCode} · Ghế: ${ticket.seatCode}`).join('\n')}\nTổng tiền: ${formatVnd(p.totalVnd)}`;
      const html = wrapLayout(
        `Vé điện tử · ${p.bookingCode}`,
        `<p>Cảm ơn bạn đã đặt vé tại SkyCinema. Vui lòng xuất trình mã QR dưới đây tại quầy soát vé:</p>
         ${ticketsHtml}
         <div style="background:#f7faff;border:1px solid #d5e2f0;border-radius:8px;padding:14px 16px">
           <p style="margin:4px 0"><strong>Mã đặt chỗ:</strong> ${escapeHtml(p.bookingCode)}</p>
           <p style="margin:4px 0"><strong>Phim:</strong> ${escapeHtml(p.movieTitle)}</p>
           <p style="margin:4px 0"><strong>Rạp:</strong> ${escapeHtml(p.cinemaName)} — ${escapeHtml(p.roomName)}</p>
           <p style="margin:4px 0"><strong>Suất chiếu:</strong> ${escapeHtml(showtimeLabel)}</p>
           <p style="margin:4px 0"><strong>Ghế:</strong> ${escapeHtml(seatsText)}</p>
           ${combosHtml}
           <p style="margin:8px 0 0;font-size:16px"><strong>Tổng thanh toán:</strong> ${escapeHtml(formatVnd(p.totalVnd))}</p>
         </div>`,
      );
      return {
        subject,
        text,
        html,
        attachments,
      };
    }

    case 'booking_cancelled': {
      const p = input.payload;
      if (p.isRefundUpdate) {
        const subject = `[SkyCinema] Đã hoàn tiền đơn ${p.bookingCode}`;
        const text = `Đã hoàn tiền ${formatVnd(p.refundAmountVnd)} cho đơn ${p.bookingCode}.\nThanh toán và hoàn tiền hiện là mô phỏng, không chuyển tiền thật.`;
        return {
          subject,
          text,
          html: wrapLayout(
            'Đã hoàn tiền',
            `<p>Đã hoàn tiền <strong>${escapeHtml(formatVnd(p.refundAmountVnd))}</strong> cho đơn ${escapeHtml(p.bookingCode)}.</p><p>Thanh toán và hoàn tiền hiện là mô phỏng, không chuyển tiền thật.</p>`,
          ),
        };
      }
      const subject = `[SkyCinema] Đã hủy đơn ${p.bookingCode}`;
      const text = `Đơn đặt chỗ ${p.bookingCode} đã được hủy.\nSố tiền hoàn dự kiến: ${formatVnd(p.refundAmountVnd)}\nTrạng thái hoàn tiền: ${p.refundStatus}${p.reason ? '\nLý do: ' + p.reason : ''}`;
      const html = wrapLayout(
        `Đã hủy đơn · ${p.bookingCode}`,
        `<p>Đơn đặt chỗ <strong>${escapeHtml(p.bookingCode)}</strong> của bạn đã được hủy thành công.</p>
         <p><strong>Số tiền hoàn dự kiến:</strong> ${escapeHtml(formatVnd(p.refundAmountVnd))}</p>
         <p><strong>Trạng thái hoàn tiền:</strong> ${escapeHtml(p.refundStatus)}</p>${p.reason ? `<p><strong>Lý do:</strong> ${escapeHtml(p.reason)}</p>` : ''}`,
      );
      return { subject, text, html };
    }

    case 'payment_refund_required': {
      const p = input.payload;
      const subject = `[SkyCinema] Đơn ${p.bookingCode} cần đối soát hoàn tiền`;
      const text = `Hệ thống ghi nhận thanh toán trễ cho đơn ${p.bookingCode}.\nSố tiền cần hoàn: ${formatVnd(p.refundAmountVnd)}\nTrạng thái đối soát: ${p.refundStatus}`;
      const html = wrapLayout(
        `Cần đối soát hoàn tiền · ${p.bookingCode}`,
        `<p>Hệ thống ghi nhận giao dịch thanh toán đến sau khi đơn <strong>${escapeHtml(p.bookingCode)}</strong> đã hết hạn hoặc bị hủy.</p>
         <p>Ghế sẽ không được cấp lại tự động. Đội ngũ quản lý rạp đã nhận được yêu cầu đối soát hoàn tiền cho bạn.</p>
         <p><strong>Số tiền cần hoàn:</strong> ${escapeHtml(formatVnd(p.refundAmountVnd))}</p>
         <p><strong>Trạng thái:</strong> ${escapeHtml(p.refundStatus)}</p>`,
      );
      return { subject, text, html };
    }
  }
}
