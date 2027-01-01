import {
  BarChart3, Boxes, ClipboardList, FileCheck2, Globe2, Mail, MessageCircle, MessageSquareQuote, MessageSquareReply, Package, RotateCcw, Settings2, ShieldCheck, Store, Truck, Wallet
} from 'lucide-react';

export const portals = {
  admin: {
    home: '/admin',
    title: { vi: 'Quản trị hệ thống', en: 'System Admin' },
    description: {
      vi: 'Phân tích doanh thu, quản lý chiến dịch và cấu hình VietBridge.',
      en: 'Revenue analytics, marketing campaigns, and VietBridge platform settings.'
    },
    icon: ShieldCheck,
    links: [
      { to: '/admin', label: { vi: 'Tổng quan BI', en: 'BI Overview' }, icon: BarChart3 },
      { to: '/admin/operations', label: { vi: 'Vận hành & Đối soát', en: 'Operations & Review' }, icon: Package },
      { to: '/admin/marketing', label: { vi: 'Tiếp thị & Ưu đãi', en: 'Marketing & Promos' }, icon: Mail },
      { to: '/admin/settings', label: { vi: 'Cấu hình hệ thống', en: 'System Settings' }, icon: Settings2 }
    ]
  },
  seller: {
    home: '/seller',
    title: { vi: 'Kênh người bán', en: 'Seller Portal' },
    description: {
      vi: 'Quản lý danh mục, tồn kho và đơn hàng của xưởng.',
      en: 'Manage your workshop catalog, inventory, and export orders.'
    },
    icon: Store,
    links: [
      { to: '/seller', label: { vi: 'Tổng quan', en: 'Overview' }, icon: Globe2 },
      { to: '/seller/products', label: { vi: 'Sản phẩm', en: 'Products' }, icon: Boxes },
      { to: '/seller/orders', label: { vi: 'Đơn hàng', en: 'Orders' }, icon: ClipboardList },
      { to: '/seller/returns', label: { vi: 'Khiếu nại', en: 'Returns' }, icon: RotateCcw },
      { to: '/seller/messages', label: { vi: 'Tin nhắn', en: 'Messages' }, icon: MessageCircle },
      { to: '/seller/inquiries', label: { vi: 'Báo giá sỉ', en: 'Wholesale Quotes' }, icon: MessageSquareQuote },
      { to: '/seller/reviews', label: { vi: 'Đánh giá', en: 'Reviews' }, icon: MessageSquareReply },
      { to: '/seller/finance', label: { vi: 'Tài chính', en: 'Finance' }, icon: Wallet }
    ]
  },
  operator: {
    home: '/operator',
    title: { vi: 'Trung tâm vận hành', en: 'Operations Hub' },
    description: {
      vi: 'Xử lý lô hàng xuất khẩu, kiểm tra chứng từ và cập nhật tiến độ giao hàng.',
      en: 'Process export shipments, verify customs documents, and update delivery milestones.'
    },
    icon: Truck,
    links: [
      { to: '/operator', label: { vi: 'Đơn xuất khẩu', en: 'Export Orders' }, icon: Package },
      { to: '/operator/customs', label: { vi: 'Thông quan', en: 'Customs Queue' }, icon: Truck },
      { to: '/operator/returns', label: { vi: 'Đổi trả & Hoàn tiền', en: 'Returns & Refunds' }, icon: RotateCcw },
      { to: '/operator/verify', label: { vi: 'Xác minh chứng từ', en: 'Verify Documents' }, icon: FileCheck2 }
    ]
  }
};

export function portalText(field, lang = 'vi') {
  if (!field) return '';
  if (typeof field === 'string') return field;
  return field[lang] || field.vi || field.en || '';
}

export function roleHome(role, lang = 'en') {
  return portals[role]?.home || `/${lang}/catalog`;
}
