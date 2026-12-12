// rec/record.mjs — อัดจอเว็บเดโมจริงทั้งเรื่องในครั้งเดียว แล้วจดเวลาของแต่ละฉากไว้ใน footage/marks.json
// รอบ 1: อัปโหลดใบเสร็จสมมติ (ยังไม่มีตรา "จ่ายแล้ว") + รูปถ่ายพัสดุ → คาดว่าได้ "ต้องแก้ไข"
// รอบ 2: ส่งฉบับแก้ไข (มีตราจ่ายแล้ว) แบบแทนที่ทั้งชุด → คาดว่าได้ "ผ่าน"
// ใช้สิทธิ์ตรวจ 2 ครั้งจาก 10 ครั้งของบัญชีเดโม และเรียก AI จริง 2 รอบ
import { open, SITE, HERE } from './browser.mjs';
import path from 'node:path'; import fs from 'node:fs';

const OUT = path.join(HERE, 'footage'); fs.mkdirSync(OUT, { recursive: true });
const R = f => path.join(HERE, 'rec', 'receipts', f);
const marks = []; let T0 = 0;
const mark = (name, extra = {}) => { const t = (Date.now() - T0) / 1000; marks.push({ name, t, ...extra }); console.log(t.toFixed(1).padStart(6), name, JSON.stringify(extra)); };

const { ctx, page } = await open({ video: OUT });
T0 = Date.now();
const wait = ms => page.waitForTimeout(ms);
// รอให้หน้าโหลดครบทุกส่วน (ข้อมูลจาก Firestore ทยอยมา) ก่อนเริ่มนับฉาก ช่วงที่ยังโหลดจะถูกตัดทิ้งตอนตัดต่อ
async function settle(sel) { await page.waitForSelector(sel, { timeout: 30000 }); await page.waitForLoadState('networkidle').catch(() => {}); await wait(2000); }
let mx = 800, my = 450;
async function glide(x, y, ms = 700) {
  const steps = Math.max(8, Math.round(ms / 16));
  for (let i = 1; i <= steps; i++) {
    const k = i / steps, e = k < .5 ? 2 * k * k : 1 - Math.pow(-2 * k + 2, 2) / 2;
    await page.mouse.move(mx + (x - mx) * e, my + (y - my) * e); await wait(ms / steps);
  }
  mx = x; my = y;
}
async function to(loc, ms) {
  await loc.scrollIntoViewIfNeeded(); const b = await loc.boundingBox();
  await glide(b.x + b.width / 2, b.y + b.height / 2, ms);
}
async function click(loc, ms = 700) { await to(loc, ms); await wait(150); await page.mouse.down(); await wait(90); await page.mouse.up(); }
async function smoothScroll(dy, ms = 1600) { const n = Math.round(ms / 16); for (let i = 0; i < n; i++) { await page.mouse.wheel(0, dy / n); await wait(16); } }
async function upload(files) {
  const [fc] = await Promise.all([page.waitForEvent('filechooser'), click(page.locator('label.dropzone'))]);
  await fc.setFiles(files.map(R)); await wait(900);
}
async function runCheck(tag) {
  const consent = page.locator('#privacyConsentCheckbox');
  if (await consent.isVisible()) { await click(consent, 500); await wait(300); }
  await click(page.locator('#step1Button'), 600);
  mark('checking-' + tag);
  const t1 = Date.now();
  while (Date.now() - t1 < 300000) {
    if (await page.locator('#step3').isVisible()) break;
    if (await page.locator('#manualDateSection').isVisible()) { await page.fill('#manualDateInput', '2026-12-03'); await click(page.locator('#manualDateSubmit'), 400); mark('manual-date'); }
    if (await page.locator('#duplicateSection').isVisible()) { await click(page.locator('#duplicateSave'), 400); mark('duplicate-save'); }
    const warn = (await page.locator('#warningBox').textContent().catch(() => '')).trim();
    if (warn && await page.locator('#warningBox').isVisible()) { mark('warning', { warn }); break; }
    await wait(500);
  }
  await wait(1200);  // ให้การ์ดผลตรวจวาดเสร็จ (ตราประทับมีแอนิเมชัน)
  const secs = (Date.now() - t1) / 1000;
  const status = (await page.locator('#checkResult .chip-status').first().textContent().catch(() => '')).trim();
  mark('verdict-' + tag, { status, waitSec: Math.round(secs) });
  return status;
}

// ── ฉาก 0: หาโครงการตัวอย่าง
await page.goto(`${SITE}/projects.html`); await settle('.project-card');
const budgetHref = await page.locator('.project-card a[href*="budget.html"]').first().getAttribute('href');
const projectId = new URL(budgetHref, SITE).searchParams.get('projectId');
mark('projects', { projectId });

// ── ฉาก 1: ตารางประมาณการ
await page.goto(`${SITE}/budget.html?projectId=${projectId}`); await settle('.line-receipt');
mark('budget');
await glide(700, 420, 900); await wait(800); await smoothScroll(520, 2600); await wait(1200); await smoothScroll(-520, 1400); await wait(800);
mark('budget-end');

// ── ฉาก 2: อัปโหลดรอบแรก
await page.goto(`${SITE}/new-receipt.html?projectId=${projectId}`); await settle('#step1Button');
mark('upload');
await upload(['receipt-v1.png', 'inspection-photos.png']); await wait(800);
const s1 = await runCheck('1');
await wait(1500); await smoothScroll(420, 2200); await wait(2500); await smoothScroll(-420, 1200); await wait(1000);
mark('verdict-1-end');

// ── ฉาก 3: ส่งฉบับแก้ไข
await page.goto(`${SITE}/budget.html?projectId=${projectId}`); await settle('.line-receipt');
const ids = await page.$$eval('a[href*="revise="]', as => as.map(a => new URL(a.href).searchParams.get('revise')));
const newest = ids.sort().pop();
mark('budget-2', { revise: newest, s1 });
const rev = page.locator(`a[href*="revise=${newest}"]`).first();
await to(rev, 900); await wait(600); await click(rev, 300);
await settle('#revisionCard:not([hidden])');
mark('revise');
await click(page.locator('input[name="revisionMode"][value="replace"]'), 700); await wait(500);
await upload(['receipt-v2-paid.png', 'inspection-photos.png']); await wait(800);
const s2 = await runCheck('2');
await wait(1500); await smoothScroll(360, 2000); await wait(2500);
mark('end', { s1, s2 });

const video = page.video(); await ctx.close();
const vp = await video.path(); const dest = path.join(OUT, 'take.webm'); fs.renameSync(vp, dest);
fs.writeFileSync(path.join(OUT, 'marks.json'), JSON.stringify({ projectId, marks }, null, 1));
console.log('saved', dest);
