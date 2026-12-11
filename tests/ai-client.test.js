// ทดสอบการแปลงคำขอ/คำตอบของ Claude Messages API (ส่วนที่เป็นฟังก์ชันบริสุทธิ์ ไม่เรียกเน็ต)
const test = require("node:test");
const assert = require("node:assert");
const AiClient = require("../app/js/ai-client.js");

const CFG = { maxTokens: 16000, effort: "medium" };

test("anthropic preset ใช้ Messages API ไม่ใช่ chat/completions", () => {
  const preset = AiClient.PRESETS.anthropic;
  assert.strictEqual(preset.endpoint, "https://api.anthropic.com/v1/messages");
  assert.strictEqual(preset.wire, "anthropic");
  assert.strictEqual(preset.needsKey, true);
});

test("resolveConfig ตั้ง wire/effort/maxTokens ให้ anthropic", () => {
  const cfg = AiClient.resolveConfig({ provider: "anthropic", apiKey: "sk-ant-test" });
  assert.strictEqual(cfg.wire, "anthropic");
  assert.strictEqual(cfg.model, "claude-opus-5-5");
  assert.strictEqual(cfg.effort, "medium");
  assert.strictEqual(cfg.maxTokens, 16000);
});

test("ผู้ให้บริการแบบ OpenAI ยังเป็น wire openai เหมือนเดิม", () => {
  const cfg = AiClient.resolveConfig({ provider: "openrouter", apiKey: "sk-or-v1-test" });
  assert.strictEqual(cfg.wire, "openai");
});

test("body ต้องมี max_tokens และห้ามมี temperature (โมเดลปัจจุบันตอบ 400)", () => {
  const body = AiClient.toAnthropicBody([{ role: "user", content: "สวัสดี" }], "claude-opus-5-5", CFG);
  assert.strictEqual(body.max_tokens, 16000);
  assert.strictEqual(body.model, "claude-opus-5-5");
  assert.ok(!("temperature" in body));
  assert.ok(!("top_p" in body));
  assert.deepStrictEqual(body.messages, [{ role: "user", content: "สวัสดี" }]);
});

test("ข้อความ role system ย้ายขึ้นไปเป็น field system ไม่อยู่ใน messages", () => {
  const body = AiClient.toAnthropicBody(
    [{ role: "system", content: "คุณคือผู้ตรวจเอกสาร" }, { role: "user", content: "ตรวจให้หน่อย" }],
    "claude-opus-5-5", CFG);
  assert.strictEqual(body.system, "คุณคือผู้ตรวจเอกสาร");
  assert.strictEqual(body.messages.length, 1);
  assert.strictEqual(body.messages[0].role, "user");
});

test("ไม่มี system → ไม่ใส่ field system", () => {
  const body = AiClient.toAnthropicBody([{ role: "user", content: "hi" }], "claude-opus-5-5", CFG);
  assert.ok(!("system" in body));
});

test("image_url (data URL) แปลงเป็น source base64 พร้อม media_type", () => {
  const blocks = AiClient.toAnthropicContent([
    { type: "text", text: "อ่านใบเสร็จนี้" },
    { type: "image_url", image_url: { url: "data:image/png;base64,AAAB" } },
  ]);
  assert.deepStrictEqual(blocks[0], { type: "text", text: "อ่านใบเสร็จนี้" });
  assert.deepStrictEqual(blocks[1], {
    type: "image", source: { type: "base64", media_type: "image/png", data: "AAAB" },
  });
});

test("รูปที่ไม่ใช่ data URL ต้อง throw ไม่ใช่ส่งของเสียขึ้นไป", () => {
  assert.throws(
    () => AiClient.toAnthropicContent([{ type: "image_url", image_url: { url: "https://example.com/a.png" } }]),
    /base64/);
});

test("readAnthropicText ต่อเฉพาะ block ที่เป็น text", () => {
  const text = AiClient.readAnthropicText({
    stop_reason: "end_turn",
    content: [{ type: "thinking", thinking: "" }, { type: "text", text: "{\"verdict\":" }, { type: "text", text: "\"pass\"}" }],
  }, "Claude");
  assert.strictEqual(text, '{"verdict":"pass"}');
});

