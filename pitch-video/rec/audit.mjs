// rec/audit.mjs — อ่านอย่างเดียว: ถ่ายภาพทุกหน้าบนเว็บเดโมด้วยบัญชีที่ล็อกอินไว้ ทั้งจอใหญ่และมือถือ
import { open, SITE, HERE } from './browser.mjs';
import path from 'node:path'; import fs from 'node:fs';
const OUT = path.join(HERE, 'audit'); fs.mkdirSync(OUT, { recursive: true });
const { ctx, page } = await open();
const PAGES = ['index', 'projects', 'receipts', 'budget', 'new-receipt', 'batch-import'];
async function shoot(tag) {
  for (const p of PAGES) {
    const q = ['budget', 'new-receipt', 'batch-import'].includes(p) ? '?projectId=project001' : '';
    await page.goto(`${SITE}/${p}.html${q}`); await page.waitForTimeout(4500);
    await page.screenshot({ path: path.join(OUT, `${tag}-${p}.png`), fullPage: true });
    if (p === 'receipts') {
      await page.click('#qaBotToggle'); await page.waitForTimeout(600);
      await page.screenshot({ path: path.join(OUT, `${tag}-chat.png`) });
      await page.click('#qaBotToggle'); await page.waitForTimeout(300);
    }
    console.log(tag, p);
  }
}
await shoot('d');
await page.setViewportSize({ width: 390, height: 844 }); await shoot('m');
await ctx.close();
