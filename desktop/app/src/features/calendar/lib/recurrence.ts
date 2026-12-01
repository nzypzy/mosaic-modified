// Recurrence for calendar events, stored as an iCalendar RRULE (RFC 5545) subset:
// FREQ=DAILY|WEEKLY|MONTHLY|YEARLY; INTERVAL; BYDAY (MO,WE or 2TU / -1FR for monthly); BYMONTHDAY; UNTIL; COUNT.
// Dates are local calendar days ("YYYY-MM-DD"); the maths uses UTC days so daylight saving never shifts a day.

export type Frequency = "DAILY" | "WEEKLY" | "MONTHLY" | "YEARLY";
export type Weekday = "SU" | "MO" | "TU" | "WE" | "TH" | "FR" | "SA";
export const WEEKDAYS: Weekday[] = ["SU", "MO", "TU", "WE", "TH", "FR", "SA"];
const WEEKDAY_NAMES: Record<Weekday, string> = { SU: "Sun", MO: "Mon", TU: "Tue", WE: "Wed", TH: "Thu", FR: "Fri", SA: "Sat" };
const ORDINALS: Record<number, string> = { 1: "first", 2: "second", 3: "third", 4: "fourth", 5: "fifth", [-1]: "last" };

export type Recurrence = {
  freq: Frequency;
  interval: number;
  /** WEEKLY: the days of the week. */
  byDay?: Weekday[];
  /** MONTHLY: "the 2nd Tuesday" = { n: 2, day: "TU" }; last = -1. */
  byNthDay?: { n: number; day: Weekday };
  /** MONTHLY: day of the month; -1 = last day. */
  byMonthDay?: number;
  until?: string;
  count?: number;
};

const DAY_MS = 86_400_000;
const DATE = /^\d{4}-\d{2}-\d{2}$/;

export function dayNumber(date: string) {
  const [y, m, d] = date.split("-").map(Number);
  return Date.UTC(y, m - 1, d) / DAY_MS;
}

export function dateFromDayNumber(day: number) {
  return new Date(day * DAY_MS).toISOString().slice(0, 10);
}

export function addDays(date: string, days: number) {
  return dateFromDayNumber(dayNumber(date) + days);
}

function parts(date: string) {
  const [y, m, d] = date.split("-").map(Number);
  return { y, m, d, weekday: new Date(dayNumber(date) * DAY_MS).getUTCDay() };
}

function daysInMonth(y: number, m: number) {
  return new Date(Date.UTC(y, m, 0)).getUTCDate();
}

/** Reads an RRULE string ("FREQ=WEEKLY;BYDAY=MO,WE,FR"). Returns null for empty or unsupported rules. */
export function parseRule(rule: string | null | undefined): Recurrence | null {
  if (!rule) return null;
  const fields = new Map(rule.replace(/^RRULE:/i, "").split(";").map((part) => {
    const [key, value = ""] = part.split("=");
    return [key.trim().toUpperCase(), value.trim().toUpperCase()] as const;
  }));
  const freq = fields.get("FREQ") as Frequency | undefined;
  if (!freq || !["DAILY", "WEEKLY", "MONTHLY", "YEARLY"].includes(freq)) return null;
  const interval = Math.max(1, Math.min(99, Number(fields.get("INTERVAL") || 1) || 1));
  const result: Recurrence = { freq, interval };
  const byDay = fields.get("BYDAY");
  if (byDay) {
    const nth = /^([+-]?\d)(SU|MO|TU|WE|TH|FR|SA)$/.exec(byDay);
    if (freq === "MONTHLY" && nth) {
      const n = Number(nth[1]);
      if (n === -1 || (n >= 1 && n <= 5)) result.byNthDay = { n, day: nth[2] as Weekday };
    } else {
      const days = byDay.split(",").filter((day): day is Weekday => (WEEKDAYS as string[]).includes(day));
      if (days.length) result.byDay = WEEKDAYS.filter((day) => days.includes(day));
    }
  }
  const monthDay = Number(fields.get("BYMONTHDAY"));
  if (Number.isInteger(monthDay) && (monthDay === -1 || (monthDay >= 1 && monthDay <= 31))) result.byMonthDay = monthDay;
  const until = /^(\d{4})(\d{2})(\d{2})/.exec(fields.get("UNTIL") || "");
  if (until) result.until = `${until[1]}-${until[2]}-${until[3]}`;
  const count = Number(fields.get("COUNT"));
  if (Number.isInteger(count) && count > 0) result.count = Math.min(count, 999);
  return result;
}

/** Writes a Recurrence back to an RRULE string. */
export function buildRule(recurrence: Recurrence): string {
  const fields = [`FREQ=${recurrence.freq}`];
  if (recurrence.interval > 1) fields.push(`INTERVAL=${recurrence.interval}`);
  if (recurrence.freq === "WEEKLY" && recurrence.byDay?.length) fields.push(`BYDAY=${recurrence.byDay.join(",")}`);
  if (recurrence.freq === "MONTHLY" && recurrence.byNthDay) fields.push(`BYDAY=${recurrence.byNthDay.n}${recurrence.byNthDay.day}`);
  else if (recurrence.freq === "MONTHLY" && recurrence.byMonthDay) fields.push(`BYMONTHDAY=${recurrence.byMonthDay}`);
  if (recurrence.until && DATE.test(recurrence.until)) fields.push(`UNTIL=${recurrence.until.replaceAll("-", "")}`);
  else if (recurrence.count) fields.push(`COUNT=${recurrence.count}`);
  return fields.join(";");
}

