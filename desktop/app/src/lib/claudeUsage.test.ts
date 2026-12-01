import { describe, expect, it } from "vitest";
import { formatAsOf, usageLabel, usageLevel, windowPercent, type ClaudeUsage } from "./claudeUsage";

const now = new Date(2026, 11, 1, 10, 0).getTime();
const usage: ClaudeUsage = { status: "allowed", limitType: "five_hour", fiveHour: { utilization: 0.153, resetsAt: now + 3_600_000 }, sevenDay: { utilization: 0.78, resetsAt: now + 5 * 86_400_000 }, observedAt: now - 5 * 60_000 };

describe("Claude usage display", () => {
  it("labels both windows", () => {
    expect(usageLabel(usage, now)).toBe("5h 15% · week 78%");
  });

  it("colours by level and notices a reset window", () => {
    expect(usageLevel(usage.fiveHour, now)).toBe("ok");
    expect(usageLevel(usage.sevenDay, now)).toBe("warn");
    expect(usageLevel({ utilization: 0.92, resetsAt: null }, now)).toBe("high");
    expect(windowPercent({ utilization: 0.95, resetsAt: now - 1 }, now)).toBeNull();
    expect(usageLabel({ ...usage, fiveHour: { utilization: 0.95, resetsAt: now - 1 } }, now)).toBe("5h reset · week 78%");
  });

  it("says how old the reading is", () => {
    expect(formatAsOf(usage.observedAt, now)).toBe("5 min ago");
    expect(formatAsOf(now - 20_000, now)).toBe("just now");
    expect(formatAsOf(now - 3 * 3_600_000, now)).toBe("3 h ago");
  });
});
