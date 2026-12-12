# storyboard.py — รวมภาพนิ่ง 9 ช็อตเป็นแผ่นเดียว พร้อมคำอธิบายภาษาไทยใต้ภาพ
import sys, os
from PIL import Image, ImageDraw, ImageFont
P = sys.argv[1]
SHOTS = [
  ("2.9",  "1", "0.0–3.2 วิ · close · นิ่ง",          "ตัวเลข 6+ ล็อกทีละหลัก: แก้เอกสาร 1 รอบ เกิน 6 ชม."),
  ("5.7",  "2", "3.2–6.0 วิ · กล้องถอยออก",           "เอกสารตีกลับงอกถี่ขึ้น + 44% ของผู้ตอบ 34 คน"),
  ("7.45", "3", "6.0–8.9 วิ · wide · snap grid",      "จุดหักมุม: กองเอกสารถูกดูดเข้ากริดในจังหวะเดียว"),
  ("10.4", "3", "8.9–12.0 วิ · medium · แสงกวาด",     "รวมเป็นหน้าต่างเดียว → ชื่อแอปและว่าช่วยใคร"),
  ("15.5", "4", "12.0–19.5 วิ · เอียงแล้วตั้งตรง",      "ภาพจริง: ตารางประมาณการ  ซับ 1 · ประมาณการ"),
  ("33.5", "6", "28.0–40.0 วิ · medium",             "ภาพจริงกำลังตรวจ + เช็กลิสต์ 7 เรื่องสว่างทีละข้อ"),
  ("45.5", "7", "40.0–48.0 วิ · หยุดภาพ → push-in",    "เงียบ 0.5 วิ → ตรา ต้องแก้ไข → ซูมคำแนะนำ"),
  ("52",   "8", "48.0–56.0 วิ · rhyme กรอบเดิม",       "ก่อน 6+ ชม./รอบ  เทียบ  หลัง: ส่งใหม่ได้ ผ่าน"),
  ("60.5", "9", "56.0–62.0 วิ · นิ่ง · บัตรท้าย",       "เหลือชิปผ่านชิปเดียว → ชื่อแอป + URL + QR"),
]
F = os.path.join(P, "fonts", "Anuphan-var.ttf")
fb = ImageFont.truetype(F, 26); fs = ImageFont.truetype(F, 24)
try: fb.set_variation_by_name("SemiBold")
except Exception: pass
TW, TH, CAP, GAP, COLS = 620, 349, 92, 24, 3
rows = (len(SHOTS) + COLS - 1) // COLS
sheet = Image.new("RGB", (COLS * TW + (COLS + 1) * GAP, rows * (TH + CAP) + (rows + 1) * GAP + 70), "#0A0B0F")
d = ImageDraw.Draw(sheet)
d.text((GAP, 18), "Storyboard · Grant Receipt Assistant · 62 วิ · กรอบเส้นประ = ภาพจอจริงที่จะอัดหลังอนุมัติ", font=fs, fill="#8A90A0")
for i, (t, n, frame, line) in enumerate(SHOTS):
    c, r = i % COLS, i // COLS
    x, y = GAP + c * (TW + GAP), 70 + GAP + r * (TH + CAP + GAP)
    im = Image.open(os.path.join(P, "stills", f"t_{t}.jpg")).resize((TW, TH), Image.LANCZOS)
    sheet.paste(im, (x, y))
    d.text((x, y + TH + 10), f"ช็อต {n} · {frame}", font=fs, fill="#72AEF0")
    d.text((x, y + TH + 44), line, font=fb, fill="#E8EAF0")
out = os.path.join(P, "storyboard.jpg"); sheet.save(out, quality=90); print(out, sheet.size)
