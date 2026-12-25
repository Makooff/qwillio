"""Écrit la zone de coupe (TrimBox) et le fond perdu (BleedBox) dans les PDF."""
import glob, os
from pypdf import PdfReader, PdfWriter
from pypdf.generic import RectangleObject
mm = 72 / 25.4
for f in glob.glob(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '*_imprimeur.pdf')):
    w = PdfWriter(clone_from=PdfReader(f))
    assert len(w.pages) == 2, f
    for p in w.pages:
        W, top = round(float(p.mediabox.width) / mm - 1) * mm, float(p.mediabox.height)
        H = round(top / mm - 1) * mm
        p.mediabox = p.cropbox = p.bleedbox = RectangleObject([0, top - H, W, top])
        p.trimbox = RectangleObject([3 * mm, top - H + 3 * mm, W - 3 * mm, top - 3 * mm])
        print(os.path.basename(f), round(W / mm, 1), 'x', round(H / mm, 1))
    w.write(f)
