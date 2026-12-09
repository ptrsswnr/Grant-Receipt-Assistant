// ─────────────────────────────────────────────────────────────
// js/ocr-router.js — เลือก OCR ให้เหมาะกับแต่ละหน้า (2026-12-09, ตัดสินใจร่วมกับเจ้าของโครงการ)
//
// OpenThai อ่านเร็วแต่อ่านลายมือไม่ออก ส่วน Typhoon อ่านลายมือได้แต่ช้า (CPU ~2–3 นาที/หน้า) จึงทำแบบนี้:
//   1) OpenThai อ่านทุกหน้าก่อน
//   2) จำแนกประเภทเอกสารของแต่ละหน้าจากข้อความ OpenThai (js/document-classifier.js ตัวเดียวกับตอนตรวจ)
//   3) ส่ง Typhoon อ่านซ้ำเมื่อ
//      - เป็นแบบฟอร์มที่มักกรอกด้วยลายมือ (HANDWRITTEN_TYPE_IDS: ใบสำคัญรับเงิน/ใบรับรอง วจ.1/2/5/6,
//        ใบลงเวลา วจ.7/8, รายชื่อผู้เข้าร่วม) — หน้าพิมพ์ที่กรอกมือนับเป็นลายมือ
//      - บอกประเภทไม่ได้ (หัวเอกสารอาจเขียนมือ หรือเป็นหน้าต่อ)
//      - เป็นใบเสร็จ/ใบกำกับภาษี (FIELD_CHECK_TYPE_IDS) แต่หายอดเงินหรือวันที่ไม่เจอ (ร้านเล็กเขียนมือ)
//      เอกสารเดินทาง (วจ.3/4) ใบลา ฯลฯ ใช้ผล OpenThai (เจ้าของโครงการไม่ได้เลือกกลุ่มนี้)
//   4) หน้าที่ Typhoon อ่านซ้ำ ใช้ข้อความของ Typhoon แทน แต่เก็บประเภทเอกสารจากรอบ OpenThai ไว้เป็น
//      documentTypeHints (Typhoon เคยอ่านหัว "(วจ.1" พลาด) — receipt-pipeline รวมเข้ากับผลจำแนกตอนตรวจ
//   5) บันทึกทุกหน้าว่าใช้ OCR ตัวไหนเพราะอะไร (routing) ไว้วัดผลงานวิจัย
//   6) Typhoon ใช้ไม่ได้แต่มีหน้าที่ต้องอ่านลายมือ → หยุด (error code TYPHOON_UNAVAILABLE) ไม่บันทึกผลที่ไม่ครบ
//
// server ที่เปิดแบบ --engine openthai/typhoon (บังคับเครื่องเดียว) หรือรุ่นเก่า → อ่านครั้งเดียวแบบเดิม ไม่แยกส่ง
// routePage() ไม่มี I/O (ทดสอบใน Node ได้) — read() เรียก OcrClient ที่ส่งเข้ามา
// ─────────────────────────────────────────────────────────────
(function (root, factory) {
  var api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.OcrRouter = api;
})(typeof self !== "undefined" ? self : this, function () {
  var VERSION = "1.0.0";

  var HANDWRITTEN_TYPE_IDS = [
    "voucher-vj1", "payment-cert-vj2", "receipt-return-vj5", "honorarium-voucher-vj6",
    "timesheet-fulltime-vj7", "timesheet-parttime-vj8", "attendee-signin-sheet",
  ];
  var FIELD_CHECK_TYPE_IDS = ["tax-invoice-full", "tax-invoice-abbreviated"];

  var REASON_LABELS = {
    "handwritten-form": "แบบฟอร์มที่มักกรอกด้วยลายมือ",
    "unknown-type": "บอกประเภทเอกสารไม่ได้",
    "missing-amount": "หายอดเงินไม่เจอ",
    "missing-date": "หาวันที่ไม่เจอ",
    "missing-amount-date": "หายอดเงินและวันที่ไม่เจอ",
    "printed": "เอกสารพิมพ์",
  };

  function textOf(lines) {
    return (lines || []).map(function (l) { return typeof l === "string" ? l : (l && l.text) || ""; }).join("\n");
  }

  // หน้า 1 หน้า (บรรทัดจาก OpenThai) → { engine: "openthai"|"typhoon", reason, documentTypeIds }
  function routePage(lines, documentTypesById, deps) {
    var text = textOf(lines);
    var ids = text.trim() ? deps.DocumentClassifier.classifyDocuments(text, documentTypesById || {}) : [];
    if (!ids.length) return { engine: "typhoon", reason: "unknown-type", documentTypeIds: [] };
    if (ids.some(function (id) { return HANDWRITTEN_TYPE_IDS.indexOf(id) !== -1; })) {
      return { engine: "typhoon", reason: "handwritten-form", documentTypeIds: ids };
    }
    if (ids.some(function (id) { return FIELD_CHECK_TYPE_IDS.indexOf(id) !== -1; })) {
      var f = deps.OcrClient.extractFields({ lines: lines, text: text });
      var noAmount = !(f.amount > 0), noDate = !f.date;
      if (noAmount || noDate) {
        return { engine: "typhoon", reason: noAmount && noDate ? "missing-amount-date" : (noAmount ? "missing-amount" : "missing-date"), documentTypeIds: ids };
      }
    }
    return { engine: "openthai", reason: "printed", documentTypeIds: ids };
  }

  function pagesOfResult(result) {
    return result.pages && result.pages.length
      ? result.pages.map(function (p, i) { return { page: p.page || i + 1, lines: p.lines || [], text: p.text, lowConfidence: p.lowConfidence || [] }; })
      : [{ page: 1, lines: result.lines || [], text: result.text, lowConfidence: result.lowConfidence || [] }];
  }

  // ผล OpenThai + ผล Typhoon ของหน้าที่ส่งไป → ผลรวมรูปแบบเดียวกับ OcrClient.read() เพิ่ม routing/documentTypeHints
  function mergeResults(openthai, typhoon, decisions, names) {
    var typhoonPages = typhoon ? pagesOfResult(typhoon) : [];
    var byPage = {};
    typhoonPages.forEach(function (p) { byPage[p.page] = p; });
    var isImage = !(openthai.pages && openthai.pages.length);
    if (isImage && typhoonPages.length) byPage[1] = typhoonPages[0];
    var pages = pagesOfResult(openthai).map(function (p, i) {
      var d = decisions[i];
      var t = d.engine === "typhoon" ? byPage[p.page] : null;
      var used = t || p;
      return { page: p.page, text: textOf(used.lines), lines: used.lines, lowConfidence: t ? [] : p.lowConfidence, engine: t ? "typhoon" : "openthai" };
    });
    var lines = [].concat.apply([], pages.map(function (p) { return p.lines; }));
    var hints = [];
    decisions.forEach(function (d) { d.documentTypeIds.forEach(function (id) { if (hints.indexOf(id) === -1) hints.push(id); }); });
    var usedTyphoon = pages.some(function (p) { return p.engine === "typhoon"; });
    var out = {
      engine: usedTyphoon ? "auto: " + names.openthai + " + " + names.typhoon : names.openthai,
      text: pages.map(function (p) { return p.text; }).join("\n"),
      lines: lines,
      lowConfidence: [].concat.apply([], pages.map(function (p) { return p.lowConfidence; })),
      routing: pages.map(function (p, i) { return { page: p.page, engine: p.engine, reason: decisions[i].reason, documentTypeIds: decisions[i].documentTypeIds }; }),
      documentTypeHints: hints,
      ocrRouterVersion: VERSION,
      seconds: (openthai.seconds || 0) + ((typhoon && typhoon.seconds) || 0),
    };
    if (!isImage) out.pages = pages.map(function (p) { return { page: p.page, text: p.text, lines: p.lines, lowConfidence: p.lowConfidence }; });
    return out;
  }

  function typhoonUnavailableError(pages) {
    var err = new Error("มีหน้าที่ต้องอ่านลายมือ (หน้า " + pages.join(", ") + ") แต่ Typhoon ยังใช้ไม่ได้ — เปิดโปรแกรม Ollama แล้วลองใหม่ (เปิด research/ocr/server.py แบบปกติ ไม่ใส่ --engine openthai)");
    err.code = "TYPHOON_UNAVAILABLE";
    return err;
  }

  // อ่านไฟล์ 1 ไฟล์แบบแยกส่ง — deps: { OcrClient, DocumentClassifier }, opts: { documentTypesById, onProgress(msg) }
  async function read(file, deps, opts) {
    opts = opts || {};
    var progress = opts.onProgress || function () {};
    var status = await deps.OcrClient.health();
    if (!status || status.mode !== "auto") return deps.OcrClient.read(file);
    var openthai = await deps.OcrClient.read(file, { engine: "openthai" });
    var pages = pagesOfResult(openthai);
    var decisions = pages.map(function (p) { return routePage(p.lines, opts.documentTypesById, deps); });
    var need = pages.filter(function (p, i) { return decisions[i].engine === "typhoon"; }).map(function (p) { return p.page; });
    var names = { openthai: (status.engines && status.engines.openthai) || "OpenThai", typhoon: (status.engines && status.engines.typhoon) || "Typhoon" };
    if (!need.length) return mergeResults(openthai, null, decisions, names);
    var fresh = await deps.OcrClient.health();
    if (!fresh || !fresh.typhoonReady) throw typhoonUnavailableError(need);
    var isPdf = !!(openthai.pages && openthai.pages.length);
    // ส่งทีละหน้า: คำขอเดียวหลายหน้าอาจนานเกิน 5 นาที ซึ่ง fetch ของ Node ตัดทิ้ง (เจอจริง 2026-12-09)
    var typhoon = { seconds: 0, pages: [] };
    var batches = isPdf ? need.map(function (n) { return [n]; }) : [null];
    for (var b = 0; b < batches.length; b++) {
      progress("อ่านลายมือด้วย Typhoon หน้า " + (isPdf ? batches[b][0] : 1) + " (" + (b + 1) + "/" + batches.length + ") — ประมาณ 2–3 นาทีต่อหน้าบนเครื่องที่ไม่มีการ์ดจอ");
      var part;
      try {
        part = await deps.OcrClient.read(file, { engine: "typhoon", pages: batches[b] });
      } catch (err) {
        if (/OCR error 502/.test(err.message)) throw typhoonUnavailableError(need);
        throw err;
      }
      typhoon.seconds += part.seconds || 0;
      typhoon.pages = typhoon.pages.concat(part.pages && part.pages.length ? part.pages : [{ page: 1, lines: part.lines || [] }]);
    }
    return mergeResults(openthai, typhoon, decisions, names);
  }

  function describeRouting(routing) {
    return (routing || []).filter(function (r) { return r.engine === "typhoon"; }).map(function (r) {
      return "หน้า " + r.page + " (" + (REASON_LABELS[r.reason] || r.reason) + ")";
    });
  }

  return {
    VERSION: VERSION, HANDWRITTEN_TYPE_IDS: HANDWRITTEN_TYPE_IDS, FIELD_CHECK_TYPE_IDS: FIELD_CHECK_TYPE_IDS, REASON_LABELS: REASON_LABELS,
    routePage: routePage, mergeResults: mergeResults, read: read, describeRouting: describeRouting,
  };
});
