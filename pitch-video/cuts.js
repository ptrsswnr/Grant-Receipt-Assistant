// cuts.js — รายการตัดต่อภาพอัดจอจริง (footage/take.webm และ footage/checking.webm)
// แต่ละช็อตในคลิป (SHOTS ใน film.js) ประกอบจากหลายท่อน: d = ยาวกี่วินาทีในคลิป, s = เริ่มที่วินาทีไหนของไฟล์ต้นทาง,
// speed = ความเร็ว (1 = เวลาจริง, 0 = ภาพนิ่ง), crop = ส่วนของจอที่ใช้ [x, y, w, h] บนจอ 1600×900
// เวลาต้นทางมาจาก footage/marks.json (อัดเมื่อ 2026-12-11) — ช่วงที่หน้าเว็บกำลังโหลดถูกตัดทิ้งหมด
export const FOOT_FPS = 24;
const FULL = [0, 0, 1600, 900], APP = [0, 0, 1440, 810], CHECK = [0, 0, 1280, 720];
export const CUTS = {
  budget: [{ d: 7.5, file: 'take.webm', s: 68.4, speed: 1, crop: FULL }],                    // ตารางประมาณการ เลื่อนลงแล้วกลับขึ้น
  upload: [{ d: 3.5, file: 'take.webm', s: 113.8, speed: 1.3, crop: APP }],                  // ลากไฟล์ลงช่อง แล้วกดตรวจ
  checking: [{ d: 5.0, file: 'checking.webm', s: 37.3, speed: 2.2, crop: CHECK }],          // กำลังตรวจ (เร่ง 2.2 เท่า — เจ้าของงาน: ช่วงรอนานเกินไป)
  verdict: [{ d: 10, file: 'take.webm', s: 131.3, speed: 1, crop: APP }],                    // ตรา "ต้องแก้ไข" + คำแนะนำ
  chatbot: [                                                                                 // rec/chatbot.mjs (2026-12-12)
    { d: 1.6, file: 'chatbot.webm', s: 35.6, speed: 1, crop: FULL },                         // กดปุ่ม "ถามเรื่องเอกสาร"
    { d: 1.8, file: 'chatbot.webm', s: 38.0, speed: 2.3, crop: FULL },                       // พิมพ์คำถาม (เร่ง)
    { d: 0.9, file: 'chatbot.webm', s: 42.2, speed: 1.3, crop: FULL },                       // กดถาม
    { d: 1.0, file: 'chatbot.webm', s: 43.4, speed: 15, crop: FULL },                        // รอคำตอบ ~15 วินาที (เร่ง)
    { d: 5.0, file: 'chatbot.webm', s: 60.3, speed: 1.9, crop: FULL },                       // เลื่อนอ่านคำตอบ
  ],
  revise: [
    { d: 2.4, file: 'take.webm', s: 214.5, speed: 2.4, crop: APP },                          // หน้าส่งฉบับแก้ไข เลือก "แทนที่ทั้งชุด" แนบไฟล์ใหม่
    { d: 1.1, file: 'checking.webm', s: 38.0, speed: 6.5, crop: APP },                       // กำลังตรวจ (เร่ง)
    { d: 9.2, file: 'take.webm', s: 231.2, speed: 1, crop: APP },                            // ตรา "ผ่าน"
    { d: 3.3, file: 'take.webm', s: 240.0, speed: 0, crop: APP },
  ],
};
export const pieceFrames = p => Math.max(1, Math.round(p.d * FOOT_FPS));
export function footFrame(id, lt) {                 // ไฟล์เฟรมที่ต้องใช้ ณ เวลา lt (วินาทีนับจากต้นช็อต)
  const ps = CUTS[id]; if (!ps) return null;
  let t0 = 0;
  for (let i = 0; i < ps.length; i++) {
    const p = ps[i], n = pieceFrames(p);
    if (lt < t0 + p.d || i === ps.length - 1) {
      const k = Math.min(n - 1, Math.max(0, Math.floor((lt - t0) * FOOT_FPS + 1e-6)));
      return `footage/frames/${id}/${i}_${String(p.speed === 0 ? 1 : k + 1).padStart(4, '0')}.jpg`;
    }
    t0 += p.d;
  }
}
