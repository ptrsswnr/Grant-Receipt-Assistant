"""Local OCR service for the web app — nothing leaves this machine.

Usage: .venv/Scripts/python server.py [--port 8765] [--engine auto|openthai|typhoon]

Two engines:
- OpenThai 2.0 OCR Text — fast line OCR with per-line confidence and boxes; misses handwriting.
- Typhoon OCR 1.5 through a local Ollama (typhoon_engine.py) — an LLM-based OCR that reads handwriting
  but is slow on CPU and returns no confidence and no boxes. Needs Ollama with scb10x/typhoon-ocr1.5-3b.

--engine auto (default, 2026-12-09): both engines are loaded and each request picks one with ?engine=.
    The app (js/ocr-router.js) reads every page with OpenThai first and sends only the pages that need it
    (hand-filled forms, unknown document type, receipts without a readable amount/date) to Typhoon.
--engine openthai / typhoon: every request uses that one engine whatever it asks for — for comparison runs.
The scanned-estimate importer needs boxes, so it always asks for openthai.

GET  /health  -> {"ok": true, "mode", "engine" (the default engine's name), "engines": {"openthai", "typhoon"},
                  "typhoonReady": bool}
POST /ocr[?engine=openthai|typhoon][&pages=1,3]
              body = image bytes (png/jpg) -> {"engine", "text", "lines": [{"text", "confidence", "box"}],
              "lowConfidence", "seconds"}
              body = PDF bytes -> same fields for the whole file (pages joined in order), plus
              "pages": [{"page", "text", "lines", "lowConfidence"}] — every page (or only those listed in
              ?pages=) is rendered and read one at a time, so a large scan never has to fit in memory

Listens on 127.0.0.1 only. Answers browsers only from the origins in ALLOWED_ORIGINS
(the local static server and the live site). The page in new-receipt.html calls this
before the AI step; when it isn't running, the page simply skips OCR.
"""
import argparse
import json
import sys
import threading
import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import parse_qs, urlparse

HERE = Path(__file__).resolve().parent
MODEL_DIR = HERE / "OpenThai2.0-OCR-Text"
sys.path.insert(0, str(MODEL_DIR))
from runtime.line_engine import LineOCR  # noqa: E402

OPENTHAI_NAME = "OpenThai2.0-OCR-Text"
MODE = "auto"  # set from --engine
LOW_CONFIDENCE = 0.90
MAX_BYTES = 15 * 1024 * 1024
# A whole project's scanned documents in one PDF; localhost only, pages are read one at a time
MAX_PDF_BYTES = 300 * 1024 * 1024
PDF_DPI = 200
ALLOWED_ORIGINS = {
    "http://localhost:4173",
    "http://127.0.0.1:4173",
    "https://grant-receipt-assistant.web.app",
    "https://grant-receipt-assistant.firebaseapp.com",
}

engines = {}  # "openthai" -> LineOCR, "typhoon" -> TyphoonOCR
# One lock per engine: a page that takes Typhoon minutes must not hold up OpenThai requests
locks = {"openthai": threading.Lock(), "typhoon": threading.Lock()}


def engine_key(requested):
    """Which engine serves this request: the forced one, or the one asked for (default openthai)."""
    if MODE != "auto":
        return MODE
    return requested if requested in ("openthai", "typhoon") else "openthai"


def engine_label(key):
    return OPENTHAI_NAME if key == "openthai" else engines["typhoon"].name


def typhoon_ready():
    if "typhoon" not in engines:
        return False
    try:
        engines["typhoon"].check()
        return True
    except RuntimeError:
        return False


def bbox_of(corners):
    # Axis-aligned {x, y, w, h} in page pixels, not the engine's 4 corners: receipts store OCR lines in
    # Firestore, which rejects nested arrays. The estimate importer rebuilds table columns from it.
    if not corners:
        return None
    xs = [p[0] for p in corners]
    ys = [p[1] for p in corners]
    return {"x": round(min(xs), 1), "y": round(min(ys), 1),
            "w": round(max(xs) - min(xs), 1), "h": round(max(ys) - min(ys), 1)}


def lines_of(result):
    # Typhoon lines have no confidence: leave the key out (the app treats a missing one as "sure")
    out = []
    for ln in result["lines"]:
        line = {"text": ln["text"], "box": bbox_of(ln.get("box"))}
        if ln.get("confidence") is not None:
            line["confidence"] = round(float(ln["confidence"]), 4)
        out.append(line)
    return out


def low_confidence(lines):
    return [ln for ln in lines if ln.get("confidence", 1.0) < LOW_CONFIDENCE]


def read_with(key, image):
    with locks[key]:
        return engines[key].read(image)


def read_pdf(data, key, only_pages=None):
    import pypdfium2 as pdfium
    try:
        pdf = pdfium.PdfDocument(data)
    except pdfium.PdfiumError as err:
        raise ValueError(f"cannot open PDF: {err}")
    pages = []
    for i in range(len(pdf)):
        if only_pages and (i + 1) not in only_pages:
            continue
        image = pdf[i].render(scale=PDF_DPI / 72).to_pil()
        result = read_with(key, image)
        lines = lines_of(result)
        pages.append({
            "page": i + 1,
            "text": result["text"],
            "lines": lines,
            "lowConfidence": low_confidence(lines),
        })
    return pages


