import axiosClient from './axiosClient';
export const marketplace = {
  subjects: () => axiosClient.get('/subjects'),
  tutors: (params) => axiosClient.get('/tutors', { params }),
  tutor: (id) => axiosClient.get(`/tutors/${id}`),
  requests: (params) => axiosClient.get('/class-requests', { params }),
  request: (id) => axiosClient.get(`/class-requests/${id}`),
  mine: (params) => axiosClient.get('/class-requests/mine', { params }),
  ownRequest: (id) => axiosClient.get(`/class-requests/mine/${id}`),
  create: (data) => axiosClient.post('/class-requests', data),
  update: (id, data) => axiosClient.put(`/class-requests/${id}`, data),
  remove: (id, version) => axiosClient.delete(`/class-requests/${id}`, { data: { version } }),
  posts: (params) => axiosClient.get('/admin/posts', { params }),
  post: (id) => axiosClient.get(`/admin/posts/request/${id}`),
  review: (id, data) => axiosClient.patch(`/admin/posts/request/${id}`, data),
  saveSubjects: (data) => axiosClient.put('/tutors/me/subjects', data),
  saveAvailability: (data) => axiosClient.put('/tutors/me/availability', data),
};
