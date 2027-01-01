import React, { useCallback, useEffect, useState } from 'react';
import { FileDown, Package, RefreshCw, RotateCcw, Search, ShieldCheck, Star, Trash2, Wallet } from 'lucide-react';
import { apiRequest } from '../../utils/api.js';
import { useNotice } from '../../context/NoticeContext.jsx';
import { usePortalLang } from '../../context/PortalLangContext.jsx';
import ModalDialog from '../../components/ModalDialog.jsx';
import TablePagination, { paginateList } from '../../components/TablePagination.jsx';
import OperatorReturnsPanel from '../ops/OperatorReturnsPanel.jsx';
import OrderQueuePagination from '../ops/OrderQueuePagination.jsx';
import useOrderQueue from '../ops/useOrderQueue.js';
import AdminPayoutsPanel from './AdminPayoutsPanel.jsx';

const STATUS_LABELS = {
  pending_payment: { vi: 'Chờ thanh toán', en: 'Pending payment' },
  paid: { vi: 'Đã thanh toán', en: 'Paid' },
  processing: { vi: 'Đang xử lý', en: 'Processing' },
  packed: { vi: 'Đã đóng gói', en: 'Packed' },
  customs_clearance: { vi: 'Đang thông quan', en: 'Customs clearance' },
  lost: {vi:'Thất lạc',en:'Lost'},
  cancel_requested: {vi:'Chờ duyệt hủy',en:'Cancellation requested'},
  cleared: { vi: 'Đã thông quan', en: 'Customs cleared' },
  in_transit: { vi: 'Đang vận chuyển', en: 'In transit' },
  delivered: { vi: 'Đã giao', en: 'Delivered' },
  cancelled: { vi: 'Đã hủy', en: 'Cancelled' }
};

const STATUS_BADGE_CLASSES = {
  pending_payment: 'bg-slate-100 text-slate-700',
  paid: 'bg-sky-50 text-sky-800 border border-sky-200',
  processing: 'bg-amber-50 text-amber-800 border border-amber-200',
  packed: 'bg-stone-100 text-stone-800 border border-stone-200',
  customs_clearance: 'bg-amber-50 text-amber-900 border border-amber-200',
  cleared: 'bg-teal-50 text-teal-800 border border-teal-200',
  in_transit: 'bg-sky-50 text-sky-800 border border-sky-200',
  delivered: 'bg-emerald-50 text-emerald-800 border border-emerald-200',
  lost: 'bg-rose-50 text-rose-800 border border-rose-200',
  cancel_requested: 'bg-amber-50 text-amber-900 border border-amber-200',
  cancelled: 'bg-rose-50 text-rose-800 border border-rose-200'
};

