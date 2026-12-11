// Run: node --test tests/llm-verdict.test.js
const test = require("node:test");
const assert = require("node:assert/strict");
const { rulesAsText, buildPrompt, evaluateWithLlm, PROMPT_VERSION } = require("../app/js/llm-verdict.js");

const RULE_SET = {
  ruleItems: [
    { id: "ruleitem001", categoryName: "ค่าวัสดุ", rateType: "เพดานตามจริง", rateAmount: 5000, unit: null, note: "อ้างอิงคู่มือฯ" },
  ],
  evidenceChains: {
    "chain-purchase": {
      chainName: "ชุดเอกสารจัดซื้อ",
      steps: [{ required: true, documentTypeIds: ["tax-invoice-full", "tax-invoice-abbreviated"] }],
      conditionalSteps: [{ when: { field: "amount", op: ">", value: 100000 }, addStep: { documentTypeIds: ["procurement-committee-cert"] } }],
      attestations: [{ id: "paid-stamp", text: "ประทับตรา \"จ่ายแล้ว\" แล้ว" }],
    },
  },
};
const DOC_NAMES = { "tax-invoice-full": "ใบเสร็จรับเงิน/ใบกำกับภาษีเต็มรูปแบบ", "tax-invoice-abbreviated": "ใบกำกับภาษีอย่างย่อ", "procurement-committee-cert": "ใบตรวจรับพัสดุ" };

test("rulesAsText numbers every rule item with its real Firestore id as the reference code", () => {
  const text = rulesAsText(RULE_SET, DOC_NAMES);
  assert.match(text, /\[ruleitem001\] ค่าวัสดุ/);
  assert.match(text, /\[chain-purchase\]/);
  assert.match(text, /ใบเสร็จรับเงิน\/ใบกำกับภาษีเต็มรูปแบบ หรือ ใบกำกับภาษีอย่างย่อ/);
});

test("buildPrompt embeds OCR text, category/amount and demands JSON-only pass/fail", () => {
  const prompt = buildPrompt("ร้านตัวอย่าง 4,500 บาท", RULE_SET, DOC_NAMES, { category: "ค่าวัสดุ", amount: 4500 });
  assert.match(prompt, /ร้านตัวอย่าง 4,500 บาท/);
  assert.match(prompt, /ค่าวัสดุ/);
  assert.match(prompt, /"verdict"/);
  assert.match(prompt, /pass.*fail|fail.*pass/);
});

test("buildPrompt includes the project's estimate as raw data (line codes, totals, spent, remaining)", () => {
  const estimate = [{ id: "line001", group: "หมวดค่าวัสดุ", itemName: "ค่าวัสดุสำนักงาน", multiplierText: "", total: 10000, spentBefore: 2000 }];
  const prompt = buildPrompt("x", RULE_SET, DOC_NAMES, { category: "ค่าวัสดุ", amount: 100, estimate });
  assert.match(prompt, /\[line001\] หมวดค่าวัสดุ \/ ค่าวัสดุสำนักงาน: ตั้งไว้ 10,000 บาท, เบิกไปแล้ว 2,000 บาท, คงเหลือ 8,000 บาท/);
  assert.match(prompt, /ขออนุมัติ/);
  assert.match(buildPrompt("x", RULE_SET, DOC_NAMES, {}), /ประมาณการของโครงการ: \(ไม่มีข้อมูล\)/);
});

test("evaluateWithLlm parses a valid pass/fail response and tags it with the prompt version", async () => {
  const fakeAiClient = {
    chat: async () => JSON.stringify({ verdict: "fail", issues: [{ type: "amount", description: "เกินเพดาน" }], rule_refs: ["ruleitem001"], recommendation: "ลดยอดเบิกหรือแนบเอกสารเพิ่ม" }),
    extractJson: (text) => JSON.parse(text),
    modelName: () => "test-model",
  };
  const result = await evaluateWithLlm("ร้านตัวอย่าง 6,000 บาท", RULE_SET, DOC_NAMES, { category: "ค่าวัสดุ", amount: 6000 }, { aiClient: fakeAiClient });
  assert.equal(result.verdict, "fail");
  assert.equal(result.rule_refs[0], "ruleitem001");
  assert.equal(result.promptVersion, PROMPT_VERSION);
  assert.equal(result.error, null);
});

