import React, { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { FileCheck2, RefreshCw, Send, Upload } from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { authService } from '../../services/auth.service';
import { dateLabel, documentTypes, profileError, profileService } from '../../services/profile.service';
import { buttonClass, DocumentViewer, inputClass, Loading, Notice, ProfileShell, secondaryClass, VerificationBadge } from '../../components/profile/ProfileUi';

const TutorVerificationPage = () => {
  const { updateUser } = useAuth();
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [type, setType] = useState('cccd');
  const [file, setFile] = useState(null);
  const [preview, setPreview] = useState('');
  const [progress, setProgress] = useState(0);
  const [viewing, setViewing] = useState(null);
  const [reload, setReload] = useState(0);
  const fileInput = useRef(null);
  const refresh = async () => { const result = await profileService.documents(); setData(result.data); return result.data; };
  useEffect(() => {
    let active = true; setLoading(true); setError('');
    profileService.documents().then((result) => { if (active) setData(result.data); })
      .catch((err) => { if (active) setError(profileError(err)); }).finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [reload]);
  useEffect(() => {
    if (!file) { setPreview(''); return; }
    const url = URL.createObjectURL(file); setPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);

  const choose = (event) => {
    const selected = event.target.files?.[0]; setError(''); setSuccess('');
    if (selected && (!['image/jpeg', 'image/png', 'application/pdf'].includes(selected.type) || selected.size > 5 * 1024 * 1024 || selected.size === 0)) {
      setError('Chọn JPG, PNG hoặc PDF có dung lượng từ 1 byte đến 5 MB.'); setFile(null); event.target.value = ''; return;
    }
    setFile(selected || null);
  };
  const upload = async (event) => {
    event.preventDefault(); if (!file || !data) return;
    setBusy('upload'); setError(''); setSuccess(''); setProgress(0);
    try {
      const result = await profileService.uploadDocument(file, type, data.profile.version, setProgress);
      setData(result.data); setFile(null); if (fileInput.current) fileInput.current.value = '';
      setSuccess('Đã tải giấy tờ lên. Kiểm tra đủ thông tin và chọn Gửi hồ sơ để admin xét duyệt.');
      const me = await authService.getMe(); updateUser(me.data);
    } catch (err) { setError(profileError(err)); }
    finally { setBusy(''); }
  };
  const submit = async () => {
    setBusy('submit'); setError(''); setSuccess('');
    try {
      await profileService.submit(data.profile.version); await refresh();
      setSuccess('Hồ sơ đã được gửi duyệt. Bạn có thể quay lại trang này để xem kết quả.');
      const me = await authService.getMe(); updateUser(me.data);
    } catch (err) { setError(profileError(err)); }
    finally { setBusy(''); }
  };
  const profile = data?.profile;
  const requiredEducation = profile?.occupation === 'student' ? 'student_card' : 'degree';
  return <ProfileShell title="Xác minh hồ sơ gia sư" description="Gửi giấy tờ để xác minh năng lực. Chỉ bạn và quản trị viên được phép xem giấy tờ; các giấy tờ không xuất hiện trên hồ sơ công khai." extra={profile && <VerificationBadge status={profile.verificationStatus} />}>
    <Notice>{error}</Notice><Notice success>{success}</Notice>
    {loading ? <Loading /> : <>
      <div className="flex flex-wrap gap-3"><Link to="/tutor/profile" className={secondaryClass}>Cập nhật hồ sơ gia sư</Link><button type="button" className={secondaryClass} disabled={!!busy} onClick={() => setReload((value) => value + 1)}><RefreshCw className="h-4 w-4" />Cập nhật kết quả</button></div>
      {data && <>
        <section className="space-y-3 rounded-2xl border border-slate-200 bg-white p-5 sm:p-6"><h2 className="font-bold text-slate-900">Điều kiện gửi duyệt</h2><p className="text-sm leading-relaxed text-slate-600">Điền đủ họ tên, trường đào tạo, chuyên ngành, trình độ và nghề nghiệp trong hồ sơ. Tải căn cước công dân cùng {profile.occupation === 'student' ? 'thẻ sinh viên' : 'bằng cấp'}. Chứng chỉ bổ sung là tùy chọn.</p><ul className="flex flex-wrap gap-3 text-sm">{['cccd', requiredEducation].map((kind) => <li key={kind} className={`rounded-lg px-3 py-2 ${data.items.some((item) => item.type === kind) ? 'bg-emerald-50 text-emerald-800' : 'bg-amber-50 text-amber-800'}`}>{data.items.some((item) => item.type === kind) ? '✓ ' : '○ '}{documentTypes[kind]}</li>)}</ul>{profile.rejectReason && <Notice>Lý do cần bổ sung: {profile.rejectReason}</Notice>}{profile.submittedAt && <p className="text-xs text-slate-500">Gửi duyệt: {dateLabel(profile.submittedAt)}</p>}</section>
        <form onSubmit={upload} className="space-y-5 rounded-3xl border border-slate-200 bg-white p-5 shadow-sm sm:p-7"><h2 className="flex items-center gap-2 text-xl font-bold"><Upload className="h-5 w-5 text-blue-600" />Tải giấy tờ</h2><div className="grid gap-5 sm:grid-cols-2"><div><label htmlFor="document-type" className="mb-2 block text-sm font-bold">Loại giấy tờ</label><select id="document-type" value={type} onChange={(event) => setType(event.target.value)} disabled={!!busy} className={inputClass}>{Object.entries(documentTypes).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></div><div><label htmlFor="document-file" className="mb-2 block text-sm font-bold">Tệp JPG, PNG hoặc PDF (tối đa 5 MB)</label><input id="document-file" ref={fileInput} type="file" accept="image/jpeg,image/png,application/pdf" onChange={choose} disabled={!!busy} required className={`${inputClass} text-sm file:mr-3 file:rounded-lg file:border-0 file:bg-blue-50 file:px-3 file:py-1 file:text-blue-700`} /></div></div>
          {file && <div className="space-y-2 rounded-xl border border-slate-200 p-3"><p className="break-all text-sm text-slate-600">{file.name} · {(file.size / 1024 / 1024).toFixed(2)} MB</p>{preview && file.type !== 'application/pdf' && <img src={preview} alt="Xem trước giấy tờ đã chọn" className="max-h-52 rounded-lg object-contain" />}{file.type === 'application/pdf' && <p className="text-sm text-slate-500">Bạn có thể xem tệp PDF sau khi tải lên.</p>}</div>}
          <p className="text-xs leading-relaxed text-slate-500">Tải lại cùng loại sẽ thay giấy tờ hiện tại và cần gửi duyệt lại. Kiểm tra hình ảnh rõ nét, đủ thông tin trước khi gửi.</p>{busy === 'upload' && <div><progress className="h-2 w-full" max={100} value={progress} /><p className="mt-1 text-xs text-slate-500">Đang tải {progress}%</p></div>}<button type="submit" disabled={!file || !!busy} className={buttonClass}>{busy === 'upload' ? 'Đang tải lên...' : 'Tải giấy tờ lên'}</button>
        </form>
        <section className="space-y-4 rounded-3xl border border-slate-200 bg-white p-5 sm:p-7"><h2 className="text-xl font-bold">Giấy tờ của bạn</h2>{data.items.length === 0 ? <p className="rounded-xl bg-slate-50 p-5 text-sm text-slate-500">Bạn chưa tải giấy tờ nào.</p> : <div className="space-y-3">{data.items.map((item) => <div key={item.id} className="flex flex-col justify-between gap-3 rounded-xl border border-slate-200 p-4 sm:flex-row sm:items-center"><div><p className="flex items-center gap-2 font-bold"><FileCheck2 className="h-5 w-5 text-blue-600" />{documentTypes[item.type] || 'Giấy tờ'}</p><p className="mt-1 text-xs text-slate-500">{dateLabel(item.createdAt)} · {(item.size / 1024 / 1024).toFixed(2)} MB · {item.status === 'approved' ? 'Đã duyệt' : item.status === 'rejected' ? 'Cần bổ sung' : 'Chưa duyệt'}</p>{item.rejectReason && <p className="mt-2 text-sm text-rose-700">{item.rejectReason}</p>}</div><button type="button" disabled={!!busy} onClick={() => setViewing(item)} className={secondaryClass}>Xem giấy tờ</button></div>)}</div>}</section>
        <section className="flex flex-col justify-between gap-4 rounded-2xl border border-blue-200 bg-blue-50 p-5 sm:flex-row sm:items-center"><p className="text-sm text-blue-900">{profile.verificationStatus === 'approved' ? 'Hồ sơ của bạn đã được xác minh.' : profile.verificationStatus === 'pending' ? 'Hồ sơ đang chờ quản trị viên xét duyệt.' : 'Đã hoàn thiện thông tin và tải đủ giấy tờ? Gửi hồ sơ để được xét duyệt.'}</p><button type="button" disabled={!!busy || ['pending', 'approved'].includes(profile.verificationStatus)} onClick={submit} className={`${buttonClass} shrink-0`}><Send className="h-4 w-4" />{busy === 'submit' ? 'Đang gửi...' : 'Gửi hồ sơ'}</button></section>
      </>}
    </>}
    {viewing && <DocumentViewer document={viewing} onClose={() => setViewing(null)} />}
  </ProfileShell>;
};

export default TutorVerificationPage;
