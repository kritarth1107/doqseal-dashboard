import { NextRequest, NextResponse } from "next/server";
import { cookies } from "next/headers";
import { backendFetch } from "@/lib/backend-client";

async function requireSession() {
  const cookieStore = await cookies();
  return cookieStore.get("session_token")?.value ?? null;
}

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ orgId: string }> }
) {
  const token = await requireSession();
  if (!token) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { orgId } = await params;

  try {
    const response = await backendFetch(request, `organisations/${orgId}/privacy/export`);

    if (!response.ok) {
      const data = await response.json().catch(() => ({}));
      const message = data.message || data.error || "Failed to export data";
      return NextResponse.json({ error: message }, { status: response.status });
    }

    const contentDisposition =
      response.headers.get("Content-Disposition") ||
      `attachment; filename="organisation-${orgId}-export.json"`;

    return new NextResponse(response.body, {
      status: 200,
      headers: {
        "Content-Type": "application/json",
        "Content-Disposition": contentDisposition,
      },
    });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : "Failed to export organisation data";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
