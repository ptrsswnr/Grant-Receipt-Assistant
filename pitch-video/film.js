// film.js — Grant Receipt Assistant, คลิป Demo Day 77.8 วินาที (เสียงพากย์อังกฤษ + ซับไทย)
// เวลาทั้งหมดผูกกับกริดเพลง 100 bpm (1 ห้อง = 2.4 วินาที) ดู TREATMENT.md §5–6
import * as E from './engine.js';
import { footFrame } from './cuts.js';
const { W, H, PAL, clamp, lerp, seg, ss, eo, eio, back, hash, mulberry, rr, font, rgba } = E;
const TAU = E.TAU;

export const DUR = 77.8;
export const BPM = 100, BEAT = 60 / BPM, BAR = BEAT * 4;
// ธีมสว่างแบบเทคโนโลยี (เจ้าของงานขอเปลี่ยนจากฉากมืด 2026-12-11)
const ACCENTS = { blue: '#2F6BFF', violet: '#6A4DFF', cyan: '#0A9EC7', indigo: '#3F57B8' };
const ACC = new URLSearchParams(globalThis.location?.search || '').get('accent') || 'indigo';
const NOSUBS = new URLSearchParams(globalThis.location?.search || '').has('nosubs');   // ภาพปก: ไม่วาดซับ
E.setTheme('light'); E.setAccent(ACCENTS[ACC] || ACC);
const ON_ACCENT = '#FFFFFF', VIG = 0.16;
const INK = a => `rgba(${E.TH.ink},${a})`;

// ── เสียงพากย์ (อังกฤษ, Kokoro af_heart — vo/lines-en.json) และซับไทย ─────────
// เวลาเริ่มของแต่ละประโยค; ซับไทยแบ่งตามเวลาคำจาก vo/en/words.json
export const VO = [
  { id: 'v01', t: 0.4 }, { id: 'v02', t: 7.8 }, { id: 'v03', t: 14.9 }, { id: 'v04', t: 19.6 }, { id: 'v05', t: 26.8 },
  { id: 'v06', t: 30.3 }, { id: 'v07', t: 36.0 }, { id: 'v11', t: 45.4 }, { id: 'v08', t: 57.2 }, { id: 'v09', t: 63.9 }, { id: 'v10', t: 74.2 },
];
export const SUBS = [
  { t0: 0.4, t1: 3.1, text: 'นักวิจัยเกือบครึ่ง จาก 34 คนที่ตอบแบบสำรวจ' },
  { t0: 3.1, t1: 7.4, text: 'ใช้เวลาแก้เอกสารเบิก 1 รอบ นานกว่า 6 ชั่วโมง' },
  { t0: 7.8, t1: 10.9, text: 'เพราะกว่าจะรู้ว่าขาดอะไร ก็ต่อเมื่อส่งไปแล้ว' },
  { t0: 10.9, t1: 12.8, text: 'และเอกสารถูกตีกลับมาแก้' },
  { t0: 14.9, t1: 19.0, text: 'Grant Receipt Assistant ตรวจใบเสร็จให้ ก่อนส่งถึงการเงิน' },
  { t0: 19.6, t1: 22.0, text: 'เริ่มจากประมาณการของโครงการ' },
  { t0: 22.0, t1: 25.7, text: 'ระบบรู้ว่าแต่ละรายการตั้งงบไว้เท่าไร และใช้ไปแล้วเท่าไร' },
  { t0: 26.8, t1: 28.9, text: 'จากนั้นอัปโหลดใบเสร็จ แล้วกดตรวจ' },
  { t0: 30.3, t1: 34.4, text: 'AI ตรวจ 7 เรื่องตามระเบียบทุน ในเวลาไม่ถึงครึ่งนาที' },
  { t0: 36.0, t1: 38.5, text: 'ผลบอกชัดว่าต้องแก้อะไร' },
  { t0: 38.5, t1: 42.5, text: 'ใบนี้ยังไม่มีตรา “จ่ายแล้ว” ซึ่งการเงินต้องตีกลับแน่นอน' },
  { t0: 45.4, t1: 47.3, text: 'ไม่แน่ใจระเบียบข้อไหน?' },
  { t0: 47.3, t1: 51.8, text: 'ถามผู้ช่วยในแอปได้เลย ตอบจากระเบียบทุนที่บันทึกในระบบเท่านั้น' },
  { t0: 57.2, t1: 60.8, text: 'แก้ตามคำแนะนำ ส่งฉบับแก้ไข ผลออกมาผ่าน พร้อมส่งการเงิน' },
  { t0: 63.9, t1: 67.3, text: 'จากแบบสำรวจ เอกสาร 1 ชุด มักต้องแก้ 2 รอบกว่าจะผ่าน' },
  { t0: 68.2, t1: 70.7, text: 'ตรวจก่อนส่ง ส่งครั้งแรกก็ถูกต้อง' },
  { t0: 74.2, t1: 76.4, text: 'ลองใช้ได้เลย สแกน QR ด้านล่าง' },
];
// ซับสำหรับเวอร์ชันพากย์ไทย (?th): ตรงกับคำที่พูดจริงในเสียงเอวา (vo/th/final, ช่วงตัดหาจากช่วงเงียบในเสียง — vo/th/subs-th.json)
export const SUBS_TH = [
  { t0: 0.4, t1: 3.91, text: 'นักวิจัยเกือบครึ่ง จาก 34 คนที่ตอบแบบสำรวจ' },
  { t0: 3.91, t1: 8.01, text: 'ใช้เวลาแก้เอกสารเบิก 1 รอบ นานกว่า 6 ชั่วโมง' },
  { t0: 8.1, t1: 11.21, text: 'เพราะกว่าจะรู้ว่าขาดอะไร ก็ต่อเมื่อส่งไปแล้ว' },
  { t0: 11.21, t1: 13.1, text: 'และเอกสารถูกตีกลับ' },
  { t0: 14.9, t1: 19.17, text: 'Grant Receipt Assistant ตรวจใบเสร็จให้ ก่อนส่งถึงการเงิน' },
  { t0: 19.6, t1: 21.69, text: 'เริ่มจากประมาณการของโครงการ' },
  { t0: 21.69, t1: 26.6, text: 'ระบบรู้ว่าแต่ละรายการตั้งงบไว้เท่าไหร่ และใช้ไปแล้วเท่าไหร่' },
  { t0: 26.8, t1: 29.52, text: 'จากนั้นอัปโหลดใบเสร็จ แล้วกดตรวจ' },
  { t0: 30.3, t1: 34.67, text: 'AI ตรวจ 7 เรื่องตามระเบียบทุน ในเวลาไม่ถึงครึ่งนาที' },
  { t0: 36.6, t1: 38.3, text: 'ผลบอกชัดว่าต้องแก้อะไร' },
  { t0: 38.3, t1: 42.32, text: 'ใบนี้ยังไม่มีตรา “จ่ายแล้ว” ซึ่งการเงินต้องตีกลับแน่นอน' },
  { t0: 44.6, t1: 47.4, text: 'ไม่แน่ใจว่าระเบียบข้อไหนหมายถึงอะไร?' },
  { t0: 47.4, t1: 51.5, text: 'ถามผู้ช่วยในระบบได้เลย ตอบจากระเบียบของทุนเท่านั้น' },
  { t0: 57.2, t1: 62.2, text: 'แก้ตามคำแนะนำ ส่งฉบับแก้ไข ผลออกมาผ่าน พร้อมส่งการเงิน' },
  { t0: 63.9, t1: 67.29, text: 'จากแบบสำรวจ เอกสาร 1 ชุดมักต้องแก้ 2 รอบ' },
  { t0: 67.29, t1: 70.09, text: 'ตรวจก่อนส่ง ส่งครั้งแรกก็ถูกต้อง' },
  { t0: 74.2, t1: 76.89, text: 'ลองใช้ได้เลย สแกน QR ด้านล่าง' },
];
const SUBS_ON = new URLSearchParams(globalThis.location?.search || '').has('th') ? SUBS_TH : SUBS;
const CHECKS = ['ระยะเวลาสัญญา', 'ประมาณการโครงการ', 'อัตราตามระเบียบ', 'เอกสารแนบครบ', 'ตราประทับ', 'ชื่อโครงการ', 'เลขผู้เสียภาษีผู้ซื้อ'];
const CHECK_T0 = 30.5, CHECK_STEP = 0.45;

