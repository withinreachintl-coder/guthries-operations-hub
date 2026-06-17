import { NextRequest, NextResponse } from "next/server";
import nodemailer from "nodemailer";
import { supabaseAdmin, signPhoto, downloadPhoto } from "@/lib/supabase";
import {
  FORMS,
  FormType,
  PhotoRef,
  EMAIL_FROM,
  EMAIL_RECIPIENTS,
} from "@/lib/guthries";

export const runtime = "nodejs";
export const maxDuration = 60;

// Photos are already uploaded to Storage by the browser (signed URLs minted by
// /api/storage-session). The client sends back the object paths + cid refs.
interface Attachment {
  cid: string;
  path: string; // Storage object path
  name: string;
  mimeType: string;
}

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
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  let body: any;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }

  const formType = body.formType as FormType;
  const config = FORMS[formType];
  if (!config)
    return NextResponse.json({ error: `Unknown formType: ${formType}` }, { status: 400 });

  const attachments: Attachment[] = Array.isArray(body.attachments) ? body.attachments : [];

  // 1. Sign each uploaded photo -> { path, url, name, mime } stored on the row.
  let photos: PhotoRef[];
  try {
    photos = await Promise.all(
      attachments.map(async (a) => ({
        path: a.path,
        url: await signPhoto(a.path),
        name: a.name,
        mime: a.mimeType,
      }))
    );
  } catch (e) {
    return NextResponse.json(
      { error: "Photo sign failed: " + (e as Error).message },
      { status: 500 }
    );
  }

  // 2. Insert the row (replaces the Google Sheets append).
  try {
    const record = config.record(body, photos);
    const { error } = await supabaseAdmin().from(config.table).insert(record);
    if (error) throw new Error(error.message);
  } catch (e) {
    return NextResponse.json(
      { error: "DB insert failed: " + (e as Error).message },
      { status: 500 }
    );
  }

  // 3. Send the email (inspection / lp only — matches original). Inline images
  //    via cid, bytes pulled from Storage.
  if (config.email && body.htmlReport) {
    try {
      const transport = makeTransport();
      const mailAttachments = await Promise.all(
        attachments.map(async (a) => ({
          filename: a.name,
          content: await downloadPhoto(a.path),
          contentType: a.mimeType,
          cid: a.cid,
        }))
      );
      await transport.sendMail({
        from: EMAIL_FROM,
        to: EMAIL_RECIPIENTS,
        subject: config.email.subject(body),
        html: body.htmlReport,
        attachments: mailAttachments,
      });
    } catch (e) {
      return NextResponse.json(
        { error: "Email send failed: " + (e as Error).message, partial: "db_ok" },
        { status: 500 }
      );
    }
  }

  return NextResponse.json({ success: true });
}
