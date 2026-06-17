import { NextRequest, NextResponse } from "next/server";
import { randomUUID } from "crypto";
import { supabaseAdmin, PHOTO_BUCKET } from "@/lib/supabase";

export const runtime = "nodejs";

interface FileReq {
  name: string;
  mimeType: string;
}

// Mints one Supabase Storage signed upload URL per file. The browser then
// uploads bytes directly to Storage (via uploadToSignedUrl) — bypassing
// Vercel's request body limit, same property the old Drive flow had.
export async function POST(req: NextRequest) {
  let payload: { formType?: string; location?: string; files?: FileReq[] };
  try {
    payload = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }

  const files = Array.isArray(payload.files) ? payload.files : [];
  if (files.length === 0) return NextResponse.json({ sessions: [] });
  if (files.length > 50)
    return NextResponse.json({ error: "Too many files" }, { status: 400 });

  const formType = (payload.formType || "misc").replace(/[^a-z_]/gi, "");
  const location = (payload.location || "Unknown").replace(/[^a-z0-9 ]/gi, "");
  const groupId = randomUUID();

  const storage = supabaseAdmin().storage.from(PHOTO_BUCKET);
  const sessions: { path: string; token: string }[] = [];
  for (const f of files) {
    const safeName = (f.name || "photo").replace(/[^a-z0-9._-]/gi, "_");
    const path = `${formType}/${location}/${groupId}/${safeName}`;
    const { data, error } = await storage.createSignedUploadUrl(path);
    if (error || !data)
      return NextResponse.json(
        { error: "Storage session init failed: " + (error?.message || path) },
        { status: 502 }
      );
    sessions.push({ path: data.path, token: data.token });
  }

  return NextResponse.json({ sessions });
}
