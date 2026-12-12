// rec/make-receipts.mjs — เรนเดอร์ใบเสร็จสมมติเป็น PNG (A4 ที่ 150 dpi) ลง rec/receipts/
import { chromium } from 'file:///C:/Users/Lenovo/lemo-opuscar/node_modules/playwright-core/index.mjs';
import { pathToFileURL, fileURLToPath } from 'node:url';
import path from 'node:path'; import fs from 'node:fs';
const DIR = path.dirname(fileURLToPath(import.meta.url));
const OUT = path.join(DIR, 'receipts'); fs.mkdirSync(OUT, { recursive: true });
const b = await chromium.launch(); const p = await b.newPage({ viewport: { width: 1240, height: 1754 } });
for (const [v, name] of [['1', 'receipt-v1.png'], ['2', 'receipt-v2-paid.png'], ['photos', 'inspection-photos.png']]) {
  await p.goto(pathToFileURL(path.join(DIR, 'receipt.html')).href + '?v=' + v);
  await p.waitForFunction(() => window.READY);
  await p.waitForTimeout(150);
  await p.screenshot({ path: path.join(OUT, name) }); console.log(name);
}
await b.close();
