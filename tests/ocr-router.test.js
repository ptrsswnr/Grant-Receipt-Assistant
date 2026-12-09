// Run: node --test tests/ocr-router.test.js
const test = require("node:test");
const assert = require("node:assert/strict");
const OcrRouter = require("../app/js/ocr-router.js");
const DocumentClassifier = require("../app/js/document-classifier.js");
const OcrClient = require("../app/js/ocr-client.js");
const ReceiptPipeline = require("../app/js/receipt-pipeline.js");

const DOC_TYPES = {
  "voucher-vj1": { documentName: "ใบสำคัญรับเงิน (วจ.1)", formCode: "วจ.1" },
  "honorarium-voucher-vj6": { documentName: "ใบสำคัญรับเงิน สำหรับบุคคลภายนอก (วจ.6)", formCode: "วจ.6" },
  "travel-approval-vj3": { documentName: "แบบขออนุมัติเดินทางไปปฏิบัติงานวิจัย (วจ.3)", formCode: "วจ.3" },
  "tax-invoice-full": { documentName: "ใบเสร็จรับเงิน/ใบกำกับภาษีเต็มรูปแบบ", formCode: "-" },
  "attendee-signin-sheet": { documentName: "รายชื่อผู้เข้าร่วมกิจกรรมพร้อมลายมือชื่อ", formCode: "-" },
};
const deps = { DocumentClassifier, OcrClient };
const L = (...texts) => texts.map((text) => ({ text, confidence: 0.99 }));

const PRINTED_INVOICE = L("ใบเสร็จรับเงิน/ใบกำกับภาษีเต็มรูปแบบ", "บริษัท ตัวอย่าง จำกัด", "วันที่ 12/03/2569", "รวมเงินทั้งสิ้น 1,250.00");

test("a hand-filled voucher form goes to Typhoon even though OpenThai read its heading", () => {
  const r = OcrRouter.routePage(L("ใบสำคัญรับเงิน (วจ.1)", "ข้าพเจ้า ............"), DOC_TYPES, deps);
  assert.equal(r.engine, "typhoon");
  assert.equal(r.reason, "handwritten-form");
  assert.deepEqual(r.documentTypeIds, ["voucher-vj1"]);
});

test("an attendee sign-in sheet goes to Typhoon", () => {
  assert.equal(OcrRouter.routePage(L("รายชื่อผู้เข้าร่วมกิจกรรมพร้อมลายมือชื่อ", "1."), DOC_TYPES, deps).engine, "typhoon");
});

test("a page whose type can't be told (or a blank page) goes to Typhoon", () => {
  assert.deepEqual(OcrRouter.routePage(L("กข คง 12"), DOC_TYPES, deps), { engine: "typhoon", reason: "unknown-type", documentTypeIds: [] });
  assert.equal(OcrRouter.routePage([], DOC_TYPES, deps).reason, "unknown-type");
});

test("a printed tax invoice with amount and date stays with OpenThai", () => {
  const r = OcrRouter.routePage(PRINTED_INVOICE, DOC_TYPES, deps);
  assert.equal(r.engine, "openthai");
  assert.equal(r.reason, "printed");
});

test("a receipt without a readable amount or date goes to Typhoon, with the reason", () => {
  const noDate = OcrRouter.routePage(L("ใบเสร็จรับเงิน/ใบกำกับภาษีเต็มรูปแบบ", "รวมเงินทั้งสิ้น 1,250.00"), DOC_TYPES, deps);
  assert.equal(noDate.engine, "typhoon");
  assert.equal(noDate.reason, "missing-date");
  const neither = OcrRouter.routePage(L("ใบเสร็จรับเงิน/ใบกำกับภาษีเต็มรูปแบบ", "ร้านป้าแดง"), DOC_TYPES, deps);
  assert.equal(neither.reason, "missing-amount-date");
});

test("travel forms are not in the handwritten group: OpenThai's text is used", () => {
  assert.equal(OcrRouter.routePage(L("แบบขออนุมัติเดินทางไปปฏิบัติงานวิจัย (วจ.3)"), DOC_TYPES, deps).engine, "openthai");
});

// ─── read(): fake OCR server ───
function fakeClient({ mode = "auto", typhoonReady = true, openthaiPages, typhoonPages, typhoonFails } = {}) {
  const calls = [];
  return {
    calls,
    extractFields: OcrClient.extractFields,
    health: async () => ({ ok: true, mode, engines: { openthai: "OT", typhoon: "TY" }, typhoonReady }),
    read: async (file, opts) => {
      calls.push(opts || null);
      if (!opts || !opts.engine) return { engine: "single", lines: L("x"), text: "x" };
      if (opts.engine === "openthai") return { engine: "OT", seconds: 1, pages: openthaiPages, lines: [].concat(...openthaiPages.map((p) => p.lines)) };
      if (typhoonFails) throw new Error("OCR error 502: ต่อ Ollama ไม่ได้");
      return { engine: "TY", seconds: 100, pages: typhoonPages.filter((p) => opts.pages.includes(p.page)) };
    },
  };
}
const OT_PAGES = [
  { page: 1, lines: PRINTED_INVOICE },
  { page: 2, lines: L("ใบสำคัญรับเงิน (วจ.1)", "จำนวนเงิน ....") },
];
const TY_PAGES = [{ page: 2, lines: [{ text: "ใบสำคัญรับเงิน", box: null }, { text: "วันที่ 5 มีนาคม 2569", box: null }] }];

