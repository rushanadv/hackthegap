"""Generate Cleanbill's fictional sample and a distinct extraction test bill."""
from datetime import datetime
from pathlib import Path

from reportlab.lib import colors
from reportlab.lib.pagesizes import A4
from reportlab.pdfgen import canvas

ROOT = Path(__file__).resolve().parents[1]
WIDTH, HEIGHT = A4
INK = colors.HexColor("#19241E")
GREEN = colors.HexColor("#24543D")
LINE = colors.HexColor("#CBD3CB")

SAMPLE = [
    [
        ("12/08/2026", "PVT ROOM RENT", 2, 4800, 9600),
        ("12/08/2026", "NURSING CHARGES", 2, 1400, 2800),
        ("12/08/2026", "DUTY MEDICAL OFFICER VISIT", 1, 900, 900),
        ("12/08/2026", "SURGEON CONSULT FEE", 1, 1500, 1500),
        ("12/08/2026", "LAPAROSCOPIC PROCEDURE", 1, 75000, 75000),
        ("12/08/2026", "OT CHARGES", 1, 20000, 20000),
    ],
    [
        ("12/08/2026", "CBC - COMPLETE BLOOD COUNT", 1, 600, 600),
        ("12/08/2026", "CBC - COMPLETE BLOOD COUNT", 1, 600, 600),
        ("13/08/2026", "CBC - COMPLETE BLOOD COUNT", 1, 600, 600),
        ("13/08/2026", "USG ABDOMEN", 1, 1800, 1800),
        ("13/08/2026", "IV CEFTRIAXONE 1G", 3, 800, 2700),
        ("13/08/2026", "TAB PARACETAMOL 500 MG", 6, 10, 60),
    ],
    [
        ("14/08/2026", "POST-OP DRESSING", 2, 450, 900),
        ("14/08/2026", "STND CONSUMABLE KIT", 1, 2400, 2400),
        ("14/08/2026", "REGISTRATION FEE", 1, 500, 500),
        ("14/08/2026", "DISCHARGE MEDICATION PACK", 1, 2000, 2000),
    ],
]

SECOND = [
    [
        ("03/09/2026", "GENERAL WARD BED", 3, 3200, 9600),
        ("03/09/2026", "ECG", 2, 950, 1900),
        ("03/09/2026", "ECG", 2, 950, 1900),
        ("04/09/2026", "ECG", 2, 950, 1900),
        ("04/09/2026", "ORAL REHYDRATION MEDICINE", 2, 125, 200),
        ("04/09/2026", "SVC-PACK B2", 1, 450, 450),
    ],
    [("05/09/2026", "PHYSICIAN CONSULTATION", 1, 1200, 1200)],
]


def money(value):
    sign = "-" if value < 0 else ""
    integer, fraction = f"{abs(value):.2f}".split(".")
    last = integer[-3:]
    lead = integer[:-3]
    while lead:
        last = f"{lead[-2:]},{last}"
        lead = lead[:-2]
    return f"{sign}{last}.{fraction}"


def make_bill(path, hospital, bill_no, pages, adjustments, insurer, difference=0, alternate=False):
    pdf = canvas.Canvas(str(path), pagesize=A4, pageCompression=1)
    pdf.setTitle(f"{hospital} | Fictional itemised bill")
    subtotal = sum(row[-1] for entries in pages for row in entries)
    total = subtotal + sum(amount for _, amount in adjustments) + difference
    for page, entries in enumerate(pages, 1):
        pdf.setStrokeColor(LINE)
        pdf.setFillColor(GREEN)
        pdf.rect(48, HEIGHT - 91, 26, 26, fill=1, stroke=0)
        pdf.setFillColor(colors.white)
        pdf.rect(58.5, HEIGHT - 85, 5, 14, fill=1, stroke=0)
        pdf.rect(54, HEIGHT - 80.5, 14, 5, fill=1, stroke=0)
        pdf.setFillColor(INK)
        pdf.setFont("Helvetica-Bold", 20)
        pdf.drawString(85, HEIGHT - 77, hospital)
        pdf.setFont("Helvetica", 9)
        pdf.drawString(86, HEIGHT - 91, "Fictional hospital  /  Demonstration document")
        pdf.line(48, HEIGHT - 111, WIDTH - 48, HEIGHT - 111)
        pdf.setFont("Helvetica-Bold", 15)
        pdf.drawString(48, HEIGHT - 146, "Itemised hospital bill")
        pdf.setFont("Helvetica", 10)
        pdf.drawString(48, HEIGHT - 169, "Patient: A. Sharma (fictional)")
        pdf.drawRightString(WIDTH - 48, HEIGHT - 169, f"Bill no. {bill_no}")

        y = HEIGHT - 225
        pdf.setFillColor(colors.HexColor("#EEF2EB"))
        pdf.rect(48, y - 9, WIDTH - 96, 28, fill=1, stroke=0)
        pdf.setFillColor(GREEN)
        pdf.setFont("Helvetica-Bold", 9)
        description_x = 162 if alternate else 140
        pdf.drawString(57, y + 2, "Service date" if alternate else "Date")
        pdf.drawString(description_x, y + 2, "Particulars" if alternate else "Description")
        pdf.drawRightString(371, y + 2, "Units" if alternate else "Qty")
        pdf.drawRightString(449, y + 2, "Unit price (INR)" if alternate else "Rate (INR)")
        pdf.drawRightString(WIDTH - 57, y + 2, "Net amount (INR)" if alternate else "Amount (INR)")
        pdf.setFont("Helvetica", 9)
        pdf.setFillColor(INK)
        for date, description, qty, rate, amount in entries:
            y -= 29
            if alternate:
                date = datetime.strptime(date, "%d/%m/%Y").strftime("%d %b %Y")
            pdf.drawString(57, y, date)
            pdf.drawString(description_x, y, description)
            pdf.drawRightString(371, y, str(qty))
            pdf.drawRightString(449, y, money(rate))
            pdf.drawRightString(WIDTH - 57, y, money(amount))
            pdf.line(48, y - 10, WIDTH - 48, y - 10)

        if page == len(pages):
            y -= 49
            totals = [("Charges subtotal", subtotal), *adjustments, ("Billed total", total)]
            if insurer is not None:
                totals += [("Insurer payment", insurer), ("Patient amount due", total - insurer)]
            for label, amount in totals:
                pdf.setFont("Helvetica-Bold" if "total" in label else "Helvetica", 10)
                pdf.drawString(333, y, label)
                pdf.drawRightString(WIDTH - 57, y, money(amount))
                pdf.line(325, y - 8, WIDTH - 48, y - 8)
                y -= 25

        pdf.line(48, 74, WIDTH - 48, 74)
        pdf.setFont("Helvetica", 9)
        pdf.drawString(48, 56, "Sample only. No actual patient information.")
        pdf.drawRightString(WIDTH - 48, 56, f"Page {page} of {len(pages)}")
        pdf.showPage()
    pdf.save()


if __name__ == "__main__":
    make_bill(
        ROOT / "public" / "sample-bill.pdf", "Cedar Grove Hospital", "CG-10482",
        SAMPLE, [("GST", 1500), ("Discount", -2900)], 95000,
    )
    make_bill(
        ROOT / "tests" / "fixtures" / "second-bill.pdf", "Meadowview Clinic", "MC-50713",
        SECOND, [("GST", 420), ("Credit note", -180)], None, difference=50, alternate=True,
    )
