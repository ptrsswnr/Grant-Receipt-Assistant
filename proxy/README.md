# AI proxy (Cloudflare Worker)

ตอนนี้ API key อยู่ใน `app/js/ai-config.local.js` ซึ่งถูก deploy ขึ้นเว็บด้วย ใครเปิด dev tools ก็เห็นคีย์
proxy นี้ย้ายคีย์ไปไว้ฝั่งเซิร์ฟเวอร์แทน

```
เว็บ (ล็อกอินแล้ว) ──Firebase ID token──▶ Worker (ถือคีย์ลับ) ──คีย์──▶ Claude API หรือผู้ให้บริการอื่น
```

Worker จะตรวจ 4 อย่างก่อนส่งต่อ:

1. ต้องเป็นผู้ใช้ที่ล็อกอินเว็บอยู่ (ตรวจลายเซ็น Firebase ID token)
2. ต้องมาจากเว็บที่อนุญาต (`ALLOWED_ORIGINS`)
3. ต้องใช้โมเดลที่อนุญาต (`ALLOWED_MODELS`)
4. คำตอบยาวได้ไม่เกิน `MAX_OUTPUT_TOKENS`

คนนอกจึงเอา proxy ไปใช้เปลืองเครดิตไม่ได้

Cloudflare Workers แบบฟรีรับได้ 100,000 ครั้งต่อวัน และไม่ต้องผูกบัตรเครดิต

## รองรับทั้ง Claude และผู้ให้บริการแบบ OpenAI

`UPSTREAM_WIRE` ใน `wrangler.toml` เป็นตัวบอกว่าปลายทางพูดภาษาไหน

| ปลายทาง | `UPSTREAM_URL` | `UPSTREAM_WIRE` | path ที่เว็บเรียก |
|---|---|---|---|
| Claude API | `https://api.anthropic.com/v1/messages` | `anthropic` | `/v1/messages` |
| OpenRouter / OpenAI-compatible | `https://openrouter.ai/api/v1/chat/completions` | ไม่ต้องใส่ | `/v1/chat/completions` |

Worker **ไม่แปลงรูปแบบ** คำขอเอง — `app/js/ai-client.js` แปลงมาให้แล้ว worker แค่ใส่คีย์กับ header
ให้ถูกชนิดแล้วส่งต่อ โค้ดแปลงของ Claude จึงอยู่ที่เดียวคือ `ai-client.js` ซึ่งมีเทสต์คุมอยู่
ถ้าฝั่งเว็บส่งรูปแบบผิดชนิด worker จะตอบ 400 พร้อมบอกว่าให้ใส่ `wire` ไม่ปล่อยให้ปลายทางตอบ error ลอยๆ

## ติดตั้ง (ทำครั้งเดียว ต้องใช้บัญชี Cloudflare ของคุณเอง)

```
cd proxy
npx wrangler login
npx wrangler secret put UPSTREAM_API_KEY
npx wrangler deploy
```

- `wrangler login` เปิดเบราว์เซอร์ให้ล็อกอิน Cloudflare
- `wrangler secret put UPSTREAM_API_KEY` ให้วางคีย์ตอนที่ระบบถาม (คีย์ไม่ได้อยู่ในไฟล์ไหนในเครื่อง)
- `wrangler deploy` จะได้ URL แบบ `https://grant-receipt-ai-proxy.<ชื่อบัญชี>.workers.dev`

จากนั้นแก้ `app/js/ai-config.local.js` เป็น:

```js
window.AI_CONFIG = {
  provider: "proxy",
  wire: "anthropic",
  endpoint: "https://grant-receipt-ai-proxy.<ชื่อบัญชี>.workers.dev/v1/messages",
  model: "claude-opus-5-5",
};
```

แล้ว `firebase deploy --only hosting:<ชื่อเว็บ>` อีกครั้ง หลังจากนี้ไฟล์บนเว็บจะไม่มีคีย์แล้ว

ควรสร้างคีย์ใหม่ที่ผู้ให้บริการด้วย ถ้าคีย์เดิมเคยขึ้นเว็บไปแล้ว

## เพิ่มเว็บใหม่ (เช่น เว็บเดโม)

ใส่โดเมนเพิ่มใน `ALLOWED_ORIGINS` ของ `wrangler.toml` แล้ว `npx wrangler deploy` ใหม่
ถ้าลืม เว็บนั้นจะเรียก AI ไม่ได้ ขึ้น error CORS ในคอนโซลของเบราว์เซอร์

## เปลี่ยนโมเดลหรือผู้ให้บริการ

แก้ `UPSTREAM_URL` / `UPSTREAM_WIRE` / `ALLOWED_MODELS` ใน `wrangler.toml` แล้ว `npx wrangler deploy` ใหม่
`ALLOWED_MODELS` ต้องมีชื่อโมเดลที่ตั้งไว้ใน `ai-config.local.js` ไม่งั้นจะโดนปฏิเสธที่ worker

ถ้าคำขอใช้เวลานานจน worker หลุด ให้ลดรุ่นเป็น `claude-sonnet-5-5` หรือ `claude-haiku-5-5`
หรือลด `effort` ใน `ai-config.local.js`

## เทสต์

```
node --test tests/proxy.test.js
```

ใช้กุญแจที่สร้างขึ้นเองในเทสต์ (`TEST_JWKS`) แทนกุญแจจริงของ Google และ upstream ปลอม ไม่เรียกเน็ตจริง
