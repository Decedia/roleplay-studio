/** Fixed addresses for services whose URL depends on a user setting. */

/** Z.AI runs two separate sites; a key only works on the one it was made on. */
export const ZAI_BASE_URLS = {
  intl: "https://api.z.ai/api/paas/v4",
  cn: "https://open.bigmodel.cn/api/paas/v4",
} as const;

export const zaiBaseUrl = (region: unknown) => (region === "cn" ? ZAI_BASE_URLS.cn : ZAI_BASE_URLS.intl);

/** A Cloudflare account ID: 32 hex characters. Checked because it goes into the URL. */
export const CLOUDFLARE_ACCOUNT_ID = /^[a-f0-9]{32}$/i;

export const CLOUDFLARE_ACCOUNT_ERROR =
  "Cloudflare account ID should be 32 letters and numbers. Find it in the Cloudflare dashboard under Workers AI.";

export function cloudflareAccountBase(accountId: unknown): string | null {
  if (typeof accountId !== "string" || !CLOUDFLARE_ACCOUNT_ID.test(accountId.trim())) return null;
  return `https://api.cloudflare.com/client/v4/accounts/${accountId.trim()}/ai`;
}
