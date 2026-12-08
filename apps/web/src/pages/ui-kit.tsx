import { Play, Plus, Ticket } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { Logo } from '../components/brand/logo';
import { SkyModeOptions } from '../components/sky/sky-mode-options';
import { AGE_RATINGS, AgeRatingBadge } from '../components/ui/age-rating-badge';
import { Badge } from '../components/ui/badge';
import { Button } from '../components/ui/button';
import { Dialog } from '../components/ui/dialog';
import { Drawer } from '../components/ui/drawer';
import { EmptyState } from '../components/ui/empty-state';
import { Field } from '../components/ui/field';
import { Input, Textarea } from '../components/ui/input';
import { Pagination } from '../components/ui/pagination';
import { Select } from '../components/ui/select';
import { Skeleton, SkeletonGroup } from '../components/ui/skeleton';
import { Table } from '../components/ui/table';
import { Tabs, tabPanelProps } from '../components/ui/tabs';
import { useToast } from '../components/ui/toast-context';
import { usePreviewSession } from '../app/preview-session-context';
import { useReducedMotion } from '../hooks/use-reduced-motion';
import {
  formatDate,
  formatDayMonth,
  formatPrice,
  formatTime,
  formatWeekday,
} from '../lib/format';
import { SKY_MODE_LABELS, useSkyMode } from '../theme/sky-mode-context';

const SWATCHES = [
  ['primary', 'Nút chính, chữ chính'],
  ['background', 'Mặt trang'],
  ['card', 'Thẻ, form'],
  ['muted-foreground', 'Chữ phụ'],
  ['border', 'Đường kẻ thẻ, bảng'],
  ['field', 'Viền ô nhập'],
  ['accent', 'Nền đang chọn'],
  ['accent-foreground', 'Chữ trên nền đang chọn'],
  ['highlight', 'Gạch nhấn, focus'],
] as const;

const MOVIE_TABS = [
  { value: 'now', label: 'Đang chiếu' },
  { value: 'soon', label: 'Sắp chiếu' },
] as const;

const GROUP_TABS = [
  { value: 'movie', label: 'Theo phim' },
  { value: 'cinema', label: 'Theo rạp' },
] as const;

function Section({
  id,
  title,
  children,
}: {
  id: string;
  title: string;
  children: ReactNode;
}) {
  return (
    <section
      aria-labelledby={id}
      className="grid gap-5 border-t border-border py-10"
    >
      <h2 id={id} className="font-display text-3xl">
        {title}
      </h2>
      {children}
    </section>
  );
}

