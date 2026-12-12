// ─────────────────────────────────────────────────────────────
// js/qa-bot.js — ผู้ช่วยถาม-ตอบเรื่องการเตรียมใบเสร็จ (ปุ่มลอยมุมขวาล่างของทุกหน้า)
//
// ตอบจาก "ระเบียบที่อยู่ในระบบนี้เท่านั้น" — อัตรา/เพดานจาก ruleItems, ชุดเอกสารที่ต้องแนบจาก
// evidenceChains และรายละเอียดของแต่ละฟอร์มจาก documentTypes ทั้งหมดอ่านสดจาก Firestore
// ไม่ได้ฝังตัวเลขไว้ในไฟล์นี้ ถ้าผู้ดูแลระบบแก้ระเบียบที่หน้า fund-sources.html คำตอบก็เปลี่ยนตาม
//
// หลักการเดียวกับตัวตรวจใบเสร็จ: ห้ามโมเดลตอบจากความรู้ทั่วไปของตัวเอง ถ้าไม่มีในระเบียบให้บอกว่า
// ไม่มีข้อมูล ดีกว่าเดาแล้วผู้ใช้เอาไปทำตาม
//
// ไฟล์ที่ต้องโหลดก่อนหน้านี้ในหน้าเว็บ: firebase (app/auth/firestore compat), js/firebase-config.js,
// js/ai-config.local.js (หรือ example) และ js/ai-client.js
// ─────────────────────────────────────────────────────────────

