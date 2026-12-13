const { randomBytes } = require('node:crypto');
const fs = require('node:fs');
const env = fs
  .readFileSync('.env.example', 'utf8')
  .replace(
    /^(JWT_SECRET|JWT_REFRESH_SECRET|ENCRYPTION_KEY)=$/gm,
    (_, name) => `${name}=${randomBytes(name === 'ENCRYPTION_KEY' ? 16 : 32).toString('hex')}`,
  );
fs.writeFileSync('.env', env, { flag: 'wx', mode: 0o600 });
console.log('Đã tạo .env. Cập nhật DB_URI trước khi khởi động.');
