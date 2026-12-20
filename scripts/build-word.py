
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
BODY, DISPLAY = 'DengXian', 'STZhongsong'
FLIP = (
    ('10:00', '01 封面'),
    ('10:05', '03 讲话的思想结构'),
    ('10:20', '05 四个伟大成就'),
    ('10:39', '08 伟大建党精神'),
    ('10:54', '09 九项要求'),
    ('11:18', '19 以历史打开新征程'),
    ('11:38', '20 合书'),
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


def cue_paragraph(doc, label, spoken, style='Normal', click=None):
    paragraph = doc.add_paragraph(style=style)
    typeface(paragraph.add_run(label), BODY, 11.5, RED, True)
    if click:
        typeface(paragraph.add_run(f'　说到“{click}”时单击'), BODY, 10.5, MUTED)
    paragraph.add_run().add_break()
    paragraph.add_run(spoken)
    return paragraph


def build(output):
    slides = read_json('slides.json')
    speech = read_json('speech.json')
    assert len(slides) == len(speech['ppt']) == 22
    assert len(speech['flip']) == len(FLIP)
    assert 4100 <= sum(map(han, [*speech['ppt'], *speech['flip'], speech['end']])) <= 4500
    assert 520 <= sum(map(han, speech['flip'])) <= 600
    assert 40 <= han(speech['end']) <= 70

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
    title = paragraph_style(doc, 'Title', 'STXingkai', 29, RED, after=7)
    fonts = title._element.rPr.rFonts
    for attribute in ('asciiTheme', 'hAnsiTheme', 'eastAsiaTheme', 'cstheme'):
        fonts.attrib.pop(qn(f'w:{attribute}'), None)
    for border in title._element.xpath('./w:pPr/w:pBdr/w:bottom'):
        border.set(qn('w:val'), 'nil')
    paragraph_style(doc, 'Lead', BODY, 11.5, MUTED, after=15)
    paragraph_style(doc, 'Heading 1', DISPLAY, 18, RED, before=6, after=9)
    paragraph_style(doc, 'Flip', BODY, 12, INK, after=8, leading=1.52)
    paragraph_style(doc, 'Folio', BODY, 10, MUTED)
    footer = sec.footer.paragraphs[0]
    footer.style = 'Folio'
    footer.alignment = WD_ALIGN_PARAGRAPH.RIGHT
    field = OxmlElement('w:fldSimple')
    field.set(qn('w:instr'), 'PAGE')
    footer._p.append(field)

    doc.add_paragraph('百年回望，何以开新局', 'Title')
    doc.add_paragraph('《在庆祝中国共产党成立100周年大会上的讲话》研读', 'Lead')
    doc.add_paragraph('PPT 至 09:50｜10:00 翻书｜11:45 结语｜12:00 结束', 'Lead')
    start = '00:00'
    for i, (slide, spoken) in enumerate(zip(slides, speech['ppt'], strict=True), start=1):
        click = re.search('「([^」]+)」', slide['motion'])
        assert bool(click) == bool(slide['clicks'])
        if click:
            assert spoken.count(click[1]) == 1
        cue_paragraph(
            doc, f'P{i:02d}  {slide["title"]}  {start}–{slide["end"]}',
            spoken, click=click[1] if click else None,
        )
        start = slide['end']

    flip_title = doc.add_paragraph('数字研读书', 'Heading 1')
    flip_title.paragraph_format.page_break_before = True
    doc.add_paragraph('09:50 点击末页入口　　10:00 按 D 开始 105 秒演示', 'Lead')
    for (time, page), spoken in zip(FLIP, speech['flip'], strict=True):
        paragraph = doc.add_paragraph(style='Flip')
        typeface(paragraph.add_run(f'{time}  {page}  '), BODY, 11.5, RED, True)
        paragraph.add_run(spoken)
    cue_paragraph(doc, '11:45–12:00  结语', speech['end'])

    notes = doc.add_paragraph('演讲者备查', 'Heading 1')
    notes.paragraph_format.page_break_before = True
    for label, content in [
        ('原文与后续阐释', '四个伟大成就、建党精神及九项要求以2021年7月1日讲话为准。中国式现代化的中国特色及两步走见2022年党的二十大报告。第二个结合的进一步解释见2023年6月2日文化传承发展座谈会讲话。'),
        ('2023年版统编教材', '党的领导与自我革命见第3、17章。人民立场与全过程人民民主见第4、8章。理论创新与发展道路见导论、第1、2章。完整索引见P18备注。'),
        ('统计口径', '国务院新闻办公室《人类减贫的中国实践》白皮书。三项脱贫统计均截至2020年底，按当时现行贫困标准。'),
        ('两个案例', '昭觉2020年搬迁引新华社《出悬崖记》，安置点学校引新华社2026年报道。上海案例依据长宁区政府转载的立法征询报道、2023年试点材料和无障碍环境建设法第23条。三份材料体现参与和制度回应的不同环节。'),
        ('问：九项要求为什么要连起来读？', '各项处理的问题不同，人民立场规定奋斗的目的，党的领导和自身建设关系到执行与纠错，理论与道路在实践中发展，安全、合作及团结提供继续推进的条件。'),
        ('问：两个结合分别回答什么？', '同中国具体实际相结合要求从现实矛盾和历史条件出发探索实践道路。同中华优秀传统文化相结合要求发挥契合处的思想资源作用，使理论在中国的文化环境中发展。'),
    ]:
        cue_paragraph(doc, label, content)
    doc.save(output)


if __name__ == '__main__':
    build(sys.argv[1])
