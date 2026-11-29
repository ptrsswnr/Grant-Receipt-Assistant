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