test("evaluateWithLlm never throws — a bad response or a thrown error becomes a reported error instead", async () => {
  const badJson = { chat: async () => "not json at all", extractJson: () => { throw new Error("bad json"); }, modelName: () => "test-model" };
  const r1 = await evaluateWithLlm("x", RULE_SET, DOC_NAMES, {}, { aiClient: badJson });
  assert.equal(r1.verdict, null);
  assert.match(r1.error, /bad json/);

  const wrongVerdict = { chat: async () => JSON.stringify({ verdict: "maybe" }), extractJson: (t) => JSON.parse(t), modelName: () => "m" };
  const r2 = await evaluateWithLlm("x", RULE_SET, DOC_NAMES, {}, { aiClient: wrongVerdict });
  assert.equal(r2.verdict, null);
  assert.match(r2.error, /pass\/fail/);

  const throws = { chat: async () => { throw new Error("network down"); }, extractJson: (t) => JSON.parse(t), modelName: () => "m" };
  const r3 = await evaluateWithLlm("x", RULE_SET, DOC_NAMES, {}, { aiClient: throws });
  assert.equal(r3.verdict, null);
  assert.match(r3.error, /network down/);
});

test("prompt gives precomputed budget numbers per line and asks for a budget_check step", () => {
  const ruleSet = { ruleItems: [
    { id: "ruleitem018", categoryName: "ค่าวัสดุคอมพิวเตอร์", rateType: "เพดานตามจริง", rateAmount: 5000 },
    { id: "ruleitem014", categoryName: "ค่าแท็กซี่ (เดินทางปฏิบัติงาน)", rateType: "เหมาจ่าย", rateAmount: 700, averaging: false },
  ], evidenceChains: {} };
  const estimate = [
    { id: "line010", group: "หมวดวัสดุ", itemName: "ค่าวัสดุสำนักงาน", total: 5000, spentBefore: 0, ruleCategory: "ค่าวัสดุสำนักงาน" },
    { id: "line011", group: "หมวดวัสดุ", itemName: "ค่าวัสดุคอมพิวเตอร์", total: 5000, spentBefore: 4747.66, ruleCategory: "ค่าวัสดุคอมพิวเตอร์" },
    { id: "line020", group: "หมวดค่าใช้สอย", itemName: "ค่าแท็กซี่", total: 700, spentBefore: 0, ruleCategory: "ค่าแท็กซี่ (เดินทางปฏิบัติงาน)" },
  ];
  const prompt = buildPrompt("x", ruleSet, {}, { category: "ค่าวัสดุคอมพิวเตอร์", amount: 5210.28, estimate });
  assert.equal(PROMPT_VERSION, "1.12.0");
  // line011: 4,747.66 + 5,210.28 = 9,957.94 of 5,000 (over the line), group 9,957.94 of 10,000 (within)
  assert.match(prompt, /\[line011\][^\n]*รายการรวมใบนี้ 9,957\.94 บาท จากที่ตั้งไว้ 5,000 บาท \(เกินรายการ 4,957\.94 บาท\)[^\n]*หมวดรวมใบนี้ 9,957\.94 บาท จากที่ตั้งไว้ 10,000 บาท \(ไม่เกินหมวด\), หมวดนี้ถัวได้, รายการนี้ถัวได้/);
  assert.match(prompt, /\[line020\][^\n]*รายการนี้ห้ามถัว/);
  assert.match(prompt, /ข้อ 1 ประมาณการ \(budget_check\)/);
  assert.match(prompt, /"budget_check"/);
  assert.match(prompt, /"averaged"/);
});

test("budget_check in the LLM reply is parsed and cleaned", async () => {
  const reply = { budget_check: { line_id: "line011", line_total_after: "9,957.94", line_budget: 5000, group_total_after: 9957.94, group_budget: 10000, averaging_allowed: true, result: "averaged" },
    verdict: "fail", issues: [], rule_refs: [], recommendation: "แนบรูปถ่ายพัสดุ" };
  const ai = { chat: async () => JSON.stringify(reply), extractJson: (t) => JSON.parse(t), modelName: () => "fake" };
  const r = await evaluateWithLlm("x", { ruleItems: [], evidenceChains: {} }, {}, {}, { aiClient: ai });
  assert.deepEqual(r.budget_check, { line_id: "line011", line_total_after: 9957.94, line_budget: 5000, group_total_after: 9957.94, group_budget: 10000, averaging_allowed: true, result: "averaged" });
  const bad = await evaluateWithLlm("x", { ruleItems: [], evidenceChains: {} }, {}, {}, { aiClient: { ...ai, chat: async () => JSON.stringify({ verdict: "pass", budget_check: { result: "maybe" } }) } });
  assert.equal(bad.budget_check.result, null);
});

