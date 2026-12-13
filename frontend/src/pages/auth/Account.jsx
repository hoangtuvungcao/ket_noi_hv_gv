import { useEffect, useState } from 'react';
import { Link, useNavigate, useLocation, Navigate } from 'react-router-dom';
import { Eye, EyeOff, ArrowRight } from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { authService as auth } from '../../services/auth.service';
import { Field, Submit, useAction, readForm } from '../../components/ui';
export function Password({ name = 'password', label = 'Mật khẩu', current = false }) {
  const [visible, show] = useState(false);
  return (
    <Field label={label} required>
      <div className="password">
        <input
          type={visible ? 'text' : 'password'}
          autoComplete={current ? 'current-password' : 'new-password'}
          name={name}
          placeholder="Ít nhất 8 ký tự"
          minLength={8}
          maxLength={72}
          required
        />
        <button
          aria-label={visible ? 'Ẩn mật khẩu' : 'Hiện mật khẩu'}
          type="button"
          className="icon"
          onClick={() => show(!visible)}
        >
          {visible ? <EyeOff /> : <Eye />}
        </button>
      </div>
    </Field>
  );
}
export function Account({ mode }) {
  const { user, login, flash } = useAuth(),
    location = useLocation(),
    navigate = useNavigate();
  const action = useAction();
  const [email, setEmail] = useState(location.state?.email || '');
  const [reset, setReset] = useState(false);
  const [count, tick] = useState(location.state?.sent ? 60 : 0);
  const verify = mode === 'verify-otp',
    register = mode === 'register',
    signin = mode === 'login',
    forgot = mode === 'forgot-password';
  useEffect(() => {
    if (!count) return;
    const timer = setTimeout(() => tick(count - 1), 1000);
    return () => clearTimeout(timer);
  }, [count]);
  if (user) return <Navigate replace to="/dashboard" />;
  const title = signin
    ? 'Đăng nhập'
    : register
      ? 'Tạo tài khoản'
      : verify
        ? 'Xác thực email'
        : reset
          ? 'Đặt mật khẩu mới'
          : 'Quên mật khẩu';
  const destination = location.state?.from;
  const submit = (event) => {
    event.preventDefault();
    const data = readForm(event);
    action.run(async () => {
      if (signin) {
        try {
          const result = await auth.login(data);
          login(result.data.user, result.data.accessToken);
          navigate(destination ? destination.pathname + destination.search : '/dashboard', {
            replace: true,
          });
        } catch (error) {
          if (error.error?.code === 'UNVERIFIED') navigate('/verify-otp', { state: { email } });
          else throw error;
        }
      } else if (register) {
        await auth.register({ ...data, agreeTerms: true });
        navigate('/verify-otp', { state: { email, sent: true } });
      } else if (forgot && !reset) {
        await auth.forgotPassword({ email });
        tick(60);
        setReset(true);
      } else {
        if (verify) await auth.verifyOtp(data);
        else await auth.resetPassword(data);
        flash(verify ? 'Đã xác thực email' : 'Đã đổi mật khẩu');
        navigate('/login', { state: { email } });
      }
    });
  };
  return (
    <section className="auth-page">
      <form className="panel auth stack" onSubmit={submit}>
        <h1>{title}</h1>
        {(verify || reset) && <p>Nhập mã 6 số trong email. Mã có hiệu lực 5 phút.</p>}
        {register && (
          <Field
            label="Bạn tham gia với vai trò"
            name="role"
            options={{ student: 'Học viên / Phụ huynh', tutor: 'Gia sư', center: 'Trung tâm' }}
          />
        )}
        <Field
          label="Email"
          type="email"
          name="email"
          autoComplete="email"
          value={email}
          onChange={(event) => setEmail(event.target.value)}
          required
          placeholder="ban@example.com"
        />
        {register && (
          <Field
            label="Số điện thoại"
            type="tel"
            name="phone"
            autoComplete="tel"
            title="Số điện thoại Việt Nam gồm 10 chữ số"
            pattern="0[35789][0-9]{8}"
            required
          />
        )}
        {(verify || reset) && (
          <>
            <Field
              label="Mã OTP"
              name="otp"
              inputMode="numeric"
              pattern="[0-9]{6}"
              maxLength={6}
              autoComplete="one-time-code"
              required
            />
            <button
              type="button"
              className="link"
              disabled={count > 0 || !email || action.busy}
              onClick={() =>
                action.run(async () => {
                  await (verify ? auth.resendOtp : auth.forgotPassword)({ email });
                  tick(60);
                }, 'Đã yêu cầu mã mới')
              }
            >
              Gửi lại mã{count > 0 ? ` sau ${count}s` : ''}
            </button>
          </>
        )}
        {(signin || register || reset) && (
          <Password name={reset ? 'newPassword' : 'password'} current={signin} />
        )}
        {signin && (
          <Link className="link" to="/forgot-password" state={{ email }}>
            Quên mật khẩu?
          </Link>
        )}
        {register && (
          <label className="consent">
            <input type="checkbox" required />
            <span>
              Tôi đồng ý với{' '}
              <Link to="/terms" target="_blank" className="link">
                điều khoản và việc xử lý dữ liệu cá nhân
              </Link>
              .
            </span>
          </label>
        )}
        <Submit action={action}>
          {forgot && !reset ? 'Gửi mã xác nhận' : title}
          <ArrowRight />
        </Submit>
        {signin ? (
          <div className="row">
            Chưa có tài khoản?{' '}
            <Link className="link" to="/register">
              Đăng ký
            </Link>
          </div>
        ) : (
          <Link className="link" to="/login">
            Quay lại đăng nhập
          </Link>
        )}
        {register && (
          <Link className="link subtle" to="/verify-otp" state={{ email }}>
            Đã đăng ký nhưng chưa nhận mã?
          </Link>
        )}
      </form>
    </section>
  );
}
export function Terms() {
  return (
    <article className="wrap page stack prose">
      <h1>Điều khoản và quyền riêng tư</h1>
      <h2>Mục đích thu thập</h2>
      <p>
        Gia Sư Việt dùng email và số điện thoại để xác thực tài khoản, kết nối lớp và gửi thông báo. Gia
        sư và trung tâm cung cấp giấy tờ để quản trị viên kiểm tra hồ sơ.
      </p>
      <h2>Ai có thể xem?</h2>
      <p>
        Tên, ảnh, chuyên môn, học phí, khu vực và tin đăng đã duyệt có thể hiển thị công khai. Không đưa
        thông tin liên hệ hay địa chỉ nhà vào nội dung công khai. Sau khi nhận lớp, hai bên được xem liên
        hệ của nhau và trao đổi trong cuộc trò chuyện riêng.
      </p>
      <h2>Quyền của người dùng</h2>
      <p>
        Bạn có thể xem, cập nhật hồ sơ và yêu cầu ngừng sử dụng tài khoản trong mục Cài đặt. Việc ngừng
        sử dụng ẩn hồ sơ và thu hồi phiên, không xóa ngay hồ sơ kiểm duyệt, tin nhắn hay lịch sử lớp.
        Không tải giấy tờ thật lên bản thử nghiệm.
      </p>
      <h2>Trách nhiệm khi kết nối</h2>
      <p>
        Cung cấp thông tin chính xác, sử dụng tài liệu được phép chia sẻ. Phụ huynh cần hỗ trợ học viên
        nhỏ tuổi khi liên hệ và sắp lịch. Hai bên tự thỏa thuận học phí; hệ thống không thu hộ. Dùng nút
        Báo cáo khi thấy nội dung không phù hợp.
      </p>
    </article>
  );
}
