export const REFRESH_COOKIE = 'peopleos_refresh';
export const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000;

export function allowedOrigins(): string[] {
  return (process.env.FRONTEND_ORIGINS ?? (process.env.NODE_ENV === 'production' ? '' : 'http://localhost:5173'))
    .split(',').map((origin) => origin.trim()).filter(Boolean);
}

export function refreshCookieOptions() {
  return {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax' as const,
    path: '/api/auth',
  };
}
