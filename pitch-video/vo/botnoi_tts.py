"""สร้างเสียงพากย์ไทยด้วย Botnoi Voice API -> vo/th/vXX.mp3

ใช้:  python botnoi_tts.py test        ลองยิงประโยคเดียว (v05) ดูว่าคำสั่งถูกไหม
      python botnoi_tts.py all         สร้างครบ 11 ประโยค
      python botnoi_tts.py v03 v07     สร้างเฉพาะบางประโยค

คีย์อ่านจาก vo/botnoi.local.json (ไม่ขึ้น Git) — สคริปต์นี้ไม่พิมพ์คีย์ออกมาเด็ดขาด
อ้างอิงคู่มือ Botnoi Voice (อัปเดต 2026-11-12): header botnoi-token, ตอบกลับ audio_url
version ใน botnoi.local.json: "v4" (ค่าเริ่มต้น) หรือ "v2" — เลขผู้พูดของแต่ละเวอร์ชันไม่เหมือนกัน
"""
import json, os, sys, urllib.request, urllib.error

HERE = os.path.dirname(os.path.abspath(__file__))
BASE = "https://api-voice.botnoi.ai/openapi/v1/"
ENDPOINTS = {"v1": "generate_audio", "v2": "generate_audio_v2", "v4": "generate_audio_v4"}

# คำอ่าน (สะกดตัวเลข/คำอังกฤษเป็นเสียงอ่าน) — ซับในวิดีโอยังใช้ตัวเลขตามเดิม
LINES = {
    "v01": "นักวิจัยเกือบครึ่ง จากสามสิบสี่คนที่ตอบแบบสำรวจ ใช้เวลาแก้เอกสารเบิกหนึ่งรอบ นานกว่าหกชั่วโมง",
    "v02": "เพราะกว่าจะรู้ว่าขาดอะไร ก็ต่อเมื่อส่งไปแล้ว และเอกสารถูกตีกลับ",
    "v03": "Grant Receipt Assistant ตรวจใบเสร็จให้ ก่อนส่งถึงการเงิน",   # V4 split_english อ่านชื่ออังกฤษแยก
    "v04": "เริ่มจากประมาณการของโครงการ ระบบรู้ว่าแต่ละรายการตั้งงบไว้เท่าไหร่ และใช้ไปแล้วเท่าไหร่",
    "v05": "จากนั้นอัปโหลดใบเสร็จ แล้วกดตรวจ",
    "v06": "เอไอ ตรวจเจ็ดเรื่องตามระเบียบทุน ในเวลาไม่ถึงครึ่งนาที",
    "v07": "ผลบอกชัดว่าต้องแก้อะไร ใบนี้ยังไม่มีตราจ่ายแล้ว ซึ่งการเงินต้องตีกลับแน่นอน",
    "v11": "ไม่แน่ใจว่าระเบียบข้อไหนหมายถึงอะไร ถามผู้ช่วยในระบบได้เลย ตอบจากระเบียบของทุนเท่านั้น",
    "v08": "แก้ตามคำแนะนำ ส่งฉบับแก้ไข ผลออกมาผ่าน พร้อมส่งการเงิน",
    "v09": "จากแบบสำรวจ เอกสารหนึ่งชุดมักต้องแก้สองรอบ ตรวจก่อนส่ง ส่งครั้งแรกก็ถูกต้อง",
    "v10": "ลองใช้ได้เลย สแกนคิวอาร์ด้านล่าง",
}


def load_cfg(need_speaker=True):
    cfg = json.load(open(os.path.join(HERE, "botnoi.local.json"), encoding="utf-8"))
    key = str(cfg.get("apiKey", "")).strip()
    if not key or "วาง" in key:
        sys.exit("ยังไม่ได้ใส่ apiKey ใน vo/botnoi.local.json")
    spk = str(cfg.get("speaker", "")).strip()
    if need_speaker and (not spk or "ใส่" in spk):
        sys.exit("ยังไม่ได้ใส่ speaker ใน vo/botnoi.local.json")
    ver = str(cfg.get("version", "v4")).lower()
    if ver not in ENDPOINTS:
        sys.exit("version ต้องเป็น v1, v2 หรือ v4")
    return key, spk, float(cfg.get("speed", 1)), ver


def post(key, ver, body):
    req = urllib.request.Request(BASE + ENDPOINTS[ver], data=json.dumps(body, ensure_ascii=False).encode("utf-8"),
                                 method="POST", headers={"botnoi-token": key, "Content-Type": "application/json; charset=utf-8"})
    try:
        with urllib.request.urlopen(req, timeout=60) as r:
            return r.status, r.read()
    except urllib.error.HTTPError as e:
        return e.code, e.read()


def shape(raw, key):
    """สรุปคำตอบโดยไม่พิมพ์คีย์ และตัดข้อความยาวทิ้ง"""
    try:
        j = json.loads(raw)
        return json.dumps({k: (str(v)[:120]) for k, v in j.items()}, ensure_ascii=False).replace(key, "***")
    except Exception:
        return raw[:200].decode("utf-8", "replace").replace(key, "***")


def gen(vid, key, spk, speed, ver, out=None):
    body = {"text": LINES[vid], "speaker": spk, "volume": 100 if ver == "v4" else 1, "speed": speed,
            "type_media": "mp3", "save_file": "True", "language": "th"}
    if ver == "v4":
        body.update(trim_breath=True, split_english=True)
    status, raw = post(key, ver, body)
    if status != 200:
        return False, "HTTP %s %s" % (status, shape(raw, key))
    j = json.loads(raw)
    url = j.get("audio_url") or j.get("url") or (j.get("data") or {}).get("audio_url") if isinstance(j, dict) else None
    if not url:
        return False, "ไม่เจอลิงก์เสียงในคำตอบ: " + shape(raw, key)
    os.makedirs(os.path.join(HERE, "th"), exist_ok=True)
    out = out or os.path.join(HERE, "th", vid + ".mp3")
    os.makedirs(os.path.dirname(out), exist_ok=True)
    with urllib.request.urlopen(url, timeout=60) as r, open(out, "wb") as f:
        f.write(r.read())
    return True, out


def main():
    args = sys.argv[1:] or ["test"]
    key, spk, speed, ver = load_cfg()
    ids = ["v05"] if args == ["test"] else (list(LINES) if args == ["all"] else args)
    total = sum(len(LINES[v].replace(" ", "")) for v in ids)
    print("เวอร์ชัน %s ผู้พูด %s ความเร็ว %s · %d ตัวอักษร ≈ %.0f แต้ม" % (ver, spk, speed, total, total * (0.1 if ver == "v1" else 0.2)))
    for vid in ids:
        ok, msg = gen(vid, key, spk, speed, ver)
        print(vid, "OK" if ok else "FAIL", msg)
        if not ok:
            sys.exit(1)


if __name__ == "__main__":
    main()
