// ─────────────────────────────────────────────────────────────
// js/pii-mask.js — ปิดข้อมูลส่วนบุคคลในข้อความ OCR ก่อนข้อความออกนอกเครื่อง (2026-11-29)
// OCR (OpenThai 2.0) รันในเครื่องผู้ใช้ ข้อความดิบจึงยังอยู่ในเครื่อง โมดูลนี้ปิดข้อมูลทันทีหลัง OCR
// ก่อนส่งให้ AI/LLM และก่อนบันทึกลง Firestore — การตรวจใบเสร็จไม่ต้องใช้เลขบัตร ชื่อจริง ที่อยู่ หรือวันเกิด
//   - เลข 13 หลัก (บัตรประชาชน/เลขผู้เสียภาษี) → [เลขประจำตัว 13 หลัก]  (บอกว่ามีอยู่บนเอกสาร แต่ไม่บอกเลข)
//   - เบอร์โทร / เลขบัญชี / อีเมล / ที่อยู่ / วันเกิด → ป้ายแทน
//   - ชื่อคน (มีคำนำหน้า เช่น นาย/นาง/ผศ.ดร. หรือหลัง "ข้าพเจ้า"/"ชื่อ-สกุล") → [บุคคล-A] ชื่อเดียวกันได้ป้าย
//     เดียวกันตลอดทั้งใบเสร็จ (session) LLM จึงยังเทียบได้ว่าผู้รับเงินกับเจ้าของบัตรเป็นคนเดียวกัน
//   - หน้าสำเนาบัตรประชาชน → ส่งแค่ข้อสรุป (ชื่อเป็นป้าย, วันบัตรหมดอายุ, มีคำรับรองสำเนาหรือไม่)
// ชื่อบริษัท/ร้านค้า ชื่อโครงการ ยอดเงิน วันที่ในใบเสร็จ และตราประทับไม่ถูกปิด เพราะต้องใช้ตรวจ
// เป็น heuristic (regex) — ถ้า OCR อ่านเลข/ชื่อเพี้ยนมากจนรูปแบบไม่ตรง อาจหลุดได้บ้าง
// ใช้ได้ทั้งเบราว์เซอร์ (window.PiiMask) และ Node (require) — batch runner ใช้ตัวเดียวกัน
// ─────────────────────────────────────────────────────────────
(function (root, factory) {
  var api = factory(root);
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.PiiMask = api;
})(typeof self !== "undefined" ? self : this, function (root) {
  // เพิ่มเลขนี้ทุกครั้งที่แก้กติกาการปิดข้อมูล — บันทึกไว้กับผล OCR ที่ปิดแล้ว
  var VERSION = "1.5.0";

  var TH = "ก-๎";
  var TONES = /[่-์]/g;

  var TOKENS = {
    id13: "[เลขประจำตัว 13 หลัก]",
    phone: "[เบอร์โทร]",
    account: "[เลขบัญชี]",
    email: "[อีเมล]",
    address: "[ที่อยู่]",
    hidden: "[ปิดไว้]",
    cardDate: "[วันที่บนสำเนาบัตร]",
  };

  // บรรทัดที่มีแต่วันที่ เช่น "16 ก.ย. 2564", "16 Sep. 2021", "16/09/2564"
  var BARE_DATE = /^\s*\d{1,2}\s*(?:[ก-ฮ]{1,2}\.\s*[ก-ฮ]{1,2}\.?|[ก-๙]{4,12}|[A-Za-z]{3,9}\.?|[\/.-]\s*\d{1,2}\s*[\/.-])\s*\d{2,4}\s*$/;

  // ข้อความที่ใส่ใน prompt ทุกตัวที่รับข้อความ OCR ที่ปิดแล้ว
  var PROMPT_NOTE =
    "ข้อความ OCR ถูกปิดข้อมูลส่วนบุคคลไว้ก่อนส่งมา: [บุคคล-A], [บุคคล-B] ... คือชื่อบุคคล (ป้ายเดียวกัน = ชื่อสะกดเหมือนกันในเอกสารชุดนี้) " +
    "[เลขประจำตัว 13 หลัก], [เบอร์โทร], [เลขบัญชี], [อีเมล], [ที่อยู่], [ปิดไว้], [วันที่บนสำเนาบัตร] หมายถึงข้อมูลนั้นมีอยู่บนเอกสารแต่ถูกปิดไว้ ให้ถือว่ามีครบ " +
    "ห้ามแจ้งว่าขาดเพราะถูกปิด และห้ามขอให้แสดงข้อมูลเหล่านี้ หน้าสำเนาบัตรประชาชนส่งมาเป็นข้อสรุปแทนข้อความเดิม";

  var ID_SUMMARY_MARK = "[สรุปสำเนาบัตรประจำตัวประชาชน";
  var ID_DOCUMENT_NAME = "สำเนาบัตรประจำตัวประชาชนผู้รับเงิน"; // ตรงกับ documentTypes/id-card-copy เพื่อให้ตัวจำแนกเอกสารจับได้

  // ─── ป้ายชื่อบุคคล ───
  function label(n) {
    var s = "";
    n += 1;
    while (n > 0) { var r = (n - 1) % 26; s = String.fromCharCode(65 + r) + s; n = Math.floor((n - 1) / 26); }
    return s;
  }
  function labelIndex(s) {
    var n = 0;
    for (var i = 0; i < s.length; i++) n = n * 26 + (s.charCodeAt(i) - 64);
    return n - 1;
  }

  // session = ป้ายชื่อของเอกสารชุดเดียวกัน (ใบเสร็จหนึ่งใบ / ไฟล์นำเข้าหนึ่งไฟล์)
  // existingText: ข้อความที่ปิดไว้แล้วของชุดเดียวกัน (เช่นฉบับแก้ไข) — ป้ายใหม่ต่อจากป้ายเดิมที่มากที่สุด จะได้ไม่ซ้ำคนเดิม
  // opts.maskNames === false (หรือ window.PRIVACY_CONFIG.maskNames === false ในเบราว์เซอร์) = ไม่ปิดชื่อบุคคล (1.5.0)
  // เจ้าของโครงการ 2026-12-07: ช่วงทดสอบอัปโหลดแต่เอกสารชื่อสมมติ และจะขอ EC ก่อนใช้เอกสารจริง — ให้ AI ระบุตัวคนในคำแนะนำได้
  // ข้อมูลอื่น (เลข 13 หลัก เบอร์โทร บัญชี อีเมล ที่อยู่ วันเกิด) ยังปิดเสมอ
  function createSession(existingText, opts) {
    var cfg = (root && root.PRIVACY_CONFIG) || {};
    var keepNames = opts && typeof opts.maskNames === "boolean" ? !opts.maskNames : cfg.maskNames === false;
    var count = 0;
    var re = /\[บุคคล-([A-Z]+)\]/g;
    var m;
    while ((m = re.exec(String(existingText || "")))) count = Math.max(count, labelIndex(m[1]) + 1);
    return { names: {}, count: count, keepNames: keepNames };
  }

  function personToken(session, name) {
    var key = String(name).replace(TONES, "").replace(/[\s.]/g, "").toLowerCase();
    if (!session.names[key]) session.names[key] = "[บุคคล-" + label(session.count++) + "]";
    return session.names[key];
  }

  // ─── ชื่อบุคคล ───
  // คำนำหน้าชื่อ (ยาวก่อนสั้น) — "ศ." ต้องไม่ติดอักษรไทย/จุดข้างหน้า เพื่อไม่ให้ "พ.ศ." ถูกนับเป็นคำนำหน้า
  var TITLE = "(?:นางสาว|นาง|นาย|น\\.\\s?ส\\.|ด\\.\\s?ช\\.|ด\\.\\s?ญ\\.|ว่าที่\\s*ร\\.\\s?ต\\.(?:หญิง)?|ดร\\.|ผศ\\.|รศ\\.|(?<![" + TH + ".])ศ\\.|(?<![" + TH + ".])อ\\.|อาจารย์)";
  // ชื่อต้องไม่ตามด้วย "." — กันไม่ให้ "ผศ.ดร.[บุคคล-A]" (ที่ปิดแล้ว) ถูกอ่านใหม่เป็น "ผศ." + ชื่อ "ดร" (1.2.0)
  // ชื่อไทยขึ้นต้นด้วยพยัญชนะหรือสระหน้า (เ แ โ ใ ไ) เท่านั้น — กัน "พัฒนางาน" ถูกอ่านเป็น "นาง" + "านวิจัย"
  // และต้องไม่ตามด้วย "[" — กัน "นางสาว[บุคคล-A]" ถูกอ่านใหม่เป็น "นาง" + "สาว"
  var NAME_WORD = "[ก-ฮเ-ไ][" + TH + "]*";
  var THAI_NAME = new RegExp("((?:" + TITLE + "\\s*)+)(" + NAME_WORD + ")(?![" + TH + ".\\[])(?:\\s+(" + NAME_WORD + "))?", "g");
  // คำที่ขึ้นต้นด้วยคำนำหน้าแต่ไม่ใช่ชื่อคน (นายจ้าง, นายทะเบียน, นางพยาบาล ...)
  var NOT_A_NAME = /^(จ้าง|ทะเบียน|กรัฐมนตรี|ก$|หน้า|อำเภอ|ห้าง|พยาบาล|ทหาร|ตำรวจ|ช่าง|แพทย์|สัตวแพทย์|ด่าน|ประกัน|ทุน|ท่า|งาน)/;
  var ENGLISH_NAME = /\b(Mr|Mrs|Ms|Miss|Dr)\.?\s+([A-Z][a-zA-Z'-]+)(?:\s+([A-Z][a-zA-Z'-]+))?/g;
  // ชื่อที่ไม่มีคำนำหน้า แต่อยู่หลังคำบอกว่าเป็นชื่อ
  var LABELLED_NAME = new RegExp("(ข้าพเจ้า|ชื่อ\\s*-?\\s*(?:นาม)?สกุล|ชื่อตัวและชื่อสกุล|ชื่อผู้รับเงิน)(\\s*[:：]?\\s*)([" + TH + "]+)(?:\\s+([" + TH + "]+))?", "g");
  var LABELLED_SKIP = /^(อยู่|ได้|ขอ|นาย|นาง|น\.ส|ดร|ผศ|รศ|อาจารย์)/;

  // คำที่ตามหลังชื่อแต่ไม่ใช่นามสกุล (ตำแหน่ง/คำเชื่อม) — ไม่นับเป็นส่วนของชื่อ
  var NOT_A_SURNAME = /^(ผู้|หัวหน้า|ตำแหน่ง|อาจารย์|เจ้าหน้าที่|ลงชื่อ|วันที่|โดย|และ|กับ|เป็น|ได้|ขอ|รับ|จ่าย)/;

  function maskNames(line, session) {
    if (session && session.keepNames) return line;
    line = line.replace(THAI_NAME, function (all, title, first, last) {
      if (NOT_A_NAME.test(first)) return all;
      if (/อ\.\s*$/.test(title) && /^เมือง/.test(first)) return all; // "อ.เมือง" คืออำเภอ ไม่ใช่ชื่อคน
      if (last && NOT_A_SURNAME.test(last)) return title + personToken(session, first) + all.slice(title.length + first.length);
      return title + personToken(session, first + (last || ""));
    });
    line = line.replace(ENGLISH_NAME, function (all, title, first, last) {
      return title + ". " + personToken(session, first + (last || ""));
    });
    line = line.replace(LABELLED_NAME, function (all, lab, gap, first, last) {
      if (LABELLED_SKIP.test(first)) return all;
      return lab + gap + personToken(session, first + (last || ""));
    });
    return line;
  }

  // ─── ตัวเลข / ติดต่อ / ที่อยู่ ───
  var EMAIL = /[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g;
  var ACCOUNT_DASHED = /(?<!\d)\d{3}-\d-\d{5}-\d(?!\d)/g;
  var ACCOUNT_NEAR_LABEL = /(?<!\d)\d{10,12}(?!\d)/g;
  // เลข 13 หลัก เขียนติดกันหรือแบ่งกลุ่ม 1-4-5-2-1 (ปิดทุกตัว ไม่เช็ค checksum เพราะ OCR อ่านเพี้ยนได้)
  var ID13 = /(?<!\d)\d[ -]?\d{4}[ -]?\d{5}[ -]?\d{2}[ -]?\d(?!\d)/g;
  // เลขที่ไม่ปิด (1.1.0, เจ้าของโครงการ 2026-11-29): เลขประจำตัวผู้เสียภาษีของมหาวิทยาลัย — เป็นข้อมูลสาธารณะ
  // และเป็นจุดที่ต้องตรวจ (ผู้ซื้อในใบกำกับภาษีต้องเป็นมหาวิทยาลัย) จึงต้องส่งให้ LLM เห็นเลขจริง
  var KEEP_NUMBERS = ["0994000209983"];
  // OCR อาจอ่านเพี้ยนบางหลัก — เลขที่ต่างจากเลขที่เก็บไว้ไม่เกิน 2 หลัก (ตำแหน่งตรงกัน) ก็ไม่ปิด ให้ตัวตรวจเห็นและตัดสินเอง
  function maskId13(match) {
    var digits = match.replace(/\D/g, "");
    var keep = KEEP_NUMBERS.some(function (k) {
      var diff = 0;
      for (var i = 0; i < 13; i++) if (digits[i] !== k[i]) diff++;
      return diff <= 2;
    });
    return keep ? match : TOKENS.id13;
  }
  var PHONE = /(?<!\d)0\d{1,2}[ -]?\d{3}[ -]?\d{3,4}(?!\d)/g;
  // OCR มักทำวรรณยุกต์หาย ("เกิดวันที่" เป็น "เกิดวันที") — ไม้เอกเป็นตัวเลือก (1.3.0)
  var BIRTH = /((?:เกิด\s*วันที่?|วันเกิด|date\s*of\s*birth)\s*[:：]?)\s*\S.*$/i;
  var POSTCODE = /(?<!\d)\d{5}(?!\d)/;
  // ตัวย่อ (ม./ซ./ถ./ต./อ./จ.) ต้องไม่ติดอักษรไทย/จุดข้างหน้า — ไม่งั้นชื่อย่ออย่าง "เจ.ไอ.บี." ถูกนับเป็น จ. + อ.
  var AB = "(?<![" + TH + ".])";
  var ADDRESS_WORD = new RegExp("(เลขที่\\s*\\d|บ้านเลขที่|หมู่(?:ที่)?\\s*\\d|" + AB + "ม\\.\\s*\\d|ซอย|" + AB + "ซ\\.\\s*[" + TH + "\\d]|ถนน|" + AB + "ถ\\.\\s*[" + TH + "]|ตำบล|" + AB + "ต\\.\\s*(?!ค\\.)[" + TH + "]|แขวง|อำเภอ|" + AB + "อ\\.\\s*[" + TH + "]|เขต[" + TH + "]|จังหวัด|" + AB + "จ\\.\\s*[" + TH + "]|กรุงเทพ)", "g");

  function maskAddress(line) {
    var words = line.match(ADDRESS_WORD) || [];
    var postcode = POSTCODE.test(line);
    if (!(postcode && words.length >= 1) && words.length < 2) return line;
    // ปิดตั้งแต่เลขบ้าน/คำบอกที่อยู่ตัวแรกจนจบบรรทัด เก็บส่วนหน้าไว้ (เช่นชื่อบริษัท หรือคำว่า "ที่อยู่")
    var firstWord = line.search(ADDRESS_WORD);
    var houseNo = line.search(/\d+(?:\/\d+)?\s*(?=หมู่|ม\.|ซอย|ซ\.|ถนน|ถ\.|ตำบล|ต\.|แขวง)/);
    var postIdx = line.search(POSTCODE);
    var starts = [firstWord, houseNo, postcode ? postIdx : -1].filter(function (i) { return i >= 0; });
    var start = Math.min.apply(null, starts);
    return line.slice(0, start).replace(/\s+$/, "") + (start > 0 ? " " : "") + TOKENS.address;
  }

  function maskLine(text, session) {
    var line = String(text || "");
    if (!line) return line;
    line = line.replace(EMAIL, TOKENS.email);
    line = line.replace(ACCOUNT_DASHED, TOKENS.account);
    if (/บัญชี/.test(line)) line = line.replace(ACCOUNT_NEAR_LABEL, TOKENS.account);
    line = line.replace(ID13, maskId13);
    line = line.replace(PHONE, TOKENS.phone);
    line = line.replace(BIRTH, function (all, lab) { return lab.replace(/\s+$/, "") + " " + TOKENS.hidden; });
    // ที่อยู่ก่อนชื่อ (1.2.0): "อ." เป็นทั้งคำนำหน้าชื่อ (อาจารย์) และตัวย่ออำเภอ บรรทัดที่อยู่จึงต้องถูกปิดเป็น [ที่อยู่] ก่อน
    line = maskAddress(line);
    line = maskNames(line, session);
    return line;
  }

  // ─── หน้าสำเนาบัตรประชาชน ───
  function stripTones(s) { return String(s || "").replace(TONES, ""); }

  var CARD_WORDS = /บัตรประจาตัวประชาชน|บัตรประจำตัวประชาชน|thai\s*national\s*id|identification\s*card|identification\s*number/i;
  var CARD_DATES = /หมดอายุ|date\s*of\s*expiry|วันออกบัตร|date\s*of\s*issue|เกิดวันที|date\s*of\s*birth/i;
  // หน้าที่มีแบบฟอร์ม/ใบเสร็จอยู่ด้วย (เช่นถ่ายสำเนาบัตรไว้บน วจ.1) — ไม่แทนทั้งหน้า ปิดทีละบรรทัดแทน
  var OTHER_DOCUMENT = /วจ\.\s*\d|ใบสำคัญรับเงิน|ใบเสร็จ|ใบกำกับ|ใบรับรองการจ่าย|receipt|invoice/i;

  function isIdCardText(text) {
    var t = stripTones(text);
    if (t.indexOf(stripTones(ID_SUMMARY_MARK)) !== -1) return false;
    if (CARD_WORDS.test(t) && CARD_DATES.test(t)) return true;
    // สำเนาบัตรที่ OCR อ่านหัวบัตรไม่ออก (1.3.0): มีเลข 13 หลักและวันเกิดในหน้าเดียวกัน — แบบฟอร์มเบิกจ่ายไม่มีวันเกิด
    ID13.lastIndex = 0;
    var hasNumber = ID13.test(t) || t.indexOf(TOKENS.id13) !== -1;
    ID13.lastIndex = 0;
    return hasNumber && /เกิด\s*วันที|date\s*of\s*birth/i.test(t);
  }

  var TH_MONTHS = [
    ["มกราคม", "ม.ค"], ["กุมภาพันธ์", "ก.พ"], ["มีนาคม", "มี.ค"], ["เมษายน", "เม.ย"], ["พฤษภาคม", "พ.ค"], ["มิถุนายน", "มิ.ย"],
    ["กรกฎาคม", "ก.ค"], ["สิงหาคม", "ส.ค"], ["กันยายน", "ก.ย"], ["ตุลาคม", "ต.ค"], ["พฤศจิกายน", "พ.ย"], ["ธันวาคม", "ธ.ค"],
  ];
  var EN_MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];

  function iso(y, m, d) {
    y = Number(y);
    if (y > 2400) y -= 543;
    if (!(m >= 1 && m <= 12 && d >= 1 && d <= 31 && y > 1900 && y < 2200)) return null;
    return y + "-" + String(m).padStart(2, "0") + "-" + String(d).padStart(2, "0");
  }

  function parseDate(s) {
    s = stripTones(s);
    var m = s.match(/(\d{4})-(\d{2})-(\d{2})/);
    if (m) return iso(m[1], Number(m[2]), Number(m[3]));
    for (var i = 0; i < 12; i++) {
      var names = [stripTones(TH_MONTHS[i][0]), TH_MONTHS[i][1].replace(".", "\\.")];
      for (var j = 0; j < names.length; j++) {
        m = s.match(new RegExp("(\\d{1,2})\\s*" + names[j] + "\\.?\\s*(\\d{4})"));
        if (m) return iso(m[2], i + 1, Number(m[1]));
      }
    }
    m = s.match(/(\d{1,2})\s*([A-Za-z]{3})[a-z]*\.?\s*(\d{4})/);
    if (m && EN_MONTHS.indexOf(m[2].toLowerCase()) !== -1) return iso(m[3], EN_MONTHS.indexOf(m[2].toLowerCase()) + 1, Number(m[1]));
    m = s.match(/(\d{1,2})[\/.](\d{1,2})[\/.](\d{4})/);
    if (m) return iso(m[3], Number(m[2]), Number(m[1]));
    return null;
  }

  // วันบัตรหมดอายุ: บรรทัดที่มีคำว่าหมดอายุ (หรือบรรทัดถัดไป) — "ตลอดชีพ" สำหรับบัตรของผู้สูงอายุ
  function cardExpiry(lines) {
    for (var i = 0; i < lines.length; i++) {
      var line = stripTones(lines[i]);
      var at = line.search(/หมดอายุ|expiry/i);
      if (at === -1) continue;
      // 1.4.0: อ่านเฉพาะข้อความหลังคำว่าหมดอายุ — บรรทัดเดียวกันอาจมีวันออกบัตรอยู่ก่อน (เคยถูกหยิบเป็นวันหมดอายุ)
      var after = line.slice(at);
      var near = after + " " + (lines[i + 1] || "");
      if (/ตลอดชีพ|life\s*long/i.test(near)) return "ตลอดชีพ";
      var d = parseDate(after) || parseDate(lines[i + 1] || "");
      if (d) return d;
    }
    return null;
  }

  function cardHolderToken(lines, session) {
    for (var i = 0; i < lines.length; i++) {
      THAI_NAME.lastIndex = 0;
      var m = THAI_NAME.exec(lines[i]);
      if (!m || NOT_A_NAME.test(m[2])) continue;
      // 1.4.0: ตัดคำที่ไม่ใช่นามสกุลด้วยกฎเดียวกับ maskNames — ไม่งั้นคนเดียวกันได้ป้ายคนละตัวบนใบสำคัญกับบนบัตร
      var last = m[3] && !NOT_A_SURNAME.test(m[3]) ? m[3] : "";
      if (session && session.keepNames) return m[1].trim() + m[2] + (last ? " " + last : "");
      return m[1].trim() + personToken(session, m[2] + last);
    }
    return null;
  }

  function idCardSummary(lines, session) {
    var joined = lines.join("\n");
    var holder = cardHolderToken(lines, session);
    var expiry = cardExpiry(lines);
    ID13.lastIndex = 0;
    var hasNumber = ID13.test(joined);
    ID13.lastIndex = 0;
    var certified = stripTones(joined).indexOf(stripTones("สำเนาถูกต้อง")) !== -1;
    return [
      ID_SUMMARY_MARK + " — ข้อความเดิมของหน้านี้ไม่ถูกส่งออกนอกเครื่อง]",
      "เอกสาร: " + ID_DOCUMENT_NAME,
      "ชื่อผู้ถือบัตร: " + (holder || "อ่านไม่ได้"),
      "เลขประจำตัวประชาชน: " + (hasNumber ? TOKENS.id13 : "อ่านไม่ได้"),
      "วันบัตรหมดอายุ: " + (expiry || "อ่านไม่ได้"),
      "ข้อความรับรองสำเนาถูกต้อง: " + (certified ? "พบ" : "ไม่พบ"),
    ];
  }

  // ─── API ───
  // lines: [{ text, confidence, ... }] หรือ [string] ของ "หนึ่งหน้า" — คืนรูปแบบเดิม ข้อความปิดแล้ว
  function maskLines(lines, session) {
    session = session || createSession();
    lines = lines || [];
    var texts = lines.map(function (l) { return typeof l === "string" ? l : (l && l.text) || ""; });
    var asObjects = lines.length > 0 && typeof lines[0] !== "string";
    // บรรทัดที่เป็นวันที่ล้วนๆ ใกล้บรรทัดวันเกิด (ไม่เกิน 4 บรรทัด) คือวันออกบัตร/วันหมดอายุบนสำเนาบัตร — ปิดเสมอ
    // เพราะ AI เคยหยิบไปเป็นวันที่ใบเสร็จ (1.3.0) วันหมดอายุยังอยู่ในข้อสรุปของบัตร
    // ทำทุกกรณี รวมข้อความที่เคยปิดไว้แล้ว (บรรทัดวันเกิดที่ปิดแล้วยังมีคำว่า "เกิดวันที")
    var nearBirth = {};
    texts.forEach(function (t, i) {
      if (/เกิด\s*วันที|date\s*of\s*birth/i.test(stripTones(t))) for (var k = i - 4; k <= i + 4; k++) nearBirth[k] = true;
    });
    var maskEach = function () {
      return lines.map(function (l, i) {
        if (nearBirth[i] && BARE_DATE.test(stripTones(texts[i]))) return asObjects ? Object.assign({}, l, { text: TOKENS.cardDate }) : TOKENS.cardDate;
        return maskOne(l, texts[i], session, asObjects);
      });
    };
    if (isIdCardText(texts.join("\n"))) {
      var summary = idCardSummary(texts, session);
      var summaryLines = summary.map(function (t) { return asObjects ? { text: t, confidence: 1 } : t; });
      if (!OTHER_DOCUMENT.test(stripTones(texts.join("\n")))) return summaryLines;
      // หน้ามีทั้งแบบฟอร์มและสำเนาบัตร: ปิดทีละบรรทัด แล้วต่อท้ายด้วยข้อสรุปของบัตร
      return maskEach().concat(summaryLines);
    }
    return maskEach();
  }

  function maskOne(line, text, session, asObjects) {
    var masked = maskLine(text, session);
    if (!asObjects) return masked;
    var copy = {};
    Object.keys(line).forEach(function (k) { copy[k] = line[k]; });
    copy.text = masked;
    return copy;
  }

  // ข้อความหลายบรรทัดของหนึ่งเอกสาร/หน้า (เช่น ocrRaw[].text ที่บันทึกไว้ก่อนมีการปิดข้อมูล)
  function maskText(text, session) {
    if (!text) return text || "";
    return maskLines(String(text).split("\n"), session).join("\n");
  }

  // ผลจาก OCR server ({ lines, pages?: [{ lines }] }) → สำเนาที่ปิดข้อมูลแล้ว (ทีละหน้า เพราะสำเนาบัตรมักเป็นหน้าแยก)
  function maskOcrResult(ocrResult, session) {
    session = session || createSession();
    var out = {};
    Object.keys(ocrResult || {}).forEach(function (k) { out[k] = ocrResult[k]; });
    if (Array.isArray(ocrResult && ocrResult.pages) && ocrResult.pages.length) {
      out.pages = ocrResult.pages.map(function (p) {
        var page = {};
        Object.keys(p).forEach(function (k) { page[k] = p[k]; });
        page.lines = maskLines(p.lines || [], session);
        if (typeof p.text === "string") page.text = page.lines.map(function (l) { return l.text; }).join("\n");
        return page;
      });
      out.lines = [].concat.apply([], out.pages.map(function (p) { return p.lines; }));
    } else {
      out.lines = maskLines((ocrResult && ocrResult.lines) || [], session);
    }
    if (typeof out.text === "string") out.text = out.lines.map(function (l) { return typeof l === "string" ? l : l.text; }).join("\n");
    out.piiMaskVersion = VERSION;
    return out;
  }

  // ปิดข้อมูลในทุกข้อความของเอกสาร Firestore ที่บันทึกไว้ก่อนมีการปิดข้อมูล (ใช้ครั้งเดียว 2026-11-29)
  // เดินเฉพาะ object/array ธรรมดา — ค่าอื่น (Timestamp, ตัวเลข, null) คงไว้ตามเดิม
  // ข้อความที่เป็น JSON (เช่นคำตอบดิบของ LLM) แปลงก่อนแล้วปิดทีละค่า จะได้ไม่ทำโครงสร้าง JSON เสีย
  function maskDeep(value, session) {
    session = session || createSession();
    if (typeof value === "string") {
      var t = value.trim();
      if ((t[0] === "{" && t[t.length - 1] === "}") || (t[0] === "[" && t[t.length - 1] === "]")) {
        try {
          var parsed = JSON.parse(t);
          var maskedJson = JSON.stringify(maskDeep(parsed, session));
          // ไม่มีอะไรถูกปิด → คืนข้อความเดิมทุกตัวอักษร (ไม่จัดรูปแบบ JSON ใหม่ให้ข้อมูลวิจัยเปลี่ยนโดยไม่จำเป็น)
          return maskedJson === JSON.stringify(parsed) ? value : maskedJson;
        } catch (e) { /* ไม่ใช่ JSON จริง */ }
      }
      return maskText(value, session);
    }
    if (Array.isArray(value)) return value.map(function (v) { return maskDeep(v, session); });
    if (value && typeof value === "object" && Object.getPrototypeOf(value) === Object.prototype) {
      var out = {};
      Object.keys(value).forEach(function (k) { out[k] = maskDeep(value[k], session); });
      return out;
    }
    return value;
  }

  return {
    VERSION: VERSION,
    maskDeep: maskDeep,
    TOKENS: TOKENS,
    KEEP_NUMBERS: KEEP_NUMBERS,
    PROMPT_NOTE: PROMPT_NOTE,
    createSession: createSession,
    maskLine: maskLine,
    maskLines: maskLines,
    maskText: maskText,
    maskOcrResult: maskOcrResult,
    isIdCardText: isIdCardText,
    parseDate: parseDate,
  };
});
