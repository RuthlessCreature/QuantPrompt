import type { DailyBar, MinuteBar, PoolSnapshot, PoolStock, Quote, StockPlan } from "./types";
import { namesMatch, toNumber } from "./util";

export interface Loaded<T> {
  value: T;
  fetchedAt: number;
  ttlMs: number;
  ok: boolean;
  error?: string;
}

interface TextCacheEntry {
  text: string;
  fetchedAt: number;
  expiresAt: number;
}

const textCache = new Map<string, TextCacheEntry>();
const HEADERS = {
  "user-agent": "Mozilla/5.0 morning-trader-v3/0.3",
  "referer": "https://finance.qq.com/"
};

export async function loadTencentQuotes(stocks: StockPlan[], aliases: Record<string, string>): Promise<Record<string, Quote>> {
  const queryItems: Array<{ marketCode: string; planName: string; rawCode: string }> = [];
  for (const st of stocks) {
    for (const code of candidateCodes(st, aliases)) {
      const marketCode = toTencentMarketCode(code);
      if (marketCode) queryItems.push({ marketCode, planName: st.name, rawCode: code });
    }
  }
  if (!queryItems.length) return {};

  const candidatesByPlanName: Record<string, Quote[]> = {};
  for (let i = 0; i < queryItems.length; i += 60) {
    const batch = queryItems.slice(i, i + 60);
    const url = `https://qt.gtimg.cn/q=${batch.map((x) => x.marketCode).join(",")}`;
    const resp = await fetch(url, { headers: HEADERS });
    if (!resp.ok) continue;
    const text = await decodeTencentResponse(resp);
    const parsed = parseTencentResponse(text);
    const codeToPlanName = Object.fromEntries(batch.map((x) => [x.rawCode, x.planName]));
    for (const [code, quote] of Object.entries(parsed)) {
      const planName = codeToPlanName[code];
      if (!planName) continue;
      quote.source = "tencent";
      (candidatesByPlanName[planName] ||= []).push(quote);
    }
  }

  const out: Record<string, Quote> = {};
  for (const st of stocks) {
    const quote = selectQuoteForStock(st, candidatesByPlanName[st.name] || [], aliases);
    if (quote) out[st.name] = quote;
  }
  return out;
}

export async function loadEastMoneyPools(date: string): Promise<Loaded<PoolSnapshot | null>> {
  const ttlMs = 3000;
  const compactDate = date.replaceAll("-", "");
  const [limitUp, broken, limitDown] = await Promise.all([
    loadEastMoneyPool(compactDate, "getTopicZTPool", "fbt:asc", ttlMs),
    loadEastMoneyPool(compactDate, "getTopicZBPool", "fbt:asc", ttlMs),
    loadEastMoneyPool(compactDate, "getTopicDTPool", "zdp:asc", ttlMs)
  ]);
  const ok = limitUp.ok && broken.ok && limitDown.ok;
  const fetchedAt = Math.max(limitUp.fetchedAt, broken.fetchedAt, limitDown.fetchedAt);
  const pool = buildPoolSnapshot("eastmoney", "东财", true, dateFromCompact(limitUp.qdate || broken.qdate || limitDown.qdate || compactDate), limitUp.value, broken.value, limitDown.value, fetchedAt);
  const hasData = pool.limit_up_count + pool.broken_count + pool.limit_down_count > 0;
  return {
    value: pool,
    fetchedAt,
    ttlMs,
    ok: ok && hasData,
    error: [limitUp.error, broken.error, limitDown.error, hasData ? "" : `EastMoney ${date} empty`].filter(Boolean).join(" | ") || undefined
  };
}

export async function loadXgbPools(date: string): Promise<Loaded<PoolSnapshot | null>> {
  const ttlMs = 3000;
  const tried: string[] = [];
  for (const d of candidatePoolDates(date, 10)) {
    tried.push(d);
    const loaded = await loadXgbPoolsForDate(d, ttlMs);
    const pool = loaded.value;
    if (pool && (pool.limit_up_count + pool.broken_count + pool.limit_down_count > 0)) {
      const fallback = d !== date;
      return {
        ...loaded,
        ok: loaded.ok && !fallback,
        error: fallback ? `XGB ${date} empty, using ${d}` : loaded.error
      };
    }
    if (!loaded.ok) {
      return loaded;
    }
  }
  return {
    value: buildPoolSnapshot("xgb", "XGB", false, date, [], [], [], Date.now()),
    fetchedAt: Date.now(),
    ttlMs,
    ok: false,
    error: `XGB empty for ${tried.join(", ")}`
  };
}

