import { isInDanger, toPlainWords } from './assistant-intent';
import type { AnswerLink, AssistantAnswer } from './types';
import type { Voice } from './assistant-voice';

const ENGLISH: Record<string, string> = {
  'Tra cứu vé': 'Look up a booking',
  'Vé của tôi (cần đăng nhập)': 'My tickets (sign-in needed)',
  'Đăng nhập': 'Sign in',
  'Mã đặt chỗ ở đâu?': 'Where is my booking code?',
  'Chưa nhận được email vé': "I haven't received my ticket email",
  'Giữ ghế được bao lâu?': 'How long are seats held?',
  'Đặt tối đa mấy ghế?': 'What is the maximum seats per booking?',
  'Có những loại ghế nào?': 'What types of seats are there?',
  'Vé gửi về đâu?': 'Where will I receive my tickets?',
  'Vào rạp cần mang gì?': 'What should I bring to the cinema?',
};

type HelpTopic = {
  id: string;
  pattern: RegExp;
  text: string;
  english: string;
  links?: AnswerLink[];
  suggestions?: string[];
};

const LOOKUP: AnswerLink = { label: 'Tra cứu vé', to: '/lookup' };
const MY_BOOKINGS: AnswerLink = {
  label: 'Vé của tôi (cần đăng nhập)',
  to: '/bookings',
};

