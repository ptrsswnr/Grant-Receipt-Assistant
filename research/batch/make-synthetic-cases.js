#!/usr/bin/env node
// ─────────────────────────────────────────────────────────────
// research/batch/make-synthetic-cases.js — สร้างชุดเคสสังเคราะห์ลง research/batch/cases.synthetic/
//
// ทำไมต้องมี: ระหว่างรอการอนุมัติจริยธรรมการวิจัย (EC) ยังแตะเอกสารจริงไม่ได้ แต่ต้องทดสอบระบบต่อได้
// เคสที่สร้างจากไฟล์นี้ "ไม่มีข้อมูลของบุคคลจริงแม้แต่รายการเดียว" ชื่อ/เลขบัตร/ร้านค้า/โครงการ แต่งขึ้นทั้งหมด
//
// สองระดับ (ดูเหตุผลใน README):
//   L1  ข้อความ OCR สะอาด            — ทดสอบว่า "ตรรกะถูก" (ประมาณการ เพดาน ถัวเฉลี่ย ระยะเวลา เอกสารครบ)
//   L2  ข้อความ OCR จงใจให้เพี้ยน     — ทดสอบว่า "ทนข้อมูลจริง" โดยลอกรูปแบบความผิดพลาดที่พบจริง
//                                      จาก research/prompt-log.md (ไม่ได้แต่งรูปแบบความผิดพลาดขึ้นเอง)
//
// ข้อจำกัดที่ต้องระบุในวิทยานิพนธ์: เคสเหล่านี้บอกได้แค่ว่าระบบทำงานถูกตามที่ออกแบบ
// **รายงานเป็นความแม่นยำของระบบไม่ได้** เพราะไม่ได้สะท้อนการกระจายตัวของความผิดพลาดจริง
//
// รัน:  node research/batch/make-synthetic-cases.js
// แล้ว: node research/batch/run-batch.js research/batch/cases.synthetic --verdict-mode rule
// ─────────────────────────────────────────────────────────────

const fs = require("fs");
const path = require("path");

const OUT_DIR = path.join(__dirname, "cases.synthetic");

// ─── ค่าคงที่ของชุดเคส (แต่งขึ้นทั้งหมด ยกเว้นเลขภาษีมหาวิทยาลัยซึ่งเป็นเลขสาธารณะที่ระเบียบบังคับให้ตรวจ) ───
const UNIVERSITY_TAX_ID = "0994000209983";
const PROJECT_NAME = "โครงการวิจัยการพัฒนาระบบตรวจสอบเอกสารสังเคราะห์";
const PROJECT_HEAD = "ผศ.ดร.สมมติ ทดสอบระบบ";
const CONTRACT_START = "2025-10-01";
const CONTRACT_END = "2026-09-30";
const DEFAULT_DATE = "2026-05-10"; // หลัง 2026-04-22 → ชุดซื้อ/ครุภัณฑ์ต้องมีรูปถ่ายพัสดุ
const FAKE_ID13 = "1234567890123"; // เลขสมมติ — pii-mask จะปิดให้เป็น [เลขประจำตัว 13 หลัก]

const VENDORS = {
  stationery: "ร้านเครื่องเขียนสมมติ จำกัด",
  computer: "บริษัท คอมพิวเตอร์สมมติ จำกัด",
  hotel: "โรงแรมสมมติรีสอร์ท",
  airline: "สายการบินสมมติแอร์",
  fuel: "สถานีบริการน้ำมันสมมติ",
  catering: "ร้านอาหารสมมติ",
  lab: "ศูนย์เครื่องมือวิทยาศาสตร์สมมติ",
  print: "ร้านถ่ายเอกสารสมมติ",
  utility: "การไฟฟ้าสมมติ",
  equipment: "บริษัท ครุภัณฑ์สมมติ จำกัด",
  software: "บริษัท ซอฟต์แวร์สมมติ จำกัด",
  van: "บริษัท รถเช่าสมมติ จำกัด",
  taxi: "แท็กซี่สมมติ",
  ec: "สำนักงานจริยธรรมการวิจัยสมมติ",
};

function money(n) {
  return n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}
function thaiDate(iso) {
  const [y, m, d] = iso.split("-").map(Number);
  return `${d}/${m}/${y + 543}`;
}

