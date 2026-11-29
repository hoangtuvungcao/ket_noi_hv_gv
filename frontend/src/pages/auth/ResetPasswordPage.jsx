import React, { useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { authService } from '../../services/auth.service';
import { clearAuthSession } from '../../services/axiosClient';
import { AlertCircle } from 'lucide-react';

const ResetPasswordPage = () => {
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const token = searchParams.get('token') || '';
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [error, setError] = useState('');
  const [isLoading, setIsLoading] = useState(false);

  const handleSubmit = async (event) => {
    event.preventDefault();
    setError('');
    if (password !== confirmPassword) {
      setError('Mật khẩu xác nhận không trùng khớp.');
      return;
    }
    if (new TextEncoder().encode(password).length > 72) {
      setError('Mật khẩu tối đa 72 byte; ký tự có dấu và biểu tượng có thể chiếm nhiều byte.');
      return;
    }
    setIsLoading(true);
    try {
      await authService.resetPassword({ token, newPassword: password });
      clearAuthSession();
      navigate('/login', { replace: true, state: { message: 'Đặt lại mật khẩu thành công. Vui lòng đăng nhập bằng mật khẩu mới.' } });
    } catch (err) {
      const details = Array.isArray(err.error?.details) ? err.error.details.map((detail) => detail.message).join(' ') : '';
      setError(details || err.error?.message || 'Liên kết đã hết hạn hoặc đã được sử dụng. Vui lòng yêu cầu liên kết mới.');
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="min-h-[75vh] flex items-center justify-center px-4 py-12">
      <section className="w-full max-w-lg rounded-3xl border border-slate-200 bg-white p-8 sm:p-10 shadow-lg space-y-6">
        <h1 className="text-2xl font-extrabold text-slate-900">Đặt mật khẩu mới</h1>
        <p className="text-sm text-slate-600">Sau khi đổi mật khẩu, các phiên đăng nhập cũ sẽ kết thúc.</p>
        {(error || !token) && <p role="alert" className="flex gap-2 rounded-xl bg-rose-50 p-4 text-sm text-rose-700"><AlertCircle className="h-5 w-5 shrink-0" />{error || 'Liên kết thiếu mã xác thực. Vui lòng yêu cầu liên kết mới.'}</p>}
        {token && <form onSubmit={handleSubmit} className="space-y-5">
          <div>
            <label htmlFor="reset-password" className="mb-2 block text-sm font-bold text-slate-700">Mật khẩu mới (ít nhất 8 ký tự)</label>
            <input id="reset-password" type="password" autoComplete="new-password" minLength={8} maxLength={72} required value={password} onChange={(event) => setPassword(event.target.value)} className="w-full rounded-xl border border-slate-200 px-4 py-3 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-100" />
          </div>
          <div>
            <label htmlFor="reset-confirm" className="mb-2 block text-sm font-bold text-slate-700">Nhập lại mật khẩu mới</label>
            <input id="reset-confirm" type="password" autoComplete="new-password" minLength={8} maxLength={72} required value={confirmPassword} onChange={(event) => setConfirmPassword(event.target.value)} className="w-full rounded-xl border border-slate-200 px-4 py-3 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-100" />
          </div>
          <button disabled={isLoading} className="w-full rounded-xl bg-blue-600 px-4 py-3 font-bold text-white hover:bg-blue-700 disabled:opacity-50">{isLoading ? 'Đang cập nhật...' : 'Lưu mật khẩu mới'}</button>
        </form>}
        <p className="text-center text-sm"><Link to="/forgot-password" className="font-bold text-blue-600 hover:underline">Yêu cầu liên kết mới</Link></p>
      </section>
    </div>
  );
};

export default ResetPasswordPage;
