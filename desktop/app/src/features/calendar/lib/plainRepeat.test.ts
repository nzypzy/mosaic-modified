import { describe, expect, it } from "vitest";
import { parsePlainRepeat } from "./plainRepeat";
import { buildRule, occurrences } from "./recurrence";

// Monday, December 7, 2026.
const FROM = "2026-12-07";
const rule = (text: string) => { const result = parsePlainRepeat(text, FROM); return result && { rule: buildRule(result.recurrence), date: result.date }; };

describe("plain-words repeat", () => {
  it("understands monthly nth weekdays and moves the start to the first match", () => {
    expect(rule("every 2nd Tuesday")).toEqual({ rule: "FREQ=MONTHLY;BYDAY=2TU", date: "2026-12-08" });
    expect(rule("first Monday of each month")).toEqual({ rule: "FREQ=MONTHLY;BYDAY=1MO", date: "2026-12-07" }); // Dec 7 is itself the first Monday
    expect(rule("first Tuesday of each month")).toEqual({ rule: "FREQ=MONTHLY;BYDAY=1TU", date: "2027-01-05" }); // Dec 1 has passed
    expect(rule("last friday of the month")).toEqual({ rule: "FREQ=MONTHLY;BYDAY=-1FR", date: "2026-12-25" });
    expect(rule("every 3 months on the third wednesday")).toEqual({ rule: "FREQ=MONTHLY;INTERVAL=3;BYDAY=3WE", date: "2026-12-16" });
  });

  it("understands month days and the last day", () => {
    expect(rule("on the 15th of every month")).toEqual({ rule: "FREQ=MONTHLY", date: "2026-12-15" });
    expect(rule("monthly on the 1st")).toEqual({ rule: "FREQ=MONTHLY", date: "2027-01-01" });
    expect(rule("last day of the month")).toEqual({ rule: "FREQ=MONTHLY;BYMONTHDAY=-1", date: "2026-12-31" });
  });

  it("understands weekly days, weekdays and intervals", () => {
    expect(rule("weekdays")?.rule).toBe("FREQ=WEEKLY;BYDAY=MO,TU,WE,TH,FR");
    expect(rule("every Monday and Thursday")?.rule).toBe("FREQ=WEEKLY;BYDAY=MO,TH");
    expect(rule("every other week on Mon, Thu")?.rule).toBe("FREQ=WEEKLY;INTERVAL=2;BYDAY=MO,TH");
    expect(rule("tuesdays")?.rule).toBe("FREQ=WEEKLY;BYDAY=TU");
    expect(rule("every 2 weeks")?.rule).toBe("FREQ=WEEKLY;INTERVAL=2;BYDAY=MO");
    expect(rule("fortnightly")?.rule).toBe("FREQ=WEEKLY;INTERVAL=2;BYDAY=MO");
    expect(rule("daily")).toEqual({ rule: "FREQ=DAILY", date: FROM });
    expect(rule("every year")?.rule).toBe("FREQ=YEARLY");
  });

  it("understands when it ends", () => {
    expect(rule("every 3 months until 2027-06-30")?.rule).toBe("FREQ=MONTHLY;INTERVAL=3;UNTIL=20270630");
    expect(rule("daily for 10 times")?.rule).toBe("FREQ=DAILY;COUNT=10");
    expect(rule("every friday until March 31")?.rule).toBe("FREQ=WEEKLY;BYDAY=FR;UNTIL=20270331");
    expect(rule("weekly for six weeks")?.rule).toBe("FREQ=WEEKLY;BYDAY=MO;COUNT=6");
  });

  it("returns null for text it does not understand", () => {
    expect(parsePlainRepeat("whenever I feel like it", FROM)).toBeNull();
    expect(parsePlainRepeat("", FROM)).toBeNull();
  });

  it("produces rules the calendar can expand", () => {
    const result = parsePlainRepeat("every 2nd Tuesday", FROM)!;
    expect(occurrences(result.date, buildRule(result.recurrence), "2026-12-01", "2027-02-28")).toEqual(["2026-12-08", "2027-01-12", "2027-02-09"]);
  });
});
