// ─────────────────────────────────────────────────────────────
// js/projects.js — หน้า "โครงการของฉัน" (FR-23: นักวิจัยสร้าง/แก้ไขโครงการวิจัยเอง)
// อ่าน/เขียน users/{uid}/projects/{projectId} ของผู้ใช้ที่ล็อกอินอยู่เท่านั้น (ดูเหตุผลของ
// โครงสร้างซ้อนนี้ใน js/seed.js) — fundSources เป็นข้อมูลกลาง อ่านได้ทุกคนที่ล็อกอิน แต่เขียนได้
// เฉพาะ admin เท่านั้น (ดู firestore.rules + ACL.md) ดรอปดาวน์นี้จึงมีแค่ read
// ─────────────────────────────────────────────────────────────

(async function () {
  var projectNameInput = document.getElementById("projectName");
  var fundSourceSelect = document.getElementById("fundSourceId");
  var contractStartInput = document.getElementById("contractStartDate");
  var contractEndInput = document.getElementById("contractEndDate");
  var warningBox = document.getElementById("warningBox");
  var addProjectButton = document.getElementById("addProjectButton");
  var showAddProjectButton = document.getElementById("showAddProjectButton");
  var cancelAddProjectButton = document.getElementById("cancelAddProjectButton");
  var addProjectSection = document.getElementById("addProjectSection");

  // แบบฟอร์มเพิ่มโครงการซ่อนไว้ — หน้านี้แสดงเฉพาะรายการโครงการที่ดูแลอยู่ จนกว่าจะกดปุ่ม "เพิ่มโครงการ"
  function setAddFormOpen(open) {
    addProjectSection.hidden = !open;
    showAddProjectButton.hidden = open;
    showAddProjectButton.setAttribute("aria-expanded", open ? "true" : "false");
    if (open) {
      projectNameInput.focus();
    } else {
      warningBox.style.display = "none";
      projectNameInput.value = "";
      contractStartInput.value = "";
      contractEndInput.value = "";
    }
  }
  showAddProjectButton.addEventListener("click", function () { setAddFormOpen(true); });
  cancelAddProjectButton.addEventListener("click", function () { setAddFormOpen(false); showAddProjectButton.focus(); });
  var loadState = document.getElementById("load-state");
  var projectList = document.getElementById("project-list");

  function warn(message) {
    warningBox.textContent = message;
    warningBox.style.display = "block";
  }
  function clearWarning() {
    warningBox.style.display = "none";
  }
  function esc(s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }

  var user = await window.AUTH_READY;

  var fundSourcesSnapshot;
  try {
    fundSourcesSnapshot = await db.collection("fundSources").get();
  } catch (err) {
    warn("โหลดรายชื่อแหล่งทุนไม่สำเร็จ: " + err.message);
    fundSourcesSnapshot = { forEach: function () {} };
  }

  var fundSourceNameById = {};
  if (fundSourcesSnapshot.empty) {
    var noFundSourceOption = document.createElement("option");
    noFundSourceOption.value = "";
    noFundSourceOption.textContent = "ยังไม่มีแหล่งทุนในระบบ — รอผู้ดูแลระบบเพิ่ม";
    noFundSourceOption.disabled = true;
    fundSourceSelect.appendChild(noFundSourceOption);
  } else {
    fundSourcesSnapshot.forEach(function (doc) {
      fundSourceNameById[doc.id] = doc.data().fundSourceName;
      // แหล่งทุนที่ปิดใช้งานแล้ว (FR-35) ยังแสดงชื่อในโครงการเดิมได้ แต่เลือกสร้างโครงการใหม่ไม่ได้
      if (doc.data().isActive === false) return;
      var option = document.createElement("option");
      option.value = doc.id;
      option.textContent = doc.data().fundSourceName;
      fundSourceSelect.appendChild(option);
    });
  }

  // หารหัสถัดไปแบบ project001, project002, ... จากรหัสเดิมที่มีอยู่จริงของผู้ใช้คนนี้เท่านั้น
  // (แต่ละคนมีลำดับของตัวเอง ไม่ใช่ collection group ข้ามผู้ใช้แบบ receipts)
  async function nextProjectId(existingDocs) {
    var maxNumber = 0;
    existingDocs.forEach(function (doc) {
      var m = doc.id.match(/^project(\d+)$/);
      if (m) maxNumber = Math.max(maxNumber, parseInt(m[1], 10));
    });
    return "project" + String(maxNumber + 1).padStart(3, "0");
  }

  // ─── ระยะเวลาสัญญา (2026-11-27) ───
  // วันที่ในใบเสร็จต้องอยู่ในช่วงนี้ (rule-engine checkContractPeriod + LLM ข้อ 6) เก็บเป็น ISO YYYY-MM-DD
  // ในเอกสารโครงการ: contractStartDate, contractEndDate — โครงการเก่าที่ยังไม่ได้กรอก แก้ได้ที่ปุ่มแก้ไข (รูปดินสอ)
  var THAI_MONTHS = ["ม.ค.", "ก.พ.", "มี.ค.", "เม.ย.", "พ.ค.", "มิ.ย.", "ก.ค.", "ส.ค.", "ก.ย.", "ต.ค.", "พ.ย.", "ธ.ค."];
  function thaiDate(iso) {
    var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(iso || ""));
    return m ? parseInt(m[3], 10) + " " + THAI_MONTHS[parseInt(m[2], 10) - 1] + " " + (parseInt(m[1], 10) + 543) : "";
  }
  function contractProblem(start, end) {
    if (!start || !end) return "กรุณากรอกวันเริ่มและวันสิ้นสุดสัญญา";
    if (end < start) return "วันสิ้นสุดสัญญาต้องไม่ก่อนวันเริ่มสัญญา";
    return null;
  }
  // ขยายระยะเวลาโครงการ: contractExtensions = [{ endDate, note, addedAt }] เรียงตามลำดับที่เพิ่ม
  // วันสิ้นสุดที่ใช้ตรวจใบเสร็จ = endDate ของการขยายครั้งล่าสุด (ตรรกะเดียวกับ RuleEngine.contractOf)
  function extensionsOf(project) {
    return (project.contractExtensions || []).filter(function (x) { return x && x.endDate; });
  }
  function effectiveEnd(project) {
    var ext = extensionsOf(project);
    return ext.length ? ext[ext.length - 1].endDate : project.contractEndDate;
  }
  function periodHtml(project) {
    if (!project.contractStartDate || !project.contractEndDate) {
      return '<p class="text-small project-card__period project-card__period--missing">ระยะเวลาสัญญา: ยังไม่ได้กรอก — กดปุ่มแก้ไข (รูปดินสอ) เพื่อกรอก</p>';
    }
    var ext = extensionsOf(project);
    var html = '<p class="text-small project-card__period">ระยะเวลาสัญญา: ' + esc(thaiDate(project.contractStartDate)) + ' – ' + esc(thaiDate(effectiveEnd(project)));
    if (ext.length) html += ' (ขยายเวลาแล้ว ' + ext.length + ' ครั้ง)';
    html += '</p>';
    if (ext.length) {
      html += '<ul class="text-small project-card__extensions">' +
        '<li>สัญญาเดิมสิ้นสุด ' + esc(thaiDate(project.contractEndDate)) + '</li>' +
        ext.map(function (x, i) {
          return '<li>ขยายครั้งที่ ' + (i + 1) + ' ถึง ' + esc(thaiDate(x.endDate)) + (x.note ? ' — ' + esc(x.note) : '') + '</li>';
        }).join("") +
      '</ul>';
    }
    return html;
  }
  function extensionPanelHtml(projectId, project) {
    var id = esc(projectId);
    var ext = extensionsOf(project);
    return (
      '<div class="card project-edit" style="margin-top:12px;">' +
        '<h3>ขยายระยะเวลาโครงการ</h3>' +
        '<p class="help-text">ปัจจุบันสิ้นสุด ' + esc(thaiDate(effectiveEnd(project))) + ' — ระบบตรวจวันที่ในใบเสร็จถึงวันสิ้นสุดของการขยายครั้งล่าสุด</p>' +
        '<div class="field"><label for="extEnd-' + id + '">ขยายถึงวันที่</label>' +
          '<input type="date" id="extEnd-' + id + '" data-field="extensionEndDate"></div>' +
        '<div class="field"><label for="extNote-' + id + '">หมายเหตุ (ไม่บังคับ)</label>' +
          '<input type="text" id="extNote-' + id + '" data-field="extensionNote" placeholder="เช่น เลขที่หนังสืออนุมัติขยายเวลา"></div>' +
        '<div class="edit-warning banner banner--error" style="display:none;"></div>' +
        '<div class="row" style="justify-content:flex-end; margin-top:8px;">' +
          (ext.length ? '<button type="button" class="btn btn-secondary btn-sm" data-action="remove-last-extension">ลบการขยายครั้งล่าสุด</button>' : '') +
          '<button type="button" class="btn btn-secondary btn-sm" data-action="cancel-edit-project">ยกเลิก</button>' +
          '<button type="button" class="btn btn-primary btn-sm" data-action="save-extension">บันทึกการขยายเวลา</button>' +
        '</div>' +
      '</div>'
    );
  }
  function editPanelHtml(projectId, project) {
    var id = esc(projectId);
    return (
      '<div class="card project-edit" style="margin-top:12px;">' +
        '<div class="field"><label for="editName-' + id + '">ชื่อโครงการวิจัย</label>' +
          '<input type="text" id="editName-' + id + '" data-field="projectName" value="' + esc(project.projectName) + '"></div>' +
        '<fieldset class="field contract-fields"><legend>ระยะเวลาสัญญา</legend>' +
          '<div class="contract-fields__row">' +
            '<div class="field"><label for="editStart-' + id + '">วันเริ่มสัญญา</label>' +
              '<input type="date" id="editStart-' + id + '" data-field="contractStartDate" value="' + esc(project.contractStartDate || "") + '"></div>' +
            '<div class="field"><label for="editEnd-' + id + '">วันสิ้นสุดสัญญา</label>' +
              '<input type="date" id="editEnd-' + id + '" data-field="contractEndDate" value="' + esc(project.contractEndDate || "") + '"></div>' +
          '</div>' +
        '</fieldset>' +
        '<p class="help-text">ใบเสร็จที่ตรวจไปแล้วยังคงผลเดิม ใบเสร็จที่อัปโหลดหลังจากนี้จะตรวจกับชื่อและระยะเวลาสัญญาใหม่</p>' +
        '<div class="edit-warning banner banner--error" style="display:none;"></div>' +
        '<div class="row" style="justify-content:flex-end; margin-top:8px;">' +
          '<button type="button" class="btn btn-secondary btn-sm" data-action="cancel-edit-project">ยกเลิก</button>' +
          '<button type="button" class="btn btn-primary btn-sm" data-action="save-project">บันทึก</button>' +
        '</div>' +
      '</div>'
    );
  }

  var projectsById = {};

  function projectCardHtml(projectId, project) {
    var fundSourceName = fundSourceNameById[project.fundSourceId] || "(ไม่พบแหล่งทุน)";
    return (
      '<div class="card project-card" data-project-id="' + esc(projectId) + '" data-project-name="' + esc(project.projectName) + '">' +
        '<div class="project-card__head">' +
          '<h3>' + esc(project.projectName) + '</h3>' +
          '<div class="project-card__tools">' +
            '<button type="button" class="icon-button project-card__edit" data-action="edit-project" aria-label="แก้ไขโครงการ ' + esc(project.projectName) + '" title="แก้ไขชื่อและระยะเวลาสัญญา">' +
              '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z"/></svg>' +
            '</button>' +
            '<button type="button" class="icon-button project-card__delete" data-action="delete-project" aria-label="ลบโครงการ ' + esc(project.projectName) + '" title="ลบโครงการ">' +
              '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 6h18"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6"/><path d="M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/><path d="M10 11v6M14 11v6"/></svg>' +
            '</button>' +
          '</div>' +
        '</div>' +
        '<p class="text-small">แหล่งทุน: ' + esc(fundSourceName) + '</p>' +
        periodHtml(project) +
        '<div class="row" style="margin-top:8px;">' +
          '<a class="btn btn-primary btn-sm" href="new-receipt.html?projectId=' + esc(projectId) + '">อัปโหลดใบเสร็จ</a>' +
          '<a class="btn btn-secondary btn-sm" href="budget.html?projectId=' + esc(projectId) + '">ประมาณการและใบเสร็จ</a>' +
          (window.DEMO_CONFIG && window.DEMO_CONFIG.enabled
            ? ''
            : '<a class="btn btn-secondary btn-sm" href="batch-import.html?projectId=' + esc(projectId) + '">นำเข้าไฟล์สแกนทั้งโครงการ</a>') +
          (project.contractStartDate && project.contractEndDate
            ? '<button type="button" class="btn btn-secondary btn-sm" data-action="extend-project">ขยายระยะเวลาโครงการ</button>' : '') +
        '</div>' +
        '<div class="project-edit-panel"></div>' +
        '<div class="project-delete-panel"></div>' +
      '</div>'
    );
  }

  async function loadProjectList() {
    var snapshot = await db.collection("users").doc(user.uid).collection("projects").get();

    if (snapshot.empty) {
      loadState.innerHTML = '<div class="banner banner--info"><p class="text-body">ยังไม่มีโครงการวิจัย — กดปุ่ม "เพิ่มโครงการ" ด้านบนเพื่อเพิ่มโครงการแรกของคุณ</p></div>';
      projectList.style.display = "none";
      return snapshot.docs;
    }

    projectsById = {};
    snapshot.docs.forEach(function (doc) { projectsById[doc.id] = doc.data(); });
    projectList.innerHTML = snapshot.docs.map(function (doc) { return projectCardHtml(doc.id, doc.data()); }).join("");
    projectList.style.display = "block";
    loadState.style.display = "none";
    return snapshot.docs;
  }

  // ── โหมดสาธิต (ทำงานเฉพาะเว็บเดโม — ดู js/demo-config.js) ───────────────────
  // บัญชีที่เพิ่งสมัครยังไม่มีโครงการเลย จึงใส่โครงการตัวอย่างพร้อมประมาณการและใบเสร็จให้ก่อน
  // โหลดรายการ ผู้ใช้แต่ละคนได้ชุดของตัวเองใต้ uid ตัวเอง ไม่ปนกัน (firestore.rules แยกให้อยู่แล้ว)
  var demoNotice = document.getElementById("demoNotice");

  function demoBanner(kind, html) {
    if (demoNotice) demoNotice.innerHTML = '<div class="banner banner--' + kind + '">' + html + "</div>";
  }

  function renderDemoNotice(justCreated) {
    if (!demoNotice) return;
    demoBanner(
      "info",
      '<p class="text-body"><strong>โหมดสาธิต</strong> — ' +
        (justCreated ? "ระบบใส่โครงการตัวอย่างพร้อมประมาณการและใบเสร็จไว้ให้ลองใช้แล้ว " : "") +
        "ข้อมูลในบัญชีนี้เป็นข้อมูลสมมติทั้งหมดและเป็นของคุณคนเดียว คนอื่นที่สมัครเข้ามาจะได้ชุดของเขาเอง</p>" +
        '<p class="text-body">เริ่มจากปุ่ม <strong>ประมาณการและใบเสร็จ</strong> ในการ์ดโครงการด้านล่าง ' +
        "จะเห็นประมาณการที่อนุมัติไว้ ใบเสร็จตัวอย่างครบทั้งสี่สถานะ และคำแนะนำของแต่ละใบ</p>" +
        '<p class="help-text">กรุณาอย่าอัปโหลดเอกสารจริงที่มีข้อมูลส่วนบุคคล — ในโหมดนี้ไฟล์ที่แนบจะถูกส่งให้ AI อ่านโดยตรง ' +
        "และทดลองตรวจได้ 10 ใบต่อหนึ่งบัญชี</p>" +
        '<div class="row" style="justify-content:flex-end;">' +
        '<button type="button" class="btn btn-secondary btn-md" id="resetDemoButton">รีเซ็ตข้อมูลตัวอย่าง</button>' +
        "</div>"
    );

    // ยืนยันสองจังหวะแทน confirm() เพราะเบราว์เซอร์บางตัวบล็อกกล่อง confirm แล้วคืนค่า false เงียบๆ
    // (เคยเจอมาแล้วตอนทดสอบหน้าอัปโหลด) ผู้ใช้จะเข้าใจผิดว่าปุ่มเสีย
    var resetButton = document.getElementById("resetDemoButton");
    var armed = false;
    resetButton.addEventListener("click", async function () {
      if (!armed) {
        armed = true;
        resetButton.textContent = "กดอีกครั้งเพื่อยืนยันการรีเซ็ต";
        resetButton.className = "btn btn-primary btn-md";
        return;
      }
      resetButton.disabled = true;
      resetButton.textContent = "กำลังรีเซ็ต...";
      try {
        await window.DemoStarter.reset(user.uid);
        location.reload();
      } catch (err) {
        demoBanner("error", '<p class="text-body">รีเซ็ตข้อมูลตัวอย่างไม่สำเร็จ: ' + esc(err.message) + "</p>");
      }
    });
  }

  if (window.DEMO_CONFIG && window.DEMO_CONFIG.enabled && window.DemoStarter) {
    var demoJustCreated = false;
    try {
      demoJustCreated = await window.DemoStarter.ensureSampleData(user.uid);
    } catch (demoErr) {
      demoBanner("error", '<p class="text-body">เตรียมข้อมูลตัวอย่างไม่สำเร็จ: ' + esc(demoErr.message) + "</p>");
    }
    if (demoNotice && !demoNotice.innerHTML) renderDemoNotice(demoJustCreated);
    else if (demoJustCreated) renderDemoNotice(true);
  }

  var existingDocs;
  try {
    existingDocs = await loadProjectList();
  } catch (err) {
    loadState.innerHTML = '<div class="banner banner--error"><p class="text-body"><strong>โหลดข้อมูลไม่สำเร็จ:</strong> ' + esc(err.message) + '</p></div>';
    existingDocs = [];
  }

  // ─── ลบโครงการ (ลบทุกอย่างที่อยู่ใต้โครงการ) ───
  // Firestore ไม่ลบ subcollection ให้เองเมื่อลบเอกสารแม่ จึงต้องไล่ลบเองทั้งหมด:
  //   receipts/{id}/agentLogs, receipts/{id}/files, receipts/{id}, budgetLines,
  //   importBatches/{id}/pages, importBatches/{id}/documents, importBatches/{id}, แล้วจึงตัวโครงการ
  // ไฟล์จริงใน Google Drive ลบก่อนเสมอ (เหมือนการลบใบเสร็จใน receipts.js) — ลบไม่ได้แม้ไฟล์เดียว = หยุด
  // ไม่ลบอะไรในระบบ ข้อมูลจะได้ไม่หายไปทั้งที่ไฟล์ยังค้างใน Drive
  // คลิกแรกอ่านว่าจะลบอะไรบ้างแล้วแสดงในการ์ด; คลิกยืนยันเป็นการคลิกใหม่ หน้าต่างขอสิทธิ์ Drive จึงเปิดได้
  var deletePlans = {};

  function projectRefOf(projectId) {
    return db.collection("users").doc(user.uid).collection("projects").doc(projectId);
  }

  // collection ที่กฎ Firestore ยังไม่ได้ deploy จะอ่านไม่ได้ — ถ้าอ่านไม่ได้ก็แปลว่าสร้างข้อมูลไว้ไม่ได้เช่นกัน
  async function docsOrEmpty(query) {
    try {
      return (await query.get()).docs;
    } catch (err) {
      if (err.code === "permission-denied") return [];
      throw err;
    }
  }

  async function planProjectDelete(projectId) {
    var ref = projectRefOf(projectId);
    var receipts = await docsOrEmpty(ref.collection("receipts"));
    var driveFileIds = [];
    for (var i = 0; i < receipts.length; i++) {
      var files = await docsOrEmpty(receipts[i].ref.collection("files"));
      files.forEach(function (f) {
        // ไฟล์จากการนำเข้าไฟล์สแกนชี้ไปไฟล์ต้นฉบับของ importBatch — ลบผ่าน importBatch ด้านล่างครั้งเดียว
        if (f.data().importBatchId) return;
        var id = window.googleDriveFileIdOf ? window.googleDriveFileIdOf(f.data()) : null;
        if (id) driveFileIds.push(id);
      });
    }
    var batches = await docsOrEmpty(ref.collection("importBatches"));
    batches.forEach(function (b) { if (b.data().driveFileId) driveFileIds.push(b.data().driveFileId); });
    var budgetLines = await docsOrEmpty(ref.collection("budgetLines"));
    return {
      receipts: receipts, batches: batches, budgetLines: budgetLines,
      driveFileIds: driveFileIds.filter(function (id, k, arr) { return arr.indexOf(id) === k; }),
    };
  }

  function deletePanelHtml(name, plan) {
    var parts = [];
    if (plan.receipts.length) parts.push("ใบเสร็จ " + plan.receipts.length + " ใบ");
    if (plan.budgetLines.length) parts.push("ประมาณการ " + plan.budgetLines.length + " รายการ");
    if (plan.batches.length) parts.push("ผลการนำเข้าไฟล์สแกน " + plan.batches.length + " ครั้ง");
    if (plan.driveFileIds.length) parts.push("ไฟล์ใน Google Drive " + plan.driveFileIds.length + " ไฟล์");
    return (
      '<div class="banner banner--warning" style="margin-top:12px;">' +
        '<p class="text-body"><strong>ลบโครงการ "' + esc(name) + '"?</strong> ' +
        (parts.length ? "จะลบ" + parts.join(", ") + " ไปด้วย" : "โครงการนี้ยังไม่มีข้อมูลอื่น") +
        " — ลบแล้วกู้คืนไม่ได้</p>" +
        '<div class="row" style="margin-top:8px;">' +
          '<button type="button" class="btn btn-primary btn-sm" data-action="confirm-delete-project">ยืนยันลบโครงการ</button>' +
          '<button type="button" class="btn btn-secondary btn-sm" data-action="cancel-delete-project">ยกเลิก</button>' +
        '</div>' +
      '</div>'
    );
  }

  // ลบทีละไม่เกิน 400 เอกสารต่อ batch (Firestore จำกัด 500 ต่อ batch)
  async function deleteRefs(refs) {
    for (var i = 0; i < refs.length; i += 400) {
      var wb = db.batch();
      refs.slice(i, i + 400).forEach(function (r) { wb.delete(r); });
      await wb.commit();
    }
  }

  async function deleteProject(projectId, plan) {
    for (var d = 0; d < plan.driveFileIds.length; d++) {
      try {
        await window.googleDriveDeleteFile(plan.driveFileIds[d]);
      } catch (driveErr) {
        throw new Error("ลบไฟล์ใน Google Drive ไม่สำเร็จ (" + driveErr.message + ") — ยังไม่ได้ลบข้อมูลโครงการในระบบ กรุณาเชื่อมต่อ Drive ใหม่แล้วลองอีกครั้ง");
      }
    }
    var refs = [];
    for (var i = 0; i < plan.receipts.length; i++) {
      var r = plan.receipts[i].ref;
      (await docsOrEmpty(r.collection("agentLogs"))).forEach(function (x) { refs.push(x.ref); });
      (await docsOrEmpty(r.collection("files"))).forEach(function (x) { refs.push(x.ref); });
      refs.push(r);
    }
    for (var b = 0; b < plan.batches.length; b++) {
      var br = plan.batches[b].ref;
      (await docsOrEmpty(br.collection("pages"))).forEach(function (x) { refs.push(x.ref); });
      (await docsOrEmpty(br.collection("documents"))).forEach(function (x) { refs.push(x.ref); });
      refs.push(br);
    }
    plan.budgetLines.forEach(function (x) { refs.push(x.ref); });
    refs.push(projectRefOf(projectId));
    await deleteRefs(refs);
  }

  projectList.addEventListener("click", async function (e) {
    var button = e.target.closest("button[data-action]");
    if (!button) return;
    var card = button.closest("[data-project-id]");
    var projectId = card.dataset.projectId;
    var panel = card.querySelector(".project-delete-panel");
    var action = button.dataset.action;
    var editPanel = card.querySelector(".project-edit-panel");

    // ─── แก้ไขชื่อโครงการและระยะเวลาสัญญา ───
    if (action === "edit-project") {
      editPanel.innerHTML = editPanel.querySelector("[data-field=projectName]") ? "" : editPanelHtml(projectId, projectsById[projectId] || {});
      var first = editPanel.querySelector("input");
      if (first) first.focus();
      return;
    }
    if (action === "extend-project") {
      editPanel.innerHTML = editPanel.querySelector("[data-field=extensionEndDate]") ? "" : extensionPanelHtml(projectId, projectsById[projectId] || {});
      var dateInput = editPanel.querySelector("input");
      if (dateInput) dateInput.focus();
      return;
    }
    if (action === "save-extension" || action === "remove-last-extension") {
      var project = projectsById[projectId] || {};
      var extWarning = editPanel.querySelector(".edit-warning");
      var extensions = extensionsOf(project).slice();
      if (action === "save-extension") {
        var newEnd = editPanel.querySelector("[data-field=extensionEndDate]").value;
        var note = editPanel.querySelector("[data-field=extensionNote]").value.trim();
        var problemExt = !newEnd ? "กรุณาเลือกวันที่ขยายถึง"
          : newEnd <= effectiveEnd(project) ? "วันที่ขยายถึงต้องอยู่หลังวันสิ้นสุดปัจจุบัน (" + thaiDate(effectiveEnd(project)) + ")" : null;
        if (problemExt) {
          extWarning.textContent = problemExt;
          extWarning.style.display = "block";
          return;
        }
        extensions.push({ endDate: newEnd, note: note || null, addedAt: firebase.firestore.Timestamp.now() });
      } else {
        if (!confirm("ลบการขยายเวลาครั้งล่าสุด (ถึง " + thaiDate(effectiveEnd(project)) + ") ใช่ไหม?")) return;
        extensions.pop();
      }
      button.disabled = true;
      try {
        await projectRefOf(projectId).update({ contractExtensions: extensions, updatedAt: firebase.firestore.FieldValue.serverTimestamp() });
        existingDocs = await loadProjectList();
      } catch (err) {
        extWarning.textContent = "บันทึกไม่สำเร็จ: " + err.message;
        extWarning.style.display = "block";
        button.disabled = false;
      }
      return;
    }
    if (action === "cancel-edit-project") {
      editPanel.innerHTML = "";
      return;
    }
    if (action === "save-project") {
      var val = function (f) { return editPanel.querySelector('[data-field="' + f + '"]').value.trim(); };
      var editWarning = editPanel.querySelector(".edit-warning");
      var name = val("projectName"), start = val("contractStartDate"), end = val("contractEndDate");
      var problem = !name ? "กรุณากรอกชื่อโครงการวิจัย" : contractProblem(start, end);
      if (problem) {
        editWarning.textContent = problem;
        editWarning.style.display = "block";
        return;
      }
      button.disabled = true;
      button.textContent = "กำลังบันทึก...";
      try {
        await projectRefOf(projectId).update({
          projectName: name, contractStartDate: start, contractEndDate: end,
          updatedAt: firebase.firestore.FieldValue.serverTimestamp(),
        });
        existingDocs = await loadProjectList();
      } catch (err) {
        editWarning.textContent = "บันทึกไม่สำเร็จ: " + err.message;
        editWarning.style.display = "block";
        button.disabled = false;
        button.textContent = "บันทึก";
      }
      return;
    }

    if (action === "cancel-delete-project") {
      delete deletePlans[projectId];
      panel.innerHTML = "";
      return;
    }

    if (action === "delete-project") {
      button.disabled = true;
      panel.innerHTML = '<p class="help-text" style="margin-top:12px;">กำลังตรวจว่ามีข้อมูลอะไรในโครงการนี้...</p>';
      try {
        deletePlans[projectId] = await planProjectDelete(projectId);
        panel.innerHTML = deletePanelHtml(card.dataset.projectName, deletePlans[projectId]);
      } catch (err) {
        panel.innerHTML = '<div class="banner banner--error" style="margin-top:12px;"><p class="text-body">อ่านข้อมูลโครงการไม่สำเร็จ: ' + esc(err.message) + '</p></div>';
      } finally {
        button.disabled = false;
      }
      return;
    }

    if (action === "confirm-delete-project") {
      var plan = deletePlans[projectId];
      if (!plan) return;
      // เชื่อมต่อ Drive ก่อนเริ่มลบ — หน้าต่างขอสิทธิ์ต้องเปิดจากการคลิกนี้โดยตรง
      if (plan.driveFileIds.length && !window.googleDriveIsConnected()) {
        try {
          await window.googleDriveConnect();
        } catch (err) {
          panel.insertAdjacentHTML("beforeend", '<div class="banner banner--error" style="margin-top:8px;"><p class="text-body">ต้องเชื่อมต่อ Google Drive ก่อน เพื่อลบไฟล์ใน Drive ด้วย (' + esc(err.message) + ') — ยังไม่ได้ลบอะไร</p></div>');
          return;
        }
      }
      panel.querySelectorAll("button").forEach(function (b) { b.disabled = true; });
      button.textContent = "กำลังลบ...";
      try {
        await deleteProject(projectId, plan);
        delete deletePlans[projectId];
        existingDocs = await loadProjectList();
        if (!existingDocs.length) loadState.style.display = "block";
      } catch (err) {
        panel.innerHTML = '<div class="banner banner--error" style="margin-top:12px;"><p class="text-body">ลบโครงการไม่สำเร็จ: ' + esc(err.message) + '</p></div>';
      }
    }
  });

  addProjectButton.addEventListener("click", async function () {
    clearWarning();

    var projectName = projectNameInput.value.trim();
    var fundSourceId = fundSourceSelect.value;

    if (!projectName) {
      warn("กรุณากรอกชื่อโครงการวิจัย");
      return;
    }
    if (!fundSourceId) {
      warn("กรุณาเลือกแหล่งทุน");
      return;
    }
    var contractStartDate = contractStartInput.value;
    var contractEndDate = contractEndInput.value;
    var contractError = contractProblem(contractStartDate, contractEndDate);
    if (contractError) {
      warn(contractError);
      return;
    }

    addProjectButton.disabled = true;
    addProjectButton.textContent = "กำลังเพิ่มโครงการ...";
    try {
      var newProjectId = await nextProjectId(existingDocs);
      await db.collection("users").doc(user.uid).collection("projects").doc(newProjectId).set({
        projectName: projectName,
        fundSourceId: fundSourceId,
        contractStartDate: contractStartDate,
        contractEndDate: contractEndDate,
        ownerUserId: user.uid,
        createdAt: firebase.firestore.FieldValue.serverTimestamp(),
      });

      setAddFormOpen(false);
      existingDocs = await loadProjectList();
    } catch (err) {
      warn("เพิ่มโครงการไม่สำเร็จ: " + err.message);
    } finally {
      addProjectButton.disabled = false;
      addProjectButton.textContent = "บันทึกโครงการ";
    }
  });
})();
