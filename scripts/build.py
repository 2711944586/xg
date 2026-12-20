
import argparse
from pathlib import Path
from subprocess import run
import sys
from tempfile import TemporaryDirectory


SCRIPTS = Path(__file__).resolve().parent
PROJECT = SCRIPTS.parent
PPT = "百年回望何以开新局.pptx"
WORD = "百年回望何以开新局讲稿.docx"
PDF = "百年回望何以开新局.pdf"
SOURCES = "真实图片素材与来源"
OUTPUTS = (PPT, WORD, PDF, SOURCES)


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


def publish(staging):
    previous = staging / "previous"
    previous.mkdir()
    backed_up = []
    published = []
    try:
        for name in OUTPUTS:
            target = PROJECT / name
            if target.exists():
                target.replace(previous / name)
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