function nthWeekdayOfMonth(y: number, m: number, n: number, weekday: number) {
  if (n > 0) {
    const first = new Date(Date.UTC(y, m - 1, 1)).getUTCDay();
    const day = 1 + ((weekday - first + 7) % 7) + (n - 1) * 7;
    return day <= daysInMonth(y, m) ? day : null;
  }
  const last = daysInMonth(y, m);
  const lastWeekday = new Date(Date.UTC(y, m - 1, last)).getUTCDay();
  return last - ((lastWeekday - weekday + 7) % 7);
}

/** Does the rule (starting on `start`) produce `date`? Ignores UNTIL / COUNT. */
function matches(recurrence: Recurrence, start: string, date: string) {
  const s = parts(start);
  const t = parts(date);
  const diff = dayNumber(date) - dayNumber(start);
  if (diff < 0) return false;
  switch (recurrence.freq) {
    case "DAILY":
      return diff % recurrence.interval === 0;
    case "WEEKLY": {
      const days = recurrence.byDay?.length ? recurrence.byDay : [WEEKDAYS[s.weekday]];
      if (!days.includes(WEEKDAYS[t.weekday])) return false;
      // Weeks start on Monday (RFC 5545 default).
      const mondayOf = (value: string, weekday: number) => dayNumber(value) - ((weekday + 6) % 7);
      const weeks = Math.round((mondayOf(date, t.weekday) - mondayOf(start, s.weekday)) / 7);
      return weeks % recurrence.interval === 0;
    }
    case "MONTHLY": {
      const months = (t.y - s.y) * 12 + (t.m - s.m);
      if (months % recurrence.interval !== 0) return false;
      if (recurrence.byNthDay) return t.d === nthWeekdayOfMonth(t.y, t.m, recurrence.byNthDay.n, WEEKDAYS.indexOf(recurrence.byNthDay.day));
      const wanted = recurrence.byMonthDay ?? s.d;
      if (wanted === -1) return t.d === daysInMonth(t.y, t.m);
      return t.d === wanted;
    }
    case "YEARLY":
      return (t.y - s.y) % recurrence.interval === 0 && t.m === s.m && t.d === s.d;
  }
}

const MAX_SCAN_DAYS = 366 * 30;

/**
 * The dates the event happens on between `from` and `to` (inclusive), oldest first.
 * A non-repeating event happens only on its start date. `skip` removes single occurrences.
 */
export function occurrences(start: string, rule: string | null | undefined, from: string, to: string, skip: string[] = []): string[] {
  if (!DATE.test(start) || !DATE.test(from) || !DATE.test(to) || from > to) return [];
  const recurrence = parseRule(rule);
  const skipped = new Set(skip);
  if (!recurrence) return start >= from && start <= to && !skipped.has(start) ? [start] : [];
  const last = recurrence.until && recurrence.until < to ? recurrence.until : to;
  const result: string[] = [];
  let seen = 0;
  // COUNT counts from the first occurrence, so scan from the start; otherwise jump close to `from`.
  const first = recurrence.count ? dayNumber(start) : Math.max(dayNumber(start), dayNumber(from));
  const end = Math.min(dayNumber(last), first + MAX_SCAN_DAYS);
  for (let day = first; day <= end; day += 1) {
    const date = dateFromDayNumber(day);
    if (!matches(recurrence, start, date)) continue;
    seen += 1;
    if (recurrence.count && seen > recurrence.count) break;
    if (date >= from && !skipped.has(date)) result.push(date);
  }
  return result;
}

function formatDate(date: string) {
  return new Date(`${date}T12:00:00`).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
}

/** Plain-words summary, e.g. "Every Mon, Wed, Fri" or "Every 2 months on the last Friday, until Dec 31, 2026". */
export function describeRule(rule: string | null | undefined, start?: string): string {
  const recurrence = parseRule(rule);
  if (!recurrence) return "Does not repeat";
  const every = (unit: string) => recurrence.interval > 1 ? `Every ${recurrence.interval} ${unit}s` : "";
  let text: string;
  switch (recurrence.freq) {
    case "DAILY":
      text = every("day") || "Every day";
      break;
    case "WEEKLY": {
      const days = recurrence.byDay?.length ? recurrence.byDay : start ? [WEEKDAYS[parts(start).weekday]] : [];
      const weekdays = days.length === 5 && !days.includes("SA") && !days.includes("SU");
      const list = weekdays ? "weekdays" : days.map((day) => WEEKDAY_NAMES[day]).join(", ");
      text = recurrence.interval > 1 ? `${every("week")} on ${list}` : weekdays ? "Every weekday" : `Every ${list}`;
      break;
    }
    case "MONTHLY": {
      const on = recurrence.byNthDay
        ? `the ${ORDINALS[recurrence.byNthDay.n]} ${WEEKDAY_NAMES[recurrence.byNthDay.day]}`
        : (recurrence.byMonthDay ?? (start ? parts(start).d : 1)) === -1 ? "the last day" : `day ${recurrence.byMonthDay ?? (start ? parts(start).d : 1)}`;
      text = `${every("month") || "Monthly"} on ${on}`;
      break;
    }
    case "YEARLY":
      text = every("year") || "Every year";
      break;
  }
  if (recurrence.until) text += `, until ${formatDate(recurrence.until)}`;
  else if (recurrence.count) text += `, ${recurrence.count} times`;
  return text;
}

/** "the 2nd Tuesday" style option for a start date (used by the monthly picker). */
export function nthWeekdayOf(start: string): { n: number; day: Weekday } {
  const { y, m, d, weekday } = parts(start);
  const n = d + 7 > daysInMonth(y, m) ? -1 : Math.ceil(d / 7);
  return { n, day: WEEKDAYS[weekday] };
}

export function describeNth(nth: { n: number; day: Weekday }) {
  return `the ${ORDINALS[nth.n]} ${WEEKDAY_NAMES[nth.day]}`;
}