// ─── ตัวสร้างข้อความ OCR ต่อประเภทเอกสาร ───
// บรรทัดแรกของทุกไฟล์ต้องเป็น "หัวเอกสาร" ตรงตาม documentTypes ใน app/js/data.js
// เพราะ DocumentClassifier.classifyDocuments หาคำสำคัญที่ต้นบรรทัดเท่านั้น
const DOCS = {
  "tax-invoice-full": (c) =>
    [
      "ใบเสร็จรับเงิน/ใบกำกับภาษีเต็มรูปแบบ",
      c.vendor,
      "เลขประจำตัวผู้เสียภาษี (ผู้ขาย) 0105500000001",
      `ผู้ซื้อ ${c.buyerName}`,
      `เลขประจำตัวผู้เสียภาษี ${c.buyerTaxId}`,
      `วันที่ ${thaiDate(c.date)}`,
      `${c.itemText} ${money(c.amount)}`,
      `รวมมูลค่าสินค้า ${money(c.amount)}`,
      `รวมเงินทั้งสิ้น ${money(c.amount)}`,
    ],
  "tax-invoice-abbreviated": (c) => [
    "ใบกำกับภาษีอย่างย่อ",
    c.vendor,
    `วันที่ ${thaiDate(c.date)}`,
    `${c.itemText} ${money(c.amount)}`,
    `รวมทั้งสิ้น ${money(c.amount)}`,
  ],
  "voucher-vj1": (c) => [
    "ใบสำคัญรับเงิน (วจ.1)",
    `ข้าพเจ้า นายสมมติ ผู้รับเงิน`,
    `ได้รับเงินจาก ${c.buyerName}`,
    `วันที่ ${thaiDate(c.date)}`,
    `${c.itemText} จำนวน ${money(c.amount)} บาท`,
    `รวมทั้งสิ้น ${money(c.amount)}`,
  ],
  "payment-cert-vj2": (c) => [
    "ใบรับรองการจ่ายเงิน (วจ.2)",
    `ข้าพเจ้า ${PROJECT_HEAD} ขอรับรองว่าได้จ่ายเงินจริง`,
    `วันที่ ${thaiDate(c.date)}`,
    `${c.itemText} ${money(c.amount)} บาท`,
    `รวมทั้งสิ้น ${money(c.amount)}`,
  ],
  "honorarium-voucher-vj6": (c) => [
    "ใบสำคัญรับเงิน สำหรับบุคคลภายนอก (วจ.6)",
    "ข้าพเจ้า นางสาวสมมติ ผู้ให้ข้อมูล",
    `ได้รับเงินจาก ${c.buyerName}`,
    `วันที่ ${thaiDate(c.date)}`,
    `${c.itemText} ${money(c.amount)} บาท`,
    `รวมทั้งสิ้น ${money(c.amount)}`,
  ],
  "travel-approval-vj3": (c) => [
    "แบบขออนุมัติเดินทางไปปฏิบัติงานวิจัย (วจ.3)",
    `โครงการวิจัย ${c.projectLineName} โดย ${PROJECT_HEAD}`,
    `กำหนดเดินทาง ${thaiDate(c.date)}`,
    "ได้รับอนุมัติแล้ว",
  ],
  "travel-report-vj4": (c) => [
    "แบบรายงานการเดินทางไปปฏิบัติงาน (วจ.4)",
    `โครงการวิจัย ${c.projectLineName} โดย ${PROJECT_HEAD}`,
    `รายงานผลการเดินทางวันที่ ${thaiDate(c.date)}`,
  ],
  "hr-leave-form": () => ["แบบใบลา/ขอหยุดงาน", "เรียน หัวหน้าหน่วยงาน", "ขออนุญาตลาไปปฏิบัติงานวิจัย"],
  "id-card-copy": () => [
    "สำเนาบัตรประจำตัวประชาชนผู้รับเงิน",
    "บัตรประจำตัวประชาชน",
    `เลขประจำตัวประชาชน ${FAKE_ID13}`,
    "ชื่อตัวและชื่อสกุล นายสมมติ ผู้รับเงิน",
    "เกิดวันที่ 1 ม.ค. 2530",
    "วันออกบัตร 1 ม.ค. 2566 วันบัตรหมดอายุ 1 ม.ค. 2574",
    "สำเนาถูกต้อง",
  ],
  "timesheet-fulltime-vj7": (c) => [
    "แบบลงเวลาปฏิบัติงานผู้ช่วยวิจัย (Full Time) (วจ.7)",
    `โครงการวิจัย ${c.projectLineName}`,
    `รวมเวลาปฏิบัติงาน ${c.quantityText || "-"}`,
  ],
  "timesheet-parttime-vj8": (c) => [
    "แบบลงเวลาปฏิบัติงานผู้ช่วยวิจัย (นักศึกษาช่วยงาน) (วจ.8)",
    `โครงการวิจัย ${c.projectLineName}`,
    `รวมเวลาปฏิบัติงาน ${c.quantityText || "-"}`,
  ],
  "attendee-signin-sheet": (c) => [
    "รายชื่อผู้เข้าร่วมกิจกรรมพร้อมลายมือชื่อ",
    `กิจกรรมวันที่ ${thaiDate(c.date)}`,
    "1. นายสมมติ หนึ่ง   2. นางสมมติ สอง   3. นางสาวสมมติ สาม",
  ],
  "tor-document": (c) => [
    "รายละเอียดงานจ้าง (TOR)",
    `โครงการวิจัย ${c.projectLineName}`,
    "ขอบเขตงานจ้าง: เก็บรวบรวมข้อมูลภาคสนาม",
  ],
  // หมายเหตุ: ห้ามมีคำว่า "ตรวจรับพัสดุ"/"ได้รับพัสดุ" ในไฟล์นี้ มิฉะนั้นจะกลายเป็นหลักฐานตราประทับไปด้วย
  "inspection-photos": () => ["รูปถ่ายพัสดุ ณ เวลาที่ตรวจรับ", "ภาพถ่ายสินค้าหน้างาน จำนวน 3 ภาพ"],
  "vehicle-registration-copy": () => ["สำเนาใบข้อมูลทะเบียนรถ", "ทะเบียน กก 1234 เชียงราย"],
  "procurement-committee-cert": () => [
    "ใบตรวจรับพัสดุ (กรรมการ 3 คน)",
    "คณะกรรมการตรวจรับพัสดุได้ตรวจรับเรียบร้อยแล้ว",
    "กรรมการคนที่ 1 / คนที่ 2 / คนที่ 3",
  ],
  "committee-pre-approval": (c) => [
    "หนังสืออนุมัติจากคณะกรรมการส่งเสริมและพัฒนางานวิจัยฯ (ก่อนดำเนินการ)",
    `โครงการวิจัย ${c.projectLineName}`,
    "อนุมัติให้ดำเนินการได้",
  ],
};

