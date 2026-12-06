// Run: node --test tests/document-classifier.test.js
const test = require("node:test");
const assert = require("node:assert/strict");
const { classifyDocument, detectAttestations } = require("../app/js/document-classifier.js");

const DOC_TYPES = {
  "voucher-vj1": { documentName: "ใบสำคัญรับเงิน (วจ.1)", formCode: "วจ.1" },
  "travel-approval-vj3": { documentName: "แบบขออนุมัติเดินทางไปปฏิบัติงานวิจัย (วจ.3)", formCode: "วจ.3" },
  "tax-invoice-full": { documentName: "ใบเสร็จรับเงิน/ใบกำกับภาษีเต็มรูปแบบ", formCode: "-" },
  "id-card-copy": { documentName: "สำเนาบัตรประจำตัวประชาชนผู้รับเงิน", formCode: "-" },
};

test("classifies by form code when present on the document", () => {
  assert.equal(classifyDocument("แบบขออนุมัติเดินทางไปปฏิบัติงานวิจัย วจ.3 เลขที่ 12/2569", DOC_TYPES), "travel-approval-vj3");
});

test("classifies by document name when there is no form code", () => {
  assert.equal(classifyDocument("ใบเสร็จรับเงิน/ใบกำกับภาษีเต็มรูปแบบ\nร้านตัวอย่าง", DOC_TYPES), "tax-invoice-full");
});

test("a slash-separated document name matches on either half", () => {
  assert.equal(classifyDocument("สำเนาบัตรประจำตัวประชาชนผู้รับเงิน แนบ", DOC_TYPES), "id-card-copy");
});

test("no keyword found anywhere → null", () => {
  assert.equal(classifyDocument("ข้อความที่ไม่เกี่ยวข้องเลย", DOC_TYPES), null);
});

test("matching ignores the tone marks and spaces OCR often drops", () => {
  assert.equal(classifyDocument("สำเนาบัตรประจำตัวประชาชนผูรับเงิน", DOC_TYPES), "id-card-copy");
  assert.equal(classifyDocument("แบบขออนุมัติ วจ. 3", DOC_TYPES), "travel-approval-vj3");
  assert.deepEqual(detectAttestations(["ตรา จายแลว"]), ["paid-stamp"]);
});

test("detects attestations from stamp keywords across files, not full sentences", () => {
  assert.deepEqual(detectAttestations(["ตราประทับ จ่ายแล้ว", "เอกสารอื่น"]), ["paid-stamp"]);
  assert.deepEqual(detectAttestations(["จ่ายแล้ว", "ตรวจรับพัสดุ เรียบร้อย"]).sort(), ["inspection-stamp", "paid-stamp"]);
  assert.deepEqual(detectAttestations(["ไม่มีตราประทับใดๆ"]), []);
});

test("inspection stamp worded as 'ได้รับพัสดุ...' counts too (real stamp, OCR without tone marks)", () => {
  assert.deepEqual(detectAttestations(["ไดรับพัสดุตามใบส่งของเรียบรอยแลว"]), ["inspection-stamp"]);
  assert.deepEqual(detectAttestations(["เมื่อลูกค้าได้รับสินค้ากรุณาตรวจสอบ"]), [], "receiving goods in general is not the stamp");
});