test("prompt 1.4.0 is a 4-item checklist and shows each rule's evidence chain", () => {
  const ruleSet = { ruleItems: [{ id: "ruleitem018", categoryName: "ค่าวัสดุคอมพิวเตอร์", rateType: "เพดานตามจริง", rateAmount: 5000, evidenceChainId: "chain-purchase" }], evidenceChains: {} };
  const prompt = buildPrompt("x", ruleSet, {}, { category: "ค่าวัสดุคอมพิวเตอร์", amount: 5210.28, estimate: [] });
  assert.match(prompt, /\[ruleitem018\][^\n]*ชุดเอกสาร \[chain-purchase\]/);
  for (const key of ["budget_check", "cap_check", "documents_check", "attestations_check"]) assert.match(prompt, new RegExp('"' + key + '"'));
  assert.match(prompt, /ข้อ 2 เพดานตามระเบียบ/);
  assert.match(prompt, /ข้อ 4 ตราประทับ/);
});

test("a pass that contradicts the LLM's own failed checklist item becomes fail; the reported verdict is kept", async () => {
  const reply = {
    budget_check: { line_id: "line011", result: "averaged" },
    cap_check: { rule_ref: "ruleitem018", cap: "5,000", unit: null, amount: 5210.28, result: "over" },
    documents_check: { required: ["ใบเสร็จ", "รูปถ่ายพัสดุ"], found: ["ใบเสร็จ"], missing: ["รูปถ่ายพัสดุ"], result: "complete" },
    attestations_check: { required: ["จ่ายแล้ว"], found: ["จ่ายแล้ว"], missing: [], result: "complete" },
    verdict: "pass", issues: [], rule_refs: [], recommendation: "",
  };
  const ai = { chat: async () => JSON.stringify(reply), extractJson: (t) => JSON.parse(t), modelName: () => "fake" };
  const r = await evaluateWithLlm("x", { ruleItems: [], evidenceChains: {} }, {}, {}, { aiClient: ai });
  assert.equal(r.verdict_reported, "pass");
  assert.equal(r.verdict, "fail");
  assert.deepEqual(r.failed_checks, ["cap_check", "documents_check"]);
  assert.equal(r.cap_check.cap, 5000);
  assert.equal(r.documents_check.result, "missing"); // a listed missing document overrides "complete"

  const allOk = { ...reply, cap_check: { result: "within" }, documents_check: { missing: [], result: "complete" } };
  const r2 = await evaluateWithLlm("x", { ruleItems: [], evidenceChains: {} }, {}, {}, { aiClient: { ...ai, chat: async () => JSON.stringify(allOk) } });
  assert.equal(r2.verdict, "pass");
  assert.deepEqual(r2.failed_checks, []);
});

test("record() gives the Firestore shape with every checklist field", () => {
  const { record } = require("../app/js/llm-verdict.js");
  assert.equal(record(null), null);
  const rec = record({ verdict: "fail", issues: [], rule_refs: [], recommendation: "", raw: "{}", model: "m", promptVersion: "1.4.0", durationMs: 1, error: null });
  assert.deepEqual(Object.keys(rec).sort(), ["attestations_check", "attestations_rejected", "budget_check", "cap_check", "documents_check", "durationMs", "error", "failed_checks", "issues", "model", "period_check", "period_rejected", "buyer_tax_check", "buyer_tax_rejected", "cap_rejected", "project_check", "project_rejected", "promptVersion", "raw", "recommendation", "rule_refs", "verdict", "verdict_reported"].sort());
});

test("prompt 1.5 lists only this category's evidence chain and says which amount conditions apply", () => {
  const ruleSet = {
    ruleItems: [{ id: "ruleitem018", categoryName: "ค่าวัสดุคอมพิวเตอร์", rateType: "เพดานตามจริง", rateAmount: 5000, evidenceChainId: "chain-purchase" }],
    evidenceChains: {
      "chain-purchase": { chainName: "ซื้อวัสดุ", steps: [{ required: true, documentTypeIds: ["tax-invoice-full"] }, { required: true, documentTypeIds: ["inspection-photos"] }],
        conditionalSteps: [{ when: { field: "amount", op: ">", value: 100000 }, addStep: { documentTypeIds: ["procurement-committee-cert"] } }],
        attestations: [{ id: "paid-stamp", text: 'ประทับตรา "จ่ายแล้ว"' }] },
      "chain-equipment": { chainName: "ครุภัณฑ์", steps: [{ required: true, documentTypeIds: ["committee-pre-approval"] }] },
    },
  };
  const names = { "tax-invoice-full": "ใบเสร็จ", "inspection-photos": "รูปถ่ายพัสดุ", "procurement-committee-cert": "ใบตรวจรับกรรมการ 3 คน", "committee-pre-approval": "หนังสืออนุมัติ" };
  const small = buildPrompt("x", ruleSet, names, { category: "ค่าวัสดุคอมพิวเตอร์", amount: 4747.66, estimate: [] });
  assert.match(small, /ชุดเอกสารของหมวดนี้ \[chain-purchase\]/);
  assert.doesNotMatch(small, /หนังสืออนุมัติ/);
  assert.match(small, /ไม่ต้องใช้กับใบนี้[^\n]*ใบตรวจรับกรรมการ 3 คน/);
  const big = buildPrompt("x", ruleSet, names, { category: "ค่าวัสดุคอมพิวเตอร์", amount: 150000, estimate: [] });
  assert.match(big, /3\) ใบตรวจรับกรรมการ 3 คน \(บังคับเฉพาะยอดเกิน/);
  assert.match(small, /"quote"/);
  assert.match(small, /ประทับตรา "จ่ายแล้ว" — คำหลัก: "จ่ายแล้ว"/);
});