// ─── ตัวทำให้ข้อความเพี้ยน (L2) — ทุกรูปแบบมาจากความผิดพลาดที่บันทึกไว้จริงใน research/prompt-log.md ───
const CORRUPTIONS = {
  // วรรณยุกต์หาย: "ที่"→"ที", "เครื่อง"→"เครือง" (พบตอนใช้ OpenThai 2.0 กับใบเสร็จจริง)
  dropTones: (t) => t.replace(/ที่/g, "ที").replace(/เครื่อง/g, "เครือง").replace(/ผู้/g, "ผู"),
  // "แล้ว" อ่านเป็น "มล้อ" (receipt002)
  misreadLaew: (t) => t.replace(/แล้ว/g, "มล้อ"),
  // ตราตรวจรับชำรุด (receipt001, confidence 0.80)
  damagedStamp: (t) => t.replace(/ได้รับพัสดุตามใบส่งของเรียบร้อยแล้ว/g, "ได้รับพัสดตามใจศ่๑๑ี"),
  // เลขภาษีอ่านตก 1 หลัก (ที่มาของ engine 1.9.1)
  dropTaxDigit: (t) => t.replace(new RegExp(UNIVERSITY_TAX_ID, "g"), "099400209983"),
  // "TAX ID" อ่านเป็น "TAX TD" (ที่มาของ prompt 1.9.1)
  taxIdLatin: (t) => t.replace(/เลขประจำตัวผู้เสียภาษี/g, "TAX TD"),
  // OCR แยกบาทกับสตางค์คนละบรรทัด (receipt004: 100.00 → "100" / "00")
  splitSatang: (t) => t.replace(/(\d[\d,]*)\.00\b/g, "$1\n00"),
  // บรรทัดวันที่หายทั้งบรรทัด (วันที่เขียนด้วยลายมือ OCR อ่านไม่ออก — receipt004)
  dropDate: (t) => t.split("\n").filter((l) => !/^วันที่ /.test(l)).join("\n"),
  // หัวเอกสารอ่านไม่ออก → ตัวจำแนกเอกสารหาไม่เจอ
  garbleHeading: (t) => {
    const lines = t.split("\n");
    lines[0] = lines[0].replace(/[ก-ฮ]/g, (ch) => (Math.random() < 0.35 ? "๑" : ch));
    return lines.join("\n");
  },
};

function corrupt(text, names) {
  return (names || []).reduce((t, n) => CORRUPTIONS[n](t), text);
}

// ─── กลุ่มงบตาม 17.2 — ชื่อกลุ่มเป็นตัวกำหนดว่าถัวเฉลี่ยได้ไหม (RuleEngine.groupAllowsAveraging) ───
const GROUP = {
  compensation: "หมวดค่าตอบแทน", // ถัวไม่ได้
  hire: "หมวดค่าจ้าง", // ถัวไม่ได้
  operating: "หมวดค่าใช้สอย", // ถัวได้
  materials: "หมวดค่าวัสดุ", // ถัวได้
  utility: "หมวดค่าสาธารณูปโภค", // ถัวได้
  equipment: "หมวดค่าครุภัณฑ์", // ถัวไม่ได้
};