// ── ภาพจอจริง: ช่วงละหนึ่งคลิป (ท่อนที่ตัดมาอยู่ใน cuts.js) ─────────────
export const SHOTS = [
  { id: 'budget', t0: 19.0, t1: 26.5, label: 'ประมาณการและใบเสร็จ' },
  { id: 'upload', t0: 26.5, t1: 30.0, label: 'อัปโหลดใบเสร็จ' },
  { id: 'checking', t0: 30.0, t1: 35.0, label: 'กำลังตรวจสอบ (เร่ง)' },
  { id: 'verdict', t0: 35.0, t1: 45.0, label: 'ตรา "ต้องแก้ไข" + คำแนะนำ' },
  { id: 'chatbot', t0: 45.0, t1: 55.3, label: 'แชตบอตถามตอบระเบียบ' },
  { id: 'revise', t0: 55.3, t1: 71.3, label: 'ส่งฉบับแก้ไข → ตรา "ผ่าน"' },
];
// เฟรมจริงที่ต้องใช้ ณ เวลา t โหลดก่อนวาด (render เป็น async; ตัวเรนเดอร์ของคลังรอผลของ render(t))
const FOOT = {}, IMG = new Map();
async function loadImg(src) {
  let img = IMG.get(src);
  if (!img) {
    img = new Image(); img.src = src; await img.decode();
    IMG.set(src, img); if (IMG.size > 48) IMG.delete(IMG.keys().next().value);   // เก็บไว้แค่ไม่กี่เฟรมล่าสุด
  }
  return img;
}
let QR = null;
async function loadFootage(t) {
  if (t < 19.0) return;
  if (t >= 71.3) {                              // ฉากจบ: เฟรมสุดท้ายของช็อตผ่าน (ในหน้าต่างที่กำลังหุบ) + QR
    FOOT.revise = await loadImg(footFrame('revise', 99));
    QR ??= await loadImg('footage/qr.png');
    return;
  }
  const shot = shotAt(t), src = footFrame(shot.id, t - shot.t0);
  const pi = SHOTS.indexOf(shot) - 1;
  if (pi >= 0 && t - shot.t0 < TRANS) { const pv = SHOTS[pi]; FOOT[pv.id] = await loadImg(footFrame(pv.id, pv.t1 - pv.t0 - 0.01)); }
  if (!src) { FOOT[shot.id] = null; return; }
  FOOT[shot.id] = await loadImg(src);
}

