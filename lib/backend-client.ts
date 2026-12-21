import "server-only";
import { getHeadersFromRequest } from "@/lib/header-utils";

/**
 * Backend API base URL, always with a trailing slash.
 * Prefers the server-only `BACKEND_INTERNAL_URL` (read at runtime) over the
 * legacy `NEXT_PUBLIC_API_URL` (baked at build time).
 * Call sites append paths like `kingdom/login-request` (no leading slash).
 */
export function getApiUrl(): string {
  const raw =
    process.env.BACKEND_INTERNAL_URL?.trim() ||
    process.env.NEXT_PUBLIC_API_URL?.trim();
  if (!raw) {
    throw new Error(
      "Backend URL is not configured. Set BACKEND_INTERNAL_URL (preferred) or NEXT_PUBLIC_API_URL."
    );
  }
  return raw.endsWith("/") ? raw : `${raw}/`;
}

/** Join API base + relative path safely (handles missing/extra slashes). */
export function backendUrl(path: string): string {
  return `${getApiUrl()}${path.replace(/^\/+/, "")}`;
}

export async function backendFetch(
  request: Request,
  path: string,
  init: RequestInit = {}
): Promise<Response> {
  const headers = {
    ...getHeadersFromRequest(request, undefined, init.body instanceof FormData),
    ...(init.headers as Record<string, string> | undefined),
  };

  const hasBody =
    init.body !== undefined &&
    init.body !== null &&
    !(typeof init.body === "string" && init.body.length === 0);

  // Fastify/undici reject empty bodies when Content-Type is application/json
  // (common on DELETE/GET). Multipart must not force a Content-Type either.
  if (init.body instanceof FormData || !hasBody) {
    delete headers["Content-Type"];
  }

  return fetch(backendUrl(path), {
    ...init,
    headers,
  });
}

export async function parseBackendJson<T = unknown>(response: Response) {
  const data = await response.json();
  if (!response.ok) {
    throw new Error(data.message || data.error || "Backend request failed");
  }
  return data as { success: boolean; message: string; data: T };
}