// หมวดค่าใช้จ่าย → กลุ่มงบ + ร้านค้า + ข้อความรายการ (ให้ข้อความ OCR อ่านสมจริง)
const CATEGORY_INFO = {
  "ค่าตอบแทนนักศึกษาช่วยงาน (วิชาการ)": [GROUP.compensation, VENDORS.stationery, "ค่าตอบแทนนักศึกษาช่วยงาน"],
  "ค่าตอบแทนนักศึกษาช่วยงาน (ทั่วไป)": [GROUP.compensation, VENDORS.stationery, "ค่าตอบแทนนักศึกษาช่วยงาน"],
  "ค่าตอบแทนอาสาสมัคร/ผู้ให้ข้อมูล": [GROUP.compensation, VENDORS.stationery, "ค่าตอบแทนผู้ให้ข้อมูล"],
  "ค่าตอบแทนผู้ทรงคุณวุฒิพิจารณาเครื่องมือ": [GROUP.compensation, VENDORS.stationery, "ค่าตอบแทนผู้ทรงคุณวุฒิ"],
  "ค่าตอบแทนผู้ทรงคุณวุฒิ (ตรวจทาน Manuscript)": [GROUP.compensation, VENDORS.stationery, "ค่าตอบแทนตรวจทานบทความ"],
  "ค่าจ้างเหมาบริการ": [GROUP.hire, VENDORS.lab, "ค่าจ้างเหมาเก็บข้อมูลภาคสนาม"],
  "ค่าธรรมเนียมห้องปฏิบัติการ/เครื่องมือ": [GROUP.operating, VENDORS.lab, "ค่าธรรมเนียมใช้เครื่องมือวิเคราะห์"],
  "ค่าอาหารกลางวัน (ประชุม/อบรม)": [GROUP.operating, VENDORS.catering, "ค่าอาหารกลางวันประชุม"],
  "ค่าอาหารว่างและเครื่องดื่ม (ประชุม/อบรม)": [GROUP.operating, VENDORS.catering, "ค่าอาหารว่างและเครื่องดื่ม"],
  "ค่าเช่ายานพาหนะ (รถตู้)": [GROUP.operating, VENDORS.van, "ค่าเช่ารถตู้พร้อมคนขับ"],
  "ค่าเบี้ยเลี้ยงเดินทาง": [GROUP.operating, VENDORS.stationery, "ค่าเบี้ยเลี้ยงเดินทางปฏิบัติงาน"],
  "ค่าที่พัก (โรงแรม)": [GROUP.operating, VENDORS.hotel, "ค่าห้องพัก"],
  "ค่าเครื่องบิน (ชั้นประหยัด)": [GROUP.operating, VENDORS.airline, "ค่าบัตรโดยสารชั้นประหยัด"],
  "ค่าแท็กซี่ (เดินทางปฏิบัติงาน)": [GROUP.operating, VENDORS.taxi, "ค่าแท็กซี่"],
  "ค่าพาหนะส่วนตัว (ต่อกิโลเมตร)": [GROUP.operating, VENDORS.stationery, "ค่าชดเชยพาหนะส่วนตัว"],
  "ค่าน้ำมันเชื้อเพลิงพาหนะเช่า (ในจังหวัด)": [GROUP.materials, VENDORS.fuel, "ค่าน้ำมันเชื้อเพลิง"],
  "ค่าน้ำมันเชื้อเพลิงพาหนะเช่า (ต่างจังหวัด)": [GROUP.materials, VENDORS.fuel, "ค่าน้ำมันเชื้อเพลิง"],
  "ค่าวัสดุคอมพิวเตอร์": [GROUP.materials, VENDORS.computer, "หมึกพิมพ์และอุปกรณ์คอมพิวเตอร์"],
  "ค่าวัสดุสำนักงาน": [GROUP.materials, VENDORS.stationery, "กระดาษ A4 และเครื่องเขียน"],
  "ค่าวัสดุอื่นๆ": [GROUP.materials, VENDORS.stationery, "วัสดุสิ้นเปลืองงานวิจัย"],
  "ค่าสาธารณูปโภค": [GROUP.utility, VENDORS.utility, "ค่ากระแสไฟฟ้า"],
  "ค่าครุภัณฑ์": [GROUP.equipment, VENDORS.equipment, "เครื่องวัดสมมติ รุ่น X100"],
  "ค่าธรรมเนียมการขอจริยธรรมการวิจัยในมนุษย์": [GROUP.operating, VENDORS.ec, "ค่าธรรมเนียมพิจารณาจริยธรรมการวิจัย"],
  "ค่าธรรมเนียมอื่นๆ": [GROUP.operating, VENDORS.lab, "ค่าธรรมเนียมบริการวิชาการ"],
  "ค่าถ่ายเอกสาร": [GROUP.operating, VENDORS.print, "ค่าถ่ายเอกสารแบบสอบถาม"],
  "ค่าจัดทำรูปเล่มรายงานวิจัย": [GROUP.operating, VENDORS.print, "ค่าเข้าเล่มรายงานวิจัย"],
  "ค่าวัสดุโปรแกรมคอมพิวเตอร์/ค่าลิขสิทธิ์โปรแกรม": [GROUP.materials, VENDORS.software, "ค่าลิขสิทธิ์โปรแกรมวิเคราะห์ข้อมูล"],
  "ค่าที่พัก (เหมาจ่าย พักบ้านญาติ/บ้านตนเอง)": [GROUP.operating, VENDORS.stationery, "ค่าที่พักเหมาจ่าย"],
};

// ชุดเอกสารมาตรฐานต่อหมวด (เฉพาะขั้นที่ required: true + ตราที่ชุดเอกสารบังคับ)
// อ้างจาก evidenceChains ใน app/js/data.js — ถ้าแก้ชุดเอกสารที่นั่น ต้องแก้ที่นี่ด้วย
const CHAIN_DOCS = {
  "chain-purchase": { docs: ["tax-invoice-full", "inspection-photos"], paid: true, inspect: true },
  "chain-fee-payment": { docs: ["tax-invoice-full"], paid: true },
  "chain-equipment": { docs: ["tax-invoice-full", "inspection-photos"], paid: true, inspect: true },
  "chain-service-hire": { docs: ["tor-document", "tax-invoice-full"], paid: true, inspect: true },
  "chain-honorarium": { docs: ["honorarium-voucher-vj6", "id-card-copy"], paid: true },
  "chain-research-assistant": { docs: ["timesheet-parttime-vj8", "voucher-vj1", "id-card-copy"], paid: true },
  "chain-travel-domestic": {
    docs: ["travel-approval-vj3", "hr-leave-form", "travel-report-vj4", "tax-invoice-full"],
    paid: true,
  },
  "chain-travel-flat-lodging": {
    docs: ["travel-approval-vj3", "hr-leave-form", "travel-report-vj4", "payment-cert-vj2"],
    paid: true,
  },
  "chain-meeting-refreshment": { docs: ["tax-invoice-full", "attendee-signin-sheet"], paid: true },
};

// โหลด ruleItems จาก app/js/data.js เพื่อรู้ชุดเอกสาร/อัตราของแต่ละหมวด (ไม่ copy ตัวเลขมาเขียนซ้ำ)
function loadRuleItems() {
  global.window = {};
  eval(fs.readFileSync(path.join(__dirname, "../../app/js/data.js"), "utf8"));
  const D = global.window.RECEIPT_DATA || global.window;
  const byCategory = {};
  D.ruleItems.forEach((i) => (byCategory[i.categoryName] = i));
  return byCategory;
}
const RULE_ITEMS = loadRuleItems();

