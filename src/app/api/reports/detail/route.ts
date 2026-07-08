import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase";

export const runtime = "nodejs";

// Recall: fetch ONE full stored report row (all columns incl. sections/items +
// photos) for the detail view, print, and re-email. Read-only, service-role.

const TABLE: Record<string, string> = {
  restaurant_inspection: "inspections",
  lp_audit: "lp_audits",
};

export async function GET(req: NextRequest) {
  const url = new URL(req.url);
  const type = url.searchParams.get("type") ?? "";
  const id = url.searchParams.get("id") ?? "";
  const table = TABLE[type];
  if (!table || !id) {
    return NextResponse.json(
      { error: "bad_request", message: "type and id are required" },
      { status: 400 }
    );
  }

  try {
    const { data, error } = await supabaseAdmin()
      .from(table)
      .select("*")
      .eq("id", id)
      .single();
    if (error) throw new Error(error.message);
    if (!data) {
      return NextResponse.json({ error: "not_found" }, { status: 404 });
    }
    return NextResponse.json({ report: data, type });
  } catch (e) {
    return NextResponse.json(
      { error: "detail_failed", message: (e as Error).message },
      { status: 500 }
    );
  }
}
