export interface ParsedApiResult<T = unknown> {
  ok: boolean;
  status: number;
  data: T | null;
  error: string | null;
  isEndpointMissing: boolean;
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
      error: 'The analysis API route is unavailable on this deployment (HTTP 404).',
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
      error: 'The serverless analysis handler encountered an error. Please try pasting your resume text or re-uploading.',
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
