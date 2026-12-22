import { NextRequest } from "next/server";
import { isSafeEndpoint, jsonError, proxyUpstream, readJsonBody } from "@/lib/server/proxy";
import { zaiBaseUrl } from "@/lib/server/services";

export async function POST(request: NextRequest) {
  const body = await readJsonBody<{ endpoint?: unknown; apiKey?: unknown; region?: unknown; payload?: unknown; stream?: unknown }>(request);
  if (!body) return jsonError("Request body must be JSON", 400);
  const { endpoint, apiKey, region, payload, stream } = body;
  if (typeof apiKey !== "string" || !apiKey) return jsonError("Z.AI API key is required", 400);
  if (!isSafeEndpoint(endpoint)) return jsonError("Invalid endpoint", 400);
  const baseUrl = zaiBaseUrl(region);

  return proxyUpstream(request, {
    url: `${baseUrl}/${endpoint}`,
    headers: { Authorization: `Bearer ${apiKey}` },
    body: payload ?? {},
    stream: stream === true,
    timeoutHint: "Free GLM models answer one request at a time. Try again in a moment.",
  });
}
