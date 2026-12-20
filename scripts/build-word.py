
from pathlib import Path
import json
import re
import sys

from docx import Document
from docx.enum.style import WD_STYLE_TYPE
from docx.enum.text import WD_ALIGN_PARAGRAPH
from docx.oxml import OxmlElement
from docx.oxml.ns import qn
from docx.shared import Cm, Pt, RGBColor


ROOT = Path(__file__).resolve().parent
INK, RED, MUTED = '292321', '731F24', '644F46'
BODY, DISPLAY = 'Microsoft YaHei', 'STZhongsong'
FLIP = (
    ('10:05', '01 封面'),
    ('10:15', '03 讲话的思想结构'),
    ('10:30', '05 四个伟大成就'),
    ('10:47', '08 伟大建党精神'),
    ('11:02', '09 由历史经验进入新征程'),
    ('11:23', '19 以历史打开新征程'),
    ('11:43', '20 合书'),
)


def read_json(name):
    return json.loads((ROOT / name).read_text(encoding='utf-8-sig'))


def han(text):
    return len(re.findall(r'[\u3007\u3400-\u4dbf\u4e00-\u9fff]', text))


def typeface(item, family, size, color, bold=False):
    font = item.font
    font.name, font.size, font.bold = family, Pt(size), bold
    font.color.rgb = RGBColor.from_string(color)
    item._element.get_or_add_rPr().rFonts.set(qn('w:eastAsia'), family)


def paragraph_style(doc, name, family, size, color, *, after=0, before=0, leading=1.33, bold=False):
    style = doc.styles[name] if name in doc.styles else doc.styles.add_style(name, WD_STYLE_TYPE.PARAGRAPH)
    typeface(style, family, size, color, bold)
    form = style.paragraph_format
    form.space_before = Pt(before)
    form.space_after = Pt(after)
    form.line_spacing = Pt(size * leading)
    grid = OxmlElement('w:snapToGrid')
    grid.set(qn('w:val'), '0')
    style._element.get_or_add_pPr().append(grid)
    form.keep_together = True
    return style


def cue_paragraph(doc, label, spoken, style='Normal'):
    paragraph = doc.add_paragraph(style=style)
    typeface(paragraph.add_run(label), BODY, 11.5, RED, True)
    paragraph.add_run().add_break()
    paragraph.add_run(spoken)
    return paragraph


def build(output):
    slides = read_json('slides.json')
    speech = read_json('speech.json')
    assert len(slides) == len(speech['ppt']) == 22
    assert len(speech['flip']) == len(FLIP)
    assert 3150 <= sum(map(han, speech['ppt'])) <= 3500
    assert 520 <= sum(map(han, speech['flip'])) <= 600
    assert 30 <= han(speech['end']) <= 50

    doc = Document()
    doc.core_properties.title = '百年回望，何以开新局'
    doc.core_properties.subject = '《在庆祝中国共产党成立100周年大会上的讲话》研读'
    doc.core_properties.author = '课程研读小组'
    sec = doc.sections[0]
    sec.page_width, sec.page_height = Cm(21), Cm(29.7)
    sec.top_margin, sec.bottom_margin = Cm(1.65), Cm(1.65)
    sec.left_margin, sec.right_margin = Cm(1.8), Cm(1.8)
    sec.footer_distance = Cm(.75)
    paragraph_style(doc, 'Normal', BODY, 12.5, INK, after=10, leading=1.55)
    paragraph_style(doc, 'Title', DISPLAY, 27, RED, after=7)
    paragraph_style(doc, 'Lead', BODY, 11.5, MUTED, after=15)
    paragraph_style(doc, 'Heading 1', DISPLAY, 18, RED, before=6, after=7)
    paragraph_style(doc, 'Flip', BODY, 12, INK, after=8, leading=1.52)
    paragraph_style(doc, 'Folio', BODY, 10, MUTED)
    footer = sec.footer.paragraphs[0]
    footer.style = 'Folio'
    footer.alignment = WD_ALIGN_PARAGRAPH.RIGHT
    field = OxmlElement('w:fldSimple')
    field.set(qn('w:instr'), 'PAGE')
    footer._p.append(field)

    doc.add_paragraph('百年回望，何以开新局', 'Title')
    doc.add_paragraph('《在庆祝中国共产党成立100周年大会上的讲话》研读 · 12分钟口播稿', 'Lead')
    start = '00:00'
    for i, (slide, spoken) in enumerate(zip(slides, speech['ppt'], strict=True), start=1):
        cue_paragraph(doc, f'P{i:02d}  {slide["title"]}  {start}–{slide["end"]}', spoken)
        start = slide['end']

    flip_title = doc.add_paragraph('数字翻书', 'Heading 1')
    flip_title.paragraph_format.page_break_before = True
    doc.add_paragraph('09:55–10:05 切换网页　　10:05–11:50 翻书', 'Lead')
    for (time, page), spoken in zip(FLIP, speech['flip'], strict=True):
        paragraph = doc.add_paragraph(style='Flip')
        typeface(paragraph.add_run(f'{time}  {page}  '), BODY, 11.5, RED, True)
        paragraph.add_run(spoken)
    cue_paragraph(doc, '11:50–12:00  结语', speech['end'])
    doc.save(output)


if __name__ == '__main__':
    build(sys.argv[1])