test("stop_reason refusal ต้อง throw ไม่ใช่คืนข้อความว่าง", () => {
  assert.throws(
    () => AiClient.readAnthropicText({ stop_reason: "refusal", stop_details: { category: "bio" }, content: [] }, "Claude"),
    /bio/);
});

test("proxy + wire anthropic: ไม่ต้องมีคีย์ฝั่งเว็บ แต่ยังนับเป็นตั้งค่าแล้ว", () => {
  const raw = { provider: "proxy", wire: "anthropic", endpoint: "https://worker.test/v1/messages", model: "claude-opus-5-5" };
  const cfg = AiClient.resolveConfig(raw);
  assert.strictEqual(cfg.wire, "anthropic");
  assert.strictEqual(cfg.needsKey, false);
  assert.strictEqual(cfg.apiKey, "");
  assert.strictEqual(AiClient.isConfigured(raw), true);
});

test("chat ผ่าน proxy: ส่ง Firebase ID token ไม่ส่งคีย์ และ body ยังเป็นแบบ Claude", async () => {
  let sent;
  const fetchImpl = async (url, init) => {
    sent = { url, init };
    return { ok: true, json: async () => ({ content: [{ type: "text", text: "ok" }] }) };
  };
  const text = await AiClient.chat([{ role: "user", content: "hi" }], {
    config: { provider: "proxy", wire: "anthropic", endpoint: "https://worker.test/v1/messages", model: "claude-opus-5-5" },
    fetchImpl, idToken: "id-token-123",
  });
  assert.strictEqual(text, "ok");
  assert.strictEqual(sent.url, "https://worker.test/v1/messages");
  assert.strictEqual(sent.init.headers.Authorization, "Bearer id-token-123");
  assert.ok(!("x-api-key" in sent.init.headers));
  assert.strictEqual(JSON.parse(sent.init.body).max_tokens, 16000);
});

test("chat ตรงไป Claude: ยังส่ง x-api-key ไม่ใช่ Authorization", async () => {
  let sent;
  const fetchImpl = async (url, init) => {
    sent = { url, init };
    return { ok: true, json: async () => ({ content: [{ type: "text", text: "ok" }] }) };
  };
  await AiClient.chat([{ role: "user", content: "hi" }], {
    config: { provider: "anthropic", apiKey: "sk-ant-test" },
    fetchImpl,
  });
  assert.strictEqual(sent.init.headers["x-api-key"], "sk-ant-test");
  assert.ok(!("Authorization" in sent.init.headers));
  assert.strictEqual(sent.init.headers["anthropic-dangerous-direct-browser-access"], "true");
});

test("โหมดสาธิตบังคับใช้โมเดลที่ถูกกว่า แม้ผู้เรียกจะส่ง config มาเอง", () => {
  globalThis.DEMO_CONFIG = { enabled: true, model: "claude-sonnet-5-5" };
  try {
    const cfg = AiClient.resolveConfig({ provider: "anthropic", apiKey: "sk-ant-test", model: "claude-opus-5-5" });
    assert.strictEqual(cfg.model, "claude-sonnet-5-5");
    assert.strictEqual(cfg.visionModel, "claude-sonnet-5-5");
  } finally {
    delete globalThis.DEMO_CONFIG;
  }
});

test("นอกโหมดสาธิต (และใน Node ที่ไม่มี DEMO_CONFIG) โมเดลที่ตั้งไว้ไม่ถูกเปลี่ยน", () => {
  globalThis.DEMO_CONFIG = { enabled: false, model: "claude-sonnet-5-5" };
  try {
    assert.strictEqual(AiClient.resolveConfig({ provider: "anthropic", apiKey: "sk-ant-test" }).model, "claude-opus-5-5");
  } finally {
    delete globalThis.DEMO_CONFIG;
  }
  assert.strictEqual(AiClient.resolveConfig({ provider: "anthropic", apiKey: "sk-ant-test" }).model, "claude-opus-5-5");
});
