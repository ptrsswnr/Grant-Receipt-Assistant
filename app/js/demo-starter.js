// ─────────────────────────────────────────────────────────────
// js/demo-starter.js — ใส่ "โครงการตัวอย่าง" ให้บัญชีที่เพิ่งสมัครในเว็บเดโม
//
// ใช้เฉพาะเมื่อ DEMO_CONFIG.enabled เป็น true (ดู js/demo-config.js)
// แนวคิด: กรรมการ/ผู้สนใจสมัครบัญชีของตัวเอง แล้วได้ชุดข้อมูลของตัวเองทันที — เล่นแยกกันคนละชุด
// ไม่ต้องแชร์บัญชีเดียวกัน ใครลบข้อมูลตัวเองทิ้งก็กระทบแค่ตัวเอง และกดสร้างใหม่ได้เสมอ
//
// เขียนลง users/{uid}/projects/project001 พร้อม budgetLines (ประมาณการตามแบบ 17.2) และใบเสร็จ
// ตัวอย่าง 4 ใบที่ครบทั้ง 4 สถานะของระบบ เพื่อให้หน้า "ประมาณการและใบเสร็จ" มีของให้ดูตั้งแต่แรก
//
// ข้อมูลทั้งหมดในไฟล์นี้เป็นข้อมูลสมมติ ไม่ใช่โครงการหรือใบเสร็จจริงของใคร
// หมายเหตุ: ระเบียบ/กฎ (fundSources, ruleItems, evidenceChains, documentTypes) ไม่ได้เขียนที่นี่
// เพราะเป็นข้อมูลกลางที่ทุกบัญชีใช้ร่วมกันและเขียนได้เฉพาะบัญชี admin — ต้อง seed ไว้ก่อนแล้วครั้งเดียว
// ที่หน้า seed.html (ปุ่ม "อัปเดตเฉพาะระเบียบ/กฎ")
// ─────────────────────────────────────────────────────────────