// ── ชิ้นส่วนภาพ ────────────────────────────────────────────────
function stage(g, cam, o = {}) {
  E.bg(g, { lift: 1, cool: 0, ...o });
  // แสงสีเน้นนุ่มๆ สองมุม ให้ฉากสว่างดูเป็นเทคโนโลยี ไม่ใช่กระดาษขาว (ฉากไม่ขยับเอง)
  E.glow(g, W * 0.86, H * 0.06, 1000, PAL.cool, 0.20);
  E.glow(g, W * 0.10, H * 0.98, 1100, PAL.accent, 0.12);
  E.grid(g, { ox: E.W / 2 - cam.x * cam.zoom + 0 * 1, oy: H / 2 - cam.y * cam.zoom, scale: cam.zoom, alpha: (o.gridA ?? 1) * 1.5 });
}
function txt(g, s, x, y, px, o = {}) {
  const { wt = 500, color = PAL.text, align = 'center', fam = 'ui', a = 1, base = 'alphabetic' } = o;
  if (a <= 0) return;
  g.save(); g.globalAlpha *= a; g.font = font(px, wt, fam); g.fillStyle = color; g.textAlign = align; g.textBaseline = base;
  g.fillText(s, x, y); g.restore();
}
// การ์ดเอกสารที่ถูกตีกลับ (มีป้ายแดง)
function returnedCard(g, x, y, s, rot, a) {
  g.save(); g.globalAlpha *= a; g.translate(x, y); g.rotate(rot); g.scale(s, s);
  E.panel(g, -80, -54, 160, 108, { r: 10, cheap: true, fill: PAL.surf2 });
  g.fillStyle = INK(.10);
  for (let i = 0; i < 4; i++) g.fillRect(-64, -34 + i * 15, i === 3 ? 60 : 110, 5);
  g.fillStyle = PAL.red; rr(g, -64, 22, 104, 22, 11); g.fill();
  g.fillStyle = '#fff'; g.font = font(13, 600); g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('ส่งกลับแก้ไข', -12, 33.5);
  g.restore();
}
// หน้าต่างแบบ keynote ที่มีภาพจอจริงอยู่ข้างใน
function footWindow(g, x, y, w, h, shot, lt, o = {}) {
  const { a = 1, title = 'Grant Receipt Assistant' } = o;
  g.save(); g.globalAlpha *= a;
  const [cx, cy, cw, ch] = E.windowBox(g, x, y, w, h, { title, bar: 38, r: 16 });
  g.save(); rr(g, cx, cy, cw, ch, 0); g.clip();
  const img = FOOT[shot.id];
  if (img) {                                    // เต็มกรอบโดยไม่ยืดภาพ ชิดขอบบนเพื่อให้เห็นหัวหน้าเว็บ
    const k = Math.max(cw / img.width, ch / img.height), dw = img.width * k;
    g.drawImage(img, cx + (cw - dw) / 2, cy, dw, img.height * k);
  }
  else placeholder(g, cx, cy, cw, ch, shot, lt);
  g.restore(); g.restore();
}
// กรอบแทนที่ภาพจอจริง: โครงหน้าแอปโหมดกลางคืนแบบหยาบ + ป้ายบอกว่าจะเป็นภาพอะไร
function placeholder(g, x, y, w, h, shot, lt) {
  g.fillStyle = PAL.surf2; g.fillRect(x, y, w, h);
  const rail = Math.min(200, w * 0.15);
  const gr = g.createLinearGradient(x, y, x, y + h); gr.addColorStop(0, '#6C9BF2'); gr.addColorStop(1, '#3D68C9');
  g.fillStyle = gr; g.fillRect(x, y, rail, h);
  g.fillStyle = 'rgba(255,255,255,.28)'; for (let i = 0; i < 6; i++) { rr(g, x + 18, y + 90 + i * 46, rail - 36, 26, 13); g.fill(); }
  const R = mulberry(shot.id.length * 97);
  for (let i = 0; i < 5; i++) {
    const yy = y + 40 + i * (h - 60) / 5;
    g.fillStyle = '#FFFFFF'; rr(g, x + rail + 30, yy, w - rail - 60, (h - 60) / 5 - 16, 12); g.fill();
    g.fillStyle = INK(.08); g.fillRect(x + rail + 54, yy + 22, (w - rail) * (0.25 + R() * 0.35), 9);
  }
  g.setLineDash([10, 8]); g.strokeStyle = rgba(PAL.accent, 0.55); g.lineWidth = 2; rr(g, x + 10, y + 10, w - 20, h - 20, 10); g.stroke(); g.setLineDash([]);
  g.fillStyle = 'rgba(255,255,255,.94)'; g.shadowColor = INK(.15); g.shadowBlur = 30; const bw = Math.min(w - 80, 900); rr(g, x + w / 2 - bw / 2, y + h / 2 - 70, bw, 140, 16); g.fill(); g.shadowColor = 'transparent';
  txt(g, 'ภาพจอจริง (อัดหลังอนุมัติ storyboard)', x + w / 2, y + h / 2 - 16, 26, { color: PAL.accent, wt: 600 });
  txt(g, shot.label, x + w / 2, y + h / 2 + 34, 30, { wt: 500 });
}
const TRANS = 0.55;                              // ทรานสิชันระหว่างช็อต: หน้าต่างเก่าปัดออกซ้าย ใหม่ปัดเข้าจากขวา
function shotAt(t) { return SHOTS.find(s => t >= s.t0 && t < s.t1) || SHOTS[SHOTS.length - 1]; }
// ป้ายเล็กแบบ mono
function tag(g, s, x, y, a = 1, o = {}) {
  if (a <= 0) return;
  g.save(); g.globalAlpha *= a; g.font = font(o.px || 20, 500, 'mono');
  const w = g.measureText(s).width + 32, h = (o.px || 20) * 1.8, xx = o.align === 'left' ? x : x - w / 2;
  g.fillStyle = `rgba(${E.TH.toastBg},.88)`; rr(g, xx, y - h / 2, w, h, h / 2); g.fill();
  g.strokeStyle = INK(.1); g.lineWidth = 1; rr(g, xx + .5, y - h / 2 + .5, w - 1, h - 1, h / 2); g.stroke();
  g.fillStyle = o.color || PAL.dim; g.textBaseline = 'middle'; g.textAlign = 'left'; g.fillText(s, xx + 16, y + 1); g.restore();
}
// ชิปผลตรวจ (ตอนจบ) วาดใหม่ในสไตล์ keynote: สีเน้น + เครื่องหมายถูก
// โลโก้แอป "Wink G" (logo/v4/final-symbol.svg): ตัว G ยิ้ม ตาข้างหนึ่งขยิบเป็นเครื่องหมายถูกสีเขียว แก้มชมพู
const LOGO_G = new Path2D('M183.6 70.5A80 80 0 1 0 217.1 141.9H168');
const LOGO_WINK = new Path2D('M119 101l8 8 15-15'), LOGO_SMILE = new Path2D('M100 128q13 12 26 0');
// f: ท่าทางหน้า — blink 0..1 (ตาจุดหลับ), wink 0..1 (เส้นตาขยิบที่วาดอยู่), cheek (ขนาดแก้ม), smile (ความกว้างยิ้ม)
function gcheck(g, cx, cy, size, color, a = 1, f = {}) {
  const { blink = 0, wink = 1, cheek = 1, smile = 1 } = f;
  g.save(); g.globalAlpha *= a; g.translate(cx, cy); g.scale(size / 256, size / 256); g.translate(-128, -128);
  g.lineCap = 'round'; g.lineJoin = 'round';
  g.strokeStyle = color; g.lineWidth = 36; g.stroke(LOGO_G);
  g.fillStyle = color; g.beginPath(); g.ellipse(97, 104, 9, 9 * Math.max(0.12, 1 - blink), 0, 0, Math.PI * 2); g.fill();
  if (wink >= 1) { g.strokeStyle = '#22B07D'; g.lineWidth = 11; g.stroke(LOGO_WINK); }
  else if (wink > 0) {                           // วาดเครื่องหมายถูกที่ตาทีละช่วง (8,8) แล้ว (15,-15)
    const L1 = Math.hypot(8, 8), L2 = Math.hypot(15, 15), d = wink * (L1 + L2);
    g.strokeStyle = '#22B07D'; g.lineWidth = 11; g.beginPath(); g.moveTo(119, 101);
    if (d <= L1) g.lineTo(119 + 8 * d / L1, 101 + 8 * d / L1); else { g.lineTo(127, 109); const k = (d - L1) / L2; g.lineTo(127 + 15 * k, 109 - 15 * k); }
    g.stroke();
  }
  g.strokeStyle = color; g.lineWidth = 9; g.beginPath(); g.moveTo(113 - 13 * smile, 128); g.quadraticCurveTo(113, 128 + 12 * smile, 113 + 13 * smile, 128); g.stroke();
  g.fillStyle = 'rgba(255,143,163,.9)';
  g.beginPath(); g.ellipse(81, 122, 8.5 * cheek, 5.5 * cheek, 0, 0, Math.PI * 2); g.ellipse(145, 120, 8.5 * cheek, 5.5 * cheek, 0, 0, Math.PI * 2); g.fill();
  g.restore();
}
function logoTile(g, cx, cy, size, a = 1, o = {}) {    // ไอคอนแอป: แผ่นสีเน้นมุมมน + G-check สีขาว; o.sx/sy ยืดยุบ, o.rot เอียง, o.face ท่าทางหน้า
  const { sx = 1, sy = 1, rot = 0, face } = o;
  g.save(); g.translate(cx, cy + size / 2); g.rotate(rot); g.scale(sx, sy); g.translate(-cx, -cy - size / 2);   // ยืดยุบจากฐาน
  g.save(); g.globalAlpha *= a;
  const p = new Path2D(); p.roundRect(cx - size / 2, cy - size / 2, size, size, size * 0.27);
  E.litShape(g, p, { accent: true, glowR: size * 0.3, bbox: [cx - size / 2, cy - size / 2, size, size] });
  g.restore();
  gcheck(g, cx, cy, size * 0.76, ON_ACCENT, a, face);
  g.restore();
}
function passChip(g, x, y, s, a) {
  if (a <= 0) return;
  g.save(); g.globalAlpha *= a; g.translate(x, y); g.scale(s, s);
  const p = new Path2D(); p.roundRect(-150, -48, 300, 96, 48);
  E.litShape(g, p, { accent: true, glowR: 46, bbox: [-150, -48, 300, 96] });
  g.strokeStyle = ON_ACCENT; g.lineWidth = 9; g.lineCap = 'round'; g.lineJoin = 'round';
  g.beginPath(); g.moveTo(-96, 2); g.lineTo(-76, 22); g.lineTo(-42, -16); g.stroke();
  g.fillStyle = ON_ACCENT; g.font = font(46, 700); g.textAlign = 'left'; g.textBaseline = 'middle'; g.fillText('ผ่าน', -16, 2);
  g.restore();
}

