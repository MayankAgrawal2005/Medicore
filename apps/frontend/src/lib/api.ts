const API_BASE_URL =
  process.env.NEXT_PUBLIC_API_BASE_URL ?? 'http://localhost:4000/api/v1';

export class ApiError extends Error {
  public readonly status: number;
  public readonly code: string;

  constructor(status: number, code: string, message: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

function getCookieValue(name: string): string | undefined {
  if (typeof document === 'undefined') return undefined;
  const match = document.cookie
    .split('; ')
    .find((row) => row.startsWith(`${name}=`));
  return match ? decodeURIComponent(match.slice(name.length + 1)) : undefined;
}

let refreshInFlight: Promise<boolean> | null = null;

async function ensureCsrfToken(): Promise<string | undefined> {
  const existing = getCookieValue('medicore_csrf');
  if (existing) return existing;
  try {
    const res = await fetch(`${API_BASE_URL}/auth/csrf`, {
      method: 'GET',
      credentials: 'include'
    });
    if (res.ok) {
      const json = await res.json();
      return json?.data?.csrfToken ?? getCookieValue('medicore_csrf');
    }
  } catch {
    // Ignore network errors here; main request will surface them
  }
  return getCookieValue('medicore_csrf');
}

async function singleFlightRefresh(): Promise<boolean> {
  if (!refreshInFlight) {
    refreshInFlight = (async () => {
      try {
        const csrfToken = await ensureCsrfToken();
        const res = await fetch(`${API_BASE_URL}/auth/refresh`, {
          method: 'POST',
          credentials: 'include',
          headers: {
            'Content-Type': 'application/json',
            ...(csrfToken ? { 'X-CSRF-Token': csrfToken } : {})
          }
        });
        return res.ok;
      } catch {
        return false;
      } finally {
        refreshInFlight = null;
      }
    })();
  }
  return refreshInFlight;
}

export async function apiFetch<T>(
  path: string,
  init: RequestInit = {},
  allowRetry = true
): Promise<T> {
  const method = (init.method ?? 'GET').toUpperCase();
  const isMutation = !['GET', 'HEAD', 'OPTIONS'].includes(method);

  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...((init.headers as Record<string, string>) ?? {})
  };

  if (isMutation) {
    const csrf = await ensureCsrfToken();
    if (csrf) {
      headers['X-CSRF-Token'] = csrf;
    }
  }

  const response = await fetch(`${API_BASE_URL}${path}`, {
    ...init,
    method,
    credentials: 'include',
    headers
  });

  if (
    response.status === 401 &&
    allowRetry &&
    !path.startsWith('/auth/login') &&
    !path.startsWith('/auth/register') &&
    !path.startsWith('/auth/refresh') &&
    !isMutation
  ) {
    const refreshed = await singleFlightRefresh();
    if (refreshed) {
      return apiFetch<T>(path, init, false);
    }
  }

  let body: { success?: boolean; data?: T; error?: { code?: string; message?: string } } = {};
  try {
    body = await response.json();
  } catch {
    // Empty or non-JSON body
  }

  if (!response.ok || !body.success) {
    throw new ApiError(
      response.status,
      body?.error?.code ?? 'API_ERROR',
      body?.error?.message ?? `Request failed (${response.status})`
    );
  }

  return body.data as T;
}
