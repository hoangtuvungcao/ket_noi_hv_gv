/**
 * cấu hình cây định tuyến (routing tree) của ứng dụng frontend
 * tích hợp bố cục chung (MainLayout), các trang công khai và các trang được bảo vệ
 */

import React from 'react';
import { Routes, Route } from 'react-router-dom';
import MainLayout from '../components/layout/MainLayout';
import HomePage from '../pages/home/HomePage';
import LoginPage from '../pages/auth/LoginPage';
import RegisterPage from '../pages/auth/RegisterPage';
import VerifyOtpPage from '../pages/auth/VerifyOtpPage';
import ForgotPasswordPage from '../pages/auth/ForgotPasswordPage';
import ResetPasswordPage from '../pages/auth/ResetPasswordPage';
import AccountSettingsPage from '../pages/auth/AccountSettingsPage';
import DashboardPage from '../pages/dashboard/DashboardPage';
import ProtectedRoute from './ProtectedRoute';
import NotFoundPage from '../pages/errors/NotFoundPage';
import UnauthorizedPage from '../pages/errors/UnauthorizedPage';
import RoleRoute from './RoleRoute';
import ProfilePage from '../pages/profile/ProfilePage';
import TutorVerificationPage from '../pages/profile/TutorVerificationPage';
import VerificationsPage from '../pages/admin/VerificationsPage';
import VerificationDetailPage from '../pages/admin/VerificationDetailPage';
import SearchPage from '../pages/marketplace/SearchPage';
import RequestFormPage from '../pages/marketplace/RequestFormPage';
import ManageRequestsPage from '../pages/marketplace/ManageRequestsPage';
import DetailPage from '../pages/marketplace/DetailPage';
import TeachingPage from '../pages/marketplace/TeachingPage';

const AppRoutes = () => {
  return (
    <Routes>
      <Route path="/" element={<MainLayout />}>
        {/* Các trang công khai (public routes) */}
        <Route index element={<HomePage />} />
        <Route path="tutors" element={<SearchPage kind="tutors" />} />
        <Route path="tutors/:id" element={<DetailPage kind="tutor" />} />
        <Route path="class-requests" element={<SearchPage kind="requests" />} />
        <Route path="class-requests/:id" element={<DetailPage kind="request" />} />
        <Route path="student/requests" element={<RoleRoute allowedRoles={['student']}><ManageRequestsPage /></RoleRoute>} />
        <Route path="student/requests/new" element={<RoleRoute allowedRoles={['student']}><RequestFormPage /></RoleRoute>} />
        <Route path="student/requests/:id/edit" element={<RoleRoute allowedRoles={['student']}><RequestFormPage /></RoleRoute>} />
        <Route path="tutor/teaching" element={<RoleRoute allowedRoles={['tutor']}><TeachingPage /></RoleRoute>} />
        <Route path="admin/posts" element={<RoleRoute allowedRoles={['admin']}><ManageRequestsPage admin /></RoleRoute>} />
        <Route path="admin/posts/:id" element={<RoleRoute allowedRoles={['admin']}><DetailPage kind="admin" /></RoleRoute>} />
        <Route path="login" element={<LoginPage />} />
        <Route path="register" element={<RegisterPage />} />
        <Route path="verify-otp" element={<VerifyOtpPage />} />
        <Route path="forgot-password" element={<ForgotPasswordPage />} />
        <Route path="reset-password" element={<ResetPasswordPage />} />
        <Route path="settings" element={<ProtectedRoute><AccountSettingsPage /></ProtectedRoute>} />
        <Route path="student/profile" element={<RoleRoute allowedRoles={['student']}><ProfilePage role="student" /></RoleRoute>} />
        <Route path="tutor/profile" element={<RoleRoute allowedRoles={['tutor']}><ProfilePage role="tutor" /></RoleRoute>} />
        <Route path="tutor/verification" element={<RoleRoute allowedRoles={['tutor']}><TutorVerificationPage /></RoleRoute>} />
        <Route path="admin/verifications" element={<RoleRoute allowedRoles={['admin']}><VerificationsPage /></RoleRoute>} />
        <Route path="admin/verifications/:userId" element={<RoleRoute allowedRoles={['admin']}><VerificationDetailPage /></RoleRoute>} />

        {/* Các trang yêu cầu đăng nhập (protected routes) */}
        <Route
          path="dashboard"
          element={
            <ProtectedRoute>
              <DashboardPage />
            </ProtectedRoute>
          }
        />

        {/* Trang thông báo lỗi và không có quyền */}
        <Route path="unauthorized" element={<UnauthorizedPage />} />
        <Route path="*" element={<NotFoundPage />} />
      </Route>
    </Routes>
  );
};

export default AppRoutes;

