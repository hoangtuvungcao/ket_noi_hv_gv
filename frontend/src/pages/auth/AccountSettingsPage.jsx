import React, { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { authService } from '../../services/auth.service';
import { clearAuthSession } from '../../services/axiosClient';
import { AlertCircle, LockKeyhole, LogOut } from 'lucide-react';

const AccountSettingsPage = () => {
  const navigate = useNavigate();
  const [oldPassword, setOldPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');

  const finishSession = (message) => {
    clearAuthSession();
    navigate('/login', { replace: true, state: { message } });
  };

  const handleChangePassword = async (event) => {
    event.preventDefault();
    setError('');
    if (newPassword !== confirmPassword) {
      setError('Mật khẩu xác nhận không trùng khớp.');
      return;
    }
    if (newPassword === oldPassword) {
      setError('Mật khẩu mới phải khác mật khẩu hiện tại.');
      return;
    }
    if (new TextEncoder().encode(newPassword).length > 72) {
      setError('Mật khẩu tối đa 72 byte; ký tự có dấu và biểu tượng có thể chiếm nhiều byte.');
      return;
    }
    setBusy('password');
    try {
      await authService.changePassword({ oldPassword, newPassword });
      finishSession('Đổi mật khẩu thành công. Vui lòng đăng nhập lại bằng mật khẩu mới.');
    } catch (err) {
      const details = Array.isArray(err.error?.details) ? err.error.details.map((detail) => detail.message).join(' ') : '';
      setError(details || err.error?.message || 'Không thể đổi mật khẩu lúc này.');
    } finally {
      setBusy('');
    }
  };

  const handleLogoutAll = async () => {
    setError('');
    setBusy('sessions');
    try {
      await authService.logoutAll();
      finishSession('Đã đăng xuất tài khoản trên tất cả thiết bị.');
    } catch (err) {
      setError(err.error?.message || 'Không thể kết thúc các phiên đăng nhập lúc này.');
    } finally {
      setBusy('');
    }
  };

  return (
    <div className="mx-auto max-w-2xl space-y-6 px-4 py-10">
      <Link to="/dashboard" className="text-sm font-bold text-blue-600 hover:underline">← Bảng điều khiển</Link>
      <h1 className="text-3xl font-extrabold text-slate-900">Cài đặt tài khoản</h1>
      {error && <p role="alert" className="flex gap-2 rounded-xl bg-rose-50 p-4 text-sm text-rose-700"><AlertCircle className="h-5 w-5 shrink-0" />{error}</p>}
      <section className="space-y-5 rounded-3xl border border-slate-200 bg-white p-6 sm:p-8">
        <h2 className="flex items-center gap-2 text-xl font-bold"><LockKeyhole className="h-5 w-5 text-blue-600" />Đổi mật khẩu</h2>
        <p className="text-sm text-slate-600">Đổi mật khẩu sẽ kết thúc các phiên đăng nhập trên tất cả thiết bị, bao gồm thiết bị hiện tại.</p>
        <form onSubmit={handleChangePassword} className="space-y-5">
          <div><label htmlFor="old-password" className="mb-2 block text-sm font-bold">Mật khẩu hiện tại</label><input id="old-password" type="password" autoComplete="current-password" required value={oldPassword} onChange={(event) => setOldPassword(event.target.value)} className="w-full rounded-xl border border-slate-200 px-4 py-3 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-100" /></div>
          <div><label htmlFor="new-password" className="mb-2 block text-sm font-bold">Mật khẩu mới (ít nhất 8 ký tự)</label><input id="new-password" type="password" autoComplete="new-password" minLength={8} maxLength={72} required value={newPassword} onChange={(event) => setNewPassword(event.target.value)} className="w-full rounded-xl border border-slate-200 px-4 py-3 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-100" /></div>
          <div><label htmlFor="confirm-password" className="mb-2 block text-sm font-bold">Nhập lại mật khẩu mới</label><input id="confirm-password" type="password" autoComplete="new-password" minLength={8} maxLength={72} required value={confirmPassword} onChange={(event) => setConfirmPassword(event.target.value)} className="w-full rounded-xl border border-slate-200 px-4 py-3 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-100" /></div>
          <button disabled={!!busy} className="rounded-xl bg-blue-600 px-5 py-3 font-bold text-white hover:bg-blue-700 disabled:opacity-50">{busy === 'password' ? 'Đang cập nhật...' : 'Đổi mật khẩu'}</button>
        </form>
      </section>
      <section className="space-y-4 rounded-3xl border border-slate-200 bg-white p-6 sm:p-8">
        <h2 className="flex items-center gap-2 text-xl font-bold"><LogOut className="h-5 w-5 text-rose-600" />Phiên đăng nhập</h2>
        <p className="text-sm text-slate-600">Kết thúc các phiên đang hoạt động nếu bạn đã đăng nhập trên thiết bị dùng chung.</p>
        <button type="button" disabled={!!busy} onClick={handleLogoutAll} className="rounded-xl border border-rose-200 bg-rose-50 px-5 py-3 font-bold text-rose-700 hover:bg-rose-100 disabled:opacity-50">{busy === 'sessions' ? 'Đang đăng xuất...' : 'Đăng xuất tất cả thiết bị'}</button>
      </section>
    </div>
  );
};

export default AccountSettingsPage;
