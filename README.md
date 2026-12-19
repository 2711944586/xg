# 百年回望，何以开新局

《习近平新时代中国特色社会主义思想概论》经典篇目汇报。以习近平《在庆祝中国共产党成立100周年大会上的讲话》为核心文本，从党的百年奋斗读向新的征程，结合习概教材分析凉山搬迁、虹桥基层立法和东北大学学生可参与的社会实践。

- [在线翻页演示](https://2711944586.github.io/xg/)
- [PowerPoint](docs/materials/百年回望何以开新局.pptx)
- [Word 逐页讲稿](docs/materials/百年回望何以开新局讲稿.docx)

20 页汇报从讲话的历史回顾展开，用习概教材分析昭觉搬迁安置和上海无障碍立法，再联系东北大学的校园调查与专业实践。网页另有扉页、目录和封底，共 23 个画面。

本地可在仓库根目录运行 `python -m http.server 8000 --directory docs`，然后访问 `http://localhost:8000`。也可直接打开 `docs/index.html`。GitHub Pages 从 `main` 分支的 `/docs` 发布。

点击或拖动页角、按左右方向键或触屏横滑均可翻页。点击页码可跳转，点击正文照片可放大。演示设置可调整翻页速度、自动播放间隔和动效，也可打开大字阅读。全屏闲置后会隐藏控制栏，移动鼠标或按键即可唤出。

网页、PPT 和讲稿共用 `docs/content.js` 的页序，网页投影文案和附加书页在 `docs/scenes.js`。`paper-texture.js` 将可编辑的 HTML 版面绘制成双面纹理，桌面翻页由 `paper-gl.js` 渲染曲面。正文静止时由浏览器排版；移动端和无 WebGL 环境使用 CSS 分段曲面。文献与图片出处可在 `docs/content.js` 中核对。

如需重新生成 PPT 和讲稿，安装 `python-pptx`、`python-docx` 和 `Pillow`，运行 `python scripts/build_materials.py`。
