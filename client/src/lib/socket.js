import { io } from 'socket.io-client';
import { api } from './api';

let socket = null;

// One socket per tab. It authenticates with a 2-minute token fetched over the cookie session.
export async function getSocket() {
  if (socket?.connected || socket?.active) return socket;
  socket = io(import.meta.env.VITE_SOCKET_URL || undefined, {
    withCredentials: true,
    transports: ['websocket', 'polling'],
    auth: async (cb) => {
      try {
        const { data } = await api.get('/auth/socket-token');
        cb({ token: data.token });
      } catch {
        cb({ token: null });
      }
    },
  });
  return socket;
}

export function closeSocket() {
  socket?.disconnect();
  socket = null;
}
