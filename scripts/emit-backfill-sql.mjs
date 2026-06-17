// Reads the original Google Sheets tabs and emits INSERT SQL for the Supabase
// tables -> scripts/backfill.sql. Row data only (no Storage upload needed),
// so it runs with just the SA key. Historical R&M photos keep their existing
// Drive link as the photo url; byte-level re-hosting to Storage is a separate
// keyed pass (rehost-photos).
import { readFileSync, writeFileSync } from "fs";
import { google } from "googleapis";

const SHEET_ID = "1sDOlld_vsXQOamXWmV277jF-6Jl_XQGVU9d4gkcOov4";
const LOCATIONS = ["Collierville", "Dexter", "Whitehaven", "Olive Branch", "Oxford"];
const INSPECT_COLS = ["Exterior","Dining Hall","Cashier Alley","Kitchen","Dry Storage","Prep","Cooking","Chemicals","Service","Employee","Food Quality","Misc"];
const LP_COLS = ["Office Neat/Clean","Verify Safe","Verify Deposits","DSP Correction","Ezcater Orders","Shift Log","Invoices Filed","Tamper Resistant Bags","Time Edits","Office/Safe Locked","Minor Shifts Review","Guest Complaint Log","Minor Files Review"];

const env = Object.fromEntries(
  readFileSync(new URL("../.env.local", import.meta.url), "utf8")
    .split(/\r?\n/).filter((l) => l && !l.startsWith("#") && l.includes("="))
    .map((l) => { const i = l.indexOf("="); return [l.slice(0, i).trim(), l.slice(i + 1).trim()]; })
);
const sa = JSON.parse(readFileSync(env.GOOGLE_SA_KEY_FILE, "utf8"));
const auth = new google.auth.GoogleAuth({
  credentials: { client_email: sa.client_email, private_key: sa.private_key },
  scopes: ["https://www.googleapis.com/auth/spreadsheets.readonly"],
});
const sheets = google.sheets({ version: "v4", auth });

const str = (v) => (v === undefined || v === null || String(v).trim() === "" ? null : String(v).trim());
const num = (v) => { const n = Number(v); return v !== "" && v != null && Number.isFinite(n) ? n : null; };
const ts = (v) => { if (!v) return null; const d = new Date(v); return isNaN(d.getTime()) ? null : d.toISOString(); };
const loc = (v) => { const s = str(v); return s && LOCATIONS.includes(s) ? s : null; };

// SQL literals
const q = (v) => {
  if (v == null) return "NULL";
  const s = String(v).replace(/\\/g, "\\\\").replace(/'/g, "''").replace(/\r/g, "").replace(/\n/g, "\\n");
  return "E'" + s + "'";
};
const n = (v) => (v == null ? "NULL" : String(v));
const j = (v) => "'" + JSON.stringify(v).replace(/'/g, "''") + "'::jsonb";
const tcol = (v) => (v == null ? "DEFAULT" : q(v)); // for submitted_at

async function getRows(tab) {
  const r = await sheets.spreadsheets.values.get({ spreadsheetId: SHEET_ID, range: `'${tab}'!A1:ZZ` });
  const v = r.data.values || [];
  if (v.length < 2) return [];
  const h = v[0];
  return v.slice(1).map((row) => Object.fromEntries(h.map((c, i) => [c, row[i] ?? ""])));
}

const out = [];
const stmt = (table, cols, vals) =>
  out.push(`insert into ${table} (${cols.join(", ")}) values (${vals.join(", ")});`);

const rmPhoto = (r) => {
  const url = str(r["Photo URL"]);
  return url ? [{ path: "", url, name: str(r["Work Order #"]) || "photo", mime: "image/jpeg", source: "drive" }] : [];
};

(async () => {
  // Inspections
  for (const r of await getRows("Inspections")) {
    const location = loc(r.Location); if (!location) continue;
    const sections = INSPECT_COLS.filter((c) => str(r[c])).map((c) => ({ title: c, score: r[c] }));
    stmt("inspections",
      ["submitted_at","inspection_date","location","inspector_name","store_manager","person_in_charge","start_time","end_time","health_inspection","previous_score","total_earned","total_possible","percentage","sections","photos"],
      [tcol(ts(r.Timestamp)), q(str(r.Date)), q(location), q(str(r["Inspector Name"])), q(str(r["Store Manager"])), q(str(r["Person in Charge"])), q(str(r["Start Time"])), q(str(r["End Time"])), q(str(r["Health Inspection"])), q(str(r["Previous Score"])), n(num(r["Total Earned"])), n(num(r["Total Possible"])), n(num(r.Percentage)), j(sections), j([])]);
  }
  // LP audits
  for (const r of await getRows("Loss Prevention Audits")) {
    const location = loc(r.Location); if (!location) continue;
    const items = LP_COLS.filter((c) => str(r[c])).map((c) => ({ text: c, answer: r[c] }));
    stmt("lp_audits",
      ["submitted_at","audit_date","location","auditor_name","manager_on_duty","start_time","end_time","total_earned","total_possible","percentage","items","photos"],
      [tcol(ts(r.Timestamp)), q(str(r.Date)), q(location), q(str(r["Auditor Name"])), q(str(r["Manager on Duty"])), q(str(r["Start Time"])), q(str(r["End Time"])), n(num(r["Total Earned"])), n(num(r["Total Possible"])), n(num(r.Percentage)), j(items), j([])]);
  }
  // R&M Requests
  for (const r of await getRows("R&M Requests")) {
    const location = loc(r.Location); if (!location) continue;
    stmt("rm_requests",
      ["submitted_at","request_date","location","submitted_by","wo_number","priority","issue_description","photos"],
      [tcol(ts(r.Timestamp)), q(str(r.Date)), q(location), q(str(r["Submitted By"])), q(str(r["Work Order #"])), q(str(r.Priority)), q(str(r["Issue Description"])), j(rmPhoto(r))]);
  }
  // R&M Requests - Closed
  for (const r of await getRows("R&M Requests - Closed")) {
    const location = loc(r.Location); if (!location) continue;
    stmt("rm_requests_closed",
      ["submitted_at","date_closed","time_closed","wo_number","location","closed_by","resolution_notes","photos"],
      [tcol(ts(r.Timestamp)), q(str(r["Date Closed"])), q(str(r["Time Closed"])), q(str(r["Work Order #"])), q(location), q(str(r["Closed By"])), q(str(r["Resolution Notes"])), j(rmPhoto(r))]);
  }

  writeFileSync(new URL("./backfill.sql", import.meta.url), out.join("\n") + "\n");
  console.log(`Wrote ${out.length} INSERT statements to scripts/backfill.sql`);
})().catch((e) => { console.error("FATAL:", e.message); process.exit(1); });
