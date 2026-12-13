import { useState, useEffect } from 'react';
import { Link, NavLink, Outlet, useLocation } from 'react-router-dom';
import { Bell, Menu, X, ArrowUpRight } from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { Avatar } from '../ui';
import logo from '../../assets/logo-icon.png';
export const Brand = () => (
  <Link className="brand" to="/">
    <img src={logo} width="42" height="42" alt="" />
    Gia Sư <strong>Việt</strong>
  </Link>
);
export default function MainLayout() {
  const { user, unread } = useAuth();
  const [open, setOpen] = useState(false);
  const location = useLocation();
  useEffect(() => {
    setOpen(false);
    if (location.hash) document.getElementById(location.hash.slice(1))?.scrollIntoView();
    else window.scrollTo(0, 0);
  }, [location.pathname, location.hash]);
  const links = [
    ['/', 'Trang chủ'],
    ['/tutors', 'Tìm gia sư'],
    ['/class-requests', 'Tìm lớp dạy'],
    ['/center-jobs', 'Việc tại trung tâm'],
  ];
  return (
    <>
      <header className="mast">
        <div className="wrap navrow">
          <Brand />
          <nav aria-label="Điều hướng chính" className={open ? 'menu expanded' : 'menu'}>
            {links.map(([url, label]) => (
              <NavLink key={url} to={url} onClick={() => setOpen(false)}>
                {label}
              </NavLink>
            ))}
            {!user && (
              <Link className="mobile-login" to="/login">
                Đăng nhập
              </Link>
            )}
          </nav>
          <div className="row account">
            {user ? (
              <>
                <Link
                  aria-label={`Thông báo: ${unread} chưa đọc`}
                  to="/dashboard/notifications"
                  className="icon bell"
                >
                  <Bell />
                  {unread > 0 && <sup>{unread}</sup>}
                </Link>
                <Link className="row" aria-label="Quản lý tài khoản" to="/dashboard">
                  <Avatar person={user} size={38} />
                  <span>Tài khoản</span>
                </Link>
              </>
            ) : (
              <>
                <Link to="/login" className="sign-in">
                  Đăng nhập
                </Link>
                <Link className="btn" to="/register">
                  Đăng ký
                  <ArrowUpRight />
                </Link>
              </>
            )}
            <button
              aria-label="Menu"
              aria-expanded={open}
              className="icon menu-button"
              onClick={() => setOpen(!open)}
            >
              {open ? <X /> : <Menu />}
            </button>
          </div>
        </div>
      </header>
      <main key={location.pathname}>
        <Outlet />
      </main>
      <footer>
        <div className="wrap row between">
          <Brand />
          <div className="row">
            <Link to="/#huong-dan">Cách hoạt động</Link>
            <Link to="/terms">Điều khoản & quyền riêng tư</Link>
          </div>
          <span>© {new Date().getFullYear()} Gia Sư Việt</span>
        </div>
      </footer>
    </>
  );
}
