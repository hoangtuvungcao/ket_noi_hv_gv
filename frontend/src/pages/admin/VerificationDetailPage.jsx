import React, { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { CheckCircle2, FileCheck2, RefreshCw, XCircle } from 'lucide-react';
import { dateLabel, documentTypes, profileError, profileService } from '../../services/profile.service';
import { buttonClass, DocumentViewer, inputClass, Loading, Notice, ProfileShell, secondaryClass, UserAvatar, VerificationBadge } from '../../components/profile/ProfileUi';

const actionLabels = { APPROVE_TUTOR_PROFILE: 'Chấp nhận hồ sơ', REJECT_TUTOR_PROFILE: 'Từ chối hồ sơ', SUBMIT_TUTOR_PROFILE: 'Gửi hồ sơ xét duyệt', VIEW_DOCUMENT: 'Xem giấy tờ', VIEW_TUTOR_PROFILE: 'Xem hồ sơ xác minh', UPLOAD_TUTOR_DOCUMENT: 'Cập nhật giấy tờ', UPDATE_TUTOR_PROFILE: 'Cập nhật hồ sơ' };

const VerificationDetailPage = () => {
  const { userId } = useParams();
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState('');
  const [reason, setReason] = useState('');
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [viewing, setViewing] = useState(null);
  const [reload, setReload] = useState(0);
  useEffect(() => {
    let active = true; setLoading(true); setError('');
    profileService.verification(userId).then((result) => { if (active) { setData(result.data); setReason(''); } })
      .catch((err) => { if (active) setError(profileError(err)); }).finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [userId, reload]);
  const review = async (action) => {
    setError(''); setSuccess('');
    if (action === 'reject' && reason.trim().length < 5) { setError('Vui lòng ghi lý do từ chối ít nhất 5 ký tự để gia sư bổ sung hồ sơ.'); return; }
    setBusy(action);
    try {
      await profileService.review(userId, { action, version: data.profile.version, ...(reason.trim() ? { reason: reason.trim() } : {}) });
      const result = await profileService.verification(userId); setData(result.data); setReason('');
      setSuccess(action === 'approve' ? 'Đã xác minh hồ sơ gia sư.' : 'Đã từ chối hồ sơ và ghi nhận lý do.');
    } catch (err) { setError(profileError(err)); }
    finally { setBusy(''); }
  };
  const p = data?.profile;
  const fields = p ? [
    ['Nghề nghiệp', { student: 'Sinh viên', teacher: 'Giáo viên', other: 'Khác' }[p.occupation]],
    ['Ngày sinh', p.dob ? new Date(p.dob).toLocaleDateString('vi-VN') : ''],
    ['Giới tính', { male: 'Nam', female: 'Nữ', other: 'Khác / Không nêu' }[p.gender]],
    ['Trường đào tạo', p.university], ['Chuyên ngành', p.major], ['Bằng cấp / Trình độ', p.degree],
    ['Kinh nghiệm', `${p.experienceYears || 0} năm`], ['Hình thức dạy', { both: 'Trực tiếp và trực tuyến', online: 'Trực tuyến', offline: 'Trực tiếp' }[p.teachingMode]],
    ['Khu vực nhận dạy', p.teachingAreas?.join(', ')], ['Học phí mỗi buổi', `${Number(p.rateMin || 0).toLocaleString('vi-VN')} – ${Number(p.rateMax || 0).toLocaleString('vi-VN')} VNĐ`],
  ] : [];
  return <ProfileShell title="Chi tiết xét duyệt" description="Đối chiếu thông tin với giấy tờ trước khi quyết định. Mỗi lần xem giấy tờ và xét duyệt đều được ghi nhận.">
    <div className="flex flex-wrap gap-3"><Link to="/admin/verifications" className={secondaryClass}>← Danh sách hồ sơ</Link><button type="button" disabled={!!busy || loading} onClick={() => setReload((value) => value + 1)} className={secondaryClass}><RefreshCw className="h-4 w-4" />Tải phiên bản mới nhất</button></div><Notice>{error}</Notice><Notice success>{success}</Notice>
    {loading ? <Loading /> : data && <>
      <section className="space-y-6 rounded-3xl border border-slate-200 bg-white p-5 sm:p-8"><div className="flex flex-wrap items-start justify-between gap-4"><div className="flex items-center gap-4"><UserAvatar avatar={p.avatar} name={p.fullName} className="h-16 w-16 text-2xl" /><div><h2 className="text-xl font-bold">{p.fullName || 'Chưa cập nhật họ tên'}</h2><p className="break-all text-sm text-slate-500">{data.user.email}</p><p className="text-sm text-slate-500">{data.user.phone}</p></div></div><VerificationBadge status={p.verificationStatus} /></div>{data.user.status === 'locked' && <Notice>Tài khoản đang bị khóa. Xác minh hồ sơ sẽ không tự mở khóa tài khoản.</Notice>}<dl className="grid gap-x-6 gap-y-4 sm:grid-cols-2">{fields.map(([label, value]) => <div key={label}><dt className="text-xs font-bold uppercase tracking-wide text-slate-500">{label}</dt><dd className="mt-1 break-words text-sm text-slate-900">{value || 'Chưa cập nhật'}</dd></div>)}</dl><div><h3 className="text-xs font-bold uppercase tracking-wide text-slate-500">Giới thiệu</h3><p className="mt-2 whitespace-pre-wrap text-sm text-slate-700">{p.bio || 'Chưa cập nhật'}</p></div><p className="text-xs text-slate-500">Gửi duyệt: {dateLabel(p.submittedAt)} · Xét duyệt: {dateLabel(p.reviewedAt)}</p>{p.rejectReason && <Notice>Lý do từ chối: {p.rejectReason}</Notice>}</section>
      <section className="space-y-4 rounded-3xl border border-slate-200 bg-white p-5 sm:p-8"><h2 className="text-xl font-bold">Giấy tờ xác minh</h2>{data.documents.length === 0 ? <p className="text-sm text-slate-500">Chưa có giấy tờ.</p> : <div className="grid gap-3 sm:grid-cols-2">{data.documents.map((item) => <div key={item.id} className="space-y-3 rounded-xl border border-slate-200 p-4"><p className="flex items-center gap-2 font-bold"><FileCheck2 className="h-5 w-5 text-blue-600" />{documentTypes[item.type] || 'Giấy tờ'}</p><p className="text-xs text-slate-500">{dateLabel(item.createdAt)} · {(item.size / 1024 / 1024).toFixed(2)} MB</p><button type="button" disabled={!!busy} className={secondaryClass} onClick={() => setViewing(item)}>Xem giấy tờ</button></div>)}</div>}</section>
      {p.verificationStatus === 'pending' ? <section className="space-y-5 rounded-3xl border border-blue-200 bg-blue-50 p-5 sm:p-8"><h2 className="text-xl font-bold">Kết quả xét duyệt</h2><div><label htmlFor="review-reason" className="mb-2 block text-sm font-bold">Nhận xét / Lý do từ chối</label><textarea id="review-reason" value={reason} onChange={(event) => setReason(event.target.value)} disabled={!!busy} rows={3} maxLength={2000} className={inputClass} placeholder="Bắt buộc khi từ chối. Ghi rõ thông tin hoặc giấy tờ cần bổ sung." /></div><div className="flex flex-wrap gap-3"><button type="button" onClick={() => review('approve')} disabled={!!busy} className={buttonClass}><CheckCircle2 className="h-4 w-4" />{busy === 'approve' ? 'Đang xác minh...' : 'Chấp nhận hồ sơ'}</button><button type="button" onClick={() => review('reject')} disabled={!!busy} className="inline-flex items-center justify-center gap-2 rounded-xl border border-rose-200 bg-white px-5 py-3 font-bold text-rose-700 hover:bg-rose-50 disabled:opacity-50"><XCircle className="h-4 w-4" />{busy === 'reject' ? 'Đang xử lý...' : 'Từ chối và yêu cầu bổ sung'}</button></div></section> : <p className="rounded-2xl border border-slate-200 bg-white p-5 text-sm text-slate-600">{p.verificationStatus === 'draft' ? 'Gia sư chưa gửi phiên bản hồ sơ này để xét duyệt.' : 'Phiên bản hồ sơ này đã được xử lý.'}</p>}
      <section className="space-y-4 rounded-3xl border border-slate-200 bg-white p-5 sm:p-8"><h2 className="text-xl font-bold">Lịch sử xét duyệt</h2>{data.history?.length ? <ol className="space-y-3">{data.history.map((item) => <li key={item.id} className="border-l-2 border-blue-200 pl-4"><p className="font-semibold text-slate-800">{actionLabels[item.action] || 'Cập nhật xác minh hồ sơ'}</p><p className="text-xs text-slate-500">{dateLabel(item.createdAt)}</p>{item.metadata?.reason && <p className="mt-1 text-sm text-slate-600">{item.metadata.reason}</p>}</li>)}</ol> : <p className="text-sm text-slate-500">Chưa có lịch sử.</p>}</section>
    </>}
    {viewing && <DocumentViewer document={viewing} userId={userId} onClose={() => setViewing(null)} />}
  </ProfileShell>;
};

export default VerificationDetailPage;
