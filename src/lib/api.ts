import { authFetch } from './firebase.ts';

export class ApiError extends Error {
  code: string;
  status: number;
  constructor(status: number, code: string, message: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

async function parseEnvelope<T>(res: Response): Promise<T> {
  const json = await res.json().catch(() => null);
  if (!res.ok || !json?.success) {
    const code = json?.error?.code ?? 'REQUEST_FAILED';
    const message =
      json?.error?.message ?? `Permintaan gagal (status ${res.status}).`;
    throw new ApiError(res.status, code, message);
  }
  return json.data as T;
}

export async function apiGet<T>(path: string): Promise<T> {
  const res = await authFetch(`/api/v1${path}`, { method: 'GET' });
  return parseEnvelope<T>(res);
}

export async function apiPost<T>(path: string, body?: unknown): Promise<T> {
  const res = await authFetch(`/api/v1${path}`, {
    method: 'POST',
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  return parseEnvelope<T>(res);
}

export async function apiPut<T>(path: string, body: unknown): Promise<T> {
  const res = await authFetch(`/api/v1${path}`, {
    method: 'PUT',
    body: JSON.stringify(body),
  });
  return parseEnvelope<T>(res);
}

export async function apiPatch<T>(path: string, body: unknown): Promise<T> {
  const res = await authFetch(`/api/v1${path}`, {
    method: 'PATCH',
    body: JSON.stringify(body),
  });
  return parseEnvelope<T>(res);
}

export async function apiDelete<T>(path: string, body?: unknown): Promise<T> {
  const res = await authFetch(`/api/v1${path}`, {
    method: 'DELETE',
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  return parseEnvelope<T>(res);
}

export async function publicGet<T>(path: string): Promise<T> {
  const res = await fetch(`/api/v1${path}`, { method: 'GET' });
  return parseEnvelope<T>(res);
}

export async function downloadAuthorizedCsv(startDate: string, endDate: string): Promise<void> {
  const params = new URLSearchParams();
  if (startDate) params.set('startDate', startDate);
  if (endDate) params.set('endDate', endDate);
  const res = await authFetch(`/api/v1/reports/export.csv?${params.toString()}`);
  if (!res.ok) {
    throw new Error('Gagal mengunduh file CSV laporan.');
  }
  const blob = await res.blob();
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `laporan-kas-pemuda-${startDate || 'semua'}.csv`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}
