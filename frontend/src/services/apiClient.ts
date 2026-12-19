import type { ApiErrorPayload } from '../types/domain';

export class ApiRequestError extends Error {
  public readonly status: number;
  public readonly payload: ApiErrorPayload;

  constructor(status: number, payload: ApiErrorPayload) {
    super(payload.message);
    this.name = 'ApiRequestError';
    this.status = status;
    this.payload = payload;
  }
}

export interface RequestOptions extends Omit<RequestInit, 'signal'> {
  timeoutMs?: number;
  signal?: AbortSignal;
}

export async function apiRequest<T>(
  baseUrl: string,
  path: string,
  options: RequestOptions = {},
): Promise<T> {
  const { timeoutMs = 8000, signal: externalSignal, headers, ...rest } = options;
  const controller = new AbortController();
  const timer = globalThis.setTimeout(() => controller.abort(), timeoutMs);

  const onExternalAbort = () => controller.abort();
  if (externalSignal) {
    if (externalSignal.aborted) controller.abort();
    else externalSignal.addEventListener('abort', onExternalAbort, { once: true });
  }

  const normalizedBase = baseUrl.replace(/\/+$/, '');
  const normalizedPath = path.startsWith('/') ? path : `/${path}`;
  const url = `${normalizedBase}${normalizedPath}`;

  try {
    const res = await fetch(url, {
      ...rest,
      signal: controller.signal,
      headers: {
        'Content-Type': 'application/json',
        ...headers,
      },
    });

    if (!res.ok) {
      let detail = res.statusText || 'Request failed';
      try {
        const body = await res.json();
        detail = body?.message || body?.detail || detail;
      } catch {
        // non-JSON response
      }
      throw new ApiRequestError(res.status, {
        code: `HTTP_${res.status}`,
        message: detail,
        timestamp: new Date().toISOString(),
      });
    }

    return (await res.json()) as T;
  } catch (err) {
    if (err instanceof ApiRequestError) throw err;
    const isAbort = err instanceof DOMException && err.name === 'AbortError';
    throw new ApiRequestError(0, {
      code: isAbort ? 'TIMEOUT_OR_ABORT' : 'NETWORK_ERROR',
      message: isAbort
        ? `Request to ${url} timed out or was cancelled.`
        : `Unable to reach Python FastAPI backend at ${normalizedBase}.`,
      details: err instanceof Error ? err.message : undefined,
      timestamp: new Date().toISOString(),
    });
  } finally {
    globalThis.clearTimeout(timer);
    if (externalSignal) {
      externalSignal.removeEventListener('abort', onExternalAbort);
    }
  }
}

export async function testBackendHealth(
  baseUrl: string,
  timeoutMs = 3500,
): Promise<{ ok: boolean; latencyMs: number; message: string; version?: string }> {
  const started = performance.now();
  try {
    const data = await apiRequest<{ status?: string; version?: string }>(baseUrl, '/api/health', {
      method: 'GET',
      timeoutMs,
    });
    return {
      ok: true,
      latencyMs: Math.round(performance.now() - started),
      message: `Connected (${data?.status ?? 'healthy'})`,
      version: data?.version,
    };
  } catch (err) {
    return {
      ok: false,
      latencyMs: Math.round(performance.now() - started),
      message: err instanceof Error ? err.message : 'Connection failed',
    };
  }
}
