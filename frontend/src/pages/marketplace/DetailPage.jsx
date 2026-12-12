import React, { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { marketplace } from '../../services/marketplace.service';
import { dateLabel, profileError } from '../../services/profile.service';
import { buttonClass, inputClass, Loading, Notice, secondaryClass, UserAvatar, VerificationBadge } from '../../components/profile/ProfileUi';
import { MarketplaceShell, modes, money, panelClass, RequestSummary } from '../../components/marketplace/MarketplaceUi';

export default function DetailPage({ kind }) {
  const { id } = useParams(); const tutor = kind === 'tutor'; const admin = kind === 'admin';
  const [data, setData] = useState(null); const [loading, setLoading] = useState(true); const [error, setError] = useState('');
  const [reload, setReload] = useState(0); const [busy, setBusy] = useState(false); const [reason, setReason] = useState(''); const [message, setMessage] = useState('');
  useEffect(() => {
    let active = true; setLoading(true); setError(''); setData(null);
    marketplace[tutor ? 'tutor' : admin ? 'post' : 'request'](id).then((res) => { if (active) setData(res.data); })
      .catch((err) => { if (active) setError(profileError(err)); }).finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [id, kind, reload]);
  const review = async (action) => {
    setBusy(true); setError(''); setMessage('');
    try { const res = await marketplace.review(id, { action, reason, version: data.version }); setData(res.data); setReason(''); setMessage(res.message); }
    catch (err) { setError(profileError(err)); }
    finally { setBusy(false); }
  };
  return <MarketplaceShell title={tutor ? 'Hồ sơ gia sư' : admin ? 'Chi tiết kiểm duyệt tin' : 'Chi tiết lớp cần gia sư'} description={tutor ? 'Thông tin chuyên môn và học phí của gia sư đã được xác minh.' : 'Nhu cầu học tập, khu vực và lịch học mong muốn.'} extra={<Link className={secondaryClass} to={tutor ? '/tutors' : admin ? '/admin/posts' : '/class-requests'}>← Quay lại danh sách</Link>}>
    <Notice>{error}</Notice><Notice success>{message}</Notice>{error && <button disabled={busy} className={secondaryClass} onClick={() => setReload((v) => v + 1)}>Tải lại nội dung mới nhất</button>}
    {loading ? <Loading /> : data && <div className="grid items-start gap-6 lg:grid-cols-[1fr_320px]">
      <section className={`${panelClass} min-w-0 space-y-6`}>
        {tutor ? <><div className="flex flex-wrap items-center gap-4"><UserAvatar avatar={data.avatar} name={data.fullName} className="h-24 w-24 text-4xl" /><div><h2 className="text-2xl font-bold">{data.fullName}</h2><div className="mt-2"><VerificationBadge status="approved" /></div></div></div>
          <dl className="grid gap-5 sm:grid-cols-2">{[['Trường', data.university], ['Chuyên ngành', data.major], ['Bằng cấp', data.degree], ['Kinh nghiệm', `${data.experienceYears} năm`], ['Khu vực dạy', data.teachingAreas.join(', ') || 'Trực tuyến'], ['Hình thức', modes[data.teachingMode]]].map(([label, value]) => <div key={label}><dt className="text-sm text-slate-500">{label}</dt><dd className="mt-1 break-words font-semibold">{value || 'Chưa cập nhật'}</dd></div>)}</dl>
          <div><h3 className="mb-2 text-lg font-bold">Giới thiệu và phương pháp dạy</h3><p className="whitespace-pre-line break-words text-slate-600">{data.bio || 'Chưa có giới thiệu.'}</p></div>
          <div><h3 className="mb-3 text-lg font-bold">Môn dạy và học phí</h3>{data.subjects.length ? <ul className="divide-y">{data.subjects.map((s) => <li key={`${s.subjectId}-${s.level}`} className="flex flex-wrap justify-between gap-3 py-3"><span>{s.name} · {s.level}</span><strong className="text-blue-700">{money(s.pricePerSession)} / buổi</strong></li>)}</ul> : <p className="text-slate-500">Chưa cập nhật môn dạy.</p>}</div>
          <div><h3 className="mb-3 text-lg font-bold">Lịch rảnh</h3>{data.availability.length ? <ul className="flex flex-wrap gap-2">{data.availability.map((s, i) => <li className="rounded-xl bg-slate-100 px-3 py-2 text-sm" key={i}>{s.dayOfWeek === 8 ? 'Chủ nhật' : `Thứ ${s.dayOfWeek}`} · {s.startTime}–{s.endTime}</li>)}</ul> : <p className="text-slate-500">Chưa cập nhật lịch rảnh.</p>}</div>
          <div><h3 className="mb-3 text-lg font-bold">Đánh giá ({data.ratingCount})</h3>{data.reviews.length ? data.reviews.map((r) => <article key={r.id} className="border-t py-4"><p className="font-semibold">{r.reviewerName} · {r.rating} / 5 sao</p><p className="mt-2 whitespace-pre-line break-words text-slate-600">{r.comment}</p></article>) : <p className="text-slate-500">Chưa có đánh giá.</p>}</div>
        </> : <><RequestSummary item={data} /><dl className="space-y-4">{[['Học lực hiện tại', data.currentLevelDesc], ['Lịch học mong muốn', data.preferredSchedule], ['Giới tính gia sư mong muốn', { any: 'Không yêu cầu', male: 'Nam', female: 'Nữ' }[data.tutorGenderPref]], ['Ngày đăng', dateLabel(data.createdAt)]].map(([label, value]) => <div key={label}><dt className="text-sm text-slate-500">{label}</dt><dd className="mt-1 whitespace-pre-line break-words">{value || 'Chưa có yêu cầu cụ thể'}</dd></div>)}</dl><div><h3 className="font-bold">Nội dung yêu cầu đầy đủ</h3><p className="mt-2 whitespace-pre-line break-words text-slate-600">{data.description}</p></div>{data.rejectReason && <Notice>Lý do từ chối: {data.rejectReason}</Notice>}
          {admin && <div><h3 className="mb-3 font-bold">Lịch sử xử lý</h3>{data.history.length ? data.history.map((h, index) => <p key={index} className="border-t py-3 text-sm text-slate-600">{{ APPROVE_CLASS_REQUEST: 'Duyệt tin', REJECT_CLASS_REQUEST: 'Từ chối tin', EDIT_CLASS_REQUEST: 'Chỉnh sửa tin' }[h.action] || h.action} · {dateLabel(h.createdAt)}{h.reason && ` · ${h.reason}`}</p>) : <p className="text-sm text-slate-500">Chưa có quyết định kiểm duyệt.</p>}</div>}
        </>}
      </section>
      <aside className={`${panelClass} space-y-4`}>
        {admin ? <><h2 className="text-lg font-bold">Quyết định kiểm duyệt</h2>{data.moderationFlags.length > 0 && <p className="rounded-xl bg-amber-50 p-3 text-sm text-amber-900">{data.moderationFlags.includes('blocked_keyword') ? 'Có từ khóa bị chặn. Yêu cầu người đăng chỉnh sửa trước khi duyệt.' : 'Nội dung có thông tin liên hệ hoặc mã HTML. Thông tin liên hệ được ẩn trên bản công khai.'}</p>}{data.status === 'pending_review' ? <><label className="block text-sm font-bold" htmlFor="review-reason">Lý do từ chối (ít nhất 5 ký tự)</label><textarea id="review-reason" className={inputClass} rows={4} maxLength={2000} value={reason} disabled={busy} onChange={(e) => setReason(e.target.value)} /><button className={`${buttonClass} w-full`} disabled={busy || data.moderationFlags.includes('blocked_keyword')} onClick={() => review('approve')}>Duyệt và hiển thị tin</button><button className={`${secondaryClass} w-full text-rose-700`} disabled={busy || reason.trim().length < 5} onClick={() => review('reject')}>Từ chối tin</button></> : <p className="text-sm text-slate-600">Tin đã được xử lý. Cần duyệt lại khi người đăng chỉnh sửa.</p>}</> : <><h2 className="text-lg font-bold">Thông tin liên hệ được bảo vệ</h2><p className="text-sm leading-relaxed text-slate-600">Số điện thoại, email và địa chỉ chi tiết chỉ được chia sẻ với hai bên sau khi xác nhận kết nối lớp học.</p>{tutor ? <Link to="/student/requests/new" className={`${buttonClass} w-full`}>Đăng nhu cầu học</Link> : <Link to="/tutors" className={`${secondaryClass} w-full`}>Khám phá gia sư</Link>}</>}
      </aside>
    </div>}
  </MarketplaceShell>;
}
