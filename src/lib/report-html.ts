// Printable / emailable HTML for a STORED report row (recall path). The live
// forms render from in-memory answers keyed by item id; a recalled row instead
// carries `sections`/`items` jsonb ({ text, pts, answer, notes }) and a
// row-level `photos` array ({ path, url, name, mime }). This builder works off
// that stored shape so print, save-as-PDF, and re-email all share one layout.
//
// Pure (no supabase / node deps) so it is safe to import from both the client
// component (print) and the API routes (email).

export type ReportType = "restaurant_inspection" | "lp_audit";

interface StoredItem {
  text?: string;
  pts?: number | null;
  answer?: string | null;
  notes?: string | null;
}
interface StoredSection {
  title?: string;
  earned?: number | null;
  possible?: number | null;
  items?: StoredItem[];
}
export interface PhotoRef {
  path: string;
  url: string;
  name: string;
  mime: string;
}
export interface ReportRow {
  id: string;
  submitted_at?: string;
  location?: string;
  total_earned?: number | null;
  total_possible?: number | null;
  percentage?: number | null;
  photos?: PhotoRef[];
  // inspection
  inspection_date?: string | null;
  inspector_name?: string | null;
  store_manager?: string | null;
  person_in_charge?: string | null;
  health_inspection?: string | null;
  previous_score?: string | null;
  sections?: StoredSection[];
  // lp
  audit_date?: string | null;
  auditor_name?: string | null;
  manager_on_duty?: string | null;
  items?: StoredItem[];
  // shared
  start_time?: string | null;
  end_time?: string | null;
}

const RED = "#C8102E";
const BLUE = "#1565c0";