// ── ฉาก ─────────────────────────────────────────────────────────
// เอกสารหลายแบบในฉากวุ่นวาย: แผ่นเอกสาร ใบเสร็จยาว และการ์ดที่ถูกตีกลับ (ประทับแดง)
function sheet(g, x, y, s, rot, a, kind, stamp) {
  if (a <= 0 || s <= 0.01) return;
  g.save(); g.globalAlpha *= a; g.translate(x, y); g.rotate(rot); g.scale(s, s);
  if (kind === 0) {                                   // แผ่น A4
    E.panel(g, -62, -84, 124, 168, { r: 6, cheap: true, fill: '#FFFFFF' });
    g.fillStyle = rgba(PAL.accent, .55); g.fillRect(-48, -68, 54, 9);
    g.fillStyle = INK(.10); for (let i = 0; i < 7; i++) g.fillRect(-48, -46 + i * 15, i % 3 === 2 ? 58 : 96, 5);
  } else if (kind === 1) {                            // ใบเสร็จยาว ขอบล่างหยัก
    g.fillStyle = '#FFFFFF'; g.shadowColor = INK(.18); g.shadowBlur = 14; g.shadowOffsetY = 4;
    g.beginPath(); g.moveTo(-40, -90); g.lineTo(40, -90); g.lineTo(40, 84);
    for (let i = 0; i < 8; i++) g.lineTo(40 - (i + .5) * 10, i % 2 ? 84 : 92); g.lineTo(-40, 84); g.closePath(); g.fill(); g.shadowColor = 'transparent';
    g.fillStyle = INK(.12); for (let i = 0; i < 6; i++) { g.fillRect(-30, -72 + i * 16, 36, 4); g.fillRect(14, -72 + i * 16, 16, 4); }
    g.fillStyle = INK(.3); g.fillRect(-30, 56, 60, 6);
  } else returnedCard(g, 0, 0, 1, 0, 1);
  if (stamp > 0 && kind !== 2) {                       // ตราแดง "ส่งกลับแก้ไข" กระแทกลงบนเอกสาร
    const k = back(stamp, 1.6);
    g.save(); g.rotate(-0.22); g.scale(1.6 - 0.6 * k, 1.6 - 0.6 * k); g.globalAlpha *= clamp(stamp * 3);
    g.strokeStyle = PAL.red; g.lineWidth = 4; rr(g, -56, -18, 112, 36, 6); g.stroke();
    g.fillStyle = PAL.red; g.font = font(17, 700); g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('ส่งกลับแก้ไข', 0, 1);
    g.restore();
  }
  g.restore();
}
// เอกสาร N ชิ้น บินเข้ามาถี่ขึ้นเรื่อยๆ (0.9–12.4 วินาที) แล้วถูกดูดเข้าแอปที่กลางจอ (12.4–13.9)
const PILE = (() => {
  const R = mulberry(23), N = 260, out = [];
  const plate = [W / 2 - 520, H / 2 - 330, 1040, 600];          // กรอบข้อความ ต้องเว้นไว้จนกว่าจะจาง (9.2)
  for (let i = 0; i < N; i++) {
    const u = i / N, born = 0.9 + 11.5 * Math.pow(u, 0.62);
    let tx = R() * (W + 200) - 100, ty = R() * (H + 120) - 60;
    if (born < 9.0 && tx > plate[0] && tx < plate[0] + plate[2] && ty > plate[1] && ty < plate[1] + plate[3]) {
      if (R() < .5) tx = tx < W / 2 ? plate[0] - 40 - R() * 200 : plate[0] + plate[2] + 40 + R() * 200; else ty = ty < H / 2 ? plate[1] - 30 - R() * 60 : plate[1] + plate[3] + 30 + R() * 60;
    }
    const side = Math.floor(R() * 4), fx = side === 0 ? -260 : side === 1 ? W + 260 : R() * W, fy = side === 2 ? -240 : side === 3 ? H + 240 : R() * H;
    const kind = R() < .45 ? 0 : R() < .55 ? 1 : 2;
    out.push({ born, tx, ty, fx, fy, rot: (R() - .5) * 0.9, spin: (R() - .5) * 2.2, s: 0.8 + R() * 0.55, kind,
      stampAt: kind !== 2 && R() < .5 ? born + 0.5 + R() * 1.2 : 99, bounce: R() < .18, wob: R() * 6.28, d: hash(i * 7.1) });
  }
  return out;
})();
const SUCK0 = 12.4, SUCK1 = 13.9;
function sProblem(g, t) {                       // 0–14.6: ตัวเลขปัญหา + เอกสารวุ่นวาย → ดูดเข้าแอป
  const shake = 7 * ss(seg(t, 8.0, 12.2)) * (1 - seg(t, SUCK0, SUCK0 + .5));
  const cam = E.camera({ zoom: lerp(1, 0.9, eio(seg(t, 6.0, 12.4))) });
  stage(g, cam);
  g.save();
  g.translate(W / 2, H / 2); g.scale(cam.zoom, cam.zoom); g.translate(-W / 2, -H / 2);
  g.translate(Math.sin(t * 37) * shake, Math.cos(t * 29) * shake * .6);
  for (const p of PILE) {
    if (t < p.born) continue;
    const fl = eo(seg(t, p.born, p.born + 0.42)), sk = eio(seg(t, SUCK0 + p.d * 0.6, SUCK0 + p.d * 0.6 + 0.9));
    if (sk >= 1) continue;
    let x = lerp(p.fx, p.tx, fl), y = lerp(p.fy, p.ty, fl);
    let rot = p.rot + p.spin * (1 - fl) + Math.sin(t * 2 + p.wob) * 0.03 * seg(t, 8, 12);
    if (p.bounce) {                                   // บางชิ้นถูกตีกลับออกไปอีกรอบ
      const out = eio(seg(t, p.born + 1.6, p.born + 2.3)), back2 = eo(seg(t, p.born + 2.6, p.born + 3.1));
      x += (p.fx - p.tx) * 0.35 * (out - back2); y += (p.fy - p.ty) * 0.35 * (out - back2);
    }
    x = lerp(x, W / 2, sk); y = lerp(y, H / 2, sk); rot += sk * 4;
    sheet(g, x, y, p.s * (1 - sk * .92), rot, 1 - seg(sk, .85, 1), p.kind, seg(t, p.stampAt, p.stampAt + .22));
  }
  g.restore();
  // กรอบข้อความปัญหา: เปิดตามลำดับการอ่าน บรรทัดบน → ตัวเลข → หน่วย → ที่มา แล้วจางออกตอนเอกสารท่วม
  const pa = eo(seg(t, 0.1, 0.4)) * (1 - eio(seg(t, 8.6, 9.3)));
  if (pa > 0) {
    g.save(); g.globalAlpha = pa;
    const py = lerp(0, -16, eio(seg(t, 8.6, 9.3)));
    E.panel(g, W / 2 - 500, H / 2 - 310 + py, 1000, 560, { r: 28, fill: PAL.surf });
    txt(g, 'แก้เอกสารเบิก 1 รอบ', W / 2, 330 + py, 54, { a: eo(seg(t, 0.25, 0.6)), color: PAL.dim, wt: 500 });
    const n = back(seg(t, 0.8, 1.25), 1.4);
    g.save(); g.translate(W / 2, 600 + py); g.scale(0.7 + 0.3 * n, 0.7 + 0.3 * n);
    txt(g, '6+', -60, 0, 300, { a: clamp(n * 2), wt: 700, color: PAL.text });
    g.restore();
    txt(g, 'ชั่วโมง', W / 2 + 190, 590 + py, 80, { a: eo(seg(t, 1.3, 1.6)), wt: 600, align: 'left' });
    const sa = eo(seg(t, 2.3, 2.7));
    txt(g, '44% ของนักวิจัยที่ตอบแบบสำรวจ', W / 2, 700 + py, 40, { a: sa, wt: 600, color: PAL.accent });
    tag(g, 'แบบสำรวจผู้เข้าอบรม 34 คน · ธ.ค. 2569', W / 2, 770 + py, sa, { px: 22 });
    g.restore();
  }
  // แอปที่กลางจอ: ไอคอนโผล่ตอนเอกสารถูกดูดเข้า แล้วขึ้นไปเป็นหัวชื่อแอป
  const lg = back(seg(t, 12.9, 13.5), 1.5), up = eio(seg(t, 14.0, 14.6));
  if (lg > 0) logoTile(g, W / 2, lerp(H / 2, 396, up), lerp(0, 190, lg) * lerp(1, 104 / 190, up) * (1 + 0.06 * Math.sin(seg(t, 13.5, 14.0) * Math.PI)), clamp(lg * 2));
  E.vignette(g, VIG);
}

