const fs = require('node:fs/promises');
const path = require('node:path');
const crypto = require('node:crypto');
const jwt = require('jsonwebtoken');
const { encryptBuffer, decryptBuffer } = require('./crypto.util');

const privateRoot = () => path.resolve(process.env.PRIVATE_UPLOAD_DIR || path.join(__dirname, '../../private_uploads'));
const avatarRoot = () => path.resolve(process.env.AVATAR_UPLOAD_DIR || path.join(__dirname, '../../public_avatars'));
const storageError = () => Object.assign(new Error('Không tìm thấy file.'), { statusCode: 404, code: 'FILE_NOT_FOUND' });
const filePath = (root, key, pattern) => {
  if (!pattern.test(key)) throw storageError();
  const target = path.resolve(root, key);
  if (path.dirname(target) !== root) throw storageError();
  return target;
};
const privatePattern = /^[a-f0-9-]{36}\.enc$/;
const avatarPattern = /^[a-f0-9-]{36}\.(?:png|jpg)$/;
const savePrivateFile = async (buffer) => {
  const root = privateRoot();
  await fs.mkdir(root, { recursive: true, mode: 0o700 });
  const key = `${crypto.randomUUID()}.enc`;
  await fs.writeFile(filePath(root, key, privatePattern), encryptBuffer(buffer), { flag: 'wx', mode: 0o600 });
  return key;
};
const readPrivateFile = async (key) => {
  try { return decryptBuffer(await fs.readFile(filePath(privateRoot(), key, privatePattern))); }
  catch (error) { if (error.code === 'ENOENT') throw storageError(); throw error; }
};
const removePrivateFile = async (key) => {
  try { await fs.unlink(filePath(privateRoot(), key, privatePattern)); }
  catch (error) { if (error.code !== 'ENOENT') throw error; }
};
const saveAvatar = async (buffer, mimeType) => {
  const root = avatarRoot();
  await fs.mkdir(root, { recursive: true });
  const key = `${crypto.randomUUID()}.${mimeType === 'image/png' ? 'png' : 'jpg'}`;
  await fs.writeFile(filePath(root, key, avatarPattern), buffer, { flag: 'wx', mode: 0o600 });
  return key;
};
const readAvatar = async (key) => {
  try { return await fs.readFile(filePath(avatarRoot(), key, avatarPattern)); }
  catch (error) { if (error.code === 'ENOENT') throw storageError(); throw error; }
};
const removeAvatar = async (key) => {
  try { await fs.unlink(filePath(avatarRoot(), key, avatarPattern)); }
  catch (error) { if (error.code !== 'ENOENT') throw error; }
};
const documentSecret = () => process.env.DOCUMENT_URL_SECRET || process.env.JWT_SECRET || 'jwt_access_secret_key_sprint_1_dev';
const createDocumentLink = (req, document) => {
  const token = jwt.sign({ purpose: 'document-download', documentId: document.id || String(document._id), viewerId: req.user.id, version: req.user.version },
    documentSecret(), { algorithm: 'HS256', expiresIn: '5m' });
  return { url: `/api/v1/documents/${document.id || document._id}/file?token=${token}`, expiresAt: new Date(Date.now() + 300000).toISOString() };
};
module.exports = { savePrivateFile, readPrivateFile, removePrivateFile, saveAvatar, readAvatar, removeAvatar, createDocumentLink, documentSecret };
