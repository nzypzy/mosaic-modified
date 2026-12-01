import { describe, expect, it } from "vitest";
import type { ArchivedMeeting } from "@/features/meetings/types/meeting";
import { chartDays, formatMoney, meetingDurationMinutes, meetingEstimateUsd, meetingUsage, modelName, periodBounds, requestUsage, type UsageLogEntry } from "./usageEstimates";

const meeting = (overrides: Partial<ArchivedMeeting> & Record<string, unknown>) => ({ id: "m", title: "Sync", date: "2026-12-01", meeting_type: "Internal", location: "", summary: "", items: [], ...overrides }) as unknown as ArchivedMeeting;

describe("usage estimates", () => {
  it("works out meeting length from duration, start/end time or transcript", () => {
    expect(meetingDurationMinutes(meeting({ duration_minutes: 45 }))).toBe(45);
    expect(meetingDurationMinutes(meeting({ duration_seconds: 600 }))).toBe(10);
    expect(meetingDurationMinutes(meeting({ start_time: "09:00", end_time: "10:30" }))).toBe(90);
    expect(meetingDurationMinutes(meeting({}))).toBe(30);
  });

  it("estimates a one-hour meeting if paid: Groq audio + Claude Sonnet minutes + Haiku details", () => {
    const hour = meetingEstimateUsd(60);
    expect(hour.groq).toBeCloseTo(0.04, 5);
    // Sonnet: (12,000 + 4,000) in × $2/M + 2,500 out × $10/M = $0.057; Haiku: 13,000 × $1/M + 300 × $5/M = $0.0145
    expect(hour.claude).toBeCloseTo(0.0715, 4);
    expect(hour.total).toBeCloseTo(0.1115, 4);
  });

  it("summarises recorded meetings only, newest first", () => {
    const summary = meetingUsage([
      meeting({ id: "a", date: "2026-11-02", duration_minutes: 60 }),
      meeting({ id: "b", date: "2026-12-01", duration_minutes: 30 }),
      meeting({ id: "c", date: "2026-12-05", status: "scheduled" }),
    ]);
    expect(summary.count).toBe(2);
    expect(summary.minutes).toBe(90);
    expect(summary.averageMinutes).toBe(45);
    expect(summary.rows.map((row) => row.id)).toEqual(["b", "a"]);
    expect(summary.perHourUsd).toBeCloseTo(summary.totalUsd / 1.5, 6);
  });

  it("groups logged AI requests by feature, model and day", () => {
    const at = (day: string) => new Date(`${day}T10:00:00`).getTime();
    const entry = (day: string, feature: string, model: string, costUsd: number, ok = true): UsageLogEntry => ({ at: at(day), feature, model, inputTokens: 100, outputTokens: 50, cacheReadTokens: 0, cacheWriteTokens: 850, costUsd, durationMs: 1000, ok });
    const usage = requestUsage([entry("2026-12-01", "Meeting minutes", "claude-sonnet-5-5", 0.05), entry("2026-12-01", "Ask Echo", "claude-sonnet-5-5", 0.02), entry("2026-12-02", "Meeting minutes", "claude-haiku-4-5", 0.01, false)], ["2026-12-01", "2026-12-02"]);
    expect(usage.requests).toBe(3);
    expect(usage.failed).toBe(1);
    expect(usage.tokens).toBe(3000);
    expect(usage.costUsd).toBeCloseTo(0.08, 6);
    expect(usage.byFeature.map((row) => [row.name, row.requests])).toEqual([["Meeting minutes", 2], ["Ask Echo", 1]]);
    expect(usage.byModel.map((row) => row.name)).toEqual(["Sonnet 5.5", "Haiku 4.5"]);
    expect(usage.daily).toEqual([{ day: "2026-12-01", requests: 2, costUsd: 0.07 }, { day: "2026-12-02", requests: 1, costUsd: 0.01 }]);
  });

  it("handles periods, chart days, model names and money", () => {
    expect(periodBounds({ kind: "month" }, "2026-12-15")).toEqual({ from: "2026-12-01", to: "2026-12-15" });
    expect(periodBounds({ kind: "30days" }, "2026-12-15")).toEqual({ from: "2026-11-16", to: "2026-12-15" });
    expect(periodBounds({ kind: "all" }, "2026-12-15")).toBeNull();
    expect(chartDays({ from: "2026-12-01", to: "2026-12-03" }, "2026-12-15")).toEqual(["2026-12-01", "2026-12-02", "2026-12-03"]);
    expect(chartDays(null, "2026-12-15")).toHaveLength(30);
    expect(modelName("claude-opus-5-5")).toBe("Opus 5.5");
    expect(formatMoney(0.1115, 57)).toBe("₱6.36");
    expect(formatMoney(0, 57)).toBe("₱0.00");
  });
});
