// "Type it in plain words" for the event repeat: "every 2nd Tuesday", "weekdays", "every other week on Mon and Thu",
// "last Friday of the month", "on the 15th of every month", "every 3 months until 2027-06-30", "daily for 10 times".
// Local and instant (no AI). Returns the rule and, when the rule depends on it, the start date moved to the first match.
import { WEEKDAYS, type Frequency, type Recurrence, type Weekday } from "./recurrence";

export type PlainRepeat = { recurrence: Recurrence; date: string };

const DAY_WORDS: Array<[RegExp, Weekday]> = [
  [/\bsun(day)?s?\b/, "SU"], [/\bmon(day)?s?\b/, "MO"], [/\btue(s|sday)?s?\b/, "TU"], [/\bwed(nesday)?s?\b/, "WE"],
  [/\bthu(r|rs|rsday)?s?\b/, "TH"], [/\bfri(day)?s?\b/, "FR"], [/\bsat(urday)?s?\b/, "SA"],
];
const ORDINAL: Record<string, number> = { first: 1, "1st": 1, second: 2, "2nd": 2, third: 3, "3rd": 3, fourth: 4, "4th": 4, fifth: 5, "5th": 5, last: -1 };
const NUMBER: Record<string, number> = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12 };
const UNIT: Record<string, Frequency> = { day: "DAILY", week: "WEEKLY", month: "MONTHLY", year: "YEARLY" };
const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];

