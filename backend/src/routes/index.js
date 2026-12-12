/**
 * điểm tập trung toàn bộ các tuyến đường (routes) của api phiên bản 1 (v1)
 * địa chỉ cơ sở: /api/v1/... theo chuẩn thiết kế mục 2.3 và 3.1
 */

const express = require('express');
const router = express.Router();
const authRoutes = require('./auth.routes');
const userRoutes = require('./user.routes');
const ApiResponse = require('../utils/response.util');
const { verifyToken } = require('../middlewares/auth.middleware');
const { streamScopedDocument, getAvatar } = require('../controllers/file.controller');
const { studentRoutes, tutorRoutes, adminRoutes } = require('./profile.routes');

// kiểm tra trạng thái hoạt động của máy chủ (health check)
router.get('/health', (req, res) => {
  return ApiResponse.success(res, 'máy chủ backend đang hoạt động ổn định', {
    uptime: process.uptime(),
    timestamp: new Date().toISOString(),
    service: 'tutor-student-platform-backend',
    version: '1.0.0',
  });
});

// phân hệ xác thực tài khoản
router.use('/auth', authRoutes);

// phân hệ người dùng
router.use('/users', userRoutes);
router.use('/students', studentRoutes);
router.use(require('./marketplace.routes'));
router.use('/tutors', tutorRoutes);
router.use('/admin', adminRoutes);
router.get('/documents/:id/file', verifyToken, streamScopedDocument);
router.get('/avatars/:key', getAvatar);

// các phân hệ tiếp theo cho sprint 5 - 7 sẽ được mount tại đây:
// router.use('/applications', applicationRoutes); // sprint 5
// router.use('/matches', matchRoutes); // sprint 5
// router.use('/reviews', reviewRoutes); // sprint 6
// router.use('/conversations', conversationRoutes); // sprint 6
// router.use('/notifications', notificationRoutes); // sprint 6
// router.use('/reports', reportRoutes); // sprint 6

module.exports = router;

