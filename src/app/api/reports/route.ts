import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase";

export const runtime = "nodejs";

// Recall: list stored inspection + LP-audit rows for the browse screen.
// Read-only, service-role (same access layer as submit). Returns a merged,
// newest-first summary; the detail route fetches a full row on demand.

type ReportType = "restaurant_inspection" | "lp_audit";

interface Summary {
  id: string;
  type: ReportType;
  location: string | null;
  date: string | null; // form-entered date (free-form text)
  submitted_at: string; // server timestamp — the authoritative sort key
  name: string | null; // inspector / auditor
  percentage: number | null;
  photo_count: number;
}

export async function GET(req: NextRequest) {
  const url = new URL(req.url);
  const typeFilter = url.searchParams.get("type"); // optional
  const locationFilter = url.searchParams.get("location"); // optional
  const admin = supabaseAdmin();

  const out: Summary[] = [];

  try {
    if (typeFilter !== "lp_audit") {
      let q = admin
        .from("inspections")
        .select(
          "id, submitted_at, inspection_date, location, inspector_name, percentage, photos"
        )
        .order("submitted_at", { ascending: false })
        .limit(200);
      if (locationFilter) q = q.eq("location", locationFilter);
      const { data, error } = await q;
      if (error) throw new Error(error.message);
      for (const r of data ?? []) {
        out.push({
          id: r.id,
          type: "restaurant_inspection",
          location: r.location,
          date: r.inspection_date,
          submitted_at: r.submitted_at,
          name: r.inspector_name,
          percentage: r.percentage,
          photo_count: Array.isArray(r.photos) ? r.photos.length : 0,
        });
      }
    }

    if (typeFilter !== "restaurant_inspection") {
      let q = admin
        .from("lp_audits")
        .select(
          "id, submitted_at, audit_date, location, auditor_name, percentage, photos"
        )
        .order("submitted_at", { ascending: false })
        .limit(200);
      if (locationFilter) q = q.eq("location", locationFilter);
      const { data, error } = await q;
      if (error) throw new Error(error.message);
      for (const r of data ?? []) {
        out.push({
          id: r.id,
          type: "lp_audit",
          location: r.location,
          date: r.audit_date,
          submitted_at: r.submitted_at,
          name: r.auditor_name,
          percentage: r.percentage,
          photo_count: Array.isArray(r.photos) ? r.photos.length : 0,
        });
      }
    }
  } catch (e) {
    return NextResponse.json(
      { error: "list_failed", message: (e as Error).message },
      { status: 500 }
    );
  }

  out.sort((a, b) => (a.submitted_at < b.submitted_at ? 1 : -1));
  return NextResponse.json({ reports: out });
}
