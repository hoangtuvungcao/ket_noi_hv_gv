// Explicit, idempotent setup command; never seeds the database at server startup.
require('dotenv').config();
const mongoose = require('mongoose');
const { Subject } = require('../src/models');
async function main() {
  if (!process.env.DB_URI) throw new Error('Cần cấu hình DB_URI.');
  try {
    await mongoose.connect(process.env.DB_URI);
    const entries = [
      ['Toán', 'Tiểu học'], ['Toán', 'THCS'], ['Toán', 'THPT'],
      ['Ngữ văn', 'THCS'], ['Ngữ văn', 'THPT'], ['Tiếng Anh', 'Tiểu học'],
      ['Tiếng Anh', 'THCS'], ['Tiếng Anh', 'THPT'], ['Tiếng Anh', 'Giao tiếp'],
      ['Vật lý', 'THPT'], ['Hóa học', 'THPT'], ['Sinh học', 'THPT'], ['Tin học', 'Khác'],
    ];
    for (const [name, level] of entries) await Subject.updateOne({ name, level }, { $setOnInsert: { name, level } }, { upsert: true });
    console.log('Đã khởi tạo danh mục môn học; giữ nguyên dữ liệu hiện có.');
  } finally { await mongoose.disconnect(); }
}
main().catch((error) => { console.error(error.message); process.exitCode = 1; });
