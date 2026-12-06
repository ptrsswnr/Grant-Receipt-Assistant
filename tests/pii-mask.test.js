// ทดสอบ app/js/pii-mask.js — ข้อมูลทั้งหมดในไฟล์นี้แต่งขึ้น (ชื่อ เลขบัตร ที่อยู่ ไม่ใช่ของจริง)
const test = require("node:test");
const assert = require("node:assert/strict");
const PiiMask = require("../app/js/pii-mask.js");
const DocumentClassifier = require("../app/js/document-classifier.js");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const RECEIPT_DATA = (() => {
  const sandbox = { window: {} };
  vm.runInNewContext(fs.readFileSync(path.join(__dirname, "../app/js/data.js"), "utf8"), sandbox);
  return sandbox.window.RECEIPT_DATA;
})();

const T = PiiMask.TOKENS;
const mask = (line, s) => PiiMask.maskLine(line, s || PiiMask.createSession());

test("13-digit numbers are masked whether grouped or not; the label stays", () => {
  assert.equal(mask("เลขประจำตัวประชาชน 1 2345 67890 12 3"), "เลขประจำตัวประชาชน " + T.id13);
  assert.equal(mask("เลขประจำตัวผู้เสียภาษี 0105556012345"), "เลขประจำตัวผู้เสียภาษี " + T.id13);
  assert.equal(mask("1-2345-67890-12-3"), T.id13);
  // ไม่ใช่ 13 หลัก ไม่ปิด
  assert.equal(mask("เลขที่ IV2569-000123"), "เลขที่ IV2569-000123");
});

test("phone, email and bank account are masked", () => {
  assert.equal(mask("โทร 081-234-5678"), "โทร " + T.phone);
  assert.equal(mask("Tel. 02 123 4567"), "Tel. " + T.phone);
  assert.equal(mask("อีเมล somchai.j@example.com"), "อีเมล " + T.email);
  assert.equal(mask("เลขที่บัญชี 123-4-56789-0"), "เลขที่บัญชี " + T.account);
  assert.equal(mask("บัญชีออมทรัพย์ 1234567890"), "บัญชีออมทรัพย์ " + T.account);
});

test("names with a title get the same token for the same person across lines", () => {
  const s = PiiMask.createSession();
  assert.equal(mask("ลงชื่อ นายสมชาย ใจดี ผู้รับเงิน", s), "ลงชื่อ นาย[บุคคล-A] ผู้รับเงิน");
  assert.equal(mask("(นาย สมชาย ใจดี)", s), "(นาย [บุคคล-A])");
  assert.equal(mask("ผศ.ดร.สมหญิง รักงาน หัวหน้าโครงการ", s), "ผศ.ดร.[บุคคล-B] หัวหน้าโครงการ");
  assert.equal(mask("Mr. Somchai Jaidee", s), "Mr. [บุคคล-C]");
  assert.equal(mask("ข้าพเจ้า มานี มีนา อยู่บ้านเลขที่", s), "ข้าพเจ้า [บุคคล-D] อยู่บ้านเลขที่");
  // คำที่ไม่ใช่นามสกุลไม่ถูกกลืนไปกับชื่อ
  assert.equal(mask("นางสาวมานะ ผู้เบิก", s), "นางสาว[บุคคล-E] ผู้เบิก");
});

test("things the checks need are not masked", () => {
  const keep = [
    "รวมเงินทั้งสิ้น / GRAND TOTAL 5,080.00",
    "วันที่ 27/11/2569",
    "วันที่ 27 พ.ย. 2569",
    "พ.ศ. 2569",
    "บริษัท เอบีซี คอมพิวเตอร์ จำกัด",
    "จ่ายแล้ว",
    "ได้รับพัสดุตามใบส่งของเรียบร้อยแล้ว",
    "นายจ้าง",
    "ใบเสร็จรับเงิน/ใบกำกับภาษี",
  ];
  keep.forEach((line) => assert.equal(mask(line), line));
  // ชื่อโครงการเหลือ ปิดเฉพาะชื่อหัวหน้าโครงการหลัง "โดย"
  assert.equal(mask("โครงการการทดลองที่1 โดย ผศ.ดร.สมหญิง รักงาน"), "โครงการการทดลองที่1 โดย ผศ.ดร.[บุคคล-A]");
});

test("address lines are masked from the first address part; the company name before it stays", () => {
  assert.equal(mask("บริษัท เอบีซี จำกัด 99/1 หมู่ 3 ต.ท่าสุด อ.เมือง จ.เชียงราย 57100"), "บริษัท เอบีซี จำกัด " + T.address);
  assert.equal(mask("ที่อยู่ 12 ถนนพหลโยธิน แขวงลาดยาว เขตจตุจักร กรุงเทพฯ 10900"), "ที่อยู่ " + T.address);
  assert.equal(mask("ต.ท่าสุด อ.เมือง จ.เชียงราย"), T.address);
});

