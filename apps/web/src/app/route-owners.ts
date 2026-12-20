export const OWNERS = {
  an: { name: 'An', member: 'TV2' },
  nhat: { name: 'Nhật', member: 'TV1' },
  viet: { name: 'Việt', member: 'TV3' },
  thai: { name: 'Thái', member: 'TV4' },
  chinh: { name: 'Chính', member: 'TV5, trưởng nhóm' },
} as const;

export type OwnerKey = keyof typeof OWNERS;

export type PlaceholderRoute = {
  path: string;
  title: string;
  owner: OwnerKey;
  note?: string;
};

export const CUSTOMER_PLACEHOLDERS: PlaceholderRoute[] = [];

export const ADMIN_PLACEHOLDERS: PlaceholderRoute[] = [
  { path: '', title: 'Tổng quan quản trị', owner: 'chinh' },
  { path: 'reports', title: 'Báo cáo', owner: 'chinh' },
];
