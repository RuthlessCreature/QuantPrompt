import type { Env } from "./types";

export function planYamlKey(date: string): string {
  return `plans:${date}:yaml`;
}

export function planSourceKey(date: string): string {
  return `plans:${date}:source`;
}

export function overallMarkdownKey(date: string): string {
  return `plans:${date}:overall`;
}

export async function getPlanYaml(env: Env, date: string): Promise<string | null> {
  return env.PLANS.get(planYamlKey(date));
}

export async function putPlanYaml(env: Env, date: string, yamlText: string): Promise<void> {
  await env.PLANS.put(planYamlKey(date), yamlText.trimEnd() + "\n");
}

export async function putPlanSource(env: Env, date: string, sourceText: string): Promise<void> {
  await env.PLANS.put(planSourceKey(date), sourceText.trimEnd() + "\n");
}

export async function getOverallMarkdown(env: Env, date: string): Promise<string | null> {
  return env.PLANS.get(overallMarkdownKey(date));
}

export async function putOverallMarkdown(env: Env, date: string, markdown: string): Promise<void> {
  await env.PLANS.put(overallMarkdownKey(date), markdown.trimEnd() + "\n");
}

export async function clearDay(env: Env, date: string): Promise<void> {
  await Promise.all([
    env.PLANS.delete(planYamlKey(date)),
    env.PLANS.delete(planSourceKey(date)),
    env.PLANS.delete(overallMarkdownKey(date))
  ]);
}

export async function getAliases(env: Env): Promise<Record<string, string>> {
  const raw = await env.PLANS.get("config:symbol_aliases");
  const defaults: Record<string, string> = {
    "生益科技": "600183",
    "华天科技": "002185",
    "沪电股份": "002463",
    "长电科技": "600584",
    "新亚制程": "002388",
    "宝鼎科技": "002552",
    "华塑控股": "000509",
    "京能电力": "600578",
    "中国铝业": "601600",
    "利仁科技": "001259",
    "威龙股份": "603779",
    "四环生物": "000518"
  };
  if (!raw) return defaults;
  try {
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    for (const [k, v] of Object.entries(parsed)) {
      const code = String(v ?? "").replace(/\D/g, "").padStart(6, "0");
      if (code) defaults[k] = code;
    }
  } catch {
    // Keep defaults if operator stored invalid JSON.
  }
  return defaults;
}