async function loadXgbPoolsForDate(date: string, ttlMs: number): Promise<Loaded<PoolSnapshot | null>> {
  const [limitUp, broken, limitDown] = await Promise.all([
    loadXgbPool(date, "limit_up", ttlMs),
    loadXgbPool(date, "limit_up_broken", ttlMs),
    loadXgbPool(date, "limit_down", ttlMs)
  ]);
  const ok = limitUp.ok && broken.ok && limitDown.ok;
  const fetchedAt = Math.max(limitUp.fetchedAt, broken.fetchedAt, limitDown.fetchedAt);
  const limitUpRows = limitUp.value;
  const brokenRows = broken.value;
  const limitDownRows = limitDown.value;
  return {
    value: buildPoolSnapshot("xgb", "XGB", false, date, limitUpRows, brokenRows, limitDownRows, fetchedAt),
    fetchedAt,
    ttlMs,
    ok,
    error: [limitUp.error, broken.error, limitDown.error].filter(Boolean).join(" | ") || undefined
  };
}

function buildPoolSnapshot(source: "eastmoney" | "xgb", sourceLabel: string, realtime: boolean, date: string, limitUpRows: PoolStock[], brokenRows: PoolStock[], limitDownRows: PoolStock[], fetchedAt: number): PoolSnapshot {
  const totalAttempts = limitUpRows.length + brokenRows.length;
  const sealRate = totalAttempts ? limitUpRows.length / totalAttempts : null;
  const brokenRate = totalAttempts ? brokenRows.length / totalAttempts : null;
  const highBoard = Math.max(0, ...limitUpRows.map((x) => x.limit_up_days || 0));
  const score = clamp(
    50 + Math.min(limitUpRows.length * 0.35, 28) + Math.min(highBoard * 3, 18) - brokenRows.length * 0.45 - limitDownRows.length * 1.4,
    0,
    100
  );
  return {
    source,
    source_label: sourceLabel,
    realtime,
    date,
    fetched_at: new Date(fetchedAt).toLocaleString("zh-CN", { hour12: false }),
    limit_up_count: limitUpRows.length,
    broken_count: brokenRows.length,
    limit_down_count: limitDownRows.length,
    seal_rate: sealRate,
    broken_rate: brokenRate,
    high_board: highBoard,
    emotion_score: Math.round(score),
    risk_level: score >= 75 ? "hot" : score >= 60 ? "warm" : score >= 45 ? "neutral" : score >= 30 ? "cold" : "danger",
    limit_up: limitUpRows,
    broken: brokenRows,
    limit_down: limitDownRows,
    plates: buildPlatePulse(limitUpRows, brokenRows, limitDownRows)
  };
}

function candidatePoolDates(date: string, days: number): string[] {
  const [year, month, day] = date.split("-").map(Number);
  if (!year || !month || !day) return [date];
  const out: string[] = [];
  const d = new Date(Date.UTC(year, month - 1, day));
  for (let i = 0; i < days; i += 1) {
    out.push(d.toISOString().slice(0, 10));
    d.setUTCDate(d.getUTCDate() - 1);
  }
  return out;
}

export async function loadTencentDailyBars(stocks: StockPlan[], aliases: Record<string, string>, maxStocks = 18): Promise<Loaded<Record<string, DailyBar[]>>> {
  const ttlMs = 5 * 60 * 1000;
  const out: Record<string, DailyBar[]> = {};
  const selected = stockQueryItems(stocks, aliases).slice(0, maxStocks);
  let fetchedAt = Date.now();
  let ok = true;
  const errors: string[] = [];
  await mapLimit(selected, 4, async (item) => {
    const marketCode = toTencentMarketCode(item.code);
    if (!marketCode) return;
    const url = `https://web.ifzq.gtimg.cn/appstock/app/fqkline/get?param=${marketCode},day,,,120,qfq`;
    try {
      const loaded = await cachedText(url, ttlMs, HEADERS);
      fetchedAt = Math.max(fetchedAt, loaded.fetchedAt);
      const json = JSON.parse(loaded.text) as Record<string, any>;
      const rows = json?.data?.[marketCode]?.qfqday || json?.data?.[marketCode]?.day || [];
      out[item.name] = Array.isArray(rows) ? rows.map(parseDailyBar).filter((x): x is DailyBar => Boolean(x)) : [];
    } catch (exc) {
      ok = false;
      errors.push(`${item.name}:${String(exc).slice(0, 80)}`);
    }
  });
  return { value: out, fetchedAt, ttlMs, ok, error: errors.join(" | ") || undefined };
}

