export function extractErrorMessage(value: unknown): string {
  if (!value) return "An unknown error occurred.";

  if (typeof value === "string") {
    const trimmed = value.trim();
    // Some services send their error body as a JSON string.
    if (/^[[{]/.test(trimmed)) {
      try {
        const parsed = extractErrorMessage(JSON.parse(trimmed));
        if (parsed !== "An unknown error occurred.") return parsed;
      } catch {
        // not JSON after all
      }
    }
    if (trimmed) return trimmed;
    return "An unknown error occurred.";
  }

  if (value instanceof Error) {
    const message = value.message.trim();
    if (message) return message;
    return "An unknown error occurred.";
  }

  if (Array.isArray(value)) {
    const flattened = value.map((item) => extractErrorMessage(item)).filter(Boolean).join(" ");
    if (flattened.trim()) return flattened.trim();
    return "An unknown error occurred.";
  }

  if (typeof value === "object") {
    const record = value as Record<string, unknown>;

    // OpenRouter wraps the real model provider's error:
    // { message: "Provider returned error", metadata: { provider_name, raw } }
    const metadata = record.metadata as { raw?: unknown; provider_name?: unknown } | undefined;
    if (typeof record.message === "string" && metadata?.raw) {
      const provider = typeof metadata.provider_name === "string" ? metadata.provider_name : "";
      return `${record.message}${provider ? ` (${provider})` : ""}: ${rawProviderMessage(metadata.raw)}`;
    }

    // Cloudflare: { errors: [{ message, code }], success: false }
    const nested = record.error || record.message || record.detail || record.description || (Array.isArray(record.errors) && record.errors.length ? record.errors : undefined);
    const extracted = extractErrorMessage(nested);
    if (extracted && extracted !== "An unknown error occurred.") {
      return extracted;
    }

    try {
      const json = JSON.stringify(record);
      if (json && json !== "{}") return json;
    } catch {
      // ignore JSON stringify errors
    }
  }

  return "An unknown error occurred.";
}

/** The provider's own error, which OpenRouter passes on as a JSON string or object. */
function rawProviderMessage(raw: unknown): string {
  let value = raw;
  if (typeof raw === "string") {
    try {
      value = JSON.parse(raw);
    } catch {
      return raw.trim().slice(0, 500);
    }
  }
  return extractErrorMessage(value).slice(0, 500);
}
