"""Build the editable PowerPoint and Word script from the web reader's content."""
from __future__ import annotations

import json
import math
from io import BytesIO
from pathlib import Path

from docx import Document
from docx.oxml import OxmlElement
from docx.oxml.ns import qn
from docx.shared import Cm, Pt as WordPt, RGBColor as WordRGB
from PIL import Image, ImageOps
from pptx import Presentation
from pptx.dml.color import RGBColor
from pptx.enum.shapes import MSO_SHAPE
from pptx.enum.text import MSO_ANCHOR, PP_ALIGN
from pptx.oxml.xmlchemy import OxmlElement as SlideElement
from pptx.util import Inches, Pt


ROOT = Path(__file__).resolve().parents[1]
SITE = ROOT / "docs"
OUTPUT = SITE / "materials"
REPORT = json.loads((SITE / "content.js").read_text(encoding="utf-8").split("=", 1)[1].strip().removesuffix(";"))
PAGES = REPORT["pages"]
PHOTOS = REPORT["photos"]

TITLE = "百年回望，何以开新局"
SUBJECT = "习近平《在庆祝中国共产党成立100周年大会上的讲话》"
PAPER = "F7EDDF"
CREAM = "F1E3D2"
INK = "30221B"
MUTED = "654E41"
RED = "842E27"
DEEP = "4D221D"
LIGHT = "F9EDDF"
GOLD = "E0BB91"
LINE = "D4BBA4"
SANS = "Microsoft YaHei"
SERIF = "SimSun"


def make_rect(slide, x, y, w, h, color):
    shape = slide.shapes.add_shape(MSO_SHAPE.RECTANGLE, Inches(x), Inches(y), Inches(w), Inches(h))
    shape.fill.solid()
    shape.fill.fore_color.rgb = RGBColor.from_string(color)
    shape.line.fill.background()
    return shape


def slide_text(slide, words, x, y, w, h, size, color=INK, bold=False, font=SANS,
               align=PP_ALIGN.LEFT, role="Text"):
    shape = slide.shapes.add_textbox(Inches(x), Inches(y), Inches(w), Inches(h))
    shape.name = role
    frame = shape.text_frame
    frame.word_wrap = True
    frame.vertical_anchor = MSO_ANCHOR.TOP
    frame.margin_left = frame.margin_right = frame.margin_top = frame.margin_bottom = 0
    for i, line in enumerate(words.split("\n")):
        para = frame.paragraphs[0] if i == 0 else frame.add_paragraph()
        para.alignment = align
        para.line_spacing = 1.12
        run = para.add_run()
        run.text = line
        run.font.name = font
        run.font.size = Pt(size)
        run.font.bold = bold
        run.font.color.rgb = RGBColor.from_string(color)
        east = SlideElement("a:ea")
        east.set("typeface", font)
        run._r.get_or_add_rPr().append(east)
    return shape


def slide_photo(slide, key, x, y, w, h, *, label=None):
    description, _, _, focus = PHOTOS[key]
    with Image.open(SITE / "assets" / f"{key}.webp") as image:
        position = tuple(float(p.rstrip("%")) / 100 for p in focus.split())
        size = (round(w * 155), round(h * 155))
        crop = ImageOps.fit(image.convert("RGB"), size, Image.Resampling.LANCZOS, centering=position)
        binary = BytesIO()
        crop.save(binary, "JPEG", quality=92, optimize=True)
        binary.seek(0)
        picture = slide.shapes.add_picture(binary, Inches(x), Inches(y), Inches(w), Inches(h))
        picture.name = description
        picture._element.nvPicPr.cNvPr.set("descr", description)
    if label:
        make_rect(slide, x, y + h - .49, w, .49, DEEP)
        slide_text(slide, label, x + .19, y + h - .39, w - .38, .31, 17, LIGHT, True)


def measured_lines(words, width, size):
    # Reserve extra room for Chinese punctuation and font differences across Office installations.
    capacity = (width * 72 / size) - .8
    return sum(max(1, math.ceil(sum(.55 if c.isascii() else 1 for c in line) / capacity))
               for line in words.splitlines())


