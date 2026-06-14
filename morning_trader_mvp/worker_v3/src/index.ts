import { runRuleEngine } from "./engine";
import { buildLiveSnapshot } from "./live";
import { parsePlanYaml } from "./plan";
import { loadTencentQuotes } from "./providers";
import { renderActionResult, renderDashboard, renderError, renderIntake, renderLogPage, renderReviewPage } from "./render";
import { clearDay, getAliases, getOverallMarkdown, getPlanYaml, putOverallMarkdown, putPlanYaml } from "./storage";
import type { Env, Plan, StatusResult } from "./types";
import { autoPhase, htmlResponse, jsonResponse, normalizeDate, textResponse } from "./util";

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);
    try {
      if (request.method === "GET" && (url.pathname === "/" || url.pathname === "/dashboard")) return await handleDashboard(url, env);
      if (request.method === "GET" && url.pathname === "/review") return await handleReview(url, env);
      if (request.method === "GET" && url.pathname === "/log") return await handleLog(url, env);
      if (request.method === "GET" && url.pathname === "/overall.md") return await handleOverallMarkdown(url, env);
      if (request.method === "GET" && url.pathname === "/api/status") return jsonResponse(await buildStatus(url, env));
      if (request.method === "POST" && url.pathname === "/api/plan") return await handlePlanUpload(request, env);
      if (request.method === "POST" && url.pathname === "/api/review") return await handleReviewUpload(request, env);
      if (request.method === "POST" && url.pathname === "/api/clear-day") return await handleClearDay(request, env);
      if (request.method === "GET" && url.pathname === "/health") return textResponse("ok\n");
      return textResponse("Not Found\n", 404);
    } catch (exc) {
      if (url.pathname.startsWith("/api/") && !acceptsHtml(request)) return jsonResponse({ ok: false, error: String(exc), default_action: "NO_TRADE" }, 500);
      return htmlResponse(renderError(exc), 500);
    }
  }
};

function acceptsHtml(request: Request): boolean {
  return (request.headers.get("accept") || "").includes("text/html");
}

async function handleDashboard(url: URL, env: Env): Promise<Response> {
  const date = normalizeDate(url.searchParams.get("date"));
  const refresh = normalizeRefresh(url.searchParams.get("refresh"));
  const yaml = await getPlanYaml(env, date);
  if (!yaml) return htmlResponse(renderIntake(date));
  const status = await buildStatus(url, env, false);
  const plan = parsePlanYaml(yaml);
  const tab = normalizeDashboardTab(url.searchParams.get("tab"));
  return htmlResponse(renderDashboard(status, plan, refresh, tab));
}

async function handleReview(url: URL, env: Env): Promise<Response> {
  const date = normalizeDate(url.searchParams.get("date"));
  const markdown = await getOverallMarkdown(env, date);
  return htmlResponse(renderReviewPage(date, markdown));
}

async function handleLog(url: URL, env: Env): Promise<Response> {
  const date = normalizeDate(url.searchParams.get("date"));
  const refresh = normalizeRefresh(url.searchParams.get("refresh"));
  const yaml = await getPlanYaml(env, date);
  if (!yaml) return htmlResponse(renderIntake(date));
  const status = await buildStatus(url, env, false);
  return htmlResponse(renderLogPage(status, refresh));
}

async function handleOverallMarkdown(url: URL, env: Env): Promise<Response> {
  const date = normalizeDate(url.searchParams.get("date"));
  const markdown = await getOverallMarkdown(env, date);
  if (!markdown) return textResponse(`缺少全景复盘：${date}\n`, 404);
  return new Response(markdown, {
    headers: {
      "content-type": "text/markdown; charset=utf-8",
      "cache-control": "no-store"
    }
  });
}

async function buildStatus(url: URL, env: Env, allowPhaseOverride = true): Promise<StatusResult> {
  const started = Date.now();
  const date = normalizeDate(url.searchParams.get("date"));
  const phase = allowPhaseOverride ? normalizePhase(url.searchParams.get("phase")) || autoPhase() : autoPhase();
  const yaml = await getPlanYaml(env, date);
  if (!yaml) throw new Error(`缺少 plan.yaml：${date}`);
  const plan = parsePlanYaml(yaml);
  const aliases = await getAliases(env);
  const quotes = await loadTencentQuotes(plan.stocks, aliases);
  const live = await buildLiveSnapshot(plan, quotes, aliases, date);
  const decisions = runRuleEngine(plan, quotes, phase, live);
  return {
    ok: true,
    generated_at: new Date().toLocaleString("zh-CN", { hour12: false }),
    elapsed_ms: Date.now() - started,
    phase,
    selected_date: date,
    plan_date: plan.date,
    provider: "tencent+eastmoney+sina+xgb-fallback",
    live,
    decisions
  };
}

async function handlePlanUpload(request: Request, env: Env): Promise<Response> {
  const form = await request.formData();
  const date = normalizeDate(String(form.get("date") || ""));
  const text = await getTextFromForm(form, "plan_file", "plan_yaml");
  parsePlanYaml(text);
  await putPlanYaml(env, date, text);
  const targetPath = String(form.get("return_to") || "") === "/review" ? "/review" : "/";
  return htmlResponse(renderActionResult("已保存 plan.yaml", date, targetPath));
}

async function handleReviewUpload(request: Request, env: Env): Promise<Response> {
  const form = await request.formData();
  const date = normalizeDate(String(form.get("date") || ""));
  const markdown = await getTextFromForm(form, "review_file", "review_text");
  if (!markdown.trim()) throw new Error("全景复盘 Markdown 为空。");
  await putOverallMarkdown(env, date, markdown);
  return htmlResponse(renderActionResult("已保存全景复盘", date, "/review"));
}

async function handleClearDay(request: Request, env: Env): Promise<Response> {
  const form = await request.formData();
  const date = normalizeDate(String(form.get("date") || ""));
  await clearDay(env, date);
  return htmlResponse(renderActionResult("已清空当日复盘和 plan", date, "/review"));
}

async function getTextFromForm(form: FormData, fileField: string, textField: string): Promise<string> {
  const file = form.get(fileField);
  if (file instanceof File && file.size > 0) return file.text();
  return String(form.get(textField) || "");
}

function normalizePhase(value: string | null): string | null {
  return value === "925" || value === "935" || value === "intraday" ? value : null;
}

function normalizeRefresh(value: string | null): number {
  const allowed = new Set([2, 5, 10, 15, 30]);
  const n = Number(value || 5);
  return allowed.has(n) ? n : 5;
}

function normalizeDashboardTab(value: string | null): "plan" | "live" | "data" {
  return value === "live" || value === "data" ? value : "plan";
}
