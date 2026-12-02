import { useLocation, Link } from 'react-router-dom';
export default function Placeholder() {
  const { pathname } = useLocation();
  return (
    <section className="hero">
      <p className="eyebrow">ĐIỂM TÍCH HỢP MÔ-ĐUN</p>
      <h1>Trang đang chờ triển khai</h1>
      <p>
        Route: <code>{pathname}</code>. Chủ mô-đun bổ sung giao diện, dữ liệu,
        validation và kiểm thử tại đây.
      </p>
      <Link to="/">Về trang chủ</Link>
    </section>
  );
}
