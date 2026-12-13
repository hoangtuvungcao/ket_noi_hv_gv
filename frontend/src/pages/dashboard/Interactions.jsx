import { useState, useEffect, useRef } from 'react';
import { Link, useParams, useNavigate } from 'react-router-dom';
import { ChevronRight, MessagesSquare, Paperclip, Send } from 'lucide-react';
import api from '../../services/axiosClient';
import { useAuth } from '../../contexts/AuthContext';
import {
  Avatar,
  Back,
  DownloadFile,
  Empty,
  ErrorBox,
  Field,
  Pagination,
  Report,
  Save,
  State,
  Status,
  Submit,
  catalogLink,
  money,
  readForm,
  stamp,
  useAction,
  useData,
} from '../../components/ui';
import { TutorCard, PostCard } from '../Catalog';
export function Classes({ applications = false }) {
  const [page, setPage] = useState(1);
  const result = useData(`/${applications ? 'applications' : 'matches'}/mine?page=${page}`);
  return (
    <section className="stack">
      <h1>{applications ? 'Đơn ứng tuyển' : 'Lớp của tôi'}</h1>
      <State source={result}>
        {(data) => (
          <div className="panel list">
            {!data.total && (
              <Empty>{applications ? 'Bạn chưa ứng tuyển lớp nào.' : 'Bạn chưa có lớp.'}</Empty>
            )}
            {data.items.map((row) => {
              const to = !applications
                ? '/dashboard/classes/' + row.id
                : row.matchId
                  ? '/dashboard/classes/' + row.matchId
                  : row.open
                    ? `${catalogLink(row.type)}/${row.targetId}`
                    : null;
              const Tag = to ? Link : 'div';
              return (
                <Tag className="list-link" key={row.id} to={to}>
                  <div className="row">
                    {row.partner && <Avatar person={row.partner} />}
                    <div>
                      <h3>{row.title}</h3>
                      <p>
                        {applications
                          ? row.reason || row.message
                          : `${row.partner.name} · ${money(row.fee)}/buổi`}
                      </p>
                    </div>
                  </div>
                  <div className="row">
                    <Status value={row.status} />
                    {to && <ChevronRight />}
                  </div>
                </Tag>
              );
            })}
            <Pagination data={data} change={setPage} />
          </div>
        )}
      </State>
    </section>
  );
}
export function ClassDetail() {
  const { id } = useParams(),
    { user } = useAuth();
  const base = '/matches/' + id;
  const result = useData(base),
    action = useAction(),
    review = useAction();
  function transition(name, changes = {}) {
    if (name === 'cancel') {
      changes.reason = prompt('Nhập lý do hủy lớp');
      if (!changes.reason) return;
    } else if (name !== 'schedule_trial' && !confirm('Xác nhận thay đổi trạng thái lớp?')) return;
    action.run(async () => {
      await api.patch(base, { action: name, ...changes });
      result.reload();
    }, 'Đã cập nhật lớp học');
  }
  return (
    <section className="stack">
      <Back to="/dashboard/classes">Lớp của tôi</Back>
      <State source={result}>
        {(item) => (
          <>
            <div className="panel stack">
              <div className="row between">
                <h1>{item.title}</h1>
                <Status value={item.status} />
              </div>
              <div className="row person">
                <Avatar person={item.partner} size={68} />
                <div>
                  <h3>{item.partner.name}</h3>
                  {item.contact && (
                    <p>
                      {[item.contact.phone, item.contact.email, item.contact.address]
                        .filter(Boolean)
                        .join(' · ')}
                    </p>
                  )}
                </div>
              </div>
              <div className="row">
                <Link className="btn" to={'/dashboard/messages/' + item.conversationId}>
                  <MessagesSquare />
                  Nhắn tin
                </Link>
                <Report type="user" id={item.partner.id} />
              </div>
            </div>
            <div className="panel stack">
              <h2>Thông tin buổi học</h2>
              <p>
                {item.schedule} · {money(item.fee)}/buổi
              </p>
              {item.trialDate && <p>Học thử: {stamp(item.trialDate)}</p>}
              {item.cancelReason && <p>Lý do hủy: {item.cancelReason}</p>}
              {item.status === 'trial' && (
                <form
                  className="row align-end"
                  onSubmit={(event) => {
                    event.preventDefault();
                    transition('schedule_trial', {
                      trialDate: new Date(readForm(event).trialDate).toISOString(),
                    });
                  }}
                >
                  <Field name="trialDate" label="Thời gian học thử" type="datetime-local" required />
                  <button disabled={action.busy} className="btn outline">
                    Hẹn lịch
                  </button>
                </form>
              )}
              <ErrorBox error={action.error} />
              <div className="row">
                {item.status === 'trial' && (
                  <button
                    disabled={action.busy}
                    className="btn"
                    onClick={() => transition('confirm_trial')}
                  >
                    Xác nhận đã học thử
                  </button>
                )}
                {item.status === 'active' && (
                  <button disabled={action.busy} className="btn" onClick={() => transition('finish')}>
                    Kết thúc lớp
                  </button>
                )}
                {['trial', 'active'].includes(item.status) && (
                  <button
                    disabled={action.busy}
                    className="link danger"
                    onClick={() => transition('cancel')}
                  >
                    Hủy lớp
                  </button>
                )}
              </div>
            </div>
            {item.review ? (
              <article className="panel">
                <h2>Đánh giá · {item.review.rating}/5</h2>
                <p>{item.review.comment}</p>
              </article>
            ) : (
              user.role !== 'tutor' &&
              ['active', 'finished'].includes(item.status) && (
                <form
                  className="panel stack"
                  onSubmit={(event) => {
                    event.preventDefault();
                    const body = readForm(event);
                    review.run(async () => {
                      await api.post('/reviews', { ...body, matchId: id });
                      result.reload();
                    }, 'Đã gửi đánh giá');
                  }}
                >
                  <h2>Đánh giá gia sư</h2>
                  <Field
                    label="Số sao"
                    name="rating"
                    options={{ 1: '1 sao', 2: '2 sao', 3: '3 sao', 4: '4 sao', 5: '5 sao' }}
                    defaultValue="5"
                  />
                  <Field name="comment" type="textarea" label="Nhận xét" maxLength={900} />
                  <Submit action={review}>Gửi đánh giá</Submit>
                </form>
              )
            )}
          </>
        )}
      </State>
    </section>
  );
}
export function Favorites() {
  const { favoriteIds } = useAuth();
  const source = useData('/favorites', favoriteIds.join(','));
  return (
    <section className="stack">
      <h1>Đã lưu</h1>
      <State source={source}>
        {(rows) =>
          rows.length ? (
            <div className="cards">
              {rows.map((row) =>
                !row.item ? (
                  <div className="panel row" key={row.id}>
                    Không còn hiển thị
                    <Save id={row.targetId} type={row.targetType} />
                  </div>
                ) : row.targetType === 'tutor' ? (
                  <TutorCard key={row.id} item={row.item} />
                ) : (
                  <PostCard key={row.id} item={row.item} />
                ),
              )}
            </div>
          ) : (
            <Empty>Bấm biểu tượng trái tim để lưu gia sư hoặc tin đăng.</Empty>
          )
        }
      </State>
    </section>
  );
}
export function Notifications() {
  const { setUnread, revision } = useAuth(),
    navigate = useNavigate(),
    action = useAction();
  const [page, change] = useState(1);
  const source = useData('/notifications?page=' + page, revision);
  return (
    <section className="stack">
      <div className="row between">
        <h1>Thông báo</h1>
        <button
          className="link"
          onClick={() =>
            action.run(async () => {
              await api.patch('/notifications/read-all');
              setUnread(0);
              source.reload();
            })
          }
        >
          Đánh dấu đã đọc tất cả
        </button>
      </div>
      <ErrorBox error={action.error} />
      <State source={source}>
        {(data) => (
          <div className="panel list">
            {!data.total && <Empty>Chưa có thông báo</Empty>}
            {data.items.map((row) => (
              <button
                className={'list-link' + (!row.isRead ? ' unread' : '')}
                key={row.id}
                onClick={() =>
                  action.run(async () => {
                    if (!row.isRead) {
                      await api.patch(`/notifications/${row.id}/read`);
                      setUnread((value) => Math.max(0, value - 1));
                      source.reload();
                    }
                    if (row.link) navigate(row.link);
                  })
                }
              >
                <span>{row.content}</span>
                <small>{stamp(row.createdAt)}</small>
              </button>
            ))}
            <Pagination data={data} change={change} />
          </div>
        )}
      </State>
    </section>
  );
}
export function Messages() {
  const { id } = useParams(),
    { user, socket, revision } = useAuth();
  const result = useData('/conversations', revision),
    base = `/conversations/${id}`;
  const [rows, setRows] = useState([]),
    [more, setMore] = useState(false),
    [file, setFile] = useState(null);
  const scroll = useRef(),
    action = useAction(),
    load = useAction();
  const room = result.data?.find((row) => row.id === id);
  const merge = (previous, current) =>
    [...new Map([...previous, ...current].map((row) => [row.id, row])).values()].sort((left, right) =>
      left.id.localeCompare(right.id),
    );
  const bottom = () =>
    requestAnimationFrame(() => scroll.current?.scrollTo(0, scroll.current.scrollHeight));
  useEffect(() => {
    if (!id) return;
    let active = true;
    const latest = async () => {
      try {
        const { data } = await api.get(base + '/messages');
        if (!active) return;
        load.setError('');
        setRows((previous) => merge(previous, data));
        setMore(data.length === 40);
        bottom();
      } catch {
        if (active) load.setError('Chưa tải được tin nhắn. Vui lòng mở lại cuộc trò chuyện.');
      }
    };
    latest();
    function append(row) {
      if (row.conversationId === id) {
        setRows((previous) => merge(previous, [row]));
        bottom();
      }
      result.reload();
    }
    socket?.on('new_message', append);
    socket?.on('connect', latest);
    return () => {
      active = false;
      socket?.off('new_message', append);
      socket?.off('connect', latest);
    };
  }, [socket, id]);
  function send(event) {
    event.preventDefault();
    const form = event.currentTarget,
      body = new FormData(form),
      content = body.get('content').trim();
    if (!file && !content) return;
    action.run(async () => {
      let message;
      if (file || !socket?.connected) {
        if (!file) body.delete('file');
        message = (await api.post(base + '/messages', body)).data;
      } else {
        const response = await socket
          .timeout(10000)
          .emitWithAck('send_message', { conversationId: id, content });
        if (!response.success) throw Error(response.message);
        message = response.data;
      }
      setRows((previous) => merge(previous, [message]));
      bottom();
      form.reset();
      setFile(null);
      result.reload();
    });
  }
  return (
    <section className="stack">
      <h1>Tin nhắn</h1>
      <State source={result}>
        {(rooms) =>
          !id ? (
            <div className="panel list">
              {!rooms.length && <Empty>Phòng chat được tạo khi nhận lớp.</Empty>}
              {rooms.map((row) => (
                <Link key={row.id} className="list-link" to={'/dashboard/messages/' + row.id}>
                  <div className="row">
                    <Avatar person={row.partner} />
                    <div>
                      <h3>{row.partner.name}</h3>
                      <p className="clamp">{row.lastMessage || 'Bắt đầu trò chuyện'}</p>
                    </div>
                  </div>
                  {row.unread > 0 && <b className="tag">{row.unread} mới</b>}
                </Link>
              ))}
            </div>
          ) : room ? (
            <article className="panel stack chat">
              <div className="row between">
                <Back to="/dashboard/messages">Hộp thư</Back>
                <div className="row">
                  <Avatar person={room.partner} size={40} />
                  <b>{room.partner.name}</b>
                </div>
                <Link className="link" to={'/dashboard/classes/' + room.matchId}>
                  Xem lớp
                </Link>
              </div>
              <div className="messages" ref={scroll}>
                <ErrorBox error={load.error} />
                {more && (
                  <button
                    className="link"
                    onClick={() =>
                      load.run(async () => {
                        const response = await api.get(base + '/messages?before=' + rows[0].id);
                        setRows((previous) => merge(previous, response.data));
                        setMore(response.data.length === 40);
                      })
                    }
                  >
                    Tin cũ hơn
                  </button>
                )}
                {rows.map((row) => (
                  <div className={row.senderId === user.id ? 'bubble own' : 'bubble'} key={row.id}>
                    {row.content}
                    {row.hasAttachment && (
                      <DownloadFile url={`${base}/files/${row.id}`}>Tải tệp</DownloadFile>
                    )}
                    <small>{stamp(row.createdAt)}</small>
                  </div>
                ))}
              </div>
              <ErrorBox error={action.error} />
              {file && <small>{file.name}</small>}
              <form className="composer" onSubmit={send}>
                <label className="icon">
                  <Paperclip />
                  <input
                    className="sr-only"
                    aria-label="Đính kèm"
                    type="file"
                    name="file"
                    accept="application/pdf,image/jpeg,image/webp,image/png"
                    onChange={(event) => {
                      const selected = event.target.files[0];
                      if (selected?.size > 5242880) {
                        event.target.value = '';
                        action.setError('Tối đa 5 MB.');
                        setFile(null);
                      } else setFile(selected);
                    }}
                  />
                </label>
                <input
                  name="content"
                  aria-label="Tin nhắn"
                  maxLength={2000}
                  placeholder="Viết tin nhắn…"
                  autoComplete="off"
                />
                <button className="btn" aria-label="Gửi tin" disabled={action.busy}>
                  <Send />
                </button>
              </form>
            </article>
          ) : (
            <Empty>Không tìm thấy cuộc trò chuyện</Empty>
          )
        }
      </State>
    </section>
  );
}
