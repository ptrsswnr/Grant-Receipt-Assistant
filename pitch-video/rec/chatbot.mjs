// rec/chatbot.mjs — อัดแชตบอตถามตอบระเบียบ (เจ้าของงาน 2026-12-12: คลิปลืมแชตบอต)
// เปิดหน้าประมาณการ → กดปุ่ม "ถามเรื่องเอกสาร" ในแถบซ้าย → พิมพ์คำถาม → รอคำตอบจาก AI (เรียก AI 1 ครั้ง)
import { open, SITE, HERE } from './browser.mjs';
import path from 'node:path'; import fs from 'node:fs';
const OUT = path.join(HERE, 'footage', 'chatbot'); fs.mkdirSync(OUT, { recursive: true });
const marks = []; let T0 = 0;
const mark = (name, extra = {}) => { const t = (Date.now() - T0) / 1000; marks.push({ name, t, ...extra }); console.log(t.toFixed(1).padStart(6), name, JSON.stringify(extra)); };
const { ctx, page } = await open({ video: OUT }); T0 = Date.now();
const wait = ms => page.waitForTimeout(ms);
let mx = 800, my = 450;
async function glide(x, y, ms = 700) { const n = Math.max(8, Math.round(ms / 16)); for (let i = 1; i <= n; i++) { const k = i / n, e = k < .5 ? 2 * k * k : 1 - Math.pow(-2 * k + 2, 2) / 2; await page.mouse.move(mx + (x - mx) * e, my + (y - my) * e); await wait(ms / n); } mx = x; my = y; }
async function click(loc, ms = 700) { await loc.scrollIntoViewIfNeeded(); const b = await loc.boundingBox(); await glide(b.x + b.width / 2, b.y + b.height / 2, ms); await wait(150); await page.mouse.down(); await wait(90); await page.mouse.up(); }
await page.goto(`${SITE}/budget.html?projectId=project001`);
await page.waitForSelector('.qa-toggle, .qa-fab', { timeout: 60000 }); await page.waitForLoadState('networkidle').catch(() => {}); await wait(2500);
mark('page');
await click(page.locator('.qa-toggle, .qa-fab').first(), 900);
await wait(900); mark('open');
await click(page.locator('#qaBotInput'), 500);
await page.keyboard.type('ซื้อวัสดุสำนักงาน ต้องแนบเอกสารอะไรบ้าง', { delay: 70 });
await wait(500); mark('typed');
await click(page.locator('#qaBotSend'), 500);
mark('asked');
const t1 = Date.now(); let answer = '';
while (Date.now() - t1 < 180000) {
  answer = (await page.locator('.qa-msg--bot .qa-msg__bubble').last().textContent().catch(() => '')).trim();
  if (answer && !answer.startsWith('กำลังค้นระเบียบ')) break;
  await wait(300);
}
mark('answered', { chars: answer.length, ok: !answer.startsWith('ขออภัย') });
// กล่องแชตเลื่อนลงล่างสุดเอง → ย้อนขึ้นไปให้เห็นคำถาม แล้วค่อยๆ เลื่อนอ่านคำตอบลงมา (ให้คนดูอ่านทัน)
await page.evaluate(() => { const m = document.getElementById('qaBotMessages'); const q = m.querySelectorAll('.qa-msg--user'); m.scrollTop = q[q.length - 1].offsetTop - 8; });
await wait(1500); mark('scroll');
await page.evaluate(() => new Promise(res => { const m = document.getElementById('qaBotMessages'); const a = m.scrollTop, b = m.scrollHeight - m.clientHeight, t0 = performance.now(), D = 9000;
  const step = now => { const k = Math.min(1, (now - t0) / D); m.scrollTop = a + (b - a) * (k < .5 ? 2 * k * k : 1 - Math.pow(-2 * k + 2, 2) / 2); k < 1 ? requestAnimationFrame(step) : res(); }; requestAnimationFrame(step); }));
await wait(2000); mark('end');
const v = page.video(); await ctx.close(); const dest = path.join(HERE, 'footage', 'chatbot.webm'); fs.renameSync(await v.path(), dest);
fs.writeFileSync(path.join(HERE, 'footage', 'chatbot-marks.json'), JSON.stringify(marks, null, 1)); console.log('saved', dest);
