import { describe, expect, it } from "vitest";
import { officialStatusFromSource, parseImplementationTime, plannedProgressPercent, warningForTask } from "@/lib/calculations";

describe("strategy calculations", () => {
  it("parses implementation period", () => {
    const parsed = parseImplementationTime("2026.04-2030.12");
    expect(parsed.startDate?.getFullYear()).toBe(2026);
    expect(parsed.endDate?.getFullYear()).toBe(2030);
  });

  it("keeps tasks without progress as not started", () => {
    expect(officialStatusFromSource("□待启动 □进行中 □已完成", 0)).toBe("待启动");
  });

  it("calculates linear planned progress", () => {
    const progress = plannedProgressPercent(new Date("2026-01-01"), new Date("2026-12-31"), new Date("2026-07-01"));
    expect(progress).toBeGreaterThan(45);
    expect(progress).toBeLessThan(55);
  });

  it("flags overdue and lagging high priority task", () => {
    const result = warningForTask({
      status: "待启动",
      progressPercent: 0,
      plannedProgressPercent: 100,
      priority: "高",
      endDate: new Date("2026-06-30"),
      today: new Date("2026-07-13")
    });
    expect(result.riskLevel).toBe("高");
    expect(result.warningTypes).toContain("已逾期");
    expect(result.warningTypes).toContain("高优先级进度滞后");
  });
});
