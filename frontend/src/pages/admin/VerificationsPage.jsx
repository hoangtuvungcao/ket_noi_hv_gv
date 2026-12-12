import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ChevronLeft, ChevronRight, Search } from 'lucide-react';
import { dateLabel, profileError, profileService } from '../../services/profile.service';
import { buttonClass, inputClass, Loading, Notice, ProfileShell, secondaryClass, UserAvatar, VerificationBadge } from '../../components/profile/ProfileUi';

const VerificationsPage = () => {
  const [status, setStatus] = useState('pending');
  const [query, setQuery] = useState('');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [data, setData] = useState({ items: [], total: 0 });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [reload, setReload] = useState(0);
  const limit = 10;
  useEffect(() => {
    let active = true; setLoading(true); setError('');
    profileService.queue({ status, page, limit, q: search || undefined }).then((result) => { if (active) setData(result.data); })
      .catch((err) => { if (active) setError(profileError(err)); }).finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [status, page, search, reload]);

  return <ProfileShell title="Kiểm duyệt hồ sơ gia sư" description="Kiểm tra hồ sơ đã gửi, đối chiếu giấy tờ và ghi nhận kết quả xác minh.">
    <form onSubmit={(event) => { event.preventDefault(); setPage(1); setSearch(query.trim()); }} className="grid gap-4 rounded-2xl border border-slate-200 bg-white p-5 sm:grid-cols-[180px_1fr_auto] sm:items-end"><div><label htmlFor="verification-status" className="mb-2 block text-sm font-bold">Trạng thái</label><select id="verification-status" value={status} onChange={(event) => { setStatus(event.target.value); setPage(1); }} className={inputClass}><option value="pending">Đang chờ duyệt</option><option value="approved">Đã xác minh</option><option value="rejected">Đã từ chối</option></select></div><div><label htmlFor="verification-search" className="mb-2 block text-sm font-bold">Tìm hồ sơ</label><input id="verification-search" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Họ tên hoặc email" maxLength={100} className={inputClass} /></div><button type="submit" disabled={loading} className={buttonClass}><Search className="h-4 w-4" />Tìm kiếm</button></form>
    <Notice>{error}</Notice>{error && <button type="button" onClick={() => setReload((value) => value + 1)} className={secondaryClass}>Thử tải lại</button>}
    {loading ? <Loading /> : !error && <section className="overflow-hidden rounded-3xl border border-slate-200 bg-white"><div className="border-b px-5 py-4 text-sm text-slate-600">{data.total} hồ sơ</div>{data.items.length === 0 ? <p className="p-10 text-center text-slate-500">Chưa có hồ sơ phù hợp.</p> : <ul className="divide-y divide-slate-100">{data.items.map((item) => <li key={item.userId} className="flex flex-col justify-between gap-4 p-5 sm:flex-row sm:items-center"><div className="flex min-w-0 items-center gap-3"><UserAvatar avatar={item.avatar} name={item.fullName} /><div className="min-w-0"><h2 className="font-bold text-slate-900">{item.fullName || 'Chưa cập nhật họ tên'}</h2><p className="break-all text-sm text-slate-500">{item.email}</p><p className="mt-1 text-xs text-slate-500">Gửi duyệt: {dateLabel(item.submittedAt)}</p></div></div><div className="flex flex-wrap items-center gap-3"><VerificationBadge status={item.verificationStatus} /><Link to={`/admin/verifications/${item.userId}`} className={secondaryClass}>Xem hồ sơ</Link></div></li>)}</ul>}<div className="flex items-center justify-between gap-3 border-t px-5 py-4"><button type="button" disabled={page <= 1} onClick={() => setPage((value) => value - 1)} className={secondaryClass}><ChevronLeft className="h-4 w-4" />Trước</button><span className="text-sm text-slate-500">Trang {page} / {Math.max(1, Math.ceil(data.total / limit))}</span><button type="button" disabled={page * limit >= data.total} onClick={() => setPage((value) => value + 1)} className={secondaryClass}>Sau<ChevronRight className="h-4 w-4" /></button></div></section>}
  </ProfileShell>;
};

export default VerificationsPage;
