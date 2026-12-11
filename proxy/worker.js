// ─────────────────────────────────────────────────────────────
// proxy/worker.js — ตัวกลางเรียก AI (Cloudflare Worker) ถือ API key ไว้ฝั่งเซิร์ฟเวอร์ เบราว์เซอร์ไม่เห็นคีย์
//
// รับ POST /v1/chat/completions (รูปแบบ OpenAI) หรือ /v1/messages (รูปแบบ Claude) จากเว็บ
// แล้วส่งต่อไป UPSTREAM_URL พร้อมคีย์ลับ
// - รับเฉพาะผู้ที่ล็อกอินเว็บอยู่: ต้องแนบ Firebase ID token (Authorization: Bearer ...) ที่ตรวจลายเซ็นแล้ว
// - รับเฉพาะเว็บที่อนุญาต (ALLOWED_ORIGINS) และเฉพาะโมเดลที่อนุญาต (ALLOWED_MODELS)
//
// worker ตัวนี้ไม่แปลงรูปแบบคำขอ — ฝั่งเว็บ (app/js/ai-client.js) แปลงมาให้ตรงกับ UPSTREAM_WIRE แล้ว
// โค้ดแปลงรูปแบบของ Claude จึงอยู่ที่เดียวคือ ai-client.js ซึ่งมีเทสต์คุมอยู่ ไม่ต้องเขียนซ้ำสองที่
//
// ตั้งค่า (wrangler.toml [vars] + secret):
//   UPSTREAM_URL       เช่น https://api.anthropic.com/v1/messages
//   UPSTREAM_WIRE      "anthropic" (Claude API) หรือ "openai" (ค่าปกติ — OpenRouter/OpenAI-compatible)
//   UPSTREAM_API_KEY   (secret: wrangler secret put UPSTREAM_API_KEY)
//   FIREBASE_PROJECT_ID  grant-receipt-assistant
//   ALLOWED_ORIGINS    คั่นด้วยคอมมา เช่น https://grant-receipt-demo.web.app,http://localhost:4173
//   ALLOWED_MODELS     คั่นด้วยคอมมา (ว่าง = อนุญาตทุกโมเดล)
//   MAX_OUTPUT_TOKENS  เพดานความยาวคำตอบต่อครั้ง (ว่าง = ไม่จำกัด) กันคนนอกสั่งคำตอบยาวๆ เปลืองเครดิต
// ─────────────────────────────────────────────────────────────

const JWKS_URL = "https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com";
const MAX_BODY_BYTES = 8 * 1024 * 1024; // รูปใบเสร็จ base64 ใหญ่ได้ถึงประมาณนี้
// ต้องตรงกับ ANTHROPIC_VERSION / ANTHROPIC_FALLBACK_BETA ใน app/js/ai-client.js
const ANTHROPIC_VERSION = "2026-10-21";
const ANTHROPIC_FALLBACK_BETA = "server-side-fallback-2026-07-01";
// ส่งต่อเฉพาะ field ที่รู้จัก ไม่ส่งทั้งก้อนที่เบราว์เซอร์ส่งมา
const ANTHROPIC_FIELDS = ["model", "system", "messages", "max_tokens", "output_config", "fallbacks", "stop_sequences"];
const OPENAI_FIELDS = ["model", "messages", "temperature"];
const PROXY_PATHS = ["/v1/chat/completions", "/v1/messages"];
let jwksCache = { keys: null, expiresAt: 0 };

function list(value) {
  return String(value || "").split(",").map((s) => s.trim()).filter(Boolean);
}

function corsHeaders(origin) {
  return {
    "Access-Control-Allow-Origin": origin,
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Access-Control-Allow-Headers": "Authorization, Content-Type",
    "Access-Control-Max-Age": "86400",
    Vary: "Origin",
  };
}

function json(status, body, origin) {
  return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json", ...(origin ? corsHeaders(origin) : {}) } });
}

function base64UrlToBytes(s) {
  const b64 = s.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((s.length + 3) % 4);
  const bin = atob(b64);
  return Uint8Array.from(bin, (c) => c.charCodeAt(0));
}

function decodePart(s) {
  return JSON.parse(new TextDecoder().decode(base64UrlToBytes(s)));
}

async function getJwks(env) {
  if (env.TEST_JWKS) return env.TEST_JWKS; // ใช้ในการทดสอบเท่านั้น
  if (jwksCache.keys && Date.now() < jwksCache.expiresAt) return jwksCache.keys;
  const res = await fetch(JWKS_URL);
  if (!res.ok) throw new Error("โหลดกุญแจของ Firebase ไม่สำเร็จ");
  const body = await res.json();
  const maxAge = Number((/max-age=(\d+)/.exec(res.headers.get("Cache-Control") || "") || [])[1] || 3600);
  jwksCache = { keys: body.keys, expiresAt: Date.now() + maxAge * 1000 };
  return body.keys;
}

