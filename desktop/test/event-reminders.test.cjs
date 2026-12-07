const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const test = require("node:test");
const { EventReminders, occurrences, reminderTimes, dueReminders, digestFor, inQuietHours, normalizeSettings, snoozeUntil } = require("../src/event-reminders.cjs");

const at = (date, time) => new Date(`${date}T${time}:00`).getTime();
const event = (overrides) => ({ id: "e1", title: "Event", type: "other", date: "2026-12-10", allDay: true, startTime: "", rrule: "", exdates: [], doneDates: [], ...overrides });
const quietOff = normalizeSettings({ quietEnabled: false });
const fresh = () => ({ fired: {}, snoozed: {}, digestSentOn: "" });

test("recurrence copy matches the app's rules", () => {
  assert.deepEqual(occurrences("2026-12-02", "FREQ=WEEKLY;BYDAY=MO,WE,FR", "2026-12-01", "2026-12-13"), ["2026-12-02", "2026-12-04", "2026-12-07", "2026-12-09", "2026-12-11"]);
  assert.deepEqual(occurrences("2026-12-04", "FREQ=WEEKLY;INTERVAL=2;BYDAY=FR", "2027-02-01", "2027-02-28"), ["2027-02-12", "2027-02-26"]);
  assert.deepEqual(occurrences("2026-12-25", "FREQ=MONTHLY;BYDAY=-1FR", "2026-12-01", "2027-02-28"), ["2026-12-25", "2027-01-29", "2027-02-26"]);
  assert.deepEqual(occurrences("2027-01-31", "FREQ=MONTHLY;BYMONTHDAY=-1", "2027-01-01", "2027-03-31"), ["2027-01-31", "2027-02-28", "2027-03-31"]);
  assert.deepEqual(occurrences("2026-12-01", "FREQ=DAILY;COUNT=3", "2026-12-01", "2026-12-31", ["2026-12-02"]), ["2026-12-01", "2026-12-03"]);
});

test("reminder rules by type", () => {
  const slots = (e) => reminderTimes(e, e.date).map((r) => [r.key.split("|")[2], r.at]);
  assert.deepEqual(slots(event({ type: "meeting", allDay: false, startTime: "14:00" })), [["day-before", at("2026-12-09", "09:00")], ["15-min", at("2026-12-10", "13:45")]]);
  assert.deepEqual(slots(event({ type: "deadline" })), [["3-days", at("2026-12-07", "09:00")], ["1-day", at("2026-12-09", "09:00")], ["morning", at("2026-12-10", "08:00")]]);
  assert.deepEqual(slots(event({ type: "routine", allDay: false, startTime: "10:30" })), [["time", at("2026-12-10", "10:30")], ["end-of-day", at("2026-12-10", "17:00")]]);
  assert.deepEqual(slots(event({ type: "follow-up" })), [["once", at("2026-12-10", "09:00")]]);
  assert.deepEqual(slots(event({ type: "holiday" })), [["day-before", at("2026-12-09", "09:00")]]);
  assert.deepEqual(slots(event({ rrule: "FREQ=WEEKLY" })), [["2-days", at("2026-12-08", "09:00")], ["morning", at("2026-12-10", "08:00")]]);
  assert.deepEqual(slots(event({ allDay: false, startTime: "09:00" })), [["15-min", at("2026-12-10", "08:45")]]);
});

test("due reminders: fire once, skip done occurrences, never too old", () => {
  const meeting = event({ type: "meeting", allDay: false, startTime: "14:00" });
  const state = fresh();
  const due = dueReminders([meeting], state, at("2026-12-10", "13:50"), quietOff);
  assert.deepEqual(due.map((r) => r.key), ["e1|2026-12-10|15-min"]);
  state.fired[due[0].key] = Date.now();
  assert.equal(dueReminders([meeting], state, at("2026-12-10", "13:55"), quietOff).length, 0);
  assert.equal(dueReminders([{ ...meeting, doneDates: ["2026-12-10"] }], fresh(), at("2026-12-10", "13:50"), quietOff).length, 0);
  // The day-before reminder is more than 12 hours old by then and is not shown late.
  assert.ok(!dueReminders([meeting], fresh(), at("2026-12-10", "13:50"), quietOff).some((r) => r.key.endsWith("day-before")));
});

