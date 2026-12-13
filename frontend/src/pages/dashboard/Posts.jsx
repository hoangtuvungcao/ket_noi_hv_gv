import { useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { Plus, ChevronRight } from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import api from '../../services/axiosClient';
import {
  Avatar,
  Back,
  Empty,
  ErrorBox,
  Field,
  Pagination,
  State,
  Status,
  Submit,
  catalogLink,
  date,
  levels,
  money,
  modes,
  provinces,
  readForm,
  useAction,
  useData,
} from '../../components/ui';
export function PostEditor() {
  const { id } = useParams(),
    { user } = useAuth(),
    navigate = useNavigate(),
    action = useAction();
  const [params] = useSearchParams();
  const job = user.role === 'center';
  const base = catalogLink(job ? 'job' : 'request');
  const existing = useData(id ? `${base}/${id}/manage` : null),
    subjects = useData('/subjects');
  const post = existing.data || {};
  const field = (name, label, attrs = {}) => (
    <Field name={name} label={label} required defaultValue={post[name]} {...attrs} />
  );
  if (job && user.status !== 'active')
    return (
      <div className="panel stack">
        <h2>Cần xác minh trung tâm trước khi đăng tin</h2>
        <Link className="link" to="/dashboard/profile">
          Hoàn tất hồ sơ
        </Link>
      </div>
    );
  if (id && !existing.data) return <State source={existing} />;
  return (
    <section className="stack">
      <Back to="/dashboard/posts">Tin của tôi</Back>
      <h1>{id ? 'Sửa tin' : job ? 'Tuyển gia sư' : 'Đăng yêu cầu tìm gia sư'}</h1>
      <State source={subjects}>
        {(rows) => (
          <form
            className="panel form-grid"
            onSubmit={(event) => {
              event.preventDefault();
              const body = readForm(event);
              if (job) body.deadline = new Date(body.deadline + 'T23:59:59+07:00').toISOString();
              action.run(async () => {
                await (id ? api.put(base + '/' + id, body) : api.post(base, body));
                navigate('/dashboard/posts');
              }, 'Đã gửi tin để kiểm duyệt');
            }}
          >
            {field('subjectId', 'Môn học', {
              options: Object.fromEntries(rows.map((row) => [row.id, row.name])),
              placeholder: 'Chọn môn',
              defaultValue: post.subjectId || params.get('subject') || '',
            })}
            {field('level', 'Cấp học', { options: levels, placeholder: 'Chọn cấp học' })}
            {field('province', 'Tỉnh, thành phố', {
              options: provinces,
              placeholder: 'Chọn khu vực',
              defaultValue: post.province || user.profile?.province,
            })}
            {field(job ? 'location' : 'district', job ? 'Khu vực giảng dạy' : 'Quận, huyện', {
              placeholder: 'Không nhập địa chỉ chi tiết',
            })}
            {field(job ? 'salary' : 'budget', job ? 'Thù lao (đồng/buổi)' : 'Ngân sách (đồng/buổi)', {
              type: 'number',
              min: 1,
              max: 1000000000,
            })}
            {field(job ? 'quantity' : 'sessionsPerWeek', job ? 'Số lượng gia sư' : 'Số buổi mỗi tuần', {
              type: 'number',
              min: 1,
              max: job ? 100 : 14,
              defaultValue: post.quantity || post.sessionsPerWeek || 2,
            })}
            {field(job ? 'schedule' : 'preferredSchedule', 'Lịch mong muốn', {
              placeholder: 'Thứ 2, thứ 4 · 19:00',
            })}
            {job ? (
              field('deadline', 'Hạn ứng tuyển', {
                type: 'date',
                min: new Date().toISOString().slice(0, 10),
                defaultValue: post.deadline?.slice(0, 10),
              })
            ) : (
              <>
                {field('mode', 'Hình thức', { options: modes })}
                {field('currentLevelDesc', 'Trình độ hiện tại', { required: false })}
                {field('tutorGenderPref', 'Giới tính gia sư', {
                  options: { any: 'Không yêu cầu', male: 'Nam', female: 'Nữ' },
                })}
              </>
            )}
            {field(job ? 'requirements' : 'description', 'Yêu cầu cụ thể', {
              wide: true,
              type: 'textarea',
              maxLength: 1200,
              placeholder: 'Mục tiêu học tập, kinh nghiệm, phương pháp dạy…',
            })}
            <small className="wide">
              Không ghi số điện thoại, email hay địa chỉ nhà. Tin mới hoặc chỉnh sửa cần được duyệt trước
              khi hiển thị.
            </small>
            <div className="wide">
              <Submit action={action}>Gửi kiểm duyệt</Submit>
            </div>
          </form>
        )}
      </State>
    </section>
  );
}
export function Posts() {
  const { user } = useAuth(),
    job = user.role === 'center';
  const [page, setPage] = useState(1),
    [status, setStatus] = useState('');
  const result = useData(`${catalogLink(job ? 'job' : 'request')}/mine?page=${page}&status=${status}`);
  return (
    <div className="stack">
      <div className="row between">
        <h1>Tin của tôi</h1>
        <Link className="btn" to="/dashboard/posts/new">
          <Plus />
          Đăng tin
        </Link>
      </div>
      <div className="row">
        <Field
          label="Trạng thái"
          options={{
            open: 'Đang mở',
            pending_review: 'Chờ duyệt',
            closed: 'Đã đóng',
            rejected: 'Từ chối',
          }}
          placeholder="Tất cả"
          value={status}
          onChange={(event) => {
            setStatus(event.target.value);
            setPage(1);
          }}
        />
      </div>
      <State source={result}>
        {(data) => (
          <div className="panel list">
            {!data.total && <Empty>Chưa có tin đăng</Empty>}
            {data.items.map((row) => (
              <Link className="list-link" key={row.id} to={`/dashboard/posts/${row.type}/${row.id}`}>
                <div>
                  <h3>
                    {row.subject} · {row.level}
                  </h3>
                  <p>
                    {row.province} · {money(row.budget || row.salary)}/buổi · {date(row.createdAt)}
                  </p>
                </div>
                <div className="row">
                  <b>{row.applicationCount} ứng viên</b>
                  <Status value={row.status} />
                  <ChevronRight />
                </div>
              </Link>
            ))}
            <Pagination data={data} change={setPage} />
          </div>
        )}
      </State>
    </div>
  );
}
export function ManagePost() {
  const { id, type } = useParams(),
    navigate = useNavigate(),
    action = useAction();
  const base = `${catalogLink(type)}/${id}`;
  const source = useData(base + '/manage'),
    applications = useData(base + '/applications'),
    suggestions = useData(type === 'request' ? base + '/suggestions' : null);
  function decide(row, accept) {
    const reason = accept ? '' : prompt('Lý do từ chối (không bắt buộc)');
    if (reason === null || (accept && !confirm('Nhận gia sư này và mở lớp học thử?'))) return;
    action.run(async () => {
      const response = await api.patch('/applications/' + row.id, {
        action: accept ? 'accept' : 'reject',
        reason,
      });
      if (accept) navigate('/dashboard/classes/' + response.data.matchId);
      else applications.reload();
    }, 'Đã xử lý ứng viên');
  }
  return (
    <section className="stack">
      <Back to="/dashboard/posts">Tin của tôi</Back>
      <State source={source}>
        {(post) => (
          <>
            <div className="panel stack">
              <div className="row between">
                <h1>
                  {post.subject} · {post.level}
                </h1>
                <Status value={post.status} />
              </div>
              <p>{post.description || post.requirements}</p>
              <p>
                {post.province} · {post.schedule || post.preferredSchedule} ·{' '}
                {money(post.budget || post.salary)}/buổi
              </p>
              {post.rejectReason && <p>Lý do: {post.rejectReason}</p>}
              {post.status !== 'closed' && (
                <div className="row">
                  {!post.filled && (
                    <Link className="link" to={`/dashboard/posts/edit/${id}`}>
                      Chỉnh sửa
                    </Link>
                  )}
                  <button
                    className="link danger"
                    onClick={() => {
                      if (confirm('Rút tin này khỏi hệ thống?'))
                        action.run(async () => {
                          await api.delete(base);
                          navigate('/dashboard/posts');
                        }, 'Đã rút tin');
                    }}
                  >
                    Rút tin
                  </button>
                </div>
              )}
            </div>
            <div className="panel stack">
              <h2>Ứng viên</h2>
              <ErrorBox error={action.error} />
              <State source={applications}>
                {(rows) =>
                  rows.length ? (
                    rows.map((row) => (
                      <div className="stack line" key={row.id}>
                        <div className="row between">
                          <div className="row">
                            <Avatar person={row.tutor} />
                            <div>
                              {row.tutor ? (
                                <Link className="link" to={'/tutors/' + row.tutor.id}>
                                  {row.tutor.fullName}
                                </Link>
                              ) : (
                                'Hồ sơ chưa khả dụng'
                              )}
                              <p>{row.message}</p>
                            </div>
                          </div>
                          <Status value={row.status} />
                        </div>
                        {row.status === 'pending' && post.status === 'open' && (
                          <div className="row">
                            <button
                              disabled={!row.tutor || action.busy}
                              className="btn"
                              onClick={() => decide(row, true)}
                            >
                              Nhận gia sư
                            </button>
                            <button
                              disabled={action.busy}
                              className="btn outline"
                              onClick={() => decide(row, false)}
                            >
                              Từ chối
                            </button>
                          </div>
                        )}
                        {row.matchId && (
                          <Link className="link" to={'/dashboard/classes/' + row.matchId}>
                            Xem lớp học
                          </Link>
                        )}
                      </div>
                    ))
                  ) : (
                    <Empty>Chưa có ứng viên</Empty>
                  )
                }
              </State>
            </div>
            {type === 'request' && (
              <div className="panel stack">
                <h2>Gia sư phù hợp</h2>
                <State source={suggestions}>
                  {(rows) =>
                    rows.length ? (
                      rows.map((row) => (
                        <Link className="list-link" key={row.id} to={'/tutors/' + row.id}>
                          <div className="row">
                            <Avatar person={row} />
                            <div>
                              <b>{row.fullName}</b>
                              <p>{row.reasons.join(' · ')}</p>
                            </div>
                          </div>
                          <b className="tag">{row.score}/100</b>
                        </Link>
                      ))
                    ) : (
                      <Empty>Chưa có gia sư phù hợp</Empty>
                    )
                  }
                </State>
              </div>
            )}
          </>
        )}
      </State>
    </section>
  );
}
