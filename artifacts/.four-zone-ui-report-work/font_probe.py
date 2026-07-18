from pathlib import Path

from docx import Document
from docx.enum.text import WD_BREAK
from docx.oxml.ns import qn
from docx.shared import Pt


OUTPUT = Path(__file__).with_name("font-probe.docx")
FONTS = [
    "Arial Unicode MS",
    "Hiragino Sans GB",
    "Heiti SC",
    "Songti SC",
    "STSong",
    "GB18030 Bitmap",
]


doc = Document()
doc.add_heading("中文字体渲染样张 / CJK font probe", level=1)
for font_name in FONTS:
    paragraph = doc.add_paragraph()
    run = paragraph.add_run(f"{font_name}：四区前端 UI 真实化，工作室大厅、工位区、协作室、评审区。")
    run.font.name = font_name
    run.font.size = Pt(16)
    fonts = run._element.get_or_add_rPr().get_or_add_rFonts()
    for slot in ("ascii", "hAnsi", "eastAsia", "cs"):
        fonts.set(qn(f"w:{slot}"), font_name)

doc.save(OUTPUT)
print(OUTPUT)
