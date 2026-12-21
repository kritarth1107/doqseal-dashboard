import { NextRequest, NextResponse } from "next/server";
import { cookies } from "next/headers";
import { backendFetch, parseBackendJson } from "@/lib/backend-client";

async function requireSession() {
  const cookieStore = await cookies();
  return cookieStore.get("session_token")?.value ?? null;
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

  try {
    const response = await backendFetch(
      request,
      `documents/${documentId}/metadata`
    );
    const payload = await parseBackendJson<{
      fileMetadata?: Record<string, unknown>;
      extractedAt?: string;
      cached?: boolean;
    }>(response);
    const data = payload.data || {};
    return NextResponse.json({
      success: true,
      fileMetadata: data.fileMetadata ?? data ?? null,
      extractedAt: data.extractedAt ?? null,
      cached: data.cached ?? false,
    });
  } catch (error: unknown) {
    const message =
      error instanceof Error ? error.message : "Failed to load metadata";
    const status = message.toLowerCase().includes("not found") ? 404 : 500;
    return NextResponse.json({ error: message }, { status });
  }
}
