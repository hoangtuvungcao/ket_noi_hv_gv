import { useState, useEffect, useRef } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import {
  ChevronLeft,
  ChevronRight,
  Heart,
  Flag,
  LoaderCircle,
  X,
  Inbox,
  Check,
  Download,
} from 'lucide-react';
import api, { baseURL } from '../services/axiosClient';
import { useAuth } from '../contexts/AuthContext';
export const roles = {
  student: 'Học viên',
  tutor: 'Gia sư',
  center: 'Trung tâm',
  admin: 'Quản trị viên',
};
export const modes = { online: 'Trực tuyến', offline: 'Tại nhà', both: 'Trực tuyến & tại nhà' };
export const genders = { male: 'Nam', female: 'Nữ', other: 'Khác' };
export const types = { tutors: 'tutor', 'class-requests': 'class_request', 'center-jobs': 'center_job' };
export const provinces = [
  'Hà Nội',
  'TP. Hồ Chí Minh',
  'Đà Nẵng',
  'Cần Thơ',
  'Huế',
  'Hải Phòng',
  'An Giang',
  'Bắc Ninh',
  'Cà Mau',
  'Cao Bằng',
  'Đắk Lắk',
  'Điện Biên',
  'Đồng Nai',
  'Đồng Tháp',
  'Gia Lai',
  'Hà Tĩnh',
  'Hưng Yên',
  'Khánh Hòa',
  'Lai Châu',
  'Lâm Đồng',
  'Lạng Sơn',
  'Lào Cai',
  'Nghệ An',
  'Ninh Bình',
  'Phú Thọ',
  'Quảng Ngãi',
  'Quảng Ninh',
  'Quảng Trị',
  'Sơn La',
  'Tây Ninh',
  'Thái Nguyên',
  'Thanh Hóa',
  'Tuyên Quang',
  'Vĩnh Long',
];
export const levels = [
  'Tiểu học',
  'THCS',
  'THPT',
  'Đại học',
  'Ôn thi',
  'Người đi làm',
  'Cơ bản',
  'Nâng cao',
];
export const money = (number) => Number(number || 0).toLocaleString('vi-VN') + 'đ';
export const date = (iso) => (iso ? new Date(iso).toLocaleDateString('vi-VN') : '—');
export const stamp = (iso) =>
  new Date(iso).toLocaleString('vi-VN', {
    hour: '2-digit',
    minute: '2-digit',
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  });
export const readForm = (event) => Object.fromEntries(new FormData(event.currentTarget));
export const errorText = (error) =>
  error?.error?.message || error?.message || 'Chưa kết nối được máy chủ. Vui lòng thử lại.';
export const query = (values) =>
  new URLSearchParams(
    Object.entries(values).filter(([, value]) => value !== '' && value != null),
  ).toString();
export const catalogLink = (type) => (type === 'job' ? '/center-jobs' : '/class-requests');
export function useData(url, revision = 0) {
  const [version, setVersion] = useState(0);
  const [state, setState] = useState({});
  const reload = () => setVersion((value) => value + 1);
  useEffect(() => {
    if (!url) return;
    let active = true;
    const controller = new AbortController();
    api
      .get(url, { signal: controller.signal })
      .then((response) => {
        if (active) setState({ url, data: response.data });
      })
      .catch((error) => {
        if (active) setState({ url, error: errorText(error) });
      });
    return () => {
      active = false;
      controller.abort();
    };
  }, [url, version, revision]);
  return { ...(url === state.url ? state : {}), loading: !!url && url !== state.url, reload };
}
export function useAction() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const { flash } = useAuth();
  const run = async (task, success) => {
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      const result = await task();
      if (success) flash(success);
      return result;
    } catch (error) {
      setError(errorText(error));
      return null;
    } finally {
      setBusy(false);
    }
  };
  return { busy, error, run, setError };
}
export function State({ source, children }) {
  if (source.error)
    return (
      <div className="empty">
        <ErrorBox error={source.error} />
        <button className="btn outline" onClick={source.reload}>
          Thử lại
        </button>
      </div>
    );
  if (source.loading || !source.data)
    return (
      <div role="status" className="empty">
        <LoaderCircle className="spin" />
        Đang tải…
      </div>
    );
  return typeof children === 'function' ? children(source.data) : children;
}
export const Empty = ({ children = 'Chưa có dữ liệu' }) => (
  <div className="empty">
    <Inbox size={30} />
    {children}
  </div>
);
export const ErrorBox = ({ error }) =>
  error ? (
    <div role="alert" className="error">
      {error}
    </div>
  ) : null;