test("quiet hours hold reminders until they end", () => {
  const settings = normalizeSettings({ quietStart: "21:00", quietEnd: "07:00" });
  assert.equal(inQuietHours(at("2026-12-10", "23:00"), settings), true);
  assert.equal(inQuietHours(at("2026-12-10", "06:59"), settings), true);
  assert.equal(inQuietHours(at("2026-12-10", "07:00"), settings), false);
  const late = event({ allDay: false, startTime: "23:30" });
  assert.equal(dueReminders([late], fresh(), at("2026-12-10", "23:20"), settings).length, 0);
  assert.equal(dueReminders([late], fresh(), at("2026-12-11", "07:01"), settings).length, 1);
});

test("snoozes come back at the chosen time", () => {
  const now = at("2026-12-10", "10:00");
  assert.equal(snoozeUntil("60", now), at("2026-12-10", "11:00"));
  assert.equal(snoozeUntil("tomorrow", now), at("2026-12-11", "09:00"));
  assert.equal(snoozeUntil("next-week", now), at("2026-12-17", "09:00"));
  const followUp = event({ type: "follow-up" });
  const state = fresh();
  state.fired["e1|2026-12-10|once"] = now;
  state.snoozed["e1|2026-12-10|once"] = { eventId: "e1", date: "2026-12-10", until: at("2026-12-10", "11:00") };
  assert.equal(dueReminders([followUp], state, at("2026-12-10", "10:30"), quietOff).length, 0);
  assert.equal(dueReminders([followUp], state, at("2026-12-10", "11:00"), quietOff)[0].label, "Snoozed reminder");
});

test("morning digest lists today and overdue deadlines", () => {
  const digest = digestFor([
    event({ id: "a", title: "Standup", type: "routine", date: "2026-12-01", rrule: "FREQ=DAILY", allDay: false, startTime: "09:00" }),
    event({ id: "b", title: "Report", type: "deadline", date: "2026-12-08" }),
    event({ id: "c", title: "Done one", type: "deadline", date: "2026-12-07", doneDates: ["2026-12-07"] }),
  ], at("2026-12-10", "08:00"));
  assert.deepEqual(digest.today.map((item) => item.title), ["Standup"]);
  assert.deepEqual(digest.overdue.map((item) => item.title), ["Report"]);
});

test("EventReminders reads the Calendar folder, groups reminders and sends the digest once a day", () => {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), "mosaic-reminders-"));
  const calendar = path.join(folder, "Calendar");
  fs.mkdirSync(calendar);
  const write = (id, data) => fs.writeFileSync(path.join(calendar, `${id}.json`), JSON.stringify({ id, feature: "events", title: data.title, data }));
  write("m1", { title: "Vendor call", type: "meeting", date: "2026-12-10", startTime: "09:00", rrule: "", exdates: [], doneDates: [] });
  write("f1", { title: "Ping finance", type: "follow-up", date: "2026-12-10", startTime: "08:50", rrule: "", exdates: [], doneDates: [] });
  fs.writeFileSync(path.join(calendar, "broken.json"), "{ not json");
  let now = at("2026-12-10", "08:50");
  const sent = [];
  const reminders = new EventReminders({ getCalendarDirectory: () => calendar, getSettings: () => ({ quietEnabled: false, digestTime: "08:00" }), statePath: path.join(folder, "state.json"), notify: (payload) => sent.push(payload), extraDigest: () => ({ clickUpOverdue: 2 }), now: () => now });
  reminders.tick();
  assert.equal(sent.length, 2);
  assert.deepEqual(sent[0].items.map((item) => item.title), ["Vendor call", "Ping finance"]);
  assert.equal(sent[1].kind, "digest");
  assert.equal(sent[1].clickUpOverdue, 2);
  now = at("2026-12-10", "08:51");
  reminders.tick();
  assert.equal(sent.length, 2, "nothing is sent twice");
  // The state survives a restart.
  const again = new EventReminders({ getCalendarDirectory: () => calendar, getSettings: () => ({ quietEnabled: false }), statePath: path.join(folder, "state.json"), notify: (payload) => sent.push(payload), now: () => now });
  again.tick();
  assert.equal(sent.length, 2);
  fs.rmSync(folder, { recursive: true, force: true });
});

test("reminders can be turned off", () => {
  const sent = [];
  const reminders = new EventReminders({ getCalendarDirectory: () => null, getSettings: () => ({ enabled: false }), statePath: path.join(os.tmpdir(), "unused-state.json"), notify: (payload) => sent.push(payload) });
  assert.deepEqual(reminders.tick(), { reminders: [], digest: null });
  assert.equal(sent.length, 0);
});
