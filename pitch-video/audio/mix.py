"""Mix: music synthesised in code + sound effects + English narration (77.8 s).
Run: $LIB/.venv/Scripts/python.exe -I audio/mix.py <LIB> out/mix.wav
Music brief (owner, 2026-12-12): hopeful, forward-looking, innovation; more exciting but still credible.
D major, 100 BPM, I–V–vi–IV. Tension until the logo (12.9 s), bloom, pulse + arpeggio from the footage, lift at the pass (48.6 s)."""
import sys, os
LIB, OUT = sys.argv[1], sys.argv[2]
sys.path.insert(0, LIB)
import numpy as np, soundfile as sf, soxr
from scipy.ndimage import uniform_filter1d
from core.audio import sfx as X
SR, DUR = X.SR, 77.8
HERE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
rng = np.random.default_rng(11)
N = int(DUR * SR); T = np.arange(N) / SR
pad = np.zeros((N, 2)); drums = np.zeros((N, 2)); arp = np.zeros((N, 2)); lead = np.zeros((N, 2)); low = np.zeros((N, 2)); fx = np.zeros((N, 2)); vo = np.zeros((N, 2))
BEAT = 0.6; BAR = 2.4
def hz(m): return 440 * 2 ** ((m - 69) / 12)
def tt(d): return np.arange(int(d * SR)) / SR
def env(d, att, rel):
    t = tt(d); return np.clip(np.minimum(t / max(att, 1e-4), (d - t) / max(rel, 1e-4)), 0, 1)
def sine(f, d, harm=((1, 1),)):
    t = tt(d); return sum(w * np.sin(2 * np.pi * f * k * t + rng.random() * 6) for k, w in harm)
