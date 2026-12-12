// rec/login.mjs — เปิด Edge ให้เจ้าของงานล็อกอิน/สมัครบนเว็บเดโมเอง แล้วปิดเมื่อเข้าระบบสำเร็จ
// รหัสผ่านพิมพ์โดยผู้ใช้เท่านั้น สคริปต์ไม่อ่านและไม่บันทึกรหัสผ่าน เก็บแค่ session ในโปรไฟล์ .rec-profile
import { open, SITE } from './browser.mjs';
const { ctx, page } = await open();
await page.goto(`${SITE}/login.html`);
const t0 = Date.now();
while (Date.now() - t0 < 20 * 60 * 1000) {
  const u = page.url();
  if (/\/(projects|index|receipts|budget|new-receipt)\.html/.test(u) || /web\.app\/?$/.test(u)) {
    await page.waitForTimeout(4000);                       // ให้หน้าโหลด/สร้างโครงการตัวอย่างให้เสร็จ
    console.log('signed in:', new URL(page.url()).pathname);
    await ctx.close(); process.exit(0);
  }
  await page.waitForTimeout(1000);
}
console.log('timed out waiting for sign-in'); await ctx.close(); process.exit(1);
