import { NextRequest, NextResponse } from "next/server";
import { cookies } from "next/headers";
import { backendFetch } from "@/lib/backend-client";
import { unwrapFileMetadataResponse } from "@/lib/file-metadata-response";

async function requireSession() {
  const cookieStore = await cookies();
  return cookieStore.get("session_token")?.value ?? null;
}

function errorMessage(payload: unknown, fallback: string) {
  if (!payload || typeof payload !== "object") return fallback;
  const record = payload as Record<string, unknown>;
  if (typeof record.message === "string" && record.message) return record.message;
  if (typeof record.error === "string" && record.error) return record.error;
  return fallback;
}

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ documentId: string }> }
) {
  const token = await requireSession();
  if (!token) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { documentId } = await params;

  // Match GET /api/documents/[documentId]: session cookie, bearer token,
  // fingerprint, and x-organisation-id (header or active_organisation_id cookie)
  // are attached by backendFetch. The backend query schema only allows
  // refresh=true|false — anything else is a Schema Validation Failure.
  const refresh = request.nextUrl.searchParams.get("refresh");
  const query =
    refresh === "true" || refresh === "false" ? `?refresh=${refresh}` : "";

  try {
    const response = await backendFetch(
      request,
      `documents/${documentId}/metadata${query}`
    );

    let payload: unknown = null;
    try {
      payload = await response.json();
    } catch {
      payload = null;
    }

    if (!response.ok) {
      const message = errorMessage(payload, "Failed to load metadata");
      return NextResponse.json({ error: message }, { status: response.status });
    }

    const unwrapped = unwrapFileMetadataResponse(payload);
    return NextResponse.json({
      success: true,
      fileMetadata: unwrapped.fileMetadata,
      extractedAt: unwrapped.extractedAt,
      cached: unwrapped.cached,
    });
  } catch (error: unknown) {
    const message =
      error instanceof Error ? error.message : "Failed to load metadata";
    const status = message.toLowerCase().includes("not found") ? 404 : 500;
    return NextResponse.json({ error: message }, { status });
  }
}
