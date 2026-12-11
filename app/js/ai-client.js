// ─────────────────────────────────────────────────────────────
// js/ai-client.js — จุดเดียวที่เรียก AI (LLM) ทั้งระบบ เปลี่ยนผู้ให้บริการได้โดยแก้ config อย่างเดียว
// ผู้ให้บริการส่วนใหญ่ใช้รูปแบบ "OpenAI-compatible chat completions" เหมือนกัน ยกเว้น anthropic
// ที่ใช้ Messages API ของตัวเอง (แปลงให้ใน toAnthropicBody/readAnthropicText):
//   - anthropic  : Claude API โดยตรง (api.anthropic.com) ใช้คีย์ sk-ant-... ของเจ้าของเอง
//   - openrouter : คีย์ของคลาส (เสียเงิน, ใช้ได้เฉพาะวิชาเรียน)
//   - ollama     : โมเดลรันในเครื่องตัวเอง ฟรี ข้อมูลใบเสร็จไม่ออกจากเครื่อง (เหมาะกับงานวิจัย/EC)
//   - proxy      : เซิร์ฟเวอร์ตัวกลาง (proxy/worker.js) ถือคีย์ไว้ฝั่งเซิร์ฟเวอร์ เบราว์เซอร์ไม่เห็นคีย์
//                  ถ้าปลายทางของตัวกลางคือ Claude ต้องใส่ wire: "anthropic" ด้วย จะได้แปลงรูปแบบเหมือนเรียกตรง
//   - custom     : endpoint อื่นที่เป็น OpenAI-compatible (ระบุ endpoint + model เอง)
// ตั้งค่าใน js/ai-config.local.js (gitignored) — ดูตัวอย่างใน js/ai-config.example.js
// ใช้ได้ทั้งเบราว์เซอร์ (window.AiClient) และ Node (require) เพื่อให้สคริปต์ประเมินผลใช้โค้ดเดียวกัน
// ─────────────────────────────────────────────────────────────
(function (root, factory) {
  var api = factory(root);
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.AiClient = api;
})(typeof self !== "undefined" ? self : this, function (root) {
  // เวอร์ชัน API ของ Anthropic ที่โค้ดนี้เขียนตาม — เปลี่ยนเมื่อย้ายเวอร์ชันเท่านั้น
  var ANTHROPIC_VERSION = "2026-10-21";
  var ANTHROPIC_MAX_TOKENS = 16000;
  var ANTHROPIC_FALLBACK_BETA = "server-side-fallback-2026-07-01";

  var PRESETS = {
    anthropic: { name: "Claude (Anthropic)", endpoint: "https://api.anthropic.com/v1/messages", model: "claude-opus-5-5", needsKey: true, wire: "anthropic" },
    openrouter: { name: "OpenRouter", endpoint: "https://openrouter.ai/api/v1/chat/completions", model: "google/gemini-2.5-flash-lite", needsKey: true },
    ollama: { name: "Ollama (ในเครื่อง)", endpoint: "http://localhost:11434/v1/chat/completions", model: "gemma3:4b", needsKey: false },
    proxy: { name: "Proxy", endpoint: "", model: "", needsKey: false },
    custom: { name: "Custom", endpoint: "", model: "", needsKey: false },
  };

  // config ที่ใช้จริง: AI_CONFIG ถ้ามี, ไม่งั้นรองรับแบบเก่า (OPENROUTER_API_KEY อย่างเดียว)
  function resolveConfig(override) {
    var raw = override || (root && root.AI_CONFIG) || null;
    if (!raw && root && root.OPENROUTER_API_KEY) raw = { provider: "openrouter", apiKey: root.OPENROUTER_API_KEY };
    if (!raw) return null;
    var preset = PRESETS[raw.provider] || PRESETS.custom;
    var cfg = {
      provider: raw.provider || "custom",
      name: raw.name || preset.name,
      endpoint: raw.endpoint || preset.endpoint,
      model: raw.model || preset.model,
      visionModel: raw.visionModel || raw.model || preset.model,
      apiKey: raw.apiKey || "",
      needsKey: preset.needsKey,
      wire: raw.wire || preset.wire || "openai",
      effort: raw.effort || "medium",
      maxTokens: raw.maxTokens || ANTHROPIC_MAX_TOKENS,
    };
    // เว็บสาธิตบังคับใช้โมเดลที่ถูกและเร็วกว่า ไม่ว่าผู้เรียกจะส่ง config มาแบบไหน (ดู js/demo-config.js)
    // ใน Node ไม่มี DEMO_CONFIG อยู่แล้ว สคริปต์วิจัยจึงไม่ได้รับผลกระทบ
    var demo = (root && root.DEMO_CONFIG) || (typeof globalThis !== "undefined" ? globalThis.DEMO_CONFIG : null);
    if (demo && demo.enabled && demo.model) {
      cfg.model = demo.model;
      cfg.visionModel = demo.model;
    }
    if (!cfg.endpoint || !cfg.model) return null;
    if (cfg.needsKey && (!cfg.apiKey || /your-key-here|วางคีย์/.test(cfg.apiKey))) return null;
    return cfg;
  }

  function isConfigured(override) {
    return !!resolveConfig(override);
  }

  // ข้อความสั้นๆ บอกผู้ใช้ว่าใช้ AI ตัวไหน เช่น "OpenRouter · google/gemini-2.5-flash-lite"
  function describe(override, vision) {
    var cfg = resolveConfig(override);
    return cfg ? cfg.name + " · " + (vision ? cfg.visionModel : cfg.model) : "";
  }

  function modelName(override, vision) {
    var cfg = resolveConfig(override);
    return cfg ? (vision ? cfg.visionModel : cfg.model) : null;
  }

  // รูป: OpenAI ใช้ image_url (data URL) ส่วน Anthropic ใช้ source แบบ base64 แยก media_type
  function toAnthropicContent(content) {
    if (typeof content === "string") return content;
    return (content || []).map(function (part) {
      if (part && part.type === "image_url") {
        var url = (part.image_url && part.image_url.url) || "";
        var parsed = /^data:([^;,]+);base64,([\s\S]*)$/.exec(url);
        if (!parsed) throw new Error("Claude API รับรูปเป็น data URL แบบ base64 เท่านั้น");
        return { type: "image", source: { type: "base64", media_type: parsed[1], data: parsed[2] } };
      }
      return { type: "text", text: (part && part.text) || "" };
    });
  }

  // แปลง messages แบบ OpenAI เป็น body ของ Messages API
  // หมายเหตุสำคัญ: โมเดล Claude รุ่นปัจจุบันถอด temperature/top_p/top_k ออกแล้ว ส่งไปจะได้ 400
  // จึงตัดทิ้งที่นี่ ไม่ต้องแก้ทุกจุดที่เรียก (llm-verdict.js ฯลฯ ยังส่ง temperature: 0 มาได้เหมือนเดิม)
  function toAnthropicBody(messages, model, cfg) {
    var systemParts = [];
    var chatMessages = [];
    (messages || []).forEach(function (m) {
      if (m && m.role === "system") {
        systemParts.push(typeof m.content === "string" ? m.content : toAnthropicContent(m.content).map(function (b) { return b.text || ""; }).join("\n"));
        return;
      }
      chatMessages.push({ role: m.role, content: toAnthropicContent(m.content) });
    });
    var body = {
      model: model,
      max_tokens: cfg.maxTokens,
      messages: chatMessages,
      output_config: { effort: cfg.effort },
      // เผื่อกรณีตัวกรองความปลอดภัยปฏิเสธคำขอ ให้เซิร์ฟเวอร์สลับโมเดลสำรองให้เองแทนที่จะล้มทั้งใบ
      // (ต้องคู่กับ header anthropic-beta: ANTHROPIC_FALLBACK_BETA ใน chat() — beta ส่งทาง header ไม่ใช่ body)
      fallbacks: "default",
    };
    if (systemParts.length) body.system = systemParts.join("\n\n");
    return body;
  }

  function readAnthropicText(result, name) {
    if (result && result.stop_reason === "refusal") {
      var why = (result.stop_details && result.stop_details.category) || "ไม่ระบุ";
      throw new Error(name + " ปฏิเสธคำขอนี้ (" + why + ")");
    }
    return (result && result.content ? result.content : [])
      .filter(function (b) { return b && b.type === "text"; })
      .map(function (b) { return b.text; })
      .join("");
  }

  // proxy ไม่มีคีย์ฝั่งเว็บ แต่ต้องพิสูจน์ว่าล็อกอินอยู่ด้วย Firebase ID token (ดู proxy/worker.js)
  async function proxyIdToken(cfg, opts) {
    if (opts.idToken) return opts.idToken;
    if (cfg.provider !== "proxy") return "";
    var auth = root && root.firebase && root.firebase.auth ? root.firebase.auth() : null;
    return auth && auth.currentUser ? await auth.currentUser.getIdToken() : "";
  }

  // messages: รูปแบบ OpenAI chat; opts: { vision, temperature, config, fetchImpl, idToken }
  async function chat(messages, opts) {
    opts = opts || {};
    var cfg = resolveConfig(opts.config);
    if (!cfg) throw new Error("ยังไม่ได้ตั้งค่า AI (ดู js/ai-config.example.js)");
    var headers = { "Content-Type": "application/json" };
    var model = opts.vision ? cfg.visionModel : cfg.model;
    if (cfg.wire === "anthropic") {
      if (cfg.provider === "proxy") {
        // ผ่านตัวกลาง: คีย์อยู่ฝั่งเซิร์ฟเวอร์ ส่ง Firebase ID token แทน แล้วให้ worker เป็นคนใส่ header ของ Anthropic
        var proxyToken = await proxyIdToken(cfg, opts);
        if (proxyToken) headers.Authorization = "Bearer " + proxyToken;
      } else {
        headers["x-api-key"] = cfg.apiKey;
        headers["anthropic-version"] = ANTHROPIC_VERSION;
        headers["anthropic-beta"] = ANTHROPIC_FALLBACK_BETA;
        // จำเป็นเมื่อเรียกจากเบราว์เซอร์โดยตรง มิฉะนั้นติด CORS
        headers["anthropic-dangerous-direct-browser-access"] = "true";
      }
      var anthropicResponse = await (opts.fetchImpl || fetch)(cfg.endpoint, {
        method: "POST", headers: headers, body: JSON.stringify(toAnthropicBody(messages, model, cfg)),
      });
      if (!anthropicResponse.ok) {
        var anthropicError = await anthropicResponse.text();
        throw new Error(cfg.name + " error " + anthropicResponse.status + ": " + anthropicError.slice(0, 200));
      }
      var anthropicText = readAnthropicText(await anthropicResponse.json(), cfg.name);
      if (!anthropicText) throw new Error(cfg.name + " ไม่ส่งข้อความกลับมา");
      return anthropicText.trim();
    }
    if (cfg.apiKey) headers.Authorization = "Bearer " + cfg.apiKey;
    var idToken = await proxyIdToken(cfg, opts);
    if (idToken) headers.Authorization = "Bearer " + idToken;
    var body = { model: model, messages: messages };
    if (typeof opts.temperature === "number") body.temperature = opts.temperature;
    var doFetch = opts.fetchImpl || fetch;
    var response = await doFetch(cfg.endpoint, { method: "POST", headers: headers, body: JSON.stringify(body) });
    if (!response.ok) {
      var errBody = await response.text();
      throw new Error(cfg.name + " error " + response.status + ": " + errBody.slice(0, 200));
    }
    var result = await response.json();
    var content = result.choices && result.choices[0] && result.choices[0].message && result.choices[0].message.content;
    if (!content) throw new Error(cfg.name + " ไม่ส่งข้อความกลับมา");
    return String(content).trim();
  }

  // โมเดลบางตัวห่อ JSON ด้วย ```json ... ``` หรือมีข้อความนำหน้า — ดึงเฉพาะก้อน JSON ก่อน parse
  function extractJson(text) {
    var fenced = text.match(/```(?:json)?\s*([\s\S]*?)```/i);
    var body = (fenced ? fenced[1] : text).trim();
    if (body[0] !== "{" && body[0] !== "[") {
      var start = body.indexOf("{");
      var end = body.lastIndexOf("}");
      if (start !== -1 && end > start) body = body.slice(start, end + 1);
    }
    return JSON.parse(body);
  }

  return { PRESETS: PRESETS, ANTHROPIC_VERSION: ANTHROPIC_VERSION, toAnthropicContent: toAnthropicContent, toAnthropicBody: toAnthropicBody, readAnthropicText: readAnthropicText, resolveConfig: resolveConfig, isConfigured: isConfigured, describe: describe, modelName: modelName, chat: chat, extractJson: extractJson };
});
