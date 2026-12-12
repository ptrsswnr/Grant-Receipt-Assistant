// rec/check.mjs — อ่านอย่างเดียว: ชื่อโครงการตัวอย่างและใบเสร็จในบัญชีเดโมหลังรีเซ็ต
import { open, SITE } from './browser.mjs';
const { ctx, page } = await open();
await page.goto(`${SITE}/projects.html`); await page.waitForSelector('.project-card', { timeout: 30000 }); await page.waitForTimeout(1500);
console.log('projects:', await page.$$eval('.project-card h3', h => h.map(x => x.textContent.trim())));
const href = await page.locator('.project-card a[href*="budget.html"]').first().getAttribute('href');
await page.goto(new URL(href, SITE).href); await page.waitForSelector('table'); await page.waitForTimeout(2500);
console.log('receipts:', await page.$$eval('.line-receipt', rs => rs.map(r => r.innerText.split('\n').slice(0, 3).join(' | '))));
console.log('accent:', await page.evaluate(() => document.documentElement.dataset.accent));
await ctx.close();