export async function loadSinaMinuteBars(stocks: StockPlan[], aliases: Record<string, string>, maxStocks = 12): Promise<Loaded<Record<string, MinuteBar[]>>> {
  const ttlMs = 15 * 1000;
  const out: Record<string, MinuteBar[]> = {};
  const selected = stockQueryItems(stocks, aliases).slice(0, maxStocks);
  let fetchedAt = Date.now();
  let ok = true;
  const errors: string[] = [];
  await mapLimit(selected, 4, async (item) => {
    const marketCode = toTencentMarketCode(item.code);
    if (!marketCode) return;
    const url = `https://quotes.sina.cn/cn/api/json_v2.php/CN_MarketData.getKLineData?symbol=${marketCode}&scale=5&ma=no&datalen=80`;
    try {
      const loaded = await cachedText(url, ttlMs, HEADERS);
      fetchedAt = Math.max(fetchedAt, loaded.fetchedAt);
      const rows = JSON.parse(loaded.text) as unknown[];
      out[item.name] = Array.isArray(rows) ? rows.map(parseMinuteBar).filter((x): x is MinuteBar => Boolean(x)) : [];
    } catch (exc) {
      ok = false;
      errors.push(`${item.name}:${String(exc).slice(0, 80)}`);
    }
  });
  return { value: out, fetchedAt, ttlMs, ok, error: errors.join(" | ") || undefined };
}

export function stockQueryItems(stocks: StockPlan[], aliases: Record<string, string>): Array<{ name: string; code: string }> {
  const out: Array<{ name: string; code: string }> = [];
  const seen = new Set<string>();
  const ranked = [...stocks].sort((a, b) => categoryRank(a) - categoryRank(b));
  for (const st of ranked) {
    const code = candidateCodes(st, aliases)[0];
    if (!code || seen.has(`${st.name}:${code}`)) continue;
    seen.add(`${st.name}:${code}`);
    out.push({ name: st.name, code });
  }
  return out;
}

export function candidateCodes(st: StockPlan, aliases: Record<string, string>): string[] {
  const out: string[] = [];
  const aliasCode = aliases[st.name];
  if (aliasCode) out.push(cleanCode(aliasCode));
  if (st.code) out.push(cleanCode(st.code));
  return [...new Set(out.filter(Boolean))];
}

export function cleanCode(code: string): string {
  const digits = String(code || "").replace(/\D/g, "");
  return digits ? digits.padStart(6, "0") : "";
}

export function toTencentMarketCode(code: string): string | null {
  const c = cleanCode(code);
  if (c.length !== 6) return null;
  if (/^[69]/.test(c)) return `sh${c}`;
  if (/^[023]/.test(c)) return `sz${c}`;
  if (/^[48]/.test(c)) return `bj${c}`;
  return null;
}

async function loadEastMoneyPool(date: string, api: string, sort: string, ttlMs: number): Promise<Loaded<PoolStock[]> & { qdate?: string }> {
  const url = `https://push2ex.eastmoney.com/${api}?ut=7eea3edcaed734bea9cbfc24409ed989&dpt=wz.ztzt&Pageindex=0&pagesize=500&sort=${encodeURIComponent(sort)}&date=${encodeURIComponent(date)}`;
  try {
    const loaded = await cachedText(url, ttlMs, HEADERS);
    const json = JSON.parse(loaded.text) as Record<string, any>;
    const rows: unknown[] = Array.isArray(json?.data?.pool) ? json.data.pool : [];
    return {
      value: rows.map(parseEastMoneyPoolStock).filter((x): x is PoolStock => Boolean(x)),
      fetchedAt: loaded.fetchedAt,
      ttlMs,
      ok: json?.rc === 0,
      qdate: String(json?.data?.qdate || date)
    };
  } catch (exc) {
    return { value: [], fetchedAt: Date.now(), ttlMs, ok: false, error: `${api}:${String(exc).slice(0, 120)}` };
  }
}

async function loadXgbPool(date: string, poolName: string, ttlMs: number): Promise<Loaded<PoolStock[]>> {
  const url = `https://flash-api.xuangubao.cn/api/pool/detail?pool_name=${encodeURIComponent(poolName)}&date=${encodeURIComponent(date)}`;
  try {
    const loaded = await cachedText(url, ttlMs, HEADERS);
    const json = JSON.parse(loaded.text) as Record<string, unknown>;
    const rows = Array.isArray(json.data) ? json.data : [];
    return { value: rows.map(parsePoolStock).filter((x): x is PoolStock => Boolean(x)), fetchedAt: loaded.fetchedAt, ttlMs, ok: true };
  } catch (exc) {
    return { value: [], fetchedAt: Date.now(), ttlMs, ok: false, error: `${poolName}:${String(exc).slice(0, 120)}` };
  }
}

