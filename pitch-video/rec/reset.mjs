// รีเซ็ตข้อมูลตัวอย่างของบัญชีที่ล็อกอินอยู่ (เจ้าของงานยืนยันแล้ว 2026-12-11) — กดปุ่มในแอปสองครั้ง
import { open, SITE } from './browser.mjs';
const { ctx, page } = await open();
await page.goto(`${SITE}/projects.html`);
const b = page.locator('#resetDemoButton'); await b.waitFor({ timeout: 20000 });
if (process.argv[2] !== 'check') { await b.click(); await page.waitForTimeout(500); await b.click(); }
await page.waitForTimeout(15000);
await page.waitForTimeout(3000);
await page.goto(`${SITE}/budget.html?projectId=project001`); await page.waitForTimeout(6000);
const ids = await page.evaluate(() => [...document.body.innerText.matchAll(/receipt\d{3}/g)].map(m => m[0]));
console.log('receipts now:', [...new Set(ids)].join(' '));
console.log((await page.innerText('body')).includes('3,317') ? 'STILL HAS 3,317' : 'no 3,317 receipt');
await ctx.close();
