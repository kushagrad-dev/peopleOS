import axios from 'axios';

export type User = {
  enrollMfa?: boolean;
  id: string;
  tenantId: string;
  fullName: string;
  email: string;
  role: string;
  status: string;
};

type Session = { accessToken: string; user: User };
const baseURL = import.meta.env.VITE_API_BASE_URL || 'http://localhost:3000/api';
const authApi = axios.create({ baseURL, timeout:20000, withCredentials: true });
const api = axios.create({ baseURL, timeout:30000 });
let accessToken: string | null = null;
let identity: string | null = null;
let sessionVersion = 0;
let refreshPromise: Promise<Session> | null = null;
let loggingOut = false;
const listeners = new Set<(user: User | null) => void>();
const channel = typeof BroadcastChannel === 'undefined' ? null : new BroadcastChannel('peopleos-session');

// Serialize cookie rotation across tabs in browsers supporting Web Locks.
function withSessionLock<T>(action: () => Promise<T>): Promise<T> {
  return navigator.locks ? navigator.locks.request('peopleos-session', action) : action();
}

channel?.addEventListener('message', (event) => {
  if (event.data === 'changed') setSession(null);
  if (event.data === 'activity' && accessToken) window.dispatchEvent(new Event('peopleos:activity'));
});

function active() {
  window.dispatchEvent(new Event('peopleos:activity'));
  channel?.postMessage('activity');
}

export function expireSession() {
  if (!accessToken) return;
  setSession(null);
  window.dispatchEvent(new Event('peopleos:expired'));
}

function setSession(session: Session | null) {
  const nextIdentity = session ? session.user.tenantId + ':' + session.user.id : null;
  if (nextIdentity !== identity) sessionVersion++;
  identity = nextIdentity;
  accessToken = session?.accessToken ?? null;
  if(session) active();
  listeners.forEach((listener) => listener(session?.user ?? null));
}

export function subscribeSession(listener: (user: User | null) => void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

export async function signIn(credentials: { tenantId: string; email: string; password: string; code?: string }) {
  await withSessionLock(async () => {
    const { data } = await authApi.post<Session>('/auth/login', credentials);
    setSession(data);
    channel?.postMessage('changed');
  });
}

export function refreshSession() {
  if (!refreshPromise) {
    refreshPromise = withSessionLock(async () => {
      const { data } = await authApi.post<Session>('/auth/refresh');
      setSession(data);
      return data;
    }).catch((error: unknown) => {
      setSession(null);
      throw error;
    }).finally(() => { refreshPromise = null; });
  }
  return refreshPromise;
}

export async function signOut() {
  loggingOut = true;
  try {
    await refreshPromise?.catch(() => undefined);
    await withSessionLock(async () => {
      await authApi.post('/auth/logout');
      setSession(null);
      channel?.postMessage('changed');
    });
  } finally {
    loggingOut = false;
  }
}

api.interceptors.request.use((config) => {
  const versioned = config as typeof config & { sessionVersion?: number };
  versioned.sessionVersion ??= sessionVersion;
  if (accessToken) config.headers.Authorization = `Bearer ${accessToken}`;
  return config;
});

api.interceptors.response.use(response => {
  if (accessToken && response.config.headers.Authorization === 'Bearer '+accessToken) active();
  return response;
}, async (error: unknown) => {
  if (axios.isAxiosError(error) && error.config && !axios.isCancel(error) && navigator.onLine &&
    error.config.method==='get' && (!error.response || [502,503,504].includes(error.response.status))) {
    const request=error.config as typeof error.config & { networkRetry?:boolean; sessionVersion?:number };
    if (!request.networkRetry && request.sessionVersion===sessionVersion) {
      request.networkRetry=true;
      await new Promise(resolve=>setTimeout(resolve,600));
      if (!request.signal?.aborted && request.sessionVersion===sessionVersion && !loggingOut) return api(request);
    }
  }
  if (!axios.isAxiosError(error) || error.response?.status !== 401 ||
      !error.config || !accessToken || loggingOut) throw error;

  const config = error.config as typeof error.config & { sessionRetried?: boolean; sessionVersion?: number };
  if (config.sessionRetried || config.sessionVersion !== sessionVersion) throw error;
  config.sessionRetried = true;
  if (config.headers.Authorization === `Bearer ${accessToken}`) await refreshSession();
  if (!accessToken || loggingOut || config.sessionVersion !== sessionVersion) throw error;
  return api(config);
});

export default api;
