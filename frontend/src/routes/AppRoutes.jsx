import { lazy, Suspense } from 'react';
import { Routes, Route, Navigate, Outlet } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContext';
import MainLayout from '../components/layout/MainLayout';
import HomePage from '../pages/home/HomePage';
import { Catalog, Detail } from '../pages/Catalog';
import { Account, Terms } from '../pages/auth/Account';
import DashboardPage from '../pages/dashboard/DashboardPage';
import Payments from '../pages/dashboard/Payments';
import { Profile, Settings } from '../pages/dashboard/Profile';
import { Posts, ManagePost, PostEditor } from '../pages/dashboard/Posts';
import {
  Classes,
  ClassDetail,
  Messages,
  Favorites,
  Notifications,
} from '../pages/dashboard/Interactions';
import UnauthorizedPage from '../pages/errors/UnauthorizedPage';
import NotFoundPage from '../pages/errors/NotFoundPage';
import ProtectedRoute from './ProtectedRoute';
import RoleRoute from './RoleRoute';
const adminPage = (name) =>
  lazy(() => import('../pages/dashboard/Admin').then((module) => ({ default: module[name] })));
const Stats = adminPage('Stats'),
  Admin = adminPage('Admin'),
  Verification = adminPage('Verification');
const allow = (...roles) => (
  <RoleRoute allowedRoles={roles}>
    <Outlet />
  </RoleRoute>
);
export default function AppRoutes() {
  const { user } = useAuth();
  const start =
    user?.role === 'admin'
      ? 'stats'
      : !user?.fullName
        ? 'profile'
        : user?.role === 'tutor'
          ? 'applications'
          : 'posts';
  return (
    <Suspense fallback={<p className="empty">Đang tải…</p>}>
      <Routes>
        <Route path="/" element={<MainLayout />}>
          <Route index element={<HomePage />} />
          {['login', 'register', 'forgot-password', 'verify-otp'].map((mode) => (
            <Route key={mode} path={mode} element={<Account mode={mode} />} />
          ))}
          <Route path="terms" element={<Terms />} />
          {['tutors', 'center-jobs', 'class-requests'].map((path) => (
            <Route key={path} path={path}>
              <Route index element={<Catalog route={path} />} />
              <Route path=":id" element={<Detail route={path} />} />
            </Route>
          ))}
          <Route
            path="dashboard"
            element={
              <ProtectedRoute>
                <DashboardPage />
              </ProtectedRoute>
            }
          >
            <Route index element={<Navigate to={start} replace />} />
            <Route path="notifications" element={<Notifications />} />
            <Route path="settings" element={<Settings />} />
            <Route element={allow('admin', 'tutor')}>
              <Route path="payments" element={<Payments />} />
            </Route>
            <Route element={allow('student', 'center', 'tutor')}>
              <Route path="profile" element={<Profile />} />
              <Route path="classes" element={<Classes />} />
              <Route path="classes/:id" element={<ClassDetail />} />
              <Route path="messages/:id?" element={<Messages />} />
              <Route path="favorites" element={<Favorites />} />
            </Route>
            <Route element={allow('student', 'center')}>
              <Route path="posts" element={<Posts />} />
              <Route path="posts/new" element={<PostEditor />} />
              <Route path="posts/edit/:id" element={<PostEditor />} />
              <Route path="posts/:type/:id" element={<ManagePost />} />
            </Route>
            <Route element={allow('tutor')}>
              <Route path="applications" element={<Classes applications />} />
            </Route>
            <Route element={allow('admin')}>
              <Route path="stats" element={<Stats />} />
              <Route path="admin/verifications/:id" element={<Verification />} />
              {['users', 'verifications', 'posts', 'reports', 'subjects', 'audit-logs'].map((name) => (
                <Route path={'admin/' + name} key={name} element={<Admin name={name} />} />
              ))}
            </Route>
          </Route>
          <Route path="unauthorized" element={<UnauthorizedPage />} />
          <Route path="*" element={<NotFoundPage />} />
        </Route>
      </Routes>
    </Suspense>
  );
}