// ─── ประกอบไฟล์ของเคสหนึ่งเคส ───
function buildFiles(spec) {
  const item = RULE_ITEMS[spec.category];
  const chain = CHAIN_DOCS[item && item.evidenceChainId] || { docs: ["tax-invoice-full"], paid: true };
  const info = CATEGORY_INFO[spec.category] || [GROUP.operating, VENDORS.stationery, spec.category];
  const ctx = {
    vendor: spec.vendor || info[1],
    itemText: spec.itemText || info[2],
    amount: spec.amount,
    date: spec.date || DEFAULT_DATE,
    buyerName: spec.buyerName !== undefined ? spec.buyerName : `${PROJECT_NAME} โดย ${PROJECT_HEAD}`,
    buyerTaxId: spec.buyerTaxId !== undefined ? spec.buyerTaxId : UNIVERSITY_TAX_ID,
    projectLineName: spec.projectLineName || PROJECT_NAME,
    quantityText: spec.quantityText,
  };

  let docIds = spec.docs || chain.docs;
  if (spec.dropDocs) docIds = docIds.filter((d) => spec.dropDocs.indexOf(d) === -1);
  if (spec.addDocs) docIds = docIds.concat(spec.addDocs);

  const paid = spec.paid !== undefined ? spec.paid : !!chain.paid;
  const inspect = spec.inspect !== undefined ? spec.inspect : !!chain.inspect;

  return docIds.map((id, idx) => {
    const lines = DOCS[id](ctx).slice();
    // ตราประทับอยู่บนเอกสารการจ่ายเงินใบแรก ไม่ใช่ไฟล์แยก (ตรงกับของจริง)
    const isPaymentDoc = /tax-invoice|voucher|payment-cert/.test(id);
    if (isPaymentDoc && idx === docIds.findIndex((d) => /tax-invoice|voucher|payment-cert/.test(d))) {
      if (paid) lines.push("จ่ายแล้ว");
      if (inspect) lines.push("ได้รับพัสดุตามใบส่งของเรียบร้อยแล้ว");
    }
    let text = lines.join("\n");
    if (spec.corrupt && (!spec.corruptOnly || spec.corruptOnly.indexOf(id) !== -1)) {
      text = corrupt(text, spec.corrupt);
    }
    return { fileName: `${String(idx + 1).padStart(2, "0")}-${id}.jpg`, ocrText: text };
  });
}

// ประมาณการเริ่มต้น: รายการของหมวดนี้ + รายการเพื่อนในกลุ่มเดียวกัน (ไว้ทดสอบการถัวเฉลี่ย)
function buildEstimate(spec) {
  if (spec.estimate) return spec.estimate;
  const info = CATEGORY_INFO[spec.category] || [GROUP.operating];
  const group = spec.group || info[0];
  const total = spec.lineTotal !== undefined ? spec.lineTotal : Math.max(spec.amount * 3, 10000);
  const line = {
    id: "line001",
    group,
    itemName: spec.category,
    multiplierText: spec.multiplierText || "",
    total,
    spentBefore: spec.spentBefore || 0,
    ruleCategory: spec.category,
  };
  if (spec.quantity) line.quantity = spec.quantity;
  if (spec.unitPrice) line.unitPrice = spec.unitPrice;
  return [
    line,
    { id: "line002", group, itemName: "รายการอื่นในกลุ่มเดียวกัน", multiplierText: "", total: 20000, spentBefore: 0, ruleCategory: "ค่าถ่ายเอกสาร" },
  ];
}

function buildCase(spec) {
  const meta = {
    fundSourceId: "fundsource002",
    category: spec.category,
    amount: spec.amount,
    date: spec.date || DEFAULT_DATE,
    projectName: PROJECT_NAME,
    contractStart: CONTRACT_START,
    contractEnd: CONTRACT_END,
    financeVerdict: spec.financeVerdict,
    note: `[${spec.level}] ${spec.note} — เคสสังเคราะห์ ไม่มีข้อมูลบุคคลจริง ห้ามรายงานเป็นผลวิจัย`,
    estimate: buildEstimate(spec),
    files: buildFiles(spec),
  };
  if (spec.contractStart) meta.contractStart = spec.contractStart;
  if (spec.contractEnd) meta.contractEnd = spec.contractEnd;
  return meta;
}