def supersaw(f, d, n=5, det=.012):
    t = tt(d); x = sum(2 * ((t * f * (1 + det * (i - n // 2) / 2) + rng.random()) % 1) - 1 for i in range(n)) / n
    return X.lp(x, 2600, 2)
def pluck(f, d=.32, bright=1.0):
    return sine(f, d, ((1, 1), (2, .45 * bright), (3, .2 * bright), (4, .08))) * X.env_exp(d, .09)
def bell(f, d=1.2):
    return sine(f, d, ((1, 1), (2.01, .5), (3, .25), (4.2, .12))) * X.env_exp(d, .35) * env(d, .004, .05)
def clap():
    x = np.zeros(int(.2 * SR))
    for k in (0, .011, .023):
        s = int(k * SR); b = X.bp(X.noise(.15), 900, 3200) * X.env_exp(.15, .03); x[s:s + len(b)] += b[:len(x) - s]
    return X.norm(x)
def hat(): return X.hp(X.noise(.05), 7000) * X.env_exp(.05, .012)
def riser(d):
    t = tt(d); n = X.noise(d); out = np.zeros_like(n)
    for i in range(0, len(n), 960):
        f = 300 + 6000 * (i / len(n)) ** 2; hi = min(len(n), i + 960); out[i:hi] = X.bp(n[max(0, i - 3000):hi], f * .8, f * 1.25)[-(hi - i):]
    return X.norm(out * (t / d) ** 2)
def impact():
    x = X.lp(X.noise(1.2), 900) * X.env_exp(1.2, .25) * .5; th = X.thump(1, 48); x[:len(th)] += th
    return X.norm(x)

PROG = [(50, [62, 66, 69]), (57, [61, 64, 69]), (59, [62, 66, 71]), (55, [62, 67, 71])]   # D A Bm G

# ── 0–12.9 problem: low drone that swells + clock that speeds up + riser into the logo ──
d = 12.9
X.add(pad, (sine(hz(38), d) * .6 + sine(hz(45), d) * .3) * env(d, 1.5, .4) * np.linspace(.4, 1, int(d * SR)), 0, .45)
t, k = 0.9, 0
while t < 12.2:
    X.add(fx, X.click(1.4 if k % 2 else 1.1, .5), t, .11, -.2 if k % 2 else .2); t += max(.17, .55 - .035 * k); k += 1
for i in range(0, 260, 3):                      # documents flying in (film.js PILE)
    b = 0.9 + 11.5 * (i / 260) ** 0.62
    X.add(fx, X.lp(X.hp(X.noise(.12), 900), 5000) * X.env_exp(.12, .03), b, .05 + .03 * rng.random(), rng.uniform(-.8, .8))
for s_ in sorted(rng.uniform(1.6, 11.8, 22)): X.add(fx, X.thump(1, 90 + 30 * rng.random()), s_, .15, rng.uniform(-.6, .6))
X.add(fx, X.rumble(4.0), 8.4, .3)
X.add(fx, riser(2.6), 10.3, .25)
X.add(fx, X.whoosh(1.4), 12.3, .45)
X.add(fx, impact(), 12.9, .5); X.add(fx, X.ding(), 12.95, .3)

# ── 12.9 onward: harmony ──
def bars(t0, t1):
    i = 0
    while t0 + i * BAR < t1 - .05:
        yield i, t0 + i * BAR; i += 1
START = 12.9
for i, st in bars(START, DUR - .3):
    root, ch = PROG[i % 4]; dd = min(BAR + .6, DUR - st)
    lift = 1.0 if st < 58.9 else 1.25
    for n in ch + [ch[0] + 12]:                 # airy supersaw pad
        X.add(pad, supersaw(hz(n), dd) * env(dd, .5 if i == 0 else .08, .6), st, .07 * lift, rng.uniform(-.6, .6))
    if st >= 19.0 - .05:                        # sub bass on the root, eighth-note pulse
        for e in range(8):
            X.add(low, sine(hz(root - 12), .28, ((1, 1), (2, .25))) * env(.28, .005, .12), st + e * BEAT / 2, .28)
    # 16th arpeggio (hopeful, moving forward) from the title, brighter octave after the pass
    if st >= 14.6 - .05:
        notes = [ch[0], ch[1], ch[2], ch[1] + 12, ch[2] + 12, ch[1] + 12, ch[2], ch[1]]
        for e in range(16):
            tt_ = st + e * BEAT / 4
            if 69.3 < tt_ < 74.2: continue     # breathe under the "right first time" moment and the fold
            n = notes[e % 8] + (12 if st >= 58.9 else 0)
            X.add(arp, pluck(hz(n), .3, 1.2 if st >= 58.9 else .9), tt_, .09 if e % 4 == 0 else .06, .35 * np.sin(e * 1.3))

# drums: soft four-on-the-floor from the footage, claps on 2 & 4, offbeat hats; drop out before the pass
kicks = []
for i, st in bars(START, DUR - .3):
    for b in range(4):
        bt = st + b * BEAT
        if bt < 19.0 or 57.9 <= bt < 58.9 or 69.3 <= bt < 74.2 or bt > 76.7: continue
        X.add(drums, X.thump(1, 52), bt, .5); kicks.append(bt)
        if b in (1, 3): X.add(drums, clap(), bt, .13 if bt < 58.9 else .17)
        X.add(drums, hat(), bt + BEAT / 2, .05, .3)
        if bt >= 58.9: X.add(drums, hat(), bt + BEAT / 4, .025, -.3); X.add(drums, hat(), bt + 3 * BEAT / 4, .025, -.3)

# lead motif after the pass: a simple rising bell phrase (the "future" line)
MOT = [(0, 74), (.6, 76), (1.2, 78), (1.8, 81), (3.0, 78), (3.6, 81), (4.2, 83), (4.8, 86)]
for rep in (58.9, 63.7):
    for o, n in MOT: X.add(lead, bell(hz(n), 1.4), rep + o, .1, .15)
# end card: final chord bloom
for n in (62, 66, 69, 74, 78): X.add(lead, bell(hz(n), 3.0), 74.2 + (n - 62) * .02, .08, rng.uniform(-.4, .4))

# sidechain pump on pad/arp/low from every kick
pump = np.ones(N)
for kb in kicks:
    s = int(kb * SR); e = min(N, s + int(.35 * SR)); x = np.arange(e - s) / SR
    pump[s:e] = np.minimum(pump[s:e], 1 - .45 * np.exp(-x / .09))

# ── effects on the picture ──
X.add(fx, X.whoosh(.6), 18.5, .3)                      # zoom into the app
for tsw in (26.5, 30.0, 35.0, 45.0, 55.3):                   # swipe transitions between screens
    X.add(fx, X.whoosh(.55), tsw - .05, .22, -.3)
X.add(fx, X.click(1.2, 1), 28.7, .3)                   # press check
for j in range(7): X.add(fx, X.step(), 30.5 + j * .45, .16, -.3 + j * .1)
X.add(fx, X.thump(1, 70), 35.6, .4)                    # verdict "needs fixing"
X.add(fx, riser(1.8), 57.1, .18)
X.add(fx, impact(), 58.9, .45); X.add(fx, X.ding(), 59., .3)   # "pass"
for tc in (67.85, 68.45): X.add(fx, X.click(.9, 1), tc, .3)      # countdown 2→1→0
X.add(fx, X.pop(), 69.2, .3); X.add(fx, X.ding(1.0), 69.35, .4)   # "ถูกต้อง"
X.add(fx, X.whoosh(.8), 71.4, .25)
def boing(d=.45):                                      # cartoon spring: pitch wobbles down
    t = tt(d); f = 260 + 140 * np.exp(-t * 7) * np.cos(t * 40); return np.sin(2 * np.pi * np.cumsum(f) / SR) * X.env_exp(d, .14)
X.add(fx, X.whoosh(.35), 73.2, .15)                   # logo drops in
X.add(fx, boing(), 73.55, .3)                         # lands and squashes
for k_, n_ in enumerate((88, 93, 96)): X.add(fx, bell(hz(n_), .5), 73.6 + k_ * .06, .05, -.3 + .3 * k_)   # sparkles
X.add(fx, bell(hz(98), .35), 74.3, .07)               # wink
X.add(fx, X.ding(.8), 74.2, .3)

# ── narration ──
VO = [('v01', .4), ('v02', 7.8), ('v03', 14.9), ('v04', 19.6), ('v05', 26.8), ('v06', 30.3), ('v07', 36.0), ('v11', 45.4), ('v08', 57.2), ('v09', 63.9), ('v10', 74.2)]
duck = np.zeros(N)
if os.environ.get('VO_TIMES'):                        # ปรับเวลาเริ่มบางประโยค เช่น '{"v02": 8.5}' (เสียงไทยยาวกว่าอังกฤษ)
    _t = __import__('json').loads(os.environ['VO_TIMES']); VO = [(v, _t.get(v, t)) for v, t in VO]
VO_DIR = os.environ.get('VO_DIR') or os.path.join(HERE, 'vo', 'en')   # ตั้ง VO_DIR เพื่อลองเสียงพากย์ชุดอื่น (ไฟล์ที่ไม่มีจะข้ามไป)
for vid, at in VO:
    if not os.path.exists(os.path.join(VO_DIR, vid + '.wav')): continue
    x, sr = sf.read(os.path.join(VO_DIR, vid + '.wav'), dtype='float32')
    if x.ndim > 1: x = x.mean(1)
    x = X.hp(soxr.resample(x, sr, SR), 90)
    def vrms(y):                                       # loudness of the speech itself (frames above 10% of the loudest), not the peak:
        f = y[:len(y) // 480 * 480].reshape(-1, 480); r = np.sqrt((f ** 2).mean(1)); v = r[r > r.max() * .1]   # v04 has one spike at 0 dB,
        return np.sqrt((v ** 2).mean())                                                                     # so peak-normalising made it ~6 dB quieter
    x = x * (10 ** (-20 / 20) / vrms(x))
    x = X.compress(x, thr=.3, ratio=3)
    x = x * (10 ** (-20 / 20) / vrms(x))
    x = X.limit(x, .95)
    X.add(vo, x, at, .62 * 1.9)
    s, e = int((at - .15) * SR), min(N, int((at + len(x) / SR + .2) * SR)); duck[s:e] = 1
duck = uniform_filter1d(duck, int(.25 * SR))
mg = (1 - duck * (1 - 10 ** (-10 / 20)))[:, None]      # music −10 dB under the voice
music = (pad * pump[:, None] * 1.0 + arp * pump[:, None] + low * pump[:, None] + drums + lead) * .55
mix = music * mg + fx * (1 - duck[:, None] * .35) * .8 + vo
mix[-int(1.4 * SR):] *= np.linspace(1, 0, int(1.4 * SR))[:, None]
mix = np.stack([X.limit(mix[:, c], .9) for c in range(2)], 1)
sf.write(OUT, mix.astype(np.float32), SR)
print('mix', OUT, round(len(mix) / SR, 2), 's peak', round(float(np.abs(mix).max()), 3))
