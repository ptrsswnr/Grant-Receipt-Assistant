// ─────────────────────────────────────────────────────────────
// js/home-summary.js — ภาพรวมของผู้ใช้บนหน้าแรก (index.html)
//
// ก่อนหน้านี้หน้าแรกไม่มีข้อมูลของผู้ใช้เลยสักตัว เป็นหน้าอธิบายระบบล้วนๆ ทั้งที่ผู้ใช้ล็อกอินอยู่แล้ว
// เลยรู้สึกว่างและไม่รู้ว่าตัวเองอยู่ตรงไหนของงาน — บล็อกนี้เติม "ตัวเลขของคุณ" เข้าไป
//
// ตัวเลขทุกตัวมาจาก Firestore จริงของผู้ใช้คนที่ล็อกอินอยู่ ไม่มีการเดาหรือใส่ค่าหลอกไว้ให้ดูมีของ
// ถ้าอ่านไม่ได้ (เช่นยังไม่มี index) จะซ่อนบล็อกนี้ไปเงียบๆ ไม่ขึ้น error ให้ผู้ใช้ตกใจ เพราะหน้าแรก
// ไม่ใช่หน้าที่ต้องพึ่งข้อมูลนี้ถึงจะใช้งานต่อได้
//
// ใช้คลาสเดิมทั้งหมด (.stat-tile, .bar-row, .chip-status) ไม่มีคลาสใหม่ — ดู docs/02-design/DESIGN.md
// ─────────────────────────────────────────────────────────────

(async function () {
  var box = document.getElementById("homeSummary");
  if (!box || !window.AUTH_READY) return;

  var STATUSES = [
    { name: "ผ่าน", kind: "pass" },
    { name: "ต้องแก้ไข", kind: "fix" },
    { name: "ต้องชี้แจง/ขออนุมัติ", kind: "approval" },
    { name: "ไม่เข้าเงื่อนไข", kind: "reject" },
  ];

  function esc(s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }

  function money(n) {
    return "฿" + Number(n || 0).toLocaleString("th-TH", { minimumFractionDigits: 2 });
  }

  var user = await window.AUTH_READY;
  if (!user) return;

  var db = firebase.firestore();
  var projectCount = 0;
  var receipts = [];
  try {
    var projectSnap = await db.collection("users").doc(user.uid).collection("projects").get();
    projectCount = projectSnap.size;
    var receiptSnap = await db.collectionGroup("receipts").where("ownerUserId", "==", user.uid).get();
    receiptSnap.forEach(function (doc) { receipts.push(doc.data()); });
  } catch (err) {
    console.warn("หน้าแรก: อ่านภาพรวมไม่ได้ ข้ามบล็อกนี้ไป", err);
    return;
  }

  // ยังไม่มีโครงการ = บัญชีใหม่ บอกขั้นตอนแรกแทนที่จะโชว์เลขศูนย์สี่ช่อง
  if (projectCount === 0) {
    box.innerHTML =
      '<div class="banner banner--info"><p class="text-body">' +
        'เริ่มต้นใช้งาน: สร้างโครงการวิจัยของคุณที่หน้า <a href="projects.html">โครงการของฉัน</a> ' +
        'แล้วนำเข้าประมาณการ จากนั้นจึงอัปโหลดใบเสร็จเข้ามาตรวจได้' +
      '</p></div>';
    box.hidden = false;
    return;
  }

  var counts = {};
  var total = 0;
  receipts.forEach(function (r) {
    counts[r.status] = (counts[r.status] || 0) + 1;
    if (typeof r.confirmedAmount === "number") total += r.confirmedAmount;
  });
  var passed = counts["ผ่าน"] || 0;
  var needsWork = receipts.length - passed;

  var tiles =
    '<div class="grid-4">' +
      '<div class="stat-tile"><div class="stat-tile__value">' + projectCount + '</div>' +
        '<div class="stat-tile__label">โครงการที่คุณดูแล</div></div>' +
      '<div class="stat-tile"><div class="stat-tile__value">' + receipts.length + '</div>' +
        '<div class="stat-tile__label">ใบเสร็จที่ส่งตรวจแล้ว</div></div>' +
      '<div class="stat-tile"><div class="stat-tile__value stat-tile__value--pass">' + passed + '</div>' +
        '<div class="stat-tile__label">ผ่าน พร้อมส่งการเงิน</div></div>' +
      '<div class="stat-tile"><div class="stat-tile__value stat-tile__value--fix">' + needsWork + '</div>' +
        '<div class="stat-tile__label">ยังต้องจัดการต่อ</div></div>' +
    '</div>';

  var bars = "";
  if (receipts.length) {
    bars = STATUSES.map(function (s) {
      var n = counts[s.name] || 0;
      var percent = Math.round((n / receipts.length) * 100);
      return '<div class="bar-row">' +
        '<div class="bar-row__label"><span class="chip-status chip-status--' + s.kind + '">' + esc(s.name) + '</span></div>' +
        '<div class="bar-row__track"><div class="bar-row__fill bar-row__fill--' + s.kind + '" style="width:' + percent + '%"></div></div>' +
        '<div class="bar-row__value">' + n + '</div>' +
        '</div>';
    }).join("");
  }

  box.innerHTML =
    '<h2>ภาพรวมของคุณ</h2>' + tiles +
    (bars ? '<div class="card" style="margin-top:var(--sp-5);">' + bars +
      '<p class="help-text">ยอดรวมใบเสร็จที่ส่งตรวจแล้ว ' + esc(money(total)) + '</p></div>' : "") +
    '<div class="row" style="margin-top:var(--sp-4);">' +
      '<a class="btn btn-secondary btn-md" href="projects.html">ดูโครงการและประมาณการ</a>' +
    '</div>';
  box.hidden = false;
})();
