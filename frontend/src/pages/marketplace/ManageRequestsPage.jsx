import React, { useEffect, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { marketplace } from '../../services/marketplace.service';
import { profileError } from '../../services/profile.service';
import { buttonClass, inputClass, Loading, Notice, secondaryClass } from '../../components/profile/ProfileUi';
import { MarketplaceShell, Pagination, panelClass, postStatuses, RequestSummary } from '../../components/marketplace/MarketplaceUi';

export default function ManageRequestsPage({ admin = false }) {
  const location = useLocation();
  const [status, setStatus] = useState(admin ? 'pending_review' : ''); const [page, setPage] = useState(1);
  const [data, setData] = useState({ items: [], total: 0, page: 1, limit: 10 });
  const [loading, setLoading] = useState(true); const [error, setError] = useState(''); const [message, setMessage] = useState(location.state?.message || '');
  const [reload, setReload] = useState(0); const [deleting, setDeleting] = useState(null); const [busy, setBusy] = useState(false);
  useEffect(() => {
    let active = true; setLoading(true); setError('');
    marketplace[admin ? 'posts' : 'mine']({ status: status || undefined, page, limit: 10 }).then((res) => { if (active) setData(res.data); })
      .catch((err) => { if (active) setError(profileError(err)); }).finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [admin, status, page, reload]);
  const remove = async () => {
    setBusy(true); setError(''); setMessage('');
    try { await marketplace.remove(deleting.id, deleting.version); setMessage('Đã gỡ tin khỏi danh sách.'); setDeleting(null); setPage(1); setReload((v) => v + 1); }
    catch (err) { setError(profileError(err)); setDeleting(null); setReload((v) => v + 1); }
    finally { setBusy(false); }
  };
  return <MarketplaceShell title={admin ? 'Kiểm duyệt tin tìm gia sư' : 'Yêu cầu tìm gia sư của tôi'} description={admin ? 'Xem nội dung, kiểm tra cảnh báo và duyệt hoặc từ chối với lý do cụ thể.' : 'Theo dõi kết quả kiểm duyệt, chỉnh sửa hoặc gỡ yêu cầu của bạn.'} extra={!admin && <Link to="/student/requests/new" className={buttonClass}>Đăng yêu cầu mới</Link>}>
    <Notice>{error}</Notice><Notice success>{message}</Notice>
    <div className="flex flex-wrap items-center gap-3"><label htmlFor="post-status" className="font-semibold">Trạng thái</label><select id="post-status" className={`${inputClass} sm:max-w-xs`} value={status} onChange={(event) => { setStatus(event.target.value); setPage(1); }}>{!admin && <option value="">Tất cả</option>}{Object.entries(postStatuses).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select><button className={secondaryClass} onClick={() => setReload((v) => v + 1)}>Tải lại</button></div>
    {loading ? <Loading /> : !error && <>{data.items.length ? <div className="space-y-4">{data.items.map((item) => <article key={item.id} className={panelClass}><RequestSummary item={item} />{item.rejectReason && <p className="mt-4 rounded-xl bg-rose-50 p-3 text-sm text-rose-700">Lý do từ chối: {item.rejectReason}</p>}{admin && item.moderationFlags.length > 0 && <p className="mt-3 text-sm font-semibold text-amber-800">Cảnh báo: {item.moderationFlags.includes('blocked_keyword') ? 'Có từ khóa bị chặn' : 'Có thông tin liên hệ hoặc mã HTML'}</p>}<div className="mt-5 flex flex-wrap gap-3">{admin ? <Link className={secondaryClass} to={`/admin/posts/${item.id}`}>Xem và kiểm duyệt</Link> : <><span className="self-center text-sm text-slate-500">{item.applicationCount} ứng viên</span>{['pending_review', 'open', 'rejected'].includes(item.status) && <><Link className={secondaryClass} to={`/student/requests/${item.id}/edit`}>Chỉnh sửa</Link><button className={`${secondaryClass} text-rose-700`} onClick={() => setDeleting(item)}>Gỡ tin</button></>}{item.status === 'open' && <Link className={secondaryClass} to={`/class-requests/${item.id}`}>Xem tin công khai</Link>}</>}</div></article>)}</div> : <p className={`${panelClass} text-center text-slate-500`}>Chưa có yêu cầu trong trạng thái này.</p>}<Pagination data={data} onChange={setPage} /></>}
    {deleting && <div className="fixed inset-0 z-[60] flex items-center justify-center bg-slate-950/60 p-4" role="dialog" aria-modal="true" aria-labelledby="remove-title"><div className={`${panelClass} max-w-lg space-y-4`}><h2 id="remove-title" className="text-xl font-bold">Gỡ yêu cầu tìm gia sư?</h2><p>Tin sẽ không còn xuất hiện công khai hoặc trong danh sách yêu cầu của bạn.</p><div className="flex gap-3"><button disabled={busy} onClick={remove} className={buttonClass}>{busy ? 'Đang gỡ...' : 'Gỡ tin'}</button><button disabled={busy} autoFocus onClick={() => setDeleting(null)} className={secondaryClass}>Giữ lại</button></div></div></div>}
  </MarketplaceShell>;
}