test("a found stamp whose quote lacks the stamp's keyword is moved to missing (OCR misspellings still count)", async () => {
  const ruleSet = {
    ruleItems: [{ id: "ruleitem018", categoryName: "ค่าวัสดุคอมพิวเตอร์", evidenceChainId: "chain-purchase" }],
    evidenceChains: { "chain-purchase": { steps: [], attestations: [
      { id: "paid-stamp", text: 'เอกสารการจ่ายเงินทุกใบประทับตรา "จ่ายแล้ว" แล้ว' },
      { id: "inspection-stamp", text: 'ใบเสร็จมีตราประทับตรวจรับพัสดุ (เช่น "ตรวจรับพัสดุ" หรือ "ได้รับพัสดุ...เรียบร้อยแล้ว")' },
    ] } },
  };
  const reply = {
    attestations_check: { required: ["จ่ายแล้ว", "ตรวจรับพัสดุ"], missing: [], result: "complete", found: [
      { name: "จ่ายแล้ว", quote: "อิเล็กทรอนิกฉ์(E-TAX) เรียบร้อยแอ้ว as" },
      { name: "ตรวจรับพัสดุ", quote: "ได้รับพัสดตามใบส่งของเรียบร้อยมล้อ" },
    ] },
    verdict: "pass", issues: [],
  };
  const ai = { chat: async () => JSON.stringify(reply), extractJson: (t) => JSON.parse(t), modelName: () => "fake" };
  const r = await evaluateWithLlm("x", ruleSet, {}, { category: "ค่าวัสดุคอมพิวเตอร์", amount: 4747.66 }, { aiClient: ai });
  assert.deepEqual(r.attestations_check.found.map((f) => f.name), ["ตรวจรับพัสดุ"]);
  assert.deepEqual(r.attestations_check.missing, ["จ่ายแล้ว"]);
  assert.equal(r.attestations_check.result, "missing");
  assert.equal(r.attestations_rejected.length, 1);
  assert.equal(r.verdict, "fail");
  assert.equal(r.verdict_reported, "pass");
  assert.ok(r.issues.some((i) => i.type === "missing_stamp" && /จ่ายแล้ว/.test(i.description) && !/E-TAX/.test(i.description)));
  assert.match(r.attestations_rejected[0].quote, /E-TAX/);

  const real = { ...reply, attestations_check: { ...reply.attestations_check, found: [{ name: "จ่ายแล้ว", quote: "จายแลว 12/11/68" }] } };
  const r2 = await evaluateWithLlm("x", ruleSet, {}, { category: "ค่าวัสดุคอมพิวเตอร์" }, { aiClient: { ...ai, chat: async () => JSON.stringify(real) } });
  assert.equal(r2.attestations_rejected.length, 0);

  // 1.9.4: a short stamp line OCR misread ("แล้ว" -> "มล้อ") is accepted with the same rule the rule engine uses
  const misread = { ...reply, attestations_check: { ...reply.attestations_check, found: [{ name: "จ่ายแล้ว", quote: "จ่ายมล้อ" }] } };
  const r3 = await evaluateWithLlm("x", ruleSet, {}, { category: "ค่าวัสดุคอมพิวเตอร์" }, { aiClient: { ...ai, chat: async () => JSON.stringify(misread) } });
  assert.equal(r3.attestations_rejected.length, 0);
});

