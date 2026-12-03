/** 服务端通用日期小工具（统一按北京时间 Asia/Shanghai UTC+8 计算，YYYY-MM-DD） */
export const pad2 = (n: number) => String(n).padStart(2, "0");

const BEIJING_OFFSET_MS = 8 * 60 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;

function toBeijingWall(d: Date): Date {
  return new Date(d.getTime() + BEIJING_OFFSET_MS);
}

export function dayFmt(d: Date): string {
  const bj = toBeijingWall(d);
  return `${bj.getUTCFullYear()}-${pad2(bj.getUTCMonth() + 1)}-${pad2(bj.getUTCDate())}`;
}

export function addDays(d: Date, n: number): Date {
  return new Date(d.getTime() + n * DAY_MS);
}

/** 所在周的周一（按北京时间判定星期几） */
export function mondayOf(d: Date): Date {
  const bj = toBeijingWall(d);
  const wd = (bj.getUTCDay() + 6) % 7;
  return addDays(d, -wd);
}

/** 根据 YYYY-MM-DD 返回中文星期几（与服务器时区无关） */
export function weekdayCn(day: string): string {
  const d = new Date(`${day}T12:00:00Z`);
  return ["日", "一", "二", "三", "四", "五", "六"][d.getUTCDay()] ?? "";
}

export const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;
