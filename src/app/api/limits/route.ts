import { NextRequest, NextResponse } from "next/server";
import { extractErrorMessage } from "@/lib/errorUtils";
import { jsonError, readJsonBody, readUpstreamError } from "@/lib/server/proxy";

const money = (n: number) => `$${n.toFixed(2)}`;

/**
 * Reads what a key has left, for services with an API for it.
 * Body: { provider, apiKey }. Answers { rows: [{ label, value }] }.
 */
export async function POST(request: NextRequest) {
  const body = await readJsonBody<{ provider?: unknown; apiKey?: unknown }>(request);
  if (!body) return jsonError("Request body must be JSON", 400);
  const apiKey = typeof body.apiKey === "string" ? body.apiKey : "";

  try {
    switch (body.provider) {
      case "open-router": {
        if (!apiKey) return jsonError("Add your OpenRouter key first", 400);
        const response = await fetch("https://openrouter.ai/api/v1/key", {
          headers: { Authorization: `Bearer ${apiKey}` },
          cache: "no-store",
        });
        if (!response.ok) return jsonError(await readUpstreamError(response), response.status);
        const data = (await response.json())?.data ?? {};
        const rows: { label: string; value: string }[] = [];
        const free = data.free_model_daily_requests;
        if (free && typeof free.limit === "number") {
          const left = typeof free.remaining === "number" ? free.remaining : free.limit - (free.used ?? 0);
          rows.push({ label: "Free models today", value: `${left.toLocaleString()} of ${free.limit.toLocaleString()} requests left` });
        }
        if (typeof data.limit_remaining === "number") {
          rows.push({ label: "Credit left on this key", value: money(data.limit_remaining) });
        } else if (data.limit === null) {
          rows.push({ label: "Key spending cap", value: "None" });
        }
        if (typeof data.usage_daily === "number" && data.usage_daily > 0) rows.push({ label: "Spent today", value: money(data.usage_daily) });
        if (typeof data.is_free_tier === "boolean") {
          rows.push({ label: "Account", value: data.is_free_tier ? "Free (never bought credit)" : "Has bought credit" });
        }
        return NextResponse.json({ rows });
      }

      case "kobold-horde": {
        if (!apiKey || /^0+$/.test(apiKey)) {
          return NextResponse.json({ rows: [{ label: "Account", value: "Anonymous: lowest place in the queue" }] });
        }
        const response = await fetch("https://aihorde.net/api/v2/find_user", {
          headers: { apikey: apiKey, "Client-Agent": "roleplay-studio:1.0:unknown" },
          cache: "no-store",
        });
        if (!response.ok) return jsonError(await readUpstreamError(response), response.status);
        const data = await response.json();
        const rows = [{ label: "Kudos", value: Math.round(Number(data.kudos) || 0).toLocaleString() }];
        if (data.username) rows.unshift({ label: "Account", value: String(data.username) });
        return NextResponse.json({ rows });
      }

      default:
        return jsonError("This service has no API for its limits", 400);
    }
  } catch (error) {
    return jsonError(`Could not reach the service: ${extractErrorMessage(error)}`, 502);
  }
}