const TOPICS: HelpTopic[] = [
  {
    id: 'missing-email',
    pattern:
      /\b(chua|khong|ko)( \w+)? (nhan|thay)( \w+)? (email|mail|thu|ve|ma)\b|\b(did not|didn t|haven t|have not|not|never)( \w+)? (received?|got|get)( \w+){0,3} (email|tickets?|code)\b/,
    text: 'Vé chỉ được gửi sau khi thanh toán được xác nhận. Bạn xem lại mục thư rác, tìm thư có tiêu đề "[SkyCinema] Vé điện tử" nhé. Không cần đợi email: trang Tra cứu vé mở được vé bằng mã đặt chỗ và email đã nhập, còn nếu lúc đặt bạn đã đăng nhập thì vé nằm ở Vé của tôi.',
    english:
      'Tickets are only sent once your payment is confirmed. Please check your spam folder for an email titled "[SkyCinema] Vé điện tử". You don\'t have to wait for it: the lookup page opens your ticket with the booking code and the email you entered. If you were signed in when booking, it is also in My tickets.',
    links: [LOOKUP, MY_BOOKINGS],
    suggestions: ['Mã đặt chỗ ở đâu?'],
  },
  {
    id: 'booking-code',
    pattern:
      /\bma (dat cho|dat ve|ve|don)( \w+)? (o dau|la gi|tim|lay|nam|nhu the nao)\b|\b(quen|mat|tim|lay)( \w+)? ma (dat cho|dat ve|ve|don)\b|\b(where|what|find|lost|forgot)( \w+){0,3} booking code\b/,
    text: 'Mã đặt chỗ bắt đầu bằng "SKC-". Mã hiện ở trang kết quả thanh toán, trong email vé và ở trang chi tiết vé. Nếu mất mã mà lúc đặt bạn đã đăng nhập, bạn mở Vé của tôi để xem lại.',
    english:
      'Your booking code starts with "SKC-". You can find it on the payment result page, in the ticket email and on the ticket page. If you lost it but were signed in when booking, open My tickets.',
    links: [LOOKUP, MY_BOOKINGS],
    suggestions: ['Chưa nhận được email vé'],
  },
  {
    id: 'payment-failed',
    pattern:
      /\b(thanh toan|giao dich|tra tien|chuyen khoan)( \w+){0,2} (loi|that bai|khong duoc|chua duoc|khong thanh cong|chua thanh cong)\b|\b(loi|khong) thanh toan( duoc)?\b|\btru tien\b|\bpayment( \w+){0,2} (failed|error|declined|not working)\b|\b(can t|cannot|unable to) pay\b/,
    text: 'Nếu ghế còn trong thời gian giữ, bạn mở lại đơn rồi bấm "Tiếp tục thanh toán". Quá thời gian giữ thì ghế được trả lại, bạn chọn suất và đặt lại từ đầu nhé. Nếu thanh toán được ghi nhận sau khi đơn đã hết hạn, đơn không được khôi phục và khoản đó được hoàn tiền giả lập. SkyCinema đang mô phỏng thanh toán, không trừ tiền thật.',
    english:
      'If your seats are still on hold, reopen the order and press "Tiếp tục thanh toán" (continue payment). After the hold ends the seats are released, so please choose a showtime and book again. If a payment is recorded after the order has expired, the order is not restored and you get a simulated refund. Payments on SkyCinema are simulated, so no real money is charged.',
    links: [MY_BOOKINGS, LOOKUP],
    suggestions: ['Giữ ghế được bao lâu?'],
  },
  {
    id: 'hold-time',
    pattern:
      /\bgiu (ghe|cho|ve)\b.*\b(bao lau|may phut|bao nhieu phut|den khi nao|toi khi nao)\b|\bhet (han|gio|thoi gian) giu\b|\bhow long( \w+){0,4} (hold|held|keep|kept|reserved)\b/,
    text: 'Ghế được giữ tối đa 5 phút để bạn điền thông tin và thanh toán. Hết giờ thì ghế tự trả lại cho người khác. SkyCinema ngừng bán online 15 phút trước giờ chiếu, nên đặt sát giờ thì thời gian giữ có thể ngắn hơn.',
    english:
      'Seats are held for up to 5 minutes while you enter your details and pay, then they are released. Online sales stop 15 minutes before the showtime, so a late booking may be held for less time.',
    suggestions: ['Đặt tối đa mấy ghế?'],
  },
  {
    id: 'seat-limit',
    pattern:
      /\b(toi da|nhieu nhat)( \w+){0,2} (ghe|ve|cho)\b|\b(dat|mua|chon) duoc( toi da)? (may|bao nhieu) (ghe|ve|cho)\b|\b(maximum|max|how many)( \w+){0,2} (seats?|tickets?)( \w+){0,2} (book|buy|per)\b/,
    text: 'Mỗi lượt đặt được tối đa 8 chỗ, ghế đôi tính là 2 chỗ. Nhóm đông hơn thì bạn chia thành nhiều lượt đặt nhé.',
    english:
      'Each booking can have up to 8 seats. A couple seat counts as 2. Larger groups can make more than one booking.',
    suggestions: ['Có những loại ghế nào?'],
  },
  {
    id: 'seat-types',
    pattern:
      /\b(loai ghe|(co|nhung)( \w+)? loai ve|ky hieu ghe|mau ghe|chu thich ghe)\b|\bghe (vip|doi|thuong)( \w+)? (la gi|khac|the nao|nhu the nao)\b|\b(seat types?|types? of seats?|kinds? of seats?)\b|\bwhat( is| are)?( a)? (vip|couple) seats?\b/,
    text: 'Phòng chiếu có thể có ghế thường, ghế VIP và ghế đôi. Ghế đôi bán theo cặp nên tính là 2 chỗ. Có suất tính giá riêng cho người lớn và HSSV-U22, bạn chọn loại vé ở trang chọn ghế. Chú thích dưới sơ đồ cho biết màu và giá của từng loại ghế.',
    english:
      'A room may have standard, VIP and couple seats. Couple seats are sold in pairs, so they count as 2 seats. Some showtimes have separate adult and student (HSSV-U22) prices, which you choose on the seat page. The legend under the seat map shows the colour and price of each type.',
    suggestions: ['Đặt tối đa mấy ghế?', 'Giữ ghế được bao lâu?'],
  },
  {
    id: 'cancel',
    pattern:
      /\b(huy|doi|hoan|tra)( \w+)? (ve|suat|don|tien|cho)\b.*\b(duoc khong|duoc ko|the nao|lam sao|ra sao|khi nao|bao lau|o dau|mat phi)\b|\bchinh sach (huy|doi|hoan)\b|\b(can i|how do i|how to|how can i|could i)( \w+){0,2} (cancel|refund|change|exchange)\b|\b(cancellation|refund) policy\b/,
    text: 'Vé đã thanh toán hủy được trước giờ chiếu ít nhất 60 phút, nếu vé chưa soát, và được hoàn tiền giả lập toàn bộ. SkyCinema đang mô phỏng thanh toán nên không có tiền thật được trừ hay hoàn. Bạn mở chi tiết vé rồi bấm "Hủy đặt chỗ". SkyCinema chưa có chức năng đổi vé, nên muốn đổi suất thì bạn hủy vé cũ và đặt lại.',
    english:
      'You can cancel a paid ticket up to 60 minutes before the showtime if it has not been scanned, and you get a full simulated refund. Payments on SkyCinema are simulated, so no real money is charged or returned. Open the ticket page and press "Hủy đặt chỗ" (cancel booking). Tickets can\'t be exchanged, so to change showtime please cancel and book again.',
    links: [LOOKUP, MY_BOOKINGS],
  },
  {
    id: 'sign-in',
    pattern:
      /\b(can|phai|bat buoc|khong)( \w+)? (dang nhap|dang ky|tai khoan)\b|\b(need|have|required?)( \w+){0,3} (sign in|log in|login|account|register)\b/,
    text: 'Bạn không cần đăng nhập để đặt vé, chỉ cần nhập họ tên, số điện thoại và email nhận vé. Đăng nhập trước khi đặt thì vé được lưu ở Vé của tôi, xem lại dễ hơn.',
    english:
      "You don't need an account. Just enter your name, phone number and an email for the tickets. If you sign in before booking, your tickets are also saved in My tickets.",
    links: [{ label: 'Đăng nhập', to: '/login' }],
    suggestions: ['Vé gửi về đâu?'],
  },
  {
    id: 'at-the-cinema',
    pattern:
      /\b(vao|den|toi|ra) rap\b.*\b(mang|dua|can|xuat trinh)\b|\b(soat ve|check in|checkin|ma qr)\b.*\b(the nao|lam sao|o dau|can gi|dung|de lam gi)\b|\bwhat( \w+){0,4} bring\b|\b(use|scan|show)( \w+){0,2} qr\b|\bcheck in\b/,
    text: 'Bạn chỉ cần đưa mã QR hoặc mã vé tại quầy soát vé, nên tới trước giờ chiếu 15 phút nhé. Mỗi vé chỉ soát được một lần. Mã QR có trong email vé và ở trang chi tiết vé.',
    english:
      'Just show your QR code or ticket code at the check-in counter, so please arrive 15 minutes early. Each ticket can be scanned once. The QR code is in the ticket email and on the ticket page.',
    links: [LOOKUP, MY_BOOKINGS],
  },
  {
    id: 'ticket-delivery',
    pattern:
      /\bve( \w+){0,3} gui( \w+)? (dau|qua dau|the nao|bang gi)\b|\bnhan ve( \w+)? (dau|the nao|bang cach|lam sao)\b|\b(where|how)( \w+){0,4} (receive|get|sent)( \w+){0,2}( tickets?)?\b/,
    text: 'Sau khi thanh toán được xác nhận, vé QR được gửi về email bạn nhập ở bước thông tin. Nếu bạn đã đăng nhập thì vé gửi về email tài khoản và có thêm ở Vé của tôi.',
    english:
      'Once your payment is confirmed, the QR ticket is sent to the email you entered. If you were signed in, it goes to your account email and also appears in My tickets.',
    links: [LOOKUP],
    suggestions: ['Vào rạp cần mang gì?'],
  },
];

export function helpTopicOf(question: string) {
  if (isInDanger(question)) return null;
  const plain = toPlainWords(question);
  return TOPICS.find(({ pattern }) => pattern.test(plain)) ?? null;
}

export function helpAnswer(
  question: string,
  { language, say }: Voice,
): AssistantAnswer | null {
  const topic = helpTopicOf(question);
  if (!topic) return null;
  const label = (value: string) => say(value, ENGLISH[value] ?? value);
  return {
    source: null,
    language,
    lead: [{ text: say(topic.text, topic.english) }],
    segments: [],
    movies: [],
    links: (topic.links ?? []).map((link) => ({
      ...link,
      label: label(link.label),
    })),
    suggestions: (topic.suggestions ?? []).map(label),
  };
}
