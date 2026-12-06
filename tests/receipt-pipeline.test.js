// Run: node --test tests/receipt-pipeline.test.js
const test = require("node:test");
const assert = require("node:assert/strict");
const DocumentClassifier = require("../app/js/document-classifier.js");
const ReceiptPipeline = require("../app/js/receipt-pipeline.js");
const { classifyAttachedFiles, buildEvidence, decideVerdict } = ReceiptPipeline;

const STATUS = { PASS: "ผ่าน", FIX: "ต้องแก้ไข", APPROVAL: "ต้องชี้แจง/ขออนุมัติ", REJECT: "ไม่เข้าเงื่อนไข" };
const DOC_TYPES = { "tax-invoice-full": { documentName: "ใบเสร็จรับเงิน/ใบกำกับภาษีเต็มรูปแบบ", formCode: "-" } };

test("classifyAttachedFiles + buildEvidence wire document-classifier output into rule-engine's evidence shape", () => {
  const ocrByFile = [
    { fileName: "a.jpg", text: "ใบเสร็จรับเงิน/ใบกำกับภาษีเต็มรูปแบบ จ่ายแล้ว" },
    { fileName: "b.jpg", text: "ข้อความที่ไม่เกี่ยวข้อง" },
  ];
  const classification = classifyAttachedFiles(ocrByFile, DOC_TYPES, DocumentClassifier);
  assert.deepEqual(classification, [
    { fileName: "a.jpg", documentTypeId: "tax-invoice-full", documentTypeIds: ["tax-invoice-full"] },
    { fileName: "b.jpg", documentTypeId: null, documentTypeIds: [] },
  ]);
  const evidence = buildEvidence(ocrByFile, classification, DocumentClassifier);
  assert.deepEqual(evidence.documentTypeIds, ["tax-invoice-full"]);
  assert.deepEqual(evidence.attestationIds, ["paid-stamp"]);
});

test("decideVerdict in 'rule' mode always uses the rule-engine result, ignoring any LLM result", () => {
  const ruleCheck = { status: STATUS.FIX, aiExplanation: "เกินเพดาน" };
  const llm = { verdict: "pass", recommendation: "ผ่านนะ", issues: [] };
  const decided = decideVerdict("rule", ruleCheck, llm, STATUS);
  assert.equal(decided.status, STATUS.FIX);
  assert.equal(decided.explanation, "เกินเพดาน");
});

test("decideVerdict in 'llm' mode uses the LLM's pass/fail and its recommendation+issues", () => {
  const ruleCheck = { status: STATUS.PASS, aiExplanation: "ผ่านตามกฎ" };
  const llm = { verdict: "fail", recommendation: "แนบใบกำกับภาษีเพิ่ม", issues: [{ type: "evidence", description: "ขาดใบกำกับภาษี" }] };
  const decided = decideVerdict("llm", ruleCheck, llm, STATUS);
  assert.equal(decided.status, STATUS.FIX);
  assert.match(decided.explanation, /แนบใบกำกับภาษีเพิ่ม/);
  assert.match(decided.explanation, /ขาดใบกำกับภาษี/);
});

test("decideVerdict in 'llm' mode maps a pass verdict to STATUS.PASS", () => {
  const decided = decideVerdict("llm", { status: STATUS.FIX, aiExplanation: "x" }, { verdict: "pass", recommendation: "ไม่มีปัญหา", issues: [] }, STATUS);
  assert.equal(decided.status, STATUS.PASS);
});

test("decideVerdict falls back to the rule-engine result when the LLM call failed or wasn't configured", () => {
  const ruleCheck = { status: STATUS.PASS, aiExplanation: "ผ่านตามกฎ" };
  const decided1 = decideVerdict("llm", ruleCheck, { verdict: null, error: "network down" }, STATUS);
  assert.equal(decided1.status, STATUS.PASS);
  assert.match(decided1.explanation, /network down/);
  assert.match(decided1.explanation, /ผ่านตามกฎ/);

  const decided2 = decideVerdict("llm", ruleCheck, null, STATUS);
  assert.equal(decided2.status, STATUS.PASS);
  assert.match(decided2.explanation, /ไม่ได้ตั้งค่า AI/);
});

test("LLM issue codes become Thai labels, one issue per line", () => {
  const llm = { verdict: "fail", recommendation: "โปรดชี้แจงเหตุผล", issues: [
    { type: "amount_exceeded", description: "ยอดเกินประมาณการ" },
    { type: "missing_attachment", description: "ขาดรูปถ่ายพัสดุ" },
    { type: "something_new_from_llm", description: "อื่นๆ" },
  ] };
  const decided = decideVerdict("llm", { status: STATUS.PASS }, llm, STATUS);
  assert.equal(decided.explanation, "โปรดชี้แจงเหตุผล\n• ยอดเกิน: ยอดเกินประมาณการ\n• ขาดเอกสาร: ขาดรูปถ่ายพัสดุ\n• ข้อสังเกต: อื่นๆ");
  assert.doesNotMatch(decided.explanation, /[a-z]+_[a-z]+/);
});