export const Submit = ({ action, children = 'Lưu thay đổi', className = '' }) => (
  <>
    <ErrorBox error={action.error} />
    <button className={'btn ' + className} disabled={action.busy}>
      {action.busy ? (
        <>
          <LoaderCircle className="spin" />
          Đang xử lý…
        </>
      ) : (
        children
      )}
    </button>
  </>
);
export function Avatar({ person, size = 52 }) {
  const [failed, setFailed] = useState(false);
  const src = person?.avatar || person?.logo;
  const name = person?.fullName || person?.name || roles[person?.role] || 'Thành viên';
  const style = { width: size, height: size };
  return src && !failed ? (
    <img
      className="avatar"
      src={src.startsWith('/avatars/') ? baseURL + src : src}
      alt={name}
      style={style}
      onError={() => setFailed(true)}
    />
  ) : (
    <span className="avatar initials" aria-label={name} style={style}>
      {name
        .trim()
        .split(' ')
        .slice(-2)
        .map((word) => word[0])
        .join('')}
    </span>
  );
}
export function Field({
  label,
  name,
  type = 'text',
  options,
  placeholder,
  children,
  wide = false,
  ...props
}) {
  const input = { name, placeholder, ...props };
  return (
    <label className={'field' + (wide ? ' wide' : '')}>
      <span>
        {label}
        {props.required && <b aria-hidden="true"> *</b>}
      </span>
      {children ||
        (options ? (
          <select {...input}>
            {placeholder && <option value="">{placeholder}</option>}
            {(Array.isArray(options)
              ? options.map((item) => [item, item])
              : Object.entries(options)
            ).map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
        ) : type === 'textarea' ? (
          <textarea rows="3" {...input} />
        ) : (
          <input type={type} {...input} />
        ))}
    </label>
  );
}
export function Pagination({ data, change }) {
  const pages = Math.ceil(data.total / data.limit);
  return pages > 1 ? (
    <nav className="pagination">
      <button
        aria-label="Trang trước"
        className="icon"
        disabled={data.page <= 1}
        onClick={() => change(data.page - 1)}
      >
        <ChevronLeft />
      </button>
      Trang {data.page} / {pages}
      <button
        aria-label="Trang sau"
        className="icon"
        disabled={data.page >= pages}
        onClick={() => change(data.page + 1)}
      >
        <ChevronRight />
      </button>
    </nav>
  ) : null;
}
const labels = {
  active: 'Đang hoạt động',
  locked: 'Đã khóa',
  pending: 'Chờ duyệt',
  approved: 'Đã duyệt',
  rejected: 'Từ chối',
  pending_review: 'Chờ duyệt',
  open: 'Đang mở',
  closed: 'Đã đóng',
  cancelled: 'Đã hủy',
  trial: 'Học thử',
  finished: 'Đã kết thúc',
  accepted: 'Đã nhận',
  resolved: 'Đã xử lý',
};
export const Status = ({ value }) => <span className={'status ' + value}>{labels[value] || value}</span>;
export function Modal({ title, close, children }) {
  const ref = useRef();
  useEffect(() => {
    const dialog = ref.current;
    dialog.showModal();
    return () => dialog.close();
  }, []);
  return (
    <dialog ref={ref} onCancel={close} aria-label={title}>
      <div className="row between">
        <h2>{title}</h2>
        <button type="button" aria-label="Đóng" className="icon" onClick={close}>
          <X />
        </button>
      </div>
      {children}
    </dialog>
  );
}
export function Save({ type, id }) {
  const { favoriteIds, setFavorites, user, flash } = useAuth();
  const navigate = useNavigate(),
    location = useLocation();
  const saved = favoriteIds.includes(id);
  const [busy, setBusy] = useState(false);
  async function toggle() {
    if (!user) return navigate('/login', { state: { from: location } });
    setBusy(true);
    try {
      await api({
        method: saved ? 'DELETE' : 'POST',
        url: '/favorites',
        data: { targetId: id, targetType: type },
      });
      setFavorites((previous) => (saved ? previous.filter((item) => item !== id) : [...previous, id]));
      flash(saved ? 'Đã bỏ lưu' : 'Đã thêm vào mục Đã lưu');
    } catch (error) {
      flash(errorText(error));
    } finally {
      setBusy(false);
    }
  }
  return (
    <button
      className={'icon save' + (saved ? ' selected' : '')}
      aria-pressed={saved}
      aria-label={saved ? 'Bỏ lưu' : 'Lưu yêu thích'}
      disabled={busy}
      onClick={toggle}
    >
      <Heart fill={saved ? 'currentColor' : 'none'} />
    </button>
  );
}
export function Report({ type, id }) {
  const { user } = useAuth();
  const [open, setOpen] = useState(false);
  const action = useAction();
  if (!user || !id) return null;
  return (
    <>
      <button className="link subtle" onClick={() => setOpen(true)}>
        <Flag />
        Báo cáo
      </button>
      {open && (
        <Modal title="Báo cáo vi phạm" close={() => setOpen(false)}>
          <form
            className="stack"
            onSubmit={(event) => {
              event.preventDefault();
              const form = readForm(event);
              action.run(async () => {
                await api.post('/reports', { ...form, targetType: type, targetId: id });
                setOpen(false);
              }, 'Đã gửi báo cáo');
            }}
          >
            <Field label="Lý do" type="textarea" name="reason" maxLength={1000} required />
            <Field label="Mô tả hoặc liên kết bằng chứng" name="evidence" maxLength={1000} />
            <Submit action={action}>Gửi báo cáo</Submit>
          </form>
        </Modal>
      )}
    </>
  );
}
export function DownloadFile({ url, children }) {
  const { flash } = useAuth();
  async function get() {
    try {
      const blob = await api.get(url, { responseType: 'blob' });
      const anchor = document.createElement('a');
      anchor.href = URL.createObjectURL(blob);
      anchor.download = blob.type === 'application/pdf' ? 'tai-lieu.pdf' : 'tai-lieu.webp';
      anchor.click();
      setTimeout(() => URL.revokeObjectURL(anchor.href), 10000);
    } catch {
      flash('Tải lại trang để lấy liên kết mới.');
    }
  }
  return (
    <button type="button" className="link" onClick={get}>
      <Download />
      {children}
    </button>
  );
}
export const Back = ({ to, children }) => (
  <Link className="link subtle" to={to}>
    <ChevronLeft />
    {children}
  </Link>
);
export const Verified = () => (
  <span className="verified" title="Hồ sơ đã xác minh" aria-label="Hồ sơ đã xác minh">
    <Check strokeWidth={3.5} />
  </span>
);