class Handler(BaseHTTPRequestHandler):
    def _cors(self):
        origin = self.headers.get("Origin", "")
        if origin in ALLOWED_ORIGINS:
            self.send_header("Access-Control-Allow-Origin", origin)
            self.send_header("Vary", "Origin")
            self.send_header("Access-Control-Allow-Methods", "GET, POST, OPTIONS")
            self.send_header("Access-Control-Allow-Headers", "Content-Type")
            # Chrome asks a public https page for permission before it may call localhost
            self.send_header("Access-Control-Allow-Private-Network", "true")

    def _json(self, status, body):
        data = json.dumps(body, ensure_ascii=False).encode("utf-8")
        self.send_response(status)
        self._cors()
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(data)))
        self.end_headers()
        self.wfile.write(data)

    def do_OPTIONS(self):  # noqa: N802
        origin_ok = self.headers.get("Origin", "") in ALLOWED_ORIGINS
        self.send_response(204 if origin_ok else 403)
        self._cors()
        self.end_headers()

    def do_GET(self):  # noqa: N802
        if self.path == "/health":
            return self._json(200, {
                "ok": True,
                "mode": MODE,
                "engine": engine_label(engine_key(None)),
                "engines": {"openthai": OPENTHAI_NAME if "openthai" in engines else None,
                            "typhoon": engines["typhoon"].name if "typhoon" in engines else None},
                "typhoonReady": typhoon_ready(),
            })
        return self._json(404, {"error": "not found"})

    def do_POST(self):  # noqa: N802
        url = urlparse(self.path)
        if url.path != "/ocr":
            return self._json(404, {"error": "not found"})
        origin = self.headers.get("Origin")
        if origin and origin not in ALLOWED_ORIGINS:
            return self._json(403, {"error": "origin not allowed"})
        query = parse_qs(url.query)
        key = engine_key((query.get("engine") or [None])[0])
        try:
            only_pages = {int(n) for n in (query.get("pages") or [""])[0].split(",") if n.strip()}
        except ValueError:
            return self._json(400, {"error": "pages must be numbers like 1,3"})
        length = int(self.headers.get("Content-Length") or 0)
        is_pdf = "pdf" in self.headers.get("Content-Type", "")
        if not 0 < length <= (MAX_PDF_BYTES if is_pdf else MAX_BYTES):
            return self._json(413, {"error": "file missing or too large"})
        body = self.rfile.read(length)
        start = time.perf_counter()
        if body[:5] == b"%PDF-":
            try:
                pages = read_pdf(body, key, only_pages)
            except ValueError as err:
                return self._json(400, {"error": str(err)})
            except RuntimeError as err:  # Typhoon: Ollama not running / model missing
                return self._json(502, {"error": str(err)})
            lines = [ln for p in pages for ln in p["lines"]]
            return self._json(200, {
                "engine": engine_label(key),
                "text": "\n".join(p["text"] for p in pages),
                "lines": lines,
                "lowConfidence": low_confidence(lines),
                "pages": pages,
                "seconds": round(time.perf_counter() - start, 3),
            })
        try:
            result = read_with(key, body)
        except ValueError as err:
            return self._json(400, {"error": str(err)})
        except RuntimeError as err:
            return self._json(502, {"error": str(err)})
        lines = lines_of(result)
        self._json(200, {
            "engine": engine_label(key),
            "text": result["text"],
            "lines": lines,
            "lowConfidence": low_confidence(lines),
            "seconds": round(time.perf_counter() - start, 3),
        })

    def log_message(self, fmt, *args):
        # don't print request bodies or paths with data; just method + status
        sys.stderr.write("%s %s\n" % (self.command, args[1] if len(args) > 1 else ""))


def main():
    global MODE
    parser = argparse.ArgumentParser()
    parser.add_argument("--port", type=int, default=8765)
    parser.add_argument("--engine", choices=["auto", "openthai", "typhoon"], default="auto")
    args = parser.parse_args()
    sys.stdout.reconfigure(encoding="utf-8")
    MODE = args.engine
    if MODE != "typhoon":
        engines["openthai"] = LineOCR(str(MODEL_DIR), threads=2)
    if MODE != "openthai":
        from typhoon_engine import TyphoonOCR
        engines["typhoon"] = TyphoonOCR()
        try:
            engines["typhoon"].check()
        except RuntimeError as err:
            print(f"คำเตือน (Typhoon): {err}")
    if MODE == "auto":
        print(f"เครื่องอ่าน: อัตโนมัติ — {OPENTHAI_NAME} อ่านก่อน แล้วส่งหน้าที่มีลายมือให้ {engines['typhoon'].name}")
    else:
        print(f"เครื่องอ่าน: {engine_label(MODE)} (ทุกหน้า)")
    server = ThreadingHTTPServer(("127.0.0.1", args.port), Handler)
    print(f"OCR ในเครื่องพร้อมใช้ที่ http://127.0.0.1:{args.port} (กด Ctrl+C เพื่อปิด)")
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass


if __name__ == "__main__":
    main()
