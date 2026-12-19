"""Build the editable PowerPoint and Word script from the web reader's content."""
from __future__ import annotations

import json
from io import BytesIO
from pathlib import Path

from docx import Document
from docx.oxml import OxmlElement
from docx.oxml.ns import qn
from docx.opc.constants import RELATIONSHIP_TYPE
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
SOURCES = REPORT["sources"]
PHOTOS = REPORT["photos"]
SOURCE_NUMBERS = {key: i for i, key in enumerate(SOURCES, 1)}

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
               align=PP_ALIGN.LEFT, role="Text", url=None):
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
        if url:
            run.hyperlink.address = url
    return shape


def slide_photo(slide, key, x, y, w, h, compact=False):
    label, credit, url, focus = PHOTOS[key]
    with Image.open(SITE / "assets" / f"{key}.webp") as image:
        position = tuple(float(p.rstrip("%")) / 100 for p in focus.split())
        size = (round(w * 155), round(h * 155))
        if key == "archive":
            crop = ImageOps.pad(image.convert("RGB"), size, Image.Resampling.LANCZOS, color="#" + PAPER)
        else:
            crop = ImageOps.fit(image.convert("RGB"), size, Image.Resampling.LANCZOS, centering=position)
        binary = BytesIO()
        crop.save(binary, "JPEG", quality=91, optimize=True)
        binary.seek(0)
        picture = slide.shapes.add_picture(binary, Inches(x), Inches(y), Inches(w), Inches(h))
        picture.name = label
        picture._element.nvPicPr.cNvPr.set("descr", label)
    size = 8 if compact else 9
    slide_text(slide, label + "  " + credit, x, y + h + .055, w, .42, size, MUTED,
               role="Photo credit", url=url)


def cite_slide(slide, page, index):
    numbers = "  ".join(f"[{SOURCE_NUMBERS[key]}]" for key in page["refs"])
    make_rect(slide, .66, 7.010, 12.0, .012, LINE)
    slide_text(slide, f"习概经典篇目汇报   {page['chapter']}     来源 {numbers}", .66, 7.14, 11.25, .21, 9, MUTED)
    slide_text(slide, f"{index:02d} / {len(PAGES):02d}", 11.58, 7.13, 1.08, .22, 10, MUTED, align=PP_ALIGN.RIGHT)


def slide_head(slide, page, *, bound=12.0):
    title = page["title"]
    multiline = "\n" in title
    slide_text(slide, page["chapter"], .68, .49, bound, .28, 12, RED, True, role="Section")
    slide_text(slide, title, .66, .93, bound, 1.44 if multiline else .78, 36, INK, True, SERIF, role="Title")
    slide_text(slide, page["intro"], .68, 2.33 if multiline else 1.77, bound, .88 if multiline else .62, 17, MUTED, role="Subtitle")


def detail_rows(slide, rows, *, x=.68, y=3.45, w=5.58, step=.92):
    for i, (label, description) in enumerate(rows):
        current = y + step * i
        make_rect(slide, x, current, w, .011, LINE)
        slide_text(slide, label, x, current + .10, w, .29, 15, RED, True, role="Panel heading")
        slide_text(slide, description, x, current + .43, w, .53, 14, INK)


