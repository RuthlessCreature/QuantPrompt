import type { Quote, StockPlan } from "./types";
import { namesMatch, toNumber } from "./util";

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
    const resp = await fetch(url, {
      headers: {
        "user-agent": "Mozilla/5.0 morning-trader-worker/0.1",
        "referer": "https://stockapp.finance.qq.com/"
      }
    });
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

function candidateCodes(st: StockPlan, aliases: Record<string, string>): string[] {
  const out: string[] = [];
  const aliasCode = aliases[st.name];
  if (aliasCode) out.push(cleanCode(aliasCode));
  if (st.code) out.push(cleanCode(st.code));
  return [...new Set(out.filter(Boolean))];
}

function cleanCode(code: string): string {
  const digits = String(code || "").replace(/\D/g, "");
  return digits ? digits.padStart(6, "0") : "";
}

function toTencentMarketCode(code: string): string | null {
  const c = cleanCode(code);
  if (c.length !== 6) return null;
  if (/^[69]/.test(c)) return `sh${c}`;
  if (/^[023]/.test(c)) return `sz${c}`;
  if (/^[48]/.test(c)) return `bj${c}`;
  return null;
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
