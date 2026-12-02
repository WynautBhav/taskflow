import axios from 'axios';

// All requests go to /api (proxied to Express in dev, rewritten to Render on Vercel) with the httpOnly cookie.
export const api = axios.create({ baseURL: import.meta.env.VITE_API_URL || '/api', withCredentials: true, timeout: 20000 });

// Turns any API error into one readable sentence.
export function errorMessage(err, fallback = 'Something went wrong. Try again.') {
  if (err?.code === 'ECONNABORTED') return 'The server took too long to answer. Try again.';
  if (!err?.response) return 'Cannot reach the server. Check your connection.';
  const d = err.response.data;
  return d?.message || d?.error?.message || fallback;
}

// Field errors as a list of { field, message }, whichever shape the server sent.
export function fieldErrors(err) {
  const d = err?.response?.data;
  if (Array.isArray(d?.error?.details)) return d.error.details;
  if (d?.errors && typeof d.errors === 'object') return Object.entries(d.errors).map(([field, message]) => ({ field, message }));
  return [];
}
