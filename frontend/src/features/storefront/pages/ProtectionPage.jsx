import React from 'react';
import { Link } from 'react-router-dom';
import { FileCheck2, Globe2, RotateCcw, ShieldCheck } from 'lucide-react';
import { useStorefront } from '../StorefrontContext.jsx';

export default function ProtectionPage() {
  const { lang } = useStorefront();
  const vi = lang === 'vi';

  const pillars = [
    {
      icon: ShieldCheck,
      title: vi ? 'Thanh toán an toàn HMAC-SHA256' : 'HMAC-Protected Checkout',
      desc: vi
        ? 'Mọi báo giá và tổng thanh toán được tính lại trên máy chủ từ cơ sở dữ liệu chuẩn, ngăn chặn hoàn toàn hành vi sửa giá phía trình duyệt.'
        : 'Every order total is recalculated authoritatively on our server and verified with HMAC-SHA256 signatures before stock deduction.'
    },
    {
      icon: FileCheck2,
      title: vi ? 'Chứng từ hải quan ký số RSA-2048' : 'RSA-2048 Signed Customs Docs',
      desc: vi
        ? 'Commercial Invoice & Packing List kèm mã QR/Barcode giúp bạn xác minh nguồn gốc và tính toàn vẹn bất cứ lúc nào tại cổng xác thực công khai.'
        : 'Commercial Invoices and Packing Lists carry cryptographic RSA-2048 signatures and QR codes verifiable publicly online.'
    },
    {
      icon: RotateCcw,
      title: vi ? 'Chính sách đổi trả & hoàn tiền minh bạch' : 'Hassle-Free Returns & Refunds',
      desc: vi
        ? 'Hỗ trợ yêu cầu hoàn tiền một phần hoặc toàn bộ ngay trên trang Đơn hàng đối với kiện bị móp méo, vỡ hỏng khi vận chuyển, giao sai mẫu hoặc kẹt hải quan.'
        : 'File a dispute directly from My Orders if items arrive damaged, incorrect, or encounter customs clearance issues. No return shipping required for verified breakage.'
    },
    {
      icon: Globe2,
      title: vi ? 'Minh bạch thuế DDP vs DAP' : 'Transparent DDP vs DAP Duties',
      desc: vi
        ? 'DDP đã bao gồm thuế nhập khẩu & VAT/GST dự kiến ngay khi thanh toán — không phát sinh phí bất ngờ khi nhận. DAP cho phép bạn tự nộp thuế trực tiếp cho hải quan sở tại.'
        : 'DDP prepays estimated duties & VAT/GST at checkout with zero surprise fees on arrival. DAP lets you settle import charges directly with local customs.'
    }
  ];

  const faqs = vi
    ? [
        ['De Minimis là gì?', 'Là ngưỡng giá trị đơn hàng miễn thuế nhập khẩu của nước đến (VD: Mỹ $800, Nhật ¥10,000, Úc AUD 1,000). Hệ thống tự động áp thuế nếu đơn vượt ngưỡng.'],
        ['Trọng lượng quy đổi (DIM Weight) tính thế nào?', 'Hãng vận chuyển quốc tế lấy số lớn hơn giữa cân nặng thực tế và (Dài × Rộng × Cao) / 5000 cm³, làm tròn lên nấc 0.5 kg.'],
        ['Tôi có thể mua số lượng sỉ không?', 'Có! Mỗi sản phẩm có giá bậc thang Micro-B2B và nút "Yêu cầu báo giá sỉ (RFQ)" để thương lượng trực tiếp với xưởng.'],
        ['Thời gian xử lý hoàn tiền là bao lâu?', 'Đội ngũ vận hành xem xét khiếu nại trong 24–48 giờ làm việc sau khi bạn gửi yêu cầu trên trang Đơn hàng.']
      ]
    : [
        ['What is the De Minimis threshold?', 'The duty-free import limit set by each destination country (e.g., US $800). Orders below it incur $0 import duty automatically.'],
        ['How is chargeable weight calculated?', 'Carriers charge the higher of actual weight or volumetric weight (L × W × H / 5000 cm³), rounded up to the next 0.5 kg step.'],
        ['Can I request wholesale/bulk quotes?', 'Yes! Every listing offers tiered Micro-B2B pricing plus a direct "Request Wholesale Quote (RFQ)" modal to negotiate with the workshop.'],
        ['How long do return disputes take?', 'Our operations team reviews claims within 24–48 business hours and posts status updates straight to your Notification Bell.']
      ];

  return (
    <div className="shop-container py-8 sm:py-12 space-y-10 max-w-5xl">
      <header className="space-y-2">
        <h1 className="shop-title text-4xl sm:text-5xl">{vi ? 'Bảo vệ người mua & Chính sách xuất khẩu' : 'Buyer protection & export policies'}</h1>
        <p className="text-sm text-slate-600 max-w-2xl">
          {vi ? 'Mua sắm xuyên biên giới an tâm từ làng nghề Việt Nam với chuẩn chứng từ và cơ chế hoàn tiền rõ ràng.' : 'Shop directly from Vietnamese craft workshops with transparent duties, cryptographic customs docs, and buyer protection.'}
        </p>
      </header>

      <div className="grid gap-4 sm:grid-cols-2">
        {pillars.map(({ icon: Icon, title, desc }) => (
          <article key={title} className="shop-panel p-5 space-y-2">
            <Icon className="text-brand-700" size={24} />
            <h2 className="text-base font-extrabold text-slate-900">{title}</h2>
            <p className="text-xs leading-relaxed text-slate-600">{desc}</p>
          </article>
        ))}
      </div>

      <section className="shop-panel p-6 space-y-4">
        <h2 className="shop-title text-2xl">{vi ? 'Câu hỏi thường gặp (FAQ)' : 'Frequently asked questions'}</h2>
        <div className="divide-y divide-[#eceee4]">
          {faqs.map(([q, a]) => (
            <details key={q} className="py-3 text-sm group">
              <summary className="cursor-pointer font-bold text-slate-900">{q}</summary>
              <p className="mt-2 text-xs leading-relaxed text-slate-600">{a}</p>
            </details>
          ))}
        </div>
      </section>

      <div className="flex flex-wrap gap-3">
        <Link to={`/${lang}/track`} className="shop-button">{vi ? 'Tra cứu đơn hàng' : 'Track an order'}</Link>
        <Link to={`/${lang}/verify`} className="shop-button-outline">{vi ? 'Xác minh chứng từ QR' : 'Verify RSA invoice'}</Link>
      </div>
    </div>
  );
}
