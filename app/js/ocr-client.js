// ─────────────────────────────────────────────────────────────
// js/ocr-client.js — เรียก OCR ภาษาไทยที่รันในเครื่องผู้ใช้ (research/ocr/server.py, OpenThai 2.0)
// ใบเสร็จไม่ออกจากเครื่อง ถ้าไม่ได้เปิด server ไว้ หน้าเว็บจะข้าม OCR ไปเอง
// extractFields() ดึงยอดเงิน/วันที่/ชื่อร้านจากข้อความ OCR แบบไม่ใช้ AI — ใช้ตอนไม่ได้ตั้งค่า AI
// ใช้ได้ทั้งเบราว์เซอร์ (window.OcrClient) และ Node (require) เพื่อทดสอบ extractFields
// ─────────────────────────────────────────────────────────────
(function (root, factory) {
  var api = factory(root);
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.OcrClient = api;
})(typeof self !== "undefined" ? self : this, function (root) {
  function endpoint() {
    return (root && root.OCR_CONFIG && root.OCR_CONFIG.endpoint) || "http://127.0.0.1:8765";
  }

  var availability = null;
  // ชื่อเครื่องอ่านที่ server รายงาน (OpenThai2.0-OCR-Text หรือ Typhoon-OCR-1.5-3B (Ollama)) — บันทึกไว้กับผลตรวจเพื่องานวิจัย
  var engine = null;
  // เช็คครั้งเดียวต่อการโหลดหน้า รอไม่เกิน 1.5 วินาที เพื่อไม่ให้หน้าเว็บช้าตอนที่ไม่ได้เปิด OCR
  function isAvailable() {
    if (availability) return availability;
    availability = new Promise(function (resolve) {
      var done = false;
      var timer = setTimeout(function () { if (!done) { done = true; resolve(false); } }, 1500);
      fetch(endpoint() + "/health").then(function (r) { return r.ok ? r.json() : null; }).then(function (body) {
        if (body && body.engine) engine = body.engine;
        if (!done) { done = true; clearTimeout(timer); resolve(!!(body && body.ok)); }
      }).catch(function () {
        if (!done) { done = true; clearTimeout(timer); resolve(false); }
      });
    });
    return availability;
  }

  // สถานะล่าสุดของ server (เรียกใหม่ทุกครั้ง ไม่ cache): Ollama อาจเพิ่งเปิดหลังโหลดหน้า
  // { ok, mode: "auto"|"openthai"|"typhoon", engine, engines: { openthai, typhoon }, typhoonReady }
  // server รุ่นก่อน 2026-12-09 ไม่มี mode → ถือเป็นโหมดเครื่องอ่านเดียว
  async function health() {
    try {
      var r = await fetch(endpoint() + "/health");
      if (!r.ok) return null;
      var body = await r.json();
      if (body && body.engine) engine = body.engine;
      if (body && !body.mode) body.mode = "single";
      return body;
    } catch (err) {
      return null;
    }
  }

  // opts.engine: "openthai" | "typhoon" (server โหมด auto เท่านั้นที่ทำตาม), opts.pages: [เลขหน้า] เฉพาะ PDF
  async function read(file, opts) {
    opts = opts || {};
    var query = [];
    if (opts.engine) query.push("engine=" + encodeURIComponent(opts.engine));
    if (opts.pages && opts.pages.length) query.push("pages=" + opts.pages.join(","));
    var response = await fetch(endpoint() + "/ocr" + (query.length ? "?" + query.join("&") : ""), { method: "POST", headers: { "Content-Type": file.type || "application/octet-stream" }, body: file });
    if (!response.ok) {
      var detail = "";
      try { detail = (await response.json()).error || ""; } catch (e) { /* ไม่มีรายละเอียด */ }
      throw new Error("OCR error " + response.status + (detail ? ": " + detail : ""));
    }
    return response.json();
  }

  var AMOUNT_KEYWORDS = /(รวมทั้งสิ้น|ยอดสุทธิ|รวมสุทธิ|ยอดรวม|รวมเงิน|จำนวนเงินรวม|จำนวนเงิน|grand\s*total|net\s*total|total|รวม)/i;
  var NUMBER = /\d{1,3}(?:,\d{3})+(?:\.\d{1,2})?|\d+\.\d{2}|\d+/g;

  function toAmount(s) {
    var n = parseFloat(String(s).replace(/,/g, ""));
    return isFinite(n) ? n : null;
  }

  // ยอดรวมทั้งสิ้นที่จ่ายจริง (รวมภาษีมูลค่าเพิ่มแล้ว) — มาก่อนคำว่า "รวม/total" ทั่วไป
  var GRAND_TOTAL_KEYWORDS = /(รวมเงินทั้งสิ้น|รวมทั้งสิ้น|ยอดเงินสุทธิ|ยอดสุทธิ|รวมสุทธิ|จำนวนเงินรวมทั้งสิ้น|grand\s*total|net\s*total)/i;
  // บรรทัดที่ไม่ใช่ยอดที่จ่ายจริง: มูลค่าก่อนภาษี (Sub total) ภาษีมูลค่าเพิ่ม ส่วนลด เงินทอน
  var NOT_PAID_TOTAL = /(มูลค่าสินค้า|มูลค่า.{0,4}ก่อน|ก่อนภาษี|sub\s*total|ภาษีมูลค่าเพิ่ม|\bvat\b|ส่วนลด|discount|เงินทอน|ทอน)/i;

  function amountsOnLine(lines, i) {
    var nums = (lines[i].match(NUMBER) || []).map(toAmount).filter(function (n) { return n !== null && n > 0; });
    if (!nums.length && lines[i + 1]) nums = (lines[i + 1].match(NUMBER) || []).map(toAmount).filter(function (n) { return n !== null && n > 0; });
    return nums;
  }

  // ยอดเงิน (2026-11-27): ใบกำกับภาษีมีทั้ง "รวมมูลค่าสินค้า / SUB TOTAL" (ก่อนภาษี) และ "รวมเงินทั้งสิ้น" (ที่จ่ายจริง)
  // และ OCR มักวางบรรทัด Sub total ไว้ใต้ยอดรวม เดิมไล่จากล่างขึ้นบนแล้วหยิบบรรทัด "รวม/total" แรกที่เจอ จึงได้ยอดก่อนภาษี
  // ตอนนี้: 1) บรรทัดยอดรวมทั้งสิ้น เลือกค่ามากสุด (ยอดรวมทั้งสิ้น ≥ ยอดอื่นในใบเดียวกัน)
  //         2) บรรทัด "รวม/total" ทั่วไปที่ไม่ใช่ก่อนภาษี/ภาษี/ส่วนลด ไล่จากล่างขึ้นบนเหมือนเดิม
  //         3) ตัวเลขที่มีทศนิยมที่มากที่สุดในใบ
  function findAmount(lines) {
    var grand = [];
    lines.forEach(function (l, i) {
      if (GRAND_TOTAL_KEYWORDS.test(l) && !NOT_PAID_TOTAL.test(l)) grand = grand.concat(amountsOnLine(lines, i).slice(-1));
    });
    if (grand.length) return Math.max.apply(null, grand);
    for (var i = lines.length - 1; i >= 0; i--) {
      if (!AMOUNT_KEYWORDS.test(lines[i]) || NOT_PAID_TOTAL.test(lines[i])) continue;
      var nums = amountsOnLine(lines, i);
      if (nums.length) return nums[nums.length - 1];
    }
    var decimals = [];
    lines.forEach(function (l) {
      (l.match(/\d{1,3}(?:,\d{3})*\.\d{2}/g) || []).forEach(function (m) { decimals.push(toAmount(m)); });
    });
    return decimals.length ? Math.max.apply(null, decimals) : null;
  }

  // ยอดรวมทั้งสิ้นทุกยอดในข้อความ (ไม่ซ้ำ ตามลำดับที่พบ) — ไม่นับยอดก่อนภาษี/ภาษี/ส่วนลด
  function grandTotals(lines) {
    lines = joinSplitSatang(lines.map(function (l) { return typeof l === "string" ? l : (l && l.text) || ""; }));
    var out = [];
    lines.forEach(function (l, i) {
      if (!GRAND_TOTAL_KEYWORDS.test(l) || NOT_PAID_TOTAL.test(l)) return;
      var nums = amountsOnLine(lines, i);
      var v = nums.length ? nums[nums.length - 1] : null;
      if (v !== null && out.indexOf(v) === -1) out.push(v);
    });
    return out;
  }

  // ไฟล์เดียวมีใบเสร็จหลายใบหรือไม่ (2026-11-29: PDF เดียวมีใบกำกับภาษี ฿5,575 และ ฿5,080 ทำให้ฉบับแก้ไขอ่านยอดของอีกใบ)
  // คืน { totals: [ยอดไม่ซ้ำทั้งไฟล์], pages: [{ page, totals }] } — totals มากกว่า 1 ยอด = น่าจะมีหลายใบ
  function receiptTotals(ocrResult) {
    var pages = pagesOf(ocrResult, 1).map(function (p) { return { page: p.page, totals: grandTotals(p.lines) }; });
    var all = [];
    pages.forEach(function (p) { p.totals.forEach(function (t) { if (all.indexOf(t) === -1) all.push(t); }); });
    return { totals: all, pages: pages };
  }

  // ใบเสร็จหลายใบในหน้าเดียวกัน/ข้อความเดียวกัน: แบ่งเป็นช่วงที่บรรทัดหัวใบเสร็จ แล้วเก็บเฉพาะช่วงของยอดที่เลือก
  // ช่วงที่ไม่มียอดรวมเลย (เช่น หัวใบเสร็จหน้าแรก) รวมเข้ากับช่วงถัดไปที่มียอด; ท้ายไฟล์รวมเข้ากับช่วงสุดท้าย
  var RECEIPT_HEADING = /ใบเสร็จรับเงิน|ใบกำกับภาษี|ใบคำคับภา|tax\s*invoice|receipt|ใบสำคัญรับเงิน/i;
  function keepReceiptSegments(lines, amount) {
    var texts = lines.map(function (l) { return typeof l === "string" ? l : (l && l.text) || ""; });
    var starts = [0];
    texts.forEach(function (t, i) { if (i > 0 && t.length < 60 && RECEIPT_HEADING.test(t)) starts.push(i); });
    // หัวบริษัทผู้ขายของใบถัดไปมักอยู่เหนือบรรทัดหัวใบเสร็จ — ถอยจุดแบ่งขึ้นไปที่บรรทัด "บริษัท/ร้าน/หจก ..."
    // (ไม่เกิน 8 บรรทัด และไม่ข้ามบรรทัดยอดรวมของใบก่อนหน้า)
    starts = starts.map(function (s, k) {
      if (k === 0) return s;
      var best = s;
      for (var i = s - 1; i > starts[k - 1] && i >= s - 8; i--) {
        if (grandTotals([texts[i]]).length || GRAND_TOTAL_KEYWORDS.test(texts[i])) break;
        if (/^\s*(บริษัท|ห้างหุ้นส่วน|หจก|บจก|ร้าน)/.test(texts[i])) best = i;
      }
      return best;
    });
    var segs = starts.map(function (s, k) { return { from: s, to: k + 1 < starts.length ? starts[k + 1] : texts.length }; });
    segs.forEach(function (s) { s.totals = grandTotals(texts.slice(s.from, s.to)); });
    var merged = [];
    var pendingFrom = null;
    segs.forEach(function (s) {
      if (!s.totals.length) { if (pendingFrom === null) pendingFrom = s.from; return; }
      merged.push({ from: pendingFrom !== null ? pendingFrom : s.from, to: s.to, totals: s.totals });
      pendingFrom = null;
    });
    if (pendingFrom !== null) {
      if (merged.length) merged[merged.length - 1].to = texts.length;
      else return lines.slice();
    }
    var keep = merged.filter(function (s) { return s.totals.indexOf(amount) !== -1; });
    if (!keep.length) return lines.slice();
    var out = [];
    keep.forEach(function (s) { out = out.concat(lines.slice(s.from, s.to)); });
    return out;
  }

  // เก็บเฉพาะหน้าของใบที่เลือก: ตัดหน้าที่มียอดรวมทั้งสิ้นของใบอื่นออก (หน้าที่ไม่มียอดเลย เช่น รูปถ่าย/เอกสารประกอบ เก็บไว้)
  // หน้าที่มีหลายใบในหน้าเดียว ตัดต่อด้วย keepReceiptSegments
  function keepReceiptPages(ocrResult, amount) {
    var pages = pagesOf(ocrResult, 1);
    var kept = pages.filter(function (p) {
      var t = grandTotals(p.lines);
      return !t.length || t.indexOf(amount) !== -1;
    }).map(function (p) {
      var t = grandTotals(p.lines);
      return t.length > 1 ? { page: p.page, lines: keepReceiptSegments(p.lines, amount) } : p;
    });
    var out = {};
    Object.keys(ocrResult || {}).forEach(function (k) { out[k] = ocrResult[k]; });
    out.pages = kept.map(function (p) { return { page: p.page, lines: p.lines }; });
    out.lines = [].concat.apply([], kept.map(function (p) { return p.lines; }));
    out.keptPages = kept.map(function (p) { return p.page; });
    return out;
  }

  var THAI_MONTHS = ["ม.ค", "ก.พ", "มี.ค", "เม.ย", "พ.ค", "มิ.ย", "ก.ค", "ส.ค", "ก.ย", "ต.ค", "พ.ย", "ธ.ค"];

  // ปี พ.ศ. (เช่น 2569 หรือ 69) แปลงเป็น ค.ศ.; ปี 2 หลักถือเป็น พ.ศ. เพราะใบเสร็จไทยส่วนใหญ่ใช้ พ.ศ.
  function toIsoDate(d, m, y) {
    y = Number(y);
    if (y < 100) y += 2500;
    if (y > 2400) y -= 543;
    if (!(m >= 1 && m <= 12 && d >= 1 && d <= 31)) return "";
    return y + "-" + String(m).padStart(2, "0") + "-" + String(d).padStart(2, "0");
  }

  function findDate(text) {
    var numeric = text.match(/(\d{1,2})\s*[\/.-]\s*(\d{1,2})\s*[\/.-]\s*(\d{2,4})/);
    if (numeric) return toIsoDate(Number(numeric[1]), Number(numeric[2]), numeric[3]);
    var thai = text.match(/(\d{1,2})\s*(ม\.ค|ก\.พ|มี\.ค|เม\.ย|พ\.ค|มิ\.ย|ก\.ค|ส\.ค|ก\.ย|ต\.ค|พ\.ย|ธ\.ค)\.?\s*(\d{2,4})/);
    if (thai) return toIsoDate(Number(thai[1]), THAI_MONTHS.indexOf(thai[2]) + 1, thai[3]);
    return "";
  }

  // ชื่อร้าน: บรรทัดแรกที่มีตัวอักษรจริง ไม่ใช่หัวเอกสาร ("ใบเสร็จรับเงิน", "ใบกำกับภาษี") และไม่ใช่ตัวเลขล้วน
  function findVendor(lines) {
    for (var i = 0; i < Math.min(lines.length, 6); i++) {
      var l = lines[i].trim();
      if (l.length < 3 || /^[\d\s.,:\/-]+$/.test(l)) continue;
      if (/ใบเสร็จ|ใบกำกับ|receipt|invoice|สำเนา|ต้นฉบับ|เลขที่|วันที่|tax\s*id|เลขประจำตัว/i.test(l)) continue;
      return l;
    }
    return "";
  }

  // OCR แยกบาทกับสตางค์เป็นคนละบรรทัด ("100" แล้ว "00") — รวมกลับเป็น "100.00" ก่อนหายอด (2026-11-29)
  function joinSplitSatang(lines) {
    var out = [];
    for (var i = 0; i < lines.length; i++) {
      var cur = String(lines[i]).trim();
      var next = i + 1 < lines.length ? String(lines[i + 1]).trim() : "";
      if (/^\d{1,3}(?:,\d{3})*$|^\d+$/.test(cur) && /^\d{2}$/.test(next)) { out.push(cur + "." + next); i++; continue; }
      out.push(lines[i]);
    }
    return out;
  }

  function extractFields(ocrResult) {
    var lines = joinSplitSatang((ocrResult.lines || []).map(function (l) { return typeof l === "string" ? l : l.text; }));
    var text = ocrResult.text || lines.join("\n");
    return { amount: findAmount(lines), date: findDate(text), vendorName: findVendor(lines) };
  }

  // ข้อความ OCR พร้อมบอกบรรทัดที่ไม่มั่นใจ ใช้แนบไปกับรูปให้ AI ช่วยอ่าน
  function textForAi(ocrResult) {
    return (ocrResult.lines || []).map(function (l) {
      return l.text + (l.confidence < 0.9 ? "  (OCR ไม่มั่นใจ " + Math.round(l.confidence * 100) + "%)" : "");
    }).join("\n");
  }

  // ข้อความที่ส่งให้ AI พร้อมตัวคั่นหน้า (2026-12-07): ไฟล์หลายหน้าใส่ "--- หน้า N ---" ก่อนแต่ละหน้า
  // ระบบใส่เองจากผล OCR (server อ่านทีละหน้าอยู่แล้ว) ผู้ใช้ไม่ต้องทำอะไร — ให้คำแนะนำบอกได้ว่าต้องแก้หน้าไหน
  // เลขหน้าเป็นเลขหน้าจริงของไฟล์ แม้หลังตัดหน้าของใบเสร็จอื่นออก (keepReceiptPages เก็บ page เดิมไว้)
  function textWithPages(ocrResult) {
    var pages = (ocrResult && ocrResult.pages) || [];
    if (pages.length < 2) return textForAi(ocrResult || {});
    return pages.map(function (p, i) {
      return "--- หน้า " + (p.page || i + 1) + " ---\n" + textForAi({ lines: p.lines || [] });
    }).join("\n");
  }

  // ผล OCR → รายหน้า [{ page, text, lines }] — PDF ได้ทุกหน้าจาก server (ฟิลด์ pages), รูปภาพเป็น 1 หน้า
  // text ของแต่ละหน้าบอกบรรทัดที่ OCR ไม่มั่นใจไว้ด้วย (textForAi) เหมือนข้อความที่ส่งให้ AI ในการอัปโหลดใบเดียว
  function pagesOf(ocrResult, firstPage) {
    var start = firstPage || 1;
    var pages = ocrResult.pages || [{ lines: ocrResult.lines || [] }];
    return pages.map(function (p, i) {
      var lines = p.lines || [];
      return { page: start + i, text: textForAi({ lines: lines }), lines: lines };
    });
  }

  function engineName() { return engine; }

  return { endpoint: endpoint, isAvailable: isAvailable, health: health, engineName: engineName, read: read, extractFields: extractFields, textForAi: textForAi, textWithPages: textWithPages, pagesOf: pagesOf,
    grandTotals: grandTotals, receiptTotals: receiptTotals, keepReceiptPages: keepReceiptPages, keepReceiptSegments: keepReceiptSegments };
});
