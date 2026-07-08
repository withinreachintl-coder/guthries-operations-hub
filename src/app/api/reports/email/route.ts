import { NextRequest, NextResponse } from "next/server";
import nodemailer from "nodemailer";
import { supabaseAdmin, downloadPhoto } from "@/lib/supabase";
import { EMAIL_FROM, EMAIL_RECIPIENTS } from "@/lib/guthries";
import {
  renderReportHtml,
  reportSubject,
  ReportType,
  ReportRow,
  PhotoRef,
} from "@/lib/report-html";

export const runtime = "nodejs";
export const maxDuration = 60;

// Recall: re-email a STORED report to the standard recipients. Rebuilds the
// HTML from the row (same layout as print) and re-attaches each photo inline
// via cid, pulling bytes from Storage. Mirrors the send in /api/submit.

const TABLE: Record<string, string> = {
  restaurant_inspection: "inspections",
  lp_audit: "lp_audits",
};

function makeTransport() {
  const user = process.env.SMTP_USER || EMAIL_FROM;
  const pass = process.env.SMTP_PASS;
  if (!pass) throw new Error("SMTP_PASS not set");
  return nodemailer.createTransport({
    host: "smtp.gmail.com",
    port: 465,
    secure: true,
    auth: { user, pass },
  });
}

export async function POST(req: NextRequest) {
  let body: { type?: string; id?: string };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "invalid_json" }, { status: 400 });
  }

  const type = (body.type ?? "") as ReportType;
  const id = body.id ?? "";
  const table = TABLE[type];
  if (!table || !id) {
    return NextResponse.json(
      { error: "bad_request", message: "type and id are required" },
      { status: 400 }
    );
  }

  // 1. Load the row.
  let row: ReportRow;
  try {
    const { data, error } = await supabaseAdmin()
      .from(table)
      .select("*")
      .eq("id", id)
      .single();
    if (error) throw new Error(error.message);
    if (!data) return NextResponse.json({ error: "not_found" }, { status: 404 });
    row = data as ReportRow;
  } catch (e) {
    return NextResponse.json(
      { error: "load_failed", message: (e as Error).message },
      { status: 500 }
    );
  }

  const photos: PhotoRef[] = Array.isArray(row.photos) ? row.photos : [];

  // 2. Rebuild HTML with cid refs, download each photo for an inline attachment.
  try {
    const html = renderReportHtml(type, row, (i) => `cid:report_photo_${i}`);
    const attachments = await Promise.all(
      photos.map(async (p, i) => ({
        filename: p.name || `photo_${i + 1}.jpg`,
        content: await downloadPhoto(p.path),
        contentType: p.mime || "image/jpeg",
        cid: `report_photo_${i}`,
      }))
    );

    const transport = makeTransport();
    await transport.sendMail({
      from: EMAIL_FROM,
      to: EMAIL_RECIPIENTS,
      subject: `${reportSubject(type, row)} (resent)`,
      html,
      attachments,
    });
  } catch (e) {
    return NextResponse.json(
      { error: "email_failed", message: (e as Error).message },
      { status: 500 }
    );
  }

  return NextResponse.json({ success: true });
}