// ตรวจ Firebase ID token ตามที่ Firebase กำหนด: RS256, kid ตรงกับกุญแจของ Google, aud/iss เป็นโปรเจกต์นี้, ยังไม่หมดอายุ
export async function verifyFirebaseToken(token, env, nowSeconds = Math.floor(Date.now() / 1000)) {
  const parts = String(token || "").split(".");
  if (parts.length !== 3) throw new Error("token ไม่ถูกรูปแบบ");
  const header = decodePart(parts[0]);
  const payload = decodePart(parts[1]);
  if (header.alg !== "RS256") throw new Error("alg ไม่ถูกต้อง");
  const jwk = (await getJwks(env)).find((k) => k.kid === header.kid);
  if (!jwk) throw new Error("ไม่รู้จักกุญแจของ token");
  const key = await crypto.subtle.importKey("jwk", jwk, { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" }, false, ["verify"]);
  const ok = await crypto.subtle.verify("RSASSA-PKCS1-v1_5", key, base64UrlToBytes(parts[2]), new TextEncoder().encode(parts[0] + "." + parts[1]));
  if (!ok) throw new Error("ลายเซ็น token ไม่ถูกต้อง");
  const project = env.FIREBASE_PROJECT_ID;
  if (payload.aud !== project || payload.iss !== "https://securetoken.google.com/" + project) throw new Error("token ไม่ได้ออกให้โปรเจกต์นี้");
  if (!(payload.exp > nowSeconds) || payload.iat > nowSeconds + 300) throw new Error("token หมดอายุ");
  if (!payload.sub) throw new Error("token ไม่มีผู้ใช้");
  return payload;
}

function pick(body, fields) {
  const out = {};
  fields.forEach((f) => { if (body[f] !== undefined) out[f] = body[f]; });
  return out;
}

// เลือก header + body ที่จะส่งต่อให้ผู้ให้บริการ ตาม UPSTREAM_WIRE
// คืน { error } ถ้ารูปแบบที่เว็บส่งมาไม่ตรงกับ wire ที่ตั้งไว้ (จะได้บอกสาเหตุตรงๆ แทนที่จะให้ปลายทางตอบ 400 ลอยๆ)
export function upstreamRequest(body, env) {
  const wire = String(env.UPSTREAM_WIRE || "openai").toLowerCase();
  const cap = Number(env.MAX_OUTPUT_TOKENS || 0);
  if (wire === "anthropic") {
    if (body.max_tokens === undefined) {
      return { error: 'คำขอนี้เป็นรูปแบบ OpenAI แต่ตัวกลางตั้งไว้ต่อกับ Claude API — ใส่ wire: "anthropic" ใน ai-config.local.js' };
    }
    const out = pick(body, ANTHROPIC_FIELDS);
    if (cap > 0) out.max_tokens = Math.min(Number(out.max_tokens) || cap, cap);
    const headers = {
      "Content-Type": "application/json",
      "x-api-key": env.UPSTREAM_API_KEY,
      "anthropic-version": env.ANTHROPIC_VERSION || ANTHROPIC_VERSION,
    };
    // beta ของ fallback ต้องส่งทาง header ไม่ใช่ body (ดูหมายเหตุใน ai-client.js)
    if (out.fallbacks) headers["anthropic-beta"] = ANTHROPIC_FALLBACK_BETA;
    return { headers, body: out };
  }
  const out = pick(body, OPENAI_FIELDS);
  if (cap > 0) out.max_tokens = cap;
  return { headers: { "Content-Type": "application/json", Authorization: "Bearer " + env.UPSTREAM_API_KEY }, body: out };
}

export default {
  async fetch(request, env) {
    const origin = request.headers.get("Origin") || "";
    const allowedOrigin = list(env.ALLOWED_ORIGINS).includes(origin) ? origin : "";

    if (request.method === "OPTIONS") {
      return allowedOrigin ? new Response(null, { status: 204, headers: corsHeaders(allowedOrigin) }) : new Response(null, { status: 403 });
    }
    const url = new URL(request.url);
    if (request.method !== "POST" || !PROXY_PATHS.includes(url.pathname)) return json(404, { error: "not found" }, allowedOrigin);
    if (!allowedOrigin) return json(403, { error: "origin not allowed" });

    const auth = request.headers.get("Authorization") || "";
    try {
      await verifyFirebaseToken(auth.replace(/^Bearer\s+/i, ""), env);
    } catch (err) {
      return json(401, { error: "ต้องล็อกอินเว็บก่อน: " + err.message }, allowedOrigin);
    }

    const length = Number(request.headers.get("Content-Length") || 0);
    if (length > MAX_BODY_BYTES) return json(413, { error: "ไฟล์ใหญ่เกินไป" }, allowedOrigin);
    let body;
    try {
      body = await request.json();
    } catch {
      return json(400, { error: "body ต้องเป็น JSON" }, allowedOrigin);
    }
    const models = list(env.ALLOWED_MODELS);
    if (models.length && !models.includes(body.model)) return json(400, { error: "ไม่อนุญาตโมเดลนี้: " + body.model }, allowedOrigin);

    const forward = upstreamRequest(body, env);
    if (forward.error) return json(400, { error: forward.error }, allowedOrigin);

    const upstream = await fetch(env.UPSTREAM_URL, {
      method: "POST",
      headers: forward.headers,
      body: JSON.stringify(forward.body),
    });
    return new Response(upstream.body, { status: upstream.status, headers: { "Content-Type": "application/json", ...corsHeaders(allowedOrigin) } });
  },
};
