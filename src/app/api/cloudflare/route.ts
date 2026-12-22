import { NextRequest } from "next/server";
import { isSafeEndpoint, jsonError, proxyUpstream, readJsonBody } from "@/lib/server/proxy";
import { CLOUDFLARE_ACCOUNT_ERROR, cloudflareAccountBase } from "@/lib/server/services";

// Workers AI's OpenAI-compatible API. Body: { endpoint, apiKey, accountId, payload, stream }.
export async function POST(request: NextRequest) {
  const body = await readJsonBody<{ endpoint?: unknown; apiKey?: unknown; accountId?: unknown; payload?: unknown; stream?: unknown }>(request);
  if (!body) return jsonError("Request body must be JSON", 400);
  const { endpoint, apiKey, accountId, payload, stream } = body;
  if (typeof apiKey !== "string" || !apiKey) return jsonError("Cloudflare API token is required", 400);
  const base = cloudflareAccountBase(accountId);
  if (!base) return jsonError(CLOUDFLARE_ACCOUNT_ERROR, 400);
  if (!isSafeEndpoint(endpoint)) return jsonError("Invalid endpoint", 400);

  return proxyUpstream(request, {
    url: `${base}/v1/${endpoint}`,
    headers: { Authorization: `Bearer ${apiKey}` },
    body: payload ?? {},
    stream: stream === true,
  });
}
