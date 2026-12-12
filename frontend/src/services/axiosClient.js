import axios from 'axios';

const API_BASE_URL = import.meta.env?.VITE_API_URL || 'http://localhost:5000/api/v1';
let memoryAccessToken = null;
let sessionVersion = 0;
let logoutCallback = null;
let refreshPromise = null;

export const setAccessToken = (token) => {
  memoryAccessToken = token;
  sessionVersion += 1;
  refreshPromise = null;
};

export const getAccessToken = () => memoryAccessToken;
export const setLogoutHandler = (callback) => { logoutCallback = callback; };

export const clearAuthSession = () => {
  setAccessToken(null);
  logoutCallback?.();
};

const normalizeError = (error) => error.response?.data || (error.error ? error : {
  success: false,
  error: {
    code: error.response ? 'UNKNOWN_ERROR' : 'NETWORK_ERROR',
    message: error.response
      ? 'Đã có lỗi xảy ra từ máy chủ, vui lòng thử lại.'
      : 'Không thể kết nối tới máy chủ, vui lòng kiểm tra kết nối mạng.',
  },
});

// Cả khôi phục phiên và các request đồng thời đều dùng chung một lần refresh.
export const refreshAccessToken = () => {
  if (refreshPromise) return refreshPromise;
  const version = sessionVersion;
  const pending = axios.post(`${API_BASE_URL}/auth/refresh`, {}, { withCredentials: true })
    .then((response) => {
      const token = response.data?.data?.accessToken;
      if (!token) throw { error: { code: 'INVALID_REFRESH_RESPONSE', message: 'Phiên đăng nhập không hợp lệ.' } };
      // Không cho một phản hồi cũ khôi phục phiên sau khi người dùng đã đăng xuất.
      if (version !== sessionVersion) {
        throw { error: { code: 'SESSION_CHANGED', message: 'Phiên đăng nhập đã kết thúc.' } };
      }
      memoryAccessToken = token;
      return token;
    })
    .catch((error) => {
      if (version === sessionVersion) clearAuthSession();
      throw normalizeError(error);
    })
    .finally(() => {
      if (refreshPromise === pending) refreshPromise = null;
    });
  refreshPromise = pending;
  return pending;
};

const axiosClient = axios.create({
  baseURL: API_BASE_URL,
  withCredentials: true,
  headers: { 'Content-Type': 'application/json' },
});

axiosClient.interceptors.request.use((config) => {
  config._sessionVersion = sessionVersion;
  if (memoryAccessToken) config.headers.Authorization = `Bearer ${memoryAccessToken}`;
  else delete config.headers.Authorization;
  return config;
});

axiosClient.interceptors.response.use(
  (response) => response.data,
  async (error) => {
    // API xem giấy tờ dùng Blob; lỗi JSON vẫn cần được hiển thị như các API khác.
    if (typeof Blob !== 'undefined' && error.response?.data instanceof Blob
      && error.response.data.type.includes('application/json')) {
      try { error.response.data = JSON.parse(await error.response.data.text()); } catch { /* dùng thông báo chung */ }
    }
    const request = error.config;
    const path = request?.url?.split('?')[0] || '';
    const publicAuth = path.includes('/auth/') && !['/auth/change-password', '/auth/logout-all'].includes(path);

    if (error.response?.status === 401 && request && !publicAuth && request._sessionVersion !== sessionVersion) {
      return Promise.reject({ success: false, error: { code: 'SESSION_CHANGED', message: 'Phiên đăng nhập đã thay đổi.' } });
    }

    if (error.response?.status === 401 && request && !publicAuth && !request._retry) {
      request._retry = true;
      try {
        // Một request cũ có thể trả 401 sau khi request khác đã refresh xong.
        const sentToken = request.headers?.Authorization;
        const token = memoryAccessToken && sentToken !== `Bearer ${memoryAccessToken}`
          ? memoryAccessToken
          : await refreshAccessToken();
        if (request._sessionVersion !== sessionVersion) {
          throw { error: { code: 'SESSION_CHANGED', message: 'Phiên đăng nhập đã thay đổi.' } };
        }
        request.headers.Authorization = `Bearer ${token}`;
        return axiosClient(request);
      } catch (refreshError) {
        return Promise.reject(normalizeError(refreshError));
      }
    }

    if (error.response?.status === 401 && request?._retry && !publicAuth) clearAuthSession();
    return Promise.reject(normalizeError(error));
  }
);

export default axiosClient;
