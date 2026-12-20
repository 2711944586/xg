
import argparse
import json
from pathlib import Path
import re
from subprocess import run
import sys
from tempfile import TemporaryDirectory
from xml.etree import ElementTree as ET
from zipfile import ZipFile


SCRIPTS = Path(__file__).resolve().parent
PROJECT = SCRIPTS.parent
PPT = "百年回望何以开新局.pptx"
WORD = "百年回望何以开新局讲稿.docx"
PDF = "百年回望何以开新局.pdf"
SOURCES = "真实图片素材与来源"
RUN_SHEET = "资料/动画与演示时间表.md"
OUTPUTS = (PPT, WORD, PDF, SOURCES, RUN_SHEET)

PML = "http://schemas.openxmlformats.org/presentationml/2006/main"
ANIMATION = {"22": "擦除", "10": "淡入"}


def write_run_sheet(staging):
    slides = json.loads((SCRIPTS / "slides.json").read_text(encoding="utf-8"))
    book = (PROJECT / "docs/book-content.js").read_text(encoding="utf-8")
    spreads = re.findall(r'^    spread\("([^"]+)", "([^"]+)"', book, re.M)
    book_index = {key: f"{i:02d} {title}" for i, (key, title) in enumerate(spreads, start=1)}
    reader = (PROJECT / "docs/reader.js").read_text(encoding="utf-8")
    route = re.search(r"const demonstration = \[(.*?)\n  \];", reader, re.S)[1]
    stops = re.findall(r'\[(\d+), "([^"]+)"\]', route)
    assert len(slides) == 22 and len(spreads) == 20 and len(stops) == 7

    rows = [
        "# 动画与演示时间表",
        "",
        "00:00–09:50 幻灯片｜09:50–10:00 切换｜10:00–11:45 数字研读书｜11:45–12:00 结语",
        "",
        "手动换页。标记为自动的动画在入场后顺序播放，同组对象同时出现。"
        "单击①为页内展开，须按 Word 的同页提示操作。Morph 兼容回退为淡化。",
        "",
        "| 幻灯片与口播 | 本页主题 | 切换 | 对象播放顺序与触发 | 每组时长（秒） | 研读书对读 |",
        "| --- | --- | --- | --- | --- | --- |",
    ]
    start = "00:00"
    with ZipFile(staging / PPT) as deck:
        ns = {"p": PML}
        presentation = ET.fromstring(deck.read("ppt/presentation.xml"))
        dimensions = presentation.find("p:sldSz", ns)
        assert int(dimensions.get("cx")) * 9 == int(dimensions.get("cy")) * 16
        assert len(presentation.findall("p:sldIdLst/p:sldId", ns)) == len(slides)
        for i, slide in enumerate(slides, start=1):
            xml = ET.fromstring(deck.read(f"ppt/slides/slide{i}.xml"))
            ids = {node.get("id") for node in xml.findall(".//p:cNvPr", ns)}
            assert len(ids) > 5
            transitions = xml.findall(".//p:transition", ns)
            transition = transitions[0]
            transition_ms = int(next(value for key, value in transition.attrib.items() if key.endswith("}dur")))
            morph = list(transition)[0].tag.endswith("}morph")
            assert morph == (slide["transition"] == "Morph")
            assert all(t.get("advTm") is None and t.get("advClick") != "0" for t in transitions)
            timing = xml.find("p:timing", ns)
            assert timing is not None
            assert all(target.get("spid") in ids for target in timing.findall(".//p:spTgt", ns))
            assert len(timing.findall(".//p:cTn[@nodeType='clickEffect']", ns)) == slide["clicks"]
            groups = []
            for node in timing.findall(".//p:cTn", ns):
                if node.get("nodeType") not in {"clickEffect", "afterEffect"}:
                    continue
                effect = node.get("presetID")
                times = [
                    int(child.get("dur")) for child in node.findall(".//p:cTn", ns)
                    if child.get("dur", "").isdigit()
                ]
                groups.append(f"{ANIMATION[effect]} {max(times) / 1000:g}")
            assert groups
            rows.append(
                f"| P{i:02d} {start}–{slide['end']} | {slide['theme']} | "
                f"{slide['transition']} {transition_ms / 1000:g} 秒 | {slide['motion']} | "
                f"{' → '.join(groups)} | {book_index[slide['web']]} |"
            )
            start = slide["end"]
    assert start == "09:50"
    rows.extend([
        "", "## 数字研读书", "",
        "P22 的按钮打开封面。10:00 按 D 开始，网页定时翻页。按 Esc 停在当前页。",
        "",
        "| 现场时间 | 跨页 |", "| --- | --- |",
    ])
    for offset, key in stops:
        elapsed = 600 + int(offset) // 1000
        rows.append(f"| {elapsed // 60:02d}:{elapsed % 60:02d} | {book_index[key]} |")
    rows.extend([
        "| 11:45–12:00 | 书已合上，主讲人结语 |",
        "",
        "## 离线播放",
        "",
        "课前将项目存到演示电脑。在项目根目录运行 "
        "`python -m http.server 8000 --bind 127.0.0.1 --directory docs`，"
        "用浏览器打开 `http://127.0.0.1:8000/#cover` 并保留该标签页。"
        "09:50 直接切到此标签页，10:00 按 D。网页、字体及图片均由本地目录提供。",
        "",
    ])
    path = staging / RUN_SHEET
    path.parent.mkdir(exist_ok=True)
    path.write_text("\n".join(rows), encoding="utf-8")


def generate(staging, preview_dir=None):
    command = [
        "pwsh", "-NoProfile", "-Sta", "-File", str(SCRIPTS / "build-ppt.ps1"),
        "-OutputPath", str(staging / PPT),
        "-PdfPath", str(staging / PDF),
        "-SourcePath", str(staging / SOURCES),
    ]
    if preview_dir is not None:
        command.extend(["-PreviewPath", str(preview_dir.resolve())])
    run(command, check=True)
    run(
        [sys.executable, "-X", "utf8", str(SCRIPTS / "build-word.py"), str(staging / WORD)],
        check=True,
    )
    write_run_sheet(staging)


def publish(staging):
    previous = staging / "previous"
    previous.mkdir()
    backed_up = []
    published = []
    try:
        for name in OUTPUTS:
            target = PROJECT / name
            if target.exists():
                backup = previous / name
                backup.parent.mkdir(parents=True, exist_ok=True)
                target.replace(backup)
                backed_up.append(name)
            (staging / name).replace(target)
            published.append(name)
    except OSError:
        for name in reversed(published):
            (PROJECT / name).replace(staging / name)
        for name in reversed(backed_up):
            (previous / name).replace(PROJECT / name)
        raise


def build(preview_dir=None):
    with TemporaryDirectory(prefix=".build-", dir=PROJECT) as directory:
        staging = Path(directory)
        generate(staging, preview_dir)
        publish(staging)
    for name in OUTPUTS:
        print(PROJECT / name)


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--preview-dir", type=Path, help="可选的逐页 PNG 输出目录")
    build(parser.parse_args().preview_dir)
