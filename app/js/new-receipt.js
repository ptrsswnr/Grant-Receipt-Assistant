// ─────────────────────────────────────────────────────────────
// js/new-receipt.js — ตัวช่วยอัปโหลดใบเสร็จใหม่ แบบ 2 ขั้นตอนจริง (อัปโหลด → ผลตรวจ; ขั้นที่ 2 ในหน้าจอ
// เป็นแค่หน้าจอ "กำลังประมวลผล" ไม่มีฟอร์มให้แก้ไข)
//
// ตั้งแต่การปรับทิศทางงานวิจัย (วิทยานิพนธ์ Paper 1 — ดู docs/05-log/) ตัดขั้นตอน "ตรวจสอบ/แก้ไขข้อมูล"
// ที่เคยให้ผู้ใช้แก้ผลที่อ่านได้ก่อนส่งตรวจออกทั้งหมด — ผล OCR (js/ocr-client.js, OpenThai 2.0 ในเครื่อง)
// และผล AI (js/receipt-ai.js) ถูกส่งเข้าตรวจทันทีโดยไม่มีใครแก้ไขก่อน — ผล OCR ดิบ (ข้อความ+confidence
// ทุกบรรทัด) เก็บไว้ในฟิลด์ ocrRaw ของทุกใบเสร็จเสมอ ไม่ทิ้ง
//
// ตั้งแต่ 2026-12-11 ไม่มีทางไหนตกไปใช้ข้อมูลจำลอง (randomAiData) อีกแล้ว: ไม่แนบไฟล์ = กดไม่ได้,
// AI อ่านไม่สำเร็จ = ใช้ข้อความ OCR อ่านแทน, ไม่มีทั้ง AI และ OCR = หยุดและแจ้ง ไม่บันทึกใบเสร็จ
//
// ไฟล์ที่แนบแต่ละไฟล์ยังถูกเดาว่า "เป็นเอกสารอะไร" (js/document-classifier.js — จับคำสำคัญจากข้อความ
// OCR เทียบกับ documentTypes) เพื่อเช็คความครบของเอกสารประกอบ (evidenceChain) แบบอัตโนมัติ แทนที่
// checklist ที่เคยให้ผู้วิจัยติ๊กเอง — ผลเดายังเป็น heuristic ไม่ใช่โมเดลจำแนกเอกสารจริง (ดูคอมเมนต์ใน
// document-classifier.js)
//
// ใครเป็นผู้ตัดสินผล pass/fail คุมด้วย window.VERDICT_CONFIG.mode (js/ai-config.local.js หรือ .example.js):
//   'llm'  (ค่าเริ่มต้น) — js/llm-verdict.js ให้ LLM ตัดสินเองจากผล OCR + ระเบียบของแหล่งทุน
//           (เคยส่ง temperature 0 แต่ js/ai-client.js ตัดทิ้งบนผู้ให้บริการ Anthropic เพราะรุ่นปัจจุบันตอบ 400)
//   'rule' — js/rule-engine.js (pure function, ตัวเดิม) ตัดสินแบบเทียบตัวเลขล้วน ไม่มี AI
// ไม่ว่าโหมดไหน js/rule-engine.js ยังถูกเรียกเสมอ เพื่อคำนวณกลุ่มประมาณการ/เอกสารที่เป็นตัวเลขล้วนและ
// เก็บไว้ตรวจสอบย้อนหลัง (ruleCheck) — โหมด 'llm' แค่ไม่ใช้ผลนั้นเป็นผลตัดสินสุดท้าย
//
// บันทึกลง Firestore ที่ users/{uid ของผู้ใช้ที่ล็อกอินอยู่}/projects/{projectId}/receipts/{id}
// (ดูเหตุผลของโครงสร้างซ้อนนี้ใน js/seed.js) — ต้อง await window.AUTH_READY (จาก js/auth-guard.js)
// ก่อนเรียก Firestore ทุกครั้ง เอกสาร receipt เขียน field ownerUserId ไว้ด้วยเสมอ เพราะ
// firestore.rules ต้องอ้าง field นี้เช็คสิทธิ์ตอนอ่านผ่าน collectionGroup("receipts")
// ─────────────────────────────────────────────────────────────

var MAX_FILES = 5;
var MAX_FILE_SIZE_BYTES = 5 * 1024 * 1024; // 5 MB
var ALLOWED_EXTENSIONS = ["jpg", "jpeg", "png", "pdf"];
var SAMPLE_VENDORS = [
  "ร้านถ่ายเอกสาร ABC", "ร้านเครื่องเขียนสยาม", "ร้านอาหารครัวคุณแม่",
  "บริษัท ทัวร์แอนด์แทรเวล จำกัด", "ร้านวัสดุก่อสร้าง ใจดี", "ร้านกาแฟดอยหลวง",
  "ห้างหุ้นส่วนจำกัด รุ่งเรืองพาณิชย์",
];