test("prompt 1.6 gives the project name and receipt date, and project_check mismatch makes the verdict fail", async () => {
  const { buildPrompt, evaluateWithLlm } = require("../app/js/llm-verdict.js");
  const ruleSet = {
    ruleItems: [{ id: "ruleitem019", categoryName: "ค่าวัสดุสำนักงาน", rateType: "ตามข้อเสนอโครงการ", evidenceChainId: "chain-purchase" }],
    evidenceChains: { "chain-purchase": { steps: [{ required: true, documentTypeIds: ["tax-invoice-full"] }],
      conditionalSteps: [{ when: { field: "date", op: ">=", value: "2026-04-22" }, addStep: { documentTypeIds: ["inspection-photos"] } }], attestations: [] } },
  };
  const names = { "tax-invoice-full": "ใบเสร็จ", "inspection-photos": "รูปถ่ายพัสดุ" };
  const old = buildPrompt("x", ruleSet, names, { category: "ค่าวัสดุสำนักงาน", amount: 100, date: "2025-12-01", projectName: "โครงการ ก", estimate: [] });
  assert.match(old, /ไม่ต้องใช้กับใบนี้[^\n]*รูปถ่ายพัสดุ[^\n]*ตั้งแต่ 22 เม\.ย\. 2569[^\n]*ใบนี้ลงวันที่ 2025-12-01/);
  assert.match(old, /- ชื่อโครงการ: โครงการ ก/);
  assert.match(old, /project_check/);
  const recent = buildPrompt("x", ruleSet, names, { category: "ค่าวัสดุสำนักงาน", amount: 100, date: "2026-05-01", estimate: [] });
  assert.match(recent, /2\) รูปถ่ายพัสดุ \(บังคับเฉพาะใบเสร็จลงวันที่ตั้งแต่ 22 เม\.ย\. 2569/);

  const reply = JSON.stringify({ verdict: "pass", issues: [], rule_refs: [], recommendation: "",
    documents_check: { required: [], found: [], missing: [], result: "complete" },
    project_check: { quote: "โครงการ ข โดย นาย ค", result: "mismatch" } });
  const aiClient = { chat: async () => reply, extractJson: (t) => JSON.parse(t), modelName: () => "m" };
  const r = await evaluateWithLlm("x", ruleSet, names, { category: "ค่าวัสดุสำนักงาน", amount: 100, projectName: "โครงการ ก" }, { aiClient });
  assert.equal(r.verdict, "fail");
  assert.equal(r.verdict_reported, "pass");
  assert.deepEqual(r.failed_checks, ["project_check"]);
  assert.deepEqual(r.project_check, { quote: "โครงการ ข โดย นาย ค", result: "mismatch" });
});

test("a project_check 'match' whose own quote names another project becomes mismatch (1.6.1 guard)", async () => {
  const { evaluateWithLlm } = require("../app/js/llm-verdict.js");
  const ruleSet = { ruleItems: [{ id: "ruleitem019", categoryName: "ค่าวัสดุสำนักงาน", evidenceChainId: null }], evidenceChains: {} };
  const reply = (quote) => JSON.stringify({ verdict: "pass", issues: [], rule_refs: [], recommendation: "", project_check: { quote, result: "match" } });
  const run = (quote, projectName) => evaluateWithLlm("x", ruleSet, {}, { category: "ค่าวัสดุสำนักงาน", amount: 100, projectName },
    { aiClient: { chat: async () => reply(quote), extractJson: (t) => JSON.parse(t), modelName: () => "m" } });
  const bad = await run("การประยุกต์ใช้ปัญญาประดิษฐ์และการวิเคราะห์ฯ โดย นาย ก", "โครงการทดสอบจริงๆ");
  assert.equal(bad.verdict, "fail");
  assert.equal(bad.project_check.result, "mismatch");
  assert.deepEqual(bad.project_rejected, { quote: "การประยุกต์ใช้ปัญญาประดิษฐ์และการวิเคราะห์ฯ โดย นาย ก", result: "match" });
  assert.ok(bad.issues.some((i) => i.type === "project_check"));
  const ok = await run("โครงการ AI เกษตร โดย นาย ก", "พัฒนาโมเดล AI เพื่อการเกษตร");
  assert.equal(ok.verdict, "pass");
  assert.equal(ok.project_rejected, null);
});

