import { NextRequest, NextResponse } from "next/server";
import { extractErrorMessage } from "@/lib/errorUtils";
import { readJsonBody, readUpstreamError } from "@/lib/server/proxy";
import { cloudflarePaidOnly } from "@/lib/cloudflare-plan";
import { CLOUDFLARE_ACCOUNT_ERROR, cloudflareAccountBase, zaiBaseUrl } from "@/lib/server/services";

/** Z.AI's free models (docs.z.ai pricing, Dec 2026). Every other GLM model is paid. */
const ZAI_FREE = new Set(["glm-4.7-flash", "glm-4.6v-flash", "glm-4.5-flash"]);

/** Shown when Z.AI's model list can't be read: the free models first. */
const ZAI_KNOWN = [
  { id: "glm-4.7-flash", name: "GLM-4.7 Flash", context: 200000, max_tokens: 8192 },
  { id: "glm-4.6v-flash", name: "GLM-4.6V Flash", context: 128000, max_tokens: 8192 },
  { id: "glm-4.5-flash", name: "GLM-4.5 Flash", context: 128000, max_tokens: 8192 },
  { id: "glm-5.4", name: "GLM-5.4", context: 200000, max_tokens: 8192 },
  { id: "glm-5.3", name: "GLM-5.3", context: 200000, max_tokens: 8192 },
  { id: "glm-4.7", name: "GLM-4.7", context: 200000, max_tokens: 8192 },
];

const VERTEX_LOCATION = /^(global|[a-z]+-[a-z]+\d+)$/;
const VERTEX_PROJECT_ID = /^[a-z][a-z0-9-]{4,61}[a-z0-9]$/;