// ═══════════════════════════════════════════════════════════
// L1 — ชุด "ผ่าน" ครบทุกหมวด (28 หมวด) + เคสขอบ
// ═══════════════════════════════════════════════════════════
const HAPPY_EXTRAS = {
  // หมวดที่มีเพดานต่อหน่วย: ใส่ตัวคูณในประมาณการ เพื่อให้ได้ WITHIN_RATE_ALLOWANCE (ตรวจครบ ไม่ใช่แค่ผ่านเพราะไม่มีเพดาน)
  "ค่าตอบแทนนักศึกษาช่วยงาน (วิชาการ)": { amount: 6000, quantity: 100, unitPrice: 60, multiplierText: "60 บาท x 100 ชม.", quantityText: "100 ชั่วโมง" },
  "ค่าตอบแทนนักศึกษาช่วยงาน (ทั่วไป)": { amount: 3000, quantity: 100, unitPrice: 30, multiplierText: "30 บาท x 100 ชม.", quantityText: "100 ชั่วโมง" },
  "ค่าตอบแทนอาสาสมัคร/ผู้ให้ข้อมูล": { amount: 2000, quantity: 20, unitPrice: 100, multiplierText: "100 บาท x 20 คน" },
  "ค่าตอบแทนผู้ทรงคุณวุฒิพิจารณาเครื่องมือ": { amount: 6000, quantity: 3, unitPrice: 2000, multiplierText: "2,000 บาท x 3 คน" },
  "ค่าอาหารกลางวัน (ประชุม/อบรม)": { amount: 3000, quantity: 20, unitPrice: 150, multiplierText: "150 บาท x 20 คน" },
  "ค่าอาหารว่างและเครื่องดื่ม (ประชุม/อบรม)": { amount: 1000, quantity: 20, unitPrice: 50, multiplierText: "50 บาท x 20 คน" },
  "ค่าเช่ายานพาหนะ (รถตู้)": { amount: 6000, quantity: 3, unitPrice: 2000, multiplierText: "2,000 บาท x 3 วัน" },
  "ค่าเบี้ยเลี้ยงเดินทาง": { amount: 1050, quantity: 3, unitPrice: 350, multiplierText: "350 บาท x 3 วัน" },
  "ค่าที่พัก (โรงแรม)": { amount: 3600, quantity: 2, unitPrice: 1800, multiplierText: "1,800 บาท x 2 วัน" },
  "ค่าเครื่องบิน (ชั้นประหยัด)": { amount: 5500, quantity: 1, unitPrice: 5500, multiplierText: "5,500 บาท x 1 เที่ยว" },
  "ค่าแท็กซี่ (เดินทางปฏิบัติงาน)": { amount: 1400, quantity: 2, unitPrice: 700, multiplierText: "700 บาท x 2 คน" },
  "ค่าพาหนะส่วนตัว (ต่อกิโลเมตร)": { amount: 1600, quantity: 400, unitPrice: 4, multiplierText: "400 กม. x 4 บาท" },
  "ค่าธรรมเนียมการขอจริยธรรมการวิจัยในมนุษย์": { amount: 1500, quantity: 1, unitPrice: 1500, multiplierText: "1,500 บาท x 1 โครงการ" },
  "ค่าที่พัก (เหมาจ่าย พักบ้านญาติ/บ้านตนเอง)": { amount: 1600, quantity: 2, unitPrice: 800, multiplierText: "800 บาท x 2 วัน" },
};

const SPECS = [];

// L1-A: ทุกหมวดต้อง "ผ่าน" เมื่อเอกสารครบและอยู่ในประมาณการ
Object.keys(CATEGORY_INFO).forEach((category, i) => {
  const extra = HAPPY_EXTRAS[category] || {};
  SPECS.push(Object.assign(
    {
      id: `L1A-${String(i + 1).padStart(2, "0")}`,
      level: "L1",
      category,
      amount: 3000,
      financeVerdict: "ผ่าน",
      note: `เอกสารครบตามชุดเอกสารของหมวดนี้ อยู่ในประมาณการ ในระยะเวลาสัญญา`,
    },
    extra
  ));
});

