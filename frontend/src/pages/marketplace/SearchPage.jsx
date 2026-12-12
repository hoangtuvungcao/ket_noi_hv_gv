import React, { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { marketplace } from '../../services/marketplace.service';
import { profileError } from '../../services/profile.service';
import { Field, inputClass, Loading, Notice, secondaryClass } from '../../components/profile/ProfileUi';
import { EmptySubjects, MarketplaceShell, modes, Pagination, panelClass, RequestSummary, TutorCard, useSubjects } from '../../components/marketplace/MarketplaceUi';

export default function SearchPage({ kind }) {
  const tutors = kind === 'tutors';
  const [params, setParams] = useSearchParams();
  const key = params.toString();
  const [query, setQuery] = useState(params.get('q') || '');
  const [data, setData] = useState({ items: [], total: 0, page: 1, limit: 12 });
  const [loading, setLoading] = useState(true); const [error, setError] = useState(''); const [reload, setReload] = useState(0);
  const { subjects, subjectError } = useSubjects();
  const change = (name, value) => setParams((previous) => { const next = new URLSearchParams(previous); value ? next.set(name, value) : next.delete(name); next.delete('page'); return next; });
  useEffect(() => { setQuery(params.get('q') || ''); }, [key]);
  useEffect(() => {
    if (query === (params.get('q') || '')) return undefined;
    const timer = setTimeout(() => change('q', query.trim()), 350); return () => clearTimeout(timer);
  }, [query]);
  useEffect(() => {
    let active = true; setLoading(true); setError('');
    marketplace[tutors ? 'tutors' : 'requests'](Object.fromEntries(params)).then((result) => { if (active) setData(result.data); })
      .catch((err) => { if (active) setError(profileError(err)); }).finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [key, tutors, reload]);
  const select = (name, options) => <select id={name} className={inputClass} value={params.get(name) || ''} onChange={(e) => change(name, e.target.value)}><option value="">Tất cả</option>{options.map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select>;
  return <MarketplaceShell title={tutors ? 'Tìm gia sư phù hợp' : 'Tìm lớp dạy kèm'} description={tutors ? 'Khám phá các hồ sơ đã xác minh theo môn học, khu vực và học phí.' : 'Các yêu cầu học đã qua kiểm duyệt và đang tìm gia sư.'} extra={<Link className={secondaryClass} to={tutors ? '/class-requests' : '/tutors'}>{tutors ? 'Tìm lớp dạy kèm' : 'Tìm gia sư'}</Link>}>
    <section aria-label="Bộ lọc tìm kiếm" className={`${panelClass} grid gap-4 sm:grid-cols-2 lg:grid-cols-4`}>
      <Field label="Từ khóa" name="q"><input id="q" className={inputClass} value={query} maxLength={100} placeholder={tutors ? 'Tên, trường hoặc giới thiệu' : 'Nội dung hoặc cấp lớp'} onChange={(e) => setQuery(e.target.value)} /></Field>
      <Field label="Môn học" name="subject">{select('subject', subjects.map((s) => [s.id, `${s.name} · ${s.level}`]))}</Field>
      <Field label="Cấp lớp / trình độ" name="level"><input key={`level-${key}`} id="level" className={inputClass} defaultValue={params.get('level') || ''} maxLength={80} placeholder="Ví dụ: Lớp 10" onBlur={(e) => change('level', e.target.value.trim())} /></Field>
      <Field label="Tỉnh / thành phố" name="province"><input key={`province-${key}`} id="province" className={inputClass} defaultValue={params.get('province') || ''} maxLength={100} placeholder="Ví dụ: Hà Nội" onBlur={(e) => change('province', e.target.value.trim())} /></Field>
      <Field label="Quận / huyện" name="district"><input key={`district-${key}`} id="district" className={inputClass} defaultValue={params.get('district') || ''} maxLength={100} placeholder="Ví dụ: Cầu Giấy" onBlur={(e) => change('district', e.target.value.trim())} /></Field>
      <Field label="Hình thức" name="mode">{select('mode', Object.entries(modes))}</Field>
      {[['Min', 'Học phí từ'], ['Max', 'Học phí đến']].map(([suffix, label]) => { const name = `${tutors ? 'price' : 'budget'}${suffix}`; return <Field key={name} label={`${label} (đ/buổi)`} name={name}><input key={`${name}-${key}`} id={name} className={inputClass} type="number" min="0" max="100000000" defaultValue={params.get(name) || ''} onBlur={(e) => change(name, e.target.value)} /></Field>; })}
      <Field label="Sắp xếp" name="sort">{select('sort', tutors ? [['-createdAt', 'Mới nhất'], ['price', 'Học phí tăng dần'], ['-price', 'Học phí giảm dần'], ['-rating', 'Đánh giá cao']] : [['-createdAt', 'Mới nhất'], ['budget', 'Ngân sách tăng dần'], ['-budget', 'Ngân sách giảm dần']])}</Field>
      {tutors && <><Field label="Giới tính gia sư" name="gender">{select('gender', [['male', 'Nam'], ['female', 'Nữ'], ['other', 'Khác']])}</Field><Field label="Đánh giá tối thiểu" name="minRating">{select('minRating', [['3', '3 sao'], ['4', '4 sao'], ['4.5', '4.5 sao']])}</Field></>}
      <div className="flex items-end"><button className={secondaryClass} onClick={() => { setQuery(''); setParams({}); }}>Xóa bộ lọc</button></div>
    </section>
    <EmptySubjects subjects={subjects} error={subjectError} /><Notice>{error}</Notice>{error && <button className={secondaryClass} onClick={() => setReload((value) => value + 1)}>Thử tải lại</button>}
    {loading ? <Loading /> : !error && <><div aria-live="polite" className="text-sm text-slate-600">Tìm thấy {data.total} {tutors ? 'gia sư' : 'lớp học'}</div>{data.items.length ? <div className="grid gap-5 md:grid-cols-2 xl:grid-cols-3">{data.items.map((item) => tutors ? <TutorCard key={item.id} item={item} /> : <article key={item.id} className={`${panelClass} flex flex-col`}><RequestSummary item={item} /><Link className={`${secondaryClass} mt-5`} to={`/class-requests/${item.id}`}>Xem chi tiết lớp</Link></article>)}</div> : <p className={`${panelClass} text-center text-slate-500`}>Chưa có kết quả phù hợp. Hãy thử thay đổi bộ lọc.</p>}<Pagination data={data} onChange={(page) => setParams((old) => { const next = new URLSearchParams(old); next.set('page', page); return next; })} /></>}
  </MarketplaceShell>;
}
