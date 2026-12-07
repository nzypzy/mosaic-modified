// Calendar reminders for the desktop app: reads "Mosaic Data/Calendar", works out which reminders are due
// (rules by event type), respects quiet hours and sends a morning digest. Runs in the main process so it
// works while Mosaic sits in the tray.
const fs = require("node:fs");
const path = require("node:path");

// ---------------------------------------------------------------------------------------------
// Recurrence (RRULE subset). Keep in sync with app/src/features/calendar/lib/recurrence.ts.
// ---------------------------------------------------------------------------------------------
const DAY_MS = 86_400_000;
const WEEKDAYS = ["SU", "MO", "TU", "WE", "TH", "FR", "SA"];
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const TIME = /^\d{2}:\d{2}$/;

const dayNumber = (date) => { const [y, m, d] = date.split("-").map(Number); return Date.UTC(y, m - 1, d) / DAY_MS; };
const fromDayNumber = (day) => new Date(day * DAY_MS).toISOString().slice(0, 10);
const addDays = (date, days) => fromDayNumber(dayNumber(date) + days);
const parts = (date) => { const [y, m, d] = date.split("-").map(Number); return { y, m, d, weekday: new Date(dayNumber(date) * DAY_MS).getUTCDay() }; };
const daysInMonth = (y, m) => new Date(Date.UTC(y, m, 0)).getUTCDate();

function parseRule(rule) {
  if (!rule || typeof rule !== "string") return null;
  const fields = new Map(rule.replace(/^RRULE:/i, "").split(";").map((part) => { const [k, v = ""] = part.split("="); return [k.trim().toUpperCase(), v.trim().toUpperCase()]; }));
  const freq = fields.get("FREQ");
  if (!["DAILY", "WEEKLY", "MONTHLY", "YEARLY"].includes(freq)) return null;
  const result = { freq, interval: Math.max(1, Math.min(99, Number(fields.get("INTERVAL") || 1) || 1)) };
  const byDay = fields.get("BYDAY");
  if (byDay) {
    const nth = /^([+-]?\d)(SU|MO|TU|WE|TH|FR|SA)$/.exec(byDay);
    if (freq === "MONTHLY" && nth) { const n = Number(nth[1]); if (n === -1 || (n >= 1 && n <= 5)) result.byNthDay = { n, day: nth[2] }; }
    else { const days = byDay.split(",").filter((day) => WEEKDAYS.includes(day)); if (days.length) result.byDay = days; }
  }
  const monthDay = Number(fields.get("BYMONTHDAY"));
  if (Number.isInteger(monthDay) && (monthDay === -1 || (monthDay >= 1 && monthDay <= 31))) result.byMonthDay = monthDay;
  const until = /^(\d{4})(\d{2})(\d{2})/.exec(fields.get("UNTIL") || "");
  if (until) result.until = `${until[1]}-${until[2]}-${until[3]}`;
  const count = Number(fields.get("COUNT"));
  if (Number.isInteger(count) && count > 0) result.count = Math.min(count, 999);
  return result;
}

function nthWeekdayOfMonth(y, m, n, weekday) {
  if (n > 0) { const first = new Date(Date.UTC(y, m - 1, 1)).getUTCDay(); const day = 1 + ((weekday - first + 7) % 7) + (n - 1) * 7; return day <= daysInMonth(y, m) ? day : null; }
  const last = daysInMonth(y, m);
  return last - ((new Date(Date.UTC(y, m - 1, last)).getUTCDay() - weekday + 7) % 7);
}

function matches(rule, start, date) {
  const s = parts(start); const t = parts(date); const diff = dayNumber(date) - dayNumber(start);
  if (diff < 0) return false;
  if (rule.freq === "DAILY") return diff % rule.interval === 0;
  if (rule.freq === "WEEKLY") {
    const days = rule.byDay?.length ? rule.byDay : [WEEKDAYS[s.weekday]];
    if (!days.includes(WEEKDAYS[t.weekday])) return false;
    const monday = (value, weekday) => dayNumber(value) - ((weekday + 6) % 7);
    return Math.round((monday(date, t.weekday) - monday(start, s.weekday)) / 7) % rule.interval === 0;
  }
  if (rule.freq === "MONTHLY") {
    if (((t.y - s.y) * 12 + (t.m - s.m)) % rule.interval !== 0) return false;
    if (rule.byNthDay) return t.d === nthWeekdayOfMonth(t.y, t.m, rule.byNthDay.n, WEEKDAYS.indexOf(rule.byNthDay.day));
    const wanted = rule.byMonthDay ?? s.d;
    return wanted === -1 ? t.d === daysInMonth(t.y, t.m) : t.d === wanted;
  }
  return (t.y - s.y) % rule.interval === 0 && t.m === s.m && t.d === s.d;
}

