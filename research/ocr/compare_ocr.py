"""Read one image/PDF with both local OCR engines and compare them — research only.

Usage: .venv/Scripts/python compare_ocr.py <image-or-pdf> [--engines openthai,typhoon] [--find word1,word2,...]

Writes the full text of each engine to output/<file>.<engine>.txt (output/ is gitignored: documents can hold
personal data) and prints only timings, line counts and the lines that contain the --find words, so a
real document's full text never lands on screen. Use fictional documents unless you have EC approval.
"""
import argparse
import sys
import time
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
sys.path.insert(0, str(HERE / "OpenThai2.0-OCR-Text"))

PDF_DPI = 200
DEFAULT_FIND = "โครงการ,วันที่,จ่ายแล้ว,สำเนาถูกต้อง,วจ.,ใบสำคัญ,รวม"


def pages_of(path):
    from PIL import Image
    if path.suffix.lower() == ".pdf":
        import pypdfium2 as pdfium
        pdf = pdfium.PdfDocument(str(path))
        return [pdf[i].render(scale=PDF_DPI / 72).to_pil() for i in range(len(pdf))]
    return [Image.open(path)]


def engine(name):
    if name == "typhoon":
        from typhoon_engine import TyphoonOCR
        eng = TyphoonOCR()
        eng.check()
        return eng
    from runtime.line_engine import LineOCR
    return LineOCR(str(HERE / "OpenThai2.0-OCR-Text"), threads=2)


def main():
    p = argparse.ArgumentParser()
    p.add_argument("file")
    p.add_argument("--engines", default="openthai,typhoon")
    p.add_argument("--find", default=DEFAULT_FIND)
    args = p.parse_args()
    sys.stdout.reconfigure(encoding="utf-8")
    path = Path(args.file)
    pages = pages_of(path)
    words = [w for w in args.find.split(",") if w]
    out_dir = HERE / "output"
    out_dir.mkdir(exist_ok=True)
    print(f"ไฟล์: {path.name} — {len(pages)} หน้า")
    for name in args.engines.split(","):
        eng = engine(name)
        texts = []
        print(f"\n=== {name} ===")
        for i, img in enumerate(pages, 1):
            t0 = time.perf_counter()
            result = eng.read(img)
            secs = time.perf_counter() - t0
            lines = [ln["text"] for ln in result["lines"]]
            texts.append(f"--- หน้า {i} ---\n" + "\n".join(lines))
            print(f"หน้า {i}: {secs:.1f} วินาที, {len(lines)} บรรทัด")
            for ln in lines:
                if any(w in ln for w in words):
                    print(f"    {ln}")
        target = out_dir / f"{path.stem}.{name}.txt"
        target.write_text("\n".join(texts), encoding="utf-8")
        print(f"บันทึกข้อความเต็มที่ {target}")


if __name__ == "__main__":
    main()