test("contract period: prompt states it, 'outside' fails, and a 'within' whose own date is outside becomes outside (1.7.0)", async () => {
  const { evaluateWithLlm, buildPrompt } = require("../app/js/llm-verdict.js");
  const ruleSet = { ruleItems: [{ id: "ruleitem019", categoryName: "ค่าวัสดุสำนักงาน", evidenceChainId: null }], evidenceChains: {} };
  const contract = { start: "2025-10-01", end: "2026-09-30" };
  const prompt = buildPrompt("x", ruleSet, {}, { category: "ค่าวัสดุสำนักงาน", amount: 100, date: "2026-01-05", contract, estimate: [] });
  assert.match(prompt, /- ระยะเวลาสัญญา: 2025-10-01 ถึง 2026-09-30/);
  assert.match(prompt, /period_check/);
  assert.match(buildPrompt("x", ruleSet, {}, { estimate: [] }), /- ระยะเวลาสัญญา: \(โครงการยังไม่ได้กรอก\)/);

  const run = (period, c) => evaluateWithLlm("x", ruleSet, {}, { category: "ค่าวัสดุสำนักงาน", amount: 100, contract: c },
    { aiClient: { chat: async () => JSON.stringify({ verdict: "pass", issues: [], rule_refs: [], recommendation: "", period_check: period }), extractJson: (t) => JSON.parse(t), modelName: () => "m" } });
  const outside = await run({ receipt_date: "2026-11-01", result: "outside" }, contract);
  assert.equal(outside.verdict, "fail");
  assert.deepEqual(outside.failed_checks, ["period_check"]);
  const lied = await run({ receipt_date: "2026-11-01", result: "within" }, contract);
  assert.equal(lied.verdict, "fail");
  assert.equal(lied.period_check.result, "outside");
  assert.deepEqual(lied.period_rejected, { receipt_date: "2026-11-01", result: "within" });
  assert.ok(lied.issues.some((i) => i.type === "period_check"));
  const ok = await run({ receipt_date: "2026-09-30", result: "within" }, contract);
  assert.equal(ok.verdict, "pass");
  assert.equal(ok.period_rejected, null);
  const unknown = await run({ receipt_date: null, result: "unknown" }, null);
  assert.equal(unknown.verdict, "pass");
});

test("the prompt states the extended contract end and the guard uses it", async () => {
  const { evaluateWithLlm, buildPrompt } = require("../app/js/llm-verdict.js");
  const RuleEngine = require("../app/js/rule-engine.js");
  const ruleSet = { ruleItems: [{ id: "ruleitem019", categoryName: "ค่าวัสดุสำนักงาน", evidenceChainId: null }], evidenceChains: {} };
  const contract = RuleEngine.contractOf({ contractStartDate: "2025-10-01", contractEndDate: "2026-09-30", contractExtensions: [{ endDate: "2027-03-31" }] });
  assert.match(buildPrompt("x", ruleSet, {}, { contract, estimate: [] }), /- ระยะเวลาสัญญา: 2025-10-01 ถึง 2027-03-31 \(ขยายเวลาแล้ว 1 ครั้ง จากเดิมสิ้นสุด 2026-09-30\)/);
  const r = await evaluateWithLlm("x", ruleSet, {}, { category: "ค่าวัสดุสำนักงาน", amount: 100, contract },
    { aiClient: { chat: async () => JSON.stringify({ verdict: "pass", issues: [], rule_refs: [], recommendation: "", period_check: { receipt_date: "2027-01-10", result: "within" } }), extractJson: (t) => JSON.parse(t), modelName: () => "m" } });
  assert.equal(r.verdict, "pass");
  assert.equal(r.period_rejected, null);
});

test("prompt 1.8.0 explains the privacy tokens in the masked OCR text", () => {
  const PiiMask = require("../app/js/pii-mask.js");
  const prompt = buildPrompt("ลงชื่อ นาย[บุคคล-A]", RULE_SET, DOC_NAMES, {});
  assert.ok(prompt.includes(PiiMask.PROMPT_NOTE));
});

