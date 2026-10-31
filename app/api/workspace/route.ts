import { NextResponse } from "next/server";
import { z } from "zod";
import { executeWorkspaceAction } from "@/lib/workspace-actions";
import { getAdmin } from "@/lib/supabase/server";
import { isSameOrigin } from "@/lib/security";
export async function POST(request: Request) {
  if (!isSameOrigin(request))
    return NextResponse.json(
      { error: "Request not allowed." },
      { status: 403 },
    );
  const admin = await getAdmin();
  if (!admin)
    return NextResponse.json(
      { error: "Your session expired. Sign in again." },
      { status: 401 },
    );
  const body = await request.json().catch(() => null);
  if (!body || typeof body.action !== "string")
    return NextResponse.json({ error: "Invalid request." }, { status: 400 });
  const { client, user } = admin;
  try {
    const data = await executeWorkspaceAction(client, user.id, body);
    return NextResponse.json(
      { data },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    if (
      error instanceof z.ZodError ||
      (error as Error).message === "Unknown action."
    )
      return NextResponse.json(
        { error: "Check the title and content." },
        { status: 400 },
      );
    console.error(
      "Workspace operation failed:",
      body.action,
      (
        error as {
          code?: string;
        }
      ).code ?? "unknown",
    );
    return NextResponse.json(
      {
        error: "Could not save. Your changes are still here; try again.",
      },
      { status: 500 },
    );
  }
}
