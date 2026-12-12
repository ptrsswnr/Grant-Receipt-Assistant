import { chromium } from 'file:///C:/Users/Lenovo/lemo-opuscar/node_modules/playwright-core/index.mjs';
import { pathToFileURL, fileURLToPath } from 'node:url'; import path from 'node:path';
const D = path.dirname(fileURLToPath(import.meta.url));
const b = await chromium.launch(); const p = await b.newPage({ viewport: { width: 1500, height: 400 }, deviceScaleFactor: 1 });
await p.goto(pathToFileURL(path.join(D, 'concepts.html')).href); await p.waitForFunction(() => window.READY);
await p.screenshot({ path: path.join(D, 'concepts.png'), fullPage: true }); await b.close();