(function () {
  var MAX_HISTORY = 8; // จำนวนข้อความย้อนหลังที่ส่งกลับไปให้โมเดล (กันโปรมต์ยาวเกินจำเป็น)

  // label = ข้อความบนปุ่ม (สั้นให้พอดีบรรทัด), question = คำถามจริงที่ส่งให้ AI
  var SUGGESTIONS = [
    { label: "ซื้อวัสดุ แนบอะไรบ้าง", question: "ซื้อวัสดุสำนักงานต้องแนบเอกสารอะไรบ้าง" },
    { label: "ค่าที่พักคืนละเท่าไร", question: "ค่าที่พักเบิกได้คืนละเท่าไร" },
    { label: "ใบกำกับภาษีออกในนามใคร", question: "ใบกำกับภาษีต้องออกในนามใคร" },
  ];

  var SYSTEM_RULES = [
    "คุณคือผู้ช่วยตอบคำถามเรื่องการเตรียมใบเสร็จและเอกสารประกอบการเบิกจ่ายเงินทุนวิจัย",
    "",
    "กติกาที่ต้องทำตามอย่างเคร่งครัด:",
    "1. ตอบจากระเบียบที่ให้ไว้ด้านล่างเท่านั้น ห้ามใช้ความรู้ทั่วไปของคุณเอง และห้ามแต่งตัวเลข ชื่อฟอร์ม หรือชื่อเอกสารขึ้นเอง",
    "2. ถ้าคำถามไม่มีคำตอบอยู่ในระเบียบด้านล่าง ให้บอกตรงๆ ว่าระบบยังไม่มีข้อมูลเรื่องนี้ แล้วแนะนำให้สอบถามเจ้าหน้าที่การเงินของมหาวิทยาลัย",
    "3. ตอบเป็นภาษาไทย ใช้คำง่ายๆ สั้น ตรงประเด็น ถ้ามีหลายข้อให้ขึ้นบรรทัดใหม่เป็นข้อๆ",
    "4. เรียกหมวดค่าใช้จ่ายและเอกสารด้วยชื่อเต็มตามที่เขียนไว้ในระเบียบ ห้ามใส่รหัสอ้างอิงในวงเล็บเหลี่ยม เช่น [ruleitem001] ลงในคำตอบ เพราะผู้ใช้ไม่เข้าใจรหัสพวกนี้",
    "5. ห้ามแนะนำวิธีเลี่ยงระเบียบ เช่น แนะนำให้เปลี่ยนหมวดค่าใช้จ่ายเพื่อให้ไม่เกินเพดาน หรือให้แยกใบเสร็จเพื่อเลี่ยงวงเงิน",
    "6. ถ้าผู้ใช้ถามเรื่องนอกเหนือจากการเตรียมใบเสร็จและเอกสารเบิกจ่าย ให้บอกว่าตอบได้เฉพาะเรื่องนี้",
  ].join("\n");

  var ready = null; // Promise ของข้อความระเบียบ — โหลดครั้งเดียวตอนเปิดหน้าต่างครั้งแรก
  var history = [];
  var panel, messageList, input, sendButton, toggleButton;

  function money(n) {
    if (n == null || isNaN(n)) return "-";
    return "฿" + Number(n).toLocaleString("th-TH", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  }

  function esc(s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }

  // อ่านระเบียบทั้งชุดจาก Firestore แล้วแปลงเป็นข้อความสำหรับใส่ในโปรมต์
  async function loadRulesText() {
    var documentNames = {};
    var documentDetail = [];
    var typesSnap = await db.collection("documentTypes").get();
    typesSnap.forEach(function (doc) {
      var t = doc.data();
      documentNames[doc.id] = t.documentName + (t.formCode && t.formCode !== "-" ? " (" + t.formCode + ")" : "");
      var fields = (t.requiredFields || []).join(", ");
      var checks = (t.validityChecks || []).join(" / ");
      documentDetail.push("- " + documentNames[doc.id] +
        (fields ? " · ต้องมีข้อมูล: " + fields : "") +
        (checks ? " · เงื่อนไขความถูกต้อง: " + checks : ""));
    });

    var chains = {};
    var chainsSnap = await db.collection("evidenceChains").get();
    chainsSnap.forEach(function (doc) { chains[doc.id] = doc.data(); });

    // แหล่งทุนที่ยังเปิดใช้งาน + ชุดกฎรุ่นที่ active อยู่
    var ruleLines = [];
    var fundSnap = await db.collection("fundSources").get();
    for (var i = 0; i < fundSnap.docs.length; i++) {
      var fundDoc = fundSnap.docs[i];
      if (fundDoc.data().isActive === false) continue;
      var versionSnap = await fundDoc.ref.collection("ruleVersions").where("isActive", "==", true).limit(1).get();
      if (versionSnap.empty) continue;
      var itemsSnap = await versionSnap.docs[0].ref.collection("ruleItems").get();
      ruleLines.push("แหล่งทุน: " + fundDoc.data().fundSourceName + " (ชุดระเบียบ " + (versionSnap.docs[0].data().versionLabel || "-") + ")");
      itemsSnap.forEach(function (doc) {
        var r = doc.data();
        if (r.isActive === false) return;
        var rate = r.rateType === "ตามข้อเสนอโครงการ"
          ? "ไม่มีเพดานกลาง ให้ยึดยอดในประมาณการที่อนุมัติแล้ว"
          : r.rateType + " " + money(r.rateAmount) + (r.unit ? " ต่อ " + r.unit : " ต่อครั้ง");
        var chain = r.evidenceChainId && chains[r.evidenceChainId];
        ruleLines.push("- " + r.categoryName + ": " + rate +
          (r.averaging === false ? " — ห้ามถัวเฉลี่ยกับรายการอื่นในหมวดเดียวกัน" : "") +
          (chain ? " — ชุดเอกสาร: " + (chain.chainName || r.evidenceChainId) : "") +
          (r.note ? " — หมายเหตุ: " + r.note : ""));
      });
    }

    var chainLines = [];
    Object.keys(chains).forEach(function (id) {
      var c = chains[id];
      chainLines.push("ชุดเอกสาร “" + (c.chainName || id) + "”:");
      (c.steps || []).forEach(function (s) {
        var names = (s.documentTypeIds || []).map(function (d) { return documentNames[d] || d; }).join(" หรือ ");
        chainLines.push("  - " + (s.required ? "บังคับ" : "ไม่บังคับ") + ": " + names +
          (s.timing === "before" ? " (ต้องทำก่อนเกิดรายจ่าย)" : s.timing === "after" ? " (ทำหลังเสร็จงาน)" : "") +
          (s.note ? " — " + s.note : ""));
      });
      (c.conditionalSteps || []).forEach(function (cs) {
        var names = ((cs.addStep && cs.addStep.documentTypeIds) || []).map(function (d) { return documentNames[d] || d; }).join(" หรือ ");
        var when = cs.when || {};
        chainLines.push("  - บังคับเพิ่มเมื่อ " + when.field + " " + when.op + " " + when.value + ": " + names);
      });
      (c.attestations || []).forEach(function (a) {
        chainLines.push("  - ต้องมีตราประทับ/ข้อความบนเอกสาร: " + a.text);
      });
    });

    return [
      "═══ อัตราและเพดานค่าใช้จ่ายตามระเบียบ ═══",
      ruleLines.join("\n") || "(ยังไม่มีข้อมูลในระบบ)",
      "",
      "═══ ชุดเอกสารที่ต้องแนบของแต่ละหมวด ═══",
      chainLines.join("\n") || "(ยังไม่มีข้อมูลในระบบ)",
      "",
      "═══ รายละเอียดของเอกสารแต่ละชนิด ═══",
      documentDetail.join("\n") || "(ยังไม่มีข้อมูลในระบบ)",
    ].join("\n");
  }

  function addMessage(role, text) {
    var row = document.createElement("div");
    row.className = "qa-msg qa-msg--" + role;
    row.innerHTML = '<div class="qa-msg__bubble">' + esc(text).replace(/\n/g, "<br>") + "</div>";
    messageList.appendChild(row);
    messageList.scrollTop = messageList.scrollHeight;
    return row;
  }

  // คำตอบจาก AI มักใช้ Markdown แบบง่าย (**ตัวหนา**, หัวข้อ #) — แปลงเป็นตัวหนา ไม่ให้เครื่องหมายดิบขึ้นบนจอ
  // escape ก่อนเสมอ จึงแทรกได้เฉพาะ <strong> ที่เราสร้างเอง
  function formatAnswer(text) {
    return esc(text)
      .replace(/^#{1,6}\s*(.+)$/gm, "<strong>$1</strong>")
      .replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>")
      .replace(/\n/g, "<br>");
  }

  async function ask(question) {
    var suggestions = document.getElementById("qaBotSuggestions");
    if (suggestions) suggestions.hidden = true;
    addMessage("user", question);
    input.value = "";
    var pending = addMessage("bot", "กำลังค้นระเบียบ...");
    sendButton.disabled = true;

    try {
      if (!ready) ready = loadRulesText();
      var rulesText = await ready;

      var messages = [{ role: "system", content: SYSTEM_RULES + "\n\n" + rulesText }]
        .concat(history.slice(-MAX_HISTORY))
        .concat([{ role: "user", content: question }]);

      var answer = await window.AiClient.chat(messages);
      pending.querySelector(".qa-msg__bubble").innerHTML = formatAnswer(answer);
      history.push({ role: "user", content: question });
      history.push({ role: "assistant", content: answer });
    } catch (err) {
      pending.querySelector(".qa-msg__bubble").textContent =
        "ขออภัย ตอบไม่ได้ตอนนี้ (" + err.message + ") — ลองใหม่อีกครั้ง หรือสอบถามเจ้าหน้าที่การเงินโดยตรง";
    } finally {
      sendButton.disabled = false;
      messageList.scrollTop = messageList.scrollHeight;
      input.focus();
    }
  }

  function buildWidget() {
    toggleButton = document.createElement("button");
    toggleButton.type = "button";
    // อยู่ในแถบเมนูซ้าย เหนือปุ่ม "ธีมและสี" (เจ้าของงานขอ 2026-12-11: ปุ่มลอยมุมจอทำให้หน้าเสียสมดุล
    // และเคยบังปุ่มหลักของหน้า) ใช้หน้าตาเดียวกับปุ่มธีม บนมือถือจึงย่อเป็นไอคอน 44px ในแถบบนเหมือนกัน
    // หน้าไหนไม่มีแถบเมนู (ไม่ควรมี) ค่อยถอยไปเป็นปุ่มลอยแบบเดิม
    var railMeta = document.querySelector(".proto-bar__meta");
    toggleButton.className = railMeta ? "theme-picker__toggle qa-toggle" : "qa-fab";
    toggleButton.id = "qaBotToggle";
    toggleButton.setAttribute("aria-controls", "qaBotPanel");
    toggleButton.setAttribute("aria-expanded", "false");
    toggleButton.setAttribute("aria-label", "เปิดผู้ช่วยถามตอบเรื่องการเตรียมใบเสร็จ");
    toggleButton.innerHTML =
      '<svg class="nav-icon" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
        '<path d="M21 14a2 2 0 0 1-2 2H8l-4 4V5a2 2 0 0 1 2-2h13a2 2 0 0 1 2 2Z"/><path d="M8 9h8M8 12.5h5"/></svg>' +
      '<span class="qa-fab__label">ถามเรื่องเอกสาร</span>';

    panel = document.createElement("section");
    panel.className = "qa-panel";
    panel.id = "qaBotPanel";
    panel.hidden = true;
    panel.setAttribute("aria-label", "ผู้ช่วยถามตอบเรื่องการเตรียมใบเสร็จ");
    panel.innerHTML =
      '<header class="qa-panel__head">' +
        "<h2>ถามเรื่องการเตรียมใบเสร็จ</h2>" +
        '<button type="button" class="qa-panel__close" id="qaBotClose" aria-label="ปิดหน้าต่างถามตอบ">' +
          '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true">' +
            '<path d="M18 6 6 18M6 6l12 12"/></svg></button>' +
      "</header>" +
      '<div class="qa-panel__messages" id="qaBotMessages"></div>' +
      '<div class="qa-panel__suggestions" id="qaBotSuggestions"></div>' +
      '<div class="qa-panel__compose">' +
        '<textarea id="qaBotInput" rows="2" placeholder="พิมพ์คำถามที่นี่"></textarea>' +
        '<button type="button" class="btn btn-primary btn-md" id="qaBotSend">ถาม</button>' +
      "</div>" +
      '<p class="qa-panel__note">ตอบจากระเบียบที่บันทึกไว้ในระบบนี้เท่านั้น ไม่ใช่คำวินิจฉัยของเจ้าหน้าที่การเงิน</p>';

    if (railMeta) railMeta.insertBefore(toggleButton, railMeta.firstChild);
    else document.body.appendChild(toggleButton);
    document.body.appendChild(panel);

    messageList = document.getElementById("qaBotMessages");
    input = document.getElementById("qaBotInput");
    sendButton = document.getElementById("qaBotSend");

    var suggestionBox = document.getElementById("qaBotSuggestions");
    SUGGESTIONS.forEach(function (s) {
      var chip = document.createElement("button");
      chip.type = "button";
      chip.className = "qa-chip";
      chip.textContent = s.label;
      chip.addEventListener("click", function () { ask(s.question); });
      suggestionBox.appendChild(chip);
    });

    addMessage("bot", "สวัสดีค่ะ ถามได้เลยว่าใบเสร็จแบบไหนต้องแนบเอกสารอะไร หรือหมวดไหนเบิกได้เท่าไร — ตอบจากระเบียบที่บันทึกไว้ในระบบนี้");

    toggleButton.addEventListener("click", function () {
      panel.hidden = !panel.hidden;
      toggleButton.setAttribute("aria-expanded", panel.hidden ? "false" : "true");
      if (!railMeta) toggleButton.classList.toggle("qa-fab--open", !panel.hidden);
      if (!panel.hidden) input.focus();
    });
    document.getElementById("qaBotClose").addEventListener("click", function () {
      panel.hidden = true;
      toggleButton.setAttribute("aria-expanded", "false");
      toggleButton.classList.remove("qa-fab--open");
      toggleButton.focus();
    });
    sendButton.addEventListener("click", function () {
      var q = input.value.trim();
      if (q) ask(q);
    });
    input.addEventListener("keydown", function (e) {
      // Enter = ส่ง, Shift+Enter = ขึ้นบรรทัดใหม่ (ปกติของกล่องแชท)
      if (e.key === "Enter" && !e.shiftKey) {
        e.preventDefault();
        sendButton.click();
      }
    });
    document.addEventListener("keydown", function (e) {
      if (e.key === "Escape" && !panel.hidden) document.getElementById("qaBotClose").click();
    });
  }

  function start() {
    // ไม่มีคีย์ AI ตั้งไว้ → ไม่ต้องขึ้นปุ่มให้ผู้ใช้กดแล้วผิดหวัง
    if (!window.AiClient || !window.AiClient.isConfigured()) return;
    buildWidget();
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start);
  else start();
})();