// ชิปสถานะ/แถวเช็ก ที่ลอยรอบชื่อแอป (บอกว่าแอปทำอะไร โดยไม่ต้องอ่านยาว)
const GREEN = '#1FA971', AMBER = '#D98A1C';
function chip(g, x, y, s, a, text, color, icon) {
  if (a <= 0) return;
  g.save(); g.globalAlpha *= a; g.translate(x, y); g.scale(s, s);
  g.font = font(26, 600); const w = g.measureText(text).width + 74;
  E.panel(g, -w / 2, -28, w, 56, { r: 28, cheap: true, fill: '#FFFFFF' });
  g.fillStyle = rgba(color, .14); g.beginPath(); g.arc(-w / 2 + 30, 0, 16, 0, TAU); g.fill();
  g.strokeStyle = color; g.lineWidth = 3.4; g.lineCap = 'round'; g.lineJoin = 'round'; g.beginPath();
  if (icon === 'x') { g.moveTo(-w / 2 + 24, -6); g.lineTo(-w / 2 + 36, 6); g.moveTo(-w / 2 + 36, -6); g.lineTo(-w / 2 + 24, 6); }
  else if (icon === '!') { g.moveTo(-w / 2 + 30, -8); g.lineTo(-w / 2 + 30, 2); g.moveTo(-w / 2 + 30, 7); g.lineTo(-w / 2 + 30, 7.5); }
  else { g.moveTo(-w / 2 + 23, 0); g.lineTo(-w / 2 + 28, 5); g.lineTo(-w / 2 + 37, -5); }
  g.stroke();
  g.fillStyle = color; g.textAlign = 'left'; g.textBaseline = 'middle'; g.fillText(text, -w / 2 + 54, 1);
  g.restore();
}
const ORBIT = [
  { x: 300, y: 250, k: 'chip', t: 'ผ่าน', c: GREEN, i: 'v' }, { x: 1590, y: 230, k: 'chip', t: 'ต้องแก้ไข', c: AMBER, i: '!' },
  { x: 250, y: 760, k: 'chip', t: 'ต้องชี้แจง/ขออนุมัติ', c: '#3F57B8', i: '!' }, { x: 1640, y: 790, k: 'chip', t: 'ไม่เข้าเงื่อนไข', c: '#E5484D', i: 'x' },
  { x: 560, y: 150, k: 'chip', t: 'ตราประทับครบ', c: GREEN, i: 'v' }, { x: 1330, y: 920, k: 'chip', t: 'อยู่ในประมาณการ', c: GREEN, i: 'v' },
  { x: 120, y: 500, k: 'sheet' }, { x: 1800, y: 520, k: 'sheet' }, { x: 640, y: 930, k: 'sheet' }, { x: 1300, y: 140, k: 'sheet' },
];
function sTurn(g, t) {                          // 14.6–19.0: โลโก้เต้น วงแสง ชิปลอยเข้า ชื่อแอปขึ้นพร้อมแสงกวาด แล้วพุ่งเข้าแอป
  const fly = eio(seg(t, 18.45, 19.0));         // พุ่งผ่านเข้าไปในแอป (ต่อกับช็อตแรกที่เอียงเข้ามา)
  const cam = E.camera({ zoom: 1 + 0.04 * seg(t, 14.6, 18.4) + 0.5 * fly });
  stage(g, cam);
  g.save(); g.translate(W / 2, H / 2); g.scale(1 + 0.6 * fly, 1 + 0.6 * fly); g.translate(-W / 2, -H / 2); g.globalAlpha = 1 - fly;
  for (let r = 0; r < 3; r++) {                 // วงแสงขยายออกจากโลโก้
    const q = seg(t, 14.6 + r * 0.35, 15.9 + r * 0.35);
    if (q > 0 && q < 1) { g.strokeStyle = rgba(PAL.accent, 0.5 * (1 - q)); g.lineWidth = 3; g.beginPath(); g.arc(W / 2, 396, 60 + 520 * eo(q), 0, TAU); g.stroke(); }
  }
  ORBIT.forEach((o, i) => {                     // ชิ้นส่วนลอยเข้าจากขอบ แล้วลอยช้าๆ แบบมีความลึก
    const a = eo(seg(t, 14.8 + i * 0.09, 15.5 + i * 0.09)), d = 0.6 + 0.4 * hash(i * 3.3);
    const dx = (o.x - W / 2) * (1 + 0.5 * (1 - a)), dy = (o.y - H / 2) * (1 + 0.5 * (1 - a));
    const x = W / 2 + dx + Math.sin(t * 0.7 + i) * 10 * d, y = H / 2 + dy + Math.cos(t * 0.6 + i * 1.7) * 8 * d;
    if (o.k === 'chip') chip(g, x, y, 1.05 + 0.45 * d, a * (0.75 + 0.25 * d), o.t, o.c, o.i);
    else sheet(g, x, y, 0.85 * d, (hash(i) - .5) * 0.5 + Math.sin(t * 0.5 + i) * 0.04, a * 0.7, 1, 0);
  });
  const beat = Math.sin(seg(t, 14.6, 15.0) * Math.PI) * 0.08;
  logoTile(g, W / 2, 396, 104 * (1 + beat));
  // ชื่อแอป: เผยด้วยแสง แล้วมีแถบแสงกวาดผ่านตัวอักษร
  const [b, bg2] = E.buf('title', 1240, 680);
  bg2.clearRect(0, 0, 1240, 680);
  bg2.save(); bg2.translate(620, 0);
  txt(bg2, 'Grant Receipt Assistant', 0, 560, 92, { wt: 700 });
  txt(bg2, 'ตรวจใบเสร็จวิจัย ก่อนส่งการเงิน', 0, 640, 46, { color: PAL.dim });
  bg2.restore();
  const sw = seg(t, 16.3, 17.3);
  if (sw > 0 && sw < 1) {
    bg2.save(); bg2.globalCompositeOperation = 'source-atop';
    const gx = lerp(-300, 1540, eio(sw)), gr = bg2.createLinearGradient(gx - 160, 0, gx + 160, 0);
    gr.addColorStop(0, 'rgba(255,255,255,0)'); gr.addColorStop(.5, rgba(PAL.accent, .9)); gr.addColorStop(1, 'rgba(255,255,255,0)');
    bg2.fillStyle = gr; bg2.fillRect(0, 0, 1240, 680); bg2.restore();
  }
  E.lightReveal(g, b, W / 2 - 620, 0, 1240, 680, eio(seg(t, 15.0, 16.1)), { base: 0.0 });
  // สามอย่างที่แอปทำ เรียงขึ้นทีละอัน
  ['อ่านใบเสร็จ', 'ตรวจตามระเบียบทุน', 'บอกวิธีแก้'].forEach((s2, i) => {
    const a = back(seg(t, 16.6 + i * 0.22, 17.0 + i * 0.22), 1.4);
    if (a > 0) chip(g, W / 2 + (i - 1) * 330, 740 + (1 - clamp(a)) * 30, 1, clamp(a), s2, PAL.accent, 'v');
  });
  g.restore();
  E.vignette(g, VIG);
}