function parseEastMoneyPoolStock(raw: any): PoolStock | null {
  const code = cleanCode(raw?.c || "");
  const name = String(raw?.n || "");
  if (!code || !name) return null;
  if (isBlockedPoolStockName(name)) return null;
  const plate = String(raw?.hybk || "");
  const zttj = raw?.zttj || {};
  const boardSpanDays = toNumber(zttj?.days) || toNumber(raw?.days) || toNumber(raw?.lbc) || 0;
  const boardCount = toNumber(zttj?.ct) || toNumber(raw?.lbc) || boardSpanDays || 0;
  const limitUpDays = toNumber(raw?.lbc) || boardCount || 0;
  return {
    code,
    name,
    pct_chg: toNumber(raw?.zdp),
    price: eastMoneyPrice(raw?.p),
    limit_up_days: limitUpDays,
    board_span_days: boardSpanDays,
    board_count: boardCount,
    board_label: boardLabel(boardSpanDays, boardCount),
    break_limit_up_times: toNumber(raw?.zbc) || 0,
    first_limit_at: toNumber(raw?.fbt),
    last_limit_at: toNumber(raw?.lbt),
    last_break_at: null,
    plates: plate ? [plate] : [],
    reason: plate
  };
}

async function cachedText(url: string, ttlMs: number, headers: HeadersInit): Promise<{ text: string; fetchedAt: number }> {
  const now = Date.now();
  const cached = textCache.get(url);
  if (cached && cached.expiresAt > now) return { text: cached.text, fetchedAt: cached.fetchedAt };
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 9000);
  try {
    const resp = await fetch(url, { headers, signal: controller.signal });
    if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
    const text = await resp.text();
    const fetchedAt = Date.now();
    textCache.set(url, { text, fetchedAt, expiresAt: fetchedAt + ttlMs });
    return { text, fetchedAt };
  } catch (exc) {
    if (cached) return { text: cached.text, fetchedAt: cached.fetchedAt };
    throw exc;
  } finally {
    clearTimeout(timer);
  }
}

function parsePoolStock(raw: any): PoolStock | null {
  const code = cleanCode(raw?.symbol || "");
  const name = String(raw?.stock_chi_name || "");
  if (!code || !name) return null;
  if (isBlockedPoolStockName(name)) return null;
  const surge = raw?.surge_reason || {};
  const limitUpDays = toNumber(raw?.limit_up_days) || 0;
  const boardSpanDays = toNumber(raw?.m_days_n_boards_days) || limitUpDays;
  const boardCount = toNumber(raw?.m_days_n_boards_boards) || limitUpDays;
  const plates = Array.isArray(surge.related_plates)
    ? surge.related_plates.map((x: any) => String(x?.plate_name || "")).filter(Boolean)
    : [];
  return {
    code,
    name,
    pct_chg: pctFromXgb(raw?.change_percent),
    price: toNumber(raw?.price),
    limit_up_days: limitUpDays,
    board_span_days: boardSpanDays,
    board_count: boardCount,
    board_label: boardLabel(boardSpanDays, boardCount),
    break_limit_up_times: toNumber(raw?.break_limit_up_times) || 0,
    first_limit_at: toNumber(raw?.first_limit_up),
    last_limit_at: toNumber(raw?.last_limit_up),
    last_break_at: toNumber(raw?.last_break_limit_up),
    plates,
    reason: String(surge.stock_reason || "")
  };
}

function buildPlatePulse(limitUp: PoolStock[], broken: PoolStock[], limitDown: PoolStock[]): PoolSnapshot["plates"] {
  const stats = new Map<string, { name: string; limit_up_count: number; broken_count: number; limit_down_count: number }>();
  const touch = (name: string) => {
    if (!stats.has(name)) stats.set(name, { name, limit_up_count: 0, broken_count: 0, limit_down_count: 0 });
    return stats.get(name)!;
  };
  for (const row of limitUp) for (const p of row.plates) touch(p).limit_up_count += 1;
  for (const row of broken) for (const p of row.plates) touch(p).broken_count += 1;
  for (const row of limitDown) for (const p of row.plates) touch(p).limit_down_count += 1;
  return [...stats.values()]
    .map((x) => ({ ...x, seal_rate: x.limit_up_count + x.broken_count ? x.limit_up_count / (x.limit_up_count + x.broken_count) : null }))
    .sort((a, b) => (b.limit_up_count - a.limit_up_count) || (a.broken_count - b.broken_count))
    .slice(0, 20);
}

