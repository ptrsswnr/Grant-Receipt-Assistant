// อ่านอย่างเดียว: ถ่ายแถบเมนู หน้าเข้าสู่ระบบ (ด้วยเบราว์เซอร์ใหม่ที่ไม่ได้ล็อกอิน) และแถบบนมือถือ
import { open, SITE, HERE } from './browser.mjs';
import { chromium } from 'file:///C:/Users/Lenovo/lemo-opuscar/node_modules/playwright-core/index.mjs';
import path from 'node:path';
const O = f => path.join(HERE, 'audit', f);
const { ctx, page } = await open();
await page.goto(`${SITE}/projects.html`); await page.waitForTimeout(5000);
await page.screenshot({ path: O('logo-rail.png'), clip: { x: 0, y: 0, width: 700, height: 300 } });
await page.setViewportSize({ width: 390, height: 844 }); await page.waitForTimeout(800);
await page.screenshot({ path: O('logo-mobile.png'), clip: { x: 0, y: 0, width: 390, height: 120 } });
await ctx.close();
const b = await chromium.launch(); const p = await b.newPage({ viewport: { width: 1440, height: 900 } });
await p.goto(`${SITE}/login.html`); await p.waitForTimeout(2500); await p.screenshot({ path: O('logo-login.png') });
const fav = await p.evaluate(async () => (await fetch('/favicon.svg')).status + ' ' + (await fetch('/favicon.ico')).status);
console.log('favicon', fav); await b.close();
