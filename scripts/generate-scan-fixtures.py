"""Generate synthetic notices for local OCR evaluation (Pillow with libraqm, ReportLab, Noto fonts)."""
from pathlib import Path
import argparse

from PIL import Image, ImageDraw, ImageFilter, ImageFont
from reportlab.lib.utils import ImageReader
from reportlab.pdfgen import canvas

NOTICES = {
    "en": ["FORM GST ASMT-10", "Notice date: 18/08/2025", "Tax demand: Rs 42,000.50",
           "Interest: Rs 300.00", "Total stated demand: Rs 42,300.50", "Section 61 and Rule 99",
           "Reply within 30 days of receipt.", "Documents required: synthetic purchase ledger.",
           "Allegation: discrepancies in the synthetic example."],
    "hi": ["FORM GST ASMT-10", "जारी करने की तारीख: १८/०८/२०२५", "कर की राशि: ४२,०००.५०",
           "ब्याज: ३००.००", "कुल मांग: ४२,३००.५०", "धारा ६१", "दस्तावेज़: खरीद की सूची"],
    "bn": ["FORM GST ASMT-10", "জারির তারিখ: ১৮/০৮/২০২৫", "করের পরিমাণ: ৪২,০০০.৫০",
           "সুদ: ৩০০.০০", "মোট দাবি: ৪২,৩০০.৫০", "ধারা ৬১", "নথি: ক্রয়ের তালিকা"],
}
FONTS = {"en": "NotoSans-Regular.ttf", "hi": "NotoSansDevanagari-Regular.ttf", "bn": "NotoSansBengali-Regular.ttf"}

def photo(language, font_dir):
    img = Image.new("RGB", (1280, 960), "white")
    draw = ImageDraw.Draw(img)
    font = ImageFont.truetype(font_dir / FONTS[language], 41)
    header = ImageFont.truetype(font_dir / FONTS["en"], 49)
    for i, line in enumerate(NOTICES[language]):
        draw.text((80, 70 + i * 78), line, font=header if i == 0 else font, fill="black")
    return img

def digital(page, lines):
    text = page.beginText(60, 740)
    text.setFont("Helvetica", 14)
    text.setLeading(28)
    for line in lines:
        text.textLine(line)
    page.drawText(text)
    page.showPage()

def scan(page, img, watermark=False):
    if watermark:
        page.setFont("Helvetica", 9)
        page.drawString(33, 796, "SYNTHETIC WATERMARK")
    page.drawImage(ImageReader(img), 33, 170, width=530, height=415)
    page.showPage()

def generate(output, font_dir):
    output.mkdir(parents=True, exist_ok=True)
    images = {language: photo(language, font_dir) for language in NOTICES}
    for lang, img in images.items():
        img.save(output / f"notice-{lang}.png")
    images["en"].rotate(90, expand=True).save(output / "rotated.jpg")
    images["en"].save(output / "notice.webp")
    Image.blend(images["en"], Image.new("RGB", images["en"].size, "white"), .79).filter(
        ImageFilter.GaussianBlur(2.5)).save(output / "blurred.png")
    Image.new("RGB", (850, 630), "white").save(output / "unreadable.png")

    table = Image.new("RGB", (1280, 760), "white")
    draw = ImageDraw.Draw(table)
    font = ImageFont.truetype(font_dir / FONTS["en"], 35)
    for i, row in enumerate([("Tax demand", "42,000.50"), ("Interest", "300.00"), ("Total stated demand", "42,300.50")]):
        y = 100 + 130 * i
        draw.rectangle((60, y - 16, 1180, y + 75), outline="black", width=3)
        draw.text((90, y), row[0], font=font, fill="black")
        draw.text((760, y), row[1], font=font, fill="black")
    draw.text((90, 545), "Synthetic notice: check columns against the original page.", font=font, fill="black")
    table.save(output / "table.png")

    page = canvas.Canvas(str(output / "digital.pdf"), invariant=1)
    digital(page, NOTICES["en"])
    page.save()
    page = canvas.Canvas(str(output / "scanned.pdf"), invariant=1)
    scan(page, images["en"])
    page.save()
    page = canvas.Canvas(str(output / "mixed.pdf"), invariant=1)
    digital(page, ["Page one digital section", *NOTICES["en"][:3], "Please review the next page for details."])
    scan(page, images["en"], watermark=True)
    digital(page, ["Page three digital section", *NOTICES["en"][3:], "This ends the synthetic fixture."])
    page.save()
    page = canvas.Canvas(str(output / "password.pdf"), encrypt="synthetic", invariant=1)
    digital(page, NOTICES["en"])
    page.save()
    page = canvas.Canvas(str(output / "too-many.pdf"), invariant=1)
    for _ in range(11):
        digital(page, NOTICES["en"])
    page.save()
    (output / "corrupt.pdf").write_bytes(b"%PDF-1.7\nThis is only a test.")

if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("output", type=Path)
    parser.add_argument("--font-dir", type=Path, default=Path("/usr/share/fonts/truetype/noto"))
    opts = parser.parse_args()
    generate(opts.output, opts.font_dir)