(async function () {
  // วันที่ในใบเสร็จเก็บเป็น ISO (2026-02-14) แต่ทั้งระบบแสดงวันที่แบบไทย พ.ศ. (การ์ดโครงการทำอยู่แล้ว)
  // ถ้าโชว์ ISO ดิบ ผู้ใช้จะเห็นใบเสร็จ "2026" อยู่ข้างสัญญา "2568–2569" แล้วนึกว่าอยู่นอกสัญญา
  // rule-engine.js export thaiDate ไว้แล้ว ใช้ของนั้นก่อน แล้วค่อย fallback เผื่อหน้าที่ไม่ได้โหลดมัน
  var THAI_MONTHS_SHORT = ["ม.ค.", "ก.พ.", "มี.ค.", "เม.ย.", "พ.ค.", "มิ.ย.", "ก.ค.", "ส.ค.", "ก.ย.", "ต.ค.", "พ.ย.", "ธ.ค."];
  function thaiDate(iso) {
    if (window.RuleEngine && window.RuleEngine.thaiDate) return iso ? window.RuleEngine.thaiDate(iso) : "";
    var m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(iso || ""));
    return m ? parseInt(m[3], 10) + " " + THAI_MONTHS_SHORT[parseInt(m[2], 10) - 1] + " " + (parseInt(m[1], 10) + 543) : String(iso || "");
  }

  var VERDICT_MODE = (window.VERDICT_CONFIG && window.VERDICT_CONFIG.mode) || "llm";
  // ส่งรูปใบเสร็จให้ AI หรือไม่ (2026-11-29) — ค่าเริ่มต้นไม่ส่ง: ส่งเฉพาะข้อความ OCR ในเครื่องที่ปิดข้อมูลส่วนบุคคลแล้ว
  // โหมดสาธิต (js/demo-config.js) บังคับส่งรูปให้ AI อ่าน เพราะคนนอกที่มาลองเล่นไม่มี OCR ในเครื่อง
  var DEMO = window.DEMO_CONFIG || {};
  var SEND_IMAGES_TO_AI = DEMO.sendImagesToAi === true || !!(window.PRIVACY_CONFIG && window.PRIVACY_CONFIG.sendImagesToAi === true);
  var STATUS_CHIP_CLASS = { "ผ่าน": "chip-status--pass", "ต้องแก้ไข": "chip-status--fix", "ต้องชี้แจง/ขออนุมัติ": "chip-status--approval", "ไม่เข้าเงื่อนไข": "chip-status--reject" };
  var STATUS_CALLOUT_KIND = { "ผ่าน": "pass", "ต้องแก้ไข": "fix", "ต้องชี้แจง/ขออนุมัติ": "approval", "ไม่เข้าเงื่อนไข": "reject" };

  var projectSelect = document.getElementById("projectId");
  var fileInput = document.getElementById("receiptFiles");
  var warningBox = document.getElementById("warningBox");
  var fileStatusBox = document.getElementById("fileStatus");
  var privacyConsentCard = document.getElementById("privacyConsentCard");
  var privacyConsentCheckbox = document.getElementById("privacyConsentCheckbox");
  var aiProcessingText = document.getElementById("aiProcessingText");

  var stepEl = { 1: document.getElementById("step1"), 2: document.getElementById("step2"), 3: document.getElementById("step3") };
  var dotEl = { 1: document.getElementById("stepDot1"), 2: document.getElementById("stepDot2"), 3: document.getElementById("stepDot3") };

  var user = await window.AUTH_READY;

  // แสดงกล่องขอความยินยอมเรื่องความเป็นส่วนตัวเฉพาะครั้งที่ยังไม่เคยกดยอมรับมาก่อน (เช็คจาก field
  // privacyConsentAcceptedAt บนเอกสาร users/{uid} ของตัวเอง) — ให้ admin เห็นข้อมูลใบเสร็จได้เต็มรูปแบบ
  // ผ่าน Admin Dashboard ตั้งแต่ 2026-09-10 (กลับคำตัดสินใจ FR-12 เดิม) จึงต้องแจ้งนักวิจัยให้รับทราบ
  // ก่อนอัปโหลดครั้งแรก (เวอร์ชันเบาของ FR-13/FR-14 ที่เดิมเลื่อนไป Sprint 3 — ยังไม่ใช่ PDPA
  // compliance เต็มรูปแบบ ไม่มี consent record แยกต่างหาก แค่ timestamp เดียวบนเอกสารผู้ใช้)
  var userDoc = await db.collection("users").doc(user.uid).get();
  var privacyConsentAlreadyGiven = userDoc.exists && !!userDoc.data().privacyConsentAcceptedAt;
  // โหมดสาธิตจำกัดจำนวนใบเสร็จที่ตรวจได้ต่อบัญชี (ดู js/demo-config.js) — กันคนกดรัวๆ จนเปลืองเครดิต
  var demoChecksUsed = (userDoc.exists && userDoc.data().demoCheckCount) || 0;
  if (!privacyConsentAlreadyGiven) {
    privacyConsentCard.style.display = "block";
  }

  // ดรอปดาวน์โครงการวิจัยต้องดึงเฉพาะโครงการของผู้ใช้ที่ล็อกอินอยู่ (users/{uid}/projects) — ไม่ใช้
  // window.RECEIPT_DATA.projects ตรงๆ อีกต่อไป เพราะไฟล์นั้นเป็นแค่ข้อมูลตัวอย่างสำหรับ seed.html
  // เก็บ fundSourceId ของแต่ละโครงการไว้ใน projectFundSourceId ด้วย เพื่อให้ checkAgainstRules
  // (ตอนส่งเข้าตรวจ) รู้ว่าโครงการที่เลือกอยู่ต้องเทียบกับระเบียบของแหล่งทุนไหน
  var projectFundSourceId = {};
  var projectContract = {}; // ระยะเวลาสัญญาของแต่ละโครงการ { start, end } — วันที่ในใบเสร็จต้องอยู่ในช่วงนี้
  var userProjects = await db.collection("users").doc(user.uid).collection("projects").get();
  if (userProjects.empty) {
    var noProjectOption = document.createElement("option");
    noProjectOption.value = "";
    noProjectOption.textContent = "ยังไม่มีโครงการวิจัย — ไปที่หน้า \"โครงการของฉัน\" ก่อน";
    noProjectOption.disabled = true;
    projectSelect.appendChild(noProjectOption);
  } else {
    userProjects.forEach(function (doc) {
      var option = document.createElement("option");
      option.value = doc.id;
      option.textContent = doc.data().projectName;
      projectSelect.appendChild(option);
      projectFundSourceId[doc.id] = doc.data().fundSourceId;
      projectContract[doc.id] = window.RuleEngine.contractOf(doc.data()); // ยึดวันขยายเวลาล่าสุด
    });
  }

  // ถ้ามาจากลิงก์ "อัปโหลดใบเสร็จ" ในการ์ดโครงการที่หน้า projects.html จะมี ?projectId=xxx ใน URL —
  // เลือกโครงการนั้นไว้ล่วงหน้าให้เลย (ยังแก้ไขเปลี่ยนโครงการอื่นในดรอปดาวน์เองได้ตามปกติ)
  var preselectProjectId = new URLSearchParams(location.search).get("projectId");
  if (preselectProjectId && projectFundSourceId.hasOwnProperty(preselectProjectId)) {
    projectSelect.value = preselectProjectId;
  }

  // ─── ฉบับแก้ไขของใบเสร็จเดิม (?projectId=...&revise=receiptNNN) ───
  // ใช้ใบเดิม (รหัสเดิม) ไม่สร้างใบใหม่ ยอดในประมาณการจึงไม่ถูกนับซ้ำ ผลตรวจเดิมต่อท้ายไว้ใน verdictHistory
  //   'append'  — เพิ่มเอกสารที่ขาด: ไฟล์เดิมยังใช้ ตรวจรวมกับไฟล์ใหม่ ใช้ยอด/วันที่/หมวด/ร้านเดิม
  //   'replace' — แทนที่ทั้งชุด: อ่านทุกอย่างจากไฟล์ใหม่ ไฟล์เดิมถูกทำเครื่องหมาย supersededAt (ไม่ลบ)
  var revision = null;
  var reviseId = new URLSearchParams(location.search).get("revise");
  if (reviseId) {
    var reviseRef = preselectProjectId && projectFundSourceId.hasOwnProperty(preselectProjectId)
      ? db.collection("users").doc(user.uid).collection("projects").doc(preselectProjectId).collection("receipts").doc(reviseId)
      : null;
    var reviseSnap = reviseRef ? await reviseRef.get() : null;
    if (!reviseSnap || !reviseSnap.exists) {
      warn("ไม่พบใบเสร็จ " + reviseId + " ในโครงการนี้ — อัปโหลดเป็นใบเสร็จใหม่แทน");
    } else if (!window.ReceiptPipeline.isRevisable(reviseSnap.data().status)) {
      warn("ใบเสร็จ " + reviseId + " ผ่านแล้ว ไม่ต้องส่งฉบับแก้ไข");
      document.getElementById("step1Button").disabled = true;
    } else {
      revision = { ref: reviseRef, id: reviseId, data: reviseSnap.data() };
      showRevisionCard(revision);
    }
  }

  function revisionMode() {
    var checked = document.querySelector('input[name="revisionMode"]:checked');
    return checked ? checked.value : "append";
  }

  function showRevisionCard(rev) {
    var r = rev.data;
    projectSelect.disabled = true;
    document.title = "ส่งฉบับแก้ไข — Grant Receipt Assistant";
    document.getElementById("step1Title").textContent = "ส่งฉบับแก้ไขของใบเสร็จ " + rev.id;
    document.getElementById("step1Intro").textContent =
      "แนบเอกสารที่แก้ไขแล้ว เช่น ใบเสร็จที่ประทับตราครบ หรือรูปถ่ายพัสดุ ระบบจะตรวจใบนี้ใหม่ทั้งใบ ผลตรวจเดิมเก็บไว้ในประวัติ";
    document.getElementById("step1Button").textContent = "ส่งฉบับแก้ไขและตรวจใหม่";
    if (typeof r.summaryAmount === "number") document.getElementById("summaryAmount").value = r.summaryAmount;
    var chip = STATUS_CHIP_CLASS[r.status] || "chip-status--pending";
    var advice = r.aiExplanation
      ? window.ReceiptPipeline.humanizeAdvice(r.aiExplanation, window.ReceiptPipeline.referenceNames(window.RECEIPT_DATA))
      : "";
    document.getElementById("revisionSummary").innerHTML =
      (r.confirmedItemSummary ? '<p class="receipt-card__title" style="margin:0 0 4px;">' + esc(r.confirmedItemSummary) + '</p>' : '') +
      '<p class="text-body" style="margin:0 0 8px;"><span class="chip-status ' + chip + '">' + esc(r.status) + '</span> ' +
        esc(formatCurrency(r.confirmedAmount)) + ' · ' + esc([thaiDate(r.confirmedDate), r.confirmedCategory, r.confirmedVendorName].filter(Boolean).join(" · ")) +
        (r.revisionCount ? ' · แก้ไขมาแล้ว ' + r.revisionCount + ' ครั้ง' : '') + '</p>' +
      (advice ? '<div class="rule-callout rule-callout--' + (STATUS_CALLOUT_KIND[r.status] || "fix") + '"><p class="rule-callout__explain">' + esc(advice) + '</p></div>' : '');
    document.getElementById("revisionCard").hidden = false;
  }

  function fileExtension(fileName) {
    return fileName.split(".").pop().toLowerCase();
  }

  // หารหัสถัดไปแบบ receipt006, receipt007, ... จากรหัสเดิมที่มีอยู่จริงใน Firestore ของผู้ใช้คนนี้
  // receipts อยู่ซ้อนใน users/{u}/projects/{p}/receipts/{id} จึงต้องใช้ collectionGroup เพื่อสแกนหา
  // เลขสูงสุดข้ามทุกโครงการของผู้ใช้คนนี้ (ไม่ใช่แค่โครงการที่กำลังเลือกอยู่) — กรองด้วย ownerUserId
  // เพื่อไม่ให้ปนกับรหัสใบเสร็จของผู้ใช้คนอื่น (แต่ละคนมีลำดับ receipt001, 002, ... ของตัวเอง)
  async function nextReceiptId() {
    return window.ReceiptStore.receiptIdFor(await window.ReceiptStore.maxReceiptNumber(user.uid) + 1);
  }

  // ข้อมูลอ้างอิงกลาง (evidenceChains/documentTypes) โหลดครั้งเดียวตอนเปิดหน้า (js/receipt-store.js)
  var refData = await window.ReceiptStore.loadReferenceData();
  var evidenceChainsById = refData.evidenceChainsById;
  var documentNames = refData.documentNames;
  var documentTypesById = refData.documentTypesById;

  // ชุดกฎของเวอร์ชันที่ active — การตัดสินอยู่ใน js/rule-engine.js หรือ js/llm-verdict.js เท่านั้น
  var ruleSetCache = {};
  function getRuleSet(fundSourceId) {
    if (!ruleSetCache[fundSourceId]) ruleSetCache[fundSourceId] = window.ReceiptStore.loadActiveRuleSet(fundSourceId, evidenceChainsById);
    return ruleSetCache[fundSourceId];
  }

  // ตัดสินด้วย rule engine เสมอ (ไม่ว่า VERDICT_MODE จะเป็นอะไร) — ใช้คำนวณกลุ่มประมาณการ/เอกสารที่เป็น
  // ตัวเลขล้วน และเก็บผลไว้ตรวจสอบย้อนหลัง/เทียบผลใน Stage B เสมอ
  async function checkWithRuleEngine(fundSourceId, category, amount, evidence, budget, summary, date, project, contract, buyer) {
    var ruleSet = await getRuleSet(fundSourceId);
    var result = window.RuleEngine.evaluate({ category: category, amount: amount, date: date, evidence: evidence, budget: budget, summary: summary, project: project, contract: contract, buyer: buyer }, ruleSet, documentNames);
    result.aiExplanation = result.explanation;
    return result;
  }

  // ─── รายการในประมาณการ — จับคู่อัตโนมัติจากหมวดที่อ่านได้ (ไม่มีดรอปดาวน์ให้เลือกเองแล้ว) ───
  function projectRefFor(projectId) {
    return window.ReceiptStore.projectRef(user.uid, projectId);
  }

  var budgetLinesCache = {};
  function getBudgetLines(projectId) {
    if (!budgetLinesCache[projectId]) budgetLinesCache[projectId] = window.ReceiptStore.loadBudgetLines(user.uid, projectId);
    return budgetLinesCache[projectId];
  }

  // คืน undefined ถ้าโครงการยังไม่มีไฟล์ประมาณการเลย (ปกติไปไม่ถึงตรงนี้ เพราะปุ่มอัปโหลดบังคับให้มีประมาณการก่อน)
  // คืน { line: null, spentBefore: 0 } ถ้ามีประมาณการแต่ไม่มีรายการไหนตรงกับหมวดที่อ่านได้ (ไม่อยู่ในประมาณการ)
  // ยอดรวมของหมวดใช้ตรวจการถัวเฉลี่ยในหมวด จึงอ่านยอดที่ใช้ไปของทุกรายการ (estimateWithSpent) แล้วให้
  // RuleEngine.budgetFromEstimate จับคู่ — ฟังก์ชันเดียวกับการนำเข้าไฟล์สแกนและ batch runner
  async function matchBudget(projectId, category) {
    return window.RuleEngine.budgetFromEstimate(category, await estimateWithSpent(projectId));
  }

  // ประมาณการทั้งโครงการพร้อมยอดที่เบิกไปแล้วต่อรายการ (ไม่รวมใบนี้) เป็นข้อมูลดิบให้ LLM (js/llm-verdict.js)
  // ยอดเบิกสะสมนับจาก budgetLineId ที่บันทึกไว้บนใบเสร็จเดิม ซึ่งมาจากการจับคู่ด้วยหมวดของ rule engine
  // ฉบับแก้ไข: หักยอดของใบเดิมออกจากรายการของมัน (ใบนี้กำลังถูกตรวจใหม่ ไม่ใช่ยอดที่เบิกไปแล้ว)
  async function estimateWithSpent(projectId) {
    var lines = await getBudgetLines(projectId);
    return revision
      ? window.ReceiptStore.estimateExcluding(user.uid, projectId, lines, revision.data)
      : window.ReceiptStore.estimateWithSpent(user.uid, projectId, lines);
  }

  // ─── บังคับให้มีประมาณการก่อนอัปโหลด: ขั้นตอนจริงคือลงทะเบียนโครงการ + แนบประมาณการก่อน แล้วจึงตรวจใบเสร็จ ───
  var estimateNotice = document.getElementById("estimateNotice");
  async function projectHasEstimate(projectId) {
    return !!projectId && (await getBudgetLines(projectId)).length > 0;
  }
  async function refreshEstimateNotice() {
    var projectId = projectSelect.value;
    var ok = !projectId || await projectHasEstimate(projectId);
    estimateNotice.hidden = ok;
    if (!ok) {
      estimateNotice.innerHTML = 'โครงการนี้ยังไม่มีประมาณการในระบบ — ต้อง<a href="budget.html?projectId=' +
        encodeURIComponent(projectId) + '">นำเข้าไฟล์ประมาณการ (ตาราง 17.2)</a>ก่อน จึงจะอัปโหลดใบเสร็จได้';
    }
    return ok;
  }
  projectSelect.addEventListener("change", refreshEstimateNotice);
  refreshEstimateNotice();

  function validateFiles(files) {
    if (files.length > MAX_FILES) return "แนบไฟล์ได้สูงสุด " + MAX_FILES + " ไฟล์ต่อใบเสร็จ 1 รายการ (ตอนนี้เลือกไว้ " + files.length + " ไฟล์)";
    for (var i = 0; i < files.length; i++) {
      var f = files[i];
      var ext = fileExtension(f.name);
      if (ALLOWED_EXTENSIONS.indexOf(ext) === -1) {
        return "ไฟล์ \"" + f.name + "\" ไม่ใช่ชนิดที่รองรับ (รองรับเฉพาะ jpg/png/pdf)";
      }
      if (f.size > MAX_FILE_SIZE_BYTES) {
        return "ไฟล์ \"" + f.name + "\" มีขนาดเกิน 5 MB";
      }
    }
    return null;
  }

  function isIsoDate(s) {
    return typeof s === "string" && /^\d{4}-\d{2}-\d{2}$/.test(s);
  }

  // รอให้ผู้ใช้กรอกวันที่ในใบเสร็จ (หรือกดข้าม) — คืน "YYYY-MM-DD" หรือ null
  function askManualDate() {
    var section = document.getElementById("manualDateSection");
    var input = document.getElementById("manualDateInput");
    var warning = document.getElementById("manualDateWarning");
    var submit = document.getElementById("manualDateSubmit");
    var skip = document.getElementById("manualDateSkip");
    section.hidden = false;
    warning.style.display = "none";
    input.value = "";
    input.focus();
    return new Promise(function (resolve) {
      function done(value) {
        submit.removeEventListener("click", onSubmit);
        skip.removeEventListener("click", onSkip);
        section.hidden = true;
        resolve(value);
      }
      function onSubmit() {
        if (!isIsoDate(input.value)) {
          warning.textContent = "กรุณาเลือกวันที่ หรือกดข้าม";
          warning.style.display = "block";
          return;
        }
        done(input.value);
      }
      function onSkip() { done(null); }
      submit.addEventListener("click", onSubmit);
      skip.addEventListener("click", onSkip);
    });
  }

  function baht(n) {
    return "฿" + Number(n).toLocaleString("th-TH", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  }

  // ไฟล์เดียวมียอดรวมทั้งสิ้นหลายยอด — ถามว่าใบนี้คือยอดไหน หรือรวมทุกใบเป็นค่าใช้จ่ายเดียว
  // คืน ยอดที่เลือก (number) / "all" / null (ยกเลิก)
  function askWhichReceipt(fileName, totals) {
    var section = document.getElementById("multiReceiptSection");
    var optionsBox = document.getElementById("multiReceiptOptions");
    var warning = document.getElementById("multiReceiptWarning");
    var submit = document.getElementById("multiReceiptSubmit");
    var cancel = document.getElementById("multiReceiptCancel");
    document.getElementById("multiReceiptText").textContent =
      "ไฟล์ \"" + fileName + "\" มียอดรวมทั้งสิ้น " + totals.length + " ยอด กรุณาเลือกว่าใบเสร็จที่กำลังส่งตรวจคือยอดไหน " +
      "ระบบจะตรวจเฉพาะหน้าของใบนั้น (หน้าที่ไม่มียอด เช่น รูปถ่าย ยังรวมอยู่)";
    var sum = totals.reduce(function (a, b) { return a + b; }, 0);
    var choices = totals.map(function (t) { return { value: String(t), label: "ใบเสร็จยอด " + baht(t) }; })
      .concat([{ value: "all", label: "ทุกใบรวมกันเป็นค่าใช้จ่ายเดียว (รวม " + baht(sum) + ")" }]);
    optionsBox.innerHTML = choices.map(function (c, i) {
      return '<label class="row row-align-center" style="gap:8px; cursor:pointer; margin-bottom:6px;">' +
        '<input type="radio" name="multiReceiptChoice" value="' + esc(c.value) + '"' + (i === 0 ? " checked" : "") + '>' +
        '<span class="text-body">' + esc(c.label) + '</span></label>';
    }).join("");
    warning.style.display = "none";
    section.hidden = false;
    return new Promise(function (resolve) {
      function done(value) {
        submit.removeEventListener("click", onSubmit);
        cancel.removeEventListener("click", onCancel);
        section.hidden = true;
        resolve(value);
      }
      function onSubmit() {
        var picked = optionsBox.querySelector("input[name=multiReceiptChoice]:checked");
        if (!picked) { warning.textContent = "กรุณาเลือกหนึ่งรายการ"; warning.style.display = "block"; return; }
        done(picked.value === "all" ? "all" : Number(picked.value));
      }
      function onCancel() { done(null); }
      submit.addEventListener("click", onSubmit);
      cancel.addEventListener("click", onCancel);
    });
  }

  // โครงการมีใบที่ยอดและวันที่เดียวกันแล้ว — ถามในหน้าเว็บ (ไม่ใช้ confirm() ของเบราว์เซอร์ ซึ่งผู้ใช้ปิดไว้ได้
  // แล้วจะตอบ "ยกเลิก" เองโดยไม่มีกล่องขึ้น) คืน true = บันทึกต่อ, false = ไม่บันทึกใบนี้
  function askDuplicate(dupId, amount, dupDate, partLabel) {
    var section = document.getElementById("duplicateSection");
    var save = document.getElementById("duplicateSave");
    var skip = document.getElementById("duplicateSkip");
    document.getElementById("duplicateText").textContent =
      (partLabel ? partLabel + ": " : "") + "โครงการนี้มีใบเสร็จ " + dupId + " ยอด " + baht(amount) +
      (dupDate ? " วันที่ " + dupDate : "") + " อยู่แล้ว ใบที่กำลังบันทึกอาจเป็นใบเดียวกัน " +
      "ถ้าเป็นใบเดิมที่แก้ไขแล้ว ให้ใช้ปุ่ม \"ส่งฉบับแก้ไข\" ของใบ " + dupId + " แทน";
    section.hidden = false;
    return new Promise(function (resolve) {
      function done(value) {
        save.removeEventListener("click", onSave);
        skip.removeEventListener("click", onSkip);
        section.hidden = true;
        resolve(value);
      }
      function onSave() { done(true); }
      function onSkip() { done(false); }
      save.addEventListener("click", onSave);
      skip.addEventListener("click", onSkip);
    });
  }

  // แบ่งไฟล์ที่ OCR แล้วเป็นใบเสร็จ (part) — ดูคอมเมนต์ขั้น 1b ในปุ่มอัปโหลด
  async function planReceiptParts(ocrNew, files) {
    var multi = [];
    ocrNew.forEach(function (f, i) {
      if (!f.ocrResult) return;
      var totals = window.OcrClient.receiptTotals(f.ocrResult).totals;
      if (totals.length >= 2) multi.push({ index: i, totals: totals });
    });
    var whole = { ocrNew: ocrNew, chosenAmount: null, multiReceiptChoices: [], primaryIndex: 0, label: "", single: true };
    if (!multi.length) return [whole];

    function keepOnly(index, amount) {
      var kept = window.OcrClient.keepReceiptPages(ocrNew[index].ocrResult, amount);
      return ocrNew.map(function (f, i) {
        return i === index ? Object.assign({}, f, { ocrResult: kept, text: window.OcrClient.textWithPages(kept), lines: kept.lines || [] }) : f;
      });
    }
    function partFor(m, amount, method, label) {
      return {
        ocrNew: keepOnly(m.index, amount), chosenAmount: amount, primaryIndex: m.index, label: label, single: true,
        multiReceiptChoices: [{ fileName: ocrNew[m.index].fileName, totals: m.totals, chosen: amount, method: method }],
      };
    }

    // ฉบับแก้ไข: หาใบเดิมในไฟล์ — ยอดเดิม แล้ววันที่เดิม
    if (revision && multi.length === 1) {
      var m0 = multi[0];
      var oldAmount = revision.data.confirmedAmount;
      if (m0.totals.indexOf(oldAmount) !== -1) {
        return [partFor(m0, oldAmount, "revision-amount", "ไฟล์มีใบเสร็จ " + m0.totals.length + " ใบ — จับคู่ใบเดิมจากยอด " + baht(oldAmount) + " อัตโนมัติ")];
      }
      var oldDate = revision.data.confirmedDate;
      var byDate = oldDate ? m0.totals.filter(function (t) {
        return window.OcrClient.extractFields(window.OcrClient.keepReceiptPages(ocrNew[m0.index].ocrResult, t)).date === oldDate;
      }) : [];
      if (byDate.length === 1) {
        return [partFor(m0, byDate[0], "revision-date", "ไฟล์มีใบเสร็จ " + m0.totals.length + " ใบ — จับคู่ใบเดิมจากวันที่ " + oldDate + " อัตโนมัติ (ยอดใหม่ " + baht(byDate[0]) + ")")];
      }
    }
    // อัปโหลดใหม่ ไฟล์เดียวที่มีหลายใบ: แยกเป็นใบละรายการ
    if (!revision && multi.length === 1) {
      var m1 = multi[0];
      return m1.totals.map(function (t, k) {
        var p = partFor(m1, t, "split", "ไฟล์มีใบเสร็จ " + m1.totals.length + " ใบ — แยกอัตโนมัติ ใบที่ " + (k + 1) + " ยอด " + baht(t));
        p.single = false;
        return p;
      });
    }
    // ที่เหลือ (ฉบับแก้ไขที่จับคู่ไม่ได้ หรือหลายไฟล์ที่มีหลายใบ): ถามผู้ใช้ทีละไฟล์
    var current = ocrNew;
    var choices = [];
    var chosenAmount = null;
    for (var k = 0; k < multi.length; k++) {
      var m = multi[k];
      aiProcessingText.textContent = "ไฟล์นี้มีใบเสร็จหลายใบ และระบบจับคู่เองไม่ได้ — รอเลือกใบที่ส่งตรวจด้านล่าง";
      var pick = await askWhichReceipt(ocrNew[m.index].fileName, m.totals);
      aiProcessingText.textContent = "กำลังตรวจสอบต่อ...";
      if (pick === null) {
        var cancelErr = new Error("ยกเลิกแล้ว — ไฟล์ \"" + ocrNew[m.index].fileName + "\" มีใบเสร็จหลายใบ กรุณาแยกเป็นไฟล์ละใบ หรือใช้ \"นำเข้าไฟล์สแกนทั้งโครงการ\"");
        cancelErr.userCancelled = true;
        throw cancelErr;
      }
      choices.push({ fileName: ocrNew[m.index].fileName, totals: m.totals, chosen: pick, method: "user" });
      if (pick === "all") {
        if (chosenAmount === null) chosenAmount = m.totals.reduce(function (a, b) { return a + b; }, 0);
        continue;
      }
      var kept = window.OcrClient.keepReceiptPages(current[m.index].ocrResult, pick);
      current = current.map(function (f, i) {
        return i === m.index ? Object.assign({}, f, { ocrResult: kept, text: window.OcrClient.textWithPages(kept), lines: kept.lines || [] }) : f;
      });
      if (chosenAmount === null) chosenAmount = pick;
    }
    var label = "ไฟล์มีใบเสร็จหลายใบ ผู้ใช้เลือก" + (choices.some(function (c) { return c.chosen === "all"; }) ? "รวมทุกใบ" : "ใบยอด " + baht(chosenAmount));
    return [{ ocrNew: current, chosenAmount: chosenAmount, multiReceiptChoices: choices, primaryIndex: multi[0].index, label: label, single: true }];
  }

  function fieldsFromOcr(ocrResult) {
    var fields = window.OcrClient.extractFields(ocrResult);
    return { confirmedAmount: fields.amount || "", confirmedDate: fields.date, confirmedCategory: "", confirmedVendorName: fields.vendorName };
  }

  // หยุดก่อนบันทึก: ยังไม่มีอะไรถูกเขียนลง Firestore หรือ Drive ตอนที่อ่านฟิลด์ (เขียนทีหลังจากนี้)
  function readFailed(message) {
    var err = new Error(message + " — ไม่ได้บันทึกใบเสร็จนี้ไว้ ไฟล์ที่เลือกไว้ยังอยู่ กดตรวจอีกครั้งได้เลย");
    err.plainMessage = true;
    return err;
  }

  // ไม่ถูกเรียกจากทางไหนแล้ว (2026-12-11) — เก็บไว้อ้างอิงแบบเดียวกับ window.mockRuleEngine ใน data.js
  // **ห้ามเรียกจากเส้นทางที่บันทึกใบเสร็จอีก**: ใบเสร็จที่กุขึ้นมาได้หมวดค่าใช้จ่ายจริง จึงถูกนับรวมเป็น
  // ยอดใช้ไปของรายการในประมาณการ และทำให้ใบเสร็จจริงใบถัดไปถูกตรวจเทียบกับยอดคงเหลือที่ผิด
  function randomAiData() {
    var category = window.RECEIPT_DATA.categories[Math.floor(Math.random() * window.RECEIPT_DATA.categories.length)];
    var amount = Math.round((Math.random() * 4700 + 100) * 100) / 100;
    var daysAgo = Math.floor(Math.random() * 14);
    var date = new Date();
    date.setDate(date.getDate() - daysAgo);
    var vendor = SAMPLE_VENDORS[Math.floor(Math.random() * SAMPLE_VENDORS.length)];
    return {
      confirmedAmount: amount,
      confirmedDate: date.toISOString().slice(0, 10),
      confirmedCategory: category,
      confirmedVendorName: vendor,
    };
  }

  function warn(message) {
    warningBox.textContent = message;
    warningBox.style.display = "block";
  }

  function clearWarning() {
    warningBox.style.display = "none";
  }

  function goToStep(n) {
    [1, 2, 3].forEach(function (i) {
      stepEl[i].hidden = i !== n;
      dotEl[i].classList.remove("is-current", "is-done");
      if (i < n) dotEl[i].classList.add("is-done");
      if (i === n) dotEl[i].classList.add("is-current");
    });
    window.scrollTo(0, 0);
  }

  var connectDriveButton = document.getElementById("connectDriveButton");
  if (SEND_IMAGES_TO_AI) {
    // ไม่มี OCR ในเครื่อง: ระบบส่งรูปเอกสารให้ AI อ่านเอง ข้อความต้องบอกตามจริง
    var processingIntro = document.getElementById("processingIntro");
    if (processingIntro) processingIntro.textContent = "ระบบให้ AI อ่านรูปใบเสร็จและเอกสารแนบ แล้วตรวจตามระเบียบและประมาณการโดยอัตโนมัติ ไม่มีขั้นตอนให้แก้ไขข้อมูลก่อน";
  }
  if (DEMO.skipGoogleDrive) {
    // โหมดสาธิตไม่เก็บไฟล์ขึ้น Drive จึงซ่อนปุ่มเชื่อมต่อไว้กันสับสน และบอกตามตรงว่าไฟล์ไม่ถูกเก็บไว้
    var driveConnectRow = document.getElementById("driveConnectRow");
    if (driveConnectRow) driveConnectRow.style.display = "none";
    var driveStep = document.getElementById("driveStep");
    if (driveStep) {
      driveStep.classList.remove("field-step");
      var driveStepTitle = driveStep.querySelector(".field-step__title");
      if (driveStepTitle) driveStepTitle.remove();
    }
    var driveHelpText = document.getElementById("driveHelpText");
    if (driveHelpText) {
      driveHelpText.textContent = "โหมดสาธิต: ไฟล์ที่แนบจะถูกส่งให้ AI อ่านเพื่อตรวจ แต่ไม่ถูกเก็บไว้ที่ไหน — กรุณาใช้เอกสารสมมติเท่านั้น" +
        (DEMO.maxChecks > 0 ? " · ทดลองตรวจได้ " + DEMO.maxChecks + " ใบต่อบัญชี" : "");
    }
  }
  var driveConnectStatus = document.getElementById("driveConnectStatus");

  function refreshDriveConnectStatus() {
    driveConnectStatus.textContent = window.googleDriveIsConnected() ? "เชื่อมต่อแล้ว" : "";
  }
  refreshDriveConnectStatus();

  connectDriveButton.addEventListener("click", async function () {
    connectDriveButton.disabled = true;
    connectDriveButton.textContent = "กำลังเชื่อมต่อ...";
    try {
      await window.googleDriveConnect();
      refreshDriveConnectStatus();
    } catch (err) {
      driveConnectStatus.innerHTML = '<span style="color:var(--color-error);">' + esc(err.message) + '</span>';
    } finally {
      connectDriveButton.disabled = false;
      connectDriveButton.textContent = "เชื่อมต่อ Google Drive";
    }
  });

  fileInput.addEventListener("change", function () {
    var files = Array.from(fileInput.files);
    var error = files.length > 0 ? validateFiles(files) : null;
    if (error) {
      fileStatusBox.innerHTML = '<span style="color:var(--color-error);">' + error + '</span>';
    } else if (files.length > 0) {
      fileStatusBox.textContent = "เลือกไว้ " + files.length + " ไฟล์ (" + files.map(function (f) { return f.name; }).join(", ") + ")";
    } else {
      fileStatusBox.textContent = "";
    }
  });

  // แปลงไฟล์หนึ่งไฟล์ (รูปภาพใช้ตรงๆ, pdf แปลงหน้าแรกเป็นรูปก่อนด้วย js/pdf-to-image.js) ให้เป็นไฟล์รูปภาพ
  // ที่ส่งให้ OCR/AI อ่านได้ — คืน null ถ้าแปลงไม่สำเร็จ
  async function toImageFile(file) {
    var ext = fileExtension(file.name);
    if (ext === "jpg" || ext === "jpeg" || ext === "png") return file;
    if (ext === "pdf") {
      try { return await window.convertPdfFirstPageToImageFile(file); } catch (err) { console.warn("แปลง PDF เป็นรูปไม่สำเร็จ", file.name, err); return null; }
    }
    return null;
  }

  // อ่านทุกไฟล์ที่แนบด้วย OCR ในเครื่อง (ถ้าเปิดอยู่) — เก็บผลดิบ (ข้อความ+confidence ทุกบรรทัด) ของ
  // ทุกไฟล์ไว้เสมอตามข้อกำหนด "ห้ามทิ้งผล OCR ดิบ" ไม่ว่าจะใช้ AI ต่อสำเร็จหรือไม่
  // PDF ส่งทั้งไฟล์ให้ OCR server ซึ่งอ่านครบทุกหน้า (ข้อความต่อกันตามลำดับหน้า) ไม่ใช่แค่หน้าแรก
  // ผล OCR ทุกไฟล์ถูกปิดข้อมูลส่วนบุคคลทันที (js/pii-mask.js, ป้ายชื่อชุดเดียวทั้งใบเสร็จ) — ข้อความดิบไม่ถูก
  // ส่งให้ AI และไม่ถูกบันทึกลง Firestore (ocrRaw เก็บข้อความที่ปิดแล้ว ตั้งแต่ 2026-11-29)
  async function ocrAllFiles(files, maskSession) {
    var ocrAvailable = window.OcrClient && await window.OcrClient.isAvailable();
    var results = [];
    for (var i = 0; i < files.length; i++) {
      if (!ocrAvailable || ALLOWED_EXTENSIONS.indexOf(fileExtension(files[i].name)) === -1) {
        results.push({ fileName: files[i].name, text: "", lines: [], ocrResult: null });
        continue;
      }
      try {
        // เลือก OCR รายหน้า (js/ocr-router.js): OpenThai ก่อน แล้วส่งหน้าที่มีลายมือให้ Typhoon
        var rawResult = await window.OcrRouter.read(files[i], { OcrClient: window.OcrClient, DocumentClassifier: window.DocumentClassifier }, {
          documentTypesById: documentTypesById,
          onProgress: function (msg) { aiProcessingText.textContent = files[i].name + ": " + msg; },
        });
        var ocrResult = window.PiiMask.maskOcrResult(rawResult, maskSession);
        results.push({ fileName: files[i].name, text: window.OcrClient.textWithPages(ocrResult), lines: ocrResult.lines || [], ocrResult: ocrResult,
          documentTypeHints: rawResult.documentTypeHints || [], ocrRouting: rawResult.routing || null });
      } catch (err) {
        // Typhoon ใช้ไม่ได้แต่มีหน้าที่ต้องอ่านลายมือ → หยุดทั้งการอัปโหลด (เจ้าของโครงการเลือก 2026-12-09)
        if (err.code === "TYPHOON_UNAVAILABLE") { err.userCancelled = true; throw err; }
        console.warn("OCR ในเครื่องอ่านไม่สำเร็จ", files[i].name, err);
        results.push({ fileName: files[i].name, text: "", lines: [], ocrResult: null });
      }
    }
    return results;
  }

  // เว็บสาธิตไม่มี OCR ในเครื่อง ตราประทับ ชื่อผู้ซื้อ และเลขผู้เสียภาษีจึงไม่อยู่ในข้อความที่ส่งไปตัดสิน
  // ต้องให้โมเดลดูรูปเอกสารเองตอนตัดสิน ไม่งั้นด่านพวกนี้จะตอบว่า "ไม่พบ" เสมอแม้เอกสารจะครบ
  // จำกัดจำนวนรูปไว้ เพราะรูป A4 1 ใบ ≈ 2,250 token (วัดด้วย count_tokens 2026-12-11)
  var MAX_VERDICT_IMAGES = 3;
  var AI_IMAGE_MAX_EDGE = 1568;

  // ย่อรูปก่อนส่ง: ปลายทางย่อเหลือด้านยาว 1568 px อยู่แล้ว ส่งใหญ่กว่านั้นไม่ได้อะไรเพิ่ม แต่คำขอจะโต
  // จนตัวกลางปฏิเสธได้ (proxy/worker.js มีเพดานขนาด body) และช้าบนเน็ตงานประชุม
  // ล้มเหลวเมื่อไหร่คืนไฟล์เดิมเสมอ ดีกว่าทำให้ทั้งการตรวจพัง
  function downscaleForAi(file) {
    return new Promise(function (resolve) {
      if (!window.URL || !window.URL.createObjectURL || !document.createElement("canvas").toBlob) return resolve(file);
      var url = URL.createObjectURL(file);
      var img = new Image();
      img.onload = function () {
        try {
          var scale = Math.min(1, AI_IMAGE_MAX_EDGE / Math.max(img.width, img.height));
          var canvas = document.createElement("canvas");
          canvas.width = Math.round(img.width * scale);
          canvas.height = Math.round(img.height * scale);
          canvas.getContext("2d").drawImage(img, 0, 0, canvas.width, canvas.height);
          canvas.toBlob(function (blob) {
            URL.revokeObjectURL(url);
            resolve(blob && blob.size < file.size ? new File([blob], file.name, { type: "image/jpeg" }) : file);
          }, "image/jpeg", 0.9);
        } catch (err) {
          URL.revokeObjectURL(url);
          console.warn("ย่อรูปไม่สำเร็จ ใช้ไฟล์เดิม", file.name, err);
          resolve(file);
        }
      };
      img.onerror = function () { URL.revokeObjectURL(url); resolve(file); };
      img.src = url;
    });
  }

  async function verdictImagesFor(files) {
    if (!SEND_IMAGES_TO_AI || !window.fileToDataUrl) return [];
    var urls = [];
    for (var i = 0; i < files.length && urls.length < MAX_VERDICT_IMAGES; i++) {
      try {
        var img = await toImageFile(files[i]); // pdf: หน้าแรกเท่านั้น (เท่ากับที่ใช้อ่านยอดเงินอยู่แล้ว)
        if (img) urls.push(await window.fileToDataUrl(await downscaleForAi(img)));
      } catch (err) {
        console.warn("เตรียมรูปให้ขั้นตอนตัดสินไม่สำเร็จ", files[i].name, err);
      }
    }
    return urls;
  }

  // ─── ขั้นตอนที่ 1 → 2 → 3 ทั้งหมดในปุ่มเดียว: อัปโหลด → OCR → AI/LLM → ตรวจตามระเบียบ → บันทึก ───
  // ไม่มีขั้นตอนให้ผู้ใช้แก้ไขผลที่อ่านได้ก่อนส่งตรวจอีกต่อไป (ตามทิศทางวิจัยใหม่)
  document.getElementById("step1Button").addEventListener("click", async function () {
    clearWarning();

    if (!privacyConsentAlreadyGiven && !privacyConsentCheckbox.checked) {
      warn("กรุณายอมรับเงื่อนไขเรื่องความเป็นส่วนตัวก่อนอัปโหลดใบเสร็จ");
      return;
    }
    if (!projectSelect.value) {
      warn("กรุณาเลือกโครงการวิจัยก่อน");
      return;
    }
    if (!await refreshEstimateNotice()) {
      warn("โครงการนี้ยังไม่มีประมาณการ — นำเข้าไฟล์ประมาณการก่อน แล้วจึงอัปโหลดใบเสร็จ");
      return;
    }
    var files = Array.from(fileInput.files);
    if (revision && files.length === 0) {
      warn("กรุณาแนบไฟล์ที่แก้ไขแล้วอย่างน้อย 1 ไฟล์");
      return;
    }
    // ไม่แนบไฟล์ = ไม่มีอะไรให้ตรวจ เดิมจะตกไปใช้ randomAiData() แล้วบันทึกใบเสร็จที่ระบบกุขึ้นเอง
    // ซึ่งได้หมวดค่าใช้จ่ายจริง จึงถูกจับคู่กับรายการในประมาณการและนับเป็นยอดใช้ไปของรายการนั้น
    // ทำให้ใบเสร็จจริงที่อัปทีหลังในรายการเดียวกันถูกตรวจเทียบกับยอดคงเหลือที่ผิด — ปิดทั้งสองเว็บ
    if (files.length === 0) {
      warn("กรุณาแนบไฟล์ใบเสร็จอย่างน้อย 1 ไฟล์");
      return;
    }
    var fileError = files.length > 0 ? validateFiles(files) : null;
    if (fileError) {
      warn(fileError);
      return;
    }
    if (files.length > 0 && !DEMO.skipGoogleDrive && !window.googleDriveIsConnected()) {
      warn('มีไฟล์แนบแต่ยังไม่ได้เชื่อมต่อ Google Drive (หรือหมดอายุแล้ว) — กดปุ่ม "เชื่อมต่อ Google Drive" ก่อนแล้วลองอีกครั้ง');
      return;
    }
    // ไม่ส่งรูปให้ AI (ค่าเริ่มต้น): ต้องอ่านด้วย OCR ในเครื่องก่อนเสมอ ไม่งั้นไม่มีอะไรให้ตรวจ
    if (files.length > 0 && !SEND_IMAGES_TO_AI && !(window.OcrClient && await window.OcrClient.isAvailable())) {
      warn("ยังต่อ OCR ในเครื่องไม่ได้ — เปิด OCR ก่อน (research/ocr/server.py) แล้วรีเฟรชหน้านี้ ระบบอ่านใบเสร็จในเครื่องและส่งออกเฉพาะข้อความที่ปิดข้อมูลส่วนบุคคลแล้ว");
      return;
    }

    if (DEMO.maxChecks > 0 && demoChecksUsed >= DEMO.maxChecks) {
      warn("โหมดสาธิตให้ทดลองตรวจได้ " + DEMO.maxChecks + " ใบต่อบัญชี และใช้ครบแล้ว — ข้อมูลตัวอย่างและผลตรวจที่มีอยู่ยังเปิดดูได้ทั้งหมด");
      return;
    }

    if (!privacyConsentAlreadyGiven) {
      privacyConsentAlreadyGiven = true;
      privacyConsentCard.style.display = "none";
      await db.collection("users").doc(user.uid).set(
        { privacyConsentAcceptedAt: firebase.firestore.FieldValue.serverTimestamp() },
        { merge: true }
      );
    }

    var step1Button = document.getElementById("step1Button");
    step1Button.disabled = true;
    goToStep(2);

    try {
      var projectId = projectSelect.value;
      var fundSourceId = projectFundSourceId[projectId];

      var mode = revision ? revisionMode() : null;
      var keepFields = mode === "append";
      // ฉบับแก้ไขแบบเพิ่มเอกสาร: ข้อความ OCR ของไฟล์เดิม (ปิดข้อมูลแล้ว) — ป้ายชื่อบุคคลของไฟล์ใหม่ต่อจากป้ายเดิม
      var stored = keepFields
        ? await window.ReceiptRecheck.storedOcr(revision.ref, revision.data, documentNames)
        : { files: [], classification: [] };
      var maskSession = stored.maskSession || window.PiiMask.createSession();

      // 1) OCR ทุกไฟล์ที่แนบในเครื่อง (OpenThai 2.0, research/ocr/server.py) แล้วปิดข้อมูลส่วนบุคคลทันที
      aiProcessingText.textContent = SEND_IMAGES_TO_AI ? "กำลังอ่านใบเสร็จและเอกสารแนบ..." : "กำลังอ่านใบเสร็จและเอกสารแนบด้วย OCR...";
      var ocrNew = await ocrAllFiles(files, maskSession);

      // 1b) ไฟล์เดียวมีใบเสร็จหลายใบ (ยอดรวมทั้งสิ้นต่างกัน) — แยกให้อัตโนมัติ (เจ้าของโครงการ 2026-11-29)
      //   (2026-11-29: PDF เดียวมีใบกำกับภาษี ฿5,575 และ ฿5,080 ฉบับแก้ไขของใบหนึ่งจึงอ่านยอดของอีกใบจนกลายเป็นใบซ้ำ)
      //   - ฉบับแก้ไข: จับคู่ใบเดิมเอง จากยอดเงินเดิม แล้วจากวันที่เดิม — จับคู่ไม่ได้จึงถามผู้ใช้
      //   - อัปโหลดใหม่: แยกเป็นใบเสร็จละรายการ (ไฟล์อื่นที่แนบมาด้วยใช้ประกอบทุกใบ)
      //     ถ้ามีหลายไฟล์ที่มีหลายใบในคราวเดียว แยกไม่ได้ชัดเจน จึงถามผู้ใช้ทีละไฟล์แบบเดิม
      var parts = await planReceiptParts(ocrNew, files);
      // ตรวจและบันทึกใบเสร็จหนึ่งใบ (หนึ่ง part) — ขั้น 2–7 เดิม
      // part: { ocrNew, chosenAmount, multiReceiptChoices, primaryIndex, label, single }
      async function processPart(part) {
      var ocrNew = part.ocrNew;
      var chosenAmount = part.chosenAmount;
      var multiReceiptChoices = part.multiReceiptChoices;
      // 2) อ่านยอดเงิน/วันที่/หมวด/ชื่อร้าน — ใช้ไฟล์รูปภาพแรก (หรือ pdf หน้าแรกที่แปลงแล้ว) ให้ AI
      // จริงอ่านถ้าตั้งค่าไว้ (js/receipt-ai.js) ไม่งั้นดึงจากข้อความ OCR ตรงๆ ไม่งั้นใช้ข้อมูลจำลอง
      //    ฉบับแก้ไขแบบเพิ่มเอกสาร: ไม่อ่านใหม่ ใช้ค่าที่บันทึกไว้ในใบเดิม
      var aiData;
      var aiModeNote;
      var usedRealAi = false;
      var primaryFile = files[part.primaryIndex] || files[0] || null;
      var primaryOcrResult = ocrNew[part.primaryIndex] && ocrNew[part.primaryIndex].ocrResult;
      var aiReady = window.AiClient && window.AiClient.isConfigured();
      if (!keepFields) aiProcessingText.textContent = "กำลังอ่านยอดเงิน วันที่ และหมวดค่าใช้จ่าย...";
      // ส่งรูปให้ AI เฉพาะเมื่อตั้ง PRIVACY_CONFIG.sendImagesToAi — ค่าเริ่มต้นส่งแค่ข้อความ OCR ที่ปิดข้อมูลแล้ว
      var primaryImageFile = !keepFields && primaryFile && SEND_IMAGES_TO_AI ? await toImageFile(primaryFile) : null;
      var primaryOcrText = primaryOcrResult ? window.OcrClient.textForAi(primaryOcrResult) : "";
      if (keepFields) {
        aiData = {
          confirmedAmount: revision.data.confirmedAmount, confirmedDate: revision.data.confirmedDate,
          confirmedCategory: revision.data.confirmedCategory, confirmedVendorName: revision.data.confirmedVendorName,
          confirmedItemSummary: revision.data.confirmedItemSummary || null,
        };
        aiModeNote = "ฉบับแก้ไข: เพิ่ม " + files.length + " ไฟล์ ตรวจรวมกับไฟล์เดิม ใช้ยอดเงิน วันที่ หมวด และร้านค้าของใบเดิม";
      } else if (aiReady && (primaryImageFile || primaryOcrText)) {
        try {
          aiData = await window.analyzeReceiptWithAI(primaryImageFile, window.RECEIPT_DATA.categories, primaryOcrText);
          aiModeNote = primaryImageFile
            ? "อ่านด้วย AI (" + window.AiClient.describe(null, true) + ") จากรูป" + (primaryOcrResult ? " ร่วมกับ OCR ในเครื่อง" : "") + " จากไฟล์ " + primaryFile.name
            : "อ่านด้วย AI (" + window.AiClient.describe(null, false) + ") จากข้อความ OCR ในเครื่องที่ปิดข้อมูลส่วนบุคคลแล้ว (ไม่ส่งรูป) จากไฟล์ " + primaryFile.name;
          usedRealAi = true;
        } catch (err) {
          // AI สะดุด (เน็ตหลุด โควต้าเต็ม ตอบผิดรูปแบบ) = หยุด ไม่บันทึกอะไรทั้งสิ้น (เจ้าของโครงการเลือก
          // 2026-12-11) เคยลองให้ตกไปใช้ข้อความ OCR อ่านแทน แต่ OCR บอกหมวดค่าใช้จ่ายไม่ได้ ใบที่ได้จึง
          // จับคู่กับประมาณการและระเบียบไม่ได้ ออกมาเป็น "ไม่เข้าเงื่อนไข" ทั้งที่ใบเสร็จอาจเบิกได้ปกติ —
          // ปนอยู่กับใบที่ "ไม่เข้าเงื่อนไข" จริงๆ แล้วแยกไม่ออกตอนวิเคราะห์ผลสำหรับวิทยานิพนธ์
          throw readFailed("AI อ่านใบเสร็จไม่สำเร็จ (" + err.message + ")");
        }
      } else if (primaryOcrResult) {
        aiData = fieldsFromOcr(primaryOcrResult);
        aiModeNote = "อ่านด้วย OCR ในเครื่อง (ไม่ใช้ AI) จากไฟล์ " + primaryFile.name + " — ไม่ได้ตั้งค่า AI จึงไม่มีหมวดค่าใช้จ่ายอัตโนมัติ";
      } else {
        // ไม่มีทั้ง AI และ OCR = อ่านเอกสารไม่ได้เลย หยุดดีกว่าบันทึกตัวเลขที่กุขึ้นมา
        throw readFailed("อ่านไฟล์ที่แนบมาไม่ได้ ยังไม่ได้ตั้งค่า AI และไม่ได้เปิด OCR ในเครื่อง");
      }
      if (revision && !keepFields) aiModeNote = "ฉบับแก้ไข (แทนที่ทั้งชุด): " + aiModeNote;

      // อ่านยอดไม่ได้ → null (ไม่ใช่ NaN) เพื่อให้หน้าจอแสดง "-" และ rule engine ตอบ INVALID_AMOUNT
      // ผู้ใช้เลือกยอดเองเพราะไฟล์มีหลายใบ — ใช้ยอดที่เลือก (ฉบับแก้ไขแบบเพิ่มเอกสารใช้ยอดเดิมอยู่แล้ว)
      if (chosenAmount !== null && !keepFields) {
        aiData.confirmedAmount = chosenAmount;
        aiModeNote += " — " + part.label;
      }
      var parsedAmount = parseFloat(aiData.confirmedAmount);
      var confirmedAmount = isFinite(parsedAmount) ? parsedAmount : null;
      var confirmedDate = isIsoDate(aiData.confirmedDate) ? aiData.confirmedDate : "";
      // ที่มาของวันที่ (เก็บไว้แยกผลที่ระบบอ่านเองกับที่ผู้ใช้กรอก ในงานวิจัย): ai / ocr / manual / previous / demo / null
      var dateSource = !confirmedDate ? null
        : keepFields ? "previous"
        : usedRealAi ? "ai"
        : (primaryOcrResult && aiModeNote.indexOf("OCR ในเครื่อง (ไม่ใช้ AI)") !== -1) ? "ocr" : "demo";
      // อ่านวันที่ไม่ได้ (เช่น เขียนด้วยลายมือ) → ให้ผู้ใช้กรอกเองเฉพาะกรณีนี้ (เจ้าของโครงการ 2026-11-29)
      // ข้ามได้ — ข้อระยะเวลาสัญญาจะเป็น "ยังไม่ได้ตรวจ"
      if (!confirmedDate && !keepFields && files.length > 0) {
        aiProcessingText.textContent = "อ่านวันที่ในใบเสร็จไม่ได้" + (part.single ? "" : " (" + part.label + ")") + " — รอกรอกวันที่ด้านล่าง";
        var manualDate = await askManualDate();
        if (manualDate) {
          confirmedDate = manualDate;
          dateSource = "manual";
          aiModeNote += " — วันที่ในใบเสร็จกรอกโดยผู้ใช้ (ระบบอ่านไม่ได้)";
        } else {
          aiModeNote += " — อ่านวันที่ในใบเสร็จไม่ได้ และผู้ใช้ข้ามการกรอก";
        }
        aiProcessingText.textContent = "กำลังตรวจสอบต่อ...";
      }
      var confirmedCategory = aiData.confirmedCategory || "";
      var confirmedVendorName = aiData.confirmedVendorName || "";
      // ชื่อรายการที่ซื้อ (ชื่อที่แสดงของใบเสร็จ) — มีเฉพาะเมื่อ AI อ่าน หรือฉบับแก้ไขใช้ของเดิม
      var confirmedItemSummary = aiData.confirmedItemSummary || null;

      // 3) เดาประเภทเอกสารของทุกไฟล์ที่แนบ + เช็คความครบของเอกสารประกอบแบบอัตโนมัติ (js/receipt-pipeline.js
      // — โมดูลเดียวกับที่ batch runner ใน research/batch/ ใช้ เพื่อไม่ให้ตรรกะสองที่เพี้ยนไปจากกัน)
      //    ฉบับแก้ไขแบบเพิ่มเอกสาร: ไฟล์เดิม (ข้อความ OCR + ประเภทที่เดาไว้แล้ว) ต่อด้วยไฟล์ใหม่
      aiProcessingText.textContent = "กำลังตรวจสอบความครบของเอกสารประกอบ...";
      var classificationNew = window.ReceiptPipeline.classifyAttachedFiles(ocrNew, documentTypesById, window.DocumentClassifier);
      var merged = window.ReceiptPipeline.revisionInputs(keepFields ? "append" : "replace", stored, ocrNew, classificationNew);
      var ocrByFile = merged.ocrByFile;
      var classification = merged.classification;
      var ocrTextCombined = ocrByFile.map(function (f) { return f.fileName + ":\n" + (f.text || "(OCR อ่านไม่ได้/ไม่ได้เปิด OCR)"); }).join("\n\n");
      var evidence = window.ReceiptPipeline.buildEvidence(ocrByFile, classification, window.DocumentClassifier);

      // 4) จับคู่กับรายการในประมาณการของโครงการ (ถ้ามี) จากหมวดที่อ่านได้
      var budget = await matchBudget(projectId, confirmedCategory);

      var summaryAmountValue = parseFloat(document.getElementById("summaryAmount").value);
      var summary = isNaN(summaryAmountValue) || !part.single ? undefined : { amount: summaryAmountValue };

      // 5) ตรวจตามระเบียบ — รัน rule-engine เสมอ (ใช้คำนวณกลุ่มประมาณการ/เอกสาร + เก็บไว้ตรวจสอบย้อนหลัง)
      aiProcessingText.textContent = "กำลังตรวจสอบตามระเบียบแหล่งทุน...";
      // ชื่อโครงการที่อัปโหลด — เทียบกับชื่อผู้ซื้อบนหลักฐานการเงิน (ชื่อโครงการ โดย หัวหน้าโครงการ)
      var uploadProjectName = projectSelect.options[projectSelect.selectedIndex].textContent;
      var ruleCheckResult = await checkWithRuleEngine(fundSourceId, confirmedCategory, confirmedAmount, evidence, budget, summary,
        confirmedDate || null, { name: uploadProjectName, ocrText: ocrTextCombined }, projectContract[projectId],
        { taxInvoiceText: window.ReceiptPipeline.taxInvoiceText(ocrByFile, classification) }); // เลขผู้เสียภาษีผู้ซื้อ (ใบกำกับภาษีเต็มรูปแบบ)

      // 6) ถ้า verdictMode เป็น 'llm' (ค่าเริ่มต้น) ให้ LLM ตัดสิน pass/fail เองจากผล OCR + ระเบียบ แทน
      // ผลของ rule-engine ข้างบน (ซึ่งยังเก็บไว้ใน ruleCheck เพื่อเทียบ/ตรวจสอบย้อนหลังเสมอ) — เรียกไม่
      // สำเร็จ/ยังไม่ได้ตั้งค่า AI ก็ fallback กลับไปใช้ผลของ rule-engine แทน
      var llmResult = null;
      if (VERDICT_MODE === "llm") {
        aiProcessingText.textContent = SEND_IMAGES_TO_AI
          ? "กำลังให้ AI ตรวจรูปเอกสารเทียบกับระเบียบและประมาณการ..."
          : "กำลังให้ AI ตัดสินผลจากระเบียบ ประมาณการ และข้อความ OCR...";
        var ruleSetForLlm = await getRuleSet(fundSourceId);
        var verdictImageUrls = await verdictImagesFor(files);
        var estimate = await estimateWithSpent(projectId);
        llmResult = ruleSetForLlm
          ? await window.LlmVerdict.evaluateWithLlm(ocrTextCombined, ruleSetForLlm, documentNames, { category: confirmedCategory, amount: confirmedAmount, date: confirmedDate || null, projectName: uploadProjectName, contract: projectContract[projectId], estimate: estimate }, { config: window.AI_CONFIG, images: verdictImageUrls })
          : { verdict: null, issues: [], rule_refs: [], recommendation: "", raw: null, model: null, promptVersion: window.LlmVerdict.PROMPT_VERSION, durationMs: 0, error: "ไม่พบแหล่งทุนของโครงการนี้" };
      }
      var decided = window.ReceiptPipeline.decideVerdict(VERDICT_MODE, ruleCheckResult, llmResult, window.RuleEngine.STATUS);
      var finalStatus = decided.status;
      var finalExplanation = decided.explanation;

      // 7) บันทึกใบเสร็จ — เก็บผลดิบของทุกขั้นแยกกันเสมอ (ocrRaw, documentClassification, llmVerdict,
      // ruleCheck) เพื่อย้อนวิเคราะห์ว่าความผิดพลาดเกิดที่ขั้นไหนได้ ไม่ทิ้งอะไรแม้ขั้นนั้นจะ fallback
      // ใบที่ยอดและวันที่เดียวกันในโครงการนี้มีอยู่แล้ว → อาจเป็นใบซ้ำ ถามก่อนบันทึก (2026-11-29)
      if (confirmedAmount !== null) {
        var sameAmount = await projectRefFor(projectId).collection("receipts").where("confirmedAmount", "==", confirmedAmount).get();
        var dup = sameAmount.docs.filter(function (d) {
          return (!revision || d.id !== revision.ref.id) && (!confirmedDate || !d.data().confirmedDate || d.data().confirmedDate === confirmedDate);
        })[0];
        if (dup) {
          aiProcessingText.textContent = "พบใบเสร็จที่อาจซ้ำ — รอเลือกด้านล่าง";
          var saveAnyway = await askDuplicate(dup.id, confirmedAmount, dup.data().confirmedDate || null, part.single ? "" : part.label);
          aiProcessingText.textContent = "กำลังตรวจสอบต่อ...";
          // ข้ามใบนี้ (ใบอื่นในไฟล์เดียวกันยังตรวจต่อ) — ไม่บันทึก ไม่อัปโหลดไฟล์
          if (!saveAnyway) return { skipped: true, duplicateOf: dup.id, values: { confirmedAmount: confirmedAmount, confirmedDate: confirmedDate } };
        }
      }

      aiProcessingText.textContent = "กำลังบันทึกข้อมูลใบเสร็จ...";
      var receiptRef = revision
        ? revision.ref
        : db.collection("users").doc(user.uid).collection("projects").doc(projectId).collection("receipts").doc(await nextReceiptId());

      var receiptFields = {
        projectId: projectId,
        confirmedAmount: confirmedAmount,
        confirmedDate: confirmedDate,
        // ai / ocr / manual (ผู้ใช้กรอกเพราะระบบอ่านไม่ได้) / previous (ฉบับแก้ไขใช้ของเดิม) / demo / null
        dateSource: dateSource,
        // ไฟล์ที่มีใบเสร็จหลายใบ: ยอดทั้งหมดที่พบและใบที่ผู้ใช้เลือก (null = ไม่มีไฟล์แบบนี้)
        multiReceiptChoice: multiReceiptChoices.length ? multiReceiptChoices : null,
        confirmedCategory: confirmedCategory,
        confirmedVendorName: confirmedVendorName,
        confirmedItemSummary: confirmedItemSummary,
        status: finalStatus,
        aiExplanation: finalExplanation,
        verdictMode: VERDICT_MODE,
        aiModeNote: aiModeNote,
        // ที่มาของคำตัดสินของ rule-engine (เสมอ ไม่ว่า verdictMode จะเป็นอะไร) — ใช้ตรวจย้อนหลังและ
        // เทียบกับผลของเจ้าหน้าที่การเงินในการประเมินผล (Stage B)
        ruleCheck: {
          engineVersion: ruleCheckResult.engineVersion,
          reasonCode: ruleCheckResult.reasonCode,
          autoVerified: ruleCheckResult.autoVerified,
          fundSourceId: ruleCheckResult.fundSourceId,
          ruleVersionId: ruleCheckResult.ruleVersionId,
          ruleItemId: ruleCheckResult.ruleItemId,
          status: ruleCheckResult.status,
          explanation: ruleCheckResult.explanation,
          findings: ruleCheckResult.findings.map(function (f) { return { code: f.code, message: f.message }; }),
        },
        // ผล LLM ดิบทั้งก้อน (null ถ้า verdictMode เป็น 'rule') — เก็บไว้เสมอตามข้อกำหนด "ห้ามทิ้ง"
        llmVerdict: window.LlmVerdict.record(llmResult),
        // ผล OCR ดิบของทุกไฟล์ที่แนบ (ข้อความ+confidence ทุกบรรทัด) — เก็บไว้เสมอไม่ว่าจะใช้ต่อสำเร็จหรือไม่
        //   ตั้งแต่ 2026-11-29 เป็นข้อความที่ปิดข้อมูลส่วนบุคคลแล้ว (piiMaskVersion) ข้อความดิบไม่ออกจากเครื่อง
        //   documentTypeHints/ocrRouting (2026-12-09): ประเภทเอกสารจากรอบ OpenThai และ OCR ที่ใช้กับแต่ละหน้า
        ocrRaw: ocrByFile.map(function (f) {
          var entry = { fileName: f.fileName, text: f.text, lines: f.lines };
          var hints = window.ReceiptPipeline.documentTypeHintsOf(f);
          if (hints.length) entry.documentTypeHints = hints;
          var routing = f.ocrResult && f.ocrResult.routing;
          if (routing) {
            var keptPages = f.ocrResult.keptPages;
            entry.ocrRouting = keptPages ? routing.filter(function (p) { return keptPages.indexOf(p.page) !== -1; }) : routing;
          } else if (f.ocrRouting) entry.ocrRouting = f.ocrRouting;
          return entry;
        }),
        piiMaskVersion: window.PiiMask.VERSION,
        // เครื่องอ่านที่ใช้กับไฟล์ของใบนี้ (OpenThai / Typhoon) — null = ไม่ได้ OCR
        ocrEngine: ocrNew.some(function (f) { return f.ocrResult; }) ? (ocrNew.filter(function (f) { return f.ocrResult; })[0].ocrResult.engine || window.OcrClient.engineName() || null) : null,
        // false = ชื่อบุคคลไม่ถูกปิด (PRIVACY_CONFIG.maskNames: false ช่วงทดสอบเอกสารสมมติ) — แยกใบเหล่านี้ออกได้ในงานวิจัย
        piiNamesMasked: !maskSession.keepNames,
        // ประเภทเอกสารที่เดาได้ของแต่ละไฟล์ (heuristic, ดู js/document-classifier.js) — null = เดาไม่ได้
        documentClassification: classification,
        // null = โครงการยังไม่มีประมาณการ หรือไม่มีรายการไหนตรงกับหมวดที่อ่านได้ (ดู ruleCheck.reasonCode แยกสองกรณี)
        budgetLineId: ruleCheckResult.budgetLineId || null,
        // ยอดที่นักวิจัยลงไว้ในใบสรุปรายรับ-จ่าย (null = ไม่ได้กรอก จึงไม่ได้เทียบ)
        summaryAmount: summary ? summary.amount : null,
        // เอกสาร/การยืนยันที่เดาได้อัตโนมัติจากไฟล์ที่แนบ (ไม่ใช่ที่ผู้ใช้ติ๊กเองอีกต่อไป)
        providedDocumentTypeIds: evidence.documentTypeIds,
        confirmedAttestations: evidence.attestationIds,
      };

      // ไฟล์เดิมของใบนี้ (ฉบับแก้ไขเท่านั้น) — อ่านไว้ก่อนเพิ่มไฟล์ใหม่ เพื่อแยกเก่ากับใหม่ได้
      var oldFilesSnap = revision ? await receiptRef.collection("files").get() : null;
      var revisionNumber = revision ? (revision.data.revisionCount || 0) + 1 : 0;
      var nextSortOrder = 1;
      if (oldFilesSnap) oldFilesSnap.forEach(function (d) { nextSortOrder = Math.max(nextSortOrder, (d.data().sortOrder || 0) + 1); });

      if (revision) {
        // ใบเดิม รหัสเดิม — ผลเดิมต่อท้ายใน verdictHistory ก่อนเขียนผลใหม่ (importBatchId ยังอยู่ แต่ ocrRaw
        // ที่บันทึกตอนนี้มีข้อความของทุกไฟล์ที่ใช้ตรวจแล้ว การตรวจซ้ำจึงใช้ ocrRaw)
        receiptFields.revisionCount = revisionNumber;
        receiptFields.revisedAt = firebase.firestore.FieldValue.serverTimestamp();
        receiptFields.verdictHistory = firebase.firestore.FieldValue.arrayUnion(
          window.ReceiptPipeline.revisionSnapshot(revision.data, mode, revisionNumber));
        await receiptRef.update(receiptFields);
      } else {
        receiptFields.isExported = false;
        receiptFields.ownerUserId = user.uid;
        receiptFields.uploadedAt = firebase.firestore.FieldValue.serverTimestamp();
        await receiptRef.set(receiptFields);
      }

      // ไฟล์ใหม่อยู่ท้าย classification เสมอ (ไฟล์เดิมของฉบับแก้ไขแบบเพิ่มเอกสารอยู่ข้างหน้า)
      var firstNewIndex = classification.length - files.length;
      for (var i = 0; i < files.length; i++) {
        var file = files[i];
        // โหมดสาธิต: ไม่เก็บไฟล์จริงขึ้น Drive (คนนอกไม่ได้ผูกบัญชี Drive ของตัวเอง) เก็บแค่ชื่อไฟล์ไว้ดู
        var driveFile = null;
        if (!DEMO.skipGoogleDrive) {
          aiProcessingText.textContent = "กำลังอัปโหลดไฟล์ขึ้น Google Drive " + (i + 1) + "/" + files.length + "...";
          driveFile = await window.googleDriveUploadReceiptFile(file, receiptRef.id);
        }
        var c = classification[firstNewIndex + i];

        var fileDoc = {
          originalFileName: file.name,
          fileType: fileExtension(file.name),
          fileSizeBytes: file.size,
          fileReference: driveFile ? driveFile.webViewLink : null,
          driveFileId: driveFile ? driveFile.id : null,
          sortOrder: nextSortOrder + i,
          documentTypeId: (c && c.documentTypeId) || null,
          uploadedAt: firebase.firestore.FieldValue.serverTimestamp(),
        };
        if (revision) fileDoc.revision = revisionNumber;
        await receiptRef.collection("files").add(fileDoc);
      }

      // แทนที่ทั้งชุด: ไฟล์เดิมไม่ลบ (ยังอยู่ใน Drive และใช้ย้อนดูได้) แค่ทำเครื่องหมายว่าถูกแทนที่แล้ว
      // หน้ารายการไม่แสดงไฟล์ที่มี supersededAt — ทำหลังอัปโหลดไฟล์ใหม่สำเร็จ ถ้าอัปโหลดล้ม ไฟล์เดิมยังแสดงอยู่
      if (revision && !keepFields && oldFilesSnap && !oldFilesSnap.empty) {
        var supersede = db.batch();
        oldFilesSnap.forEach(function (d) {
          if (!d.data().supersededAt) {
            supersede.update(d.ref, { supersededAt: firebase.firestore.FieldValue.serverTimestamp(), supersededByRevision: revisionNumber });
          }
        });
        await supersede.commit();
      }

      // Level 2 agentic AI (js/receipt-check-agent.js) อธิบายผลของ rule-engine เพิ่มเติม — มีความหมาย
      // เฉพาะตอน verdictMode เป็น 'rule' เท่านั้น (ตอน 'llm' คำอธิบาย/คำแนะนำมาจาก js/llm-verdict.js
      // โดยตรงอยู่แล้ว เรียก agent ซ้ำจะเอาคำอธิบายของผล rule-engine ไปทับคำแนะนำของ LLM โดยไม่ได้ตั้งใจ)
      if (VERDICT_MODE !== "llm") {
        try {
          aiProcessingText.textContent = "กำลังให้ AI อธิบายผลตรวจและวิธีแก้ไข...";
          var enrichedExplanation = await window.runReceiptCheckAgent({
            receiptRef: receiptRef,
            evidenceChainId: ruleCheckResult.evidenceChainId,
            category: confirmedCategory,
            amount: confirmedAmount,
            deterministicResult: ruleCheckResult,
          });
          finalExplanation = enrichedExplanation;
          await receiptRef.update({ aiExplanation: enrichedExplanation });
        } catch (agentErr) {
          console.warn("AI agent อธิบายเพิ่มเติมไม่สำเร็จ (ใช้ผลตรวจแบบไม่มีคำอธิบายเสริม):", agentErr);
        }
      }

      var projectName = projectSelect.options[projectSelect.selectedIndex].textContent;
      if (revision) {
        aiModeNote = "ใบเสร็จ " + revision.id + " ฉบับแก้ไขครั้งที่ " + revisionNumber + " · ผลก่อนแก้ไข: " +
          (revision.data.status || "-") + " (เก็บไว้ในประวัติ) · " + aiModeNote;
      }
      return {
        receiptId: receiptRef.id,
        values: { confirmedAmount: confirmedAmount, confirmedDate: confirmedDate, confirmedCategory: confirmedCategory, confirmedVendorName: confirmedVendorName, confirmedItemSummary: confirmedItemSummary },
        checkResult: { status: finalStatus, aiExplanation: finalExplanation },
        projectName: projectName, aiModeNote: aiModeNote, classification: classification, usedRealAi: usedRealAi,
      };
      }

      var results = [];
      for (var pi = 0; pi < parts.length; pi++) {
        if (parts.length > 1) aiProcessingText.textContent = "กำลังตรวจใบเสร็จที่ " + (pi + 1) + "/" + parts.length + " (" + parts[pi].label + ")...";
        results.push(await processPart(parts[pi]));
      }
      if (DEMO.maxChecks > 0 && results.length) {
        demoChecksUsed += results.length;
        db.collection("users").doc(user.uid)
          .set({ demoCheckCount: firebase.firestore.FieldValue.increment(results.length) }, { merge: true })
          .catch(function (err) { console.warn("บันทึกจำนวนครั้งที่ใช้ในโหมดสาธิตไม่สำเร็จ", err); });
      }
      showCheckResults(results);
      goToStep(3);
    } catch (err) {
      goToStep(1);
      // ผู้ใช้ยกเลิกเอง ไม่ใช่ระบบผิดพลาด — ไม่ต้องบอกให้เช็ค Firestore/Drive
      warn(err.userCancelled || err.plainMessage
        ? err.message
        : "ประมวลผลไม่สำเร็จ: " + err.message +
          (DEMO.enabled ? " — ลองอีกครั้ง หรือรีเฟรชหน้านี้แล้วอัปโหลดใหม่" : " (เช็ค Firestore Rules หรือการเชื่อมต่อ Google Drive ว่าเปิดให้เขียนได้หรือยัง)"));
    } finally {
      step1Button.disabled = false;
    }
  });


  function esc(s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }

  function formatCurrency(amount) {
    if (typeof amount !== "number") return "-";
    return "฿" + amount.toLocaleString("th-TH", { minimumFractionDigits: 2 });
  }

  // ผลของทุกใบที่บันทึกในการอัปโหลดครั้งนี้ (แยกอัตโนมัติได้หลายใบ)
  function showCheckResults(results) {
    var saved = results.filter(function (r) { return !r.skipped; });
    var skipped = results.filter(function (r) { return r.skipped; });
    var html = "";
    if (results.length > 1) {
      html += '<div class="banner banner--info"><p class="text-body">ไฟล์ที่อัปโหลดมีใบเสร็จ ' + results.length + ' ใบ ระบบแยกเป็นใบเสร็จละรายการให้แล้ว' +
        (saved.length ? ': ' + saved.map(function (r) { return esc(r.receiptId) + (r.values.confirmedItemSummary ? " " + esc(r.values.confirmedItemSummary) : "") + " " + esc(formatCurrency(r.values.confirmedAmount)) + " (" + esc(r.checkResult.status) + ")"; }).join(", ") : "") +
        '</p></div>';
    }
    if (skipped.length) {
      html += '<div class="banner banner--warning"><p class="text-body">ไม่ได้บันทึก ' + skipped.length + ' ใบ เพราะเลือกไม่บันทึกใบที่อาจซ้ำ: ' +
        skipped.map(function (r) { return esc(formatCurrency(r.values.confirmedAmount)) + " (ซ้ำกับ " + esc(r.duplicateOf) + ")"; }).join(", ") +
        ' — ถ้าเป็นใบเดิมที่แก้ไขแล้ว ให้ใช้ปุ่ม "ส่งฉบับแก้ไข" ของใบนั้น</p></div>';
    }
    saved.forEach(function (r) {
      showCheckResult(r.values, r.checkResult, r.projectName, r.aiModeNote, r.classification, r.usedRealAi);
      html += document.getElementById("checkResult").innerHTML;
    });
    document.getElementById("checkResult").innerHTML = html;
  }

  function showCheckResult(values, checkResult, projectName, aiModeNote, classification, usedRealAi) {
    document.getElementById("verdictModeNote").textContent = VERDICT_MODE === "llm"
      ? "ผลนี้ AI เป็นผู้ตัดสิน จากข้อความในเอกสารที่แนบ เทียบกับประมาณการของโครงการและระเบียบของแหล่งทุนที่บันทึกไว้ในระบบ — ไม่มีขั้นตอนให้แก้ไขข้อมูลก่อนตรวจ"
      : "Rule Engine เป็นผู้ตัดสินผล คำอธิบายด้านล่างเป็นภาษาที่เข้าใจง่าย ไม่ใช่ศัพท์บัญชี";

    var chipClass = STATUS_CHIP_CLASS[checkResult.status] || "chip-status--pending";
    var calloutKind = STATUS_CALLOUT_KIND[checkResult.status] || "reject";

    var docLines = classification.filter(function (c) { return c.documentTypeId; })
      .map(function (c) { return esc(c.fileName) + " → " + esc(documentNames[c.documentTypeId] || c.documentTypeId); }).join("<br>");

    document.getElementById("checkResult").innerHTML =
      '<div class="receipt-entry">' +
        '<div class="receipt-card">' +
          '<div class="receipt-card__thumb"><svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 2v20l2-1 2 1 2-1 2 1 2-1 2 1 2-1 2 1V2l-2 1-2-1-2 1-2-1-2 1-2-1-2 1Z"/><path d="M8 8h8M8 12h8M8 16h5"/></svg></div>' +
          '<div class="receipt-card__body">' +
            (values.confirmedItemSummary ? '<div class="receipt-card__title">' + esc(values.confirmedItemSummary) + '</div>' : '') +
            '<div class="receipt-card__amount">' + esc(formatCurrency(values.confirmedAmount)) + '</div>' +
            '<div class="receipt-card__meta">' + esc(projectName) + ' · ' + esc(thaiDate(values.confirmedDate) || "ไม่ทราบวันที่") + ' · ' + esc(values.confirmedCategory) + ' · ' + esc(values.confirmedVendorName) + '</div>' +
            (usedRealAi ? '<div class="chip-neutral" style="margin-top:6px;">AI suggestion</div>' : '') +
          '</div>' +
          '<div class="receipt-card__status"><span class="chip-status ' + chipClass + '">' + esc(checkResult.status) + '</span></div>' +
        '</div>' +
        '<div class="rule-callout rule-callout--' + calloutKind + '">' +
          '<p class="rule-callout__explain">' + esc(window.ReceiptPipeline.humanizeAdvice(checkResult.aiExplanation, window.ReceiptPipeline.referenceNames(window.RECEIPT_DATA))) + '</p>' +
        '</div>' +
        '<p class="text-small" style="color:var(--color-content-secondary);">' + esc(aiModeNote) + '</p>' +
        (docLines ? '<p class="text-small" style="color:var(--color-content-secondary);">เอกสารที่ตรวจพบ:<br>' + docLines + '</p>' : '') +
      '</div>';
  }

  // ─── ขั้นตอนที่ 3 → เริ่มใหม่ ───
  document.getElementById("uploadAgainButton").addEventListener("click", function () {
    // หลังส่งฉบับแก้ไข เริ่มอัปโหลดใบใหม่ของโครงการเดิมแบบปกติ (ไม่อยู่ในโหมดฉบับแก้ไขแล้ว)
    if (revision) {
      location.href = "new-receipt.html?projectId=" + encodeURIComponent(projectSelect.value);
      return;
    }
    clearWarning();
    projectSelect.value = "";
    fileInput.value = "";
    fileStatusBox.textContent = "";
    document.getElementById("summaryAmount").value = "";
    goToStep(1);
  });
})();
