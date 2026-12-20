# 百年回望，何以开新局

《习近平新时代中国特色社会主义思想概论》经典篇目研读。网页以习近平2021年7月1日讲话为主线，从两个百年目标的交汇，读到四个伟大成就、伟大建党精神和九项要求，再联系教材与两则案例。

## 本地成品

在项目根目录双击文件即可打开。

- [PowerPoint 演示](百年回望何以开新局.pptx)（原课堂汇报版，20 页，含演讲者备注）
- [Word 逐页讲稿](百年回望何以开新局讲稿.docx)（对应原课堂汇报版 PPT，附课堂追问）

## 网页演示

双击 [`docs/index.html`](docs/index.html) 可以直接阅读。课堂投影可在项目根目录运行 `python -m http.server 8000 --directory docs`，然后打开 `http://localhost:8000`，以便浏览器允许将本地图像载入 WebGL 翻页纹理。

网页共 21 个画面。点击封面、纸页边缘或用左右方向键翻阅，桌面端也可拖拽纸页外角，窄屏端可横滑。目录可跳转到任意画面，全屏时控制栏会在闲置后隐藏。浏览器关闭 WebGL 或系统设为减少动态效果时，自动切换为直接换页。

正文讲解按 20 分钟编排。原文细读、历史分析、理论联系、现实案例和青年思考分别约占 45%、25%、15%、10%、5%。封面、参考文献和封底不计入讲解时间。

[在线地址](https://2711944586.github.io/xg/)由 GitHub Pages 从 `main` 分支的 `/docs` 发布。网页用相对路径加载本地图像、字体、脚本和样式。

## 源文件与更新

- `docs/edition.js` 保存网页研读内容、画面编排、讲解时间及图文来源。`docs/leaves.js` 与 `docs/reader.css` 负责版式、书体和响应式阅读，图片及字体在 `docs/assets/`。
- `docs/reader.js` 管理翻页状态、目录、键盘与触屏操作。`docs/paper-texture.js` 从当前 HTML 页生成临时纹理，`docs/paper-gl.js` 计算纸页曲面、受光与投影。
- `docs/content.js` 和 `scripts/build_materials.py` 用于重新生成原课堂汇报版 Word 与 PPT。安装 `python-pptx`、`python-docx` 和 `Pillow` 后，在根目录运行 `python scripts/build_materials.py`。脚本会覆盖根目录中的同名文件。