// Models API route - fetches available models from different providers.
// POST so API keys travel in the body, not in the URL (URLs end up in logs).
export async function POST(request: NextRequest) {
  const body = await readJsonBody<Record<string, unknown>>(request);
  const text = (key: string) => (typeof body?.[key] === "string" ? (body[key] as string) : null);
  const provider = text("provider");
  const apiKey = text("apiKey");

  if (!provider) {
    return NextResponse.json(
      { error: "Provider parameter is required" },
      { status: 400 }
    );
  }

  try {
    switch (provider) {
      case "nvidia-nim": {
        if (!apiKey) {
          return NextResponse.json(
            { error: "API key is required for NVIDIA NIM" },
            { status: 400 }
          );
        }

        const response = await fetch("https://integrate.api.nvidia.com/v1/models", {
          method: "GET",
          headers: {
            "Accept": "application/json",
            "Authorization": `Bearer ${apiKey}`,
          },
        });

        if (!response.ok) {
          return NextResponse.json(
            { error: await readUpstreamError(response) },
            { status: response.status }
          );
        }

        const data = await response.json();
        
        // Transform NVIDIA NIM models to our format
        const models = (data.data || []).map((model: { id: string }) => ({
          id: model.id,
          provider: "nvidia-nim",
          name: model.id,
        }));

        return NextResponse.json({ models });
      }

      case "google-ai-studio": {
        if (!apiKey) {
          return NextResponse.json(
            { error: "API key is required for Google AI Studio" },
            { status: 400 }
          );
        }

        const response = await fetch("https://generativelanguage.googleapis.com/v1beta/models", {
          method: "GET",
          headers: { "x-goog-api-key": apiKey },
        });

        if (!response.ok) {
          return NextResponse.json(
            { error: await readUpstreamError(response) },
            { status: response.status }
          );
        }

        const data = await response.json();
        
        // Known model capabilities (context window and max output tokens)
        // These are based on Google's documentation
        const modelCapabilities: Record<string, { context: number; max_tokens: number; supportsThinking?: boolean }> = {
          "gemini-2.0-flash": { context: 1048576, max_tokens: 8192, supportsThinking: true },
          "gemini-2.0-flash-lite": { context: 1048576, max_tokens: 8192, supportsThinking: false },
          "gemini-2.0-pro-exp-02-05": { context: 1048576, max_tokens: 8192, supportsThinking: true },
          "gemini-2.0-pro-exp": { context: 1048576, max_tokens: 8192, supportsThinking: true },
          "gemini-1.5-pro": { context: 2097152, max_tokens: 8192, supportsThinking: false },
          "gemini-1.5-flash": { context: 1048576, max_tokens: 8192, supportsThinking: false },
          "gemini-1.5-pro-002": { context: 2097152, max_tokens: 8192, supportsThinking: false },
          "gemini-1.5-flash-002": { context: 1048576, max_tokens: 8192, supportsThinking: false },
          "gemini-1.5-flash-8b": { context: 1048576, max_tokens: 8192, supportsThinking: false },
          "gemini-1.5-flash-8b-exp-0924": { context: 1048576, max_tokens: 8192, supportsThinking: false },
          "gemini-exp-1206": { context: 1048576, max_tokens: 8192, supportsThinking: true },
          "gemini-exp-1121": { context: 1048576, max_tokens: 8192, supportsThinking: true },
          "gemini-exp-1114": { context: 1048576, max_tokens: 8192, supportsThinking: true },
          "gemini-2.0-flash-exp": { context: 1048576, max_tokens: 8192, supportsThinking: true },
          "gemini-2.0-flash-thinking-exp-1219": { context: 1048576, max_tokens: 8192, supportsThinking: true },
          "gemini-2.0-flash-thinking-exp": { context: 1048576, max_tokens: 8192, supportsThinking: true },
          "gemini-3-pro": { context: 1048576, max_tokens: 65536, supportsThinking: true },
          "gemini-3-flash": { context: 1048576, max_tokens: 65536, supportsThinking: true },
          "gemini-3-flash-lite": { context: 1048576, max_tokens: 65536, supportsThinking: false },
        };
        
        // Transform Google AI models to our format
        const models = (data.models || [])
          .filter((model: { supportedGenerationMethods?: string[] }) => 
            model.supportedGenerationMethods?.includes("generateContent")
          )
          .map((model: { name: string; displayName?: string; inputTokenLimit?: number; outputTokenLimit?: number; thinking?: boolean }) => {
            const modelId = model.name.replace("models/", "");
            const capabilities = modelCapabilities[modelId] || { context: 128000, max_tokens: 8192, supportsThinking: false };
            
            // Google reports each model's real limits; the table is only a fallback.
            return {
              id: modelId,
              provider: "google-ai-studio",
              name: model.displayName || modelId,
              context: model.inputTokenLimit || capabilities.context,
              max_tokens: model.outputTokenLimit || capabilities.max_tokens,
              supportsThinking: model.thinking ?? capabilities.supportsThinking,
            };
          });

        return NextResponse.json({ models });
      }

      case "google-vertex": {
        const projectId = text("projectId");
        const location = text("location") || "global";
        const accessToken = text("accessToken");

        if (!projectId || !accessToken || !VERTEX_PROJECT_ID.test(projectId) || !VERTEX_LOCATION.test(location)) {
          // Fallback to static models if no credentials provided
          const vertexModels = [
            { id: "gemini-3.1-flash-lite-preview", name: "Gemini 3.1 Flash-Lite Preview", context: 1048576, max_tokens: 65536, supportsThinking: false },
            { id: "gemini-3.1-pro-preview", name: "Gemini 3.1 Pro Preview", context: 1048576, max_tokens: 65536, supportsThinking: true },
            { id: "gemini-3-flash-preview", name: "Gemini 3 Flash Preview", context: 1048576, max_tokens: 65536, supportsThinking: true },
            { id: "gemini-2.5-pro", name: "Gemini 2.5 Pro", context: 1048576, max_tokens: 65536, supportsThinking: true },
            { id: "gemini-2.5-flash", name: "Gemini 2.5 Flash", context: 1048576, max_tokens: 65536, supportsThinking: true },
            { id: "gemini-2.5-flash-lite", name: "Gemini 2.5 Flash-Lite", context: 1048576, max_tokens: 65536, supportsThinking: false },
            { id: "gemini-2.0-flash", name: "Gemini 2.0 Flash", context: 1048576, max_tokens: 8192, supportsThinking: true },
          ];

          const models = vertexModels.map((model) => ({
            ...model,
            provider: "google-vertex",
          }));

          return NextResponse.json({ models, location });
        }

        const serviceEndpoint = location === "global"
          ? "https://aiplatform.googleapis.com"
          : `https://${location}-aiplatform.googleapis.com`;

        const parent = `projects/${projectId}/locations/${location}`;
        const response = await fetch(`${serviceEndpoint}/v1/${parent}/models`, {
          method: "GET",
          headers: {
            "Accept": "application/json",
            "Authorization": `Bearer ${accessToken}`,
          },
        });

        if (!response.ok) {
          // Fallback to static models if API call fails
          const vertexModels = [
            { id: "gemini-3.1-flash-lite-preview", name: "Gemini 3.1 Flash-Lite Preview", context: 1048576, max_tokens: 65536, supportsThinking: false },
            { id: "gemini-3.1-pro-preview", name: "Gemini 3.1 Pro Preview", context: 1048576, max_tokens: 65536, supportsThinking: true },
            { id: "gemini-3-flash-preview", name: "Gemini 3 Flash Preview", context: 1048576, max_tokens: 65536, supportsThinking: true },
            { id: "gemini-2.5-pro", name: "Gemini 2.5 Pro", context: 1048576, max_tokens: 65536, supportsThinking: true },
            { id: "gemini-2.5-flash", name: "Gemini 2.5 Flash", context: 1048576, max_tokens: 65536, supportsThinking: true },
            { id: "gemini-2.5-flash-lite", name: "Gemini 2.5 Flash-Lite", context: 1048576, max_tokens: 65536, supportsThinking: false },
            { id: "gemini-2.0-flash", name: "Gemini 2.0 Flash", context: 1048576, max_tokens: 8192, supportsThinking: true },
          ];

          const models = vertexModels.map((model) => ({
            ...model,
            provider: "google-vertex",
          }));

          return NextResponse.json({ models, location });
        }

        const data = await response.json();

        // Known model capabilities (context window and max output tokens)
        const modelCapabilities: Record<string, { context: number; max_tokens: number; supportsThinking?: boolean }> = {
          "gemini-2.0-flash": { context: 1048576, max_tokens: 8192, supportsThinking: true },
          "gemini-2.0-flash-lite": { context: 1048576, max_tokens: 8192, supportsThinking: false },
          "gemini-2.0-pro-exp-02-05": { context: 1048576, max_tokens: 8192, supportsThinking: true },
          "gemini-2.0-pro-exp": { context: 1048576, max_tokens: 8192, supportsThinking: true },
          "gemini-1.5-pro": { context: 2097152, max_tokens: 8192, supportsThinking: false },
          "gemini-1.5-flash": { context: 1048576, max_tokens: 8192, supportsThinking: false },
          "gemini-1.5-pro-002": { context: 2097152, max_tokens: 8192, supportsThinking: false },
          "gemini-1.5-flash-002": { context: 1048576, max_tokens: 8192, supportsThinking: false },
          "gemini-1.5-flash-8b": { context: 1048576, max_tokens: 8192, supportsThinking: false },
          "gemini-1.5-flash-8b-exp-0924": { context: 1048576, max_tokens: 8192, supportsThinking: false },
          "gemini-exp-1206": { context: 1048576, max_tokens: 8192, supportsThinking: true },
          "gemini-exp-1121": { context: 1048576, max_tokens: 8192, supportsThinking: true },
          "gemini-exp-1114": { context: 1048576, max_tokens: 8192, supportsThinking: true },
          "gemini-2.0-flash-exp": { context: 1048576, max_tokens: 8192, supportsThinking: true },
          "gemini-2.0-flash-thinking-exp-1219": { context: 1048576, max_tokens: 8192, supportsThinking: true },
          "gemini-2.0-flash-thinking-exp": { context: 1048576, max_tokens: 8192, supportsThinking: true },
          "gemini-3-pro": { context: 1048576, max_tokens: 65536, supportsThinking: true },
          "gemini-3-flash": { context: 1048576, max_tokens: 65536, supportsThinking: true },
          "gemini-3-flash-lite": { context: 1048576, max_tokens: 65536, supportsThinking: false },
          "gemini-3.1-flash-lite-preview": { context: 1048576, max_tokens: 65536, supportsThinking: false },
          "gemini-3.1-pro-preview": { context: 1048576, max_tokens: 65536, supportsThinking: true },
          "gemini-3-flash-preview": { context: 1048576, max_tokens: 65536, supportsThinking: true },
          "gemini-2.5-pro": { context: 1048576, max_tokens: 65536, supportsThinking: true },
          "gemini-2.5-flash": { context: 1048576, max_tokens: 65536, supportsThinking: true },
          "gemini-2.5-flash-lite": { context: 1048576, max_tokens: 65536, supportsThinking: false },
        };

        // Transform Vertex AI models to our format
        const models = (data.models || [])
          .filter((model: { supportedGenerationMethods?: string[] }) =>
            model.supportedGenerationMethods?.includes("generateContent")
          )
          .map((model: { name: string; displayName?: string }) => {
            const modelId = model.name.replace(`projects/${projectId}/locations/${location}/models/`, "");
            const capabilities = modelCapabilities[modelId] || { context: 128000, max_tokens: 8192, supportsThinking: false };
            
            return {
              id: modelId,
              provider: "google-vertex",
              name: model.displayName || modelId,
              context: capabilities.context,
              max_tokens: capabilities.max_tokens,
              supportsThinking: capabilities.supportsThinking,
            };
          });

        return NextResponse.json({ models, location });
      }

      case "groq": {
        if (!apiKey) {
          return NextResponse.json(
            { error: "API key is required for Groq" },
            { status: 400 }
          );
        }

        // Fetch models from Groq API
        const response = await fetch("https://api.groq.com/openai/v1/models", {
          method: "GET",
          headers: {
            "Authorization": `Bearer ${apiKey}`,
            "Accept": "application/json",
          },
        });

        if (!response.ok) {
          return NextResponse.json(
            { error: await readUpstreamError(response) },
            { status: response.status }
          );
        }

        const data = await response.json();
        
        // Transform Groq models to our format
        const models = (data.data || [])
          .filter((model: { id: string; object?: string }) => 
            model.object === "model" && !model.id.startsWith("ft-")
          )
          .map((model: { id: string; created?: number }) => ({
            id: model.id,
            provider: "groq",
            name: model.id,
            // Default values - Groq doesn't provide context window in the list
            context: 8192,
            max_tokens: 8192,
            supportsThinking: false,
          }));

        return NextResponse.json({ models });
      }

      case "open-router": {
        if (!apiKey) {
          return NextResponse.json(
            { error: "API key is required for Open Router" },
            { status: 400 }
          );
        }

        // Fetch models from Open Router API
        const response = await fetch("https://openrouter.ai/api/v1/models", {
          method: "GET",
          headers: {
            "Authorization": `Bearer ${apiKey}`,
            "Accept": "application/json",
          },
        });

        if (!response.ok) {
          return NextResponse.json(
            { error: await readUpstreamError(response) },
            { status: response.status }
          );
        }

        const data = await response.json();
        
        // Transform Open Router models to our format
        const models = (data.data || [])
          .map((model: { id: string; name?: string; context_length?: number; max_completion_tokens?: number }) => ({
            id: model.id,
            provider: "open-router",
            name: model.name || model.id,
            context: model.context_length || 128000,
            max_tokens: model.max_completion_tokens || 8192,
            // Some models like deepseek-reasoner support reasoning
            supportsThinking: model.id.includes("reasoner") || model.id.includes("thinking"),
          }));

        return NextResponse.json({ models });
      }

      case "kobold-horde": {
        // KoboldAI Horde API returns available models (workers) - no API key required
        const response = await fetch("https://aihorde.net/api/v2/status/models?type=text");

        if (!response.ok) {
          // Fall back to static models if API fails
          const staticModels = [
            { id: "koboldcpp/Llama-3.1-8B-Stheno-v3.4", provider: "kobold-horde", name: "Llama 3.1 8B Stheno v3.4", workerCount: 1, performance: 15 },
            { id: "koboldcpp/L3-8B-Stheno-v3.2", provider: "kobold-horde", name: "L3 8B Stheno v3.2", workerCount: 2, performance: 20 },
            { id: "koboldcpp/mini-magnum-12b-v1.1", provider: "kobold-horde", name: "Mini Magnum 12B v1.1", workerCount: 1, performance: 10 },
          ];
          return NextResponse.json({ models: staticModels });
        }

        const data = await response.json();

        // Transform Horde models to our format
        // Each model has: name (full path), type, count, performance
        const models = data
          .filter((model: { type?: string; count?: number }) => 
            model.type === "text" && (model.count ?? 0) > 0
          )
          .map((model: { name: string; count: number; performance: number }) => ({
            id: model.name,
            provider: "kobold-horde",
            name: model.name,
            workerCount: model.count,
            performance: model.performance,
          }));

        return NextResponse.json({ models });
      }

      case "stepfun": {
        if (!apiKey) {
          return NextResponse.json(
            { error: "API key is required for StepFun" },
            { status: 400 }
          );
        }

        // Fetch models from StepFun API
        const response = await fetch("https://api.stepfun.ai/v1/models", {
          method: "GET",
          headers: {
            "Authorization": `Bearer ${apiKey}`,
            "Accept": "application/json",
          },
        });

        if (!response.ok) {
          return NextResponse.json(
            { error: await readUpstreamError(response) },
            { status: response.status }
          );
        }

        const data = await response.json();

        // Known model capabilities for StepFun
        const modelCapabilities: Record<string, { context: number; max_tokens: number; supportsThinking?: boolean }> = {
          "step-5-preview": { context: 131072, max_tokens: 8192, supportsThinking: true },
          "step-3.7-flash": { context: 131072, max_tokens: 8192, supportsThinking: true },
          "step-3.5-flash": { context: 131072, max_tokens: 8192, supportsThinking: false },
        };

        // Transform StepFun models to our format
        const models = (data.data || [])
          .map((model: { id: string; owned_by?: string }) => {
            const capabilities = modelCapabilities[model.id] || { context: 131072, max_tokens: 8192, supportsThinking: false };

            return {
              id: model.id,
              provider: "stepfun",
              name: model.id,
              context: capabilities.context,
              max_tokens: capabilities.max_tokens,
              supportsThinking: capabilities.supportsThinking,
            };
          });

        return NextResponse.json({ models });
      }

      case "zai": {
        if (!apiKey) return NextResponse.json({ error: "API key is required for Z.AI" }, { status: 400 });
        const known = ZAI_KNOWN.map((m) => ({ ...m, provider: "zai", free: ZAI_FREE.has(m.id) }));
        const response = await fetch(`${zaiBaseUrl(text("region"))}/models`, {
          headers: { Authorization: `Bearer ${apiKey}`, Accept: "application/json" },
        });
        // A wrong key must fail here, so Connect doesn't say "Works".
        if (response.status === 401 || response.status === 403) {
          return NextResponse.json({ error: await readUpstreamError(response) }, { status: response.status });
        }
        // The model list isn't in Z.AI's documentation; fall back to the known models.
        if (!response.ok) return NextResponse.json({ models: known });
        const data = await response.json().catch(() => null);
        const listed: string[] = (data?.data || []).map((m: { id?: string }) => m.id).filter((id: unknown): id is string => typeof id === "string");
        if (listed.length === 0) return NextResponse.json({ models: known });
        const models = listed
          .filter((id) => /^glm-/i.test(id))
          .map((id) => known.find((k) => k.id === id) ?? { id, provider: "zai", name: id.toUpperCase().replace(/^GLM-/, "GLM-"), context: 128000, max_tokens: 8192, free: ZAI_FREE.has(id) });
        // Free models Z.AI forgets to list still work.
        for (const k of known) if (k.free && !models.some((m) => m.id === k.id)) models.push(k);
        return NextResponse.json({ models });
      }

      case "cloudflare": {
        if (!apiKey) return NextResponse.json({ error: "API token is required for Cloudflare" }, { status: 400 });
        const base = cloudflareAccountBase(text("accountId"));
        if (!base) return NextResponse.json({ error: CLOUDFLARE_ACCOUNT_ERROR }, { status: 400 });
        const response = await fetch(`${base}/models/search?task=${encodeURIComponent("Text Generation")}&hide_experimental=true&per_page=100`, {
          headers: { Authorization: `Bearer ${apiKey}`, Accept: "application/json" },
        });
        if (!response.ok) return NextResponse.json({ error: await readUpstreamError(response) }, { status: response.status });
        const data = await response.json();
        type CfModel = { name?: string; description?: string; properties?: { property_id?: string; value?: unknown }[] };
        const prop = (m: CfModel, id: string) => Number(m.properties?.find((p) => p.property_id === id)?.value) || undefined;
        const models = ((data?.result || []) as CfModel[])
          .filter((m) => typeof m.name === "string")
          .map((m) => ({
            id: m.name as string,
            provider: "cloudflare",
            name: (m.name as string).split("/").pop() as string,
            context: prop(m, "context_window") || 32768,
            max_tokens: Math.min(prop(m, "max_total_tokens") || 4096, 8192),
            // Most models run on the daily free neurons; some need Workers Paid.
            free: !cloudflarePaidOnly(m.name as string),
          }));
        return NextResponse.json({ models });
      }

      default:
        return NextResponse.json(
          { error: `Unknown provider: ${provider}` },
          { status: 400 }
        );
    }
  } catch (error) {
    console.error(`Error fetching models for ${provider}:`, error);
    return NextResponse.json(
      { error: extractErrorMessage(error) },
      { status: 500 }
    );
  }
}
