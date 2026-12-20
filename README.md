# 百年回望，何以开新局

东北大学《习近平新时代中国特色社会主义思想概论》课堂汇报，研读2021年7月1日《在庆祝中国共产党成立100周年大会上的讲话》。

- [22页 PowerPoint](百年回望何以开新局.pptx)、[12分钟讲稿](百年回望何以开新局讲稿.docx)、[预览 PDF](百年回望何以开新局.pdf)。
- [数字研读书](https://2711944586.github.io/xg/) 位于 `docs/`，由 GitHub Pages 发布。按 `D` 从封面启动 105 秒演示，依次进入思想结构、四个伟大成就、伟大建党精神、九项要求和综合总结，最后合书。按 `Esc` 或再次按 `D` 可停在当前画面。
- [动画与演示时间表](资料/动画与演示时间表.md)汇总逐页切换、对象动画、Word 计时、跨页对应和离线使用方法。P10、P11、P14 各有一次按讲稿触发的页内单击。
- [PPT 图片来源](真实图片素材与来源/图片来源.csv)和 [网页素材出处](资料/来源与使用依据.md)随项目保留。PPT 的文献和图片引用也可在对应页备注中查看。纸纹、红绸、笔刷、纸夹和书形图标取自上级目录的《毛概汇报.pptx》。适配后的素材保存在 `scripts/assets/`，生成时直接使用。

## 重新生成

在安装了 PowerPoint 和 PowerShell 7 的 Windows 上运行。运行前关闭正在编辑的成品。

```powershell
python -m pip install -r scripts/requirements.txt
python scripts/build.py
```

`scripts/slides.json` 管理幻灯片文字与时间，`scripts/speech.json` 管理口播，`scripts/ppt-sources.json` 管理出处。生成脚本覆盖同名成品。需要逐页 PNG 时，加上 `--preview-dir` 并指定项目外的输出目录。

离线演示在项目根目录运行 `python -m http.server 8000 --bind 127.0.0.1 --directory docs`，打开 `http://127.0.0.1:8000/#cover`。安装 Playwright 和 Pillow 后，可用 `python scripts/check-web.py` 检查网页，加入 `--url https://2711944586.github.io/xg/` 可检查线上页面。