const weekdayOf = (date: string) => WEEKDAYS[new Date(`${date}T12:00:00Z`).getUTCDay()];
const daysIn = (y: number, m: number) => new Date(Date.UTC(y, m, 0)).getUTCDate();
const iso = (y: number, m: number, d: number) => `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;

function num(value: string) {
  return NUMBER[value] ?? Number(value);
}

/** The nth (or last) given weekday of a month, or null when the month has no such day. */
function nthWeekday(y: number, m: number, n: number, day: Weekday) {
  const target = WEEKDAYS.indexOf(day);
  if (n === -1) {
    const last = daysIn(y, m);
    const lastDay = new Date(Date.UTC(y, m - 1, last)).getUTCDay();
    return iso(y, m, last - ((lastDay - target + 7) % 7));
  }
  const first = new Date(Date.UTC(y, m - 1, 1)).getUTCDay();
  const d = 1 + ((target - first + 7) % 7) + (n - 1) * 7;
  return d <= daysIn(y, m) ? iso(y, m, d) : null;
}

/** First month-based date on or after `from` (checks up to 24 months ahead). */
function nextInMonths(from: string, pick: (y: number, m: number) => string | null) {
  let y = Number(from.slice(0, 4));
  let m = Number(from.slice(5, 7));
  for (let step = 0; step < 24; step += 1) {
    const date = pick(y, m);
    if (date && date >= from) return date;
    m += 1;
    if (m > 12) { m = 1; y += 1; }
  }
  return from;
}

function parseUntil(text: string, from: string): string | undefined {
  const isoDate = /\buntil\s+(\d{4}-\d{2}-\d{2})\b/.exec(text);
  if (isoDate) return isoDate[1];
  const named = /\buntil\s+([a-z]{3})[a-z]*\.?\s+(\d{1,2})(?:st|nd|rd|th)?(?:,?\s+(\d{4}))?/.exec(text);
  if (!named || !MONTHS.includes(named[1])) return undefined;
  const month = MONTHS.indexOf(named[1]) + 1;
  let year = named[3] ? Number(named[3]) : Number(from.slice(0, 4));
  let date = iso(year, month, Math.min(Number(named[2]), daysIn(year, month)));
  if (!named[3] && date < from) { year += 1; date = iso(year, month, Math.min(Number(named[2]), daysIn(year, month))); }
  return date;
}

export function parsePlainRepeat(input: string, from: string): PlainRepeat | null {
  const text = ` ${input.toLowerCase().replace(/[,;]/g, " ").replace(/\s+/g, " ").trim()} `;
  if (!text.trim()) return null;
  const until = parseUntil(text, from);
  const countMatch = /\b(?:for\s+)?(\d+|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve)\s+(?:times|occurrences)\b/.exec(text) || /\bfor\s+(\d+|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve)\s+(?:days|weeks|months|years)\b/.exec(text);
  const count = countMatch ? Math.max(1, Math.min(999, num(countMatch[1]))) : undefined;
  const ends = { ...(until ? { until } : {}), ...(!until && count ? { count } : {}) };
  const rule = text.replace(/\b(until|for)\b.*$/, " ");

  const days = DAY_WORDS.filter(([pattern]) => pattern.test(rule)).map(([, day]) => day);
  const everyN = /\bevery\s+(\d+|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|other)\s+(day|week|month|year)s?\b/.exec(rule);
  const interval = everyN ? (everyN[1] === "other" ? 2 : Math.max(1, Math.min(99, num(everyN[1])))) : 1;

  // "2nd Tuesday (of every month)", "last Friday of the month", "every first Monday".
  const nth = /\b(first|1st|second|2nd|third|3rd|fourth|4th|fifth|5th|last)\s+(sun|mon|tue|wed|thu|fri|sat)[a-z]*\b/.exec(rule);
  if (nth) {
    const n = ORDINAL[nth[1]];
    const day = DAY_WORDS.find(([pattern]) => pattern.test(nth[2]))![1];
    const months = everyN?.[2] === "month" ? interval : 1;
    return { recurrence: { freq: "MONTHLY", interval: months, byNthDay: { n, day }, ...ends }, date: nextInMonths(from, (y, m) => nthWeekday(y, m, n, day)) };
  }
  // "last day of the month".
  if (/\blast day\b/.test(rule)) {
    return { recurrence: { freq: "MONTHLY", interval: everyN?.[2] === "month" ? interval : 1, byMonthDay: -1, ...ends }, date: nextInMonths(from, (y, m) => iso(y, m, daysIn(y, m))) };
  }
  // "on the 15th (of every month)", "monthly on the 1st".
  const monthDay = /\b(?:on\s+)?(?:the\s+)?(\d{1,2})(?:st|nd|rd|th)\b/.exec(rule);
  if (monthDay && (/\bmonth/.test(rule) || /\bevery\b/.test(rule)) && !/\b(day|week|year)s?\b/.test(rule.replace(/\bmonth\w*/g, ""))) {
    const d = Math.min(31, Math.max(1, Number(monthDay[1])));
    return { recurrence: { freq: "MONTHLY", interval: everyN?.[2] === "month" ? interval : 1, ...ends }, date: nextInMonths(from, (y, m) => d <= daysIn(y, m) ? iso(y, m, d) : null) };
  }
  // "weekdays", "every weekday", "Mon to Fri".
  if (/\bweekdays?\b/.test(rule) || /\bmon(day)?\s*(-|to|through|–)\s*fri(day)?\b/.test(rule)) {
    return { recurrence: { freq: "WEEKLY", interval: everyN?.[2] === "week" ? interval : 1, byDay: ["MO", "TU", "WE", "TH", "FR"], ...ends }, date: from };
  }
  // "every Monday and Thursday", "every other week on Fri", "Tuesdays".
  if (days.length && (!everyN || everyN[2] === "week")) {
    return { recurrence: { freq: "WEEKLY", interval, byDay: WEEKDAYS.filter((day) => days.includes(day)), ...ends }, date: from };
  }
  if (everyN) {
    const freq = UNIT[everyN[2]];
    return { recurrence: { freq, interval, ...(freq === "WEEKLY" ? { byDay: [weekdayOf(from)] } : {}), ...ends }, date: from };
  }
  const simple: Array<[RegExp, Frequency]> = [[/\b(daily|every day)\b/, "DAILY"], [/\b(weekly|every week)\b/, "WEEKLY"], [/\b(monthly|every month)\b/, "MONTHLY"], [/\b(yearly|annually|every year)\b/, "YEARLY"], [/\bfortnightly\b/, "WEEKLY"]];
  for (const [pattern, freq] of simple) {
    if (pattern.test(rule)) return { recurrence: { freq, interval: /fortnightly/.test(rule) ? 2 : 1, ...(freq === "WEEKLY" ? { byDay: [weekdayOf(from)] } : {}), ...ends }, date: from };
  }
  return null;
}

/** For the hint under the box. */
export const PLAIN_REPEAT_EXAMPLES = ["every 2nd Tuesday", "weekdays", "every other week on Mon and Thu", "last Friday of the month", "on the 15th of every month", "every 3 months until 2027-06-30", "daily for 10 times"];

// Kept for callers that want to show the first date in words.
export function firstDateNote(previous: string, next: string) {
  return previous === next ? "" : `Start moved to ${next}, the first matching day.`;
}