// Escape stored free-text before it lands in the HTML string.
function esc(v: unknown): string {
  if (v === undefined || v === null) return "";
  return String(v)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

const ansBg = (a?: string | null) =>
  a === "yes" ? "#e8f5e9" : a === "no" ? "#ffebee" : "white";

// Sort no -> unanswered -> yes, matching the live-form report ordering.
function sortItems(items: StoredItem[]): StoredItem[] {
  const order: Record<string, number> = { no: 0, yes: 2 };
  return [...items].sort(
    (a, b) => (order[a.answer ?? ""] ?? 1) - (order[b.answer ?? ""] ?? 1)
  );
}

function itemRow(it: StoredItem): string {
  return `<tr style="background:${ansBg(it.answer)};border-bottom:1px solid #eee;">
    <td style="padding:6px 8px;font-size:11px;">${esc(it.text)}</td>
    <td style="padding:6px;text-align:center;font-size:11px;font-weight:700;">${esc(it.pts ?? "")}</td>
    <td style="padding:6px;text-align:center;font-size:11px;font-weight:700;">${it.answer ? esc(it.answer.toUpperCase()) : "—"}</td>
    <td style="padding:6px;font-size:10px;color:#555;">${esc(it.notes)}</td>
  </tr>`;
}

function photoGallery(photos: PhotoRef[], photoSrc: (i: number) => string): string {
  if (!photos.length) return "";
  const imgs = photos
    .map(
      (p, i) =>
        `<img src="${photoSrc(i)}" alt="${esc(p.name)}" style="max-width:180px;max-height:140px;border-radius:6px;border:1px solid #ddd;margin:4px;object-fit:cover;" />`
    )
    .join("");
  return `<div style="font-size:16px;font-weight:700;margin:24px 0 8px;color:${RED};">Photos (${photos.length})</div>
    <div style="display:flex;flex-wrap:wrap;gap:4px;">${imgs}</div>`;
}

function metaCell(label: string, value: unknown): string {
  return `<td style="padding:4px 10px;"><b>${label}:</b> ${esc(value)}</td>`;
}

// photoSrc maps a photo index to an <img src> — the stored signed URL for
// print/preview, or a `cid:` ref for emailed inline attachments.
export function renderReportHtml(
  type: ReportType,
  row: ReportRow,
  photoSrc: (i: number) => string = (i) => (row.photos?.[i]?.url ?? "")
): string {
  const accent = type === "lp_audit" ? BLUE : RED;
  const photos = row.photos ?? [];
  const earned = row.total_earned ?? 0;
  const possible = row.total_possible ?? (type === "lp_audit" ? 100 : 0);
  const pct =
    row.percentage != null
      ? Number(row.percentage).toFixed(1)
      : possible > 0
        ? (((earned as number) / (possible as number)) * 100).toFixed(1)
        : "0.0";

  let title: string;
  let meta: string;
  let body: string;

  if (type === "lp_audit") {
    title = "Loss Prevention Audit Report";
    meta = `<tr>
        ${metaCell("Auditor", row.auditor_name)}
        ${metaCell("Location", row.location)}
        ${metaCell("Date", row.audit_date)}
      </tr><tr>
        ${metaCell("Manager on Duty", row.manager_on_duty)}
        ${metaCell("Start", row.start_time)}
        ${metaCell("End", row.end_time)}
      </tr>`;
    const rows = sortItems(row.items ?? []).map(itemRow).join("");
    body = `<table>
      <tr style="background:${accent};color:white;font-size:11px;font-weight:700;">
        <td style="padding:6px 8px;">AUDIT ITEM</td>
        <td style="padding:6px;text-align:center;">PTS</td>
        <td style="padding:6px;text-align:center;">Y/N</td>
        <td style="padding:6px;">NOTES</td>
      </tr>${rows}
    </table>`;
  } else {
    title = "Restaurant Inspection Report";
    meta = `<tr>
        ${metaCell("Inspector", row.inspector_name)}
        ${metaCell("Location", row.location)}
        ${metaCell("Date", row.inspection_date)}
      </tr><tr>
        ${metaCell("Start", row.start_time)}
        ${metaCell("End", row.end_time)}
        ${metaCell("Person in Charge", row.person_in_charge)}
      </tr><tr>
        ${metaCell("Store Manager", row.store_manager)}
        ${metaCell("Health Inspection", row.health_inspection)}
        ${metaCell("Previous Score", row.previous_score)}
      </tr>`;
    const sections = row.sections ?? [];
    const secBlocks = sections
      .map((sec) => {
        const itemRows = sortItems(sec.items ?? []).map(itemRow).join("");
        return `<tr><td colspan="4" style="background:${accent};color:white;padding:8px 10px;font-weight:700;font-size:13px;">${esc(sec.title)} — ${esc(sec.earned ?? 0)}/${esc(sec.possible ?? 0)} pts</td></tr>
        <tr style="background:#f9f9f9;font-size:10px;font-weight:700;color:#777;">
          <td style="padding:4px 8px;">ITEM</td><td style="padding:4px;text-align:center;">PTS</td>
          <td style="padding:4px;text-align:center;">Y/N</td><td style="padding:4px;">NOTES</td>
        </tr>${itemRows}`;
      })
      .join("");
    const scoreRows = sections
      .map(
        (sec) =>
          `<tr style="border-bottom:1px solid #eee;"><td style="padding:6px 10px;font-size:12px;">${esc(sec.title)}</td>
        <td style="padding:6px;text-align:center;font-weight:700;color:${accent};">${esc(sec.earned ?? 0)}</td>
        <td style="padding:6px;text-align:center;color:#666;">${esc(sec.possible ?? 0)}</td></tr>`
      )
      .join("");
    body = `<table style="margin-bottom:24px;">${secBlocks}</table>
      <div style="font-size:16px;font-weight:700;margin-bottom:8px;color:${accent};">Score Card</div>
      <table style="max-width:400px;">
        <tr style="background:${accent};color:white;font-size:11px;font-weight:700;">
          <td style="padding:6px 10px;">CATEGORY</td><td style="padding:6px;text-align:center;">EARNED</td><td style="padding:6px;text-align:center;">POSSIBLE</td>
        </tr>${scoreRows}
        <tr style="background:#333;color:white;font-weight:700;">
          <td style="padding:8px 10px;">TOTAL</td>
          <td style="padding:8px;text-align:center;color:#ffcc00;">${esc(earned)}</td>
          <td style="padding:8px;text-align:center;">${esc(possible)}</td>
        </tr>
      </table>`;
  }

  return `<!DOCTYPE html><html><head><meta charset="UTF-8"><title>Guthrie's ${esc(title)}</title>
  <style>
    @page { size: letter; margin: 14mm; }
    *{ -webkit-print-color-adjust:exact; print-color-adjust:exact; }
    body{font-family:'Segoe UI',sans-serif;margin:0;padding:20px;}
    table{width:100%;border-collapse:collapse;}
    tr, img{ break-inside:avoid; page-break-inside:avoid; }
  </style>
  </head><body>
  <div style="text-align:center;border-bottom:3px solid ${accent};padding-bottom:16px;margin-bottom:20px;">
    <div style="font-size:28px;font-weight:900;color:${RED};">Guthrie's</div>
    <div style="font-size:9px;letter-spacing:3px;color:#888;text-transform:uppercase;">Golden Fried Chicken Fingers</div>
    <div style="font-size:20px;font-weight:700;margin-top:4px;color:${accent};">${esc(title)}</div>
  </div>
  <table style="margin-bottom:16px;font-size:12px;">${meta}</table>
  <div style="text-align:center;background:${accent};color:white;padding:12px;border-radius:6px;margin-bottom:20px;font-size:22px;font-weight:900;">
    TOTAL SCORE: ${esc(earned)} / ${esc(possible)} — ${pct}%
  </div>
  ${body}
  ${photoGallery(photos, photoSrc)}
  </body></html>`;
}

// Short human subject line for a re-emailed report.
export function reportSubject(type: ReportType, row: ReportRow): string {
  const pct = row.percentage != null ? `${Number(row.percentage).toFixed(1)}%` : "";
  return type === "lp_audit"
    ? `Loss Prevention Audit — ${row.location ?? ""} — ${pct}`
    : `Restaurant Inspection — ${row.location ?? ""} — ${pct}`;
}