function sFootage(g, t) {                       // 12–56: ภาพจอจริงในหน้าต่างลอย
  const shot = shotAt(t), lt = t - shot.t0;
  let cam = { zoom: 1, x: W / 2, y: H / 2 }, rotY = 0, win = [180, 100, 1560, 878];
  if (shot.id === 'budget') {                 // เอียงเข้ามาแล้วตั้งตรง + เลื่อนตามตาราง
    rotY = lerp(0.21, 0, eo(seg(t, 19.0, 20.4)));
    cam = { zoom: lerp(1, 1.18, eio(seg(t, 21.0, 26.5))), x: lerp(W / 2, W / 2 + 140, eio(seg(t, 21.0, 26.5))), y: H / 2 };
  } else if (shot.id === 'upload') {
    cam = { zoom: lerp(1.0, 1.3, eio(seg(t, 26.8, 29.8))), x: W / 2, y: lerp(H / 2, H / 2 - 60, eio(seg(t, 26.8, 29.8))) };
  } else if (shot.id === 'checking') {
    win = [110, 130, 1180, 664];
  } else if (shot.id === 'verdict') {
    const push = eio(seg(t, 36.0, 40.0));
    cam = { zoom: lerp(1, 1.5, push), x: lerp(W / 2, W / 2 + 220, push), y: lerp(H / 2, H / 2 + 50, push) };   // ดันเข้าหาการ์ดผลตรวจ (ตรา + คำแนะนำ)
  } else if (shot.id === 'chatbot') {        // เห็นทั้งหน้าตอนกดเปิด แล้วดันเข้าหากล่องแชตมุมซ้ายล่าง
    const push = eio(seg(t, 46.2, 47.5));
    cam = { zoom: lerp(1, 1.7, push), x: lerp(W / 2, 745, push), y: lerp(H / 2, 713, push) };
  } else if (shot.id === 'revise') {          // หน้าต่างใหญ่กลางจอช่วงได้ผลผ่าน แล้วหลบไปขวาให้ข้อความก่อน/หลัง
    const k = eio(seg(t, 63.3, 64.1));
    const BIG = [250, 96, 1420, 800], SMALL = [680, 130, 1130, 636];
    win = BIG.map((v, i) => lerp(v, SMALL[i], k));
    const push = eio(seg(t, 59.3, 61.8)) * (1 - eio(seg(t, 62.7, 63.5)));
    cam = { zoom: lerp(1, 1.22, push), x: lerp(W / 2, 1090, push), y: lerp(H / 2, 500, push) };
  }
  const C = E.camera(cam);
  stage(g, C, { gridA: 0.8 });
  // เปลี่ยนช็อต: หน้าต่างเก่าปัดออกซ้าย ใหม่ปัดเข้าจากขวา พร้อมแถบแสงตรงรอยต่อ (ช็อตแรกเปิดด้วยการขยาย)
  const si = SHOTS.indexOf(shot), tr = si > 0 ? eio(seg(lt, 0, TRANS)) : 1;
  const open = si > 0 ? 1 : back(seg(t, shot.t0 - 1 / 24, shot.t0 + 0.3), 1.2);
  if (tr < 1) {
    const pv = SHOTS[si - 1], off = -tr * W * 0.8;
    for (const [dx, al] of [[0, 1], [70 * Math.sin(tr * Math.PI), 0.25]]) {   // ภาพซ้อนจางๆ ตามหลัง = ความเร็ว
      g.save(); g.translate(off + dx, 0); g.globalAlpha = (1 - tr) * al;
      footWindow(g, 180, 100, 1560, 878, pv, pv.t1 - pv.t0); g.restore();
    }
  }
  g.save(); C.apply(g, 0);
  const [x, y, w, h] = win, cx = x + w / 2, cy = y + h / 2;
  g.translate((1 - tr) * W * 0.8, 0);
  g.translate(cx, cy); g.scale(lerp(0.86, 1, open), lerp(0.86, 1, open)); g.translate(-cx, -cy);
  if (rotY !== 0) {
    const [b, bg2] = E.buf('win', w, h); bg2.clearRect(0, 0, w, h);
    footWindow(bg2, 0, 0, w, h, shot, lt);
    E.perspective(g, b, cx, cy, w, h, rotY);
  } else footWindow(g, x, y, w, h, shot, lt);
  g.restore();
  if (tr < 1) {                                 // แถบแสงกวาดผ่านรอยต่อ
    const sx = lerp(W + 200, -200, tr), gr = g.createLinearGradient(sx - 220, 0, sx + 220, 0);
    gr.addColorStop(0, rgba(PAL.accent, 0)); gr.addColorStop(.5, rgba(PAL.accent, .35 * Math.sin(tr * Math.PI))); gr.addColorStop(1, rgba(PAL.accent, 0));
    g.fillStyle = gr; g.fillRect(0, 0, W, H);
  }

  if (shot.id === 'checking') {                 // เช็กลิสต์ 7 เรื่อง ทางขวา
    const X = 1360;
    tag(g, 'AI กำลังตรวจ 7 เรื่อง', X, 190, eo(seg(t, 30.1, 30.4)), { px: 24, align: 'left', color: PAL.accent });
    CHECKS.forEach((c, i) => {
      const on = CHECK_T0 + i * CHECK_STEP, a = eo(seg(t, 30.1 + i * 0.05, 30.4 + i * 0.05)), lit = seg(t, on, on + 0.18);
      const yy = 262 + i * 82;
      g.save(); g.globalAlpha = a;
      const p = new Path2D(); p.roundRect(X, yy, 470, 64, 14);
      E.litShape(g, p, { bbox: [X, yy, 470, 64] });
      const dot = new Path2D(); dot.arc(X + 36, yy + 32, 13, 0, E.TAU);
      if (lit > 0) { E.litShape(g, dot, { accent: true, glowR: 18 * lit, alpha: lit, bbox: [X + 23, yy + 19, 26, 26] }); }
      else { g.strokeStyle = 'rgba(255,255,255,.25)'; g.lineWidth = 2; g.stroke(dot); }
      txt(g, c, X + 66, yy + 42, 28, { align: 'left', color: lit > 0.5 ? PAL.text : PAL.dim, wt: 500 });
      g.restore();
    });
    tag(g, 'เร่ง 2 เท่า · ของจริงรอผลราว 13 วินาที', 700, 850, eo(seg(t, 30.4, 30.7)));
  }
  if (shot.id === 'verdict') {                  // ชี้จุดที่ขาด พร้อมกับเสียงพากย์ "missing its paid stamp"
    const a = eo(seg(t, 39.2, 39.6)) * (1 - eo(seg(t, 44.6, 45.0)));
  }
  if (shot.id === 'revise') countdown(g, t);
  E.vignette(g, VIG);
}

