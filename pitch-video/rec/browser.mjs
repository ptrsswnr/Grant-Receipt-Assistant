// rec/browser.mjs — เบราว์เซอร์สำหรับอัดจอ: Edge โปรไฟล์แยก (pitch-video/.rec-profile, อยู่ใน .gitignore)
// ตั้งแอปเป็นโหมดสว่าง สีเน้น indigo (คราม — เจ้าของงานเลือก) และใส่เคอร์เซอร์ปลอม (วิดีโอของ Playwright ไม่มีเคอร์เซอร์)
import { chromium } from 'file:///C:/Users/Lenovo/lemo-opuscar/node_modules/playwright-core/index.mjs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const HERE = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
export const SITE = 'https://grant-receipt-demo.web.app';
export const VIEW = { width: 1600, height: 900 };

const INIT = () => {
  try { localStorage.setItem('gra-theme-mode', 'light'); localStorage.setItem('gra-accent', 'indigo'); } catch (e) {}
  const mk = () => {
    if (document.getElementById('__cur') || !document.body) return;
    const c = document.createElement('div'); c.id = '__cur';
    c.innerHTML = '<svg width="28" height="28" viewBox="0 0 24 24"><path d="M4 2l15 9-6.5 1.6L9.6 19z" fill="#0D1526" stroke="#fff" stroke-width="1.6" stroke-linejoin="round"/></svg>';
    Object.assign(c.style, { position: 'fixed', left: '0', top: '0', zIndex: 2147483647, pointerEvents: 'none', transform: 'translate(-100px,-100px)', transition: 'none', filter: 'drop-shadow(0 2px 3px rgba(0,0,0,.25))' });
    document.body.appendChild(c);
    addEventListener('mousemove', e => { c.style.transform = `translate(${e.clientX - 3}px,${e.clientY - 2}px)`; }, true);
    addEventListener('mousedown', () => { c.style.scale = '0.85'; }, true);
    addEventListener('mouseup', () => { c.style.scale = '1'; }, true);
  };
  document.addEventListener('DOMContentLoaded', mk); setInterval(mk, 500);
};

export async function open({ video = null } = {}) {
  const ctx = await chromium.launchPersistentContext(path.join(HERE, '.rec-profile'), {
    channel: 'msedge', headless: false, viewport: VIEW, deviceScaleFactor: 1, locale: 'th-TH',
    args: ['--hide-scrollbars', '--disable-features=Translate'],
    ...(video ? { recordVideo: { dir: video, size: VIEW } } : {}),
  });
  await ctx.addInitScript(INIT);
  const page = ctx.pages()[0] || await ctx.newPage();
  return { ctx, page };
}
