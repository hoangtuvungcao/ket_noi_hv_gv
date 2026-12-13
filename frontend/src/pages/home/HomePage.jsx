import { Link, useNavigate } from 'react-router-dom';
import {
  ArrowRight,
  BookOpen,
  MapPin,
  Search,
  ShieldCheck,
  ChevronDown,
  Send,
  MessagesSquare,
  CalendarCheck,
} from 'lucide-react';
import { Empty, State, useData, provinces, query, readForm } from '../../components/ui';
import { TutorCard, PostCard } from '../Catalog';
import { useAuth } from '../../contexts/AuthContext';
function Preview({ title, route, component: Card, limit, sort }) {
  const source = useData(`/${route}?${query({ limit, sort })}`);
  return (
    <section className="wrap section">
      <div className="section-heading">
        <h2>{title}</h2>
        <Link className="link" to={'/' + route}>
          Xem tất cả
          <ArrowRight />
        </Link>
      </div>
      <State source={source}>
        {(page) =>
          page.total ? (
            <div className={route === 'tutors' ? 'cards four' : 'cards'}>
              {page.items.map((row) => (
                <Card key={row.id} item={row} />
              ))}
            </div>
          ) : (
            <Empty>Chưa có kết quả được duyệt</Empty>
          )
        }
      </State>
    </section>
  );
}
export default function HomePage() {
  const subjects = useData('/subjects');
  const navigate = useNavigate();
  const { user } = useAuth();
  return (
    <>
      <section className="hero">
        <div className="wrap hero-grid">
          <div className="hero-copy">
            <h1>
              Tìm đúng{' '}
              <span>
                gia sư
                <svg aria-hidden="true" viewBox="0 0 200 15" preserveAspectRatio="none">
                  <path
                    d="M3 12Q91 -3 197 7"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="6"
                    strokeLinecap="round"
                  />
                </svg>
              </span>
              ,<br />
              học đúng cách
            </h1>
            <p>
              Kết nối trực tiếp với gia sư đã xác minh, phù hợp với mục tiêu, lịch học và ngân sách của
              bạn.
            </p>
            <form
              className="quick-search"
              onSubmit={(event) => {
                event.preventDefault();
                navigate('/tutors?' + query(readForm(event)));
              }}
            >
              <label>
                <BookOpen />
                <select name="subject" defaultValue="" aria-label="Môn học">
                  <option value="">Môn học</option>
                  {subjects.data?.map((subject) => (
                    <option key={subject.id} value={subject.id}>
                      {subject.name}
                    </option>
                  ))}
                </select>
                <ChevronDown />
              </label>
              <label>
                <MapPin />
                <select name="province" aria-label="Khu vực">
                  <option value="">Khu vực</option>
                  {provinces.map((city) => (
                    <option key={city}>{city}</option>
                  ))}
                </select>
                <ChevronDown />
              </label>
              <button className="btn">
                <Search />
                Tìm gia sư
              </button>
            </form>
            <div className="popular">
              <span>Phổ biến:</span>
              {subjects.data?.slice(0, 4).map((subject) => (
                <Link key={subject.id} to={'/tutors?subject=' + subject.id}>
                  {subject.name}
                </Link>
              ))}
            </div>
          </div>
          <div className="hero-art">
            <img
              src="/tutor.webp"
              alt="Thầy giáo hướng dẫn học sinh làm bài tại lớp"
              fetchPriority="high"
              width="1170"
              height="980"
            />
            <div className="trust">
              <span>
                <ShieldCheck />
              </span>
              <div>
                <b>Hồ sơ đã xác minh</b>
                <small>Kiểm duyệt bởi Gia Sư Việt</small>
              </div>
            </div>
          </div>
        </div>
      </section>
      <Preview title="Gia sư nổi bật" route="tutors" component={TutorCard} limit={4} sort="-rating" />
      <Preview title="Lớp mới tìm gia sư" route="class-requests" component={PostCard} limit={3} />
      <section className="steps" id="huong-dan">
        <div className="wrap section">
          <h2>Bắt đầu buổi học đầu tiên</h2>
          <div className="cards">
            {[
              [Send, 'Đăng nhu cầu', 'Chọn môn, học phí dự kiến và thời gian bạn muốn học.'],
              [
                MessagesSquare,
                'Chọn gia sư',
                'So sánh ứng viên và nhận lời người phù hợp để mở trò chuyện.',
              ],
              [
                CalendarCheck,
                'Hẹn lịch học thử',
                'Trao đổi trực tiếp, học thử và xác nhận có tiếp tục học hay không.',
              ],
            ].map(([Icon, title, body]) => (
              <article key={title}>
                <Icon />
                <h3>{title}</h3>
                <p>{body}</p>
              </article>
            ))}
          </div>
          <Link
            className="btn"
            to={!user ? '/register' : user.role === 'student' ? '/dashboard/posts/new' : '/dashboard'}
          >
            {!user ? 'Tạo tài khoản' : user.role === 'student' ? 'Đăng nhu cầu' : 'Vào trang quản lý'}
            <ArrowRight />
          </Link>
        </div>
      </section>
    </>
  );
}
