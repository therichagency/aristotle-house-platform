import { handleUpload, type HandleUploadBody } from "@vercel/blob/client";
import { NextResponse } from "next/server";
import { getUser } from "@/lib/auth";
import { can } from "@/lib/permissions";

/** Issues short-lived tokens for direct browser-to-Blob uploads of creative files (Vercel only). */
export async function POST(request: Request) {
  const body = (await request.json()) as HandleUploadBody;
  try {
    const json = await handleUpload({
      body, request,
      onBeforeGenerateToken: async () => {
        const u = await getUser();
        if (!can(u, "creative:manage")) throw new Error("Not allowed");
        return { allowedContentTypes: ["image/*", "video/*", "application/pdf"], maximumSizeInBytes: 500 * 1024 * 1024, addRandomSuffix: true };
      },
      onUploadCompleted: async () => {},
    });
    return NextResponse.json(json);
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 400 });
  }
}
