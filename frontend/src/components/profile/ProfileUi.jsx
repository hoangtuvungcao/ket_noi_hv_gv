import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { AlertCircle, CheckCircle2, Clock, FileCheck2, RefreshCw, User, X } from 'lucide-react';
import { profileService, profileError, resourceUrl } from '../../services/profile.service';

export const inputClass = 'w-full rounded-xl border border-slate-300 bg-white px-3.5 py-3 text-slate-900 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-100 disabled:bg-slate-100';
export const buttonClass = 'inline-flex items-center justify-center gap-2 rounded-xl bg-blue-600 px-5 py-3 font-bold text-white hover:bg-blue-700 disabled:cursor-wait disabled:opacity-50';
export const secondaryClass = 'inline-flex items-center justify-center gap-2 rounded-xl border border-slate-300 bg-white px-4 py-2.5 font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50';

export const statusLabels = { draft: 'Chưa xác minh', pending: 'Đang chờ duyệt', approved: 'Đã xác minh', rejected: 'Cần bổ sung hồ sơ' };
export const VerificationBadge = ({ status = 'draft' }) => {
  const classes = status === 'approved' ? 'border-emerald-200 bg-emerald-50 text-emerald-800' : status === 'rejected' ? 'border-rose-200 bg-rose-50 text-rose-800' : 'border-amber-200 bg-amber-50 text-amber-800';
  const Icon = status === 'approved' ? CheckCircle2 : Clock;
  return <span className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-sm font-bold ${classes}`}><Icon className="h-4 w-4" />{statusLabels[status] || statusLabels.draft}</span>;
};

export const Notice = ({ children, success = false }) => children ? <div role={success ? 'status' : 'alert'} className={`flex items-start gap-2 rounded-xl border p-4 text-sm ${success ? 'border-emerald-200 bg-emerald-50 text-emerald-800' : 'border-rose-200 bg-rose-50 text-rose-800'}`}><AlertCircle className="mt-0.5 h-4 w-4 shrink-0" /><span>{children}</span></div> : null;

export const Loading = () => <div role="status" className="flex items-center justify-center gap-3 p-12 text-slate-600"><RefreshCw className="h-5 w-5 animate-spin" />Đang tải dữ liệu...</div>;

export const Field = ({ label, name, error, children, ...props }) => <div className={props.wide ? 'sm:col-span-2' : ''}><label htmlFor={name} className="mb-2 block text-sm font-bold text-slate-700">{label}</label>{children || <input id={name} name={name} className={inputClass} {...Object.fromEntries(Object.entries(props).filter(([key]) => key !== 'wide'))} />}{error && <p className="mt-1 text-sm text-rose-600">{error}</p>}</div>;

export const ProfileShell = ({ title, description, children, extra }) => <div className="mx-auto max-w-5xl space-y-6 px-4 py-8 sm:px-6 sm:py-12"><Link to="/dashboard" className="text-sm font-bold text-blue-600 hover:underline">← Bảng điều khiển</Link><header className="flex flex-col justify-between gap-4 sm:flex-row sm:items-start"><div><h1 className="text-3xl font-extrabold text-slate-900">{title}</h1><p className="mt-2 max-w-2xl text-sm leading-relaxed text-slate-600">{description}</p></div>{extra}</header>{children}</div>;

export const UserAvatar = ({ avatar, name, className = 'h-12 w-12' }) => {
  const [failed, setFailed] = useState(false);
  useEffect(() => setFailed(false), [avatar]);
  return avatar && !failed ? <img src={resourceUrl(avatar)} alt={name ? `Ảnh đại diện ${name}` : 'Ảnh đại diện'} onError={() => setFailed(true)} className={`${className} shrink-0 rounded-2xl object-cover`} /> : <span className={`${className} inline-flex shrink-0 items-center justify-center rounded-2xl bg-blue-100 font-extrabold text-blue-700`}>{name?.[0]?.toUpperCase() || <User className="h-6 w-6" />}</span>;
};

export const AvatarUpload = ({ avatar, name, onUploaded, disabled, onBusyChange }) => {
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState(0);
  const [error, setError] = useState('');
  const upload = async (event) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    if (!['image/jpeg', 'image/png'].includes(file.type) || file.size > 2 * 1024 * 1024) {
      setError('Ảnh đại diện cần là JPG/PNG, tối đa 2 MB.'); return;
    }
    setError(''); setBusy(true); onBusyChange?.(true); setProgress(0);
    try { const result = await profileService.uploadAvatar(file, setProgress); onUploaded(result.data.avatar); }
    catch (err) { setError(profileError(err)); }
    finally { setBusy(false); onBusyChange?.(false); }
  };
  return <div className="space-y-3"><div className="flex flex-wrap items-center gap-4"><UserAvatar avatar={avatar} name={name} className="h-20 w-20 text-3xl" /><div><label className={`${secondaryClass} relative cursor-pointer ${busy || disabled ? 'pointer-events-none opacity-50' : ''}`}>{busy ? `Đang tải ${progress}%` : 'Đổi ảnh đại diện'}<input aria-label="Chọn ảnh đại diện" type="file" accept="image/jpeg,image/png" disabled={busy || disabled} onChange={upload} className="sr-only" /></label><p className="mt-2 text-xs text-slate-500">JPG hoặc PNG, tối đa 2 MB.</p></div></div><Notice>{error}</Notice></div>;
};

export const DocumentViewer = ({ document, userId, onClose }) => {
  const [url, setUrl] = useState('');
  const [error, setError] = useState('');
  const [reload, setReload] = useState(0);
  useEffect(() => {
    let disposed = false; let blobUrl;
    setUrl(''); setError('');
    profileService.documentFile(document.id, userId).then((blob) => {
      if (disposed) return;
      blobUrl = URL.createObjectURL(blob); setUrl(blobUrl);
    }).catch((err) => { if (!disposed) setError(profileError(err)); });
    return () => { disposed = true; if (blobUrl) URL.revokeObjectURL(blobUrl); };
  }, [document.id, userId, reload]);
  useEffect(() => {
    const onKey = (event) => { if (event.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);
  return <div className="fixed inset-0 z-[60] flex items-center justify-center bg-slate-950/70 p-3 sm:p-6" role="dialog" aria-modal="true" aria-label="Xem giấy tờ xác minh"><div className="flex max-h-[95vh] w-full max-w-4xl flex-col overflow-hidden rounded-2xl bg-white"><div className="flex items-center justify-between gap-4 border-b p-4"><h2 className="flex items-center gap-2 font-bold"><FileCheck2 className="h-5 w-5 text-blue-600" />Giấy tờ xác minh riêng tư</h2><button type="button" autoFocus aria-label="Đóng giấy tờ" onClick={onClose} className="rounded-lg p-2 hover:bg-slate-100"><X className="h-5 w-5" /></button></div><div className="min-h-40 overflow-auto bg-slate-100 p-4">{error ? <><Notice>{error}</Notice><button className={`${secondaryClass} mt-4`} onClick={() => setReload((value) => value + 1)}>Tải lại giấy tờ</button></> : !url ? <Loading /> : document.mimeType === 'application/pdf' ? <iframe src={url} title="Nội dung giấy tờ PDF" className="h-[65vh] w-full rounded-lg bg-white" /> : <img src={url} alt="Giấy tờ xác minh" className="mx-auto max-h-[70vh] max-w-full rounded-lg object-contain" />}</div>{url && <div className="flex flex-wrap items-center justify-between gap-3 border-t p-4"><p className="text-xs text-slate-500">Chỉ dùng thông tin này để xác minh hồ sơ.</p><a href={url} download={`giay-to.${document.mimeType === 'application/pdf' ? 'pdf' : document.mimeType === 'image/png' ? 'png' : 'jpg'}`} className={secondaryClass}>Tải xuống</a></div>}</div></div>;
};