export default function UiKit() {
  const { mode } = useSkyMode();
  const reducedMotion = useReducedMotion();
  const { toast } = useToast();
  const session = usePreviewSession();
  const [movieTab, setMovieTab] = useState<'now' | 'soon'>('now');
  const [groupTab, setGroupTab] = useState<'movie' | 'cinema'>('movie');
  const [page, setPage] = useState(2);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [confirmBusy, setConfirmBusy] = useState(false);
  const [drawerSide, setDrawerSide] = useState<'left' | 'right' | null>(null);

  function confirmDeactivate() {
    setConfirmBusy(true);
    window.setTimeout(() => {
      setConfirmBusy(false);
      setConfirmOpen(false);
      toast({
        variant: 'success',
        title: 'Đã ngừng hoạt động phim',
        description: 'Đã cập nhật dữ liệu mẫu trong phiên xem trước.',
      });
    }, 1200);
  }

  return (
    <div className="min-h-dvh bg-background text-foreground">
      <header className="sticky top-0 z-40 border-b border-border bg-card/95 backdrop-blur">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-4 px-4 py-3 sm:px-8">
          <Link to="/" aria-label="SkyCinema, về trang chủ">
            <Logo />
          </Link>
          <div className="flex flex-wrap items-center gap-4">
            <p className="text-sm text-muted-foreground">
              Chế độ:{' '}
              <strong className="text-foreground">
                {SKY_MODE_LABELS[mode]}
              </strong>{' '}
              · Giảm chuyển động:{' '}
              <strong className="text-foreground">
                {reducedMotion ? 'Bật' : 'Tắt'}
              </strong>
            </p>
            <SkyModeOptions orientation="horizontal" className="w-72" />
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-4 pb-24 sm:px-8">
        <div className="grid gap-3 py-10">
          <Badge tone="highlight" className="w-fit">
            Chỉ có khi chạy dev
          </Badge>
          <h1 className="font-display text-[39px] leading-tight sm:text-[51px]">
            Bộ thành phần SkyCinema
          </h1>
          <p className="max-w-2xl text-base leading-7 text-muted-foreground">
            Trang kiểm tra token, 3 chế độ trời và component nền. Dùng phím Tab
            để xem vòng focus, Escape để đóng Dialog và Drawer.
          </p>
        </div>

        <Section id="xem-truoc" title="Chế độ xem trước">
          <p className="max-w-2xl text-base leading-7 text-muted-foreground">
            Bật để xem header có avatar và menu tài khoản. Chỉ đổi giao diện
            trong phiên trình duyệt này, không đăng nhập thật và không cấp
            quyền.
          </p>
          <div className="flex flex-wrap items-center gap-3">
            <Button
              variant={session.signedIn ? 'secondary' : 'default'}
              onClick={session.signedIn ? session.signOut : session.signIn}
            >
              {session.signedIn
                ? 'Tắt xem trước đăng nhập'
                : 'Bật xem trước đăng nhập'}
            </Button>
            <Button asChild variant="link">
              <Link to="/">Mở trang chủ để xem header</Link>
            </Button>
          </div>
        </Section>

        <Section id="mau" title="Màu theo chế độ">
          <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
            {SWATCHES.map(([token, usage]) => (
              <li
                key={token}
                className="overflow-hidden rounded-panel border border-border bg-card"
              >
                <div
                  className="h-14"
                  style={{ background: `var(--${token})` }}
                />
                <div className="grid gap-0.5 p-3">
                  <code className="text-xs font-semibold">{token}</code>
                  <span className="text-xs text-muted-foreground">{usage}</span>
                </div>
              </li>
            ))}
          </ul>
          <div className="h-24 rounded-banner bg-linear-to-b from-sky-from to-sky-to p-5">
            <p className="font-display text-3xl">Dải trời của trang khách</p>
          </div>
        </Section>

        <Section id="chu" title="Chữ">
          <div className="grid gap-3">
            <p className="font-display text-[39px] leading-tight sm:text-[51px]">
              Phim · Lịch chiếu
            </p>
            <p className="font-display text-2xl">
              Mùa Hoa Đá · Đặt vé nhanh · Phim nổi bật
            </p>
            <p className="text-base leading-7">
              Be Vietnam Pro 400: Mùa hoa nở, một cô gái trở về bản làng vùng
              cao để tìm lại khu vườn của mẹ.
            </p>
            <p className="text-sm font-semibold">
              Be Vietnam Pro 600: nhãn, nút, tiêu đề nhỏ
            </p>
            <p className="text-sm text-muted-foreground">
              Chữ phụ: 98 phút · Khởi chiếu 18/12/2026
            </p>
          </div>
        </Section>

        <Section id="nut" title="Nút">
          <div className="flex flex-wrap items-center gap-3">
            <Button>
              <Ticket aria-hidden="true" />
              Đặt vé
            </Button>
            <Button variant="secondary">
              <Play aria-hidden="true" />
              Xem trailer
            </Button>
            <Button variant="outline">Xóa bộ lọc</Button>
            <Button variant="ghost">Hủy</Button>
            <Button variant="link">Xem tất cả</Button>
            <Button variant="danger">Xóa phim</Button>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <Button size="sm">Nhỏ</Button>
            <Button size="lg">Lớn</Button>
            <Button size="icon" aria-label="Thêm phim">
              <Plus aria-hidden="true" />
            </Button>
            <Button disabled>Chọn ghế</Button>
            <Button loading>Đang lưu</Button>
          </div>
          <div className="surface-dark flex flex-wrap items-center gap-3 rounded-banner bg-navy p-5">
            <Button variant="light">Chi tiết</Button>
            <Button variant="light">
              <Play aria-hidden="true" />
              Xem trailer
            </Button>
            <span className="text-sm text-cream">
              Nền tối: focus đổi sang màu kem
            </span>
          </div>
        </Section>

        <Section id="nhan" title="Nhãn">
          <div className="flex flex-wrap items-center gap-2">
            <Badge tone="highlight">Đang chiếu</Badge>
            <Badge tone="highlight">Sắp chiếu</Badge>
            <Badge tone="active">Đang hoạt động</Badge>
            <Badge tone="draft">Nháp</Badge>
            <Badge tone="inactive">Ngừng hoạt động</Badge>
            <Badge tone="locked">Hết chỗ</Badge>
            <Badge tone="danger">Lỗi</Badge>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {AGE_RATINGS.map((rating) => (
              <AgeRatingBadge key={rating} rating={rating} />
            ))}
            <span className="text-sm text-muted-foreground">
              Rê chuột để xem mô tả phân loại
            </span>
          </div>
        </Section>

        <Section id="o-nhap" title="Ô nhập">
          <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            <Field label="Tìm kiếm" hint="Nhập tên phim, có dấu hoặc không dấu">
              {(control) => (
                <Input {...control} placeholder="Tìm theo tên phim" />
              )}
            </Field>
            <Field
              label="Thời lượng (phút)"
              required
              error="Thời lượng phải lớn hơn 0"
            >
              {(control) => (
                <Input {...control} type="number" defaultValue={0} required />
              )}
            </Field>
            <Field label="Rạp">
              {(control) => (
                <Select {...control} defaultValue="all">
                  <option value="all">Tất cả rạp</option>
                  <option value="q1">SkyCinema Quận 1</option>
                  <option value="td">SkyCinema Thủ Đức</option>
                </Select>
              )}
            </Field>
            <Field label="Suất chiếu">
              {(control) => (
                <Select {...control} disabled defaultValue="">
                  <option value="">Chọn phim trước</option>
                </Select>
              )}
            </Field>
            <Field label="Mô tả" className="sm:col-span-2">
              {(control) => (
                <Textarea
                  {...control}
                  defaultValue="Mùa hoa nở, một cô gái trở về bản làng vùng cao để tìm lại khu vườn của mẹ."
                />
              )}
            </Field>
          </div>
        </Section>

        <Section id="tab" title="Tab">
          <div className="grid gap-6">
            <div>
              <Tabs
                idBase="kit-movie"
                label="Danh sách phim"
                variant="display"
                items={MOVIE_TABS}
                value={movieTab}
                onValueChange={setMovieTab}
              />
              <div
                {...tabPanelProps('kit-movie', movieTab)}
                className="py-4 text-sm text-muted-foreground"
              >
                {movieTab === 'now'
                  ? 'Nội dung tab Đang chiếu'
                  : 'Nội dung tab Sắp chiếu'}
              </div>
            </div>
            <div>
              <Tabs
                idBase="kit-group"
                label="Nhóm lịch chiếu"
                variant="segmented"
                items={GROUP_TABS}
                value={groupTab}
                onValueChange={setGroupTab}
              />
              <div
                {...tabPanelProps('kit-group', groupTab)}
                className="py-4 text-sm text-muted-foreground"
              >
                Đang nhóm {groupTab === 'movie' ? 'theo phim' : 'theo rạp'}.
                Dùng phím mũi tên trái / phải để đổi tab.
              </div>
            </div>
          </div>
        </Section>

        <Section id="phan-trang" title="Phân trang">
          <Pagination page={page} pageCount={12} onPageChange={setPage} />
          <Pagination
            page={1}
            pageCount={3}
            hrefFor={(target) => `/_ui?page=${target}`}
          />
        </Section>

        <Section id="dang-tai" title="Đang tải (skeleton mây lướt)">
          <SkeletonGroup
            label="Đang tải danh sách phim"
            className="grid grid-cols-2 gap-3 sm:grid-cols-4 sm:gap-6"
          >
            {Array.from({ length: 4 }, (_, index) => (
              <div key={index} className="grid gap-2">
                <Skeleton className="aspect-[2/3] rounded-poster" />
                <Skeleton className="h-5 w-3/4" />
                <Skeleton className="h-4 w-1/2" />
              </div>
            ))}
          </SkeletonGroup>
          <SkeletonGroup label="Đang tải bảng" className="grid gap-2">
            {Array.from({ length: 3 }, (_, index) => (
              <Skeleton key={index} className="h-12 w-full" />
            ))}
          </SkeletonGroup>
        </Section>

        <Section id="trang-thai" title="Trạng thái trống, lỗi, 404">
          <div className="grid gap-4 lg:grid-cols-3">
            <EmptyState
              className="rounded-panel border border-border bg-card"
              headingLevel={3}
              title="Chưa tìm thấy phim phù hợp"
              description="Thử bỏ bớt bộ lọc hoặc tìm bằng tên khác."
              action={<Button variant="outline">Xóa bộ lọc</Button>}
            />
            <EmptyState
              className="rounded-panel border border-border bg-card"
              variant="error"
              headingLevel={3}
              title="Không tải được dữ liệu"
              description="Kết nối đang gián đoạn. Vui lòng thử lại."
              action={<Button>Thử lại</Button>}
            />
            <EmptyState
              className="rounded-panel border border-border bg-card"
              variant="not-found"
              headingLevel={3}
              title="Bạn đang lạc giữa tầng mây"
              description="Trang bạn tìm không tồn tại hoặc đã được chuyển đi."
              action={<Button>Về trang chủ</Button>}
            />
          </div>
        </Section>

        <Section id="hop-thoai" title="Dialog, Drawer, Toast">
          <div className="flex flex-wrap gap-3">
            <Button variant="secondary" onClick={() => setDialogOpen(true)}>
              <Play aria-hidden="true" />
              Mở Dialog trailer
            </Button>
            <Button variant="danger" onClick={() => setConfirmOpen(true)}>
              Ngừng hoạt động (xác nhận)
            </Button>
            <Button variant="outline" onClick={() => setDrawerSide('left')}>
              Drawer trái
            </Button>
            <Button variant="outline" onClick={() => setDrawerSide('right')}>
              Drawer phải
            </Button>
          </div>
          <div className="flex flex-wrap gap-3">
            <Button
              variant="ghost"
              onClick={() =>
                toast({
                  variant: 'success',
                  title: 'Đã lưu thay đổi',
                  description: 'Đã cập nhật dữ liệu mẫu trong phiên xem trước.',
                })
              }
            >
              Toast thành công
            </Button>
            <Button
              variant="ghost"
              onClick={() =>
                toast({
                  variant: 'error',
                  title: 'Không xóa được phim',
                  description:
                    'Phim đã có suất chiếu. Hãy dùng Ngừng hoạt động.',
                })
              }
            >
              Toast lỗi (không tự đóng)
            </Button>
            <Button
              variant="ghost"
              onClick={() => toast({ title: 'Trailer đang được cập nhật' })}
            >
              Toast thông tin
            </Button>
          </div>
        </Section>

        <Section id="bang" title="Bảng">
          <Table>
            <caption className="sr-only">Danh sách phim mẫu</caption>
            <thead>
              <tr>
                <th scope="col">Phim</th>
                <th scope="col">Thời lượng</th>
                <th scope="col">Khởi chiếu</th>
                <th scope="col">Tuổi</th>
                <th scope="col">Trạng thái</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td className="font-semibold">Mùa Hoa Đá</td>
                <td>98 phút</td>
                <td>{formatDate('2026-12-18')}</td>
                <td>
                  <AgeRatingBadge rating="T13" />
                </td>
                <td>
                  <Badge tone="active">Đang hoạt động</Badge>
                </td>
              </tr>
              <tr>
                <td className="font-semibold">Lối Về Cao Nguyên</td>
                <td>92 phút</td>
                <td>{formatDate('2027-01-15')}</td>
                <td>
                  <AgeRatingBadge rating="P" />
                </td>
                <td>
                  <Badge tone="draft">Nháp</Badge>
                </td>
              </tr>
              <tr>
                <td className="font-semibold">Chiều Trên Biển</td>
                <td>104 phút</td>
                <td>{formatDate('2026-12-04')}</td>
                <td>
                  <AgeRatingBadge rating="K" />
                </td>
                <td>
                  <Badge tone="inactive">Ngừng hoạt động</Badge>
                </td>
              </tr>
            </tbody>
          </Table>
        </Section>

        <Section id="logo-dinh-dang" title="Logo và định dạng Việt Nam">
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="flex items-center justify-center rounded-panel border border-border bg-card p-8 text-foreground">
              <Logo />
            </div>
            <div className="flex items-center justify-center rounded-panel bg-navy p-8 text-cream">
              <Logo />
            </div>
          </div>
          <dl className="grid grid-cols-2 gap-3 text-sm sm:grid-cols-5">
            {[
              ['Giá', formatPrice(95000)],
              ['Ngày', formatDate('2026-12-20')],
              ['Ngày/tháng', formatDayMonth('2026-12-20')],
              ['Thứ', formatWeekday('2026-12-20')],
              ['Giờ', formatTime('2026-12-20T19:30:00+07:00')],
            ].map(([term, value]) => (
              <div
                key={term}
                className="rounded-panel border border-border bg-card p-3"
              >
                <dt className="text-muted-foreground">{term}</dt>
                <dd className="font-semibold">{value}</dd>
              </div>
            ))}
          </dl>
        </Section>
      </main>

      <Dialog
        open={dialogOpen}
        onClose={() => setDialogOpen(false)}
        title="Trailer · Mùa Hoa Đá"
        description="Trailer đang được cập nhật. Vui lòng quay lại sau."
        footer={
          <Button variant="secondary" onClick={() => setDialogOpen(false)}>
            Đóng
          </Button>
        }
      >
        <div className="flex aspect-video items-center justify-center rounded-banner bg-muted text-sm text-muted-foreground">
          Chưa có video
        </div>
      </Dialog>

      <Dialog
        open={confirmOpen}
        onClose={() => setConfirmOpen(false)}
        dismissible={!confirmBusy}
        title="Ngừng hoạt động phim?"
        description="Phim sẽ ẩn khỏi trang khách nhưng vẫn giữ lịch sử suất chiếu và vé đã bán."
        footer={
          <>
            <Button
              variant="ghost"
              disabled={confirmBusy}
              onClick={() => setConfirmOpen(false)}
            >
              Hủy
            </Button>
            <Button
              variant="danger"
              loading={confirmBusy}
              onClick={confirmDeactivate}
            >
              Ngừng hoạt động
            </Button>
          </>
        }
      />

      <Drawer
        open={drawerSide !== null}
        side={drawerSide ?? 'right'}
        onClose={() => setDrawerSide(null)}
        title={drawerSide === 'left' ? 'Menu' : 'Sửa phim'}
        footer={
          drawerSide === 'right' ? (
            <>
              <Button variant="ghost" onClick={() => setDrawerSide(null)}>
                Hủy
              </Button>
              <Button onClick={() => setDrawerSide(null)}>Lưu thay đổi</Button>
            </>
          ) : undefined
        }
      >
        {drawerSide === 'left' ? (
          <SkyModeOptions legendHidden={false} />
        ) : (
          <div className="grid gap-4">
            <Field label="Tên phim" required>
              {(control) => (
                <Input {...control} defaultValue="Mùa Hoa Đá" required />
              )}
            </Field>
            <Field label="Nhãn tuổi">
              {(control) => (
                <Select {...control} defaultValue="T13">
                  {AGE_RATINGS.map((rating) => (
                    <option key={rating} value={rating}>
                      {rating}
                    </option>
                  ))}
                </Select>
              )}
            </Field>
          </div>
        )}
      </Drawer>
    </div>
  );
}