function occurrences(start, rrule, from, to, skip = []) {
  if (!DATE.test(start) || !DATE.test(from) || !DATE.test(to) || from > to) return [];
  const rule = parseRule(rrule);
  const skipped = new Set(skip);
  if (!rule) return start >= from && start <= to && !skipped.has(start) ? [start] : [];
  const last = rule.until && rule.until < to ? rule.until : to;
  const result = [];
  let seen = 0;
  const first = rule.count ? dayNumber(start) : Math.max(dayNumber(start), dayNumber(from));
  const end = Math.min(dayNumber(last), first + 366 * 30);
  for (let day = first; day <= end; day += 1) {
    const date = fromDayNumber(day);
    if (!matches(rule, start, date)) continue;
    seen += 1;
    if (rule.count && seen > rule.count) break;
    if (date >= from && !skipped.has(date)) result.push(date);
  }
  return result;
}

// ---------------------------------------------------------------------------------------------
// Reminder rules by event type (from the requirements):
//   meeting   : 1 day before at 9:00 + 15 min before (all-day: morning of, 8:00)
//   deadline  : 3 days before 9:00, 1 day before 9:00, morning of 8:00; then in the morning digest until done
//   routine   : at its time each occurrence (9:00 if all day) + 17:00 nudge if not done
//   follow-up : one reminder at its time (9:00 if all day); snooze 1 h / tomorrow / next week
//   holiday   : one heads-up the day before at 9:00 (and it shows in that morning's digest)
//   other     : repeating weekly/monthly: 2 days before 9:00 + morning of 8:00; one-off: 15 min before or morning of
// ---------------------------------------------------------------------------------------------
const localTime = (date, time) => new Date(`${date}T${time}:00`).getTime();
const localDate = (ms) => { const d = new Date(ms); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; };

function reminderTimes(event, date) {
  const timed = !event.allDay && TIME.test(event.startTime || "");
  const start = timed ? localTime(date, event.startTime) : null;
  const at = (offsetDays, time) => localTime(addDays(date, offsetDays), time);
  const list = [];
  const add = (slot, when, label) => list.push({ key: `${event.id}|${date}|${slot}`, eventId: event.id, date, at: when, label });
  switch (event.type) {
    case "meeting":
      add("day-before", at(-1, "09:00"), "Tomorrow");
      if (timed) add("15-min", start - 15 * 60_000, "In 15 minutes"); else add("morning", at(0, "08:00"), "Today");
      break;
    case "deadline":
      add("3-days", at(-3, "09:00"), "Due in 3 days");
      add("1-day", at(-1, "09:00"), "Due tomorrow");
      add("morning", at(0, "08:00"), "Due today");
      break;
    case "routine":
      add("time", timed ? start : at(0, "09:00"), "Now");
      add("end-of-day", at(0, "17:00"), "Not done yet");
      break;
    case "follow-up":
      add("once", timed ? start : at(0, "09:00"), "Follow up");
      break;
    case "holiday":
      add("day-before", at(-1, "09:00"), "Holiday tomorrow");
      break;
    default: {
      const rule = parseRule(event.rrule);
      if (rule && (rule.freq === "WEEKLY" || rule.freq === "MONTHLY")) {
        add("2-days", at(-2, "09:00"), "In 2 days");
        add("morning", at(0, "08:00"), "Today");
      } else if (timed) add("15-min", start - 15 * 60_000, "In 15 minutes");
      else add("morning", at(0, "08:00"), "Today");
    }
  }
  return list;
}