def make_ppt():
    deck = Presentation()
    deck.slide_width = Inches(13.333333)
    deck.slide_height = Inches(7.5)
    deck.core_properties.title = TITLE
    deck.core_properties.subject = SUBJECT
    deck.core_properties.author = "习概经典篇目汇报小组"
    for index, page in enumerate(PAGES, 1):
        slide = deck.slides.add_slide(deck.slide_layouts[6])
        slide.background.fill.solid()
        slide.background.fill.fore_color.rgb = RGBColor.from_string(PAPER)
        style = page["layout"]
        if style == "cover":
            make_rect(slide, 0, 0, 6.45, 7.5, DEEP)
            make_rect(slide, .67, .81, .58, .024, GOLD)
            slide_text(slide, "习概经典篇目汇报", .67, 1.01, 5.1, .35, 14, GOLD, True)
            slide_text(slide, page["title"], .63, 1.61, 5.52, 2.10, 52, LIGHT, True, SERIF, role="Title")
            slide_text(slide, SUBJECT, .69, 4.06, 5.19, 1.15, 23, LIGHT, True, SERIF, role="Subtitle")
            slide_text(slide, "2021年7月1日  北京天安门广场", .70, 6.48, 5.2, .37, 14, GOLD)
            slide_photo(slide, "square", 6.72, .53, 6.08, 6.12)
        elif style in {"photo", "archive"}:
            slide_head(slide, page, bound=5.64)
            if style == "archive":
                detail_rows(slide, page["items"], y=2.68, step=.89)
                slide_text(slide, page["summary"], .68, 6.35, 5.65, .48, 12, MUTED)
                slide_photo(slide, page["photo"], 6.64, .71, 6.02, 5.48)
            else:
                detail_rows(slide, page["items"], y=3.55, step=.91)
                slide_photo(slide, page["photo"], 6.64, .63, 6.02, 5.86)
        elif style in {"timeline", "mapping"}:
            slide_head(slide, page)
            if style == "timeline":
                x0, total = .68, 11.97
                nodes = len(page["items"])
                span = total / nodes
                make_rect(slide, x0, 3.29, total, .025, RED)
                for i, (date, caption, description) in enumerate(page["items"]):
                    x = x0 + i * span
                    make_rect(slide, x, 3.23, .14, .14, RED)
                    slide_text(slide, date, x, 2.79, span - .16, .37, 16, RED, True)
                    slide_text(slide, caption, x, 3.61, span - .24, .91, 23, INK, True, SERIF, role="Panel heading")
                    slide_text(slide, description, x, 4.70, span - .28, 1.27, 17)
                if page.get("summary"):
                    make_rect(slide, .68, 6.12, 11.97, .50, CREAM)
                    slide_text(slide, page["summary"], .83, 6.21, 11.6, .29, 13, MUTED)
            else:
                for i, (label, title, description) in enumerate(page["items"]):
                    x, y = .68 + (i % 2) * 6.11, 2.68 + (i // 2) * 1.89
                    make_rect(slide, x, y, 5.85, 1.66, CREAM)
                    slide_text(slide, label, x + .17, y + .14, 5.4, .27, 13, RED, True)
                    slide_text(slide, title, x + .17, y + .54, 5.4, .38, 21, INK, True, SERIF, role="Panel heading")
                    slide_text(slide, description, x + .17, y + 1.04, 5.45, .51, 14)
        elif style in {"spirit", "grid"}:
            slide_head(slide, page)
            if style == "spirit":
                for i, (quote, label) in enumerate(page["items"]):
                    x, y = .68 + (i % 2) * 6.11, 2.82 + (i // 2) * 1.64
                    make_rect(slide, x, y, 5.85, 1.42, DEEP)
                    slide_text(slide, quote, x + .21, y + .24, 5.43, .50, 26, LIGHT, True, SERIF, role="Panel heading")
                    slide_text(slide, label, x + .23, y + .92, 5.3, .30, 13, GOLD)
                slide_text(slide, page["summary"], .68, 6.46, 11.9, .31, 13, MUTED)
            else:
                for i, (number, description) in enumerate(page["items"]):
                    x, y = .68 + (i % 3) * 4.05, 2.70 + (i // 3) * 1.30
                    make_rect(slide, x, y, 3.86, 1.11, CREAM)
                    slide_text(slide, number, x + .13, y + .16, .38, .36, 15, RED, True)
                    slide_text(slide, description, x + .68, y + .15, 3.01, .78, 17, INK, True)
        elif style == "case":
            slide_head(slide, page, bound=5.85)
            for i, (value, label) in enumerate(page["stats"]):
                x = .68 + i * 1.97
                slide_text(slide, value, x, 3.05, 1.88, .53, 25, RED, True, SERIF)
                slide_text(slide, label, x, 3.65, 1.88, .45, 11, MUTED)
            make_rect(slide, .68, 4.12, 5.76, .012, LINE)
            slide_text(slide, page["summary"], .68, 4.25, 5.72, .65, 13, MUTED)
            detail_rows(slide, page["items"], y=5.24)
            slide_photo(slide, page["photo"], 6.68, .59, 5.98, 2.64, compact=True)
            slide_photo(slide, page["photo2"], 6.68, 3.78, 5.98, 2.64, compact=True)
        elif style == "closing":
            slide_head(slide, page, bound=5.73)
            make_rect(slide, .68, 3.05, 5.71, 2.17, DEEP)
            slide_text(slide, page["items"][0][0], .88, 3.25, 5.24, .32, 14, GOLD, True)
            slide_text(slide, page["items"][0][1], .88, 3.75, 5.14, 1.14, 22, LIGHT, True, SERIF)
            slide_text(slide, page["summary"], .68, 5.46, 5.83, .86, 16, MUTED)
            slide_photo(slide, page["photo"], 6.67, .63, 5.99, 5.82)
        elif style == "sources":
            slide_head(slide, page)
            y = 2.59
            for i, (key, (title, _, url)) in enumerate(SOURCES.items(), 1):
                slide_text(slide, f"[{i}]  {title}", .68, y, 7.15, .33, 12, RED, url=url)
                y += .37
            slide_text(slide, "摄影原页", 8.24, 2.57, 4.42, .38, 15, RED, True, role="Panel heading")
            y = 3.04
            for title, _, url, _ in PHOTOS.values():
                slide_text(slide, title, 8.24, y, 4.41, .30, 11, RED, url=url)
                y += .42
        if index > 1:
            cite_slide(slide, page, index)
        notes = slide.notes_slide.notes_text_frame
        if notes:
            refs = [f"[{SOURCE_NUMBERS[key]}] {SOURCES[key][0]}  {SOURCES[key][2]}" for key in page["refs"]]
            for key in (page.get("photo"), page.get("photo2")):
                if key:
                    refs.append(f"{PHOTOS[key][1]}  {PHOTOS[key][2]}")
            parts = ([f"建议用时 {page['time']}"] if page["time"] else []) + page["talk"] + refs
            notes.text = "\n\n".join(parts)
    deck.save(OUTPUT / "百年回望何以开新局.pptx")


def font_style(style, name, size, *, color=INK, bold=False):
    style.font.name = name
    style.font.size = WordPt(size)
    style.font.color.rgb = WordRGB.from_string(color)
    style.font.bold = bold
    fonts = style.element.get_or_add_rPr().rFonts
    fonts.set(qn("w:eastAsia"), name)


def word_link(paragraph, text, url):
    hyperlink = OxmlElement("w:hyperlink")
    hyperlink.set(qn("r:id"), paragraph.part.relate_to(url, RELATIONSHIP_TYPE.HYPERLINK, is_external=True))
    run = OxmlElement("w:r")
    props = OxmlElement("w:rPr")
    style = OxmlElement("w:rStyle")
    style.set(qn("w:val"), "Hyperlink")
    props.append(style)
    color = OxmlElement("w:color")
    color.set(qn("w:val"), RED)
    props.append(color)
    run.append(props)
    value = OxmlElement("w:t")
    value.text = text
    run.append(value)
    hyperlink.append(run)
    paragraph._p.append(hyperlink)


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
        "democracy": "打开网页“本页来源”可展示法律第二十三条。",
        "closing": "提出问题后留约五秒，请同学说明自己的指标及其口径。"
    }
    for i, page in enumerate(PAGES[:-1], 1):
        title_text = page["title"].replace("\n", " ")
        page_heading = doc.add_paragraph(f"{i:02d}  {title_text}   {page['time']}", style="Heading 1")
        if i in {4, 7, 10, 13}:
            page_heading.paragraph_format.page_break_before = True
        if page["id"] in cues:
            doc.add_paragraph(cues[page["id"]], style="Caption")
        for k, words in enumerate(page["talk"]):
            para = doc.add_paragraph(words)
            if k == len(page["talk"]) - 1:
                note = para.add_run("  " + " ".join(f"[{SOURCE_NUMBERS[key]}]" for key in page["refs"]))
                note.font.superscript = True
                note.font.color.rgb = WordRGB.from_string(MUTED)

    end_heading = doc.add_paragraph(f"{len(PAGES):02d}  课后查阅与现场追问", style="Heading 1")
    end_heading.paragraph_format.page_break_before = True
    doc.add_paragraph(PAGES[-1]["talk"][0])
    extra = [
        ("共同富裕怎样落实到个案？", "可以查看安置后就业、教育、医疗等条件，并区分收入指标与服务可达性。单村个案适合解释机制，全国成效要回到白皮书的统计口径。"),
        ("如何判断建议是否写入了法律？", "最好逐条对照草案、建议原件、审议或反馈材料以及最终法条，并继续观察制度实施情况。")
    ]
    for question, answer in extra:
        para = doc.add_paragraph()
        para.add_run(question).bold = True
        para.add_run(answer)
    doc.add_paragraph("参考文献", style="Heading 1")
    for i, (title, desc, url) in enumerate(SOURCES.values(), 1):
        para = doc.add_paragraph(style="Caption")
        para.add_run(f"[{i}] ")
        word_link(para, title, url)
        para.add_run("。 " + desc + "。")
    doc.save(OUTPUT / "百年回望何以开新局讲稿.docx")


if __name__ == "__main__":
    OUTPUT.mkdir(parents=True, exist_ok=True)
    make_ppt()
    make_doc()
