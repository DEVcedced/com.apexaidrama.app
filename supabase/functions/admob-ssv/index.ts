import { createClient } from "npm:@supabase/supabase-js@2.117.2";

const GOOGLE_KEYS_URL = "https://www.gstatic.com/admob/reward/verifier-keys.json";
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
let cachedKeys: { expiresAt: number; keys: Map<number, CryptoKey> } | null = null;

function decodeBase64(value: string): Uint8Array {
  const normalized = value.replace(/-/g, "+").replace(/_/g, "/");
  const binary = atob(normalized + "=".repeat((4 - normalized.length % 4) % 4));
  return Uint8Array.from(binary, (char) => char.charCodeAt(0));
}

function derEcdsaToRaw(signature: Uint8Array): Uint8Array {
  let offset = 0;
  if (signature[offset++] !== 0x30) throw new Error("Invalid ECDSA signature sequence");
  let sequenceLength = signature[offset++];
  if (sequenceLength & 0x80) {
    const count = sequenceLength & 0x7f;
    sequenceLength = 0;
    for (let i = 0; i < count; i++) sequenceLength = (sequenceLength << 8) | signature[offset++];
  }
  if (offset + sequenceLength !== signature.length) throw new Error("Invalid ECDSA signature length");
  if (signature[offset++] !== 0x02) throw new Error("Invalid ECDSA R integer");
  const rLength = signature[offset++];
  let r = signature.slice(offset, offset + rLength);
  offset += rLength;
  if (signature[offset++] !== 0x02) throw new Error("Invalid ECDSA S integer");
  const sLength = signature[offset++];
  let s = signature.slice(offset, offset + sLength);
  const trim = (part: Uint8Array) => {
    let i = 0;
    while (i < part.length - 1 && part[i] === 0) i++;
    return part.slice(i);
  };
  r = trim(r);
  s = trim(s);
  if (r.length > 32 || s.length > 32) throw new Error("ECDSA integer out of range");
  const raw = new Uint8Array(64);
  raw.set(r, 32 - r.length);
  raw.set(s, 64 - s.length);
  return raw;
}

async function getGoogleKeys(): Promise<Map<number, CryptoKey>> {
  if (cachedKeys && cachedKeys.expiresAt > Date.now()) return cachedKeys.keys;
  const response = await fetch(GOOGLE_KEYS_URL, { headers: { accept: "application/json" } });
  if (!response.ok) throw new Error("Unable to fetch Google AdMob verification keys");
  const payload = await response.json();
  if (!Array.isArray(payload.keys) || payload.keys.length === 0) throw new Error("Google returned no verification keys");
  const keys = new Map<number, CryptoKey>();
  for (const item of payload.keys) {
    if (!Number.isInteger(item.keyId) || typeof item.base64 !== "string") continue;
    const key = await crypto.subtle.importKey(
      "spki",
      decodeBase64(item.base64),
      { name: "ECDSA", namedCurve: "P-256" },
      false,
      ["verify"],
    );
    keys.set(item.keyId, key);
  }
  if (keys.size === 0) throw new Error("No valid Google AdMob verification keys");
  cachedKeys = { keys, expiresAt: Date.now() + 23 * 60 * 60 * 1000 };
  return keys;
}

function json(message: string, status = 200): Response {
  return new Response(JSON.stringify({ message }), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" },
  });
}

