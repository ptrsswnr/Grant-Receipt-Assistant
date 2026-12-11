// ─────────────────────────────────────────────────────────────
// js/demo-config.js — สวิตช์ "โหมดสาธิต" สำหรับเว็บเดโมที่ให้คนนอกเข้ามาลองเล่น
//
// ทำไมต้องมี: เว็บจริงของงานวิจัย (grant-receipt-assistant.web.app) ตั้งใจให้ปลอดภัยไว้ก่อน —
// ต้องอ่านใบเสร็จด้วย OCR ในเครื่องตัวเองก่อนเสมอ และต้องต่อ Google Drive ของตัวเองก่อนแนบไฟล์
// ซึ่งคนนอกที่เพิ่งกดลิงก์เข้ามาทำสองอย่างนั้นไม่ได้ เว็บเดโมจึงผ่อนสองข้อนี้ลง แลกกับการยอมรับว่า
// ไฟล์ที่อัปโหลดในเว็บเดโมจะถูกส่งให้ AI อ่านตรงๆ (เจ้าของโปรเจกต์ตัดสินใจแล้วว่ารับได้ เพราะเป็น
// ข้อมูลจำลองสำหรับให้กรรมการลองเล่นเท่านั้น ห้ามอัปโหลดเอกสารจริงที่มีข้อมูลส่วนบุคคล)
//
// เปิดโหมดนี้เมื่อไหร่: ดูจากชื่อโฮสต์ของเว็บ (เช่น grant-receipt-demo.web.app) จึงใช้โค้ดชุดเดียว
// deploy ได้ทั้งสองเว็บไซต์โดยไม่ต้องแยก build — เว็บงานวิจัยชื่อโฮสต์ไม่มีคำว่า demo จึงไม่ติด
// ตอนพัฒนาในเครื่อง เปิด/ปิดด้วย ?demo=1 / ?demo=0 แล้วค่าจะจำไว้ใน localStorage ของเครื่องนั้น
// ─────────────────────────────────────────────────────────────

window.DEMO_CONFIG = (function () {
  var STORAGE_KEY = "grantReceiptDemoMode";

  function readOverride() {
    try {
      if (location.search.indexOf("demo=1") !== -1) {
        localStorage.setItem(STORAGE_KEY, "1");
        return true;
      }
      if (location.search.indexOf("demo=0") !== -1) {
        localStorage.removeItem(STORAGE_KEY);
        return false;
      }
      return localStorage.getItem(STORAGE_KEY) === "1" ? true : null;
    } catch (err) {
      // เบราว์เซอร์บางตัวปิด localStorage ไว้ — ไม่ใช่เรื่องคอขาดบาดตาย ถือว่าไม่มีค่าที่ตั้งไว้
      return null;
    }
  }

  // ชื่อโฮสต์ที่นับว่าเป็นเว็บเดโม: มีคำว่า demo คั่นด้วยจุดหรือขีด เช่น grant-receipt-demo.web.app
  var hostLooksLikeDemo = /(^|[.-])demo([.-]|$)/i.test(location.hostname);
  var override = readOverride();
  var enabled = override === null ? hostLooksLikeDemo : override;

  return {
    enabled: enabled,
    // ส่งรูปใบเสร็จให้ AI อ่านตรงๆ แทนการบังคับใช้ OCR ในเครื่อง (คนนอกไม่มี OCR ในเครื่อง)
    sendImagesToAi: enabled,
    // ไม่ต้องต่อ Google Drive ก่อนแนบไฟล์ (คนนอกไม่ได้มาเพื่อผูกบัญชี Drive ของตัวเอง)
    skipGoogleDrive: enabled,
    // บัญชีที่เพิ่งสมัครใหม่และยังไม่มีโครงการเลย → ใส่โครงการตัวอย่างให้อัตโนมัติ
    autoSeedSampleProject: enabled,
    // เว็บเดโมใช้โมเดลที่ถูกและเร็วกว่า (ราคาครึ่งเดียวของ opus) — กรรมการยืนรอดูอยู่ ความเร็วสำคัญกว่า
    // ไม่แก้ ai-config.local.js เพราะไฟล์นั้นเครื่องเจ้าของโปรเจกต์ใช้ทำวิจัยด้วย ต้องคงโมเดลเดิมไว้
    model: enabled ? "claude-sonnet-5-5" : null,
    // เพดานจำนวนครั้งที่ตรวจใบเสร็จได้ต่อบัญชี กันคนกดรัวๆ จนเปลืองเครดิตของเจ้าของโปรเจกต์
    // นับสะสมที่ users/{uid}.demoCheckCount — กันคนทั่วไป ไม่ได้กันคนที่ตั้งใจแก้โค้ดในเบราว์เซอร์
    maxChecks: enabled ? 10 : 0,
  };
})();
