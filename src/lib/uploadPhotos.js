// Browser helper: upload photos directly to Supabase Storage via signed upload
// URLs minted by /api/storage-session. Bytes go browser -> Storage, never
// through our API, so Vercel's request body limit doesn't apply.
import { createClient } from "@supabase/supabase-js";

const BUCKET = "guthries-photos";

let client;
function sb() {
  if (client) return client;
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !key) throw new Error("NEXT_PUBLIC_SUPABASE_URL / _ANON_KEY not set");
  client = createClient(url, key, { auth: { persistSession: false } });
  return client;
}

function dataUrlToBlob(dataUrl) {
  const m = dataUrl.match(/^data:([^;]+);base64,(.+)$/);
  if (!m) throw new Error("Bad data URL");
  const bin = atob(m[2]);
  const arr = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
  return new Blob([arr], { type: m[1] });
}

/**
 * @param {string} formType
 * @param {string} location
 * @param {{name:string, mimeType:string, dataUrl:string}[]} files
 * @returns {Promise<{path:string, name:string}[]>}
 */
export async function uploadPhotosToStorage(formType, location, files) {
  if (!files.length) return [];
  const sessRes = await fetch("/api/storage-session", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      formType,
      location,
      files: files.map((f) => ({ name: f.name, mimeType: f.mimeType })),
    }),
  });
  if (!sessRes.ok) {
    const t = await sessRes.text();
    throw new Error(`storage-session failed (${sessRes.status}): ${t}`);
  }
  const { sessions } = await sessRes.json();
  if (!Array.isArray(sessions) || sessions.length !== files.length)
    throw new Error("storage-session returned wrong number of sessions");

  const results = [];
  for (let i = 0; i < files.length; i++) {
    const blob = dataUrlToBlob(files[i].dataUrl);
    const { error } = await sb()
      .storage.from(BUCKET)
      .uploadToSignedUrl(sessions[i].path, sessions[i].token, blob, {
        contentType: files[i].mimeType,
      });
    if (error)
      throw new Error(`Storage upload ${i + 1}/${files.length} failed: ${error.message}`);
    results.push({ path: sessions[i].path, name: files[i].name });
  }
  return results;
}
