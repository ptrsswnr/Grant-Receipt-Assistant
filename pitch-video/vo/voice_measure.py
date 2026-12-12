"""วัดโทนเสียง (ระดับเสียงสูงต่ำ ความกว้างของการขึ้นลง ความเร็วพูด) เพื่อหาเสียงไทยที่ใกล้เสียงอังกฤษเดิมที่สุด

ใช้:  python voice_measure.py ref                 วัดเสียงอังกฤษเดิม (vo/en/*.wav)
      python voice_measure.py files a.mp3 b.mp3    วัดไฟล์ใดๆ
ฟังไม่ได้ จึงใช้ตัวเลขแทนหู: pitch กลาง (Hz), ช่วงขึ้นลง (semitone), พยางค์โดยประมาณต่อวินาที
"""
import glob, json, os, subprocess, sys
import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
SR = 16000


def load(path):
    raw = subprocess.run(["ffmpeg", "-v", "error", "-i", path, "-ac", "1", "-ar", str(SR), "-f", "f32le", "-"],
                         capture_output=True, check=True).stdout
    return np.frombuffer(raw, dtype=np.float32)


def pitch_track(x):
    win, hop, f = int(.04 * SR), int(.01 * SR), []
    lo, hi = SR // 400, SR // 70                         # 70–400 Hz
    for i in range(0, len(x) - win, hop):
        w = x[i:i + win] * np.hanning(win)
        if np.sqrt(np.mean(w ** 2)) < 0.01:
            continue
        ac = np.correlate(w, w, "full")[win - 1:]
        if ac[0] <= 0:
            continue
        lag = lo + int(np.argmax(ac[lo:hi]))
        if ac[lag] / ac[0] > 0.45:                       # เฉพาะช่วงที่มีเสียงก้องชัด
            f.append(SR / lag)
    return np.array(f)


def rate(x):
    """นับยอดพลังงาน (ประมาณพยางค์) ต่อวินาทีของช่วงที่มีเสียงพูด"""
    hop = int(.01 * SR)
    e = np.array([np.sqrt(np.mean(x[i:i + hop * 2] ** 2)) for i in range(0, len(x) - hop * 2, hop)])
    e = np.convolve(e, np.ones(5) / 5, "same")
    thr = max(e.max() * .12, 1e-4)
    peaks = [i for i in range(1, len(e) - 1) if e[i] > thr and e[i] >= e[i - 1] and e[i] > e[i + 1]]
    peaks = [p for k, p in enumerate(peaks) if k == 0 or p - peaks[k - 1] > 9]   # ห่างกัน ≥ 0.1 วิ
    speech = (e > thr).sum() * hop / SR
    return len(peaks) / speech if speech else 0


def measure(paths):
    f, r = [], []
    for p in paths:
        x = load(p); f.append(pitch_track(x)); r.append(rate(x))
    f = np.concatenate(f)
    if len(f) < 20:
        return None
    med = float(np.median(f))
    spread = float(12 * np.log2(np.percentile(f, 90) / np.percentile(f, 10)))
    return {"pitch_hz": round(med), "range_st": round(spread, 1), "syll_per_s": round(float(np.mean(r)), 1)}


def distance(a, ref):
    """ความต่างจากเสียงอ้างอิง (ยิ่งน้อยยิ่งใกล้)"""
    return round(abs(12 * np.log2(a["pitch_hz"] / ref["pitch_hz"])) / 2
                 + abs(a["range_st"] - ref["range_st"]) / 3
                 + abs(a["syll_per_s"] - ref["syll_per_s"]) / 1.5, 2)


if __name__ == "__main__":
    if sys.argv[1:2] == ["ref"]:
        m = measure(sorted(glob.glob(os.path.join(HERE, "en", "v*.wav"))))
        json.dump(m, open(os.path.join(HERE, "ref_voice.json"), "w"))
        print("เสียงอังกฤษเดิม (af_heart):", m)
    else:
        for p in sys.argv[2:]:
            print(os.path.basename(p), measure([p]))
