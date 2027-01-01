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
      title: vi ? 'Kiểm tra tổng tiền trước khi đặt hàng' : 'Order total checked at checkout',
      desc: vi
        ? 'VietBridge kiểm tra lại giá sản phẩm, ưu đãi, phí vận chuyển và thuế trước khi xác nhận đơn.'
        : 'VietBridge checks item prices, discounts, shipping and taxes before confirming your order.'
    },
    {
      icon: FileCheck2,
      title: vi ? 'Chứng từ xuất khẩu có thể tra cứu' : 'Verifiable shipping documents',
      desc: vi
        ? 'Dùng mã chứng từ hoặc quét mã QR trên hóa đơn thương mại và phiếu đóng gói để kiểm tra trạng thái.'
        : 'Use the document number or scan the QR code on your commercial invoice or packing list to check its status.'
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
      title: vi ? 'Khi nào tôi nộp thuế nhập khẩu?' : 'When do I pay import charges?',
      desc: vi
        ? 'Nếu chọn DDP, thuế dự kiến được tính vào tổng thanh toán. Nếu chọn DAP, bạn có thể phải nộp thuế khi nhận hàng.'
        : 'With DDP, your checkout total includes estimated import charges. With DAP, you may need to pay import charges on arrival.'
    }
  ];

  const faqs = vi
    ? [
        ['Tôi xem thuế dự kiến ở đâu?', 'Chọn quốc gia nhận hàng ở bước thanh toán để xem thuế dự kiến trước khi đặt đơn.'],
        ['Vì sao kích thước kiện ảnh hưởng đến phí giao hàng?', 'Hãng vận chuyển có thể tính cước theo kích thước kiện hoặc cân nặng. Bạn có thể xem cước dự kiến khi chọn hãng.'],
        ['Tôi có thể mua sỉ không?', 'Xem giá sỉ nếu xưởng đã công bố trên trang sản phẩm, hoặc chọn “Yêu cầu báo giá sỉ” để hỏi trực tiếp.'],
        ['Thời gian xử lý hoàn tiền là bao lâu?', 'Đội ngũ vận hành xem xét khiếu nại trong 24–48 giờ làm việc sau khi bạn gửi yêu cầu trên trang Đơn hàng.']
      ]
    : [
        ['Where can I see estimated import charges?', 'Select your delivery country at checkout to see estimated charges before placing your order.'],
        ['Why does box size affect the shipping fee?', 'Carriers may charge by package size or weight. You can see the estimated fee when choosing a carrier.'],
        ['Can I buy wholesale?', 'Check the product page for published wholesale prices or select “Request wholesale quote” to ask the workshop directly.'],
        ['How long do return disputes take?', 'Our operations team reviews claims within 24–48 business hours and posts status updates straight to your Notification Bell.']
      ];

  return (
    <div className="shop-container py-8 sm:py-12 space-y-10 max-w-5xl">
      <header className="space-y-2">
        <h1 className="shop-title text-4xl sm:text-5xl">{vi ? 'Bảo vệ người mua & Chính sách xuất khẩu' : 'Buyer protection & export policies'}</h1>
        <p className="text-sm text-slate-600 max-w-2xl">
          {vi ? 'Xem cách VietBridge tính tổng tiền, cung cấp chứng từ và xử lý yêu cầu đổi trả cho đơn quốc tế.' : 'See how VietBridge calculates order totals, provides shipping documents, and handles returns for international orders.'}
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
        <h2 className="shop-title text-2xl">{vi ? 'Câu hỏi thường gặp' : 'Frequently asked questions'}</h2>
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
        <Link to={`/${lang}/verify`} className="shop-button-outline">{vi ? 'Xác minh chứng từ' : 'Verify shipping documents'}</Link>
      </div>
    </div>
  );
}