test("humanizeAdvice rewrites codes and [references] in advice saved before this change", () => {
  const { humanizeAdvice, referenceNames } = require("../app/js/receipt-pipeline.js");
  const names = referenceNames({
    ruleItems: [{ id: "ruleitem019", categoryName: "ค่าวัสดุสำนักงาน" }],
    evidenceChains: [{ id: "chain-purchase", chainName: "ซื้อวัสดุ" }],
  }, [{ id: "line011", itemName: "ค่าวัสดุคอมพิวเตอร์" }]);
  const old = "โปรดชี้แจง — amount_exceeded: เกินยอดใน [line011]; missing_attachment: ขาดเอกสารตาม [chain-purchase] ตาม [ruleitem019] และ [chain-unknown]";
  const out = humanizeAdvice(old, names);
  assert.equal(out, "โปรดชี้แจง — ยอดเกิน: เกินยอดใน รายการ “ค่าวัสดุคอมพิวเตอร์” ในประมาณการ; ขาดเอกสาร: ขาดเอกสารตาม ชุดเอกสาร“ซื้อวัสดุ” ตาม “ค่าวัสดุสำนักงาน” และ ชุดเอกสารที่กำหนด");
  assert.equal(humanizeAdvice("ราคา 1,500 บาท: ผ่าน", names), "ราคา 1,500 บาท: ผ่าน", "Thai text and numbers are left alone");
});

test("checklist item names used as issue types get Thai labels", () => {
  const { issueLabel } = require("../app/js/receipt-pipeline.js");
  assert.equal(issueLabel("cap_check"), "ยอดเกินเพดาน");
  assert.equal(issueLabel("attestations_check"), "ขาดตราประทับ");
  assert.equal(issueLabel("documents_check"), "ขาดเอกสาร");
});

// ─── ฉบับแก้ไขของใบเสร็จเดิม ───
test("isRevisable: only receipts that have not passed", () => {
  assert.equal(ReceiptPipeline.isRevisable("ผ่าน"), false);
  assert.equal(ReceiptPipeline.isRevisable("ต้องแก้ไข"), true);
  assert.equal(ReceiptPipeline.isRevisable("ต้องชี้แจง/ขออนุมัติ"), true);
  assert.equal(ReceiptPipeline.isRevisable("ไม่เข้าเงื่อนไข"), true);
  assert.equal(ReceiptPipeline.isRevisable(undefined), false);
});

test("revisionInputs: append keeps old files first, replace uses only new files", () => {
  const stored = {
    files: [{ fileName: "old.jpg", text: "ใบเสร็จรับเงิน" }],
    classification: [{ fileName: "old.jpg", documentTypeId: "tax-invoice-full" }],
  };
  const ocrNew = [{ fileName: "photo.jpg", text: "รูปพัสดุ" }];
  const clsNew = [{ fileName: "photo.jpg", documentTypeId: "inspection-photos" }];

  const appended = ReceiptPipeline.revisionInputs("append", stored, ocrNew, clsNew);
  assert.deepEqual(appended.ocrByFile.map((f) => f.fileName), ["old.jpg", "photo.jpg"]);
  assert.deepEqual(appended.classification.map((c) => c.documentTypeId), ["tax-invoice-full", "inspection-photos"]);

  const replaced = ReceiptPipeline.revisionInputs("replace", stored, ocrNew, clsNew);
  assert.deepEqual(replaced.ocrByFile.map((f) => f.fileName), ["photo.jpg"]);
  assert.deepEqual(replaced.classification.map((c) => c.documentTypeId), ["inspection-photos"]);
});

test("revisionSnapshot: keeps the old verdict and fields, drops OCR line detail", () => {
  const snap = ReceiptPipeline.revisionSnapshot({
    status: "ต้องแก้ไข", aiExplanation: "ขาดตราจ่ายแล้ว", verdictMode: "llm", budgetLineId: "line003",
    confirmedAmount: 4747.66, confirmedCategory: "ค่าวัสดุคอมพิวเตอร์", confirmedAttestations: ["inspection-stamp"],
    ocrRaw: [{ fileName: "a.jpg", text: "ข้อความ", lines: [{ text: "ข้อความ", confidence: 0.9 }] }],
    uploadedAt: "t0",
  }, "append", 1);
  assert.equal(snap.kind, "revision");
  assert.equal(snap.revision, 1);
  assert.equal(snap.revisionMode, "append");
  assert.equal(snap.status, "ต้องแก้ไข");
  assert.equal(snap.confirmedAmount, 4747.66);
  assert.equal(snap.budgetLineId, "line003");
  assert.deepEqual(snap.ocrRaw, [{ fileName: "a.jpg", text: "ข้อความ" }]);
  assert.equal(snap.checkedAt, "t0");
  assert.equal(snap.llmVerdict, null);
});

