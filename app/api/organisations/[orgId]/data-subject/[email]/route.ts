import { NextRequest, NextResponse } from "next/server";
import { cookies } from "next/headers";
import { backendFetch, parseBackendJson } from "@/lib/backend-client";

async function requireSession() {
  const cookieStore = await cookies();
  return cookieStore.get("session_token")?.value ?? null;
}

export async function DELETE(
  request: NextRequest,
  { params }: { params: Promise<{ orgId: string; email: string }> }
) {
  const token = await requireSession();
  if (!token) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { orgId, email } = await params;

  try {
    const response = await backendFetch(
      request,
      `organisations/${orgId}/data-subject/${encodeURIComponent(email)}`,
      { method: "DELETE" }
    );
    const payload = await parseBackendJson(response);
    return NextResponse.json({ success: true, result: payload.data });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : "Failed to erase data subject";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
