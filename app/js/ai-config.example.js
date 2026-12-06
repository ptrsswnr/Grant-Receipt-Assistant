// คัดลอกไฟล์นี้เป็น ai-config.local.js (gitignored — ห้าม commit) แล้วเลือกผู้ให้บริการ AI แบบใดแบบหนึ่ง
// ไม่มีไฟล์นี้ = ระบบใช้ข้อมูลตัวอย่างแทนการอ่านด้วย AI และใช้คำอธิบายจากกฎล้วน (ผลตัดสินไม่เปลี่ยน
// เพราะ rule engine เป็นคนตัดสินเสมอ AI แค่อ่านใบเสร็จและเรียบเรียงคำอธิบาย)

// 1) Claude API (Anthropic) — คีย์ของเจ้าของโครงการเอง https://platform.claude.com/settings/keys
//    model ที่ใช้ได้ เช่น claude-opus-5-5 (ดีสุด) / claude-sonnet-5-5 (ถูกกว่า) / claude-haiku-5-5 (ถูกสุด)
//    โมเดล Claude รุ่นปัจจุบันไม่รับ temperature แล้ว — js/ai-client.js ตัดทิ้งให้เอง ไม่ต้องแก้ที่เรียก
//    effort คุมความลึกในการคิดและค่าใช้จ่าย: low / medium (ค่าเริ่มต้นที่นี่) / high / xhigh / max
window.AI_CONFIG = { provider: "anthropic", apiKey: "sk-ant-your-key-here", model: "claude-opus-5-5", effort: "medium" };

// 2) OpenRouter — คีย์ของคลาส (เสียเงิน ใช้ได้เฉพาะวิชาเรียน) https://openrouter.ai/keys
// window.AI_CONFIG = { provider: "openrouter", apiKey: "sk-or-v1-your-key-here" };

// 3) Ollama — รันโมเดลในเครื่องตัวเอง ฟรี ใบเสร็จไม่ออกจากเครื่อง (เหมาะกับงานวิจัยจริง)
//    ติดตั้ง https://ollama.com แล้วรัน: ollama pull gemma3:4b
//    ต้องอนุญาตให้เว็บเรียกได้: ตั้ง env OLLAMA_ORIGINS=http://localhost:4173 ก่อนเปิด ollama
// window.AI_CONFIG = { provider: "ollama", model: "gemma3:4b" };

// 4) Proxy — เซิร์ฟเวอร์ตัวกลางถือคีย์ไว้ (ดู proxy/README.md) เบราว์เซอร์ไม่เห็นคีย์เลย
// window.AI_CONFIG = { provider: "proxy", endpoint: "https://<your-worker>.workers.dev/v1/chat/completions", model: "google/gemini-2.5-flash-lite" };

// 5) Custom — endpoint อื่นที่เป็น OpenAI-compatible
// window.AI_CONFIG = { provider: "custom", name: "ชื่อที่แสดง", endpoint: "https://.../v1/chat/completions", apiKey: "...", model: "..." };

// คำเตือนเรื่องคีย์: ไฟล์นี้ถูกอัปโหลดขึ้นเว็บไปด้วยตอน firebase deploy --only hosting
// ใครเปิดเว็บก็อ่านคีย์ได้จาก dev tools ถ้าเป็นคีย์ที่ผูกบัตรเครดิตของคุณเอง (เช่น Claude API)
// ให้ใช้เฉพาะตอนรันบนเครื่องตัวเอง หรือใช้ provider "proxy" ตอน deploy

// ความเป็นส่วนตัว (2026-11-29) — ข้อความ OCR ถูกปิดข้อมูลส่วนบุคคลเสมอ (js/pii-mask.js) ก่อนส่งให้ AI และก่อนบันทึก
//   sendImagesToAi: false (ค่าเริ่มต้น) — ไม่ส่งรูปใบเสร็จออกนอกเครื่อง ต้องเปิด OCR ในเครื่อง (research/ocr/server.py) ก่อนอัปโหลด
//   sendImagesToAi: true — ส่งรูปให้โมเดลที่ดูรูปได้ (visionModel) ด้วย รูปมีข้อมูลส่วนบุคคลครบ ใช้เฉพาะเอกสารที่ปิดข้อมูลเองแล้ว
// window.PRIVACY_CONFIG = { sendImagesToAi: false };

// verdictMode — ใครเป็นผู้ตัดสินผล pass/fail ของใบเสร็จ (js/new-receipt.js)
//   'llm'  (ค่าเริ่มต้นถ้าไม่ตั้งค่านี้เลย) — LLM ตัดสินเองจาก OCR + ระเบียบ (js/llm-verdict.js)
//   'rule' — js/rule-engine.js ตัดสินแบบเทียบตัวเลขล้วน เหมือนเดิมก่อน Stage A (ไว้เทียบผลใน Stage B)
// window.VERDICT_CONFIG = { mode: "llm" };