// ตัวนับรอบแก้ไข แบบเกจวงแหวน: 2 ส่วน = 2 รอบ (ค่ากลางจากแบบสำรวจ) หายทีละส่วนตามตัวเลขที่ม้วนลง
// แล้ววงแหวนเติมเต็มสีเขียว ตัวเลขกลายเป็นเครื่องหมายถูก + "ถูกต้อง"
// ที่มา: คอลัมน์ H แบบสำรวจ 34 คน ผู้ที่ทราบ 22 คน ค่ากลาง 2 รอบ (เจ้าของงานยืนยัน 2026-12-12)
function gradText(g, s2, x, y, px, c0, c1, a = 1, wt = 700) {
  if (a <= 0) return;
  g.save(); g.globalAlpha *= a; g.font = font(px, wt); g.textAlign = 'center'; g.textBaseline = 'middle';
  const gr = g.createLinearGradient(x, y - px * .5, x, y + px * .5); gr.addColorStop(0, c0); gr.addColorStop(1, c1);
  g.fillStyle = gr; g.fillText(s2, x, y); g.restore();
}
function countdown(g, t) {
  const A = eo(seg(t, 64.1, 64.7)) * (1 - eo(seg(t, 70.8, 71.3)));
  if (A <= 0) return;
  const CX = 350, CY = 500, R = 175, done = seg(t, 69.15, 69.65), fill = eio(seg(t, 69.15, 69.8));
  g.save(); g.globalAlpha = A;
  E.glow(g, CX, CY, 420, done > 0 ? GREEN : '#E5484D', 0.10 + 0.08 * done);
  // หัวข้อเล็กตัวห่าง
  txt(g, 'รอบแก้ไขต่อเอกสาร 1 ชุด', CX, 255, 26, { color: PAL.dim, wt: 600, a: 1 - done });
  txt(g, 'ตรวจก่อนส่ง', CX, 255, 30, { color: GREEN, wt: 700, a: done });
  // รางวงแหวน
  g.lineCap = 'round';
  g.strokeStyle = INK(.07); g.lineWidth = 16; g.beginPath(); g.arc(CX, CY, R, 0, TAU); g.stroke();
  // ส่วนของรอบ: ส่วนที่ 1 หายตอน 2→1, ส่วนที่ 2 หายตอน 1→0 (หดจากปลาย)
  const appear = eio(seg(t, 64.3, 65.1)), gap = 0.16, top = -Math.PI / 2;
  [[67.85, 0], [68.45, 1]].forEach(([tc, k]) => {
    const shrink = eio(seg(t, tc, tc + 0.35)), a0 = top + k * Math.PI + gap / 2, span = (Math.PI - gap) * appear * (1 - shrink);
    if (span <= 0.001) return;
    const gr = g.createLinearGradient(CX - R, CY - R, CX + R, CY + R); gr.addColorStop(0, '#FF7A59'); gr.addColorStop(1, '#E5484D');
    g.save(); g.shadowColor = rgba('#E5484D', .45); g.shadowBlur = 22; g.strokeStyle = gr; g.lineWidth = 16;
    g.beginPath(); g.arc(CX, CY, R, a0, a0 + span); g.stroke(); g.restore();
  });
  // วงแหวนเขียวเติมเต็ม
  if (fill > 0) {
    g.save(); g.shadowColor = rgba(GREEN, .6); g.shadowBlur = 30; g.strokeStyle = GREEN; g.lineWidth = 16;
    g.beginPath(); g.arc(CX, CY, R, top, top + TAU * fill); g.stroke(); g.restore();
  }
  // ตัวเลขม้วนแนวตั้ง มีภาพซ้อนตามความเร็ว
  const nums = [{ v: '2', t: 64.4, c: ['#FF8A65', '#E5484D'] }, { v: '1', t: 67.85, c: ['#F5B544', AMBER] }, { v: '0', t: 68.45, c: [rgba(PAL.accent, .7), PAL.accent] }];
  g.save(); g.beginPath(); g.arc(CX, CY, R - 14, 0, TAU); g.clip();
  nums.forEach((n, i) => {
    const pin = seg(t, n.t, n.t + 0.32), inn = back(pin, 1.3), nx = nums[i + 1], pout = nx ? seg(t, nx.t, nx.t + 0.32) : 0, out = eio(pout);
    const a = clamp(pin * 3) * (1 - out) * (1 - done);
    if (a <= 0) return;
    const y = CY + 230 * (1 - inn) - 230 * out, v = (pin < 1 ? 1 - pin : 0) + pout;   // ความเร็วสำหรับภาพซ้อน
    for (const [dy, ga] of [[0, 1], [-28, .22], [-56, .09]]) {
      if (ga < 1 && v < .05) continue;
      gradText(g, n.v, CX, y + dy * v * (pout > 0 ? -1 : 1), 260, n.c[0], n.c[1], a * ga);
    }
  });
  g.restore();
  txt(g, 'รอบ', CX, CY + 118, 28, { color: PAL.mute, wt: 600, a: 1 - done });
  // เครื่องหมายถูกวาดเส้นในวง แล้ว "ถูกต้อง" เผยจากซ้ายไปขวา
  if (done > 0) {
    const ck = eo(seg(t, 69.35, 69.75));
    g.save(); g.strokeStyle = GREEN; g.lineWidth = 26; g.lineCap = 'round'; g.lineJoin = 'round';
    g.shadowColor = rgba(GREEN, .45); g.shadowBlur = 24;
    const P = [[-62, 4], [-18, 48], [70, -50]], L1 = Math.hypot(44, 44), L2 = Math.hypot(88, 98), d = ck * (L1 + L2);
    g.beginPath(); g.moveTo(CX + P[0][0], CY + P[0][1]);
    if (d <= L1) g.lineTo(CX + P[0][0] + 44 * d / L1, CY + P[0][1] + 44 * d / L1);
    else { g.lineTo(CX + P[1][0], CY + P[1][1]); const k = (d - L1) / L2; g.lineTo(CX + P[1][0] + 88 * k, CY + P[1][1] - 98 * k); }
    g.stroke(); g.restore();
    for (let r = 0; r < 2; r++) {
      const q = seg(t, 69.6 + r * 0.2, 70.6 + r * 0.2);
      if (q > 0 && q < 1) { g.strokeStyle = rgba(GREEN, .45 * (1 - q)); g.lineWidth = 3; g.beginPath(); g.arc(CX, CY, R + 20 + 200 * eo(q), 0, TAU); g.stroke(); }
    }
    const wipe = eio(seg(t, 69.5, 70.));
    g.save(); g.beginPath(); g.rect(CX - 260, 700, 520 * wipe, 140); g.clip();
    gradText(g, 'ถูกต้อง', CX, 770, 104, '#3BD69A', GREEN, 1);
    g.restore();
  }
  tag(g, 'ค่ากลาง · ผู้ตอบที่ทราบ 22 จาก 34 คน · ธ.ค. 2569', CX, 790, 1 - done, { px: 18 });
  g.restore();
}

