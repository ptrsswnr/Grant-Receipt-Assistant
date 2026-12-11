// ─────────────────────────────────────────────────────────────
// js/receipt-ai.js — อ่านยอดเงิน/วันที่/หมวด/ร้านค้าของใบเสร็จด้วย AI ผ่าน js/ai-client.js (ผู้ให้บริการตั้งใน
// js/ai-config.local.js)
// ค่าเริ่มต้น (2026-11-29): ส่งเฉพาะข้อความ OCR ในเครื่องที่ปิดข้อมูลส่วนบุคคลแล้ว (js/pii-mask.js) ไม่ส่งรูป
// ส่งรูปให้โมเดลที่ดูรูปได้ก็ต่อเมื่อตั้ง window.PRIVACY_CONFIG = { sendImagesToAi: true } (ดู ai-config.example.js)
// — ผู้เรียก (new-receipt.js) ส่ง file = null เมื่อไม่ส่งรูป; pdf ถูกแปลงหน้าแรกเป็นรูปก่อนใน new-receipt.js
// ─────────────────────────────────────────────────────────────

function fileToDataUrl(file) {
  return new Promise(function (resolve, reject) {
    var reader = new FileReader();
    reader.onload = function () { resolve(reader.result); };
    reader.onerror = function () { reject(reader.error); };
    reader.readAsDataURL(file);
  });
}

// ใช้ร่วมกับ new-receipt.js ที่แนบรูปเอกสารไปตอนตัดสินด้วย — ให้มีที่เดียว
window.fileToDataUrl = fileToDataUrl;

// อ่านใบเสร็จจากไฟล์รูปภาพด้วย AI จริง — คืนค่าในรูปแบบเดียวกับ randomAiData()
// ใน new-receipt.js (confirmedAmount/confirmedDate/confirmedCategory/confirmedVendorName)
window.analyzeReceiptWithAI = async function (file, categories, ocrText) {
  var useImage = !!file;
  if (!useImage && !ocrText) throw new Error("ไม่มีข้อความ OCR ให้ AI อ่าน");
  var prompt =
    (useImage ? "อ่านใบเสร็จรับเงินในรูปนี้" : "อ่านใบเสร็จรับเงินจากข้อความ OCR ด้านล่าง") +
    " แล้วตอบกลับเป็น JSON เท่านั้น (ห้ามมีข้อความอื่นนอกเหนือจาก JSON) รูปแบบ:\n" +
    '{"vendorName": string, "date": "YYYY-MM-DD", "amount": number, "category": string, "itemSummary": string}\n' +
    window.ReceiptPipeline.ITEM_SUMMARY_PROMPT + "\n" +
    "amount ต้องเป็นตัวเลขล้วน ไม่มีสัญลักษณ์สกุลเงินหรือคอมมา\n" +
    "amount คือยอดรวมทั้งสิ้นที่จ่ายจริงรวมภาษีมูลค่าเพิ่มแล้ว (รวมเงินทั้งสิ้น / Grand total / Net total) " +
    "ห้ามใช้มูลค่าสินค้าก่อนภาษี (รวมมูลค่าสินค้า / Sub total) หรือยอดภาษี\n" +
    // 2026-11-29: ใบสำคัญรับเงิน 2 ใบ คนละ 100 บาท ถูกอ่านเป็น 10,000 (OCR แยก "100" กับ "00") และวันที่ถูกอ่านจากสำเนาบัตรประชาชน
    "OCR มักแยกบาทกับสตางค์เป็นคนละบรรทัด เช่น \"100\" แล้วบรรทัดถัดไป \"00\" หมายถึง 100.00 บาท ไม่ใช่ 10000 — ตรวจกับจำนวนเงินตัวอักษร (เช่น หนึ่งร้อยบาทถ้วน) ถ้ามี\n" +
    "ถ้ามีใบเสร็จ/ใบสำคัญรับเงินหลายใบของผู้รับเงินต่างคนกันในเอกสารชุดนี้ ให้ amount เป็นผลรวมของทุกใบ (สำเนาซ้ำของใบเดียวกันนับครั้งเดียว)\n" +
    "date คือวันที่ของใบเสร็จ/ใบสำคัญรับเงิน ห้ามใช้วันเกิด วันออกบัตร หรือวันบัตรหมดอายุจากสำเนาบัตรประชาชน ถ้าหาวันที่ของใบเสร็จไม่ได้ให้ตอบ null\n" +
    "category ต้องเลือกจากรายการนี้เท่านั้น (ตอบตามตัวสะกดเป๊ะๆ): " + categories.join(", ");

  if (!useImage) {
    // ไม่ส่งรูป: ข้อความ OCR ที่ปิดข้อมูลส่วนบุคคลแล้วเป็นข้อมูลเดียวที่ออกนอกเครื่อง
    prompt += "\n" + (window.PiiMask ? window.PiiMask.PROMPT_NOTE : "") +
      "\n\nข้อความที่ OCR อ่านได้จากใบเสร็จ (อาจผิดบางตัว บรรทัดที่ OCR ไม่มั่นใจมีหมายเหตุกำกับ):\n" + ocrText;
    var textOnly = await window.AiClient.chat([{ role: "user", content: prompt }], { vision: false, temperature: 0 });
    return parseReceiptFields(textOnly, categories);
  }

  // ส่งรูป (เฉพาะเมื่อตั้ง sendImagesToAi) — ocrText ส่งประกอบเพื่อช่วยให้อ่านตัวเลขแม่นขึ้น
  var dataUrl = await fileToDataUrl(file);
  if (ocrText) prompt += "\n\nข้อความที่ OCR อ่านได้จากรูปเดียวกัน (อาจผิดบางตัว ใช้ประกอบกับรูป):\n" + ocrText;
  var content = await window.AiClient.chat([
    {
      role: "user",
      content: [
        { type: "text", text: prompt },
        { type: "image_url", image_url: { url: dataUrl } },
      ],
    },
  ], { vision: true, temperature: 0 });
  return parseReceiptFields(content, categories);
};

function parseReceiptFields(content, categories) {
  var parsed = window.AiClient.extractJson(content);
  var amount = typeof parsed.amount === "number" ? parsed.amount : parseFloat(parsed.amount);
  if (isNaN(amount)) {
    throw new Error("อ่านยอดเงินจากใบเสร็จไม่ได้");
  }

  return {
    confirmedAmount: Math.round(amount * 100) / 100,
    confirmedDate: parsed.date || "",
    confirmedCategory: categories.indexOf(parsed.category) !== -1 ? parsed.category : "",
    confirmedVendorName: parsed.vendorName || "",
    confirmedItemSummary: window.ReceiptPipeline.cleanItemSummary(parsed.itemSummary),
  };
}
