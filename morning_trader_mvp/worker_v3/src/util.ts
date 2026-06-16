export function todayISO(): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Shanghai",
    year: "numeric",
    month: "2-digit",
    day: "2-digit"
  }).formatToParts(new Date());
  const get = (type: string) => parts.find((p) => p.type === type)?.value || "";
  return `${get("year")}-${get("month")}-${get("day")}`;
}

export function normalizeDate(value: string | null | undefined): string {
  const raw = (value || "").trim();
  if (!raw) return todayISO();
  if (/^\d{4}-\d{2}-\d{2}$/.test(raw)) return raw;
  const compact = raw.match(/^(\d{4})(\d{2})(\d{2})$/);
  if (compact) return `${compact[1]}-${compact[2]}-${compact[3]}`;
  throw new Error(`日期格式非法：${raw}，请使用 YYYY-MM-DD 或 YYYYMMDD`);
}

export function autoPhase(now = new Date()): string {
  const hm = shanghaiHourMinute(now);
  if (hm < 930) return "925";
  if (hm < 940) return "935";
  return "intraday";
}

function shanghaiHourMinute(now: Date): number {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Shanghai",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false
  }).formatToParts(now);
  const get = (type: string) => Number(parts.find((p) => p.type === type)?.value || 0);
  return get("hour") * 100 + get("minute");
}

export function jsonResponse(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data, null, 2), {
    status,
    headers: {
      "content-type": "application/json; charset=utf-8",
      "cache-control": "no-store"
    }
  });
}

export function htmlResponse(html: string, status = 200): Response {
  return new Response(html, {
    status,
    headers: {
      "content-type": "text/html; charset=utf-8",
      "cache-control": "no-store"
    }
  });
}

export function textResponse(text: string, status = 200): Response {
  return new Response(text, {
    status,
    headers: {
      "content-type": "text/plain; charset=utf-8",
      "cache-control": "no-store"
    }
  });
}

export function esc(value: unknown): string {
  return String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

export function toNumber(value: unknown): number | null {
  if (value === null || value === undefined || value === "") return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

export function uniq<T>(items: T[]): T[] {
  return [...new Set(items)];
}

export function quoteOpenGapPct(q: { open: number | null; prev_close: number | null }): number | null {
  if (q.open === null || q.prev_close === null || q.prev_close === 0) return null;
  return (q.open / q.prev_close - 1) * 100;
}

export function isRed(q: { pct_chg: number | null }): boolean {
  return q.pct_chg !== null && q.pct_chg > 0;
}

export function isNuke(q: { pct_chg: number | null; open: number | null; prev_close: number | null }): boolean {
  const vals = [q.pct_chg, quoteOpenGapPct(q)].filter((x): x is number => x !== null);
  return vals.length > 0 && Math.min(...vals) <= -8.0;
}

export function highOpenLowGo(q: { price: number | null; open: number | null; prev_close: number | null }): boolean {
  const gap = quoteOpenGapPct(q);
  return gap !== null && q.price !== null && q.open !== null && gap >= 1.0 && q.price < q.open * 0.985;
}

export function namesMatch(a: string, b: string): boolean {
  const left = normalizeStockName(a);
  const right = normalizeStockName(b);
  return Boolean(left && right && (left === right || left.includes(right) || right.includes(left)));
}

export function normalizeStockName(name: string): string {
  return String(name || "").normalize("NFKC").toUpperCase().replace(/\s+/g, "");
}