export default function AdminOperationsPanel() {
  const showToast = useNotice();
  const { vi, locale, t } = usePortalLang();
  const [tab, setTab] = useState('orders');
  const [countries, setCountries] = useState([]);
  const [searchInput, setSearchInput] = useState('');
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [countryFilter, setCountryFilter] = useState('all');
  const { orders, pagination, loading, error, setPage, reload } = useOrderQueue({
    status: statusFilter, country: countryFilter, search, enabled: tab === 'orders'
  });

  // Moderation state
  const [modSearchInput, setModSearchInput] = useState('');
  const [modSearch, setModSearch] = useState('');
  const [modLoading, setModLoading] = useState(false);
  const [modData, setModData] = useState({ products: [], reviews: [] });
  const [applications, setApplications] = useState([]);
  const [pendingAppsCount, setPendingAppsCount] = useState(0);
  const [appTypeFilter, setAppTypeFilter] = useState('all');
  const [appStatusFilter, setAppStatusFilter] = useState('all');
  const [reviewApp, setReviewApp] = useState(null);
  const [reviewChecklist, setReviewChecklist] = useState({
    identityVerified: false,
    contactVerified: false,
    documentsVerified: false,
    backgroundChecked: false
  });
  const [reviewNoteInput, setReviewNoteInput] = useState('');
  const [reviewError, setReviewError] = useState('');
  const [appBusyId, setAppBusyId] = useState('');
  const [deleteReviewTarget, setDeleteReviewTarget] = useState(null);
  const [retryingOrderId, setRetryingOrderId] = useState('');
  const [appsPage, setAppsPage] = useState(1);
  const [modProductsPage, setModProductsPage] = useState(1);
  const [modReviewsPage, setModReviewsPage] = useState(1);

  const loadModeration = useCallback(async () => {
    setModLoading(true);
    try {
      const qs = modSearch.trim() ? `?search=${encodeURIComponent(modSearch.trim())}` : '';
      const appParams = new URLSearchParams();
      if (appTypeFilter !== 'all') appParams.set('type', appTypeFilter);
      if (appStatusFilter !== 'all') appParams.set('status', appStatusFilter);
      const appQs = appParams.toString() ? `?${appParams.toString()}` : '';
      const [data, appData] = await Promise.all([
        apiRequest(`/api/products/admin/moderation${qs}`),
        apiRequest(`/api/workshops/applications${appQs}`).catch(() => ({ applications: [], pendingCount: 0 }))
      ]);
      setModData({ products: data.products || [], reviews: data.reviews || [] });
      setApplications(appData.applications || []);
      setPendingAppsCount(appData.pendingCount || 0);
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      setModLoading(false);
    }
  }, [modSearch, appTypeFilter, appStatusFilter, showToast]);

  const openAppReview = (app) => {
    setReviewApp(app);
    setReviewChecklist({
      identityVerified: Boolean(app.verificationChecklist?.identityVerified),
      contactVerified: Boolean(app.verificationChecklist?.contactVerified),
      documentsVerified: Boolean(app.verificationChecklist?.documentsVerified),
      backgroundChecked: Boolean(app.verificationChecklist?.backgroundChecked)
    });
    setReviewNoteInput(app.reviewNote || '');
    setReviewError('');
  };

  const handleResolveApplication = async (status) => {
    if (!reviewApp || appBusyId) return;
    const reviewNote = reviewNoteInput.trim();
    const allChecked = Object.values(reviewChecklist).every(Boolean);
    if (status === 'approved') {
      if (!allChecked) {
        setReviewError(t('Vui lòng tick xác nhận đầy đủ cả 4 mục kiểm tra trước khi duyệt.', 'Please confirm all 4 verification checks before approving.'));
        return;
      }
      if (reviewNote.length < 5) {
        setReviewError(t('Vui lòng nhập ghi chú xác minh tối thiểu 5 ký tự.', 'Please enter a verification note (at least 5 characters).'));
        return;
      }
    }
    if (status === 'rejected' && reviewNote.length < 10) {
      setReviewError(t('Vui lòng ghi rõ lý do từ chối (tối thiểu 10 ký tự).', 'Please enter a clear rejection reason (at least 10 characters).'));
      return;
    }
    setReviewError('');
    setAppBusyId(reviewApp._id);
    try {
      await apiRequest(`/api/workshops/applications/${reviewApp._id}`, {
        method: 'PATCH',
        body: { status, reviewNote, verificationChecklist: reviewChecklist }
      });
      const label = reviewApp.applicationType === 'operator' ? reviewApp.applicantName : reviewApp.shopName;
      showToast(
        status === 'approved'
          ? t(`Đã xét duyệt và kích hoạt "${label}".`, `Verified and activated "${label}".`)
          : t(`Đã từ chối hồ sơ "${label}".`, `Rejected application "${label}".`)
      );
      setReviewApp(null);
      await loadModeration();
    } catch (err) {
      setReviewError(err.message);
    } finally {
      setAppBusyId('');
    }
  };

  useEffect(() => {
    apiRequest('/api/workshops/applications?status=pending')
      .then((d) => setPendingAppsCount(d.pendingCount || 0))
      .catch(() => {});
  }, []);

  useEffect(() => {
    if (tab === 'moderation') loadModeration();
  }, [tab, loadModeration]);

  const handleModerateProduct = async (product, patch) => {
    try {
      const res = await apiRequest(`/api/products/${product._id}/moderate`, { method: 'PATCH', body: patch });
      setModData((prev) => ({
        ...prev,
        products: prev.products.map((p) => (p._id === product._id ? { ...p, ...res.product } : p))
      }));
      showToast(t('Đã cập nhật trạng thái sản phẩm.', 'Updated product moderation status.'));
    } catch (err) {
      showToast(err.message, 'error');
    }
  };

  const handleDeleteReview = async () => {
    if (!deleteReviewTarget) return;
    try {
      await apiRequest(`/api/products/reviews/${deleteReviewTarget._id}`, { method: 'DELETE' });
      setModData((prev) => ({
        ...prev,
        reviews: prev.reviews.filter((r) => r._id !== deleteReviewTarget._id)
      }));
      setDeleteReviewTarget(null);
      showToast(t('Đã xóa đánh giá và cập nhật lại điểm sản phẩm.', 'Deleted review and recalculated product rating.'));
    } catch (err) {
      showToast(err.message, 'error');
    }
  };

  const handleRetryPostActions = async (order) => {
    if (retryingOrderId) return;
    setRetryingOrderId(order._id);
    try {
      await apiRequest(`/api/orders/${order._id}/retry-post-actions`, { method: 'POST' });
      showToast(t(`Đã chạy lại hậu xử lý chứng từ cho ${order.orderNumber}.`, `Retried post-checkout actions for ${order.orderNumber}.`));
      reload();
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      setRetryingOrderId('');
    }
  };

  useEffect(() => {
    apiRequest('/api/pricing/countries')
      .then((d) => setCountries(d.countries || []))
      .catch(() => {});
  }, []);

  const statusLabel = (status) => {
    const entry = STATUS_LABELS[status];
    return entry ? (vi ? entry.vi : entry.en) : status;
  };

  return (
    <div className="portal-content space-y-5">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900 sm:text-3xl">
            {t('Đơn hàng, Đổi trả & Đối soát', 'Orders, Returns & Payouts')}
          </h1>
          <p className="text-xs text-slate-500 mt-1">
            {t(
              'Giám sát đơn xuất khẩu, xử lý khiếu nại hoàn tiền và phê duyệt yêu cầu rút tiền của xưởng.',
              'Monitor export orders, resolve refund claims, and approve workshop payout requests.'
            )}
          </p>
        </div>
        <div className="inline-flex flex-wrap rounded-xl border border-slate-200 bg-white p-1 text-xs font-medium">
          <button
            type="button"
            onClick={() => { setPage(1); setTab('orders'); }}
            aria-pressed={tab === 'orders'}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 ${tab === 'orders' ? 'bg-[#1d4d3a] text-white font-semibold' : 'text-slate-600 hover:bg-slate-50'}`}
          >
            <Package size={14} /> {t('Đơn hàng toàn sàn', 'All Platform Orders')}
          </button>
          <button
            type="button"
            onClick={() => setTab('returns')}
            aria-pressed={tab === 'returns'}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 ${tab === 'returns' ? 'bg-[#1d4d3a] text-white font-semibold' : 'text-slate-600 hover:bg-slate-50'}`}
          >
            <RotateCcw size={14} /> {t('Đổi trả & Hoàn tiền', 'Returns & Refunds')}
          </button>
          <button
            type="button"
            onClick={() => setTab('payouts')}
            aria-pressed={tab === 'payouts'}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 ${tab === 'payouts' ? 'bg-[#1d4d3a] text-white font-semibold' : 'text-slate-600 hover:bg-slate-50'}`}
          >
            <Wallet size={14} /> {t('Đối soát & Rút tiền', 'Payouts & Settlement')}
          </button>
          <button
            type="button"
            onClick={() => setTab('moderation')}
            aria-pressed={tab === 'moderation'}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 ${tab === 'moderation' ? 'bg-[#1d4d3a] text-white font-semibold' : 'text-slate-600 hover:bg-slate-50'}`}
          >
            <ShieldCheck size={14} /> {t('Kiểm duyệt', 'Moderation')}
            {pendingAppsCount > 0 && (
              <span className="ml-1 rounded-full bg-amber-500 px-1.5 py-0.5 text-[10px] font-bold text-white leading-none">
                {pendingAppsCount}
              </span>
            )}
          </button>
        </div>
      </header>

      {tab === 'returns' ? (
        <OperatorReturnsPanel embedded />
      ) : tab === 'payouts' ? (
        <AdminPayoutsPanel />
      ) : tab === 'moderation' ? (
        <div className="space-y-4">
          <div className="card-glass p-4 flex flex-wrap items-center gap-2 text-xs">
            <form
              onSubmit={(e) => {
                e.preventDefault();
                setAppsPage(1);
                setModProductsPage(1);
                setModReviewsPage(1);
                setModSearch(modSearchInput);
              }}
              className="flex items-center rounded-lg border border-slate-300 bg-white px-2.5 flex-1 min-w-52"
            >
              <Search size={14} className="text-slate-400" />
              <input
                aria-label={t('Tìm sản phẩm, SKU, xưởng hoặc nội dung đánh giá', 'Search products, SKU, workshop, or review text')}
                value={modSearchInput}
                onChange={(e) => setModSearchInput(e.target.value)}
                placeholder={t('Tìm sản phẩm, SKU, xưởng hoặc đánh giá…', 'Search products, SKU, workshop, or reviews…')}
                className="w-full px-2 py-1.5 outline-none"
              />
            </form>
            <button type="button" onClick={loadModeration} className="p-2 rounded-lg border border-slate-200 bg-white hover:bg-slate-50" aria-label={t('Tải lại', 'Reload')}>
              <RefreshCw size={14} />
            </button>
          </div>

          <div className="card-glass overflow-x-auto">
            <div className="px-4 py-3 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-sm font-semibold text-slate-900">
                {t(`Xét duyệt hồ sơ Người bán & Vận hành (${applications.length})`, `Seller & Operator Applications (${applications.length})`)}
                {pendingAppsCount > 0 && (
                  <span className="ml-2 rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-bold text-amber-800">
                    {pendingAppsCount} {t('chờ duyệt', 'pending')}
                  </span>
                )}
              </h2>
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <select aria-label={t('Lọc loại hồ sơ', 'Filter application type')} value={appTypeFilter} onChange={(e) => { setAppsPage(1); setAppTypeFilter(e.target.value); }} className="rounded-lg border border-slate-300 bg-white px-2.5 py-1 font-medium">
                  <option value="all">{t('Mọi vai trò', 'All roles')}</option>
                  <option value="seller">{t('Người bán (Seller)', 'Seller')}</option>
                  <option value="operator">{t('Vận hành (Operator)', 'Operator')}</option>
                </select>
                <select aria-label={t('Lọc trạng thái hồ sơ', 'Filter application status')} value={appStatusFilter} onChange={(e) => { setAppsPage(1); setAppStatusFilter(e.target.value); }} className="rounded-lg border border-slate-300 bg-white px-2.5 py-1 font-medium">
                  <option value="all">{t('Mọi trạng thái', 'All statuses')}</option>
                  <option value="pending">{t('Chờ duyệt', 'Pending')}</option>
                  <option value="approved">{t('Đã duyệt', 'Approved')}</option>
                  <option value="rejected">{t('Từ chối', 'Rejected')}</option>
                </select>
              </div>
            </div>
            <table className="w-full min-w-[760px] text-left text-xs">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 font-medium">
                <tr>
                  <th className="p-3">{t('Loại / Nguồn', 'Role / Source')}</th>
                  <th className="p-3">{t('Thông tin chính', 'Primary Info')}</th>
                  <th className="p-3">{t('Người đăng ký', 'Applicant')}</th>
                  <th className="p-3">{t('MST / CCCD / Mã', 'Tax ID / ID Code')}</th>
                  <th className="p-3">{t('Trạng thái', 'Status')}</th>
                  <th className="p-3">{t('Xét duyệt', 'Review')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {modLoading ? (
                  <tr><td colSpan={6} className="p-6 text-center text-slate-500">{t('Đang tải hồ sơ đăng ký…', 'Loading applications…')}</td></tr>
                ) : applications.length === 0 ? (
                  <tr><td colSpan={6} className="p-6 text-center text-slate-500">{t('Chưa có hồ sơ đăng ký nào khớp bộ lọc.', 'No matching applications.')}</td></tr>
                ) : paginateList(applications, appsPage, 10).items.map((app) => {
                  const isPending = app.status === 'pending';
                  const isOp = app.applicationType === 'operator';
                  const badgeCls = app.status === 'approved'
                    ? 'bg-emerald-100 text-emerald-800'
                    : app.status === 'rejected'
                      ? 'bg-rose-100 text-rose-800'
                      : 'bg-amber-100 text-amber-800';
                  return (
                    <tr key={app._id} className="hover:bg-slate-50">
                      <td className="p-3 whitespace-nowrap">
                        <span className={`inline-block rounded-full px-2 py-0.5 font-bold ${isOp ? 'bg-indigo-100 text-indigo-800' : 'bg-amber-50 text-amber-900 border border-amber-200'}`}>
                          {isOp ? 'Operator' : 'Seller'}
                        </span>
                        <div className="mt-1 text-[10px] text-slate-500">
                          {app.source === 'direct_register' ? t('Đăng ký mới', 'Direct signup') : t('Nâng cấp buyer', 'Buyer upgrade')}
                        </div>
                      </td>
                      <td className="p-3">
                        <div className="font-semibold text-slate-900">{isOp ? `${app.department || '—'} · ${app.experienceYears || 0} ${t('năm KN', 'yrs exp')}` : app.shopName}</div>
                        <div className="text-[11px] text-slate-500">{isOp ? new Date(app.createdAt).toLocaleDateString(locale) : `${app.originProvince} · ${app.category} · ${new Date(app.createdAt).toLocaleDateString(locale)}`}</div>
                      </td>
                      <td className="p-3">
                        <div className="font-medium text-slate-800">{app.applicantName}</div>
                        <div className="text-[11px] text-slate-500">{app.applicantEmail}</div>
                        {app.phone && <div className="text-[11px] font-mono text-slate-600">{app.phone}</div>}
                      </td>
                      <td className="p-3 font-mono text-[11px] text-slate-700">{app.taxOrLicenseCode || '—'}</td>
                      <td className="p-3 whitespace-nowrap">
                        <span className={`px-2.5 py-0.5 rounded-full font-bold ${badgeCls}`}>
                          {app.status === 'approved' ? t('Đã duyệt', 'Approved') : app.status === 'rejected' ? t('Từ chối', 'Rejected') : t('Chờ duyệt', 'Pending')}
                        </span>
                        {app.reviewNote && <div className="mt-1 max-w-44 whitespace-normal text-[11px] text-slate-500 line-clamp-2">{app.reviewNote}</div>}
                      </td>
                      <td className="p-3 whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => openAppReview(app)}
                          className={`rounded-lg px-3 py-1.5 font-bold ${isPending ? 'bg-[#1d4d3a] text-white hover:bg-[#163d2e]' : 'border border-slate-300 text-slate-700 hover:bg-slate-50'}`}
                        >
                          {isPending ? t('Kiểm tra & Duyệt', 'Review & Decide') : t('Xem chi tiết', 'View details')}
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            <TablePagination
              page={appsPage}
              pageSize={10}
              total={applications.length}
              setPage={setAppsPage}
              loading={modLoading}
              unitVi="hồ sơ"
              unitEn="applications"
              className="border-t border-slate-100 p-3"
            />
          </div>

          {reviewApp && (
            <ModalDialog onClose={() => { if (!appBusyId) setReviewApp(null); }} aria-labelledby="review-app-title" className="portal-modal max-w-xl">
              <div className="space-y-4 p-4 text-xs sm:p-6">
                <div className="flex items-start justify-between gap-2 border-b pb-3">
                  <div>
                    <h2 id="review-app-title" className="text-base font-semibold text-slate-900">
                      {reviewApp.applicationType === 'operator'
                        ? t('Thẩm định hồ sơ Vận hành (Operator)', 'Review Operator Application')
                        : t('Thẩm định hồ sơ Người bán (Seller)', 'Review Seller Application')}
                    </h2>
                    <p className="text-slate-500">{reviewApp.applicantName} · {reviewApp.applicantEmail}</p>
                  </div>
                  <span className={`rounded-full px-2.5 py-0.5 font-bold ${reviewApp.status === 'approved' ? 'bg-emerald-100 text-emerald-800' : reviewApp.status === 'rejected' ? 'bg-rose-100 text-rose-800' : 'bg-amber-100 text-amber-800'}`}>
                    {reviewApp.status === 'approved' ? t('Đã duyệt', 'Approved') : reviewApp.status === 'rejected' ? t('Từ chối', 'Rejected') : t('Chờ duyệt', 'Pending')}
                  </span>
                </div>

                <dl className="grid gap-2 rounded-xl border border-slate-200 bg-slate-50 p-3 sm:grid-cols-2">
                  <div><dt className="text-slate-500">{t('SĐT liên hệ', 'Phone')}</dt><dd className="font-mono font-semibold text-slate-900">{reviewApp.phone || '—'}</dd></div>
                  <div><dt className="text-slate-500">{reviewApp.applicationType === 'operator' ? t('CCCD / Mã NV / Chứng chỉ', 'ID / Employee code') : t('MST / Số GPKD', 'Tax ID / License')}</dt><dd className="font-mono font-semibold text-slate-900">{reviewApp.taxOrLicenseCode || '—'}</dd></div>
                  {reviewApp.applicationType === 'operator' ? (
                    <>
                      <div><dt className="text-slate-500">{t('Bộ phận', 'Department')}</dt><dd className="font-semibold text-slate-900">{reviewApp.department || '—'}</dd></div>
                      <div><dt className="text-slate-500">{t('Kinh nghiệm', 'Experience')}</dt><dd className="font-semibold text-slate-900">{reviewApp.experienceYears || 0} {t('năm', 'years')}</dd></div>
                    </>
                  ) : (
                    <>
                      <div><dt className="text-slate-500">{t('Tên xưởng', 'Workshop name')}</dt><dd className="font-semibold text-slate-900">{reviewApp.shopName}</dd></div>
                      <div><dt className="text-slate-500">{t('Tỉnh / Danh mục', 'Province / Category')}</dt><dd className="font-semibold text-slate-900">{reviewApp.originProvince} · {reviewApp.category}</dd></div>
                    </>
                  )}
                  <div className="sm:col-span-2"><dt className="text-slate-500">{t('Mô tả năng lực / giới thiệu', 'Description')}</dt><dd className="mt-0.5 text-slate-800 whitespace-pre-wrap">{reviewApp.description || '—'}</dd></div>
                  {reviewApp.portfolioOrDocsNote && (
                    <div className="sm:col-span-2"><dt className="text-slate-500">{t('Tài liệu minh chứng', 'Supporting docs')}</dt><dd className="mt-0.5 break-all text-[#1d4d3a] font-medium">{reviewApp.portfolioOrDocsNote}</dd></div>
                  )}
                </dl>

                <fieldset disabled={reviewApp.status !== 'pending' || Boolean(appBusyId)} className="space-y-2 rounded-xl border border-amber-200 bg-amber-50/50 p-3">
                  <legend className="px-1 font-bold text-amber-950">{t('Checklist thẩm định bắt buộc (cần đủ 4/4 để duyệt)', 'Mandatory Verification Checklist (4/4 required to approve)')}</legend>
                  {[
                    ['identityVerified', t('Đã xác minh danh tính người đăng ký', 'Verified applicant identity')],
                    ['contactVerified', t('Đã gọi/xác minh email & số điện thoại liên hệ', 'Verified phone/email contact')],
                    ['documentsVerified', t('Đã đối chiếu MST / GPKD / CCCD hoặc chứng chỉ', 'Verified tax ID / license / ID or certificates')],
                    ['backgroundChecked', t('Đã rà soát lý lịch & phù hợp chính sách VietBridge', 'Passed background & policy compliance review')]
                  ].map(([key, label]) => (
                    <label key={key} className="flex items-start gap-2 text-slate-800">
                      <input
                        type="checkbox"
                        checked={Boolean(reviewChecklist[key])}
                        onChange={(e) => setReviewChecklist((prev) => ({ ...prev, [key]: e.target.checked }))}
                        className="mt-0.5 h-4 w-4 accent-[#1d4d3a]"
                      />
                      <span>{label}</span>
                    </label>
                  ))}
                </fieldset>

                <div className="space-y-1">
                  <label htmlFor="review-app-note" className="block font-semibold text-slate-700">
                    {t('Biên bản / ghi chú xét duyệt (≥5 ký tự khi duyệt, ≥10 ký tự khi từ chối)', 'Review note (≥5 chars to approve, ≥10 chars to reject)')}
                  </label>
                  <textarea
                    id="review-app-note"
                    rows={3}
                    disabled={reviewApp.status !== 'pending' || Boolean(appBusyId)}
                    value={reviewNoteInput}
                    onChange={(e) => setReviewNoteInput(e.target.value)}
                    placeholder={t('Ghi lại kết quả xác minh SĐT, giấy tờ, hoặc lý do từ chối…', 'Record phone/doc verification findings or rejection reason…')}
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2"
                  />
                </div>

                {reviewError && <p role="alert" className="rounded-lg bg-rose-50 border border-rose-200 p-2.5 text-rose-800">{reviewError}</p>}

                <div className="flex flex-wrap items-center justify-between gap-2 border-t pt-3">
                  {reviewApp.reviewedByName ? (
                    <span className="text-[11px] text-slate-500">
                      {t('Người duyệt', 'Reviewed by')}: <strong>{reviewApp.reviewedByName}</strong>
                    </span>
                  ) : <span />}
                  <div className="flex flex-wrap gap-2">
                    <button type="button" disabled={Boolean(appBusyId)} onClick={() => setReviewApp(null)} className="rounded-lg border border-slate-300 px-3 py-1.5 font-semibold">
                      {t('Đóng', 'Close')}
                    </button>
                    {reviewApp.status === 'pending' && (
                      <>
                        <button
                          type="button"
                          disabled={Boolean(appBusyId)}
                          onClick={() => handleResolveApplication('rejected')}
                          className="rounded-lg border border-rose-300 px-3 py-1.5 font-bold text-rose-700 hover:bg-rose-50 disabled:opacity-50"
                        >
                          {t('Từ chối hồ sơ', 'Reject')}
                        </button>
                        <button
                          type="button"
                          disabled={Boolean(appBusyId) || !Object.values(reviewChecklist).every(Boolean)}
                          onClick={() => handleResolveApplication('approved')}
                          className="rounded-lg bg-emerald-700 px-3.5 py-1.5 font-bold text-white hover:bg-emerald-800 disabled:opacity-45"
                        >
                          {appBusyId ? t('Đang lưu…', 'Saving…') : t('Duyệt & Kích hoạt', 'Approve & Activate')}
                        </button>
                      </>
                    )}
                  </div>
                </div>
              </div>
            </ModalDialog>
          )}

          <div className="card-glass overflow-x-auto">
            <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between">
              <h2 className="text-sm font-semibold text-slate-900">{t(`Kiểm duyệt sản phẩm (${modData.products.length})`, `Product Moderation (${modData.products.length})`)}</h2>
            </div>
            <table className="w-full min-w-[680px] text-left text-xs">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 font-medium">
                <tr>
                  <th className="p-3">{t('Sản phẩm / SKU', 'Product / SKU')}</th>
                  <th className="p-3">{t('Xưởng', 'Workshop')}</th>
                  <th className="p-3 text-right">{t('Giá / Tồn', 'Price / Stock')}</th>
                  <th className="p-3">{t('Hiển thị', 'Active')}</th>
                  <th className="p-3">{t('Nổi bật', 'Featured')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {modLoading ? (
                  <tr><td colSpan={5} className="p-6 text-center text-slate-500">{t('Đang tải dữ liệu kiểm duyệt…', 'Loading moderation queue…')}</td></tr>
                ) : modData.products.length === 0 ? (
                  <tr><td colSpan={5} className="p-6 text-center text-slate-500">{t('Không có sản phẩm phù hợp.', 'No matching products.')}</td></tr>
                ) : paginateList(modData.products, modProductsPage, 10).items.map((p) => (
                  <tr key={p._id} className="hover:bg-slate-50">
                    <td className="p-3">
                      <div className="font-semibold text-slate-900">{vi ? (p.name?.vi || p.name?.en) : (p.name?.en || p.name?.vi)}</div>
                      <div className="font-mono text-[11px] text-slate-500">{p.sku} · {p.rating || 0}★ ({p.reviewCount || 0})</div>
                    </td>
                    <td className="p-3 text-slate-700">{p.sellerName}</td>
                    <td className="p-3 text-right tabular-nums">${Number(p.priceUSD || 0).toFixed(2)} · {p.stock}</td>
                    <td className="p-3">
                      <button
                        type="button"
                        onClick={() => handleModerateProduct(p, { isActive: !p.isActive })}
                        className={`px-2.5 py-0.5 rounded-full font-bold ${p.isActive ? 'bg-emerald-100 text-emerald-800' : 'bg-rose-100 text-rose-800'}`}
                      >
                        {p.isActive ? t('Đang bán', 'Active') : t('Đã ẩn', 'Hidden')}
                      </button>
                    </td>
                    <td className="p-3">
                      <button
                        type="button"
                        onClick={() => handleModerateProduct(p, { featured: !p.featured })}
                        className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full font-bold ${p.featured ? 'bg-amber-100 text-amber-800' : 'bg-slate-100 text-slate-600'}`}
                      >
                        <Star size={11} className={p.featured ? 'fill-amber-500' : ''} /> {p.featured ? t('Nổi bật', 'Featured') : t('Thường', 'Standard')}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            <TablePagination
              page={modProductsPage}
              pageSize={10}
              total={modData.products.length}
              setPage={setModProductsPage}
              loading={modLoading}
              unitVi="sản phẩm"
              unitEn="products"
              className="border-t border-slate-100 p-3"
            />
          </div>

          <div className="card-glass overflow-x-auto">
            <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between">
              <h2 className="text-sm font-semibold text-slate-900">{t(`Kiểm duyệt đánh giá (${modData.reviews.length})`, `Review Moderation (${modData.reviews.length})`)}</h2>
            </div>
            <table className="w-full min-w-[680px] text-left text-xs">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 font-medium">
                <tr>
                  <th className="p-3">{t('Người viết / Điểm', 'Author / Rating')}</th>
                  <th className="p-3">{t('Sản phẩm', 'Product')}</th>
                  <th className="p-3">{t('Nội dung', 'Comment')}</th>
                  <th className="p-3">{t('Thao tác', 'Action')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {modLoading ? (
                  <tr><td colSpan={4} className="p-6 text-center text-slate-500">{t('Đang tải đánh giá…', 'Loading reviews…')}</td></tr>
                ) : modData.reviews.length === 0 ? (
                  <tr><td colSpan={4} className="p-6 text-center text-slate-500">{t('Không có đánh giá phù hợp.', 'No matching reviews.')}</td></tr>
                ) : paginateList(modData.reviews, modReviewsPage, 10).items.map((r) => (
                  <tr key={r._id} className="hover:bg-slate-50">
                    <td className="p-3 whitespace-nowrap">
                      <div className="font-semibold text-slate-900">{r.userName}</div>
                      <div className="text-amber-600 font-bold">{r.rating}★ {r.verifiedPurchase ? `· ${t('Đã mua', 'Verified')}` : ''}</div>
                    </td>
                    <td className="p-3">{vi ? (r.productId?.name?.vi || r.productId?.name?.en) : (r.productId?.name?.en || r.productId?.name?.vi) || '—'}</td>
                    <td className="p-3 max-w-md">
                      {r.title && <div className="font-semibold text-slate-800">{r.title}</div>}
                      <div className="text-slate-600 line-clamp-2">{r.comment}</div>
                    </td>
                    <td className="p-3 whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => setDeleteReviewTarget(r)}
                        className="inline-flex items-center gap-1 rounded-lg border border-rose-300 px-2.5 py-1 font-bold text-rose-700 hover:bg-rose-50"
                      >
                        <Trash2 size={12} /> {t('Xóa', 'Delete')}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            <TablePagination
              page={modReviewsPage}
              pageSize={10}
              total={modData.reviews.length}
              setPage={setModReviewsPage}
              loading={modLoading}
              unitVi="đánh giá"
              unitEn="reviews"
              className="border-t border-slate-100 p-3"
            />
          </div>

          {deleteReviewTarget && (
            <ModalDialog onClose={() => setDeleteReviewTarget(null)} aria-labelledby="delete-review-title" className="portal-modal max-w-md">
              <div className="space-y-4 p-4 text-xs sm:p-6">
                <h2 id="delete-review-title" className="text-base font-semibold text-rose-800">
                  {t('Xác nhận xóa đánh giá', 'Confirm Review Deletion')}
                </h2>
                <p className="text-slate-600">
                  {t(
                    `Xóa đánh giá của "${deleteReviewTarget.userName}"? Điểm trung bình và tổng lượt đánh giá của sản phẩm sẽ được tính lại tự động.`,
                    `Delete review by "${deleteReviewTarget.userName}"? The product's average rating and review count will be recalculated.`
                  )}
                </p>
                <div className="rounded-lg bg-slate-50 border border-slate-200 p-2.5 text-slate-700">
                  {deleteReviewTarget.comment}
                </div>
                <div className="flex justify-end gap-2">
                  <button type="button" onClick={() => setDeleteReviewTarget(null)} className="rounded-lg border border-slate-300 px-3 py-1.5 font-semibold">
                    {t('Hủy', 'Cancel')}
                  </button>
                  <button type="button" onClick={handleDeleteReview} className="rounded-lg bg-rose-700 px-3 py-1.5 font-bold text-white hover:bg-rose-800">
                    {t('Xác nhận xóa', 'Confirm delete')}
                  </button>
                </div>
              </div>
            </ModalDialog>
          )}
        </div>
      ) : (
        <div className="space-y-4">
          <div className="card-glass p-4 flex flex-wrap items-center gap-2 text-xs">
            <form onSubmit={(e) => { e.preventDefault(); setPage(1); setSearch(searchInput.trim()); }} className="flex items-center rounded-lg border border-slate-300 bg-white px-2.5 flex-1 min-w-48">
              <Search size={14} className="text-slate-400" />
              <input
                value={searchInput}
                aria-label={t('Tìm mã đơn, tên hoặc email khách hàng', 'Search order number, customer name, or email')}
                onChange={(e) => setSearchInput(e.target.value)}
                placeholder={t('Tìm mã đơn, tên hoặc email khách…', 'Search order #, customer name, or email…')}
                className="w-full px-2 py-1.5 outline-none"
              />
            </form>
            <select aria-label={t('Lọc theo quốc gia', 'Filter by country')} value={countryFilter} onChange={(e) => { setPage(1); setCountryFilter(e.target.value); }} className="border border-slate-300 rounded-lg px-3 py-1.5 font-medium bg-white">
              <option value="all">{t('Tất cả quốc gia', 'All countries')}</option>
              {countries.map((c) => (
                <option key={c.code} value={c.code}>
                  {c.code} — {vi ? (c.name?.vi || c.name?.en) : (c.name?.en || c.name?.vi)}
                </option>
              ))}
            </select>
            <select aria-label={t('Lọc theo trạng thái', 'Filter by status')} value={statusFilter} onChange={(e) => { setPage(1); setStatusFilter(e.target.value); }} className="border border-slate-300 rounded-lg px-3 py-1.5 font-medium bg-white">
              <option value="all">{t('Tất cả trạng thái', 'All statuses')}</option>
              {Object.entries(STATUS_LABELS).map(([k, v]) => <option key={k} value={k}>{vi ? v.vi : v.en}</option>)}
            </select>
            <button type="button" onClick={reload} className="p-2 rounded-lg border border-slate-200 bg-white hover:bg-slate-50" aria-label={t('Tải lại', 'Reload')}>
              <RefreshCw size={14} />
            </button>
          </div>

          <div className="card-glass overflow-x-auto">
            <table role="table" aria-busy={loading} className="portal-responsive-table w-full lg:min-w-[740px] text-left text-xs">
              <thead className="sr-only border-b border-slate-200 bg-slate-50 font-medium text-slate-600 lg:not-sr-only">
                <tr>
                  <th className="p-3">{t('Mã đơn / Ngày', 'Order # / Date')}</th>
                  <th className="p-3">{t('Khách hàng', 'Customer')}</th>
                  <th className="p-3">{t('Tuyến / Hãng', 'Route / Carrier')}</th>
                  <th className="p-3">{t('Tổng tiền', 'Total')}</th>
                  <th className="p-3">{t('Trạng thái', 'Status')}</th>
                  <th className="p-3">{t('Chứng từ', 'Documents')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {loading ? (
                  <tr><td colSpan={6} className="p-6 text-center text-slate-500">{t('Đang tải danh sách đơn…', 'Loading orders…')}</td></tr>
                ) : error ? (
                  <tr><td colSpan={6} className="p-6 text-center"><span role="alert">{error}</span>{' '}<button type="button" onClick={reload} className="font-semibold underline">{t('Thử lại', 'Retry')}</button></td></tr>
                ) : orders.length === 0 ? (
                  <tr><td colSpan={6} className="p-6 text-center text-slate-500">{t('Không tìm thấy đơn phù hợp.', 'No matching orders found.')}</td></tr>
                ) : (
                  orders.map((o) => {
                    const docNum = o.documentNumber || `INV-${String(o.orderNumber || '').replace(/^VB-/, '')}`;
                    const decimals = ['VND', 'JPY', 'KRW'].includes(o.currency) ? 0 : 2;
                    const localFormatted = Number(o.totalLocal || 0).toLocaleString('en-US', {
                      minimumFractionDigits: decimals,
                      maximumFractionDigits: decimals
                    });
                    const displayStatus = o.cancellationMode === 'pending' ? 'cancel_requested' : o.status;
                    const badgeCls = STATUS_BADGE_CLASSES[displayStatus] || 'bg-slate-100 text-slate-700';
                    return (
                      <tr key={o._id} role="row" className="portal-record hover:bg-slate-50">
                        <td role="cell" className="portal-record-primary p-3">
                          <div className="font-mono font-semibold text-slate-900">{o.orderNumber}</div>
                          <div className="text-xs text-slate-500 tabular-nums">{new Date(o.createdAt).toLocaleDateString(locale)}</div>
                        </td>
                        <td role="cell" className="p-3">
                          <span className="portal-record-label">{t('Khách hàng', 'Customer')}</span>
                          <div className="font-medium text-slate-900">{o.buyerName}</div>
                          <div className="text-xs text-slate-500">{o.buyerEmail}</div>
                        </td>
                        <td role="cell" className="p-3 lg:whitespace-nowrap">
                          <span className="portal-record-label">{t('Tuyến / Hãng vận chuyển', 'Route / Carrier')}</span>
                          <div>VN → <strong>{o.destinationCountry}</strong> ({o.incoterms})</div>
                          <div className="text-xs text-slate-500">{o.carrierName}</div>
                        </td>
                        <td role="cell" className="p-3 font-semibold text-[#1d4d3a] tabular-nums lg:whitespace-nowrap">
                          <span className="portal-record-label">{t('Tổng đơn', 'Order total')}</span>
                          {Number(o.refundedUSD || 0) > 0 ? (
                            <div className="space-y-0.5">
                              <div>{t('Đã thu', 'Collected')} ${Number(o.totalUSD || 0).toFixed(2)}</div>
                              <div className="text-[11px] font-medium text-rose-700">
                                {t('Đã hoàn', 'Refunded')} ${Number(o.refundedUSD).toFixed(2)} · {t('Còn', 'Net')} ${Number(o.netUSD ?? Math.max(0, o.totalUSD - o.refundedUSD)).toFixed(2)}
                              </div>
                            </div>
                          ) : (
                            <>
                              ${Number(o.totalUSD || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                              <div className="text-xs font-normal text-slate-500">{localFormatted} {o.currency}</div>
                            </>
                          )}
                        </td>
                        <td role="cell" className="portal-record-status p-3 lg:whitespace-nowrap">
                          <span className={`px-2.5 py-0.5 rounded-full font-medium ${badgeCls}`}>
                            {statusLabel(displayStatus)}
                          </span>
                        </td>
                        <td role="cell" className="portal-record-actions p-3 whitespace-nowrap">
                          {o.status === 'cancelled' ? '—' : ['pending','failed'].includes(o.postCheckout?.documentStatus) ? (
                            <button
                              type="button"
                              disabled={retryingOrderId === o._id}
                              onClick={() => handleRetryPostActions(o)}
                              className="inline-flex items-center gap-1 font-medium text-amber-800 hover:underline disabled:opacity-50"
                            >
                              <RefreshCw size={12} /> {t('Thử lại', 'Retry')}
                            </button>
                          ) : (
                          <a href={`/api/documents/${docNum}/pdf`} className="inline-flex items-center gap-1 font-medium text-[#1d4d3a] hover:underline">
                            <FileDown size={13} /> PDF
                          </a>)}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>

          <OrderQueuePagination pagination={pagination} loading={loading || Boolean(error)} setPage={setPage} />
        </div>
      )}
    </div>
  );
}
