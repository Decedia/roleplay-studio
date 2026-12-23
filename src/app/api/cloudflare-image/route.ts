import { NextRequest, NextResponse } from "next/server";
import { extractErrorMessage } from "@/lib/errorUtils";
import { jsonError, readJsonBody, readUpstreamError } from "@/lib/server/proxy";
import { CLOUDFLARE_ACCOUNT_ERROR, cloudflareAccountBase } from "@/lib/server/services";

/** FLUX.1 schnell: JSON in, base64 JPEG out, about 60 neurons a picture. */
const MODEL = "@cf/black-forest-labs/flux-1-schnell";

/**
 * One portrait from Workers AI. Body: { apiKey, accountId, prompt }. Answers { image: dataUrl }.
 * The model's input schema takes only prompt and steps; any other field (seed included) is refused
 * with error 5006, so no seed is sent and the four calls rely on the model drawing differently each time.
 */
export async function POST(request: NextRequest) {
  const body = await readJsonBody<{ apiKey?: unknown; accountId?: unknown; prompt?: unknown }>(request);
  if (!body) return jsonError("Request body must be JSON", 400);
  if (typeof body.apiKey !== "string" || !body.apiKey) return jsonError("Cloudflare API token is required", 400);
  const base = cloudflareAccountBase(body.accountId);
  if (!base) return jsonError(CLOUDFLARE_ACCOUNT_ERROR, 400);
  if (typeof body.prompt !== "string" || !body.prompt.trim()) return jsonError("Prompt is required", 400);

  try {
    const response = await fetch(`${base}/run/${MODEL}`, {
      method: "POST",
      headers: { Authorization: `Bearer ${body.apiKey}`, "Content-Type": "application/json" },
      body: JSON.stringify({ prompt: body.prompt.slice(0, 2048), steps: 4 }),
      signal: AbortSignal.any([request.signal, AbortSignal.timeout(60_000)]),
    });
    if (!response.ok) return jsonError(await readUpstreamError(response), response.status);
    const data = await response.json();
    const image = data?.result?.image ?? data?.image;
    if (typeof image !== "string" || !image) return jsonError("Cloudflare sent no picture", 502);
    return NextResponse.json({ image: image.startsWith("data:") ? image : `data:image/jpeg;base64,${image}` });
  } catch (error) {
    if (request.signal.aborted) return jsonError("Cancelled", 499);
    return jsonError(`Could not reach Cloudflare: ${extractErrorMessage(error)}`, 502);
  }
}
