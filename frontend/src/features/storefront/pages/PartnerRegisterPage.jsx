import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, CheckCircle2, ClipboardCheck, Eye, EyeOff, ShieldCheck, Store, Truck } from 'lucide-react';
import { useStorefront } from '../StorefrontContext.jsx';
import { apiRequest } from '../../../utils/api.js';

const CATEGORIES = [
  { value: 'handicrafts', vi: 'Mây tre & Thủ công', en: 'Bamboo & Handicrafts' },
  { value: 'ceramics', vi: 'Gốm sứ mỹ nghệ', en: 'Artisan Ceramics' },
  { value: 'coffee_tea', vi: 'Cà phê & Trà đặc sản', en: 'Specialty Coffee & Tea' },
  { value: 'silk_textiles', vi: 'Lụa & Thổ cẩm', en: 'Silk & Textiles' }
];

const DEPARTMENTS = [
  { value: 'customs', vi: 'Thông quan & Chứng từ', en: 'Customs & Documents' },
  { value: 'warehouse', vi: 'Kho xuất khẩu', en: 'Export Warehouse' },
  { value: 'logistics', vi: 'Điều phối vận tải', en: 'Logistics Dispatch' },
  { value: 'disputes', vi: 'Xử lý khiếu nại', en: 'Returns & Disputes' }
];

const INITIAL_FORM = {
  name: '',
  email: '',
  phone: '',
  password: '',
  shopName: '',
  originProvince: '',
  category: 'handicrafts',
  department: 'customs',
  experienceYears: 1,
  taxOrLicenseCode: '',
  description: '',
  portfolioOrDocsNote: ''
};