test("birth dates are hidden", () => {
  assert.equal(mask("เกิดวันที่ 1 ม.ค. 2530"), "เกิดวันที่ " + T.hidden);
  assert.equal(mask("Date of Birth 1 Jan. 1987"), "Date of Birth " + T.hidden);
});

const CARD = [
  "บัตรประจำตัวประชาชน Thai National ID Card",
  "เลขประจำตัวประชาชน 1 2345 67890 12 3",
  "ชื่อตัวและชื่อสกุล นาย สมชาย ใจดี",
  "Name Mr. Somchai",
  "Last name Jaidee",
  "เกิดวันที่ 1 ม.ค. 2530",
  "ที่อยู่ 99/1 หมู่ 3 ต.ท่าสุด อ.เมือง จ.เชียงราย",
  "12 มี.ค. 2571",
  "วันบัตรหมดอายุ",
  "12 Mar. 2028",
  "Date of Expiry",
  "สำเนาถูกต้อง",
];

test("an ID-card page becomes a summary; its holder token matches the payee on the voucher", () => {
  const s = PiiMask.createSession();
  const voucher = PiiMask.maskLines(["ใบสำคัญรับเงิน (วจ.1)", "ข้าพเจ้า นายสมชาย ใจดี ได้รับเงินจากโครงการ"], s);
  assert.equal(voucher[1], "ข้าพเจ้า นาย[บุคคล-A] ได้รับเงินจากโครงการ");
  const card = PiiMask.maskLines(CARD, s);
  const text = card.join("\n");
  assert.match(text, /ชื่อผู้ถือบัตร: นาย\[บุคคล-A\]/);
  assert.match(text, /วันบัตรหมดอายุ: 2028-03-12/);
  assert.match(text, /เลขประจำตัวประชาชน: \[เลขประจำตัว 13 หลัก\]/);
  assert.match(text, /ข้อความรับรองสำเนาถูกต้อง: พบ/);
  assert.doesNotMatch(text, /สมชาย|Somchai|Jaidee|57100|ท่าสุด|2530|12345/);
  // ตัวจำแนกเอกสารยังจับได้ว่าเป็นสำเนาบัตรประชาชน
  const types = {};
  RECEIPT_DATA.documentTypes.forEach((d) => { types[d.id] = d; });
  assert.equal(DocumentClassifier.classifyDocument(text, types), "id-card-copy");
});

test("a card copied onto a voucher page keeps the voucher lines (masked) and adds the summary", () => {
  const out = PiiMask.maskLines(["ใบสำคัญรับเงิน วจ.1", "จำนวนเงิน 500 บาท"].concat(CARD));
  assert.equal(out[0], "ใบสำคัญรับเงิน วจ.1");
  assert.equal(out[1], "จำนวนเงิน 500 บาท");
  assert.match(out.join("\n"), /วันบัตรหมดอายุ: 2028-03-12/);
  assert.doesNotMatch(out.join("\n"), /สมชาย|12345/);
});

test("lifelong cards and unreadable expiry", () => {
  const life = PiiMask.maskLines(["บัตรประจำตัวประชาชน", "วันบัตรหมดอายุ ตลอดชีพ"]).join("\n");
  assert.match(life, /วันบัตรหมดอายุ: ตลอดชีพ/);
  const unread = PiiMask.maskLines(["บัตรประจำตัวประชาชน", "วันออกบัตร xx"]).join("\n");
  assert.match(unread, /วันบัตรหมดอายุ: อ่านไม่ได้/);
  assert.match(unread, /ข้อความรับรองสำเนาถูกต้อง: ไม่พบ/);
});