test("buyer tax ID (1.9.0): not_found fails, and a 'match' whose quote lacks the university's number becomes not_found", async () => {
  const { evaluateWithLlm, buildPrompt } = require("../app/js/llm-verdict.js");
  const ruleSet = { ruleItems: [{ id: "ruleitem019", categoryName: "ค่าวัสดุสำนักงาน", evidenceChainId: null }], evidenceChains: {} };
  const prompt = buildPrompt("x", ruleSet, {}, { estimate: [] });
  assert.match(prompt, /buyer_tax_check/);
  assert.match(prompt, /0994000209983/);
  const run = (check) => evaluateWithLlm("x", ruleSet, {}, { category: "ค่าวัสดุสำนักงาน", amount: 100 },
    { aiClient: { chat: async () => JSON.stringify({ verdict: "pass", issues: [], rule_refs: [], recommendation: "", buyer_tax_check: check }), extractJson: (t) => JSON.parse(t), modelName: () => "m" } });
  const missing = await run({ quote: null, result: "not_found" });
  assert.equal(missing.verdict, "fail");
  assert.deepEqual(missing.failed_checks, ["buyer_tax_check"]);
  const lied = await run({ quote: "เลขประจำตัวผู้เสียภาษี [เลขประจำตัว 13 หลัก]", result: "match" });
  assert.equal(lied.verdict, "fail");
  assert.equal(lied.buyer_tax_check.result, "not_found");
  assert.deepEqual(lied.buyer_tax_rejected, { quote: "เลขประจำตัวผู้เสียภาษี [เลขประจำตัว 13 หลัก]", result: "match" });
  assert.ok(lied.issues.some((i) => i.type === "buyer_tax_check"));
  // OCR อ่านเพี้ยน 1 หลักยังนับว่าตรง
  const close = await run({ quote: "Tax ID 0994000209988", result: "match" });
  assert.equal(close.verdict, "pass");
  assert.equal(close.buyer_tax_rejected, null);
  assert.equal((await run({ quote: null, result: "not_applicable" })).verdict, "pass");
  const LlmVerdict = require("../app/js/llm-verdict.js");
  assert.equal(LlmVerdict.record(lied).buyer_tax_check.result, "not_found");
});

test("cap 'over' against a per-person cap the model itself named becomes not_applicable (1.9.2)", async () => {
  const { evaluateWithLlm } = require("../app/js/llm-verdict.js");
  const ruleSet = { ruleItems: [{ id: "ruleitem003", categoryName: "ค่าตอบแทนอาสาสมัคร/ผู้ให้ข้อมูล", evidenceChainId: null }], evidenceChains: {} };
  const run = (cap) => evaluateWithLlm("x", ruleSet, {}, { category: "ค่าตอบแทนอาสาสมัคร/ผู้ให้ข้อมูล", amount: 200 },
    { aiClient: { chat: async () => JSON.stringify({ verdict: "fail", issues: [], rule_refs: [], recommendation: "", cap_check: cap }), extractJson: (t) => JSON.parse(t), modelName: () => "m" } });
  const perPerson = await run({ rule_ref: "[ruleitem003]", cap: 100, unit: "บาท ต่อ คน/ครั้ง", amount: 200, result: "over" });
  assert.equal(perPerson.cap_check.result, "not_applicable");
  assert.deepEqual(perPerson.cap_rejected, { unit: "บาท ต่อ คน/ครั้ง", cap: 100, amount: 200, result: "over" });
  assert.ok(!perPerson.failed_checks.includes("cap_check"));
  const perTime = await run({ rule_ref: "[x]", cap: 100, unit: null, amount: 200, result: "over" });
  assert.equal(perTime.cap_check.result, "over");
  assert.equal(perTime.cap_rejected, null);
});

test("a 'match' quoting a line that is not a project-name line becomes not_found, not mismatch (1.9.3)", async () => {
  const { evaluateWithLlm } = require("../app/js/llm-verdict.js");
  const ruleSet = { ruleItems: [{ id: "ruleitem019", categoryName: "ค่าวัสดุสำนักงาน", evidenceChainId: null }], evidenceChains: {} };
  const r = await evaluateWithLlm("x", ruleSet, {}, { category: "ค่าวัสดุสำนักงาน", amount: 100, projectName: "การทดลองที่1" },
    { aiClient: { chat: async () => JSON.stringify({ verdict: "pass", issues: [], rule_refs: [], recommendation: "", project_check: { quote: "ที่อยู่ : มหาวิทยาลัยแม่ฟ้าหลวง [ที่อยู่]", result: "match" } }), extractJson: (t) => JSON.parse(t), modelName: () => "m" } });
  assert.equal(r.project_check.result, "not_found");
  assert.equal(r.verdict, "pass");
  assert.ok(!r.issues.some((i) => i.type === "project_check"));
});