function parseDailyBar(row: any): DailyBar | null {
  const vals = Array.isArray(row) ? row : row?.value;
  if (!Array.isArray(vals) || vals.length < 6) return null;
  return {
    date: String(vals[0]),
    open: toNumber(vals[1]),
    close: toNumber(vals[2]),
    high: toNumber(vals[3]),
    low: toNumber(vals[4]),
    volume: toNumber(vals[5])
  };
}

function parseMinuteBar(row: any): MinuteBar | null {
  if (!row) return null;
  return {
    time: String(row.day || ""),
    open: toNumber(row.open),
    close: toNumber(row.close),
    high: toNumber(row.high),
    low: toNumber(row.low),
    volume: toNumber(row.volume),
    amount: toNumber(row.amount)
  };
}

function pctFromXgb(value: unknown): number | null {
  const n = toNumber(value);
  if (n === null) return null;
  return Math.abs(n) <= 1 ? n * 100 : n;
}

function eastMoneyPrice(value: unknown): number | null {
  const n = toNumber(value);
  if (n === null) return null;
  return Math.abs(n) >= 100 ? n / 1000 : n;
}

function boardLabel(spanDays: number, boardCount: number): string {
  const span = Number.isFinite(spanDays) ? Math.max(0, Math.round(spanDays)) : 0;
  const count = Number.isFinite(boardCount) ? Math.max(0, Math.round(boardCount)) : 0;
  if (span > 0 && count > 0 && span !== count) return `${span}天${count}板`;
  if (count >= 2) return `${count}连板`;
  if (count === 1 || span === 1) return "首板";
  return "-";
}

function isBlockedPoolStockName(name: string): boolean {
  const normalized = String(name || "").normalize("NFKC").toUpperCase().replace(/\s+/g, "");
  return normalized.includes("退市") || normalized.startsWith("*ST") || normalized.startsWith("ST") || normalized.startsWith("SST") || normalized.startsWith("S*ST");
}

function dateFromCompact(value: string): string {
  const raw = String(value || "");
  const m = raw.match(/^(\d{4})(\d{2})(\d{2})$/);
  return m ? `${m[1]}-${m[2]}-${m[3]}` : raw;
}

function categoryRank(st: StockPlan): number {
  if (st.category === "executable") return 0;
  if (st.category === "observe") return 1;
  if (st.category === "benchmark") return 2;
  return 3;
}

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

async function mapLimit<T>(items: T[], limit: number, fn: (item: T) => Promise<void>): Promise<void> {
  let idx = 0;
  const workers = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (idx < items.length) {
      const current = items[idx++];
      await fn(current);
    }
  });
  await Promise.all(workers);
}

async function decodeTencentResponse(resp: Response): Promise<string> {
  const buf = await resp.arrayBuffer();
  try {
    return new TextDecoder("gbk").decode(buf);
  } catch {
    return new TextDecoder("utf-8").decode(buf);
  }
}

function parseTencentResponse(text: string): Record<string, Quote> {
  const out: Record<string, Quote> = {};
  for (const rawLine of text.split(";")) {
    const line = rawLine.trim();
    if (!line || !line.includes("=")) continue;
    const m = line.match(/v_(?:sh|sz|bj)(\d{6})="(.*)"/);
    if (!m) continue;
    const code = m[1];
    const fields = m[2].split("~");
    const get = (idx: number): string | undefined => fields[idx];
    out[code] = {
      code,
      name: String(get(1) || ""),
      price: toNumber(get(3)),
      pct_chg: toNumber(get(32)),
      open: toNumber(get(5)),
      prev_close: toNumber(get(4)),
      high: toNumber(get(33)),
      low: toNumber(get(34)),
      amount: toNumber(get(37)),
      volume: toNumber(get(6)),
      turnover: null,
      volume_ratio: null,
      source: "tencent"
    };
  }
  return out;
}

function selectQuoteForStock(st: StockPlan, candidates: Quote[], aliases: Record<string, string>): Quote | null {
  if (!candidates.length) return null;
  for (const q of candidates) {
    if (namesMatch(st.name, q.name)) return q;
  }
  const aliasCode = aliases[st.name] ? cleanCode(aliases[st.name]) : "";
  if (aliasCode) {
    const found = candidates.find((q) => q.code === aliasCode);
    if (found) return found;
  }
  if (candidates.length === 1) return candidates[0];
  const planCode = st.code ? cleanCode(st.code) : "";
  return candidates.find((q) => q.code === planCode) || candidates[0];
}