Deno.serve(async (request: Request) => {
  if (request.method !== "GET") return json("Method not allowed", 405);

  try {
    const configuredAdUnit = Deno.env.get("ADMOB_REWARDED_AD_UNIT_ID");
    const supabaseUrl = Deno.env.get("SUPABASE_URL");
    const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
    if (!configuredAdUnit || !supabaseUrl || !serviceRoleKey) {
      console.error("Missing required SSV environment configuration");
      return json("Reward verification is not configured", 503);
    }

    const requestUrl = new URL(request.url);
    const rawQuery = requestUrl.search.startsWith("?") ? requestUrl.search.slice(1) : "";
    const signatureMatch = rawQuery.match(/(?:^|&)signature=([^&]*)&key_id=(\d+)$/);
    if (!signatureMatch) return json("Malformed signed callback", 400);

    const signedContent = rawQuery.slice(0, signatureMatch.index! + (rawQuery[signatureMatch.index!] === "&" ? 0 : 0));
    const exactSignedContent = signedContent.endsWith("&") ? signedContent.slice(0, -1) : signedContent;
    const signature = decodeBase64(decodeURIComponent(signatureMatch[1]));
    const keyId = Number(signatureMatch[2]);
    const keys = await getGoogleKeys();
    const publicKey = keys.get(keyId);
    if (!publicKey) return json("Unknown Google signing key", 401);

    const valid = await crypto.subtle.verify(
      { name: "ECDSA", hash: "SHA-256" },
      publicKey,
      derEcdsaToRaw(signature),
      new TextEncoder().encode(exactSignedContent),
    );
    if (!valid) return json("Invalid Google signature", 401);

    const params = new URLSearchParams(rawQuery);
    const userId = params.get("user_id") ?? "";
    const transactionId = params.get("transaction_id") ?? "";
    const adUnit = params.get("ad_unit") ?? "";
    const rewardItem = (params.get("reward_item") ?? "").trim().toLowerCase();
    const rewardAmount = Number(params.get("reward_amount"));
    const customData = params.get("custom_data") ?? "";
    const callbackTimestampMs = Number(params.get("timestamp"));
    const nowMs = Date.now();

    if (!Number.isSafeInteger(callbackTimestampMs) ||
        Math.abs(nowMs - callbackTimestampMs) > 48 * 60 * 60 * 1000) {
      return json("Callback timestamp outside accepted window", 400);
    }

    // AdMob's dashboard verification request uses a documented test ad-unit
    // sentinel and dummy transaction values. Verify Google's signature above,
    // acknowledge the test, and never issue a database reward for it.
    if (adUnit === "1234567890" && rewardItem === "coins" && rewardAmount === 10) {
      console.info("Verified AdMob dashboard test callback; no reward issued");
      return json("Verified test callback; no reward issued", 200);
    }

    const callbackTimestamp = Math.floor(callbackTimestampMs / 1000);
    if (!UUID_RE.test(userId)) return json("Invalid user identifier", 400);
    if (!transactionId || transactionId.length > 200) return json("Invalid transaction identifier", 400);
    if (adUnit !== configuredAdUnit) return json("Unexpected ad unit", 400);
    if (rewardItem !== "coins" || rewardAmount !== 10) return json("Unexpected reward", 400);
    const coinReward = customData === "apex-ai-drama:rewarded-coins:v1";
    const episodeUnlockMatch = customData.match(/^apex-ai-drama:episode-unlock:v1:([A-Za-z0-9_-]{1,120})$/);
    if (!coinReward && !episodeUnlockMatch) return json("Unexpected reward placement", 400);
    if (!Number.isSafeInteger(callbackTimestamp) || Math.abs(Math.floor(nowMs / 1000) - callbackTimestamp) > 48 * 60 * 60) {
      return json("Callback timestamp outside accepted window", 400);
    }

    const admin = createClient(supabaseUrl, serviceRoleKey, {
      auth: { autoRefreshToken: false, persistSession: false },
    });
    const rpcName = coinReward ? "credit_ad_reward" : "unlock_episode_with_ad";
    const rpcArgs = coinReward ? {
      p_user_id: userId,
      p_transaction_id: transactionId,
      p_ad_unit: adUnit,
      p_reward_item: rewardItem,
      p_reward_amount: rewardAmount,
      p_callback_timestamp: callbackTimestamp,
    } : {
      p_user_id: userId,
      p_transaction_id: transactionId,
      p_episode_id: episodeUnlockMatch![1],
      p_ad_unit: adUnit,
      p_reward_amount: rewardAmount,
      p_callback_timestamp: callbackTimestamp,
    };
    const { data, error } = await admin.rpc(rpcName, rpcArgs);

    if (error) {
      if (error.message?.includes("DAILY_AD_REWARD_LIMIT")) {
        console.warn("Verified AdMob callback exceeded daily reward limit", transactionId);
        return json("Reward limit reached", 200);
      }
      console.error("Reward credit failed", error.message);
      return json("Reward processing failed", 500);
    }
    return json("Verified reward processed", 200);
  } catch (error) {
    console.error("AdMob SSV callback error", error instanceof Error ? error.message : "unknown");
    return json("Callback verification failed", 500);
  }
});