test("1.10.0: budget facts give the rate allowance and the prompt shows it; per-unit 'over' backed by it is kept", async () => {
  const RE = require("../app/js/rule-engine.js");
  const { evaluateWithLlm, buildPrompt } = require("../app/js/llm-verdict.js");
  const ruleSet = { ruleItems: [{ id: "r1", categoryName: "ค่าที่พัก (โรงแรม)", rateType: "เพดานตามจริง", rateAmount: 1800, unit: "วัน", averaging: false }], evidenceChains: {} };
  const estimate = [{ id: "line001", group: "หมวดค่าใช้สอย", itemName: "ค่าที่พัก (โรงแรม)", total: 20000, spentBefore: 0, ruleCategory: "ค่าที่พัก (โรงแรม)", quantity: 2 }];
  const f = RE.budgetFacts(estimate, ruleSet, 5000)[0];
  assert.equal(f.rateAllowance, 3600);
  assert.match(buildPrompt("x", ruleSet, {}, { category: "ค่าที่พัก (โรงแรม)", amount: 5000, estimate }), /วงเงินตามอัตราระเบียบ .* = 3,600 บาท \(รายการรวมใบนี้เกินวงเงินตามอัตรา\)/);
  const reply = { budget_check: { line_id: "line001", result: "within" }, cap_check: { cap: 3600, unit: "บาท ต่อ วัน", amount: 5000, result: "over" }, verdict: "fail", issues: [] };
  const ai = { chat: async () => JSON.stringify(reply), extractJson: (t) => JSON.parse(t), modelName: () => "fake" };
  const r = await evaluateWithLlm("x", ruleSet, {}, { category: "ค่าที่พัก (โรงแรม)", amount: 5000, estimate }, { aiClient: ai });
  assert.equal(r.cap_check.result, "over");
  assert.equal(r.cap_rejected, null);
});

test("1.10.0: cap_check 'invalid_amount' fails the verdict even when the model answered pass", async () => {
  const { evaluateWithLlm } = require("../app/js/llm-verdict.js");
  const reply = { cap_check: { amount: 0, result: "invalid_amount" }, verdict: "pass", issues: [] };
  const ai = { chat: async () => JSON.stringify(reply), extractJson: (t) => JSON.parse(t), modelName: () => "fake" };
  const r = await evaluateWithLlm("x", { ruleItems: [], evidenceChains: {} }, {}, { category: "ค่าวัสดุสำนักงาน", amount: 0 }, { aiClient: ai });
  assert.equal(r.cap_check.result, "invalid_amount");
  assert.equal(r.verdict, "fail");
  assert.ok(r.failed_checks.includes("cap_check"));
});

function recordingAiClient(reply) {
  const calls = [];
  return {
    calls,
    chat: async (messages, opts) => { calls.push({ messages, opts }); return reply; },
    extractJson: (text) => JSON.parse(text),
    modelName: () => "fake-model",
  };
}
const PASS_REPLY = '{"verdict":"pass","issues":[],"rule_refs":[],"recommendation":"ไม่มีปัญหา"}';

test("แนบรูปเอกสาร: ส่ง content เป็น text + image, เปิด vision และบอกโมเดลให้อ่านจากรูป", async () => {
  const ai = recordingAiClient(PASS_REPLY);
  const result = await evaluateWithLlm("", RULE_SET, DOC_NAMES, { category: "ค่าวัสดุ", amount: 1000 },
    { aiClient: ai, images: ["data:image/png;base64,AAAB", null] });
  assert.equal(result.verdict, "pass");
  assert.equal(ai.calls[0].opts.vision, true);
  const content = ai.calls[0].messages[0].content;
  assert.equal(content.length, 2, "null ต้องถูกกรองทิ้ง เหลือรูปเดียว");
  assert.equal(content[0].type, "text");
  assert.equal(content[1].type, "image_url");
  assert.equal(content[1].image_url.url, "data:image/png;base64,AAAB");
  assert.match(content[0].text, /มีรูปภาพของเอกสาร/);
});

test("ไม่แนบรูป: content ยังเป็นข้อความล้วน ไม่เปิด vision และไม่มีคำสั่งให้ดูรูป", async () => {
  const ai = recordingAiClient(PASS_REPLY);
  await evaluateWithLlm("ข้อความ OCR", RULE_SET, DOC_NAMES, { category: "ค่าวัสดุ", amount: 1000 }, { aiClient: ai });
  const content = ai.calls[0].messages[0].content;
  assert.equal(typeof content, "string");
  assert.equal(ai.calls[0].opts.vision, false);
  assert.doesNotMatch(content, /มีรูปภาพของเอกสาร/);
});

test("buildPrompt ใส่คำสั่งอ่านจากรูปเฉพาะเมื่อ imagesAttached", () => {
  const withImages = buildPrompt("", RULE_SET, DOC_NAMES, { category: "ค่าวัสดุ", amount: 1000, imagesAttached: true });
  const withoutImages = buildPrompt("", RULE_SET, DOC_NAMES, { category: "ค่าวัสดุ", amount: 1000 });
  assert.match(withImages, /ในช่อง quote ให้ยกข้อความที่เห็นในรูป/);
  assert.doesNotMatch(withoutImages, /ในช่อง quote ให้ยกข้อความที่เห็นในรูป/);
});