// โลโก้ทักทาย: ตกลงมา ยุบตัวตอนถึงพื้นแล้วเด้ง ประกายเล็กๆ กระจาย ขยิบตา แก้มแดง แล้วโยกตัวเบาๆ
function sparkle(g, x, y, r, a, c) {
  if (a <= 0 || r <= 0) return;
  g.save(); g.globalAlpha *= a; g.fillStyle = c; g.beginPath();
  for (let i = 0; i < 8; i++) { const ang = i * Math.PI / 4, rr2 = i % 2 ? r * 0.32 : r; g.lineTo(x + Math.cos(ang) * rr2, y + Math.sin(ang) * rr2); }
  g.closePath(); g.fill(); g.restore();
}
function logoHello(g, t) {
  const T0 = 73.15, land = 73.55, Y = 300, S = 150;
  if (t < T0) return;
  const fall = seg(t, T0, land), y = t < land ? lerp(-140, Y, fall * fall) : Y;
  // ยืดตอนตก ยุบตอนแตะพื้น แล้วสปริงกลับแบบหน่วง
  let sx = 1, sy = 1;
  if (t < land) { sy = 1 + 0.18 * fall; sx = 1 - 0.1 * fall; }
  else { const k = t - land, sq = 0.3 * Math.exp(-k * 6.5) * Math.cos(k * 24); sx = 1 + sq; sy = 1 - sq; }
  // หลังเด้งเสร็จ ค่อยโยกซ้ายขวาเบาๆ และลอยขึ้นลง
  const idle = seg(t, 74.9, 75.5), rot = 0.06 * Math.sin((t - 74.9) * 3.2) * idle, bob = 4 * Math.sin((t - 74.9) * 2.6) * idle;
  // ประกายกระจายตอนแตะพื้น
  const sp = seg(t, land, land + 0.9);
  if (sp > 0 && sp < 1) for (let i = 0; i < 7; i++) {
    const ang = -Math.PI * (0.08 + 0.84 * i / 6), d = 70 + 120 * eo(sp);
    sparkle(g, W / 2 + Math.cos(ang) * d * 1.5, Y + 40 + Math.sin(ang) * d * 1.1, (i % 2 ? 14 : 22) * (1 - sp * .6), 1 - sp, i % 3 === 0 ? '#FF8FA3' : i % 3 === 1 ? '#3BD69A' : PAL.accent);
  }
  // ขยิบตา: ตาเครื่องหมายถูกหายแล้ววาดใหม่ + ยิ้มกว้างขึ้น + แก้มแดงขึ้น
  const wk = seg(t, 74.05, 74.55), wink = wk <= 0 ? 1 : wk < 0.35 ? 1 - wk / 0.35 : (wk - 0.35) / 0.65;
  const happy = Math.sin(seg(t, 74.05, 74.9) * Math.PI);
  const blink = Math.max(0, Math.sin(seg(t, 75.7, 75.9) * Math.PI));        // กะพริบตาอีกครั้งตอนท้าย
  logoTile(g, W / 2, y + bob, S, clamp(fall * 3), { sx, sy, rot, face: { wink, blink, cheek: 1 + 0.45 * happy, smile: 1 + 0.25 * happy } });
}

function sEnd(g, t) {                           // 71.3–66: พับเก็บ เหลือชิปเดียว → บัตรท้าย
  const cam = E.camera({});
  stage(g, cam);
  const put = seg(t, 71.3, 73.7);               // หน้าต่างหุบลงทีละส่วน
  if (put < 1) {
    const s = 1 - eio(put), w = 1130 * s, h = 636 * Math.max(0.15, s);
    // เริ่มจากตำแหน่งหน้าต่างช็อตสุดท้าย (ขวามือ 680,130) แล้วเลื่อนเข้ากลางจอขณะหุบ ไม่ให้กระโดด
    const mv = eio(seg(t, 71.3, 72.5)), ox = lerp(1245, W / 2, mv), oy = lerp(448, H / 2, mv);
    g.save(); g.globalAlpha = 1 - eio(seg(t, 73.1, 73.7));
    E.panel(g, ox - w / 2, oy - h / 2, w, h, { r: 22 });
    const img = FOOT.revise;                    // ภาพจอผล "ผ่าน" ค้างอยู่ในหน้าต่าง จางหายตอนหุบ
    if (img) {
      g.save(); rr(g, ox - w / 2, oy - h / 2, w, h, 22); g.clip(); g.globalAlpha *= 1 - eio(seg(t, 71.7, 72.7));
      const k = Math.max(w / img.width, h / img.height), dw = img.width * k;
      g.drawImage(img, ox - dw / 2, oy - h / 2, dw, img.height * k); g.restore();
    }
    g.restore();
  }
  // โลโก้แอปเด้งขึ้นตรงๆ หลังหน้าต่างหุบ (ไม่มีชิป "ผ่าน" คั่น — เจ้าของงาน: ดูไม่จำเป็น)
  logoHello(g, t);
  const a = eo(seg(t, 74.2, 74.7));
  txt(g, 'Grant Receipt Assistant', W / 2, 520, 80, { a, wt: 700 });
  txt(g, 'ลองใช้ได้เลย', W / 2, 590, 36, { a, color: PAL.dim });
  // QR ไปเว็บเดโม (footage/qr.png สร้างด้วยแพ็กเกจ qrcode) + URL
  g.save(); g.globalAlpha = a;
  E.panel(g, W / 2 - 330, 650, 200, 200, { r: 16, fill: '#FFFFFF' });
  if (QR) g.drawImage(QR, W / 2 - 316, 664, 172, 172);
  g.restore();
  txt(g, 'grant-receipt-demo.web.app', W / 2 - 90, 762, 40, { a, fam: 'mono', align: 'left', color: PAL.accent, wt: 600 });
  txt(g, 'Demo Day · RAISE-2', W / 2 - 90, 812, 26, { a: a * 0.8, align: 'left', color: PAL.mute });
  E.vignette(g, VIG);
}

// ── ตัวเรนเดอร์หลัก ───────────────────────────────────────────────
export async function renderFilm(g, t) {
  await loadFootage(t);
  g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, W, H);
  if (t < 14.6) sProblem(g, t);
  else if (t < 19.0) sTurn(g, t);
  else if (t < 71.3) sFootage(g, t);
  else sEnd(g, t);
  if (!NOSUBS) for (const s of SUBS_ON) {
    const a = Math.min(seg(t, s.t0, s.t0 + 0.16), 1 - seg(t, s.t1 - 0.12, s.t1));
    if (a > 0) E.toast(g, s.text, a, { y: H - 40, px: 36 });
  }
}
export function texts(t) {
  return SUBS_ON.filter(s => t >= s.t0 && t < s.t1).map(s => ({ id: s.text, text: s.text, x0: 600, y0: 960, x1: 1320, y1: 1040 }));
}
