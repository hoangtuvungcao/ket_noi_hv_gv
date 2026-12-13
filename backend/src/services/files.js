const fs = require('node:fs/promises');
const path = require('node:path');
const crypto = require('node:crypto');
const sharp = require('sharp');
const multer = require('multer');
const jwt = require('jsonwebtoken');
const { dataDir } = require('../config');
const { assert } = require('../utils/http');
const bucket = process.env.PRIVATE_S3_BUCKET;
let storage;
function privateStorage() {
  if (!storage) {
    const { S3Client, PutObjectCommand, GetObjectCommand } = require('@aws-sdk/client-s3');
    storage = {
      client: new S3Client({ region: process.env.AWS_REGION }),
      PutObjectCommand,
      GetObjectCommand,
    };
  }
  return storage;
}
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024, files: 1, fields: 3 },
}).single('file');
const types = { 'image/png': 'png', 'image/jpeg': 'jpeg', 'image/webp': 'webp' };
async function store(file, avatar = false) {
  assert(file, 'Hãy chọn tệp.', 400);
  let bytes = file.buffer;
  const pdf = !avatar && file.mimetype === 'application/pdf';
  if (pdf) {
    assert(
      bytes.subarray(0, 5).toString() === '%PDF-' && bytes.subarray(-1024).includes('%%EOF'),
      'PDF không hợp lệ.',
      400,
    );
  } else {
    assert(Object.hasOwn(types, file.mimetype), 'Chỉ nhận JPG, PNG, WebP hoặc tài liệu PDF.', 400);
    try {
      const image = sharp(bytes, { limitInputPixels: 24000000 });
      if ((await image.metadata()).format !== types[file.mimetype]) throw Error();
      bytes = await image
        .rotate()
        .resize(avatar ? 512 : 2400, avatar ? 512 : 2400, {
          fit: avatar ? 'cover' : 'inside',
          withoutEnlargement: true,
        })
        .webp({ quality: 88 })
        .toBuffer();
    } catch {
      assert(false, 'Ảnh hỏng hoặc quá lớn.', 400);
    }
  }
  const key = crypto.randomUUID() + (pdf ? '.pdf' : '.webp');
  const mime = pdf ? 'application/pdf' : 'image/webp';
  if (!avatar && bucket) {
    const { client, PutObjectCommand } = privateStorage();
    await client.send(
      new PutObjectCommand({
        Bucket: bucket,
        Key: key,
        Body: bytes,
        ContentType: mime,
        ServerSideEncryption: 'AES256',
      }),
    );
  } else {
    const dir = path.join(dataDir, avatar ? 'avatars' : 'private');
    await fs.mkdir(dir, { recursive: true, mode: 0o700 });
    await fs.writeFile(path.join(dir, key), bytes, { flag: 'wx', mode: 0o600 });
  }
  return { key, mime };
}
function signedURL(id, user) {
  const token = jwt.sign(
    { id, viewer: user.id, version: user.session_version },
    process.env.JWT_SECRET,
    { expiresIn: '5m', audience: 'document' },
  );
  return `/documents/${id}?ticket=${token}`;
}
async function download(res, key) {
  assert(/^[\da-f-]{36}\.(pdf|webp)$/.test(key));
  res.set('Cache-Control', 'no-store');
  res.set('Content-Security-Policy', "default-src 'none'; sandbox");
  if (bucket) {
    const { client, GetObjectCommand } = privateStorage();
    const object = await client.send(new GetObjectCommand({ Bucket: bucket, Key: key }));
    res.attachment('tai-lieu' + path.extname(key));
    return require('node:stream/promises').pipeline(object.Body, res);
  }
  return new Promise((resolve, reject) =>
    res.download(path.join(dataDir, 'private', key), 'tai-lieu' + path.extname(key), (error) =>
      error ? reject(error) : resolve(),
    ),
  );
}
module.exports = { upload, store, signedURL, download };