test("read(): only the hand-filled page is sent to Typhoon, and its text replaces OpenThai's", async () => {
  const client = fakeClient({ openthaiPages: OT_PAGES, typhoonPages: TY_PAGES });
  const progress = [];
  const r = await OcrRouter.read({}, { OcrClient: client, DocumentClassifier }, { documentTypesById: DOC_TYPES, onProgress: (m) => progress.push(m) });
  assert.deepEqual(client.calls, [{ engine: "openthai" }, { engine: "typhoon", pages: [2] }]);
  assert.equal(r.pages[0].lines, PRINTED_INVOICE);
  assert.match(r.pages[1].text, /5 มีนาคม 2569/);
  assert.deepEqual(r.routing.map((p) => [p.page, p.engine, p.reason]), [[1, "openthai", "printed"], [2, "typhoon", "handwritten-form"]]);
  assert.deepEqual(r.documentTypeHints, ["tax-invoice-full", "voucher-vj1"]);
  assert.equal(r.engine, "auto: OT + TY");
  assert.equal(progress.length, 1);
});

test("read(): nothing handwritten → Typhoon is never called", async () => {
  const client = fakeClient({ openthaiPages: [OT_PAGES[0]], typhoonPages: [] });
  const r = await OcrRouter.read({}, { OcrClient: client, DocumentClassifier }, { documentTypesById: DOC_TYPES });
  assert.equal(client.calls.length, 1);
  assert.equal(r.engine, "OT");
});

test("read(): Typhoon not ready but a page needs it → stops with TYPHOON_UNAVAILABLE", async () => {
  const client = fakeClient({ typhoonReady: false, openthaiPages: OT_PAGES, typhoonPages: TY_PAGES });
  await assert.rejects(OcrRouter.read({}, { OcrClient: client, DocumentClassifier }, { documentTypesById: DOC_TYPES }), (err) => err.code === "TYPHOON_UNAVAILABLE" && /หน้า 2/.test(err.message));
  const failing = fakeClient({ openthaiPages: OT_PAGES, typhoonPages: TY_PAGES, typhoonFails: true });
  await assert.rejects(OcrRouter.read({}, { OcrClient: failing, DocumentClassifier }, { documentTypesById: DOC_TYPES }), (err) => err.code === "TYPHOON_UNAVAILABLE");
});

test("read(): a server forced to one engine (or an old one) is read once as before", async () => {
  const client = fakeClient({ mode: "typhoon", openthaiPages: OT_PAGES, typhoonPages: TY_PAGES });
  const r = await OcrRouter.read({}, { OcrClient: client, DocumentClassifier }, { documentTypesById: DOC_TYPES });
  assert.deepEqual(client.calls, [null]);
  assert.equal(r.engine, "single");
});

test("read(): an image (no pages) re-read by Typhoon uses Typhoon's lines", async () => {
  const client = {
    extractFields: OcrClient.extractFields,
    health: async () => ({ ok: true, mode: "auto", engines: { openthai: "OT", typhoon: "TY" }, typhoonReady: true }),
    read: async (file, opts) => opts.engine === "openthai"
      ? { lines: L("ใบสำคัญรับเงิน (วจ.1)"), text: "" }
      : { lines: [{ text: "ใบสำคัญรับเงิน ลายมือ", box: null }], text: "" },
  };
  const r = await OcrRouter.read({}, { OcrClient: client, DocumentClassifier }, { documentTypesById: DOC_TYPES });
  assert.equal(r.pages, undefined);
  assert.equal(r.lines[0].text, "ใบสำคัญรับเงิน ลายมือ");
  assert.equal(r.routing[0].engine, "typhoon");
});

test("classification keeps the OpenThai document type when Typhoon's text lost the heading", () => {
  const f = { fileName: "a.pdf", text: "ข้าพเจ้า นายสมมติ ได้รับเงิน", ocrResult: { routing: [{ page: 1, engine: "typhoon", documentTypeIds: ["voucher-vj1"] }] } };
  const c = ReceiptPipeline.classifyAttachedFiles([f], DOC_TYPES, DocumentClassifier);
  assert.deepEqual(c[0].documentTypeIds, ["voucher-vj1"]);
});

test("hints from pages cut out of this receipt (another receipt in the same file) are not used", () => {
  const f = { ocrResult: { keptPages: [1], routing: [{ page: 1, documentTypeIds: ["tax-invoice-full"] }, { page: 2, documentTypeIds: ["voucher-vj1"] }] } };
  assert.deepEqual(ReceiptPipeline.documentTypeHintsOf(f), ["tax-invoice-full"]);
  assert.deepEqual(ReceiptPipeline.documentTypeHintsOf({ documentTypeHints: ["voucher-vj1"] }), ["voucher-vj1"]);
});