// L1-B: เคสขอบ
SPECS.push(
  {
    id: "L1B-01", level: "L1", category: "ค่าวัสดุสำนักงาน", amount: 5000, lineTotal: 5000, spentBefore: 0,
    financeVerdict: "ผ่าน", note: "ยอดเท่ากับรายการในประมาณการพอดี (ขอบล่างของการเกิน)",
  },
  {
    id: "L1B-02", level: "L1", category: "ค่าวัสดุสำนักงาน", amount: 5001, lineTotal: 5000, spentBefore: 0,
    financeVerdict: "ผ่าน", note: "เกินรายการ 1 บาท แต่กลุ่มค่าวัสดุถัวเฉลี่ยได้ → ถัวจ่ายในหมวด",
  },
  {
    id: "L1B-03", level: "L1", category: "ค่าวัสดุสำนักงาน", amount: 30000, lineTotal: 5000, spentBefore: 0,
    financeVerdict: "ต้องชี้แจง/ขออนุมัติ",
    note: "เกินทั้งรายการและยอดรวมของกลุ่ม (5,000+20,000=25,000) → ถัวไม่พอ ต้องขออนุมัติ",
  },
  {
    id: "L1B-04", level: "L1", category: "ค่าตอบแทนอาสาสมัคร/ผู้ให้ข้อมูล", amount: 3000, lineTotal: 2000,
    quantity: 20, unitPrice: 100, multiplierText: "100 บาท x 20 คน",
    financeVerdict: "ต้องชี้แจง/ขออนุมัติ",
    note: "หมวดค่าตอบแทนถัวเฉลี่ยไม่ได้ → เกินรายการแม้กลุ่มยังเหลือ",
  },
  {
    id: "L1B-05", level: "L1", category: "ค่าที่พัก (โรงแรม)", amount: 5000, lineTotal: 20000,
    quantity: 2, unitPrice: 1800, multiplierText: "1,800 บาท x 2 วัน",
    financeVerdict: "ต้องแก้ไข", note: "เกินอัตรา 1,800 x 2 วัน = 3,600 → เกินวงเงินตามอัตรา",
  },
  {
    id: "L1B-06", level: "L1", category: "ค่าวัสดุสำนักงาน", amount: 3000,
    estimate: [{ id: "line001", group: GROUP.operating, itemName: "ค่าถ่ายเอกสาร", multiplierText: "", total: 3000, spentBefore: 0, ruleCategory: "ค่าถ่ายเอกสาร" }],
    financeVerdict: "ต้องชี้แจง/ขออนุมัติ", note: "ประมาณการไม่มีรายการหมวดนี้เลย → ไม่อยู่ในประมาณการ",
  },
  {
    id: "L1B-07", level: "L1", category: "ค่าวัสดุสำนักงาน", amount: 3000, date: "2026-10-01",
    financeVerdict: "ไม่เข้าเงื่อนไข", note: "ลงวันที่หลังวันสิ้นสุดสัญญา 1 วัน → นอกระยะเวลาสัญญา",
  },
  {
    id: "L1B-08", level: "L1", category: "ค่าวัสดุสำนักงาน", amount: 3000, date: "2025-09-30",
    financeVerdict: "ไม่เข้าเงื่อนไข", note: "ลงวันที่ก่อนวันเริ่มสัญญา 1 วัน → นอกระยะเวลาสัญญา",
  },
  {
    id: "L1B-09", level: "L1", category: "ค่าวัสดุคอมพิวเตอร์", amount: 3000, date: "2026-01-15",
    inspect: true, dropDocs: ["inspection-photos"],
    financeVerdict: "ผ่าน", note: "ลงวันที่ก่อน 22 เม.ย. 2569 → ยังไม่บังคับรูปถ่ายพัสดุ (ระเบียบ 2570.8)",
  },
  {
    id: "L1B-10", level: "L1", category: "ค่าวัสดุคอมพิวเตอร์", amount: 3000, date: "2026-05-10",
    dropDocs: ["inspection-photos"],
    financeVerdict: "ต้องแก้ไข", note: "ลงวันที่หลัง 22 เม.ย. 2569 แต่ไม่มีรูปถ่ายพัสดุ → เอกสารไม่ครบ",
  },
  {
    id: "L1B-11", level: "L1", category: "ค่าครุภัณฑ์", amount: 120000, lineTotal: 200000,
    financeVerdict: "ต้องแก้ไข", note: "ยอดเกิน 100,000 ต้องมีใบตรวจรับกรรมการ 3 คน แต่ไม่ได้แนบ",
  },
  {
    id: "L1B-12", level: "L1", category: "ค่าครุภัณฑ์", amount: 120000, lineTotal: 200000,
    addDocs: ["procurement-committee-cert"],
    financeVerdict: "ผ่าน", note: "ยอดเกิน 100,000 และแนบใบตรวจรับกรรมการ 3 คนครบ",
  },
  {
    id: "L1B-13", level: "L1", category: "ค่าวัสดุสำนักงาน", amount: 3000, paid: false,
    financeVerdict: "ต้องแก้ไข", note: 'ไม่มีตราประทับ "จ่ายแล้ว"',
  },
  {
    id: "L1B-14", level: "L1", category: "ค่าวัสดุสำนักงาน", amount: 3000, inspect: false,
    financeVerdict: "ต้องแก้ไข", note: "ไม่มีตราประทับตรวจรับพัสดุ",
  },
  {
    id: "L1B-15", level: "L1", category: "ค่าวัสดุสำนักงาน", amount: 3000,
    buyerName: "โครงการวิจัยอื่นที่ไม่ใช่โครงการนี้ โดย ผศ.ดร.คนอื่น ไม่ใช่เจ้าของ",
    financeVerdict: "ต้องแก้ไข", note: "ชื่อผู้ซื้อบนใบเสร็จเป็นโครงการอื่น → ชื่อโครงการไม่ตรง",
  },
  {
    id: "L1B-16", level: "L1", category: "ค่าวัสดุสำนักงาน", amount: 3000, buyerTaxId: "0105500000099",
    financeVerdict: "ต้องแก้ไข", note: "เลขผู้เสียภาษีผู้ซื้อไม่ใช่ของมหาวิทยาลัย",
  },
  {
    id: "L1B-17", level: "L1", category: "ค่าตอบแทนอาสาสมัคร/ผู้ให้ข้อมูล", amount: 2000,
    quantity: 20, unitPrice: 100, multiplierText: "100 บาท x 20 คน", dropDocs: ["id-card-copy"],
    financeVerdict: "ต้องแก้ไข", note: "ไม่แนบสำเนาบัตรประจำตัวประชาชนผู้รับเงิน",
  },
  {
    id: "L1B-18", level: "L1", category: "ค่าเบี้ยเลี้ยงเดินทาง", amount: 1050,
    quantity: 3, unitPrice: 350, multiplierText: "350 บาท x 3 วัน", dropDocs: ["travel-report-vj4"],
    financeVerdict: "ต้องแก้ไข", note: "ไม่มีแบบรายงานการเดินทาง (วจ.4) ซึ่งเป็นเอกสารหลังเดินทาง",
  },
  {
    id: "L1B-19", level: "L1", category: "ค่าวัสดุสำนักงาน", amount: 0,
    financeVerdict: "ต้องแก้ไข", note: "ยอดเงินเป็นศูนย์ → จำนวนเงินไม่ถูกต้อง",
  },
  {
    id: "L1B-20", level: "L1", category: "ค่าตอบแทนคณะผู้วิจัย", amount: 5000,
    estimate: [{ id: "line001", group: GROUP.compensation, itemName: "ค่าตอบแทนคณะผู้วิจัย", multiplierText: "", total: 10000, spentBefore: 0, ruleCategory: "ค่าตอบแทนคณะผู้วิจัย" }],
    docs: ["tax-invoice-full"],
    financeVerdict: "ไม่เข้าเงื่อนไข", note: "หมวดที่มหาวิทยาลัยไม่สนับสนุนให้ตั้งงบประมาณ → ไม่มี ruleItem รองรับ",
  }
);

