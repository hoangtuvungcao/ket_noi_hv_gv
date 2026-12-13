import axios from 'axios';
export const baseURL = (import.meta.env.VITE_API_URL || '/api/v1').replace(/\/$/, '');
export const socketOrigin = new URL(baseURL, window.location.origin).origin;
let token = null,
  refreshing,
  logoutHandler,
  tokenHandler;
let generation = 0;
export function setAccessToken(value) {
  generation++;
  token = value;
  tokenHandler?.(value);
}
export const setHandlers = (logout, change) => {
  logoutHandler = logout;
  tokenHandler = change;
};
export const getAccessToken = () => token;
export function renew() {
  if (!refreshing) {
    const previous = generation;
    refreshing = axios
      .post(baseURL + '/auth/refresh', {}, { withCredentials: true, timeout: 12000 })
      .then((response) => {
        if (previous === generation) setAccessToken(response.data.data.accessToken);
        return token;
      })
      .catch((error) => {
        if (previous === generation) {
          setAccessToken(null);
          logoutHandler?.();
        }
        throw error;
      })
      .finally(() => {
        refreshing = null;
      });
  }
  return refreshing;
}
const api = axios.create({ baseURL, withCredentials: true, timeout: 20000 });
api.interceptors.request.use((config) => {
  if (token) config.headers.Authorization = `Bearer ${token}`;
  return config;
});
api.interceptors.response.use(
  (response) => response.data,
  async (error) => {
    const config = error.config;
    if (
      error.response?.status === 401 &&
      token &&
      config &&
      !config._retry &&
      !config.url.startsWith('/auth/')
    ) {
      config._retry = true;
      await renew();
      return api(config);
    }
    throw error.response?.data || error;
  },
);
export default api;
