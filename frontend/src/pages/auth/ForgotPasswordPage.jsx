import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { authService } from '../../services/auth.service';
import { Mail, AlertCircle, CheckCircle2 } from 'lucide-react';

const ForgotPasswordPage = () => {
  const [email, setEmail] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');

  const handleSubmit = async (event) => {
    event.preventDefault();
    setIsLoading(true);
    setError('');
    setMessage('');
    try {
      const response = await authService.forgotPassword({ email: email.trim() });
      setMessage(response.message || 'Nếu email đã được đăng ký, bạn sẽ nhận được liên kết đặt lại mật khẩu.');
    } catch (err) {
      setError(err.error?.message || 'Không thể gửi yêu cầu lúc này, vui lòng thử lại.');
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="min-h-[75vh] flex items-center justify-center px-4 py-12">
      <section className="w-full max-w-lg rounded-3xl border border-slate-200 bg-white p-8 sm:p-10 shadow-lg space-y-6">
        <h1 className="text-2xl font-extrabold text-slate-900">Khôi phục mật khẩu</h1>
        <p className="text-sm text-slate-600">Nhập email đã đăng ký. Mở liên kết trong email để đặt mật khẩu mới.</p>
        {error && <p role="alert" className="flex gap-2 rounded-xl bg-rose-50 p-4 text-sm text-rose-700"><AlertCircle className="h-5 w-5 shrink-0" />{error}</p>}
        {message && <p role="status" className="flex gap-2 rounded-xl bg-emerald-50 p-4 text-sm text-emerald-700"><CheckCircle2 className="h-5 w-5 shrink-0" />{message}</p>}
        <form onSubmit={handleSubmit} className="space-y-5">
          <div>
            <label htmlFor="recovery-email" className="mb-2 block text-sm font-bold text-slate-700">Địa chỉ email</label>
            <div className="relative">
              <Mail className="absolute left-3 top-3.5 h-5 w-5 text-slate-400" />
              <input id="recovery-email" type="email" autoComplete="email" required value={email} onChange={(event) => setEmail(event.target.value)} className="w-full rounded-xl border border-slate-200 py-3 pl-10 pr-4 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-100" />
            </div>
          </div>
          <button disabled={isLoading} className="w-full rounded-xl bg-blue-600 px-4 py-3 font-bold text-white hover:bg-blue-700 disabled:opacity-50">{isLoading ? 'Đang gửi yêu cầu...' : 'Gửi liên kết đặt lại mật khẩu'}</button>
        </form>
        <p className="text-center text-sm"><Link to="/login" className="font-bold text-blue-600 hover:underline">Quay lại đăng nhập</Link></p>
      </section>
    </div>
  );
};

export default ForgotPasswordPage;
