import { describe, expect, it } from "vitest";
import { buildRule, describeRule, nthWeekdayOf, occurrences, parseRule } from "./recurrence";

describe("recurrence rules", () => {
  it("reads and writes RRULE strings", () => {
    expect(parseRule("FREQ=WEEKLY;BYDAY=FR,MO,WE")).toEqual({ freq: "WEEKLY", interval: 1, byDay: ["MO", "WE", "FR"] });
    expect(parseRule("RRULE:FREQ=MONTHLY;BYDAY=-1FR;UNTIL=20261231")).toEqual({ freq: "MONTHLY", interval: 1, byNthDay: { n: -1, day: "FR" }, until: "2026-12-31" });
    expect(parseRule("FREQ=HOURLY")).toBeNull();
    expect(parseRule("")).toBeNull();
    expect(buildRule({ freq: "WEEKLY", interval: 2, byDay: ["FR"], count: 5 })).toBe("FREQ=WEEKLY;INTERVAL=2;BYDAY=FR;COUNT=5");
    expect(buildRule({ freq: "MONTHLY", interval: 1, byNthDay: { n: 2, day: "TU" }, until: "2027-01-31" })).toBe("FREQ=MONTHLY;BYDAY=2TU;UNTIL=20270131");
  });

  it("a one-off event happens once", () => {
    expect(occurrences("2026-12-03", null, "2026-12-01", "2026-12-31")).toEqual(["2026-12-03"]);
    expect(occurrences("2026-11-03", null, "2026-12-01", "2026-12-31")).toEqual([]);
  });

  it("every Mon, Wed, Fri", () => {
    expect(occurrences("2026-12-02", "FREQ=WEEKLY;BYDAY=MO,WE,FR", "2026-12-01", "2026-12-13"))
      .toEqual(["2026-12-02", "2026-12-04", "2026-12-07", "2026-12-09", "2026-12-11"]);
  });

  it("every 2 weeks on Friday, starting mid-range", () => {
    expect(occurrences("2026-12-04", "FREQ=WEEKLY;INTERVAL=2;BYDAY=FR", "2026-12-01", "2027-01-15"))
      .toEqual(["2026-12-04", "2026-12-18", "2027-01-01", "2027-01-15"]);
    // Looking at a later month still keeps the 2-week rhythm.
    expect(occurrences("2026-12-04", "FREQ=WEEKLY;INTERVAL=2;BYDAY=FR", "2027-02-01", "2027-02-28"))
      .toEqual(["2027-02-12", "2027-02-26"]);
  });

  it("last Friday of the month, and the 2nd Tuesday", () => {
    expect(occurrences("2026-12-25", "FREQ=MONTHLY;BYDAY=-1FR", "2026-12-01", "2027-03-31"))
      .toEqual(["2026-12-25", "2027-01-29", "2027-02-26", "2027-03-26"]);
    expect(occurrences("2026-12-08", "FREQ=MONTHLY;BYDAY=2TU", "2026-12-01", "2027-02-28"))
      .toEqual(["2026-12-08", "2027-01-12", "2027-02-09"]);
  });

  it("monthly on day 31 skips short months; last day of the month works", () => {
    expect(occurrences("2027-01-31", "FREQ=MONTHLY", "2027-01-01", "2027-04-30")).toEqual(["2027-01-31", "2027-03-31"]);
    expect(occurrences("2027-01-31", "FREQ=MONTHLY;BYMONTHDAY=-1", "2027-01-01", "2027-04-30"))
      .toEqual(["2027-01-31", "2027-02-28", "2027-03-31", "2027-04-30"]);
  });

  it("stops at the end date or after a number of times, and skips removed dates", () => {
    expect(occurrences("2026-12-01", "FREQ=DAILY;UNTIL=20261203", "2026-11-01", "2026-12-31")).toEqual(["2026-12-01", "2026-12-02", "2026-12-03"]);
    expect(occurrences("2026-12-01", "FREQ=DAILY;COUNT=3", "2026-12-02", "2026-12-31")).toEqual(["2026-12-02", "2026-12-03"]);
    expect(occurrences("2026-12-01", "FREQ=DAILY;COUNT=3", "2026-12-01", "2026-12-31", ["2026-12-02"])).toEqual(["2026-12-01", "2026-12-03"]);
  });

  it("yearly, and leap days only in leap years", () => {
    expect(occurrences("2024-02-29", "FREQ=YEARLY", "2024-01-01", "2028-12-31")).toEqual(["2024-02-29", "2028-02-29"]);
  });

  it("describes rules in plain words", () => {
    expect(describeRule(null)).toBe("Does not repeat");
    expect(describeRule("FREQ=WEEKLY;BYDAY=MO,WE,FR")).toBe("Every Mon, Wed, Fri");
    expect(describeRule("FREQ=WEEKLY;BYDAY=MO,TU,WE,TH,FR")).toBe("Every weekday");
    expect(describeRule("FREQ=WEEKLY;INTERVAL=2;BYDAY=FR")).toBe("Every 2 weeks on Fri");
    expect(describeRule("FREQ=MONTHLY;BYDAY=-1FR;UNTIL=20261231")).toBe("Monthly on the last Fri, until Dec 31, 2026");
    expect(describeRule("FREQ=MONTHLY", "2026-12-15")).toBe("Monthly on day 15");
    expect(describeRule("FREQ=DAILY;COUNT=10")).toBe("Every day, 10 times");
  });

  it("offers the nth weekday of a start date", () => {
    expect(nthWeekdayOf("2026-12-08")).toEqual({ n: 2, day: "TU" });
    expect(nthWeekdayOf("2026-12-25")).toEqual({ n: -1, day: "FR" });
  });
});
