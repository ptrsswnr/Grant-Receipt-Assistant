// ทดสอบ app/js/test-mode.js — ข้อมูลแต่งขึ้นทั้งหมด
const test = require("node:test");
const assert = require("node:assert/strict");
const TestMode = require("../app/js/test-mode.js");
const RuleEngine = require("../app/js/rule-engine.js");
const PiiMask = require("../app/js/pii-mask.js");

const WEB = "การทดลองที่1";

test("buyer/project lines are rewritten to the web project and the fake researcher; other lines stay", () => {
  const lines = [
    "ใบเสร็จรับเงิน/ใบกำกับภาษี",
    "ชื่อลูกค้า: การประยุกต์ใช้ปัญญาประดิษฐ์และการวิเคราะห์ฯ โดย อ.วรวิทย์ ทดสอบ",
    "โครงการวิจัย การประยุกต์ใช้ปัญญาประดิษฐ์และ  (OCR ไม่มั่นใจ 80%)",
    "ชำระโดย เงินสด",
    "(อ.วรวิทย์ ทดสอบ) หัวหน้าโครงการ",
    "รวมเงินทั้งสิ้น 1,500.00",
  ];
  const r = TestMode.rewriteLines(lines, WEB);
  assert.equal(r.count, 2);
  assert.equal(r.lines[0], lines[0]);
  assert.equal(r.lines[1], "ชื่อลูกค้า: " + WEB + " โดย ผศ.ดร.วิจัย หวังวิเคราะห์");
  assert.equal(r.lines[2], "โครงการวิจัย " + WEB);
  assert.equal(r.lines[3], lines[3]);
  assert.equal(r.lines[4], lines[4]);
  assert.equal(r.lines[5], lines[5]);
  // หลังแทน ตัวตรวจชื่อโครงการเห็นว่าตรง
  const res = RuleEngine.projectNameCandidates(r.lines.join("\n"));
  assert.ok(res.length >= 1);
  assert.ok(res.every((c) => RuleEngine.projectNameMatches(c.name, WEB)));
});

test("applyToOcrResult keeps line objects, works per page, and counts replacements", () => {
  const out = TestMode.applyToOcrResult({ lines: [], pages: [
    { lines: [{ text: "ใบเสร็จ", confidence: 0.9 }] },
    { lines: [{ text: "โครงการ การศึกษาพฤติกรรมผู้บริโภค โดย นายสมมุติ ทดสอบดี", confidence: 0.8, box: { x: 1 } }] },
  ] }, WEB);
  assert.equal(out.testSubstitutionCount, 1);
  assert.deepEqual(out.pages[1].lines[0], { text: "โครงการ " + WEB + " โดย ผศ.ดร.วิจัย หวังวิเคราะห์", confidence: 0.8, box: { x: 1 } });
  assert.equal(out.lines.length, 2);
});

test("after masking, the fake researcher becomes a person label like any other name", () => {
  const masked = PiiMask.maskText(TestMode.applyToText("ชื่อลูกค้า: โครงการการศึกษาพฤติกรรมผู้บริโภค โดย อ.วรวิทย์ ทดสอบ", WEB).text, PiiMask.createSession());
  assert.equal(masked, "ชื่อลูกค้า: โครงการ " + WEB + " โดย ผศ.ดร.[บุคคล-A]");
});

test("test mode is only for local hosts", () => {
  assert.equal(TestMode.isLocalHost({ hostname: "localhost" }), true);
  assert.equal(TestMode.isLocalHost({ hostname: "127.0.0.1" }), true);
  assert.equal(TestMode.isLocalHost({ hostname: "grant-receipt-assistant.web.app" }), false);
});