function normalizeEvent(record) {
  const data = record && record.data;
  if (!data || typeof record.id !== "string" || typeof data.date !== "string" || !DATE.test(data.date)) return null;
  const strings = (value) => Array.isArray(value) ? value.filter((item) => typeof item === "string") : [];
  const startTime = typeof data.startTime === "string" && TIME.test(data.startTime) ? data.startTime : "";
  return {
    id: record.id,
    title: String(data.title || record.title || "Untitled event").slice(0, 200),
    type: ["meeting", "deadline", "routine", "follow-up", "holiday", "other"].includes(data.type) ? data.type : "other",
    date: data.date,
    allDay: data.allDay === true || !startTime,
    startTime,
    rrule: typeof data.rrule === "string" ? data.rrule : "",
    exdates: strings(data.exdates),
    doneDates: strings(data.doneDates),
  };
}

function readEvents(calendarDirectory) {
  if (!calendarDirectory || !fs.existsSync(calendarDirectory)) return [];
  return fs.readdirSync(calendarDirectory, { withFileTypes: true })
    .filter((entry) => entry.isFile() && entry.name.toLowerCase().endsWith(".json"))
    .flatMap((entry) => {
      try {
        const event = normalizeEvent(JSON.parse(fs.readFileSync(path.join(calendarDirectory, entry.name), "utf8")));
        return event ? [event] : [];
      } catch { return []; }
    });
}

const MINUTES = (time) => { const [h, m] = time.split(":").map(Number); return h * 60 + m; };

function inQuietHours(ms, settings) {
  if (!settings.quietEnabled) return false;
  const d = new Date(ms);
  const now = d.getHours() * 60 + d.getMinutes();
  const start = MINUTES(settings.quietStart);
  const end = MINUTES(settings.quietEnd);
  return start <= end ? now >= start && now < end : now >= start || now < end;
}

const CATCH_UP_MS = 12 * 3_600_000;

/** Reminders that should show now: not fired, not done, not too old, and outside quiet hours. */
function dueReminders(events, state, now, settings) {
  if (inQuietHours(now, settings)) return [];
  const today = localDate(now);
  const due = [];
  for (const event of events) {
    for (const date of occurrences(event.date, event.rrule, addDays(today, -1), addDays(today, 4), event.exdates)) {
      if (event.doneDates.includes(date)) continue;
      for (const reminder of reminderTimes(event, date)) {
        if (state.fired[reminder.key] || state.snoozed[reminder.key]) continue;
        if (reminder.at <= now && now - reminder.at < CATCH_UP_MS) due.push({ ...reminder, title: event.title, type: event.type, time: event.allDay ? "" : event.startTime });
      }
    }
  }
  for (const [key, snooze] of Object.entries(state.snoozed)) {
    const event = events.find((item) => item.id === snooze.eventId);
    if (!event || event.doneDates.includes(snooze.date)) { delete state.snoozed[key]; continue; }
    if (snooze.until <= now) due.push({ key, eventId: event.id, date: snooze.date, at: snooze.until, label: "Snoozed reminder", title: event.title, type: event.type, time: event.allDay ? "" : event.startTime });
  }
  return due.sort((a, b) => a.at - b.at);
}

/** Today's events and overdue deadlines (last 14 days, not done) for the morning digest. */
function digestFor(events, now) {
  const today = localDate(now);
  const todayItems = [];
  const overdue = [];
  for (const event of events) {
    for (const date of occurrences(event.date, event.rrule, addDays(today, -14), today, event.exdates)) {
      if (event.doneDates.includes(date)) continue;
      const item = { eventId: event.id, date, title: event.title, type: event.type, time: event.allDay ? "" : event.startTime };
      if (date === today) todayItems.push(item);
      else if (event.type === "deadline") overdue.push(item);
    }
  }
  todayItems.sort((a, b) => a.time.localeCompare(b.time));
  overdue.sort((a, b) => a.date.localeCompare(b.date));
  return { date: today, today: todayItems, overdue };
}

const DEFAULT_SETTINGS = { enabled: true, quietEnabled: true, quietStart: "21:00", quietEnd: "07:00", digestEnabled: true, digestTime: "08:00" };

function normalizeSettings(value) {
  const input = value && typeof value === "object" ? value : {};
  const time = (candidate, fallback) => typeof candidate === "string" && TIME.test(candidate) ? candidate : fallback;
  return {
    enabled: input.enabled !== false,
    quietEnabled: input.quietEnabled !== false,
    quietStart: time(input.quietStart, DEFAULT_SETTINGS.quietStart),
    quietEnd: time(input.quietEnd, DEFAULT_SETTINGS.quietEnd),
    digestEnabled: input.digestEnabled !== false,
    digestTime: time(input.digestTime, DEFAULT_SETTINGS.digestTime),
  };
}

