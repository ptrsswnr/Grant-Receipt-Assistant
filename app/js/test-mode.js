// ─────────────────────────────────────────────────────────────
// js/test-mode.js — โหมดทดสอบด้วยเอกสารจริง (เฉพาะ localhost, เจ้าของโครงการ 2026-11-29)
// เอกสารจริงที่ใช้ทดสอบออกในนามโครงการจริงของเจ้าของ ไม่ใช่โครงการทดสอบในเว็บ ระหว่างทดสอบจึง "สมมติ" ว่า
// ชื่อโครงการบนเอกสารคือโครงการในเว็บ และหัวหน้าโครงการเป็นชื่อสมมติ "ผศ.ดร.วิจัย หวังวิเคราะห์"
// ทำโดยแทนข้อความในผล OCR ก่อนปิดข้อมูลส่วนบุคคลและก่อนตรวจ — เฉพาะบรรทัดชื่อผู้ซื้อ/ชื่อโครงการ
// (บรรทัดที่ RuleEngine.projectNameCandidates เลือก) บรรทัดอื่นไม่ถูกแตะ
// ใบที่ต้องการทดสอบชื่อโครงการผิด: ปิดช่องติ๊กโหมดทดสอบในหน้าอัปโหลด แล้วระบบจะใช้ข้อความ OCR ตามจริง
// ใบเสร็จที่ใช้โหมดนี้ถูกบันทึก testSubstitution ไว้ เพื่อแยกออกจากผลการทดลองจริงในงานวิจัยได้
// ไม่มีชื่อจริงของใครในไฟล์นี้ — แทนทั้งบรรทัดโดยไม่ต้องรู้ชื่อเดิม
// ─────────────────────────────────────────────────────────────
(function (root, factory) {
  var api = factory(root);
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.TestMode = api;
})(typeof self !== "undefined" ? self : this, function (root) {
  var FAKE_RESEARCHER = "ผศ.ดร.วิจัย หวังวิเคราะห์";

  function isLocalHost(loc) {
    loc = loc || (root && root.location);
    return !!loc && /^(localhost|127\.0\.0\.1|\[::1\])$/.test(loc.hostname);
  }

  function ruleEngine() {
    if (root && root.RuleEngine) return root.RuleEngine;
    try { return typeof require === "function" ? require("./rule-engine.js") : null; } catch (e) { return null; }
  }

  // บรรทัดชื่อผู้ซื้อ/ชื่อโครงการหนึ่งบรรทัด → "<ป้ายเดิม เช่น ชื่อลูกค้า:> [โครงการ(วิจัย)] <ชื่อโครงการในเว็บ> [โดย <ชื่อสมมติ>]"
  function rewriteLine(text, projectName) {
    var clean = String(text).replace(/\s*\(OCR ไม่มั่นใจ[^)]*\)/g, "");
    var byIdx = clean.search(/\sโดย(\s|$)/);
    var head = byIdx >= 0 ? clean.slice(0, byIdx) : clean;
    var label = "";
    var colon = head.search(/[:：]/);
    if (colon >= 0) { label = head.slice(0, colon + 1) + " "; head = head.slice(colon + 1); }
    var prefix = (head.match(/^\s*\(?\s*((?:ชื่อ\s*)?โครงการ(?:วิจัย)?)/) || [])[1];
    return (label + (prefix ? prefix + " " : "") + projectName + (byIdx >= 0 ? " โดย " + FAKE_RESEARCHER : "")).trim();
  }

  // lines: [{ text, ... }] หรือ [string] — คืนสำเนาที่แทนบรรทัดชื่อโครงการแล้ว และจำนวนบรรทัดที่แทน
  function rewriteLines(lines, projectName) {
    var RE = ruleEngine();
    var count = 0;
    var out = (lines || []).map(function (l) {
      var text = typeof l === "string" ? l : (l && l.text) || "";
      if (!RE || !RE.projectNameCandidates(text).length) return l;
      count++;
      var replaced = rewriteLine(text, projectName);
      if (typeof l === "string") return replaced;
      var copy = {};
      Object.keys(l).forEach(function (k) { copy[k] = l[k]; });
      copy.text = replaced;
      return copy;
    });
    return { lines: out, count: count };
  }

  // ผลจาก OCR server ({ lines, pages? }) → สำเนาที่แทนแล้ว + testSubstitutionCount
  function applyToOcrResult(ocrResult, projectName) {
    var out = {};
    Object.keys(ocrResult || {}).forEach(function (k) { out[k] = ocrResult[k]; });
    var total = 0;
    if (Array.isArray(ocrResult && ocrResult.pages) && ocrResult.pages.length) {
      out.pages = ocrResult.pages.map(function (p) {
        var r = rewriteLines(p.lines || [], projectName);
        total += r.count;
        var page = {};
        Object.keys(p).forEach(function (k) { page[k] = p[k]; });
        page.lines = r.lines;
        return page;
      });
      out.lines = [].concat.apply([], out.pages.map(function (p) { return p.lines; }));
    } else {
      var r = rewriteLines((ocrResult && ocrResult.lines) || [], projectName);
      total = r.count;
      out.lines = r.lines;
    }
    out.testSubstitutionCount = total;
    return out;
  }

  // ข้อความหลายบรรทัด (ข้อความที่บันทึกไว้แล้ว) → { text, count }
  function applyToText(text, projectName) {
    var r = rewriteLines(String(text || "").split("\n"), projectName);
    return { text: r.lines.join("\n"), count: r.count };
  }

  return { FAKE_RESEARCHER: FAKE_RESEARCHER, isLocalHost: isLocalHost, rewriteLine: rewriteLine, rewriteLines: rewriteLines, applyToOcrResult: applyToOcrResult, applyToText: applyToText };
});
