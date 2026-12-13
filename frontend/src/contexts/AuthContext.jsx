import { createContext, useContext, useEffect, useState } from 'react';
import { io } from 'socket.io-client';
import api, {
  getAccessToken,
  setAccessToken,
  setHandlers,
  renew,
  socketOrigin,
} from '../services/axiosClient';
const AuthContext = createContext(null);
export const useAuth = () => useContext(AuthContext);
export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [isLoading, setLoading] = useState(true);
  const [socket, setSocket] = useState();
  const [unread, setUnread] = useState(0);
  const [favoriteIds, setFavorites] = useState([]);
  const [revision, refresh] = useState(0);
  const [notice, setNotice] = useState('');
  const flash = (text) => setNotice({ text });
  useEffect(() => {
    if (notice) {
      const timer = setTimeout(() => setNotice(''), 3600);
      return () => clearTimeout(timer);
    }
  }, [notice]);
  const clear = () => {
    setUser(null);
    setFavorites([]);
    setUnread(0);
  };
  const loadUser = async () => {
    const result = await api.get('/users/me');
    setUser(result.data);
  };
  const login = (account, token) => {
    setAccessToken(token);
    setUser(account);
  };
  const logout = async () => {
    await api.post('/auth/logout');
    setAccessToken(null);
    clear();
  };
  useEffect(() => {
    let live = true;
    setHandlers(clear);
    renew()
      .then(() => {
        if (live) return loadUser();
      })
      .catch(() => {})
      .finally(() => {
        if (live) setLoading(false);
      });
    return () => {
      live = false;
    };
  }, []);
  useEffect(() => {
    if (!user) return;
    let active = true;
    const client = io(socketOrigin, { auth: (callback) => callback({ token: getAccessToken() }) });
    setSocket(client);
    const sync = () => {
      api
        .get('/notifications?limit=1')
        .then((result) => {
          if (active) setUnread(result.data.unread);
        })
        .catch(() => {});
      api
        .get('/favorites?compact=1')
        .then((result) => {
          if (active) setFavorites(result.data.map((row) => row.targetId));
        })
        .catch(() => {});
    };
    client.on('connect', sync);
    const retryTimer = setTimeout(() => {
      if (!client.connected) sync();
    }, 3000);
    client.on('notification', (note) => {
      setUnread((count) => count + 1);
      refresh((count) => count + 1);
      flash(note.content);
    });
    const reconnect = () => {
      if (active && getAccessToken())
        renew()
          .then(() => {
            if (active) client.connect();
          })
          .catch(() => {});
    };
    client.on('disconnect', (reason) => {
      if (reason === 'io server disconnect') reconnect();
    });
    client.on('connect_error', (error) => {
      if (error.message === 'UNAUTHORIZED') reconnect();
    });
    return () => {
      active = false;
      clearTimeout(retryTimer);
      client.removeAllListeners();
      client.disconnect();
      setSocket(null);
    };
  }, [user?.id]);
  return (
    <AuthContext.Provider
      value={{
        user,
        isLoading,
        isAuthenticated: !!user,
        loadUser,
        login,
        logout,
        unread,
        setUnread,
        revision,
        socket,
        favoriteIds,
        setFavorites,
        flash,
      }}
    >
      {children}
      <div role="status" className={notice ? 'toast' : ''}>
        {notice?.text}
      </div>
    </AuthContext.Provider>
  );
}
