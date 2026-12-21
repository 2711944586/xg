from pathlib import Path
import json
import sys

from docx import Document
from docx.enum.style import WD_STYLE_TYPE
from docx.enum.text import WD_ALIGN_PARAGRAPH, WD_TAB_ALIGNMENT
from docx.oxml import OxmlElement
from docx.oxml.ns import qn
from docx.shared import Cm, Pt, RGBColor


ROOT = Path(__file__).resolve().parent
TITLE = '百年回望，何以开新局'
SUBTITLE = '《在庆祝中国共产党成立100周年大会上的讲话》研读'
BODY = '等线'
INK, RED, MUTED = '292321', '78272A', '77504A'


def typeface(item, family, size, color, bold=False):
    font = item.font
    font.name, font.size, font.bold = family, Pt(size), bold
    font.color.rgb = RGBColor.from_string(color)
    fonts = item._element.get_or_add_rPr().rFonts
    fonts.set(qn('w:eastAsia'), family)
    for attribute in list(fonts.attrib):
        if attribute.lower().endswith('theme'):
            fonts.attrib.pop(attribute)


def paragraph_style(doc, name, family, size, color, *, after=0, line, bold=False):
    style = doc.styles[name] if name in doc.styles else doc.styles.add_style(name, WD_STYLE_TYPE.PARAGRAPH)
    typeface(style, family, size, color, bold)
    form = style.paragraph_format
    form.space_before = Pt(0)
    form.space_after = Pt(after)
    form.line_spacing = Pt(line)
    form.keep_together = True
    properties = style.element.get_or_add_pPr()
    grid = properties.find(qn('w:snapToGrid'))
    if grid is None:
        grid = OxmlElement('w:snapToGrid')
        properties.insert_element_before(grid, 'w:spacing')
    grid.set(qn('w:val'), '0')
    return style


def add_timed_paragraph(doc, title, start, end, spoken, *, line=20.5, after=10):
    paragraph = doc.add_paragraph()
    form = paragraph.paragraph_format
    form.line_spacing = Pt(line)
    form.space_after = Pt(after)
    form.tab_stops.add_tab_stop(Pt(490), WD_TAB_ALIGNMENT.RIGHT)
    typeface(paragraph.add_run(title), BODY, 13, RED, True)
    typeface(paragraph.add_run(f'\t{start}–{end}'), BODY, 11.5, MUTED)
    paragraph.add_run().add_break()
    paragraph.add_run(spoken)
    return paragraph


def add_book(doc, speech):
    title = doc.add_paragraph('数字研读书（选讲）', 'Heading 1')
    title.paragraph_format.page_break_before = True
    doc.add_paragraph(
        f'选讲时，将 P22 的结束语换成{speech["book_transition"]}'
        '点击末页入口打开研读书，再按 → 手动翻页。'
    )
    start = speech['ppt_cues'][-1]['end']
    for part in speech['book']:
        add_timed_paragraph(doc, f'{part["title"]}  {part["pages"]}', start, part['end'], part['spoken'])
        start = part['end']


def build(output):
    speech = json.loads((ROOT / 'speech.json').read_text(encoding='utf-8'))

    doc = Document()
    doc.core_properties.title = TITLE
    doc.core_properties.subject = SUBTITLE
    doc.core_properties.author = '课程研读小组'
    sec = doc.sections[0]
    sec.page_width, sec.page_height = Cm(21), Cm(29.7)
    sec.top_margin, sec.bottom_margin = Cm(1.65), Cm(1.65)
    sec.left_margin, sec.right_margin = Cm(1.8), Cm(1.8)
    sec.footer_distance = Cm(.75)
    paragraph_style(doc, 'Normal', BODY, 12.5, INK, after=10, line=20.5)
    title = paragraph_style(doc, 'Title', '华文行楷', 24, '731F24', after=4, line=32)
    for border in title.element.xpath('./w:pPr/w:pBdr/w:bottom'):
        border.set(qn('w:val'), 'nil')
    paragraph_style(doc, 'Lead', BODY, 11.5, '644F46', after=6, line=15.3)
    book = paragraph_style(doc, 'Heading 1', BODY, 16, RED, after=7, line=23, bold=True)
    book.paragraph_format.keep_with_next = True
    paragraph_style(doc, 'Folio', BODY, 10, '644F46', line=13.3)
    footer = sec.footer.paragraphs[0]
    footer.style = 'Folio'
    footer.alignment = WD_ALIGN_PARAGRAPH.RIGHT
    field = OxmlElement('w:fldSimple')
    field.set(qn('w:instr'), 'PAGE')
    footer._p.append(field)

    doc.add_paragraph(TITLE, 'Title')
    doc.add_paragraph(SUBTITLE, 'Lead')
    start = '00:00'
    for i, (cue, spoken) in enumerate(zip(speech['ppt_cues'], speech['ppt'], strict=True), start=1):
        if i <= 5:
            line, after = 24, 19
        elif 12 <= i <= 16:
            line, after = 22, 12
        else:
            line, after = 20.5, 10
        paragraph = add_timed_paragraph(
            doc, f'P{i:02d}  {cue["title"]}', start, cue['end'], spoken, line=line, after=after,
        )
        form = paragraph.paragraph_format
        form.page_break_before = i in (6, 12, 17)
        if i == 1:
            form.tab_stops.clear_all()
            form.line_spacing = Pt(19.35)
            form.space_before = Pt(18)
            form.space_after = Pt(14)
        start = cue['end']
    add_book(doc, speech)
    doc.save(output)


if __name__ == '__main__':
    build(sys.argv[1])
