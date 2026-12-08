"""Typhoon OCR 1.5 (SCB 10X, Apache-2.0) through a local Ollama server — an LLM-based OCR engine.

Used by server.py when started with --engine typhoon. Nothing leaves this machine: the page image goes
to Ollama on 127.0.0.1:11434 only.

Setup (once): install Ollama from https://ollama.com, then `ollama pull scb10x/typhoon-ocr1.5-3b` (~3.2 GB).

How the model is called follows the official typhoon-ocr package (packages/typhoon_ocr/typhoon_ocr/ocr_utils.py,
task "v1.5"): the fixed v1.5 prompt (the model card says it works with this prompt only), the page image
resized so the longest side is 1800 px, temperature 0.1, top_p 0.6, repetition penalty 1.1.

Output differs from OpenThai: plain Markdown (tables as HTML), no per-line confidence and no boxes.
read() turns it into the same {"text", "lines"} shape server.py already returns; lines carry no
"confidence" key (the app then shows no "OCR ไม่มั่นใจ" note) and "box" is None.
"""
import base64
import html
import io
import json
import os
import re
import urllib.error
import urllib.request

from PIL import Image

MODEL = "scb10x/typhoon-ocr1.5-3b"
OLLAMA_URL = "http://127.0.0.1:11434/api/chat"
TARGET_DIM = 1800
# CPU-only machines take minutes per page; give Ollama plenty of time
TIMEOUT_SECONDS = 900

# Verbatim from typhoon-ocr ocr_utils.py PROMPTS_SYS["v1.5"], figure_language="Thai"
PROMPT_V15 = """Extract all text from the image.


Instructions:
- Only return the clean Markdown.
- Do not include any explanation or extra text.
- You must include all information on the page.


Formatting Rules:
- Tables: Render tables using <table>...</table> in clean HTML format.
- Equations: Render equations using LaTeX syntax with inline ($...$) and block ($$...$$).
- Images/Charts/Diagrams: Wrap any clearly defined visual areas (e.g. charts, diagrams, pictures) in:


<figure>
Describe the image's main elements (people, objects, text), note any contextual clues (place, event, culture), mention visible text and its meaning, provide deeper analysis when relevant (especially for financial charts, graphs, or documents), comment on style or architecture if relevant, then give a concise overall summary. Describe in Thai.
</figure>


- Page Numbers: Wrap page numbers in <page_number>...</page_number> (e.g., <page_number>14</page_number>).
- Checkboxes: Use ☐ for unchecked and ☑ for checked boxes.
    """

FIGURE_MARK = "[รูปภาพ]"


def resize_if_needed(img):
    # Same rule as the official package: scale the longest side to 1800 px once either side exceeds 300
    w, h = img.size
    if w <= 300 and h <= 300:
        return img
    scale = TARGET_DIM / max(w, h)
    return img.resize((max(1, round(w * scale)), max(1, round(h * scale))), Image.LANCZOS)


def to_png_base64(img):
    buf = io.BytesIO()
    img.convert("RGB").save(buf, format="PNG")
    return base64.b64encode(buf.getvalue()).decode("ascii")


def markdown_to_lines(md):
    """Markdown/HTML from the model -> plain text lines the rest of the pipeline expects.

    - <figure>...</figure> holds the model's own description of a picture, not text on the page.
      It is replaced by a marker so a description can never pass for a stamp or a heading.
    - <page_number> is dropped (the app adds its own "--- หน้า N ---").
    - Table rows become one line each, cells joined by " | ".
    - Markdown heading/bold/list markers are removed; the words stay.
    """
    text = re.sub(r"<figure>.*?</figure>", "\n" + FIGURE_MARK + "\n", md, flags=re.S | re.I)
    text = re.sub(r"<page_number>.*?</page_number>", "", text, flags=re.S | re.I)
    text = re.sub(r"</t[dh]>\s*<t[dh][^>]*>", " | ", text, flags=re.I)
    text = re.sub(r"</?tr[^>]*>", "\n", text, flags=re.I)
    text = re.sub(r"<br\s*/?>", "\n", text, flags=re.I)
    text = re.sub(r"<[^>]+>", "", text)
    text = html.unescape(text)
    lines = []
    for raw in text.splitlines():
        line = re.sub(r"^\s*(#{1,6}\s+|[-*+]\s+|>\s*)", "", raw)
        line = re.sub(r"(\*\*|__)(.+?)\1", r"\2", line)
        line = re.sub(r"\s+", " ", line).strip(" |")
        if line:
            lines.append(line)
    return lines


class TyphoonOCR:
    name = "Typhoon-OCR-1.5-3B (Ollama)"

    def check(self):
        """Raise RuntimeError with a Thai message if Ollama or the model isn't there."""
        try:
            with urllib.request.urlopen("http://127.0.0.1:11434/api/tags", timeout=5) as resp:
                tags = json.load(resp)
        except (urllib.error.URLError, OSError):
            raise RuntimeError("ต่อ Ollama ไม่ได้ — เปิดโปรแกรม Ollama ก่อน (https://ollama.com)")
        names = [m.get("name", "") for m in tags.get("models", [])]
        if not any(n.startswith(MODEL) for n in names):
            raise RuntimeError(f"ยังไม่มีโมเดล — สั่ง: ollama pull {MODEL}")

    def read(self, image):
        """image: PIL.Image or encoded image bytes. Returns {"text", "lines", "markdown"}."""
        if not isinstance(image, Image.Image):
            try:
                image = Image.open(io.BytesIO(image))
            except Exception as err:  # noqa: BLE001 - any decode failure is a bad upload
                raise ValueError(f"cannot open image: {err}")
        body = json.dumps({
            "model": MODEL,
            "stream": False,
            "messages": [{"role": "user", "content": PROMPT_V15, "images": [to_png_base64(resize_if_needed(image))]}],
            # num_gpu 0 = CPU only: on the owner's machine Ollama picked the AMD RX 550X through Vulkan and the
            # model crashed mid-page ("ggml_vulkan: device lost"). Set TYPHOON_GPU=1 to let Ollama use a GPU.
            "options": dict({"temperature": 0.1, "top_p": 0.6, "repeat_penalty": 1.1, "num_ctx": 16384, "num_predict": 16384},
                            **({} if os.environ.get("TYPHOON_GPU") == "1" else {"num_gpu": 0})),
        }).encode("utf-8")
        req = urllib.request.Request(OLLAMA_URL, data=body, headers={"Content-Type": "application/json"})
        try:
            with urllib.request.urlopen(req, timeout=TIMEOUT_SECONDS) as resp:
                result = json.load(resp)
        except urllib.error.HTTPError as err:
            raise RuntimeError(f"Ollama error {err.code}: {err.read()[:200].decode('utf-8', 'replace')}")
        except (urllib.error.URLError, OSError) as err:
            raise RuntimeError(f"ต่อ Ollama ไม่ได้: {err}")
        markdown = (result.get("message") or {}).get("content") or ""
        lines = markdown_to_lines(markdown)
        return {"text": "\n".join(lines), "lines": [{"text": t, "box": None} for t in lines], "markdown": markdown}
