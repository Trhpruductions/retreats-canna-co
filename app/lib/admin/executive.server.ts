// Executive Command Center (Specialization Phase 4): one page with the state
// of the whole company. Every section is computed from the real records and
// shown only to people whose role may see it. Nothing here is estimated.

import { calendarItems, type CalendarItem } from "~/lib/admin/calendar.server";
import { commandCenter } from "~/lib/admin/compliance-center.server";
import { legalOverview } from "~/lib/admin/legal.server";
import { addDays, todayInCompanyZone } from "~/lib/admin/records.server";
import { getCompanyProfile, FORMATION_STATUSES } from "~/lib/admin/registers.server";
import { can, type AdminUser } from "~/lib/auth.server";
import { all, first } from "~/lib/db.server";

export type CashMonth = { month: string; inCents: number; outCents: number; netCents: number; runningCents: number };

export type Executive = {
  today: string;
  company: { legalName: string; status: string; ownershipBp: number | null };
  cash: {
    contributedCents: number;
    paidCents: number;
    positionCents: number;
    pendingCents: number;
    last90OutCents: number;
    months: CashMonth[];
  } | null;
  compliance: {
    productsCleared: number;
    productsTotal: number;
    licensesActive: number;
    licensesAttention: number;
    actionsOverdue: number;
    alertsOpen: number;
    legalTotal: number;
    legalReviewed: number;
    legalReverify: number;
  } | null;
  work: { tasksOpen: number; tasksOverdue: number } | null;
  inquiriesNew: number | null;
  risksHigh: number | null;
  records: { contractsActive: number; insuranceActive: number; taxUpcoming: number } | null;
  deadlines: { overdue: CalendarItem[]; next30: CalendarItem[] } | null;
};

const monthKey = (iso: string) => iso.slice(0, 7);

export async function executiveView(actor: AdminUser): Promise<Executive> {
  const today = todayInCompanyZone();
  const profile = await getCompanyProfile(actor);
  const ownership = can(actor, "finance.read") ? ((await first<{ n: number }>("SELECT COALESCE(SUM(percent_bp), 0) AS n FROM ownership"))?.n ?? 0) : null;

  let cash: Executive["cash"] = null;
  if (can(actor, "finance.read")) {
    const ins = await all<{ m: string; c: number }>("SELECT substr(contrib_date, 1, 7) AS m, SUM(amount_cents) AS c FROM contributions GROUP BY m");
    const outs = await all<{ m: string; c: number }>("SELECT substr(txn_date, 1, 7) AS m, SUM(amount_cents) AS c FROM expenses WHERE status = 'paid' GROUP BY m");
    const pending = (await first<{ c: number }>("SELECT COALESCE(SUM(amount_cents), 0) AS c FROM expenses WHERE status = 'pending'"))?.c ?? 0;
    const last90 = (await first<{ c: number }>("SELECT COALESCE(SUM(amount_cents), 0) AS c FROM expenses WHERE status = 'paid' AND txn_date >= ?", addDays(today, -90)))?.c ?? 0;
    const inMap = new Map(ins.map((r) => [r.m, r.c]));
    const outMap = new Map(outs.map((r) => [r.m, r.c]));
    // Running total from the first recorded month; the table shows the last 12.
    const keys = [...new Set([...inMap.keys(), ...outMap.keys()])].sort();
    const months: CashMonth[] = [];
    let running = 0;
    if (keys.length) {
      const end = monthKey(today);
      for (let m = keys[0]; m <= end; ) {
        const inCents = inMap.get(m) ?? 0;
        const outCents = outMap.get(m) ?? 0;
        running += inCents - outCents;
        months.push({ month: m, inCents, outCents, netCents: inCents - outCents, runningCents: running });
        const [y, mo] = m.split("-").map(Number);
        m = mo === 12 ? `${y + 1}-01` : `${y}-${String(mo + 1).padStart(2, "0")}`;
      }
    }
    const contributed = ins.reduce((n, r) => n + r.c, 0);
    const paid = outs.reduce((n, r) => n + r.c, 0);
    cash = { contributedCents: contributed, paidCents: paid, positionCents: contributed - paid, pendingCents: pending, last90OutCents: last90, months: months.slice(-12) };
  }

  let compliance: Executive["compliance"] = null;
  let records: Executive["records"] = null;
  let risksHigh: number | null = null;
  if (can(actor, "operations.read")) {
    const [c, l] = await Promise.all([commandCenter(actor), legalOverview(actor)]);
    compliance = {
      productsCleared: c.counts.productsCleared,
      productsTotal: c.products.length,
      licensesActive: c.counts.licensesActive,
      licensesAttention: c.counts.licensesAttention,
      actionsOverdue: c.counts.actionsOverdue,
      alertsOpen: c.counts.alertsOpen,
      legalTotal: l.total,
      legalReviewed: l.reviewed,
      legalReverify: l.reverifyDue,
    };
    risksHigh = (await first<{ n: number }>("SELECT COUNT(*) AS n FROM risks WHERE severity IN ('high','critical') AND status NOT IN ('closed','mitigated')"))?.n ?? 0;
  }
  if (can(actor, "documents.read")) {
    records = {
      contractsActive: (await first<{ n: number }>("SELECT COUNT(*) AS n FROM contracts WHERE status IN ('signed','active')"))?.n ?? 0,
      insuranceActive: (await first<{ n: number }>("SELECT COUNT(*) AS n FROM insurance_policies WHERE status = 'active'"))?.n ?? 0,
      taxUpcoming: can(actor, "finance.read") ? ((await first<{ n: number }>("SELECT COUNT(*) AS n FROM tax_filings WHERE status IN ('upcoming','prepared')"))?.n ?? 0) : 0,
    };
  }

  let work: Executive["work"] = null;
  let deadlines: Executive["deadlines"] = null;
  if (can(actor, "tasks.read")) {
    work = {
      tasksOpen: (await first<{ n: number }>("SELECT COUNT(*) AS n FROM tasks WHERE status NOT IN ('completed','cancelled')"))?.n ?? 0,
      tasksOverdue: (await first<{ n: number }>("SELECT COUNT(*) AS n FROM tasks WHERE status NOT IN ('completed','cancelled') AND due_date < ?", today))?.n ?? 0,
    };
    const items = await calendarItems(actor, addDays(today, -60), addDays(today, 30));
    deadlines = { overdue: items.filter((i) => i.overdue), next30: items.filter((i) => i.date >= today && i.source !== "event") };
  }
  const inquiriesNew = can(actor, "inquiries.read") ? ((await first<{ n: number }>("SELECT COUNT(*) AS n FROM inquiries WHERE status = 'new'"))?.n ?? 0) : null;

  return {
    today,
    company: { legalName: profile.legalName, status: FORMATION_STATUSES[profile.formationStatus] ?? profile.formationStatus, ownershipBp: ownership },
    cash,
    compliance,
    work,
    inquiriesNew,
    risksHigh,
    records,
    deadlines,
  };
}
