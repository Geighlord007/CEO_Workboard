import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { addDays, dayFmt, mondayOf } from "../helpers";

/**
 * 日期计算测试。
 * 线上机器默认零时区，本机是中国时区。这里的用例把进程时区切到零时区，
 * 复现「北京时间 0 点到 8 点，服务器还以为是昨天」的问题。
 *
 * 标了 it.fails 的用例描述的是修复后应有的行为：现在失败是预期，
 * 修好之后把 it.fails 改回 it，它就成了回归测试。
 */

const originalTz = process.env.TZ;

afterEach(() => {
  if (originalTz === undefined) delete process.env.TZ;
  else process.env.TZ = originalTz;
});

/** 北京时间 2026-12-01（周二）00:30，对应 UTC 2026-11-30 16:30 */
const beijingEarlyMorning = new Date("2026-11-30T16:30:00Z");
/** 北京时间 2026-11-30（周一）02:00，对应 UTC 2026-11-29（周日）18:00 */
const beijingMondayEarlyMorning = new Date("2026-11-29T18:00:00Z");

describe("在零时区的服务器上（线上默认情况）", () => {
  beforeEach(() => {
    process.env.TZ = "UTC";
  });

  it("白天的时间没有问题：北京时间 10 点等于 UTC 2 点", () => {
    expect(dayFmt(new Date("2026-12-01T02:00:00Z"))).toBe("2026-12-01");
  });

  it("已修复：北京时间凌晨也算成北京的日期", () => {
    expect(dayFmt(beijingEarlyMorning)).toBe("2026-12-01");
  });

  it("已修复：周一凌晨算出的本周一是当天", () => {
    expect(dayFmt(mondayOf(beijingMondayEarlyMorning))).toBe("2026-11-30");
  });

  it("已修复：跨日的加减也不会跑偏", () => {
    expect(dayFmt(addDays(beijingEarlyMorning, 1))).toBe("2026-12-02");
  });
});

describe("在中国时区的机器上（本地开发情况）", () => {
  beforeEach(() => {
    process.env.TZ = "Asia/Shanghai";
  });

  it("凌晨的日期是对的", () => {
    expect(dayFmt(beijingEarlyMorning)).toBe("2026-12-01");
  });

  it("周一凌晨算出的本周一是当天", () => {
    expect(dayFmt(mondayOf(beijingMondayEarlyMorning))).toBe("2026-11-30");
  });
});
