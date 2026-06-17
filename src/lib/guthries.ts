// Config + body->row mappers for the Guthrie's Operations Hub.
// Ported from the original n8n / Google Sheets version. Two form types
// (inspection, LP audit); R&M moved to First Choice. Storage target is now
// Supabase (see supabase/migrations/0001_init.sql) instead of Google Sheets.

export const LOCATIONS = [
  "Collierville",
  "Dexter",
  "Whitehaven",
  "Olive Branch",
  "Oxford",
] as const;

// Restaurant Inspections + Loss Prevention Audits both email this list.
export const EMAIL_RECIPIENTS =
  "brittany@burroughsrestaurantgroup.com,darius@burroughsrestaurantgroup.com,keon@burroughsrestaurantgroup.com,mark@burroughsrestaurantgroup.com,matt@burroughsrestaurantgroup.com,wstine@burroughsrestaurantgroup.com";
export const EMAIL_FROM = "withinreachintl@gmail.com";

export type FormType = "restaurant_inspection" | "lp_audit";

// Photo as stored on each row (jsonb element).
export interface PhotoRef {
  path: string; // Storage object path
  url: string; // long-lived signed URL
  name: string;
  mime: string;
}

export interface FormConfig {
  table: string;
  // builds the Supabase insert record (column -> value)
  record: (b: Body, photos: PhotoRef[]) => Record<string, unknown>;
  email?: { subject: (b: Body) => string };
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Body = any;

const str = (v: unknown) => (v === undefined || v === null ? "" : String(v));
// numeric-or-null: "" / undefined -> null, else Number()
const num = (v: unknown) => {
  if (v === undefined || v === null || v === "") return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
};

export const FORMS: Record<FormType, FormConfig> = {
  restaurant_inspection: {
    table: "inspections",
    email: {
      subject: (b) =>
        `Restaurant Inspection — ${str(b.location)} — ${str(b.percentage)}%`,
    },
    record: (b, photos) => ({
      inspection_date: str(b.date) || null,
      location: str(b.location),
      inspector_name: str(b.inspectorName) || null,
      store_manager: str(b.storeManager) || null,
      person_in_charge: str(b.personInCharge) || null,
      start_time: str(b.startTime) || null,
      end_time: str(b.endTime) || null,
      health_inspection: str(b.currentHealthInspection) || null,
      previous_score: str(b.previousInspectionScore) || null,
      total_earned: num(b.totalEarned),
      total_possible: num(b.totalPossible),
      percentage: num(b.percentage),
      sections: Array.isArray(b.sections) ? b.sections : [],
      photos: photos,
    }),
  },

  lp_audit: {
    table: "lp_audits",
    email: {
      subject: (b) =>
        `Loss Prevention Audit — ${str(b.location)} — ${str(b.percentage)}%`,
    },
    record: (b, photos) => ({
      audit_date: str(b.date) || null,
      location: str(b.location),
      auditor_name: str(b.auditorName) || null,
      manager_on_duty: str(b.managerOnDuty) || null,
      start_time: str(b.startTime) || null,
      end_time: str(b.endTime) || null,
      total_earned: num(b.totalEarned),
      total_possible: num(b.totalPossible),
      percentage: num(b.percentage),
      items: Array.isArray(b.items) ? b.items : [],
      photos: photos,
    }),
  },
};
