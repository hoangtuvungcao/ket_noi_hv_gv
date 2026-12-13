const { origin, dataDir } = require('./config');
const path = require('node:path');
const express = require('express');
const app = express();
const { apiRateLimiter } = require('./middlewares/rateLimiter.middleware');
const { notFoundHandler, errorHandler } = require('./middlewares/error.middleware');
const routes = require('./routes');
app.disable('x-powered-by');
if (process.env.TRUST_PROXY === '1') app.set('trust proxy', 1);
app.use(require('helmet')());
app.use(require('cors')({ origin, credentials: true }));
app.use(express.json({ limit: '128kb' }));
app.use(require('cookie-parser')());
app.use(
  '/api/v1/avatars',
  require('helmet').crossOriginResourcePolicy({ policy: 'cross-origin' }),
  express.static(path.join(dataDir, 'avatars'), { maxAge: '7d', index: false, redirect: false }),
);
app.use('/api', apiRateLimiter, (req, res, next) => {
  res.set('Cache-Control', 'no-store');
  if (req.get('origin') && req.get('origin') !== origin)
    return res
      .status(403)
      .json({ success: false, error: { code: 'ORIGIN', message: 'Nguồn truy cập không hợp lệ.' } });
  next();
});
app.use('/api/v1', routes);
app.use('/api', routes, notFoundHandler);
const dist = path.resolve(__dirname, '../../frontend/dist');
if (require('node:fs').existsSync(path.join(dist, 'index.html'))) {
  app.use(express.static(dist));
  app.get('*', (req, res) => res.sendFile(path.join(dist, 'index.html')));
}
app.use(notFoundHandler, errorHandler);
module.exports = app;