def slide_head(slide, page, *, bound=11.90):
    title = page["title"]
    narrow = bound < 7
    title_size = 32 if narrow else 39
    title_y = .95
    title_height = measured_lines(title, bound, title_size) * title_size / 72 * 1.19 + .06
    intro_y = title_y + title_height + .15
    intro_height = measured_lines(page["intro"], bound, 19) * 19 / 72 * 1.19 + .06
    slide_text(slide, page["chapter"], .68, .47, bound, .32, 17, RED, True, role="Section")
    slide_text(slide, title, .66, title_y, bound, title_height, title_size, INK, True, SERIF, role="Title")
    slide_text(slide, page["intro"], .68, intro_y, bound, intro_height, 19, MUTED, role="Subtitle")
    return intro_y + intro_height + .24


def detail_rows(slide, rows, *, x=.68, y, w=5.74, end=7.13):
    heights = []
    for label, description in rows:
        heights.append(.20 + measured_lines(label, w, 19) * .33 +
                       measured_lines(description, w, 18) * .30)
    gap = min(.18, (end - y - sum(heights)) / len(rows))
    for (label, description), height in zip(rows, heights):
        title_height = measured_lines(label, w, 19) * .33
        make_rect(slide, x, y, w, .011, LINE)
        slide_text(slide, label, x, y + .09, w, title_height, 19, RED, True, role="Panel heading")
        slide_text(slide, description, x, y + .13 + title_height, w, height - title_height - .13, 18, INK)
        y += height + gap


