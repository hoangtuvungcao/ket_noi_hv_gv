import { useState, useEffect } from 'react';
import { Link, useLocation, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import {
  ArrowRight,
  Star,
  MapPin,
  Clock3,
  GraduationCap,
  Search,
  CalendarDays,
  SlidersHorizontal,
  BriefcaseBusiness,
  Monitor,
  BookOpen,
  ShieldCheck,
} from 'lucide-react';
import api from '../services/axiosClient';
import { useAuth } from '../contexts/AuthContext';
import {
  money,
  date,
  Field,
  Empty,
  State,
  Save,
  Report,
  Avatar,
  Back,
  Verified,
  Submit,
  useAction,
  useData,
  readForm,
  query,
  types,
  levels,
  modes,
  provinces,
  genders,
  Pagination,
  catalogLink,
} from '../components/ui';
const headings = {
  tutors: 'Tìm gia sư',
  'class-requests': 'Tìm lớp dạy',
  'center-jobs': 'Việc tại trung tâm',
};
const subjectsOf = (item) => [...new Set(item.subjects.map((row) => row.name))].join(', ') || item.major;
function Rating({ item }) {
  return item.ratingCount ? (
    <span className="rating">
      <Star fill="currentColor" />
      <b>{item.ratingAvg.toFixed(1)}</b> ({item.ratingCount})
    </span>
  ) : (
    <span className="muted">Chưa có đánh giá</span>
  );
}
export function TutorCard({ item }) {
  return (
    <article className="card tutor-card">
      <Save type="tutor" id={item.id} />
      <Avatar person={item} size={80} />
      <h3>
        <Link className="stretched" to={'/tutors/' + item.id}>
          {item.fullName}
          <Verified />
        </Link>
      </h3>
      <p className="specialty">
        {subjectsOf(item)} · {item.experienceYears} năm kinh nghiệm
      </p>
      <Rating item={item} />
      <div className="meta">
        <span>
          <GraduationCap />
          {item.university || item.occupation || 'Gia sư'}
        </span>
        <span>
          <MapPin />
          {item.province || 'Toàn quốc'}
        </span>
      </div>
      <div className="card-base">
        <span>
          <b>{money(item.rateMin)}</b> / buổi
        </span>
        <ArrowRight />
      </div>
    </article>
  );
}
export function PostCard({ item }) {
  const job = item.type === 'job';
  return (
    <article className="card post-card">
      <div className="row between">
        <span className="tag">
          {job ? <BriefcaseBusiness /> : <BookOpen />}
          {job ? 'Trung tâm' : modes[item.mode]}
        </span>
        <Save type={job ? 'center_job' : 'class_request'} id={item.id} />
      </div>
      <h3>
        <Link className="stretched" to={`${catalogLink(item.type)}/${item.id}`}>
          {item.subject} · {item.level}
        </Link>
      </h3>
      <p className="clamp">{item.description || item.requirements}</p>
      <div className="meta">
        <span>
          <MapPin />
          {item.location || [item.district, item.province].join(', ')}
        </span>
        <span>
          <Clock3 />
          {item.schedule || item.preferredSchedule}
        </span>
      </div>
      <div className="card-base">
        <span>
          <b>{money(item.budget || item.salary)}</b> / buổi
        </span>
        <ArrowRight />
      </div>
    </article>
  );
}
export function Catalog({ route }) {
  const [params, setParams] = useSearchParams();
  const subjects = useData('/subjects');
  const tutor = route === 'tutors',
    job = route === 'center-jobs';
  const current = Object.fromEntries(params);
  const [term, setTerm] = useState(current.q || '');
  const [filters, setFilters] = useState(false);
  const { user } = useAuth();
  const update = (key, value) => setParams(query({ ...current, page: 1, [key]: value }));
  useEffect(() => {
    setTerm(current.q || '');
  }, [current.q]);
  useEffect(() => {
    if (term === (current.q || '')) return;
    const timer = setTimeout(() => update('q', term), 420);
    return () => clearTimeout(timer);
  }, [term, params]);
  const source = useData(`/${route}?${query({ ...current, limit: 9 })}`);
  const field = (key, label, options, placeholder = 'Tất cả') => (
    <Field
      label={label}
      options={options}
      placeholder={placeholder}
      name={key}
      value={current[key] || ''}
      onChange={(event) => update(key, event.target.value)}
    />
  );
  const FilteredCard = tutor ? TutorCard : PostCard;
  return (
    <div className="wrap page">
      <div className="section-heading">
        <h1>{headings[route]}</h1>
        {((job && user?.role === 'center') || (!job && user?.role === 'student')) && (
          <Link className="btn" to="/dashboard/posts/new">
            Đăng tin
            <ArrowRight />
          </Link>
        )}
      </div>
      <div className="catalog">
        <button
          className="btn outline filter-toggle"
          aria-expanded={filters}
          onClick={() => setFilters(!filters)}
        >
          <SlidersHorizontal />
          Bộ lọc
        </button>
        <aside className={'panel filters stack' + (filters ? ' shown' : '')}>
          <div className="row between">
            <b>Bộ lọc</b>
            <button
              className="link"
              onClick={() => {
                setTerm('');
                setParams({});
              }}
            >
              Đặt lại
            </button>
          </div>
          {field(
            'subject',
            'Môn học',
            Object.fromEntries(subjects.data?.map((row) => [row.id, row.name]) || []),
          )}
          {field('level', 'Cấp học', levels)}
          {field('province', 'Tỉnh, thành phố', provinces)}
          {!job && field('mode', 'Hình thức', { online: 'Trực tuyến', offline: 'Tại nhà' })}
          {field(tutor ? 'priceMin' : job ? 'salaryMin' : 'budgetMin', 'Tối thiểu / buổi', {
            100000: '100.000đ',
            150000: '150.000đ',
            200000: '200.000đ',
            250000: '250.000đ',
            300000: '300.000đ',
          })}
          {field('priceMax', 'Tối đa / buổi', {
            150000: '150.000đ',
            200000: '200.000đ',
            250000: '250.000đ',
            300000: '300.000đ',
            500000: '500.000đ',
          })}
          {tutor && field('gender', 'Giới tính', genders)}
          {tutor && field('minRating', 'Đánh giá', { 4: 'Từ 4 sao', 4.5: 'Từ 4,5 sao', 5: '5 sao' })}
        </aside>
        <section>
          <div className="toolbar">
            <label className="search">
              <Search />
              <input
                maxLength={80}
                value={term}
                type="search"
                onChange={(event) => setTerm(event.target.value)}
                placeholder={tutor ? 'Tên gia sư, trường hoặc môn học' : 'Môn học, cấp học hoặc từ khóa'}
                aria-label="Từ khóa"
              />
            </label>
            <select
              aria-label="Sắp xếp"
              value={current.sort || '-createdAt'}
              onChange={(event) => update('sort', event.target.value)}
            >
              <option value="-createdAt">Mới nhất</option>
              {tutor && <option value="-rating">Đánh giá cao</option>}
              <option value="price">Giá tăng dần</option>
              <option value="-price">Giá giảm dần</option>
            </select>
          </div>
          <State source={source}>
            {(page) => (
              <>
                <p className="count">{page.total} kết quả</p>
                {page.items.length ? (
                  <div className="cards">
                    {page.items.map((row) => (
                      <FilteredCard key={row.id} item={row} />
                    ))}
                  </div>
                ) : (
                  <Empty>Không có kết quả. Hãy thử bỏ bớt bộ lọc.</Empty>
                )}
                <Pagination
                  data={page}
                  change={(page) => {
                    update('page', page);
                    window.scrollTo(0, 0);
                  }}
                />
              </>
            )}
          </State>
        </section>
      </div>
    </div>
  );
}
function TutorInfo({ item }) {
  const [page, setPage] = useState(1);
  const results = useData(page > 1 ? `/tutors/${item.id}/reviews?page=${page}&limit=6` : null);
  const reviews = page === 1 ? item.reviews : results.data;
  return (
    <>
      <article className="panel stack">
        <div className="row person">
          <Avatar person={item} size={108} />
          <div>
            <h1>
              {item.fullName}
              <Verified />
            </h1>
            <p>
              {subjectsOf(item)} · {item.occupation}
            </p>
            <Rating item={item} />
          </div>
        </div>
        <h2>Giới thiệu</h2>
        <p>{item.bio || 'Chưa có lời giới thiệu.'}</p>
        <div className="meta">
          <span>
            <GraduationCap />
            {[item.degree, item.university].filter(Boolean).join(' · ')}
          </span>
          <span>
            <BriefcaseBusiness />
            {item.experienceYears} năm kinh nghiệm
          </span>
          <span>
            <MapPin />
            {item.teachingAreas.join(', ') || item.province}
          </span>
          <span>
            <Monitor />
            {modes[item.teachingMode]}
          </span>
        </div>
      </article>
      <article className="panel stack">
        <h2>Môn học và học phí</h2>
        {item.subjects.map((course) => (
          <div className="row between line" key={course.subjectId + course.level}>
            <span>
              {course.name} · {course.level}
            </span>
            <b>{money(course.pricePerSession)} / buổi</b>
          </div>
        ))}
        <h2>Lịch rảnh hằng tuần</h2>
        <div className="row">
          {item.availability.map((slot) => (
            <span className="tag" key={slot.dayOfWeek + slot.startTime}>
              {slot.dayOfWeek === 8 ? 'Chủ nhật' : 'Thứ ' + slot.dayOfWeek} · {slot.startTime}–
              {slot.endTime}
            </span>
          ))}
          {!item.availability.length && 'Trao đổi sau khi kết nối'}
        </div>
      </article>
      <article className="panel stack">
        <h2>Đánh giá ({item.ratingCount})</h2>
        {!item.ratingCount && <p>Chưa có đánh giá</p>}
        {reviews?.items.map((review) => (
          <div key={review.id} className="line">
            <div className="row between">
              <b>
                {review.reviewerName} · {date(review.createdAt)}
              </b>
              <span className="rating">
                <Star fill="currentColor" />
                {review.rating}/5
              </span>
            </div>
            <p>{review.comment}</p>
            <Report type="review" id={review.id} />
          </div>
        ))}
        {reviews && <Pagination data={reviews} change={setPage} />}
      </article>
    </>
  );
}
function PostInfo({ item }) {
  return (
    <article className="panel stack">
      <h1>
        {item.subject} · {item.level}
      </h1>
      {item.center && (
        <>
          <h3>{item.center.name}</h3>
          <p>{item.center.description}</p>
        </>
      )}
      <div className="meta">
        <span>
          <MapPin />
          {item.location || [item.district, item.province].join(', ')}
        </span>
        <span>
          <CalendarDays />
          {item.schedule || item.preferredSchedule}
        </span>
        {item.mode && (
          <span>
            <Monitor />
            {modes[item.mode]} · {item.sessionsPerWeek} buổi/tuần
          </span>
        )}
        {item.deadline && (
          <span>
            <Clock3 />
            Hạn {date(item.deadline)} · Tuyển {item.quantity} gia sư
          </span>
        )}
      </div>
      <h2>Yêu cầu</h2>
      <p>{item.description || item.requirements}</p>
      {item.currentLevelDesc && <p>Trình độ hiện tại: {item.currentLevelDesc}</p>}
      {item.tutorGenderPref && (
        <p>Giới tính gia sư: {genders[item.tutorGenderPref] || 'Không yêu cầu'}</p>
      )}
    </article>
  );
}
function Connect({ item, tutor }) {
  const { user } = useAuth();
  const policy = useData(!tutor && user?.role === 'tutor' ? '/payments/policy' : null);
  const action = useAction(),
    location = useLocation(),
    navigate = useNavigate();
  if (!user)
    return (
      <Link className="btn" to="/login" state={{ from: location }}>
        Đăng nhập để {tutor ? 'kết nối' : 'ứng tuyển'}
      </Link>
    );
  if (tutor)
    return ['student', 'center'].includes(user.role) ? (
      <Link className="btn" to={'/dashboard/posts/new?subject=' + item.subjects[0]?.subjectId}>
        Đăng tin tìm gia sư
      </Link>
    ) : (
      <Link className="btn" to="/class-requests">
        Xem lớp đang mở
      </Link>
    );
  if (user.role !== 'tutor') return <p>Chỉ gia sư đã xác minh mới có thể ứng tuyển.</p>;
  if (user.status !== 'active')
    return (
      <Link className="btn" to="/dashboard/profile">
        Hoàn tất xác minh
      </Link>
    );
  return (
    <form
      className="stack"
      onSubmit={(event) => {
        event.preventDefault();
        const form = readForm(event);
        action.run(async () => {
          await api.post('/applications', {
            targetType: item.type,
            targetId: item.id,
            agreedFee: policy.data.fee,
            ...form,
          });
          navigate('/dashboard/applications');
        }, 'Đã gửi đơn ứng tuyển');
      }}
    >
      <Field
        type="textarea"
        name="message"
        label="Lời giới thiệu"
        maxLength={700}
        placeholder="Kinh nghiệm, lịch dạy phù hợp…"
        required
      />
      <State source={policy}>
        {({ fee }) => (
          <>
            {fee > 0 && (
              <label className="consent">
                <input type="checkbox" required />
                Tôi đồng ý trả phí kết nối {money(fee)} nếu được nhận lớp.
              </label>
            )}
            <Submit action={action}>Ứng tuyển</Submit>
          </>
        )}
      </State>
    </form>
  );
}
export function Detail({ route }) {
  const { id } = useParams();
  const result = useData(`/${route}/${id}`);
  const tutor = route === 'tutors';
  return (
    <div className="wrap page stack">
      <Back to={'/' + route}>{headings[route]}</Back>
      <State source={result}>
        {(item) => (
          <div className="detail">
            <section className="stack">
              {tutor ? <TutorInfo item={item} /> : <PostInfo item={item} />}
            </section>
            <aside className="panel stack">
              <div className="row between">
                <h2>
                  {money(item.rateMin || item.salary || item.budget)} <small>/ buổi</small>
                </h2>
                <Save id={id} type={types[route]} />
              </div>
              <Connect item={item} tutor={tutor} />
              <p className="note">
                <ShieldCheck />
                Thông tin liên hệ chỉ hiện khi hai bên đã kết nối.
              </p>
              <Report type={tutor ? 'user' : types[route]} id={id} />
            </aside>
          </div>
        )}
      </State>
    </div>
  );
}