window.DemoStarter = (function () {
  var PROJECT_ID = "project001";
  var FUND_SOURCE_ID = "fundsource002";

  var PROJECT = {
    projectName: "การพัฒนาผลิตภัณฑ์เครื่องดื่มจากชาอัสสัมสำหรับผู้สูงอายุ",
    fundSourceId: FUND_SOURCE_ID,
    contractStartDate: "2026-10-01",
    contractEndDate: "2027-09-30",
  };

  // ประมาณการตามแบบ 17.2 — ตัวคูณเขียนแบบเดียวกับที่กรอกในไฟล์จริง เพราะระบบใช้ตัวคูณคำนวณ
  // "อัตรา x จำนวน" เวลาตรวจรายการประเภทต่อหน่วย (เช่น ชั่วโมง/กิโลเมตร)
  var BUDGET_LINES = [
    { group: "หมวดค่าตอบแทน", itemName: "ค่าตอบแทนนักศึกษาช่วยงาน (วิชาการ)", multiplierText: "60 บาท x 100 ชม.", unitPrice: 60, quantity: 100, installmentAmounts: [2400, 2400, 1200], total: 6000, ruleCategory: "ค่าตอบแทนนักศึกษาช่วยงาน (วิชาการ)" },
    { group: "หมวดค่าตอบแทน", itemName: "ค่าตอบแทนอาสาสมัคร/ผู้ให้ข้อมูล", multiplierText: "100 บาท x 50 คน", unitPrice: 100, quantity: 50, installmentAmounts: [2000, 2000, 1000], total: 5000, ruleCategory: "ค่าตอบแทนอาสาสมัคร/ผู้ให้ข้อมูล" },
    { group: "หมวดค่าใช้สอย", itemName: "ค่าเบี้ยเลี้ยงเดินทาง", multiplierText: "350 บาท x 2 คน x 6 วัน", unitPrice: 350, quantity: 12, installmentAmounts: [1680, 1680, 840], total: 4200, ruleCategory: "ค่าเบี้ยเลี้ยงเดินทาง" },
    { group: "หมวดค่าใช้สอย", itemName: "ค่าที่พัก (โรงแรม)", multiplierText: "1,800 บาท x 2 คน x 5 คืน", unitPrice: 1800, quantity: 10, installmentAmounts: [7200, 7200, 3600], total: 18000, ruleCategory: "ค่าที่พัก (โรงแรม)" },
    { group: "หมวดค่าใช้สอย", itemName: "ค่าพาหนะส่วนตัว (ต่อกิโลเมตร)", multiplierText: "4 บาท x 200 กม. x 6 ครั้ง", unitPrice: 4, quantity: 1200, installmentAmounts: [1920, 1920, 960], total: 4800, ruleCategory: "ค่าพาหนะส่วนตัว (ต่อกิโลเมตร)" },
    { group: "หมวดค่าใช้สอย", itemName: "ค่าอาหารกลางวัน (ประชุม/อบรม)", multiplierText: "150 บาท x 20 คน x 2 มื้อ", unitPrice: 150, quantity: 40, installmentAmounts: [2400, 2400, 1200], total: 6000, ruleCategory: "ค่าอาหารกลางวัน (ประชุม/อบรม)" },
    { group: "หมวดค่าใช้สอย", itemName: "ค่าจ้างเหมาวิเคราะห์ข้อมูล", multiplierText: "เหมาจ่าย", unitPrice: null, quantity: null, installmentAmounts: [10000, 10000, 5000], total: 25000, ruleCategory: "ค่าจ้างเหมาบริการ" },
    { group: "หมวดค่าใช้สอย", itemName: "ค่าธรรมเนียมการขอจริยธรรมการวิจัยในมนุษย์", multiplierText: "1,500 บาท x 1 โครงการ", unitPrice: 1500, quantity: 1, installmentAmounts: [1500, 0, 0], total: 1500, ruleCategory: "ค่าธรรมเนียมการขอจริยธรรมการวิจัยในมนุษย์" },
    { group: "หมวดค่าวัสดุ", itemName: "ค่าวัสดุคอมพิวเตอร์", multiplierText: "เหมาจ่าย", unitPrice: null, quantity: null, installmentAmounts: [6000, 6000, 3000], total: 15000, ruleCategory: "ค่าวัสดุคอมพิวเตอร์" },
    { group: "หมวดค่าวัสดุ", itemName: "ค่าวัสดุสำนักงาน", multiplierText: "เหมาจ่าย", unitPrice: null, quantity: null, installmentAmounts: [3200, 3200, 1600], total: 8000, ruleCategory: "ค่าวัสดุสำนักงาน" },
    { group: "หมวดค่าสาธารณูปโภค", itemName: "ค่าสาธารณูปโภค", multiplierText: "เหมาจ่าย", unitPrice: null, quantity: null, installmentAmounts: [1200, 1200, 600], total: 3000, ruleCategory: "ค่าสาธารณูปโภค" },
  ];

  // ใบเสร็จตัวอย่าง — เลือกให้ครบทั้ง 4 สถานะ เพื่อให้เห็นว่าระบบแยกผลลัพธ์ยังไงโดยไม่ต้องอัปโหลดเอง
  var RECEIPTS = [
    {
      id: "receipt001", budgetLineId: "line004",
      confirmedAmount: 7200, confirmedDate: "2026-11-12",
      confirmedCategory: "ค่าที่พัก (โรงแรม)",
      confirmedVendorName: "โรงแรมเชียงรายแกรนด์รูม",
      confirmedItemSummary: "ค่าที่พัก 2 คน 2 คืน (เก็บข้อมูลภาคสนาม อ.แม่สาย)",
      status: "ผ่าน",
      aiExplanation: "ใบเสร็จนี้ผ่านทุกข้อที่ระบบตรวจ ส่งการเงินได้เลย\n• ประมาณการ: ตัดจากรายการ “ค่าที่พัก (โรงแรม)” ใช้ไปแล้ว ฿7,200.00 จากวงเงิน ฿18,000.00 เหลือ ฿10,800.00\n• ระเบียบ: เบิกได้ไม่เกิน ฿1,800.00 ต่อคนต่อคืน — 2 คน 2 คืน คิดเป็น ฿7,200.00 อยู่ในอัตราที่กำหนด (อ้างอิงคู่มือฯ ปีงบประมาณ 2570)\n• วันที่ในใบเสร็จอยู่ในระยะเวลาสัญญาโครงการ\n• เอกสารครบตามชุดเอกสารการเดินทาง และพบตราประทับ “จ่ายแล้ว” แล้ว",
      files: [{ originalFileName: "ใบเสร็จโรงแรม-เก็บข้อมูลแม่สาย.pdf", fileType: "pdf", fileSizeBytes: 316000, documentTypeId: "tax-invoice-full" }],
    },
    {
      id: "receipt002", budgetLineId: "line010",
      confirmedAmount: 5210, confirmedDate: "2026-11-18",
      confirmedCategory: "ค่าวัสดุสำนักงาน",
      confirmedVendorName: "ร้านเครื่องเขียนสยาม",
      confirmedItemSummary: "กระดาษ A4 10 รีม, แฟ้มเอกสาร 20 แฟ้ม",
      status: "ต้องแก้ไข",
      aiExplanation: "ใบเสร็จนี้ยังส่งการเงินไม่ได้ ต้องเพิ่มเอกสารอีก 2 อย่างก่อน\n• เอกสารไม่ครบ: ไม่พบรูปถ่ายการตรวจรับพัสดุ ซึ่งคู่มือฉบับปรับปรุงกำหนดให้แนบทุกครั้งที่มีการตรวจรับพัสดุ (หน้า 49)\n• ไม่พบตราประทับ: ยังไม่พบคำว่า “จ่ายแล้ว” บนเอกสารการจ่ายเงิน\n• ประมาณการ: ตัดจากรายการ “ค่าวัสดุสำนักงาน” ใช้ไปแล้ว ฿5,210.00 จากวงเงิน ฿8,000.00 ยังอยู่ในวงเงิน\n\nสิ่งที่ต้องทำ: ถ่ายรูปตอนตรวจรับพัสดุแนบเพิ่ม และประทับตรา “จ่ายแล้ว” บนใบเสร็จ แล้วกดปุ่ม “ส่งฉบับแก้ไข”",
      files: [{ originalFileName: "ใบเสร็จ-เครื่องเขียน.jpg", fileType: "jpg", fileSizeBytes: 1120000, documentTypeId: "tax-invoice-full" }],
    },
    {
      id: "receipt003", budgetLineId: null,
      confirmedAmount: 4000, confirmedDate: "2026-11-20",
      confirmedCategory: "ค่าเช่ายานพาหนะ (รถตู้)",
      confirmedVendorName: "หจก. เชียงรายทรานสปอร์ต",
      confirmedItemSummary: "ค่าเช่ารถตู้พร้อมคนขับ 2 วัน (เก็บข้อมูลภาคสนาม)",
      status: "ต้องชี้แจง/ขออนุมัติ",
      aiExplanation: "รายจ่ายนี้ไม่ได้ตั้งไว้ในประมาณการของโครงการ\n• ไม่พบรายการ “ค่าเช่ายานพาหนะ (รถตู้)” ในประมาณการที่ได้รับอนุมัติ จึงถัวเฉลี่ยในหมวดไม่ได้\n• ระเบียบ: อัตราเหมาจ่ายไม่เกิน ฿2,000.00 ต่อคัน/วัน — 2 วันคิดเป็น ฿4,000.00 ซึ่งอยู่ในอัตราที่กำหนด\n\nสิ่งที่ต้องทำ: ทำบันทึกชี้แจงเหตุผลและขออนุมัติต่อหัวหน้าโครงการ/แหล่งทุนก่อนเบิก",
      files: [{ originalFileName: "ใบเสร็จ-เช่ารถตู้.pdf", fileType: "pdf", fileSizeBytes: 310000, documentTypeId: "tax-invoice-abbreviated" }],
    },
    {
      id: "receipt004", budgetLineId: null,
      confirmedAmount: 5000, confirmedDate: "2026-11-22",
      confirmedCategory: "ค่าตอบแทนคณะผู้วิจัย",
      confirmedVendorName: "เบิกจ่ายภายในโครงการ",
      confirmedItemSummary: "ค่าตอบแทนหัวหน้าโครงการ เดือนพฤศจิกายน",
      status: "ไม่เข้าเงื่อนไข",
      aiExplanation: "รายจ่ายนี้เบิกจากแหล่งทุนนี้ไม่ได้\n• ระเบียบ: คู่มือฯ ปีงบประมาณ 2570 ระบุว่ามหาวิทยาลัยไม่สนับสนุนให้ตั้งงบประมาณหมวด “ค่าตอบแทนคณะผู้วิจัย” จึงไม่มีอัตราให้เทียบ\n\nสิ่งที่ต้องทำ: ตรวจสอบว่าเลือกหมวดถูกต้องหรือไม่ ถ้าใช่ รายจ่ายนี้ต้องใช้เงินจากแหล่งอื่น",
      files: [],
    },
  ];

  function projectRef(uid) {
    return db.collection("users").doc(uid).collection("projects").doc(PROJECT_ID);
  }

  function lineId(index) {
    return "line" + String(index + 1).padStart(3, "0");
  }

  async function hasAnyProject(uid) {
    var snap = await db.collection("users").doc(uid).collection("projects").limit(1).get();
    return !snap.empty;
  }

  // เขียนข้อมูลตัวอย่างทั้งชุด (ทับของเดิมที่ id ตรงกัน) — แยกเป็นหลาย batch เพราะ Firestore
  // จำกัด 500 operation ต่อ batch และชุดนี้ก็ยังไม่ถึง แต่แยกไว้ให้อ่านง่ายและขยายได้
  async function writeSample(uid) {
    var ref = projectRef(uid);

    await ref.set({
      projectName: PROJECT.projectName,
      fundSourceId: PROJECT.fundSourceId,
      contractStartDate: PROJECT.contractStartDate,
      contractEndDate: PROJECT.contractEndDate,
      ownerUserId: uid,
      isDemoSample: true,
      createdAt: firebase.firestore.FieldValue.serverTimestamp(),
    }, { merge: true });

    var lineBatch = db.batch();
    BUDGET_LINES.forEach(function (line, i) {
      lineBatch.set(ref.collection("budgetLines").doc(lineId(i)), {
        order: i + 1,
        group: line.group,
        itemName: line.itemName,
        multiplierText: line.multiplierText,
        unitPrice: line.unitPrice,
        quantity: line.quantity,
        installmentAmounts: line.installmentAmounts,
        total: line.total,
        ruleCategory: line.ruleCategory,
        sourceFileName: "ตัวอย่าง-ประมาณการ-17.2.xlsx",
        importedAt: firebase.firestore.FieldValue.serverTimestamp(),
      });
    });
    await lineBatch.commit();

    for (var i = 0; i < RECEIPTS.length; i++) {
      var r = RECEIPTS[i];
      var receiptRef = ref.collection("receipts").doc(r.id);
      await receiptRef.set({
        projectId: PROJECT_ID,
        ownerUserId: uid,
        budgetLineId: r.budgetLineId,
        confirmedAmount: r.confirmedAmount,
        confirmedDate: r.confirmedDate,
        confirmedCategory: r.confirmedCategory,
        confirmedVendorName: r.confirmedVendorName,
        confirmedItemSummary: r.confirmedItemSummary,
        status: r.status,
        aiExplanation: r.aiExplanation,
        isExported: false,
        isDemoSample: true,
        uploadedAt: firebase.firestore.FieldValue.serverTimestamp(),
      });
      for (var f = 0; f < r.files.length; f++) {
        var file = r.files[f];
        await receiptRef.collection("files").doc(file.originalFileName).set({
          originalFileName: file.originalFileName,
          fileType: file.fileType,
          fileSizeBytes: file.fileSizeBytes,
          documentTypeId: file.documentTypeId,
          sortOrder: f + 1,
          uploadedAt: firebase.firestore.FieldValue.serverTimestamp(),
        });
      }
    }
  }

  async function deleteSubcollection(ref, name) {
    var snap = await ref.collection(name).get();
    for (var i = 0; i < snap.docs.length; i += 400) {
      var batch = db.batch();
      snap.docs.slice(i, i + 400).forEach(function (doc) { batch.delete(doc.ref); });
      await batch.commit();
    }
  }

  // ลบโครงการตัวอย่างทิ้งแล้วสร้างใหม่ — ใช้กับปุ่ม "รีเซ็ตข้อมูลตัวอย่าง"
  // ลบเฉพาะโครงการที่มี isDemoSample เท่านั้น จะได้ไม่เผลอลบโครงการที่ผู้ใช้สร้างเอง
  async function reset(uid) {
    var ref = projectRef(uid);
    var doc = await ref.get();
    if (doc.exists && doc.data().isDemoSample !== true) {
      throw new Error("โครงการแรกของบัญชีนี้ไม่ใช่โครงการตัวอย่าง จึงไม่รีเซ็ตให้");
    }
    var receiptsSnap = await ref.collection("receipts").get();
    for (var i = 0; i < receiptsSnap.docs.length; i++) {
      var receiptRef = receiptsSnap.docs[i].ref;
      await deleteSubcollection(receiptRef, "files");
      await deleteSubcollection(receiptRef, "agentLogs");
      await receiptRef.delete();
    }
    await deleteSubcollection(ref, "budgetLines");
    await writeSample(uid);
  }

  // เรียกตอนเปิดหน้ารายการโครงการ: บัญชีใหม่ที่ยังไม่มีโครงการเลย → ใส่ตัวอย่างให้
  // คืนค่า true เมื่อเพิ่งสร้างให้ (หน้าเรียกจะได้รู้ว่าต้องโหลดรายการใหม่)
  async function ensureSampleData(uid) {
    if (!window.DEMO_CONFIG || !window.DEMO_CONFIG.autoSeedSampleProject) return false;
    if (await hasAnyProject(uid)) return false;
    await writeSample(uid);
    return true;
  }

  return {
    PROJECT_ID: PROJECT_ID,
    ensureSampleData: ensureSampleData,
    writeSample: writeSample,
    reset: reset,
  };
})();
