// ─────────────────────────────────────────────────────────────
// js/document-classifier.js — เดาว่าไฟล์ที่แนบมาแต่ละไฟล์ "เป็นเอกสารอะไร" จากข้อความ OCR
// (documentTypes ใน Firestore เช่น ใบเสร็จรับเงิน/วจ.1/วจ.3/สำเนาบัตรประชาชน ฯลฯ) เพื่อเช็คความครบของ
// evidenceChain แบบอัตโนมัติ (ไม่ต้องให้ผู้วิจัยติ๊ก checklist เอง — ดู CLAUDE.md
// "AI receipt reading agent (Level 2)" ส่วนที่เพิ่มหลังจากนั้น)
// เป็น heuristic จับคำสำคัญ (ชื่อเอกสาร/รหัสแบบฟอร์มที่พิมพ์อยู่บนเอกสารจริง) ไม่ใช่ document
// classification model จริง
// ใช้ได้ทั้งเบราว์เซอร์ (window.DocumentClassifier) และ Node (require) เพื่อให้ batch runner (Stage B)
// เรียกซ้ำได้โดยไม่ต้องเปิดเบราว์เซอร์
// ─────────────────────────────────────────────────────────────
(function (root, factory) {
  var api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.DocumentClassifier = api;
})(typeof self !== "undefined" ? self : this, function () {
  // คำสำคัญของเอกสารชนิดหนึ่ง: รหัสแบบฟอร์ม (วจ.1 ฯลฯ) + แต่ละส่วนของชื่อเอกสาร (ตัด "(...)" ออก
  // เพราะมักเป็นหมายเหตุ ไม่ใช่ข้อความที่พิมพ์บนเอกสารจริงเป๊ะๆ)
  // คืนเป็น { text, isFormCode } เพราะรหัสแบบฟอร์มห้ามเทียบแบบยืดหยุ่น (ดู matchKeyword)
  function keywordEntries(docType) {
    var entries = [];
    if (docType.formCode && docType.formCode !== "-") entries.push({ text: docType.formCode, isFormCode: true });
    (docType.documentName || "").split("/").forEach(function (part) {
      part = part.replace(/\s*\([^)]*\)\s*/g, "").trim();
      if (part) entries.push({ text: part, isFormCode: false });
    });
    return entries;
  }
  function keywordsFor(docType) {
    return keywordEntries(docType).map(function (e) { return e.text; });
  }

  // OpenThai OCR มักทำวรรณยุกต์/การันต์หาย ("ที่" → "ที") และเว้นวรรคไม่ตรง — เทียบโดยตัดทั้งสองอย่างออกทั้งสองฝั่ง
  function normalize(s) {
    return String(s || "").replace(/[่-์]/g, "").replace(/\s+/g, "");
  }

  // ─── การเทียบแบบทนความผิดพลาดของ OCR (2026-12-06) ───
  // ชุดเคสสังเคราะห์ระดับ 2 (research/batch/cases.synthetic) ชี้ว่าความผิดพลาดทั้งหมดที่ทำให้ระบบตัดสินผิด
  // เกิดที่ขั้นนี้ ไม่ใช่ที่ rule engine — normalize ข้างบนตัดเฉพาะวรรณยุกต์ (U+0E48–U+0E4C)
  // ไม่ได้ตัด "สระล่าง/สระบน" (ุ ู ิ ี ั ึ ื) ซึ่ง OCR ทำหายบ่อยพอกัน เช่น "ได้รับพัสดุ" → "ได้รับพัสด"
  // จึงเทียบเป็น 3 ชั้น ชั้นที่แน่นอนกว่าชนะเสมอ:
  //   ชั้น 1 exact    — normalize แล้วหาตรงๆ (เหมือนเดิมทุกประการ ไม่มีอะไรเปลี่ยน)
  //   ชั้น 2 skeleton — เทียบเฉพาะพยัญชนะ/ตัวเลข ทนสระและวรรณยุกต์หายทั้งหมด
  //   ชั้น 3 fuzzy    — edit distance บน skeleton ทนตัวอักษรเพี้ยนไม่กี่ตัว เฉพาะคำสำคัญที่ยาวพอ
  var TIER_EXACT = 3, TIER_SKELETON = 2, TIER_FUZZY = 1;

  // โครงพยัญชนะ: เก็บเฉพาะพยัญชนะไทย ตัวเลขอารบิกและตัวอักษรละติน (วิธีเดียวกับ consonantSkeleton
  // ใน llm-verdict.js) — เก็บตัวเลขไว้ด้วยเพื่อให้รหัสแบบฟอร์มยังแยก วจ.1 ออกจาก วจ.6 ได้
  function consonantSkeleton(s) {
    return String(s || "").toLowerCase().replace(/[^ก-ฮa-z0-9]/g, "");
  }

  // ชั้น 3 ใช้กับคำสำคัญที่มีพยัญชนะตั้งแต่เท่านี้ขึ้นไปเท่านั้น คำสั้นกว่านี้ยอมให้ผิดแม้ตัวเดียวก็มั่วเกินไป
  var FUZZY_MIN_LEN = 6;
  function maxDistFor(sk) { return sk.length >= 10 ? 2 : 1; }

  // ระยะแก้ไขต่ำสุดระหว่าง pattern กับ "ส่วนใดส่วนหนึ่ง" ของ text — คืน -1 ถ้าเกิน maxDist
  function editDistanceWithin(text, pattern, maxDist) {
    var n = text.length, m = pattern.length;
    if (!m || !n) return -1;
    var prev = new Array(n + 1), cur = new Array(n + 1), i, j, tmp;
    for (j = 0; j <= n; j++) prev[j] = 0; // ส่วนที่เทียบจะเริ่มตรงไหนก็ได้
    for (i = 1; i <= m; i++) {
      cur[0] = i;
      var best = cur[0];
      for (j = 1; j <= n; j++) {
        var cost = pattern.charAt(i - 1) === text.charAt(j - 1) ? 0 : 1;
        cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + cost);
        if (cur[j] < best) best = cur[j];
      }
      if (best > maxDist) return -1; // ค่าต่ำสุดของแถวไม่มีทางลดลงอีก ตัดทิ้งได้เลย
      tmp = prev; prev = cur; cur = tmp;
    }
    var min = Infinity;
    for (j = 0; j <= n; j++) if (prev[j] < min) min = prev[j];
    return min <= maxDist ? min : -1;
  }

  // ระยะแก้ไขระหว่างสองข้อความเต็มๆ (ไม่ใช่ส่วนย่อย)
  function editDistance(a, b) {
    var m = a.length, n = b.length, i, j;
    if (!m) return n;
    if (!n) return m;
    var prev = new Array(n + 1), cur = new Array(n + 1), tmp;
    for (j = 0; j <= n; j++) prev[j] = j;
    for (i = 1; i <= m; i++) {
      cur[0] = i;
      for (j = 1; j <= n; j++) {
        var cost = a.charAt(i - 1) === b.charAt(j - 1) ? 0 : 1;
        cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + cost);
      }
      tmp = prev; prev = cur; cur = tmp;
    }
    return prev[n];
  }

  // เทียบคำสำคัญหนึ่งคำกับข้อความที่เตรียมไว้แล้ว — คืน { tier, len } ที่ดีที่สุด หรือ null
  // maxOffset: จำกัดตำแหน่งที่พบ (ใช้กับ "บรรทัดหัวเอกสาร") — null = พบที่ไหนก็ได้
  function matchKeyword(ctx, entry, maxOffset) {
    var k = normalize(entry.text);
    var ks = consonantSkeleton(entry.text);
    var idx;
    if (k) {
      idx = ctx.norm.indexOf(k);
      if (idx !== -1 && (maxOffset == null || idx <= maxOffset)) return { tier: TIER_EXACT, len: k.length };
    }
    if (ks) {
      idx = ctx.sk.indexOf(ks);
      if (idx !== -1 && (maxOffset == null || idx <= maxOffset)) return { tier: TIER_SKELETON, len: ks.length };
    }
    // รหัสแบบฟอร์มไม่เข้าชั้น 3: ผิดตัวเดียว "วจ.1" กลายเป็น "วจ.4" ซึ่งเป็นคนละเอกสาร
    if (entry.isFormCode || ks.length < FUZZY_MIN_LEN) return null;
    var dist = maxDistFor(ks);
    var hay = maxOffset == null ? ctx.sk : ctx.sk.slice(0, maxOffset + ks.length + dist);
    if (editDistanceWithin(hay, ks, dist) !== -1) return { tier: TIER_FUZZY, len: ks.length };
    return null;
  }

  // เลือกชนิดเอกสารที่เทียบได้ดีที่สุด: ชั้นที่แน่นอนกว่าชนะก่อน ถ้าชั้นเท่ากันคำที่ยาวกว่าชนะ
  // (ยาวกว่า = เจาะจงกว่า เช่น "ใบสำคัญรับเงินสำหรับบุคคลภายนอก" ชนะ "ใบสำคัญรับเงิน")
  function bestType(ctx, documentTypesById, maxOffset) {
    var best = null, bestTier = 0, bestLen = 0;
    Object.keys(documentTypesById || {}).forEach(function (id) {
      keywordEntries(documentTypesById[id]).forEach(function (entry) {
        var m = matchKeyword(ctx, entry, maxOffset);
        if (!m) return;
        if (m.tier > bestTier || (m.tier === bestTier && m.len > bestLen)) {
          best = id; bestTier = m.tier; bestLen = m.len;
        }
      });
    });
    return best;
  }

  // documentTypesById: { id: { documentName, formCode, ... } } — คืน documentTypeId ที่เทียบได้ดีที่สุด
  // กับข้อความ OCR ทั้งก้อน หรือ null ถ้าไม่เจอเลย
  function classifyDocument(ocrText, documentTypesById) {
    return bestType({ norm: normalize(ocrText), sk: consonantSkeleton(ocrText) }, documentTypesById, null);
  }

  // ─── ไฟล์เดียวหลายเอกสาร (2026-11-29) ───
  // PDF หนึ่งไฟล์มักรวมหลายเอกสาร (เช่น วจ.1 สองใบ + สำเนาบัตรประชาชน) — classifyDocument ให้ได้แค่ประเภทเดียว
  // จึงหา "บรรทัดหัวเอกสาร": บรรทัดที่คำสำคัญของเอกสารชนิดหนึ่งอยู่ใกล้ต้นบรรทัด (ไม่เกิน 12 ตัวอักษรหลังตัดวงเล็บ/
  // เครื่องหมายนำหน้า) — คำที่อยู่กลางประโยค เช่น "...ไม่สามารถออกใบเสร็จรับเงินได้" ไม่นับเป็นหัวเอกสาร
  var HEADING_MAX_OFFSET = 12;
  function headingType(line, documentTypesById) {
    var stripped = String(line || "").replace(/^[(\[\-–•*:.\s]+/, "");
    return bestType({ norm: normalize(stripped), sk: consonantSkeleton(stripped) }, documentTypesById, HEADING_MAX_OFFSET);
  }

  // คืนรายชื่อ documentTypeId ทุกชนิดที่มีหัวเอกสารอยู่ในข้อความ (เรียงตามลำดับที่พบ ไม่ซ้ำ)
  // ไม่พบหัวเอกสารเลย → ใช้ classifyDocument ทั้งข้อความแบบเดิม ([] ถ้าเดาไม่ได้)
  function classifyDocuments(ocrText, documentTypesById) {
    var found = [];
    String(ocrText || "").split(/\r?\n/).forEach(function (line) {
      var id = headingType(line, documentTypesById);
      if (id && found.indexOf(id) === -1) found.push(id);
    });
    if (found.length) return found;
    var one = classifyDocument(ocrText, documentTypesById);
    return one ? [one] : [];
  }

  // attestations (สิ่งที่ต้องมี "บนตัวเอกสาร" เช่นตราประทับ) — จับคำสำคัญที่ปรากฏบนตราประทับจริง
  // ไม่ใช่ข้อความอธิบายเต็มประโยคใน data.js (ซึ่งยาวเกินจะไปปรากฏบนเอกสารตรงๆ)
  // ข้อความบนตรายางแต่ละแบบ (พบคำใดคำหนึ่งก็นับ) — "ได้รับพัสดุ" มาจากตราตรวจรับที่ใช้จริงในเอกสารของ
  // เจ้าของโครงการ ("ได้รับพัสดุตามใบส่งของเรียบร้อยแล้ว", 2026-11-25)
  var ATTESTATION_KEYWORDS = {
    "paid-stamp": ["จ่ายแล้ว"],
    "inspection-stamp": ["ตรวจรับพัสดุ", "ได้รับพัสดุ"],
  };

  // ─── ตราประทับที่ OCR อ่านเพี้ยน ───
  // "จ่ายแล้ว" มีพยัญชนะแค่ 4 ตัว สั้นเกินกว่าจะค้นแบบยืดหยุ่นกลางข้อความได้โดยไม่มั่ว แต่ตราประทับมีสมบัติ
  // ที่ประโยคธรรมดาไม่มี คือ "เป็นบรรทัดสั้นๆ ที่ตั้งอยู่ลำพัง" จึงเทียบทั้งบรรทัดกับทั้งคำสำคัญ และบังคับว่า
  // ความยาวต้องใกล้เคียงกัน — ทำให้ยอมให้ผิดได้มากขึ้นโดยไม่ไปโดนประโยคยาวที่บังเอิญมีคำว่า "จ่าย"
  // (เช่น "ขอรับรองว่าได้จ่ายเงินจริง" ซึ่งไม่ใช่ตราประทับ)
  var STAMP_MAX_DISTANCE = 2;
  var STAMP_MIN_RATIO = 0.6, STAMP_MAX_RATIO = 1.8;
  function stampLineMatch(text, ks) {
    if (!ks) return false;
    var tol = Math.min(STAMP_MAX_DISTANCE, Math.ceil(ks.length / 3));
    return String(text || "").split(/\r?\n/).some(function (line) {
      var ls = consonantSkeleton(line);
      if (!ls) return false;
      if (ls.length < ks.length * STAMP_MIN_RATIO || ls.length > ks.length * STAMP_MAX_RATIO) return false;
      return editDistance(ls, ks) <= tol;
    });
  }

  function stampInText(text, keyword) {
    var k = normalize(keyword), ks = consonantSkeleton(keyword);
    var norm = normalize(text), sk = consonantSkeleton(text);
    if (k && norm.indexOf(k) !== -1) return true;                                   // ชั้น 1
    if (ks && sk.indexOf(ks) !== -1) return true;                                   // ชั้น 2
    if (ks.length >= FUZZY_MIN_LEN && editDistanceWithin(sk, ks, maxDistFor(ks)) !== -1) return true; // ชั้น 3
    return stampLineMatch(text, ks);                                                // ชั้น 3 สำหรับคำสั้น
  }

  // ocrTexts: [ข้อความ OCR ของแต่ละไฟล์ที่แนบ] — คืนรายชื่อ attestationId ที่พบคำสำคัญในไฟล์ใดไฟล์หนึ่ง
  function detectAttestations(ocrTexts) {
    var found = [];
    var texts = (ocrTexts || []).map(function (t) { return String(t || ""); });
    Object.keys(ATTESTATION_KEYWORDS).forEach(function (id) {
      var hit = ATTESTATION_KEYWORDS[id].some(function (kw) {
        return texts.some(function (t) { return stampInText(t, kw); });
      });
      if (hit) found.push(id);
    });
    return found;
  }

  return {
    keywordsFor: keywordsFor, normalize: normalize, consonantSkeleton: consonantSkeleton,
    classifyDocument: classifyDocument, classifyDocuments: classifyDocuments, headingType: headingType,
    detectAttestations: detectAttestations, stampInText: stampInText,
  };
});