test("maskOcrResult masks per page, keeps confidences and boxes, and marks the version", () => {
  const result = {
    lines: [],
    pages: [
      { lines: [{ text: "ใบเสร็จรับเงิน", confidence: 0.95, box: { x: 1, y: 2, w: 3, h: 4 } }, { text: "โทร 081-234-5678", confidence: 0.8 }] },
      { lines: CARD.map((t) => ({ text: t, confidence: 0.9 })) },
    ],
  };
  const out = PiiMask.maskOcrResult(result);
  assert.equal(out.piiMaskVersion, PiiMask.VERSION);
  assert.deepEqual(out.pages[0].lines[0], { text: "ใบเสร็จรับเงิน", confidence: 0.95, box: { x: 1, y: 2, w: 3, h: 4 } });
  assert.equal(out.pages[0].lines[1].text, "โทร " + T.phone);
  assert.equal(out.pages[0].lines[1].confidence, 0.8);
  assert.match(out.pages[1].lines[0].text, /^\[สรุปสำเนาบัตรประจำตัวประชาชน/);
  assert.equal(out.lines.length, out.pages[0].lines.length + out.pages[1].lines.length);
  // ต้นฉบับไม่ถูกแก้
  assert.equal(result.pages[0].lines[1].text, "โทร 081-234-5678");
});

test("masking already-masked text changes nothing, and a new session continues the labels", () => {
  const s = PiiMask.createSession();
  const once = PiiMask.maskText(["ใบสำคัญรับเงิน", "ลงชื่อ นายสมชาย ใจดี", "โทร 081-234-5678"].join("\n"), s) + "\n" +
    PiiMask.maskText(CARD.join("\n"), s);
  assert.equal(PiiMask.maskText(once, PiiMask.createSession()), once);
  const next = PiiMask.createSession(once);
  assert.equal(PiiMask.maskLine("นางสาวมานี มีนา", next), "นางสาว[บุคคล-B]");
});

test("parseDate reads Thai, English, numeric and ISO dates", () => {
  assert.equal(PiiMask.parseDate("12 มีนาคม 2571"), "2028-03-12");
  assert.equal(PiiMask.parseDate("5 ก.พ. 2570"), "2027-02-05");
  assert.equal(PiiMask.parseDate("12 Mar. 2028"), "2028-03-12");
  assert.equal(PiiMask.parseDate("12/03/2571"), "2028-03-12");
  assert.equal(PiiMask.parseDate("2028-03-12"), "2028-03-12");
  assert.equal(PiiMask.parseDate("ไม่มีวันที่"), null);
});

test("the university's tax ID stays visible so it can be checked; other 13-digit numbers are masked (1.1.0)", () => {
  assert.equal(mask("เลขประจำตัวผู้เสียภาษี 0994000209983"), "เลขประจำตัวผู้เสียภาษี 0994000209983");
  assert.equal(mask("Tax ID 0 9940 00209 98 3"), "Tax ID 0 9940 00209 98 3");
  assert.equal(mask("เลขประจำตัวผู้เสียภาษี 0105556012345"), "เลขประจำตัวผู้เสียภาษี " + T.id13);
  // "ต.ค." คือเดือนตุลาคม ไม่ใช่ตำบล
  assert.equal(mask("วันที่ 15 ต.ค. 2569 อ.ดร.สมชาย"), "วันที่ 15 ต.ค. 2569 อ.ดร.[บุคคล-A]");
});

test("maskDeep masks every string in saved records, keeps other values, and keeps JSON strings valid", () => {
  class Stamp { constructor(s) { this.seconds = s; } }
  const ts = new Stamp(1);
  const doc = {
    status: "ต้องแก้ไข", amount: 500, checkedAt: ts, empty: null,
    ocrRaw: [{ fileName: "a.pdf", text: "ลงชื่อ นายสมชาย ใจดี\nโทร 081-234-5678", lines: [{ text: "นายสมชาย ใจดี", confidence: 0.9 }] }],
    llmVerdict: { raw: JSON.stringify({ project_check: { quote: "โครงการ ก โดย นายสมชาย ใจดี ต.ท่าสุด อ.เมือง 57100" }, verdict: "fail" }) },
    verdictHistory: [{ explanation: "ผู้รับเงิน นายสมชาย ใจดี", checkedAt: ts }],
  };
  const out = PiiMask.maskDeep(doc, PiiMask.createSession());
  assert.equal(out.status, "ต้องแก้ไข");
  assert.equal(out.amount, 500);
  assert.equal(out.checkedAt, ts);
  assert.equal(out.verdictHistory[0].checkedAt, ts);
  assert.equal(out.empty, null);
  assert.equal(out.ocrRaw[0].text, "ลงชื่อ นาย[บุคคล-A]\nโทร " + T.phone);
  assert.equal(out.ocrRaw[0].lines[0].confidence, 0.9);
  assert.equal(out.verdictHistory[0].explanation, "ผู้รับเงิน นาย[บุคคล-A]");
  const raw = JSON.parse(out.llmVerdict.raw);
  assert.equal(raw.verdict, "fail");
  assert.equal(raw.project_check.quote, "โครงการ ก โดย นาย[บุคคล-A] " + T.address);
  assert.doesNotMatch(JSON.stringify(out), /สมชาย|081|57100/);
});

test("company abbreviations are not addresses, and unchanged JSON strings stay byte-for-byte (1.1.0)", () => {
  assert.equal(mask("บริษัท เจ.ไอ.บี. คอมเพิวเตอร์ กรุ้ป จำกัด"), "บริษัท เจ.ไอ.บี. คอมเพิวเตอร์ กรุ้ป จำกัด");
  assert.equal(mask("บริษัท เจ.ไอ.บี. จำกัด 21 ถ.พหลโยธิน ต.ท่าสุด อ.เมือง จ.เชียงราย 57100"), "บริษัท เจ.ไอ.บี. จำกัด " + T.address);
  const pretty = JSON.stringify({ verdict: "fail", issues: [] }, null, 2);
  assert.equal(PiiMask.maskDeep({ raw: pretty }).raw, pretty);
});

test("a university tax ID that OCR misread by 1-2 digits is kept for the checker; 3+ digits off is masked", () => {
  assert.equal(mask("Tax ID 0994000209988"), "Tax ID 0994000209988");
  assert.equal(mask("Tax ID 0994000201111"), "Tax ID " + T.id13);
  assert.equal(PiiMask.KEEP_NUMBERS[0], require("../app/js/rule-engine.js").UNIVERSITY_TAX_ID);
});

test("names titled อ. (อาจารย์) are masked; อ. as a district in an address is not a name (1.2.0)", () => {
  const s = PiiMask.createSession();
  assert.equal(mask("โครงการ ก โดย อ.วรวิทย์ ทดสอบ", s), "โครงการ ก โดย อ.[บุคคล-A]");
  assert.equal(mask("(อ.วรวิทย์ ทดสอบ) หัวหน้าโครงการ", s), "(อ.[บุคคล-A]) หัวหน้าโครงการ");
  assert.equal(mask("ต.ท่าสุด อ.เมือง จ.เชียงราย"), T.address);
  assert.equal(mask("อ.เมือง"), "อ.เมือง");
});

test("masking twice keeps a chained-title label intact (ผศ.ดร.[บุคคล-A]) (1.2.0)", () => {
  const once = PiiMask.maskText("โครงการ ก โดย ผศ.ดร.วิจัย หวังวิเคราะห์\nลงชื่อ อ.ดร.มานี มีนา", PiiMask.createSession());
  assert.equal(once, "โครงการ ก โดย ผศ.ดร.[บุคคล-A]\nลงชื่อ อ.ดร.[บุคคล-B]");
  assert.equal(PiiMask.maskText(once, PiiMask.createSession(once)), once);
});

test("a title inside a word is not a name, and already-masked นางสาว[...] stays as is (1.2.0)", () => {
  assert.equal(mask("คณะกรรมการส่งเสริมและพัฒนางานวิจัย"), "คณะกรรมการส่งเสริมและพัฒนางานวิจัย");
  assert.equal(mask("ส่งเสริมและพัฒนางานวิจัย นายสมชาย ใจดี"), "ส่งเสริมและพัฒนางานวิจัย นาย[บุคคล-A]");
  assert.equal(mask("นางสาว[บุคคล-C]", PiiMask.createSession("[บุคคล-C]")), "นางสาว[บุคคล-C]");
  assert.equal(mask("ผู้รับเงินนางมาลี ดีงาม"), "ผู้รับเงินนาง[บุคคล-A]");
});

test("birth date without the tone mark, and a card page whose heading OCR missed, are still masked (1.3.0)", () => {
  assert.equal(mask("เกิดวันที 12 มีนาคม 2530"), "เกิดวันที " + T.hidden);
  // หน้าบัตรที่ OCR อ่านหัวบัตรไม่ได้: มีเลข 13 หลัก + วันเกิด → ข้อสรุปของบัตร
  const card = PiiMask.maskLines(["1 2345 67890 12 3", "นาย สมชาย ใจดี", "เกิดวันที 12 มีนาคม 2530", "16 ก.ย. 2564", "วันบัตรหมดอายุ", "23 พ.ค. 2573"]).join("\n");
  assert.match(card, /^\[สรุปสำเนาบัตรประจำตัวประชาชน/);
  assert.match(card, /วันบัตรหมดอายุ: 2030-05-23/);
  assert.doesNotMatch(card, /2530|สมชาย|12345/);
  // วจ.1 ที่มีเลขบัตรแต่ไม่มีวันเกิด ไม่ใช่หน้าบัตร
  assert.equal(PiiMask.isIdCardText("ใบสำคัญรับเงิน\nเลขประจำตัวประชาชน 1 2345 67890 12 3"), false);
});

test("on a voucher page that also has an ID card, bare dates next to the birth line are masked; the voucher date stays (1.3.0)", () => {
  const out = PiiMask.maskLines(["ใบสำคัญรับเงิน (วจ.1)", "วันที่ 6 ก.ย. 2568", "จำนวนเงิน 100.00 บาท",
    "เลขประจำตัวประชาชน 1 2345 67890 12 3", "เกิดวันที 12 มีนาคม 2530", "16 ก.ย. 2564", "23 พ.ค. 2573", "หนึ่งร้อยบาทถ้วน"]);
  assert.equal(out[1], "วันที่ 6 ก.ย. 2568");
  assert.equal(out[5], T.cardDate);
  assert.equal(out[6], T.cardDate);
  assert.equal(out[7], "หนึ่งร้อยบาทถ้วน");
  assert.match(out.join("\n"), /\[สรุปสำเนาบัตรประจำตัวประชาชน/);
  assert.doesNotMatch(out.join("\n"), /2564|2530/);
});

test("card dates next to an already-masked birth line are masked on re-mask too (1.3.0)", () => {
  const stored = "ใบสำคัญรับเงิน (วจ.1)\nเกิดวันที [ปิดไว้]\n16 ก.ย. 2564\n23 พ.ค. 2573\n[สรุปสำเนาบัตรประจำตัวประชาชน — ข้อความเดิมของหน้านี้ไม่ถูกส่งออกนอกเครื่อง]";
  const out = PiiMask.maskText(stored, PiiMask.createSession(stored)).split("\n");
  assert.equal(out[2], T.cardDate);
  assert.equal(out[3], T.cardDate);
  assert.equal(out.filter((l) => l.startsWith("[สรุปสำเนาบัตร")).length, 1);
});

test("1.4.0: card expiry is read after the expiry label even when the issue date shares the line", () => {
  const s = PiiMask.createSession();
  const out = PiiMask.maskText("สำเนาบัตรประจำตัวประชาชน\nบัตรประจำตัวประชาชน\nเลขประจำตัวประชาชน 1234567890123\nชื่อตัวและชื่อสกุล นายสมมติ ทดลอง\nเกิดวันที่ 1 ม.ค. 2530\nวันออกบัตร 1 ม.ค. 2566 วันบัตรหมดอายุ 1 ม.ค. 2574\nสำเนาถูกต้อง", s);
  const text = typeof out === "string" ? out : out.text;
  assert.match(text, /วันบัตรหมดอายุ: 2031-01-01/);
});

test("1.4.0: the card holder gets the same label as on the voucher when a role word follows the name", () => {
  const s = PiiMask.createSession();
  const v = PiiMask.maskText("ข้าพเจ้า นายสมมติ ผู้รับเงิน", s);
  const c = PiiMask.maskText("สำเนาบัตรประจำตัวประชาชน\nเลขประจำตัวประชาชน 1234567890123\nชื่อตัวและชื่อสกุล นายสมมติ ผู้รับเงิน\nเกิดวันที่ 1 ม.ค. 2530\nวันบัตรหมดอายุ 1 ม.ค. 2574", s);
  const vt = typeof v === "string" ? v : v.text, ct = typeof c === "string" ? c : c.text;
  assert.match(vt, /นาย\[บุคคล-A\]/);
  assert.match(ct, /ชื่อผู้ถือบัตร: นาย\[บุคคล-A\]/);
});

test("1.5.0: maskNames false keeps people's names but still masks ID numbers, phones and birth dates", () => {
  const s = PiiMask.createSession("", { maskNames: false });
  const out = PiiMask.maskText("ข้าพเจ้า นายสมมติ ทดลอง โทร 081-234-5678\nเลขประจำตัวประชาชน 1234567890123", s);
  const t = typeof out === "string" ? out : out.text;
  assert.match(t, /นายสมมติ ทดลอง/);
  assert.doesNotMatch(t, /บุคคล-/);
  assert.match(t, /\[เบอร์โทร\]/);
  assert.match(t, /\[เลขประจำตัว 13 หลัก\]/);
  const card = PiiMask.maskText("สำเนาบัตรประจำตัวประชาชน\nเลขประจำตัวประชาชน 1234567890123\nชื่อตัวและชื่อสกุล นายสมมติ ทดลอง\nเกิดวันที่ 1 ม.ค. 2530\nวันบัตรหมดอายุ 1 ม.ค. 2574", s);
  assert.match(typeof card === "string" ? card : card.text, /ชื่อผู้ถือบัตร: นายสมมติ ทดลอง/);
  assert.equal(PiiMask.createSession().keepNames, false); // default still masks
});