test("decideVerdict in 'llm' mode: a fail because the receipt is outside the contract period is ไม่เข้าเงื่อนไข", () => {
  const ruleCheck = { status: STATUS.REJECT, explanation: "x" };
  const outside = decideVerdict("llm", ruleCheck, { verdict: "fail", issues: [], recommendation: "", period_check: { receipt_date: "2026-11-01", result: "outside" } }, STATUS);
  assert.equal(outside.status, STATUS.REJECT);
  const otherFail = decideVerdict("llm", ruleCheck, { verdict: "fail", issues: [], recommendation: "", period_check: { receipt_date: "2026-01-01", result: "within" } }, STATUS);
  assert.equal(otherFail.status, STATUS.FIX);
});

test("decideVerdict drops the model's 'all passed' advice when a guard flipped its pass to fail", () => {
  const decided = decideVerdict("llm", { status: STATUS.FIX }, { verdict: "fail", verdict_reported: "pass", recommendation: "ไม่มีปัญหา ผ่านการตรวจสอบทุกข้อ",
    issues: [{ type: "missing_stamp", description: "ไม่พบตรา \"จ่ายแล้ว\"" }] }, STATUS);
  assert.equal(decided.status, STATUS.FIX);
  assert.doesNotMatch(decided.explanation, /ไม่มีปัญหา/);
  assert.match(decided.explanation, /^ต้องแก้ไขตามรายการด้านล่าง\n• /);
});

test("taxInvoiceText returns only the full tax invoice's text, or null when there is none", () => {
  const RP = require("../app/js/receipt-pipeline.js");
  const files = [{ fileName: "a", text: "ใบเสร็จ A" }, { fileName: "b", text: "บัตร" }, { fileName: "c", text: "ใบเสร็จ C" }];
  const cls = [{ documentTypeId: "tax-invoice-full" }, { documentTypeId: "id-card-copy" }, { documentTypeId: "tax-invoice-full" }];
  assert.equal(RP.taxInvoiceText(files, cls), "ใบเสร็จ A\nใบเสร็จ C");
  assert.equal(RP.taxInvoiceText(files, [{ documentTypeId: "voucher-vj1" }, null, { documentTypeId: null }]), null);
});

test("classifyAttachedFiles keeps every type in a file; evidence is their union (2026-11-29)", () => {
  const RP = require("../app/js/receipt-pipeline.js");
  const DC = require("../app/js/document-classifier.js");
  const types = { "voucher-vj1": { documentName: "ใบสำคัญรับเงิน (วจ.1)", formCode: "วจ.1" }, "id-card-copy": { documentName: "สำเนาบัตรประจำตัวประชาชนผู้รับเงิน", formCode: "-" } };
  const files = [{ fileName: "a.pdf", text: "(วจ.1\nเอกสาร: สำเนาบัตรประจำตัวประชาชนผู้รับเงิน" }];
  const cls = RP.classifyAttachedFiles(files, types, DC);
  assert.deepEqual(cls, [{ fileName: "a.pdf", documentTypeId: "voucher-vj1", documentTypeIds: ["voucher-vj1", "id-card-copy"] }]);
  assert.deepEqual(RP.buildEvidence(files, cls, DC).documentTypeIds, ["voucher-vj1", "id-card-copy"]);
  // ข้อมูลเก่าที่มีแค่ documentTypeId ยังใช้ได้
  assert.deepEqual(RP.buildEvidence(files, [{ documentTypeId: "voucher-vj1" }], DC).documentTypeIds, ["voucher-vj1"]);
});

test("cleanItemSummary strips masked placeholders, trims and caps length", () => {
  const RP = require("../app/js/receipt-pipeline.js");
  assert.strictEqual(RP.cleanItemSummary("  หมึกพิมพ์ HP   2 กล่อง, "), "หมึกพิมพ์ HP 2 กล่อง");
  assert.strictEqual(RP.cleanItemSummary("ค่าตอบแทน [บุคคล-A] 1 คน"), "ค่าตอบแทน 1 คน");
  assert.strictEqual(RP.cleanItemSummary("null"), null);
  assert.strictEqual(RP.cleanItemSummary(""), null);
  assert.strictEqual(RP.cleanItemSummary(undefined), null);
  assert.strictEqual(RP.cleanItemSummary("ก".repeat(100)).length, 80);
});

test("receiptTitle prefers the item summary, falls back to the receipt id", () => {
  const RP = require("../app/js/receipt-pipeline.js");
  assert.strictEqual(RP.receiptTitle({ confirmedItemSummary: "แผ่น CD 1 แพ็ค" }, "receipt001"), "แผ่น CD 1 แพ็ค");
  assert.strictEqual(RP.receiptTitle({}, "receipt002"), "receipt002");
});

test("revisionSnapshot keeps the previous item summary", () => {
  const RP = require("../app/js/receipt-pipeline.js");
  assert.strictEqual(RP.revisionSnapshot({ confirmedItemSummary: "หมึกพิมพ์" }, "replace", 1).confirmedItemSummary, "หมึกพิมพ์");
});
