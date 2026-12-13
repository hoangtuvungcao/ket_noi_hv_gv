import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ChevronRight } from 'lucide-react';
import api from '../../services/axiosClient';
import {
  Back,
  DownloadFile,
  Empty,
  ErrorBox,
  Field,
  Pagination,
  State,
  Status,
  Submit,
  date,
  money,
  query,
  readForm,
  roles,
  stamp,
  useAction,
  useData,
} from '../../components/ui';
import { documentNames } from './Profile';
const titles = {
  verifications: 'Duyệt hồ sơ',
  posts: 'Duyệt tin đăng',
  users: 'Người dùng',
  reports: 'Báo cáo vi phạm',
  subjects: 'Danh mục môn học',
  'audit-logs': 'Nhật ký hệ thống',
};
const statusOptions = {
  verifications: { pending: 'Chờ duyệt', approved: 'Đã duyệt', rejected: 'Từ chối' },
  posts: { pending_review: 'Chờ duyệt', open: 'Đang mở', closed: 'Đã đóng', rejected: 'Từ chối' },
  users: { active: 'Đang hoạt động', locked: 'Đã khóa', pending: 'Chờ duyệt' },
  reports: { pending: 'Chờ xử lý', resolved: 'Đã xử lý', rejected: 'Từ chối' },
};
function Period() {
  return (
    <>
      <Field type="date" label="Từ ngày" name="from" />
      <Field type="date" label="Đến ngày" name="to" />
    </>
  );
}
export function Stats() {
  const [range, setRange] = useState('');
  const source = useData('/admin/stats?' + range);
  return (
    <div className="stack">
      <h1>Thống kê</h1>
      <form
        className="row align-end"
        onSubmit={(event) => {
          event.preventDefault();
          setRange(query(readForm(event)));
        }}
      >
        <Period />
        <button className="btn">Áp dụng</button>
      </form>
      <State source={source}>
        {(data) => {
          const max = Math.max(1, ...data.series.flatMap((row) => [row.posts, row.matches, row.users]));
          return (
            <>
              <div className="metrics">
                {[
                  ['Người dùng', data.users],
                  ['Tin đăng', data.posts],
                  ['Lớp kết nối', data.matches],
                  ['Tỷ lệ duyệt', data.approvalRate === null ? '—' : data.approvalRate + '%'],
                ].map(([title, count]) => (
                  <article className="panel" key={title}>
                    <small>{title}</small>
                    <h2>{count}</h2>
                  </article>
                ))}
              </div>
              <section className="panel stack">
                <h2>Hoạt động theo ngày</h2>
                <div className="legend row">
                  <span>Người dùng</span>
                  <span>Tin đăng</span>
                  <span>Lớp kết nối</span>
                </div>
                {data.series.length ? (
                  <div className="graph">
                    {data.series.map((row) => (
                      <div className="day" key={row.date}>
                        <div>
                          {['users', 'posts', 'matches'].map((key) => (
                            <span
                              key={key}
                              title={row.date + ': ' + row[key]}
                              style={{ height: (100 * row[key]) / max + '%' }}
                            >
                              {row[key] || ''}
                            </span>
                          ))}
                        </div>
                        <small>
                          {row.date.slice(8)}/{row.date.slice(5, 7)}
                        </small>
                      </div>
                    ))}
                  </div>
                ) : (
                  <Empty />
                )}
              </section>
              <div className="panel stack">
                <h2>Tài khoản theo vai trò</h2>
                <div className="row between line">
                  <span>Phí kết nối đã đối soát</span>
                  <b>{money(data.revenue)}</b>
                </div>
                {data.roles.map((row) => (
                  <div key={row._id} className="row between line">
                    <span>{roles[row._id]}</span>
                    <b>{row.count}</b>
                  </div>
                ))}
              </div>
            </>
          );
        }}
      </State>
    </div>
  );
}
function Decision({ path, after }) {
  const action = useAction();
  const decide = (approve) => {
    const reason = approve ? '' : prompt('Lý do từ chối');
    if (!approve && !reason) return;
    action.run(async () => {
      await api.patch(path, { action: approve ? 'approve' : 'reject', reason });
      after();
    }, 'Đã lưu quyết định');
  };
  return (
    <div className="row">
      <ErrorBox error={action.error} />
      <button className="btn" disabled={action.busy} onClick={() => decide(true)}>
        Phê duyệt
      </button>
      <button className="btn outline danger" disabled={action.busy} onClick={() => decide(false)}>
        Từ chối
      </button>
    </div>
  );
}
export function Verification() {
  const { id } = useParams();
  const path = '/admin/verifications/' + id,
    source = useData(path);
  return (
    <div className="stack">
      <Back to="/dashboard/admin/verifications">Duyệt hồ sơ</Back>
      <State source={source}>
        {({ profile, documents, role }) => (
          <div className="panel stack">
            <div className="row between">
              <h1>{profile.fullName || profile.name || roles[role]}</h1>
              <Status value={profile.verificationStatus} />
            </div>
            <p>{profile.bio || profile.description}</p>
            {Object.entries({
              idCardNo: 'Căn cước',
              university: 'Trường',
              major: 'Chuyên ngành',
              degree: 'Bằng cấp',
              occupation: 'Nghề nghiệp',
              province: 'Khu vực',
              businessLicenseNo: 'Mã giấy phép',
              address: 'Trụ sở',
              phone: 'Liên hệ',
            }).map(
              ([key, label]) =>
                profile[key] && (
                  <p key={key}>
                    <b>{label}:</b> {profile[key]}
                  </p>
                ),
            )}
            {profile.subjects?.map((row) => (
              <p key={row.subjectId + row.level}>
                {row.name} · {row.level} · {money(row.pricePerSession)}
              </p>
            ))}
            <h2>Tài liệu riêng tư</h2>
            {!documents.length && <p>Chưa nộp giấy tờ</p>}
            {documents.map((doc) => (
              <DownloadFile key={doc.id} url={doc.url}>
                {documentNames[doc.type]}
              </DownloadFile>
            ))}
            <small>Liên kết có hiệu lực 5 phút. Mỗi lần truy cập đều được ghi nhận.</small>
            {profile.verificationStatus === 'pending' && <Decision path={path} after={source.reload} />}
          </div>
        )}
      </State>
    </div>
  );
}
function AdminRow({ name, row, reload }) {
  const action = useAction();
  const path = `/admin/${name}/${row.id}`;
  function change(status) {
    const user = name === 'users';
    const reason = prompt(user ? 'Lý do thay đổi tài khoản' : 'Kết quả xử lý gửi cho người báo cáo');
    if (!reason) return;
    action.run(async () => {
      await api.patch(path, { status, [user ? 'reason' : 'resolution']: reason });
      reload();
    }, 'Đã cập nhật');
  }
  if (name === 'verifications')
    return (
      <Link className="list-link" to={'/dashboard' + path}>
        <div>
          <h3>{row.name}</h3>
          <p>
            {roles[row.type]} · {date(row.createdAt)}
          </p>
        </div>
        <div className="row">
          <Status value={row.status} />
          <ChevronRight />
        </div>
      </Link>
    );
  if (name === 'posts')
    return (
      <article className="line stack">
        <div className="row between">
          <h3>
            {row.subject} · {row.level}
          </h3>
          <Status value={row.status} />
        </div>
        <p>{row.description || row.requirements}</p>
        <small>
          {row.location || [row.district, row.province].join(', ')} ·{' '}
          {row.schedule || row.preferredSchedule} · {money(row.salary || row.budget)}/buổi
        </small>
        {row.status === 'pending_review' && (
          <Decision path={`/admin/posts/${row.type}/${row.id}`} after={reload} />
        )}
      </article>
    );
  if (name === 'users')
    return (
      <div className="list-link">
        <div>
          <b>{row.email}</b>
          <p>
            {roles[row.role]} · {row.phone}
          </p>
          <small>{row.id}</small>
        </div>
        <div className="row">
          <Status value={row.status} />
          {row.role !== 'admin' && (
            <button
              className="btn outline"
              disabled={action.busy}
              onClick={() => change(row.status === 'locked' ? 'active' : 'locked')}
            >
              {row.status === 'locked' ? 'Mở khóa' : 'Khóa'}
            </button>
          )}
        </div>
        <ErrorBox error={action.error} />
      </div>
    );
  if (name === 'reports')
    return (
      <article className="line stack">
        <h3>{row.reason}</h3>
        <p>
          {row.targetType} · {row.targetId}
        </p>
        <p>{row.evidence}</p>
        <div className="row">
          <Status value={row.status} />
          {row.status === 'pending' ? (
            <>
              <button className="btn" onClick={() => change('resolved')}>
                Xác nhận vi phạm
              </button>
              <button className="btn outline" onClick={() => change('rejected')}>
                Bác báo cáo
              </button>
            </>
          ) : (
            row.resolution
          )}
        </div>
        <ErrorBox error={action.error} />
      </article>
    );
  return (
    <article className="line">
      <div className="row between">
        <b>
          {row.action} · {row.targetType}
        </b>
        <small>{stamp(row.createdAt)}</small>
      </div>
      <p>Người thao tác: {row.actorId}</p>
      <p>
        Đối tượng: {row.targetId} · {row.reason || row.ip}
      </p>
    </article>
  );
}
function Subjects() {
  const [edit, setEdit] = useState(null),
    action = useAction(),
    source = useData('/admin/subjects');
  return (
    <div className="stack">
      <h1>Danh mục môn học</h1>
      <form
        className="panel row align-end"
        key={edit?.id}
        onSubmit={(event) => {
          event.preventDefault();
          const form = event.currentTarget,
            data = readForm(event);
          action.run(async () => {
            if (edit) await api.put('/admin/subjects/' + edit.id, data);
            else await api.post('/admin/subjects', data);
            setEdit(null);
            form.reset();
            source.reload();
          }, 'Đã lưu môn học');
        }}
      >
        <Field label="Môn học" name="name" required defaultValue={edit?.name} />
        <Field label="Cấp học" name="level" required defaultValue={edit?.level || 'Mọi cấp'} />
        <Submit action={action}>{edit ? 'Cập nhật' : 'Thêm môn'}</Submit>
        {edit && (
          <button type="button" className="link" onClick={() => setEdit(null)}>
            Hủy
          </button>
        )}
      </form>
      <State source={source}>
        {(rows) => (
          <div className="panel list">
            {rows.map((row) => (
              <div key={row.id} className="list-link">
                <b>
                  {row.name} · {row.level}
                </b>
                <div className="row">
                  <button
                    className="link"
                    onClick={() => {
                      setEdit(row);
                      window.scrollTo(0, 0);
                    }}
                  >
                    Sửa
                  </button>
                  <button
                    className="link danger"
                    onClick={() => {
                      if (confirm('Ẩn môn học này?'))
                        action.run(async () => {
                          await api.delete('/admin/subjects/' + row.id);
                          source.reload();
                        }, 'Đã ẩn môn học');
                    }}
                  >
                    Xóa
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </State>
    </div>
  );
}
export function Admin({ name }) {
  const [params, setParams] = useState({});
  const source = useData(name === 'subjects' ? null : `/admin/${name}?${query(params)}`);
  if (name === 'subjects') return <Subjects />;
  return (
    <div className="stack">
      <h1>{titles[name]}</h1>
      <form
        className="row align-end"
        onSubmit={(event) => {
          event.preventDefault();
          setParams(readForm(event));
        }}
      >
        {name === 'users' && (
          <>
            <Field label="Tìm người dùng" name="q" placeholder="Tên, email, điện thoại" />
            <Field label="Vai trò" name="role" options={roles} placeholder="Tất cả" />
          </>
        )}
        {name === 'audit-logs' && (
          <>
            <Period />
            <Field name="actor" label="Mã người thao tác" />
            <Field name="action" label="Hành động" />
          </>
        )}
        {['verifications', 'posts'].includes(name) && (
          <Field
            name="type"
            label="Loại"
            placeholder="Tất cả"
            options={
              name === 'posts'
                ? { request: 'Yêu cầu học', job: 'Tuyển dụng' }
                : { tutor: 'Gia sư', center: 'Trung tâm' }
            }
          />
        )}
        {statusOptions[name] && (
          <Field
            name="status"
            label="Trạng thái"
            options={statusOptions[name]}
            placeholder={['users', 'reports'].includes(name) ? 'Tất cả' : undefined}
          />
        )}
        <button className="btn">Lọc</button>
      </form>
      <State source={source}>
        {(data) => (
          <div className="panel list">
            {!data.items.length && <Empty>Không có bản ghi phù hợp.</Empty>}
            {data.items.map((row) => (
              <AdminRow key={row.id} row={row} name={name} reload={source.reload} />
            ))}
            <Pagination data={data} change={(page) => setParams({ ...params, page })} />
          </div>
        )}
      </State>
    </div>
  );
}