// ═══════════════════════════════════════════════════════════
// L2 — ข้อความ OCR เพี้ยนตามรูปแบบที่พบจริง (research/prompt-log.md)
// ทุกเคสมี "เอกสารครบจริง" ความผิดพลาดมาจากการอ่านเท่านั้น → ผลที่ควรได้คือเหมือนเคส L1 ที่ตรงกัน
// ═══════════════════════════════════════════════════════════
SPECS.push(
  {
    id: "L2-01", level: "L2", category: "ค่าวัสดุคอมพิวเตอร์", amount: 3000, corrupt: ["dropTones"],
    financeVerdict: "ผ่าน", note: 'วรรณยุกต์หาย ("ที่"→"ที", "เครื่อง"→"เครือง") — พบจริงกับ OpenThai 2.0',
  },
  {
    id: "L2-02", level: "L2", category: "ค่าวัสดุคอมพิวเตอร์", amount: 3000, corrupt: ["misreadLaew"],
    financeVerdict: "ผ่าน", note: '"แล้ว" อ่านเป็น "มล้อ" — ตราตรวจรับของ receipt002',
  },
  {
    id: "L2-03", level: "L2", category: "ค่าวัสดุคอมพิวเตอร์", amount: 3000, corrupt: ["damagedStamp"],
    financeVerdict: "ผ่าน", note: 'ตราตรวจรับชำรุด อ่านได้ "ได้รับพัสดตามใจศ่๑๑ี" — receipt001 (confidence 0.80)',
  },
  {
    id: "L2-04", level: "L2", category: "ค่าวัสดุสำนักงาน", amount: 3000, corrupt: ["dropTaxDigit"],
    financeVerdict: "ผ่าน", note: "เลขภาษีมหาวิทยาลัยอ่านตก 1 หลัก → engine 1.9.1 ยอมให้คลาดได้ 2 หลัก",
  },
  {
    id: "L2-05", level: "L2", category: "ค่าวัสดุสำนักงาน", amount: 3000, corrupt: ["taxIdLatin"],
    financeVerdict: "ผ่าน", note: '"เลขประจำตัวผู้เสียภาษี" อ่านเป็น "TAX TD" — ที่มาของ prompt 1.9.1',
  },
  {
    id: "L2-06", level: "L2", category: "ค่าตอบแทนอาสาสมัคร/ผู้ให้ข้อมูล", amount: 2000,
    quantity: 20, unitPrice: 100, multiplierText: "100 บาท x 20 คน", corrupt: ["splitSatang"],
    financeVerdict: "ผ่าน", note: "OCR แยกบาทกับสตางค์คนละบรรทัด — receipt004 อ่าน 100.00 เป็น 10,000",
  },
  {
    id: "L2-07", level: "L2", category: "ค่าวัสดุสำนักงาน", amount: 3000, corrupt: ["dropDate"],
    financeVerdict: "ผ่าน",
    note: "บรรทัดวันที่หายทั้งหมด (วันที่ลายมือ) — meta ยังมี date จึงตรวจระยะเวลาได้ แต่ LLM จะหาวันที่ในข้อความไม่เจอ",
  },
  {
    id: "L2-08", level: "L2", category: "ค่าวัสดุคอมพิวเตอร์", amount: 3000,
    corrupt: ["garbleHeading"], corruptOnly: ["inspection-photos"],
    financeVerdict: "ผ่าน", note: "หัวเอกสารรูปถ่ายพัสดุอ่านไม่ออก → ตัวจำแนกเอกสารหาไม่เจอทั้งที่แนบมาแล้ว",
  },
  {
    id: "L2-09", level: "L2", category: "ค่าวัสดุคอมพิวเตอร์", amount: 3000,
    corrupt: ["dropTones", "misreadLaew", "dropTaxDigit"],
    financeVerdict: "ผ่าน", note: "เพี้ยนหลายแบบพร้อมกัน (สภาพสแกนคุณภาพต่ำ)",
  },
  {
    id: "L2-10", level: "L2", category: "ค่าเบี้ยเลี้ยงเดินทาง", amount: 1050,
    quantity: 3, unitPrice: 350, multiplierText: "350 บาท x 3 วัน",
    corrupt: ["dropTones"], corruptOnly: ["03-travel-report-vj4.jpg", "travel-report-vj4"],
    financeVerdict: "ผ่าน", note: "หัวเอกสาร วจ.4 วรรณยุกต์หาย — รหัสฟอร์ม วจ.4 ยังอ่านได้ ควรจำแนกได้อยู่",
  }
);

// ─── เขียนไฟล์ ───
function main() {
  fs.rmSync(OUT_DIR, { recursive: true, force: true });
  fs.mkdirSync(OUT_DIR, { recursive: true });

  SPECS.forEach((spec) => {
    const dir = path.join(OUT_DIR, spec.id);
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, "meta.json"), JSON.stringify(buildCase(spec), null, 2) + "\n", "utf8");
  });

  const byLevel = SPECS.reduce((m, s) => ((m[s.level] = (m[s.level] || 0) + 1), m), {});
  console.log(`สร้างเคสสังเคราะห์ ${SPECS.length} เคส ที่ ${path.relative(process.cwd(), OUT_DIR)}`);
  Object.keys(byLevel).sort().forEach((l) => console.log(`  ${l}: ${byLevel[l]} เคส`));
  console.log("\nรันต่อ: node research/batch/run-batch.js research/batch/cases.synthetic --verdict-mode rule");
}

main();
