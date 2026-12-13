const { connect } = require('./src/config');
const mongoose = require('mongoose');
const app = require('./src/app');
const server = require('node:http').createServer(app);
const io = require('./src/services/chat').sockets(server, app);
connect()
  .then(() =>
    server.listen(Number(process.env.PORT) || 5000, process.env.HOST || '127.0.0.1', () =>
      console.log(`Gia Sư Việt · ${server.address().port}`),
    ),
  )
  .catch((error) => {
    console.error(
      'Không khởi động được máy chủ:',
      error.name,
      error.name === 'Error' ? error.message : 'Kiểm tra DB_URI và MongoDB.',
    );
    process.exit(1);
  });
async function close() {
  io.close();
  server.close();
  await mongoose.disconnect();
}
process.once('SIGTERM', close);
process.once('SIGINT', close);
