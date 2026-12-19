# 百年回望，何以开新局

《习近平新时代中国特色社会主义思想概论》经典篇目汇报。以习近平《在庆祝中国共产党成立100周年大会上的讲话》为核心文本，从党的百年奋斗读向新的征程，结合习概教材分析凉山搬迁、虹桥基层立法和东北大学学生可参与的社会实践。

- [在线翻页演示](https://2711944586.github.io/xg/)
- [PowerPoint](docs/materials/百年回望何以开新局.pptx)
- [Word 逐页讲稿](docs/materials/百年回望何以开新局讲稿.docx)

网页支持方向键、页角拖动、触屏横滑、目录跳转和全屏。每页的“本页来源”可查阅参考文献与摄影说明。

本地可在仓库根目录运行 `python -m http.server 8000 --directory docs`，然后访问 `http://localhost:8000`。也可直接打开 `docs/index.html`。GitHub Pages 从 `main` 分支的 `/docs` 发布。

网页、PPT 和讲稿共用 `docs/content.js` 的页序和来源。如需重生成文档，安装 `python-pptx`、`python-docx` 和 `Pillow`，运行 `python scripts/build_materials.py`。