/** Snooze presets: minutes, or "tomorrow" (9:00) / "next-week" (same weekday next week, 9:00). */
function snoozeUntil(choice, now) {
  if (choice === "tomorrow") return localTime(addDays(localDate(now), 1), "09:00");
  if (choice === "next-week") return localTime(addDays(localDate(now), 7), "09:00");
  const minutes = Number(choice);
  return now + Math.max(5, Math.min(24 * 60, Number.isFinite(minutes) ? minutes : 60)) * 60_000;
}

class EventReminders {
  constructor({ getCalendarDirectory, getSettings, statePath, notify, extraDigest = () => ({}), now = () => Date.now(), intervalMs = 60_000 }) {
    Object.assign(this, { getCalendarDirectory, getSettings, statePath, notify, extraDigest, now, intervalMs });
    this.timer = null;
    this.state = this.readState();
  }

  readState() {
    try {
      const saved = JSON.parse(fs.readFileSync(this.statePath, "utf8"));
      return { fired: saved.fired && typeof saved.fired === "object" ? saved.fired : {}, snoozed: saved.snoozed && typeof saved.snoozed === "object" ? saved.snoozed : {}, digestSentOn: typeof saved.digestSentOn === "string" ? saved.digestSentOn : "" };
    } catch { return { fired: {}, snoozed: {}, digestSentOn: "" }; }
  }

  writeState() {
    try {
      fs.mkdirSync(path.dirname(this.statePath), { recursive: true });
      fs.writeFileSync(this.statePath, JSON.stringify(this.state), { encoding: "utf8", mode: 0o600 });
    } catch (error) { console.error("Could not save the reminder state:", error); }
  }

  start() {
    if (this.timer) return;
    this.timer = setInterval(() => this.tick(), this.intervalMs);
    this.timer.unref?.();
    setTimeout(() => this.tick(), 5_000).unref?.();
  }

  stop() { clearInterval(this.timer); this.timer = null; }

  /** One check: fires due reminders (grouped) and the morning digest. Returns what it sent. */
  tick() {
    const settings = normalizeSettings(this.getSettings());
    if (!settings.enabled) return { reminders: [], digest: null };
    const now = this.now();
    const events = readEvents(this.getCalendarDirectory());
    const reminders = dueReminders(events, this.state, now, settings);
    for (const reminder of reminders) { this.state.fired[reminder.key] = now; delete this.state.snoozed[reminder.key]; }
    let digest = null;
    const today = localDate(now);
    if (settings.digestEnabled && this.state.digestSentOn !== today && now >= localTime(today, settings.digestTime) && !inQuietHours(now, settings)) {
      digest = { ...digestFor(events, now), ...this.extraDigest() };
      this.state.digestSentOn = today;
    }
    // Forget fired reminders older than 30 days.
    for (const [key, at] of Object.entries(this.state.fired)) if (now - at > 30 * DAY_MS) delete this.state.fired[key];
    if (reminders.length || digest) this.writeState();
    if (reminders.length) this.notify({ kind: "reminders", items: reminders });
    if (digest) this.notify({ kind: "digest", ...digest });
    return { reminders, digest };
  }

  snooze(reminder, choice) {
    if (!reminder || typeof reminder.key !== "string" || typeof reminder.eventId !== "string" || !DATE.test(reminder.date || "")) throw new Error("Choose a reminder to snooze.");
    this.state.snoozed[reminder.key] = { eventId: reminder.eventId, date: reminder.date, until: snoozeUntil(choice, this.now()) };
    this.writeState();
    return this.state.snoozed[reminder.key].until;
  }

  /** Today's digest on request (Dashboard / tray), without marking it sent. */
  digestNow() {
    return { ...digestFor(readEvents(this.getCalendarDirectory()), this.now()), ...this.extraDigest() };
  }
}

module.exports = { EventReminders, occurrences, parseRule, reminderTimes, dueReminders, digestFor, inQuietHours, normalizeSettings, snoozeUntil, DEFAULT_SETTINGS };
