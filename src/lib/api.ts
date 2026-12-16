// In-memory Bearer token store (never stored in localStorage or sessionStorage)
let memoryAuthToken: string | null = null;

export function setAuthToken(token: string | null): void {
  memoryAuthToken = token;
}

export function getAuthToken(): string | null {
  return memoryAuthToken;
}

export async function apiFetch<T>(input: string, init: RequestInit = {}): Promise<T> {
  const headers = new Headers(init.headers);
  if (memoryAuthToken && !headers.has('Authorization')) {
    headers.set('Authorization', `Bearer ${memoryAuthToken}`);
  }
  if (typeof init.body === 'string' && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }

  const res = await fetch(input, { ...init, headers });
  const text = await res.text();
  let parsed: Record<string, unknown> = {};
  if (text) {
    try {
      parsed = JSON.parse(text) as Record<string, unknown>;
    } catch {
      parsed = { error: text };
    }
  }

  if (!res.ok) {
    const errMsg =
      typeof parsed.error === 'string' ? parsed.error : `Request failed (${res.status})`;
    const err = new Error(errMsg) as Error & { status?: number; payload?: Record<string, unknown> };
    err.status = res.status;
    err.payload = parsed;
    throw err;
  }

  return parsed as T;
}

export async function fetchProtectedImageUrl(apiUrl: string): Promise<string> {
  const headers = new Headers();
  if (memoryAuthToken) {
    headers.set('Authorization', `Bearer ${memoryAuthToken}`);
  }
  const res = await fetch(apiUrl, { headers });
  if (!res.ok) {
    throw new Error('Could not load payment screenshot');
  }
  const blob = await res.blob();
  return URL.createObjectURL(blob);
}

export function formatNpr(amount: number): string {
  return `Rs. ${amount.toLocaleString('en-NP')}`;
}

export function formatDateTime(iso: string): string {
  try {
    return new Intl.DateTimeFormat('en-US', {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    }).format(new Date(iso));
  } catch {
    return iso;
  }
}