test("one file holding several documents yields every type whose heading is near a line start (2026-11-29)", () => {
  const DC = require("../app/js/document-classifier.js");
  const types = {
    "voucher-vj1": { documentName: "ใบสำคัญรับเงิน (วจ.1)", formCode: "วจ.1" },
    "id-card-copy": { documentName: "สำเนาบัตรประจำตัวประชาชนผู้รับเงิน", formCode: "-" },
    "tax-invoice-full": { documentName: "ใบเสร็จรับเงิน/ใบกำกับภาษีเต็มรูปแบบ", formCode: "-" },
  };
  const text = ["(วจ.1", "ข้าพเจ้า นาย[บุคคล-A] ได้รับเงิน", "ข้าพเจ้าขอรับรองว่าได้รับเงินจำนวนดังกล่าวจริง ทั้งนี้ไม่สามารถออกใบเสร็จรับเงินได้",
    "[สรุปสำเนาบัตรประจำตัวประชาชน — ข้อความเดิมของหน้านี้ไม่ถูกส่งออกนอกเครื่อง]", "เอกสาร: สำเนาบัตรประจำตัวประชาชนผู้รับเงิน", "(วจ.1"].join("\n");
  assert.deepEqual(DC.classifyDocuments(text, types), ["voucher-vj1", "id-card-copy"]);
  // ไม่มีบรรทัดหัวเอกสาร → ใช้แบบเดิมทั้งข้อความ
  assert.deepEqual(DC.classifyDocuments("ร้านค้า ออกใบเสร็จรับเงินให้แล้ว", types), ["tax-invoice-full"]);
  assert.deepEqual(DC.classifyDocuments("ไม่มีอะไร", types), []);
});

// ─── ทนความผิดพลาดของ OCR (2026-12-06) — ที่มา: เคส L2 ใน research/batch/cases.synthetic ───
test("skeleton tier: sara u/i that OCR dropped still matches", () => {
  // "ได้รับพัสดุ" → "ได้รับพัสด" (สระ ุ หาย) — normalize ตัดเฉพาะวรรณยุกต์ จึงไม่พอ
  assert.deepEqual(detectAttestations(["ได้รับพัสดตามใจศ่๑๑ี"]), ["inspection-stamp"]);
  assert.equal(classifyDocument("สำเนาบตรประจำตวประชาชนผรับเงน", DOC_TYPES), "id-card-copy");
});

test("stamp read as a short garbled line still counts, a long sentence does not", () => {
  // ตราจริงของเจ้าของโครงการ: OCR อ่าน "แล้ว" เป็น "มล้อ" (receipt002)
  assert.deepEqual(detectAttestations(["ร้านค้า\nจ่ายมล้อ"]), ["paid-stamp"]);
  assert.deepEqual(detectAttestations(["ข้าพเจ้าขอรับรองว่าได้จ่ายเงินไปจริงทุกประการ"]), [],
    "ประโยคยาวที่มีคำว่าจ่ายไม่ใช่ตราประทับ");
  assert.deepEqual(detectAttestations(["ค่าใช้จ่าย"]), [], "คำสั้นที่ไม่ใช่ตราก็ต้องไม่นับ");
});

test("form codes are never matched fuzzily — one wrong digit is a different document", () => {
  const types = {
    "travel-approval-vj3": { documentName: "แบบขออนุมัติเดินทางไปปฏิบัติงานวิจัย (วจ.3)", formCode: "วจ.3" },
    "travel-report-vj4": { documentName: "แบบรายงานการเดินทางไปปฏิบัติงาน (วจ.4)", formCode: "วจ.4" },
  };
  assert.equal(classifyDocument("วจ.4 เลขที่ 1/2569", types), "travel-report-vj4");
  assert.equal(classifyDocument("วจ.3 เลขที่ 1/2569", types), "travel-approval-vj3");
  assert.equal(classifyDocument("วจ.7 เลขที่ 1/2569", types), null, "รหัสที่ไม่มีในระบบต้องไม่ถูกเดาเป็นรหัสใกล้เคียง");
});

test("an exact match always beats a fuzzy one, so vj1 and vj6 stay apart", () => {
  const types = {
    "voucher-vj1": { documentName: "ใบสำคัญรับเงิน (วจ.1)", formCode: "วจ.1" },
    "honorarium-voucher-vj6": { documentName: "ใบสำคัญรับเงิน สำหรับบุคคลภายนอก (วจ.6)", formCode: "วจ.6" },
  };
  assert.equal(classifyDocument("ใบสำคัญรับเงิน สำหรับบุคคลภายนอก", types), "honorarium-voucher-vj6");
  assert.equal(classifyDocument("ใบสำคัญรับเงิน (วจ.1)", types), "voucher-vj1");
});
