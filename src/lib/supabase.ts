// Supabase access for the Guthrie's hub. Dedicated project, server-side only —
// uses the service-role key, so this module must never be imported into client
// code. Rows go through PostgREST (supabase-js); photos through Storage.
import { createClient, SupabaseClient } from "@supabase/supabase-js";

export const PHOTO_BUCKET = "guthries-photos";

let admin: SupabaseClient | null = null;
export function supabaseAdmin(): SupabaseClient {
  if (admin) return admin;
  // Prefer the project-scoped NEXT_PUBLIC_SUPABASE_URL (.env.local) over a bare
  // SUPABASE_URL, which on some machines is set globally (User env) to a
  // different project and would otherwise win over .env.local.
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL || process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key)
    throw new Error("SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY not set");
  admin = createClient(url, key, { auth: { persistSession: false } });
  return admin;
}

// Long-lived signed URL so stored rows carry a usable link to each photo
// (bucket is private). ~10 years.
const SIGNED_URL_TTL = 60 * 60 * 24 * 365 * 10;

export async function signPhoto(path: string): Promise<string> {
  const { data, error } = await supabaseAdmin()
    .storage.from(PHOTO_BUCKET)
    .createSignedUrl(path, SIGNED_URL_TTL);
  if (error || !data) throw new Error("Sign failed: " + (error?.message || path));
  return data.signedUrl;
}

export async function downloadPhoto(path: string): Promise<Buffer> {
  const { data, error } = await supabaseAdmin()
    .storage.from(PHOTO_BUCKET)
    .download(path);
  if (error || !data) throw new Error("Download failed: " + (error?.message || path));
  return Buffer.from(await data.arrayBuffer());
}
