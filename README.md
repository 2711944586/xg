# 百年回望，何以开新局

2021年7月1日讲话经典研读，包含 20 个正式翻阅画面。网页以当代复兴号纪实照片为封面，按讲话的历史进程、精神根源和九项要求展开，保留两个案例与综合结语。图文出处见[来源与使用依据](资料/来源与使用依据.md)。

## 本地使用

- [PowerPoint 演示](百年回望何以开新局.pptx)和 [Word 讲稿](百年回望何以开新局讲稿.docx)位于项目根目录，可直接双击。
- 课堂投影时，从根目录运行 `python -m http.server 8000 --directory docs`，打开 `http://localhost:8000/`。点击封面或书页边缘翻页，也可用拖拽、方向键、目录和全屏。
- 字体、影像和脚本均使用本地资源。桌面使用双页展开和 WebGL。窄屏按单列排版，可触屏横划。系统减少动效或 WebGL 不可用时直接换页。

## 网页与上线

GitHub Pages 从 `main` 的 `docs/` 发布到[在线阅读地址](https://2711944586.github.io/xg/)。

- `docs/book-content.js` 保存正文、画面锚点、讲解权重与来源。`docs/book-pages.js` 将内容生成语义化 HTML，`docs/reader.css` 负责图版、字级和响应式布局。
- `docs/book-model.js` 管理封板、纸芯、内衬和装订曲面。`docs/paper-gl.js` 计算活动纸页的卷曲、法线和投影。`docs/paper-texture.js` 在图片解码、字体就绪后从排版生成双面纹理。
- `docs/reader.js` 统一管理键盘、拖拽、导航和邻页准备。旧讲稿中的 `#references` 锚点会打开总结画面。

## 复查

安装 Python 的 `playwright` 和 `Pillow`，并使用本机 Microsoft Edge。运行 `python scripts/check-web.py` 可复测本地 `/xg/` 子路径。加上 `--url https://2711944586.github.io/xg/` 可测实际线上入口。用 `--screenshots` 指定临时输出目录，保存逐页图、联系表和翻页截图。
