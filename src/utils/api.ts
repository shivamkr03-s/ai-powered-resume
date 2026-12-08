export interface ParsedApiResult<T = unknown> {
  ok: boolean;
  status: number;
  data: T | null;
  error: string | null;
  isEndpointMissing: boolean;
}

/**
 * Resolves an API path against optional VITE_API_URL for split-origin deployments,
 * defaulting to same-origin relative paths when unset.
 */
export function resolveApiUrl(path: string, configuredBaseUrl?: string): string {
  const envBase =
    configuredBaseUrl !== undefined
      ? configuredBaseUrl
      : ((import.meta as any)?.env?.VITE_API_URL as string | undefined) || '';
  const cleanBase = envBase.trim().replace(/\/+$/, '');
  const normalizedPath = path.startsWith('/') ? path : `/${path}`;
  return cleanBase ? `${cleanBase}${normalizedPath}` : normalizedPath;
}

/**
 * Translates low-level fetch errors (e.g. TypeError: Failed to fetch, AbortError)
 * into specific, user-actionable diagnostic messages.
 */
export function classifyFetchException(
  err: unknown,
  options: { isOffline?: boolean; healthReachable?: boolean } = {}
): string {
  if (err && typeof err === 'object' && (err as { name?: string }).name === 'AbortError') {
    return 'The analysis request timed out while waiting for the server. Please try again.';
  }

  if (options.isOffline) {
    return 'You appear to be offline. Please check your internet connection and retry.';
  }

  const rawMsg = err instanceof Error ? err.message : String(err || '');
  const isNetworkFailure =
    err instanceof TypeError || /failed to fetch|networkerror|load failed|fetch failed/i.test(rawMsg);

  if (isNetworkFailure) {
    if (options.healthReachable === true) {
      return 'The resume upload request was interrupted before completing (CORS, payload size, or server timeout). Try a smaller text-based PDF/DOCX or paste your resume text.';
    }
    return 'Unable to reach the PlaceIQ analysis backend. Ensure the backend server is running and accessible, then try again.';
  }

  return rawMsg || 'Unable to process resume right now.';
}

/**
 * Runs a quick /api/health check when fetch fails with a network exception so the UI
 * can distinguish an unreachable/down backend from a connection/CORS interruption.
 */
export async function diagnoseFetchError(err: unknown): Promise<string> {
  const isOffline = typeof navigator !== 'undefined' && navigator.onLine === false;
  if (isOffline) {
    return classifyFetchException(err, { isOffline: true });
  }

  const rawMsg = err instanceof Error ? err.message : String(err || '');
  const isNetworkFailure =
    err instanceof TypeError || /failed to fetch|networkerror|load failed|fetch failed/i.test(rawMsg);

  if (!isNetworkFailure) {
    return classifyFetchException(err, {});
  }

  let healthReachable = false;
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 2500);
    try {
      const healthRes = await fetch(resolveApiUrl('/api/health'), {
        method: 'GET',
        signal: controller.signal,
      });
      healthReachable = healthRes.ok;
    } finally {
      clearTimeout(timer);
    }
  } catch {
    healthReachable = false;
  }

  return classifyFetchException(err, { isOffline: false, healthReachable });
}

/**
 * Safely parses an HTTP Response without ever throwing a raw JSON.parse
 * SyntaxError (such as `Unexpected token 'T', "The page c"... is not valid JSON`)
 * when a host/proxy returns plain-text 404, HTML error pages, or empty bodies.
 */
export async function parseJsonResponse<T = Record<string, any>>(
  response: Response
): Promise<ParsedApiResult<T>> {
  let rawText = '';
  try {
    rawText = await response.text();
  } catch {
    return {
      ok: false,
      status: response.status,
      data: null,
      error: 'Unable to read response from server.',
      isEndpointMissing: false,
    };
  }

  const trimmed = rawText.trim();
  const contentType = (response.headers?.get?.('content-type') || '').toLowerCase();
  const looksLikeJson =
    contentType.includes('application/json') ||
    trimmed.startsWith('{') ||
    trimmed.startsWith('[');

  if (trimmed.length > 0 && looksLikeJson) {
    try {
      const parsed = JSON.parse(trimmed) as T & { error?: string; message?: string };
      if (!response.ok) {
        return {
          ok: false,
          status: response.status,
          data: parsed,
          error:
            (parsed && typeof parsed === 'object' && (parsed.error || parsed.message)) ||
            `Request failed (HTTP ${response.status}).`,
          isEndpointMissing: response.status === 404,
        };
      }
      return {
        ok: true,
        status: response.status,
        data: parsed,
        error: null,
        isEndpointMissing: false,
      };
    } catch {
      // Fall through to non-JSON handling if JSON.parse fails
    }
  }

  const isVercelNotFound =
    response.status === 404 ||
    /page could not be found/i.test(trimmed) ||
    /cannot (get|post|put|patch|delete) \/api/i.test(trimmed);

  if (isVercelNotFound) {
    return {
      ok: false,
      status: response.status || 404,
      data: null,
      error: 'The PlaceIQ analysis API route is unavailable on this host (HTTP 404). Verify the backend server is deployed and running.',
      isEndpointMissing: true,
    };
  }

  if (response.status === 413) {
    return {
      ok: false,
      status: 413,
      data: null,
      error: 'Uploaded file is too large for serverless upload. Please use a file under 4 MB or paste your resume text.',
      isEndpointMissing: false,
    };
  }

  if (response.ok) {
    return {
      ok: false,
      status: response.status,
      data: null,
      error: 'Server returned an unexpected non-JSON response.',
      isEndpointMissing: false,
    };
  }

  if (/FUNCTION_INVOCATION_FAILED|server error has occurred/i.test(trimmed)) {
    return {
      ok: false,
      status: response.status || 500,
      data: null,
      error: 'The backend analysis service encountered an internal server error (HTTP 500). Check server logs and API environment configuration, or paste resume text directly.',
      isEndpointMissing: true,
    };
  }

  const isHtml = /^<!doctype|<html/i.test(trimmed);
  const plainMessage =
    !isHtml && trimmed.length > 0
      ? trimmed.replace(/\s+/g, ' ').slice(0, 160)
      : `Server error (HTTP ${response.status || 500}). Please try again.`;

  return {
    ok: false,
    status: response.status,
    data: null,
    error: plainMessage,
    isEndpointMissing: false,
  };
}
