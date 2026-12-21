# 百年回望，何以开新局

东北大学《习近平新时代中国特色社会主义思想概论》课堂汇报，研读2021年7月1日《在庆祝中国共产党成立100周年大会上的讲话》。

- [PowerPoint](百年回望何以开新局.pptx)含 1 页片头视频和 22 页汇报正文。[讲稿](百年回望何以开新局.docx)标有 10 分钟的正文口播和约 1 分钟的研读书选讲。[预览 PDF](百年回望何以开新局.pdf)提供各页的静态预览。
- [数字研读书](https://2711944586.github.io/xg/) 位于 `docs/`，由 GitHub Pages 发布。选讲时，从 PPT 末页打开研读书，按讲稿页码用 `→` 手动翻页。网页自带 105 秒演示，按 `D` 开始，按 `Esc` 或再次按 `D` 停止。
- [动画与演示时间表](资料/动画与演示时间表.md)汇总逐页切换、对象动画、讲稿计时、跨页对应和离线使用方法。PowerPoint 第 2 页对应讲稿 P01，正文动画随页面自动播放。
- [PPT 图片来源](真实图片素材与来源/图片来源.csv)和 [网页素材出处](资料/来源与使用依据.md)随项目保留。纸纹、红绸、笔刷、纸夹和书形图标取自上级目录的《毛概汇报.pptx》。适配后的素材保存在 `scripts/assets/`。

## 重新生成

在安装了 PowerPoint 和 PowerShell 7 的 Windows 上运行。请先保存 PPT，关闭正在编辑的 Word 和 PDF。

```powershell
python -m pip install -r scripts/requirements.txt
python scripts/build.py
```

当前 PPT 在 PowerPoint 中直接编辑。生成入口读取当前 PPT，更新预览 PDF、讲稿和演示时间表。`scripts/speech.json` 管理口播及计时。基础幻灯片的生成脚本 `scripts/build-ppt.ps1` 和配套的 `scripts/slides.json`、`scripts/ppt-sources.json` 随项目保留。需要逐页 PNG 时，加上 `--preview-dir` 并指定项目外的输出目录。

离线演示在项目根目录运行 `python -m http.server 8000 --bind 127.0.0.1 --directory docs`，打开 `http://127.0.0.1:8000/#cover`。安装 Playwright 和 Pillow 后，可用 `python scripts/check-web.py` 检查网页，加入 `--url https://2711944586.github.io/xg/` 可检查线上页面。