export default function PartnerRegisterPage({ role = 'seller' }) {
  const { lang, syncSeoHead } = useStorefront();
  const vi = lang === 'vi';
  const isSeller = role === 'seller';
  const [form, setForm] = useState(INITIAL_FORM);
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [submitted, setSubmitted] = useState(null);

  const loginPath = isSeller ? '/seller/login' : '/operator/login';
  const accentBg = isSeller ? 'bg-[#203b2e]' : 'bg-[#0f3d44]';
  const accentChip = isSeller ? 'bg-[#944320]/15 text-[#944320]' : 'bg-[#0d5c66]/12 text-[#0d5c66]';
  const accentBadge = isSeller ? 'bg-[#f4e6dc] text-[#7e3718]' : 'bg-[#d9eff1] text-[#0b4b53]';

  useEffect(() => {
    setError('');
    setSubmitted(null);
    setForm(INITIAL_FORM);
    const title = isSeller
      ? (vi ? 'Đăng ký mở xưởng bán hàng | VietBridge Export' : 'Become a Workshop Seller | VietBridge Export')
      : (vi ? 'Đăng ký nhân sự vận hành | VietBridge Export' : 'Join Operations Hub | VietBridge Export');
    syncSeoHead({ title });
  }, [isSeller, vi, syncSeoHead]);

  const setField = (key) => (e) => {
    setForm((prev) => ({ ...prev, [key]: e.target.value }));
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      const payload = {
        name: form.name.trim(),
        email: form.email.trim(),
        phone: form.phone.trim(),
        password: form.password,
        taxOrLicenseCode: form.taxOrLicenseCode.trim(),
        description: form.description.trim(),
        portfolioOrDocsNote: form.portfolioOrDocsNote.trim(),
        preferredLang: lang,
        ...(isSeller
          ? {
              shopName: form.shopName.trim(),
              originProvince: form.originProvince.trim(),
              category: form.category
            }
          : {
              department: form.department,
              experienceYears: Number(form.experienceYears || 0)
            })
      };
      const res = await apiRequest(`/api/auth/register/${role}`, { method: 'POST', body: payload });
      setSubmitted({
        applicationId: res.applicationId,
        email: payload.email,
        name: isSeller ? payload.shopName : payload.name
      });
    } catch (err) {
      setError(err.message);
    } finally {
      setSubmitting(false);
    }
  };

  const steps = isSeller
    ? [
        {
          title: vi ? 'Nộp hồ sơ xưởng' : 'Submit workshop details',
          desc: vi ? 'Điền thông tin gian hàng, MST/GPKD và mô tả sản phẩm.' : 'Share your shop profile, tax ID/license, and craft focus.'
        },
        {
          title: vi ? 'Admin thẩm định 4 bước' : '4-point Admin verification',
          desc: vi ? 'Xác minh danh tính, liên hệ, giấy tờ và năng lực xuất khẩu.' : 'We verify identity, contact, documents, and export readiness.'
        },
        {
          title: vi ? 'Mở Kênh người bán' : 'Launch Seller Portal',
          desc: vi ? 'Đăng nhập /seller/login để đăng sản phẩm và nhận đơn quốc tế.' : 'Sign in at /seller/login to list products and receive global orders.'
        }
      ]
    : [
        {
          title: vi ? 'Gửi hồ sơ ứng tuyển' : 'Submit application',
          desc: vi ? 'Chọn bộ phận, cung cấp CCCD/mã nhân sự và kinh nghiệm XNK.' : 'Choose a department, provide ID/employee code, and export background.'
        },
        {
          title: vi ? 'Admin thẩm định 4 bước' : '4-point Admin review',
          desc: vi ? 'Đối chiếu danh tính, liên hệ, chứng chỉ và chính sách bảo mật.' : 'Admins verify identity, contact, credentials, and policy compliance.'
        },
        {
          title: vi ? 'Kích hoạt Trung tâm vận hành' : 'Access Operations Hub',
          desc: vi ? 'Đăng nhập /operator/login để xử lý thông quan, AWB và khiếu nại.' : 'Sign in at /operator/login to manage customs, AWBs, and disputes.'
        }
      ];

  const Icon = isSeller ? Store : Truck;

  return (
    <div className="shop-container py-8 sm:py-10">
      <div className="mx-auto grid max-w-6xl gap-6 lg:grid-cols-12 lg:items-stretch">
        {/* Editorial Left Panel */}
        <aside className={`${accentBg} relative flex flex-col justify-between overflow-hidden rounded-3xl p-6 text-[#edf2e8] sm:p-8 lg:col-span-5`}>
          <div className="space-y-5">
            <div className="inline-flex items-center gap-2 rounded-full bg-white/12 px-3 py-1 text-xs font-semibold text-white">
              <Icon size={14} aria-hidden="true" />
              {isSeller
                ? (vi ? 'Đối tác xưởng sản xuất' : 'Verified Workshop Partner')
                : (vi ? 'Đội ngũ vận hành xuất khẩu' : 'Export Operations Team')}
            </div>

            <div className="space-y-2.5">
              <h1 className="shop-title text-3xl leading-tight text-white sm:text-4xl">
                {isSeller
                  ? (vi ? 'Đưa sản phẩm làng nghề vươn ra toàn cầu' : 'Bring Vietnamese crafts to global buyers')
                  : (vi ? 'Đồng hành vận hành chuỗi xuất khẩu VietBridge' : 'Power VietBridge global export logistics')}
              </h1>
              <p className="text-sm leading-relaxed text-white/80">
                {isSeller
                  ? (vi
                    ? 'Hồ sơ được Admin thẩm định kỹ càng nhằm bảo vệ uy tín chung cho các làng nghề xuất khẩu trên sàn.'
                    : 'Every workshop is carefully reviewed by our Admin team to protect quality and buyer trust across markets.')
                  : (vi
                    ? 'Tài khoản vận hành có quyền xử lý thông quan, mã vận đơn và hoàn tiền nên bắt buộc qua kiểm duyệt của Admin.'
                    : 'Operations accounts handle customs clearance, AWB tracking, and refunds, so strict Admin approval is required.')}
              </p>
            </div>

            <ol className="space-y-3.5 pt-2">
              {steps.map((step, idx) => (
                <li key={idx} className="flex items-start gap-3">
                  <span className="mt-0.5 inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-white/18 text-xs font-bold text-white">
                    {idx + 1}
                  </span>
                  <div className="space-y-0.5">
                    <div className="text-sm font-semibold text-white">{step.title}</div>
                    <p className="text-xs leading-relaxed text-white/75">{step.desc}</p>
                  </div>
                </li>
              ))}
            </ol>
          </div>

          <div className="mt-8 space-y-3 border-t border-white/15 pt-5 text-xs text-white/80">
            <div className="flex items-center gap-2">
              <ShieldCheck size={16} className="shrink-0 text-emerald-300" aria-hidden="true" />
              <span>
                {vi
                  ? 'Tài khoản chỉ được kích hoạt sau khi Admin xác nhận đủ 4/4 tiêu chí thẩm định.'
                  : 'Accounts are activated only after Admins complete all 4 verification checks.'}
              </span>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
              <span>{vi ? 'Đã có tài khoản được duyệt?' : 'Already approved?'}</span>
              <Link to={loginPath} className="inline-flex items-center gap-1 font-semibold text-white hover:underline">
                {vi ? 'Đăng nhập ngay' : 'Sign in'} <ArrowRight size={14} aria-hidden="true" />
              </Link>
            </div>
          </div>
        </aside>

        {/* Right Form / Confirmation Card */}
        <section className="shop-panel flex flex-col justify-center rounded-3xl p-6 sm:p-8 lg:col-span-7">
          {submitted ? (
            <div className="mx-auto max-w-md space-y-4 py-8 text-center">
              <div className="mx-auto inline-flex h-14 w-14 items-center justify-center rounded-2xl bg-emerald-100 text-emerald-700">
                <CheckCircle2 size={30} aria-hidden="true" />
              </div>
              <h2 className="shop-title text-2xl text-slate-900">
                {vi ? 'Đã tiếp nhận hồ sơ đăng ký!' : 'Application received!'}
              </h2>
              <p className="text-sm leading-relaxed text-slate-600">
                {vi
                  ? `Cảm ơn ${submitted.name}. Tài khoản ${submitted.email} đang ở trạng thái chờ Admin thẩm định và sẽ được kích hoạt ngay sau khi xác minh xong.`
                  : `Thank you, ${submitted.name}. Your account (${submitted.email}) is pending Admin review and will be enabled once verified.`}
              </p>
              <div className="rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-xs text-slate-600">
                {vi ? 'Mã hồ sơ tham chiếu' : 'Reference ID'}:{' '}
                <strong className="font-mono text-slate-900">{submitted.applicationId}</strong>
              </div>
              <div className="flex flex-wrap items-center justify-center gap-2.5 pt-2">
                <Link to={`/${lang}`} className="shop-button-outline">
                  {vi ? 'Về trang chủ' : 'Back to home'}
                </Link>
                <Link to={loginPath} className="shop-button">
                  {vi ? 'Trang đăng nhập' : 'Go to sign in'} <ArrowRight size={16} aria-hidden="true" />
                </Link>
              </div>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-5 text-sm">
              <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[#e3e4d9] pb-4">
                <div>
                  <span className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-bold ${accentBadge}`}>
                    <ClipboardCheck size={12} aria-hidden="true" />
                    {vi ? 'Cần Admin phê duyệt' : 'Admin approval required'}
                  </span>
                  <h2 className="mt-2 text-xl font-bold text-slate-900 sm:text-2xl">
                    {isSeller
                      ? (vi ? 'Hồ sơ đăng ký Người bán' : 'Seller Workshop Application')
                      : (vi ? 'Hồ sơ đăng ký Vận hành' : 'Operations Staff Application')}
                  </h2>
                </div>
                <Link
                  to={`/${lang}/${isSeller ? 'become-operator' : 'become-seller'}`}
                  className="text-xs font-semibold text-[#234c38] hover:underline"
                >
                  {isSeller
                    ? (vi ? 'Đăng ký Vận hành →' : 'Apply as Operator →')
                    : (vi ? 'Đăng ký Người bán →' : 'Apply as Seller →')}
                </Link>
              </div>

              {error && (
                <p role="alert" className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-medium text-rose-800">
                  {error}
                </p>
              )}

              {/* Section 01 */}
              <div className="space-y-3">
                <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wide text-slate-500">
                  <span className={`rounded px-1.5 py-0.5 font-mono text-[10px] ${accentChip}`}>01</span>
                  {vi ? 'Tài khoản & Liên hệ' : 'Account & Contact'}
                </div>
                <div className="grid gap-3 sm:grid-cols-2">
                  <label className="space-y-1 text-xs font-medium text-slate-700">
                    <span>{vi ? 'Họ và tên *' : 'Full name *'}</span>
                    <input
                      required
                      value={form.name}
                      onChange={setField('name')}
                      placeholder={vi ? 'Nguyễn Văn A' : 'Alex Nguyen'}
                      className="shop-field !min-h-10"
                    />
                  </label>
                  <label className="space-y-1 text-xs font-medium text-slate-700">
                    <span>{vi ? 'Số điện thoại liên hệ *' : 'Contact phone *'}</span>
                    <input
                      required
                      type="tel"
                      value={form.phone}
                      onChange={setField('phone')}
                      placeholder="0912345678"
                      className="shop-field !min-h-10"
                    />
                  </label>
                  <label className="space-y-1 text-xs font-medium text-slate-700">
                    <span>Email *</span>
                    <input
                      required
                      type="email"
                      autoComplete="username"
                      value={form.email}
                      onChange={setField('email')}
                      placeholder="name@example.com"
                      className="shop-field !min-h-10"
                    />
                  </label>
                  <label className="space-y-1 text-xs font-medium text-slate-700">
                    <span>{vi ? 'Mật khẩu (≥ 8 ký tự) *' : 'Password (min 8 chars) *'}</span>
                    <div className="relative">
                      <input
                        required
                        minLength={8}
                        type={showPassword ? 'text' : 'password'}
                        autoComplete="new-password"
                        value={form.password}
                        onChange={setField('password')}
                        placeholder="••••••••"
                        className="shop-field !min-h-10 !pr-10"
                      />
                      <button
                        type="button"
                        onClick={() => setShowPassword((prev) => !prev)}
                        aria-label={showPassword ? (vi ? 'Ẩn mật khẩu' : 'Hide password') : (vi ? 'Hiện mật khẩu' : 'Show password')}
                        className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-1 text-slate-400 hover:text-slate-700"
                      >
                        {showPassword ? <EyeOff size={15} /> : <Eye size={15} />}
                      </button>
                    </div>
                  </label>
                </div>
              </div>

              {/* Section 02 */}
              <div className="space-y-3 border-t border-[#eceee5] pt-4">
                <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wide text-slate-500">
                  <span className={`rounded px-1.5 py-0.5 font-mono text-[10px] ${accentChip}`}>02</span>
                  {isSeller
                    ? (vi ? 'Thông tin xưởng sản xuất' : 'Workshop Information')
                    : (vi ? 'Thông tin nghiệp vụ & Định danh' : 'Department & Credentials')}
                </div>
                {isSeller ? (
                  <div className="grid gap-3 sm:grid-cols-2">
                    <label className="space-y-1 text-xs font-medium text-slate-700">
                      <span>{vi ? 'Tên xưởng / Gian hàng *' : 'Workshop / Shop name *'}</span>
                      <input
                        required
                        value={form.shopName}
                        onChange={setField('shopName')}
                        placeholder={vi ? 'VD: Gốm Bát Tràng' : 'e.g. Minh Phat Ceramics'}
                        className="shop-field !min-h-10"
                      />
                    </label>
                    <label className="space-y-1 text-xs font-medium text-slate-700">
                      <span>{vi ? 'Tỉnh / Thành phố *' : 'Province / City *'}</span>
                      <input
                        required
                        value={form.originProvince}
                        onChange={setField('originProvince')}
                        placeholder={vi ? 'VD: Hà Nội' : 'e.g. Ha Noi'}
                        className="shop-field !min-h-10"
                      />
                    </label>
                    <label className="space-y-1 text-xs font-medium text-slate-700">
                      <span>{vi ? 'Ngành hàng chính *' : 'Primary category *'}</span>
                      <select value={form.category} onChange={setField('category')} className="shop-field !min-h-10">
                        {CATEGORIES.map((c) => <option key={c.value} value={c.value}>{c[lang]}</option>)}
                      </select>
                    </label>
                    <label className="space-y-1 text-xs font-medium text-slate-700">
                      <span>{vi ? 'MST / Số GPKD / Hộ KD *' : 'Tax ID / Business license *'}</span>
                      <input
                        required
                        minLength={5}
                        value={form.taxOrLicenseCode}
                        onChange={setField('taxOrLicenseCode')}
                        placeholder="0108123456"
                        className="shop-field !min-h-10 font-mono"
                      />
                    </label>
                  </div>
                ) : (
                  <div className="grid gap-3 sm:grid-cols-3">
                    <label className="space-y-1 text-xs font-medium text-slate-700 sm:col-span-2">
                      <span>{vi ? 'Bộ phận ứng tuyển *' : 'Department *'}</span>
                      <select value={form.department} onChange={setField('department')} className="shop-field !min-h-10">
                        {DEPARTMENTS.map((d) => <option key={d.value} value={d.value}>{d[lang]}</option>)}
                      </select>
                    </label>
                    <label className="space-y-1 text-xs font-medium text-slate-700">
                      <span>{vi ? 'Kinh nghiệm (năm) *' : 'Years exp. *'}</span>
                      <input
                        required
                        type="number"
                        min={0}
                        max={60}
                        step={1}
                        value={form.experienceYears}
                        onChange={setField('experienceYears')}
                        className="shop-field !min-h-10"
                      />
                    </label>
                    <label className="space-y-1 text-xs font-medium text-slate-700 sm:col-span-3">
                      <span>{vi ? 'Số CCCD / Mã nhân sự / Chứng chỉ XNK *' : 'National ID / Employee code / Cert. *'}</span>
                      <input
                        required
                        minLength={5}
                        value={form.taxOrLicenseCode}
                        onChange={setField('taxOrLicenseCode')}
                        placeholder={vi ? 'VD: 001098012345 hoặc OPS-2027-01' : 'e.g. 001098012345 or OPS-2027-01'}
                        className="shop-field !min-h-10 font-mono"
                      />
                    </label>
                  </div>
                )}
              </div>

              {/* Section 03 */}
              <div className="space-y-3 border-t border-[#eceee5] pt-4">
                <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wide text-slate-500">
                  <span className={`rounded px-1.5 py-0.5 font-mono text-[10px] ${accentChip}`}>03</span>
                  {vi ? 'Giới thiệu & Minh chứng' : 'Overview & Documents'}
                </div>
                <label className="block space-y-1 text-xs font-medium text-slate-700">
                  <span>
                    {isSeller
                      ? (vi ? 'Mô tả xưởng sản xuất & sản phẩm (≥ 20 ký tự) *' : 'Workshop & product overview (min 20 chars) *')
                      : (vi ? 'Kinh nghiệm vận hành / xuất nhập khẩu (≥ 20 ký tự) *' : 'Operations / export experience (min 20 chars) *')}
                  </span>
                  <textarea
                    required
                    minLength={20}
                    rows={2}
                    value={form.description}
                    onChange={setField('description')}
                    placeholder={
                      isSeller
                        ? (vi ? 'Chất liệu chủ lực, công suất tháng, kinh nghiệm đóng gói xuất khẩu…' : 'Materials, monthly capacity, export packaging experience…')
                        : (vi ? 'Đã làm việc với DHL/EMS, phân loại mã HS, xử lý hoàn tiền hoặc thông quan…' : 'Experience with DHL/EMS, HS classification, customs, or dispute resolution…')
                    }
                    className="shop-field min-h-[4.25rem] py-2"
                  />
                </label>
                <label className="block space-y-1 text-xs font-medium text-slate-700">
                  <span>{vi ? 'Link hồ sơ / Website / Ghi chú minh chứng (tùy chọn)' : 'Portfolio / Docs link / Note (optional)'}</span>
                  <input
                    value={form.portfolioOrDocsNote}
                    onChange={setField('portfolioOrDocsNote')}
                    placeholder={vi ? 'https://drive.google.com/... hoặc Fanpage xưởng' : 'https://drive.google.com/... or website'}
                    className="shop-field !min-h-10"
                  />
                </label>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
                <span className="text-xs text-slate-500">
                  {vi ? 'Chưa thể đăng nhập cho đến khi Admin duyệt.' : 'Sign-in unlocks once approved by Admin.'}
                </span>
                <button type="submit" disabled={submitting} className="shop-button !px-6">
                  {submitting
                    ? (vi ? 'Đang gửi hồ sơ…' : 'Submitting…')
                    : (vi ? 'Gửi hồ sơ thẩm định' : 'Submit application')}
                  <ArrowRight size={16} aria-hidden="true" />
                </button>
              </div>
            </form>
          )}
        </section>
      </div>
    </div>
  );
}
