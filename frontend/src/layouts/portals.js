import {
  BarChart3, Boxes, ClipboardList, FileCheck2, Globe2, Mail, MessageCircle, MessageCircleQuestion, MessageSquareQuote, MessageSquareReply, Package, RotateCcw, Settings2, ShieldCheck, Store, Truck, Wallet
} from 'lucide-react';

export const portals = {
  admin: {
    home: '/admin',
    title: 'Quản trị hệ thống',
    description: 'Phân tích doanh thu, quản lý chiến dịch và cấu hình VietBridge.',
    icon: ShieldCheck,
    links: [
      { to: '/admin', label: 'Tổng quan BI', icon: BarChart3 },
      { to: '/admin/operations', label: 'Đơn hàng & Đổi trả', icon: Package },
      { to: '/admin/marketing', label: 'Tiếp thị & Ưu đãi', icon: Mail },
      { to: '/admin/settings', label: 'Cấu hình hệ thống', icon: Settings2 }
    ]
  },
  seller: {
    home: '/seller',
    title: 'Kênh người bán',
    description: 'Quản lý danh mục, tồn kho và đơn hàng của xưởng.',
    icon: Store,
    links: [
      { to: '/seller', label: 'Tổng quan', icon: Globe2 },
      { to: '/seller/products', label: 'Sản phẩm', icon: Boxes },
      { to: '/seller/orders', label: 'Đơn hàng', icon: ClipboardList },
      { to: '/seller/messages', label: 'Tin nhắn', icon: MessageCircle },
      { to: '/seller/inquiries', label: 'Báo giá RFQ', icon: MessageSquareQuote },
      { to: '/seller/qa', label: 'Hỏi & Đáp', icon: MessageCircleQuestion },
      { to: '/seller/reviews', label: 'Đánh giá', icon: MessageSquareReply },
      { to: '/seller/finance', label: 'Tài chính', icon: Wallet }
    ]
  },
  operator: {
    home: '/operator',
    title: 'Trung tâm vận hành',
    description: 'Xử lý lô hàng xuất khẩu, kiểm tra chứng từ và cập nhật tiến độ giao hàng.',
    icon: Truck,
    links: [
      { to: '/operator', label: 'Đơn xuất khẩu', icon: Package },
      { to: '/operator/customs', label: 'Thông quan', icon: Truck },
      { to: '/operator/returns', label: 'Đổi trả & Hoàn tiền', icon: RotateCcw },
      { to: '/operator/verify', label: 'Xác minh chứng từ', icon: FileCheck2 }
    ]
  }
};

export function roleHome(role, lang = 'en') {
  return portals[role]?.home || `/${lang}/catalog`;
}
