const express = require('express');
const { verifyToken, checkRole } = require('../middlewares/auth.middleware');
const validate = require('../middlewares/profileValidation.middleware');
const { documentUpload } = require('../middlewares/upload.middleware');
const profiles = require('../controllers/profile.controller');
const verifications = require('../controllers/verification.controller');

const studentRoutes = express.Router();
studentRoutes.use(verifyToken, checkRole('student'));
studentRoutes.get('/me', profiles.getStudent);
studentRoutes.put('/me', validate.student, profiles.updateStudent);

const tutorRoutes = express.Router();
tutorRoutes.use(verifyToken, checkRole('tutor'));
tutorRoutes.get('/me', profiles.getTutor);
tutorRoutes.put('/me', validate.tutor, profiles.updateTutor);
tutorRoutes.get('/me/documents', profiles.getDocuments);
tutorRoutes.post('/me/documents', documentUpload.single('file'), validate.upload, profiles.uploadDocument);
tutorRoutes.get('/me/documents/:id/link', validate.objectId('id'), profiles.documentLink);
tutorRoutes.post('/me/submit', validate.submit, profiles.submit);

const adminRoutes = express.Router();
adminRoutes.use(verifyToken, checkRole('admin'));
adminRoutes.get('/verifications', validate.list, verifications.list);
adminRoutes.get('/verifications/:userId', validate.objectId('userId'), verifications.detail);
adminRoutes.get('/verifications/:userId/documents/:id/link', validate.objectId('userId', 'id'), verifications.documentLink);
adminRoutes.patch('/verifications/:userId', validate.objectId('userId'), validate.review, verifications.review);

module.exports = { studentRoutes, tutorRoutes, adminRoutes };
