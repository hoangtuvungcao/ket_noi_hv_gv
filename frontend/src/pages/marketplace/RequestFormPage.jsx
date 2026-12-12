import React, { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { marketplace } from '../../services/marketplace.service';
import { profileError } from '../../services/profile.service';
import { buttonClass, Field, inputClass, Loading, Notice, secondaryClass } from '../../components/profile/ProfileUi';
import { EmptySubjects, MarketplaceShell, modes, panelClass, useSubjects } from '../../components/marketplace/MarketplaceUi';

const empty = { subjectId: '', level: '', currentLevelDesc: '', mode: 'offline', province: '', district: '', budget: '', sessionsPerWeek: 2, preferredSchedule: '', tutorGenderPref: 'any', description: '' };
export default function RequestFormPage() {
  const { id } = useParams(); const navigate = useNavigate();
  const { subjects, subjectError } = useSubjects();
  const [form, setForm] = useState(empty); const [version, setVersion] = useState(0);
  const [loading, setLoading] = useState(Boolean(id)); const [busy, setBusy] = useState(false);
  const [loaded, setLoaded] = useState(!id);
  const [error, setError] = useState(''); const [fields, setFields] = useState({}); const [reload, setReload] = useState(0);
  useEffect(() => {
    if (!id) { setForm(empty); setLoading(false); return undefined; }
    let active = true; setLoading(true); setLoaded(false); setError('');
    marketplace.ownRequest(id).then((res) => {
      if (!active) return;
      setForm(Object.fromEntries(Object.keys(empty).map((key) => [key, res.data[key] ?? empty[key]]))); setVersion(res.data.version);
      setLoaded(true);
    }).catch((err) => { if (active) setError(profileError(err)); }).finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [id, reload]);
  const update = (key, value) => setForm((old) => ({ ...old, [key]: value }));
  const save = async (event) => {
    event.preventDefault(); setBusy(true); setError(''); setFields({});
    const payload = { ...form, budget: Number(form.budget), sessionsPerWeek: Number(form.sessionsPerWeek) };
    try { id ? await marketplace.update(id, { ...payload, version }) : await marketplace.create(payload); navigate('/student/requests', { state: { message: id ? 'Tin đã được lưu và gửi duyệt lại.' : 'Yêu cầu đã được gửi để kiểm duyệt.' } }); }
    catch (err) { setError(profileError(err)); setFields(Object.fromEntries((err.error?.details || []).map((item) => [item.field, item.message]))); }
    finally { setBusy(false); }
  };
  const field = (key, label, props = {}) => <Field key={key} label={label} name={key} error={fields[key]} value={form[key]} onChange={(event) => update(key, event.target.value)} {...props} />;
  const select = (key, label, options) => <Field label={label} name={key} error={fields[key]}><select id={key} required value={form[key]} onChange={(event) => update(key, event.target.value)} className={inputClass}>{options.map(([value, text]) => <option key={value} value={value}>{text}</option>)}</select></Field>;
  return <MarketplaceShell title={id ? 'Chỉnh sửa yêu cầu tìm gia sư' : 'Đăng yêu cầu tìm gia sư'} description="Chia sẻ nhu cầu học tập. Tin sẽ được kiểm duyệt trước khi hiển thị công khai; mỗi lần chỉnh sửa cần được duyệt lại." extra={<Link className={secondaryClass} to="/student/requests">Yêu cầu của tôi</Link>}>
    {loading ? <Loading /> : <form className={`${panelClass} mx-auto max-w-4xl space-y-5`} onSubmit={save}>
      <Notice>{error}</Notice><EmptySubjects subjects={subjects} error={subjectError} />{id && <button type="button" disabled={busy} className={secondaryClass} onClick={() => setReload((v) => v + 1)}>Tải lại nội dung mới nhất</button>}
      <fieldset disabled={busy || !loaded} className="grid gap-5 sm:grid-cols-2">
        {select('subjectId', 'Môn học *', [['', 'Chọn môn học'], ...subjects.map((s) => [s.id, `${s.name} · ${s.level}`])])}
        {field('level', 'Cấp lớp / trình độ *', { required: true, maxLength: 80, placeholder: 'Ví dụ: Lớp 10' })}
        {select('mode', 'Hình thức học *', Object.entries(modes))}
        {field('sessionsPerWeek', 'Số buổi / tuần *', { type: 'number', required: true, min: 1, max: 14 })}
        {field('province', 'Tỉnh / thành phố *', { required: true, maxLength: 100 })}
        {field('district', 'Quận / huyện *', { required: true, maxLength: 100 })}
        {field('budget', 'Ngân sách mỗi buổi (đ) *', { type: 'number', required: true, min: 0, max: 100000000 })}
        {select('tutorGenderPref', 'Giới tính gia sư mong muốn', [['any', 'Không yêu cầu'], ['male', 'Nam'], ['female', 'Nữ']])}
        {field('preferredSchedule', 'Lịch học mong muốn', { maxLength: 500, placeholder: 'Ví dụ: Tối thứ 2, 4, 6', wide: true })}
        {['currentLevelDesc', 'description'].map((key) => <Field key={key} label={key === 'description' ? 'Mục tiêu và yêu cầu *' : 'Học lực hiện tại'} name={key} error={fields[key]} wide><textarea id={key} rows={4} className={inputClass} value={form[key]} maxLength={key === 'description' ? 5000 : 1500} minLength={key === 'description' ? 10 : undefined} required={key === 'description'} onChange={(event) => update(key, event.target.value)} /></Field>)}
      </fieldset>
      <p className="text-sm text-slate-500">Không ghi số điện thoại, email hoặc địa chỉ nhà trong nội dung tin. Chỉ điền khu vực tỉnh/quận.</p>
      <div className="flex flex-wrap gap-3"><button disabled={busy || !loaded || !subjects.length || Boolean(subjectError)} className={buttonClass}>{busy ? 'Đang gửi...' : id ? 'Lưu và gửi duyệt lại' : 'Gửi yêu cầu'}</button><Link className={secondaryClass} to="/student/requests">Quay lại</Link></div>
    </form>}
  </MarketplaceShell>;
}
