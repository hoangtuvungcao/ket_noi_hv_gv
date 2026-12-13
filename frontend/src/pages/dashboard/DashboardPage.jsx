import { NavLink, Outlet, useNavigate } from 'react-router-dom';
import {
  UserRound,
  FileText,
  BookOpen,
  Send,
  Settings,
  LogOut,
  MessagesSquare,
  Heart,
  ShieldCheck,
  Users,
  Flag,
  Library,
  ChartColumn,
  History,
  Bell,
  Receipt,
} from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { Avatar, roles, useAction, ErrorBox } from '../../components/ui';
export default function DashboardPage() {
  const { user, logout } = useAuth(),
    navigate = useNavigate(),
    action = useAction();
  const links =
    user.role === 'admin'
      ? [
          ['stats', 'Thống kê', ChartColumn],
          ['admin/verifications', 'Duyệt hồ sơ', ShieldCheck],
          ['admin/posts', 'Duyệt tin đăng', FileText],
          ['admin/users', 'Người dùng', Users],
          ['admin/reports', 'Báo cáo vi phạm', Flag],
          ['admin/subjects', 'Môn học', Library],
          ...(user.superAdmin ? [['admin/audit-logs', 'Nhật ký', History]] : []),
        ]
      : [
          ['profile', 'Hồ sơ của tôi', UserRound],
          user.role === 'tutor'
            ? ['applications', 'Đơn ứng tuyển', Send]
            : ['posts', 'Tin của tôi', FileText],
          ['classes', 'Lớp của tôi', BookOpen],
          ['messages', 'Tin nhắn', MessagesSquare],
          ['favorites', 'Đã lưu', Heart],
        ];
  if (['admin', 'tutor'].includes(user.role)) links.push(['payments', 'Phí kết nối', Receipt]);
  return (
    <div className="wrap page dashboard">
      <aside className="side panel">
        <div className="row">
          <Avatar person={user} size={44} />
          <div>
            <b>{user.fullName || roles[user.role]}</b>
            <small>{roles[user.role]}</small>
          </div>
        </div>
        <nav aria-label="Tài khoản">
          {[...links, ['notifications', 'Thông báo', Bell], ['settings', 'Cài đặt', Settings]].map(
            ([path, title, Icon]) => (
              <NavLink key={path} to={'/dashboard/' + path}>
                <Icon />
                {title}
              </NavLink>
            ),
          )}
          <button
            disabled={action.busy}
            onClick={() =>
              action.run(async () => {
                await logout();
                navigate('/');
              })
            }
          >
            <LogOut />
            Đăng xuất
          </button>
        </nav>
        <ErrorBox error={action.error} />
      </aside>
      <section className="workspace">
        <Outlet />
      </section>
    </div>
  );
}