def make_ppt():
    deck = Presentation()
    deck.slide_width = Inches(13.333333)
    deck.slide_height = Inches(7.5)
    deck.core_properties.title = TITLE
    deck.core_properties.subject = SUBJECT
    deck.core_properties.author = "习概经典篇目汇报小组"
    for page in PAGES:
        slide = deck.slides.add_slide(deck.slide_layouts[6])
        slide.background.fill.solid()
        slide.background.fill.fore_color.rgb = RGBColor.from_string(PAPER)
        style = page["layout"]
        if style == "cover":
            make_rect(slide, 0, 0, 6.56, 7.5, DEEP)
            make_rect(slide, .70, 1.00, .66, .025, GOLD)
            slide_text(slide, "习概经典篇目汇报", .70, 1.20, 5.2, .36, 18, GOLD, True, role="Section")
            slide_text(slide, page["title"], .65, 1.91, 5.74, 2.20, 55, LIGHT, True, SERIF, role="Title")
            slide_text(slide, "习近平《在庆祝中国共产党\n成立100周年大会上的讲话》", .71, 4.27, 5.45, 1.28, 24, LIGHT, True, SERIF, role="Subtitle")
            slide_text(slide, "2021年7月1日　北京天安门广场", .72, 6.26, 5.27, .42, 18, GOLD)
            slide_photo(slide, "square", 6.56, 0, 6.78, 7.5)
        elif style in {"photo", "archive", "case"}:
            y = slide_head(slide, page, bound=5.65)
            if style == "case":
                slide_text(slide, "到2020年底，全国脱贫攻坚成效", .68, y, 5.65, .31, 17, INK, True)
                y += .36
                for i, (value, label) in enumerate(page["stats"]):
                    x = .68 + i * 1.96
                    slide_text(slide, value, x, y, 1.91, .47, 27, RED, True, SERIF)
                    slide_text(slide, label, x, y + .48, 1.91, .37, 17, MUTED)
                y += .98
            detail_rows(slide, page["items"], y=y, w=5.65)
            if page.get("photo2"):
                labels = ("搬迁前　阿土列尔村", "搬迁后　南坪社区") if style == "case" else (
                    "上海　中共一大会址", "北京　1949年开国大典")
                slide_photo(slide, page["photo"], 6.83, .37, 6.13, 3.28, label=labels[0])
                slide_photo(slide, page["photo2"], 6.83, 3.83, 6.13, 3.28, label=labels[1])
            else:
                slide_photo(slide, page["photo"], 6.83, .37, 6.13, 6.74)
        elif style in {"timeline", "mapping"}:
            y0 = max(2.66, slide_head(slide, page))
            if style == "timeline":
                x0, total = .68, 11.97
                span = total / len(page["items"])
                make_rect(slide, x0, y0 + .65, total, .024, RED)
                for i, (date, caption, description) in enumerate(page["items"]):
                    x = x0 + i * span
                    make_rect(slide, x, y0 + .59, .14, .14, RED)
                    slide_text(slide, date, x, y0 + .12, span - .16, .37, 19, RED, True)
                    slide_text(slide, caption, x, y0 + .98, span - .24, 1.06, 25, INK, True, SERIF, role="Panel heading")
                    slide_text(slide, description, x, y0 + 2.12, span - .29, 1.46, 19)
            else:
                for i, (label, title, description) in enumerate(page["items"]):
                    x, y = .68 + (i % 2) * 6.11, y0 + (i // 2) * 2.03
                    make_rect(slide, x, y, 5.85, 1.86, CREAM)
                    slide_text(slide, label, x + .19, y + .13, 5.4, .30, 17, RED, True)
                    slide_text(slide, title, x + .19, y + .52, 5.4, .44, 22, INK, True, SERIF, role="Panel heading")
                    slide_text(slide, description, x + .19, y + 1.06, 5.41, .68, 18)
        elif style in {"spirit", "grid"}:
            y0 = max(2.63, slide_head(slide, page))
            if style == "spirit":
                for i, (quote, label) in enumerate(page["items"]):
                    x, y = .68 + (i % 2) * 6.11, y0 + (i // 2) * 1.96
                    make_rect(slide, x, y, 5.85, 1.76, DEEP)
                    slide_text(slide, quote, x + .21, y + .25, 5.43, .59, 28, LIGHT, True, SERIF, role="Panel heading")
                    slide_text(slide, label, x + .23, y + .94, 5.3, .64, 18, GOLD)
            else:
                for i, (number, description) in enumerate(page["items"]):
                    x, y = .68 + (i % 3) * 4.05, y0 + (i // 3) * 1.36
                    make_rect(slide, x, y, 3.86, 1.22, CREAM)
                    slide_text(slide, number, x + .16, y + .18, .48, .36, 19, RED, True)
                    slide_text(slide, description, x + .75, y + .16, 2.91, .85, 19, INK, True)
        elif style == "closing":
            y = max(3.06, slide_head(slide, page, bound=5.72))
            make_rect(slide, .68, y, 5.71, 2.17, DEEP)
            slide_text(slide, page["items"][0][0], .90, y + .21, 5.24, .40, 18, GOLD, True)
            slide_text(slide, page["items"][0][1], .90, y + .76, 5.12, 1.20, 24, LIGHT, True, SERIF)
            slide_text(slide, page["summary"], .68, y + 2.42, 5.73, 1.14, 18, MUTED)
            slide_photo(slide, page["photo"], 6.83, .37, 6.13, 6.74)
        notes = slide.notes_slide.notes_text_frame
        if notes:
            parts = [f"建议用时 {page['time']}"] + page["talk"]
            notes.text = "\n\n".join(parts)
    deck.save(OUTPUT / "百年回望何以开新局.pptx")


def font_style(style, name, size, *, color=INK, bold=False):
    style.font.name = name
    style.font.size = WordPt(size)
    style.font.color.rgb = WordRGB.from_string(color)
    style.font.bold = bold
    fonts = style.element.get_or_add_rPr().rFonts
    fonts.set(qn("w:eastAsia"), name)


def page_field(paragraph):
    token = OxmlElement("w:fldSimple")
    token.set(qn("w:instr"), "PAGE")
    paragraph._p.append(token)


def make_doc():
    doc = Document()
    doc.core_properties.title = TITLE + "｜逐页讲稿"
    doc.core_properties.subject = SUBJECT
    doc.core_properties.author = "习概经典篇目汇报小组"
    section = doc.sections[0]
    section.page_width, section.page_height = Cm(21), Cm(29.7)
    section.left_margin = section.right_margin = Cm(2.15)
    section.top_margin, section.bottom_margin = Cm(1.85), Cm(1.80)
    section.header_distance, section.footer_distance = Cm(.83), Cm(.78)

    normal = doc.styles["Normal"]
    font_style(normal, SANS, 11.5)
    normal.paragraph_format.line_spacing = 1.28
    normal.paragraph_format.space_after = WordPt(6)
    normal.paragraph_format.widow_control = True
    title = doc.styles["Title"]
    font_style(title, SERIF, 25, color=RED, bold=True)
    title.paragraph_format.keep_with_next = True
    title.paragraph_format.space_after = WordPt(7)
    for border in title.element.xpath("./w:pPr/w:pBdr/w:bottom"):
        border.set(qn("w:val"), "nil")
    heading = doc.styles["Heading 1"]
    font_style(heading, SANS, 15, color=RED, bold=True)
    heading.paragraph_format.space_before = WordPt(12)
    heading.paragraph_format.space_after = WordPt(6)
    heading.paragraph_format.keep_with_next = True
    for name in ("Caption", "Header", "Footer"):
        font_style(doc.styles[name], SANS, 9, color=MUTED)
    caption = doc.styles["Caption"]
    caption.font.italic = False
    caption.paragraph_format.space_before = WordPt(0)
    caption.paragraph_format.space_after = WordPt(5)

    header = section.header.paragraphs[0]
    header.text = "习概经典篇目汇报     逐页讲稿"
    footer = section.footer.paragraphs[0]
    footer.alignment = 2
    footer.add_run("百年回望，何以开新局     ")
    page_field(footer)

    doc.add_paragraph(TITLE, style="Title")
    doc.add_paragraph(SUBJECT)
    seconds = sum(int(p["time"].split(":")[0]) * 60 + int(p["time"].split(":")[1]) for p in PAGES if p["time"])
    doc.add_paragraph(f"讲述约 {seconds // 60} 分 {seconds % 60} 秒，课堂讨论可按现场时间安排。读完每节后切换到下一页。", style="Caption")
    cues = {
        "cover": "封面停留片刻，让听众读完篇名。",
        "history": "按时间顺序指示四个阶段。",
        "lessons": "依次点出第 1、2、3、9 项。",
        "poverty": "先指悬崖钢梯照片，再指新居照片。",
        "democracy": "读出第二十三条与过街音响有关的要求。",
        "closing": "提出问题后留约五秒，请同学说明自己的指标及其口径。"
    }
    for i, page in enumerate(PAGES, 1):
        title_text = page["title"].replace("\n", " ")
        page_heading = doc.add_paragraph(f"{i:02d}  {title_text}   {page['time']}", style="Heading 1")
        if i > 1 and (i - 1) % 3 == 0:
            page_heading.paragraph_format.page_break_before = True
        if page["id"] in cues:
            doc.add_paragraph(cues[page["id"]], style="Caption")
        for words in page["talk"]:
            doc.add_paragraph(words)

    end_heading = doc.add_paragraph("课堂追问", style="Heading 1")
    end_heading.paragraph_format.page_break_before = True
    extra = [
        ("共同富裕怎样落实到个案？", "可以查看安置后就业、教育、医疗等条件，并区分收入指标与服务可达性。单村个案适合解释机制，全国成效要回到白皮书的统计口径。"),
        ("如何判断建议是否写入了法律？", "最好逐条对照草案、建议原件、审议或反馈材料以及最终法条，并继续观察制度实施情况。")
    ]
    for question, answer in extra:
        para = doc.add_paragraph()
        para.add_run(question).bold = True
        para.add_run(answer)
    doc.save(OUTPUT / "百年回望何以开新局讲稿.docx")


if __name__ == "__main__":
    OUTPUT.mkdir(parents=True, exist_ok=True)
    make_ppt()
    make_doc()
