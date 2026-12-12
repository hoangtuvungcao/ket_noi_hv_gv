import React, { useEffect, useState } from 'react';
import { marketplace } from '../../services/marketplace.service';
import { profileError, profileService } from '../../services/profile.service';
import { buttonClass, inputClass, Loading, Notice, secondaryClass } from '../../components/profile/ProfileUi';
import { EmptySubjects, MarketplaceShell, panelClass, useSubjects } from '../../components/marketplace/MarketplaceUi';

export default function TeachingPage() {
  const { subjects, subjectError } = useSubjects();
  const [profile, setProfile] = useState(null); const [offerings, setOfferings] = useState([]); const [slots, setSlots] = useState([]);
  const [loading, setLoading] = useState(true); const [busy, setBusy] = useState(false); const [error, setError] = useState(''); const [message, setMessage] = useState(''); const [reload, setReload] = useState(0);
  useEffect(() => {
    let active = true; setLoading(true); setError('');
    profileService.tutor().then((res) => { if (active) { setProfile(res.data); setOfferings(res.data.subjects || []); setSlots(res.data.availability || []); } })
      .catch((err) => { if (active) setError(profileError(err)); }).finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [reload]);
  const save = async (event, type) => {
    event.preventDefault(); setBusy(true); setError(''); setMessage('');
    try {
      const data = type === 'subjects' ? { subjects: offerings.map((item) => ({ ...item, pricePerSession: Number(item.pricePerSession) })) } : { availability: slots.map((item) => ({ ...item, dayOfWeek: Number(item.dayOfWeek) })) };
      const res = await marketplace[type === 'subjects' ? 'saveSubjects' : 'saveAvailability']({ version: profile.version, ...data });
      setProfile(res.data); setMessage(res.message);
    } catch (err) { setError(profileError(err)); }
    finally { setBusy(false); }
  };
  const update = (setter, index, key, value) => setter((old) => old.map((item, i) => i === index ? { ...item, [key]: value } : item));
  return <MarketplaceShell title="Môn dạy, học phí và lịch rảnh" description="Cập nhật môn có thể dạy, mức phí mỗi buổi và thời gian rảnh để học viên dễ tìm thấy bạn.">
    <Notice>{error}</Notice><Notice success>{message}</Notice><EmptySubjects subjects={subjects} error={subjectError} />
    <button disabled={busy} className={secondaryClass} onClick={() => setReload((v) => v + 1)}>Tải lại dữ liệu đã lưu</button>
    {loading ? <Loading /> : profile && <div className="space-y-6"><form onSubmit={(event) => save(event, 'subjects')} className={`${panelClass} space-y-5`}><h2 className="text-xl font-bold">Môn dạy và học phí</h2><p className="text-sm text-slate-500">Khoảng học phí công khai sẽ được tính từ các môn đã lưu.</p><fieldset disabled={busy} className="space-y-4">{offerings.map((item, index) => <div key={index} className="grid items-end gap-3 rounded-xl bg-slate-50 p-4 sm:grid-cols-2 lg:grid-cols-[1fr_1fr_1fr_auto]">
      <label className="text-sm font-semibold">Môn học<select aria-label={`Môn dạy ${index + 1}`} required className={`${inputClass} mt-2`} value={item.subjectId} onChange={(event) => update(setOfferings, index, 'subjectId', event.target.value)}><option value="">Chọn môn</option>{subjects.map((s) => <option key={s.id} value={s.id}>{s.name} · {s.level}</option>)}</select></label>
      <label className="text-sm font-semibold">Cấp lớp / trình độ<input aria-label={`Trình độ môn ${index + 1}`} required maxLength={80} className={`${inputClass} mt-2`} value={item.level} onChange={(event) => update(setOfferings, index, 'level', event.target.value)} /></label>
      <label className="text-sm font-semibold">Học phí (đ/buổi)<input aria-label={`Học phí môn ${index + 1}`} required type="number" min="0" max="100000000" className={`${inputClass} mt-2`} value={item.pricePerSession} onChange={(event) => update(setOfferings, index, 'pricePerSession', event.target.value)} /></label>
      <button type="button" className={secondaryClass} aria-label={`Xóa môn ${index + 1}`} onClick={() => setOfferings((old) => old.filter((_, i) => i !== index))}>Xóa</button>
    </div>)}<button type="button" disabled={offerings.length >= 30} className={secondaryClass} onClick={() => setOfferings((old) => [...old, { subjectId: '', level: '', pricePerSession: '' }])}>+ Thêm môn dạy</button><div><button className={buttonClass} disabled={busy || Boolean(subjectError)}>Lưu môn dạy và học phí</button></div></fieldset></form>
      <form onSubmit={(event) => save(event, 'availability')} className={`${panelClass} space-y-5`}><h2 className="text-xl font-bold">Lịch rảnh trong tuần</h2><p className="text-sm text-slate-500">Các khung giờ trong cùng một ngày cần tách biệt; giờ kết thúc phải sau giờ bắt đầu.</p><fieldset disabled={busy} className="space-y-4">{slots.map((slot, index) => <div key={index} className="grid items-end gap-3 rounded-xl bg-slate-50 p-4 sm:grid-cols-2 lg:grid-cols-[1fr_1fr_1fr_auto]">
        <label className="text-sm font-semibold">Ngày<select aria-label={`Ngày lịch ${index + 1}`} className={`${inputClass} mt-2`} value={slot.dayOfWeek} onChange={(event) => update(setSlots, index, 'dayOfWeek', event.target.value)}>{[2, 3, 4, 5, 6, 7, 8].map((day) => <option key={day} value={day}>{day === 8 ? 'Chủ nhật' : `Thứ ${day}`}</option>)}</select></label>
        {['startTime', 'endTime'].map((key) => <label key={key} className="text-sm font-semibold">{key === 'startTime' ? 'Từ' : 'Đến'}<input aria-label={`${key === 'startTime' ? 'Bắt đầu' : 'Kết thúc'} lịch ${index + 1}`} type="time" required className={`${inputClass} mt-2`} value={slot[key]} onChange={(event) => update(setSlots, index, key, event.target.value)} /></label>)}
        <button type="button" aria-label={`Xóa lịch ${index + 1}`} className={secondaryClass} onClick={() => setSlots((old) => old.filter((_, i) => i !== index))}>Xóa</button>
      </div>)}<button type="button" disabled={slots.length >= 50} className={secondaryClass} onClick={() => setSlots((old) => [...old, { dayOfWeek: 2, startTime: '18:00', endTime: '20:00' }])}>+ Thêm khung giờ</button><div><button className={buttonClass} disabled={busy}>Lưu lịch rảnh</button></div></fieldset></form>
    </div>}
  </MarketplaceShell>;
}
