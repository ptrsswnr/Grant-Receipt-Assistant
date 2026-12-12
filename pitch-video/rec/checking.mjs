// rec/checking.mjs — อัดเฉพาะหน้า "กำลังตรวจสอบ" ใหม่ (ข้อความบนจอแก้ให้ตรงกับเว็บเดโมแล้ว)
// อัปโหลดใบเสร็จฉบับแรกซ้ำ ระบบจะเตือนว่าใบซ้ำก่อนบันทึก → กด "ไม่บันทึกใบนี้" จึงไม่มีข้อมูลใหม่ในบัญชี
import { open, SITE, HERE } from './browser.mjs';
import path from 'node:path'; import fs from 'node:fs';
const OUT = path.join(HERE, 'footage', 'checking'); fs.mkdirSync(OUT, { recursive: true });
const R = f => path.join(HERE, 'rec', 'receipts', f);
const marks = []; let T0 = 0;
const mark = (name, extra = {}) => { const t = (Date.now() - T0) / 1000; marks.push({ name, t, ...extra }); console.log(t.toFixed(1).padStart(6), name, JSON.stringify(extra)); };
const { ctx, page } = await open({ video: OUT }); T0 = Date.now();
const wait = ms => page.waitForTimeout(ms);
let mx = 800, my = 450;
async function glide(x, y, ms = 700) { const n = Math.max(8, Math.round(ms / 16)); for (let i = 1; i <= n; i++) { const k = i / n, e = k < .5 ? 2 * k * k : 1 - Math.pow(-2 * k + 2, 2) / 2; await page.mouse.move(mx + (x - mx) * e, my + (y - my) * e); await wait(ms / n); } mx = x; my = y; }
async function click(loc, ms = 700) { await loc.scrollIntoViewIfNeeded(); const b = await loc.boundingBox(); await glide(b.x + b.width / 2, b.y + b.height / 2, ms); await wait(150); await page.mouse.down(); await wait(90); await page.mouse.up(); }
await page.goto(`${SITE}/new-receipt.html?projectId=project001`);
await page.waitForSelector('#step1Button'); await page.waitForLoadState('networkidle').catch(() => {}); await wait(2000);
mark('upload');
const [fc] = await Promise.all([page.waitForEvent('filechooser'), click(page.locator('label.dropzone'))]);
await fc.setFiles(['receipt-v1.png', 'inspection-photos.png'].map(R)); await wait(1500);
const consent = page.locator('#privacyConsentCheckbox'); if (await consent.isVisible()) { await click(consent, 500); await wait(300); }
await click(page.locator('#step1Button'), 600);
mark('checking');
const texts = new Set(); const t1 = Date.now(); let outcome = 'timeout';
while (Date.now() - t1 < 300000) {
  texts.add((await page.locator('#aiProcessingText').textContent().catch(() => '')).trim());
  if (await page.locator('#duplicateSection').isVisible()) { mark('duplicate'); await wait(800); await click(page.locator('#duplicateSkip'), 500); outcome = 'skipped'; break; }
  if (await page.locator('#step3').isVisible()) { outcome = 'saved'; break; }
  if (await page.locator('#warningBox').isVisible()) { outcome = 'warning: ' + (await page.locator('#warningBox').textContent()).trim(); break; }
  await wait(300);
}
await wait(2500); mark('end', { outcome, intro: (await page.locator('#processingIntro').textContent()).trim(), texts: [...texts].filter(Boolean) });
const v = page.video(); await ctx.close(); const dest = path.join(HERE, 'footage', 'checking.webm'); fs.renameSync(await v.path(), dest);
fs.writeFileSync(path.join(HERE, 'footage', 'checking-marks.json'), JSON.stringify(marks, null, 1)); console.log('saved', dest);
