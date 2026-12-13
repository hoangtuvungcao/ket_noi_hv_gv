const router = require('express').Router();
const { guard, endpoint, assert } = require('../utils/http');
router.get(
  '/health',
  endpoint(() => {
    assert(require('mongoose').connection.readyState === 1, 'Chưa kết nối cơ sở dữ liệu.', 503);
    return { status: 'ok' };
  }),
);
router.use('/auth', require('./auth.routes'));
router.use('/users', require('./user.routes'));
router.use(require('./profiles'));
router.use(require('./catalog'));
router.use(require('./classes').router);
router.use(require('./interaction'));
router.use(require('./payments').router);
router.use('/admin', ...guard('admin'), require('./admin'));
module.exports = router;
