import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Save, ShieldCheck } from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { authService } from '../../services/auth.service';
import { profileError, profileService } from '../../services/profile.service';
import { AvatarUpload, buttonClass, Field, inputClass, Loading, Notice, ProfileShell, secondaryClass, VerificationBadge } from '../../components/profile/ProfileUi';

const common = { fullName: '', avatar: '', dob: '', gender: 'other' };
const studentDefaults = { ...common, gradeLevel: '', province: '', district: '', addressDetail: '', learningGoal: '' };
const tutorDefaults = { ...common, university: '', major: '', degree: '', occupation: '', experienceYears: 0, bio: '', teachingMode: 'both', teachingAreas: [], rateMin: 0, rateMax: 0, version: 0 };

const ProfilePage = ({ role }) => {
  const isTutor = role === 'tutor';
  const { updateUser } = useAuth();
  const [form, setForm] = useState(null);
  const [areaText, setAreaText] = useState('');
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [avatarBusy, setAvatarBusy] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [fieldErrors, setFieldErrors] = useState({});
  const [reload, setReload] = useState(0);

  useEffect(() => {
    let active = true;
    setLoading(true); setError(''); setSuccess('');
    (isTutor ? profileService.tutor() : profileService.student()).then((result) => {
      if (!active) return;
      const next = { ...(isTutor ? tutorDefaults : studentDefaults), ...result.data, dob: result.data.dob?.slice(0, 10) || '' };
      setForm(next); setAreaText((next.teachingAreas || []).join(', ')); setFieldErrors({});
    }).catch((err) => { if (active) setError(profileError(err)); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [isTutor, reload]);

  const change = (event) => {
    const { name, value } = event.target;
    setForm((previous) => ({ ...previous, [name]: value }));
    setFieldErrors((previous) => ({ ...previous, [name]: '' }));
    setSuccess('');
  };
  const field = (name) => ({ name, value: form[name] ?? '', onChange: change, error: fieldErrors[name] });

  const save = async (event) => {
    event.preventDefault(); setError(''); setSuccess(''); setFieldErrors({});
    if (isTutor && Number(form.rateMin) > Number(form.rateMax)) {
      setFieldErrors({ rateMax: 'Học phí tối đa cần lớn hơn hoặc bằng học phí tối thiểu.' }); return;
    }
    setBusy(true);
    const allowed = Object.keys(isTutor ? tutorDefaults : studentDefaults);
    const body = Object.fromEntries(allowed.map((name) => [name, form[name]]));
    body.dob = form.dob || null;
    if (isTutor) {
      body.teachingAreas = areaText.split(',').map((area) => area.trim()).filter(Boolean);
      for (const name of ['experienceYears', 'rateMin', 'rateMax']) body[name] = Number(body[name]);
    }
    try {
      const result = await (isTutor ? profileService.saveTutor(body) : profileService.saveStudent(body));
      setForm({ ...form, ...result.data, dob: result.data.dob?.slice(0, 10) || '' });
      if (isTutor) setAreaText((result.data.teachingAreas || []).join(', '));
      setSuccess('Đã lưu hồ sơ của bạn.');
      const me = await authService.getMe(); updateUser(me.data);
    } catch (err) {
      setError(profileError(err));
      setFieldErrors(Object.fromEntries((err.error?.details || []).map((item) => [item.field, item.message])));
    } finally { setBusy(false); }
  };

  return <ProfileShell title={isTutor ? 'Hồ sơ gia sư' : 'Hồ sơ học viên'} description={isTutor ? 'Giới thiệu năng lực, kinh nghiệm và cách giảng dạy của bạn. Hoàn thiện hồ sơ để bắt đầu xác minh.' : 'Cập nhật thông tin để tìm người dạy phù hợp với mục tiêu học tập của bạn.'} extra={isTutor && form && <VerificationBadge status={form.verificationStatus} />}>
    <Notice>{error}</Notice><Notice success>{success}</Notice>
    {loading ? <Loading /> : !form ? <button type="button" className={secondaryClass} onClick={() => setReload((value) => value + 1)}>Thử tải lại</button> : <>
      {isTutor && <div className="flex flex-col justify-between gap-4 rounded-2xl border border-blue-200 bg-blue-50 p-5 sm:flex-row sm:items-center"><div><p className="flex items-center gap-2 font-bold text-blue-900"><ShieldCheck className="h-5 w-5" />Xác minh hồ sơ</p><p className="mt-1 text-sm text-blue-800">Giấy tờ được quản lý riêng. Kết quả duyệt sẽ cập nhật tại đây.</p></div><Link to="/tutor/verification" className={secondaryClass}>Đến trang xác minh</Link></div>}
      <form onSubmit={save} className="space-y-7 rounded-3xl border border-slate-200 bg-white p-5 shadow-sm sm:p-8">
        <fieldset disabled={busy || avatarBusy} className="space-y-7">
          <AvatarUpload avatar={form.avatar} name={form.fullName} disabled={busy} onBusyChange={setAvatarBusy} onUploaded={(avatar) => { setForm((previous) => ({ ...previous, avatar })); updateUser({ avatar }); }} />
          <div className="grid gap-5 sm:grid-cols-2">
            <Field label="Họ và tên" {...field('fullName')} maxLength={120} autoComplete="name" required />
            <Field label="Ngày sinh" {...field('dob')} type="date" max={new Date().toISOString().slice(0, 10)} />
            <Field label="Giới tính" name="gender" error={fieldErrors.gender}><select id="gender" name="gender" value={form.gender} onChange={change} className={inputClass}><option value="other">Không muốn nêu / Khác</option><option value="male">Nam</option><option value="female">Nữ</option></select></Field>
            {isTutor ? <>
              <Field label="Nghề nghiệp" name="occupation" error={fieldErrors.occupation}><select id="occupation" name="occupation" value={form.occupation} onChange={change} className={inputClass}><option value="">Chọn nghề nghiệp</option><option value="student">Sinh viên</option><option value="teacher">Giáo viên</option><option value="other">Khác</option></select></Field>
              <Field label="Trường đại học / Cơ sở đào tạo" {...field('university')} maxLength={200} />
              <Field label="Chuyên ngành" {...field('major')} maxLength={150} />
              <Field label="Bằng cấp / Trình độ đang theo học" {...field('degree')} maxLength={150} />
              <Field label="Số năm kinh nghiệm" {...field('experienceYears')} type="number" min={0} max={60} step={1} />
              <Field label="Hình thức giảng dạy" name="teachingMode" error={fieldErrors.teachingMode}><select id="teachingMode" name="teachingMode" value={form.teachingMode} onChange={change} className={inputClass}><option value="both">Trực tiếp và trực tuyến</option><option value="online">Trực tuyến</option><option value="offline">Trực tiếp</option></select></Field>
              <Field label="Khu vực nhận dạy (ngăn cách bằng dấu phẩy)" name="teachingAreas" value={areaText} onChange={(event) => { setAreaText(event.target.value); setSuccess(''); }} error={fieldErrors.teachingAreas} placeholder="Ví dụ: Cầu Giấy, Hà Nội" maxLength={1000} />
              <Field label="Học phí tối thiểu (VNĐ/buổi)" {...field('rateMin')} type="number" min={0} max={10000000} step={1000} />
              <Field label="Học phí tối đa (VNĐ/buổi)" {...field('rateMax')} type="number" min={0} max={10000000} step={1000} />
              <Field label="Giới thiệu và phương pháp giảng dạy" name="bio" error={fieldErrors.bio} wide><textarea id="bio" name="bio" value={form.bio} onChange={change} rows={5} maxLength={5000} className={inputClass} placeholder="Kinh nghiệm, thế mạnh và phương pháp giúp học viên tiến bộ..." /></Field>
            </> : <>
              <Field label="Lớp / Trình độ" {...field('gradeLevel')} maxLength={100} placeholder="Ví dụ: Lớp 10" />
              <Field label="Tỉnh / Thành phố" {...field('province')} maxLength={100} autoComplete="address-level1" />
              <Field label="Quận / Huyện" {...field('district')} maxLength={100} autoComplete="address-level2" />
              <Field label="Địa chỉ chi tiết (riêng tư)" {...field('addressDetail')} wide maxLength={500} autoComplete="street-address" />
              <Field label="Mục tiêu học tập" name="learningGoal" error={fieldErrors.learningGoal} wide><textarea id="learningGoal" name="learningGoal" value={form.learningGoal} onChange={change} rows={4} maxLength={2000} className={inputClass} placeholder="Ví dụ: Củng cố kiến thức Toán và chuẩn bị cho kỳ thi..." /></Field>
            </>}
          </div>
          {isTutor && <p className="text-sm leading-relaxed text-slate-500">Thay đổi thông tin định danh hoặc học vấn sẽ cần gửi duyệt lại. Lưu hồ sơ trước khi chuyển sang trang xác minh.</p>}
          <div className="flex flex-wrap gap-3"><button type="submit" className={buttonClass}><Save className="h-4 w-4" />{busy ? 'Đang lưu...' : 'Lưu hồ sơ'}</button>{isTutor && <button type="button" disabled={busy} className={secondaryClass} onClick={() => setReload((value) => value + 1)}>Tải lại hồ sơ đã lưu</button>}</div>
        </fieldset>
      </form>
    </>}
  </ProfileShell>;
};

export default ProfilePage;
