/**
 * định tuyến các api liên quan đến thông tin người dùng (user routes)
 */

const express = require('express');
const router = express.Router();
const userController = require('../controllers/user.controller');
const { verifyToken, checkRole } = require('../middlewares/auth.middleware');
const { avatarUpload } = require('../middlewares/upload.middleware');
const { uploadAvatar } = require('../controllers/file.controller');

// lấy thông tin cá nhân của người dùng hiện tại (US02 - GET /users/me)
router.get('/me', verifyToken, userController.getMe);
router.post('/me/avatar', verifyToken, checkRole('student', 'tutor'), avatarUpload.single('file'), uploadAvatar);

module.exports = router;

