import axiosClient from './axiosClient';

const apiBase = import.meta.env?.VITE_API_URL || 'http://localhost:5000/api/v1';

export const resourceUrl = (value) => value ? new URL(value, `${apiBase.replace(/\/$/, '')}/`).toString() : '';

export const profileService = {
  student: () => axiosClient.get('/students/me'),
  saveStudent: (data) => axiosClient.put('/students/me', data),
  tutor: () => axiosClient.get('/tutors/me'),
  saveTutor: (data) => axiosClient.put('/tutors/me', data),
  documents: () => axiosClient.get('/tutors/me/documents'),
  uploadDocument: (file, type, version, onProgress) => {
    const body = new FormData();
    body.append('type', type);
    body.append('version', String(version));
    body.append('file', file);
    return axiosClient.post('/tutors/me/documents', body, {
      headers: { 'Content-Type': undefined },
      onUploadProgress: (event) => onProgress(event.total ? Math.round(event.loaded * 100 / event.total) : 0),
    });
  },
  submit: (version) => axiosClient.post('/tutors/me/submit', { version }),
  queue: (params) => axiosClient.get('/admin/verifications', { params }),
  verification: (userId) => axiosClient.get(`/admin/verifications/${userId}`),
  review: (userId, data) => axiosClient.patch(`/admin/verifications/${userId}`, data),
  uploadAvatar: (file, onProgress) => {
    const body = new FormData();
    body.append('file', file);
    return axiosClient.post('/users/me/avatar', body, {
      headers: { 'Content-Type': undefined },
      onUploadProgress: (event) => onProgress(event.total ? Math.round(event.loaded * 100 / event.total) : 0),
    });
  },
  documentFile: async (documentId, userId) => {
    const path = userId
      ? `/admin/verifications/${userId}/documents/${documentId}/link`
      : `/tutors/me/documents/${documentId}/link`;
    const link = await axiosClient.get(path);
    return axiosClient.get(resourceUrl(link.data.url), { responseType: 'blob' });
  },
};

export const profileError = (error) => error.error?.details?.map((item) => item.message).join(' ') || error.error?.message || 'Không thể hoàn tất thao tác. Vui lòng thử lại.';

export const documentTypes = {
  cccd: 'Căn cước công dân', degree: 'Bằng cấp', student_card: 'Thẻ sinh viên', certificate: 'Chứng chỉ',
};

export const dateLabel = (value) => value ? new Date(value).toLocaleString('vi-VN') : '—';
