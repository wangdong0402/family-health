# -*- coding: utf-8 -*-
"""生成独立预览页（把 health.css / health.js 内联进去，双击就能看效果）。
自动载入示例数据，方便一眼看到两个子页长什么样。"""
import os

css = open("assets/health.css", encoding="utf-8").read()
js = open("assets/health.js", encoding="utf-8").read()

html = """<!DOCTYPE html>
<html lang="zh-CN">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>健康管理 · 预览</title>
<style>
body {{ margin:0; background:#f4f6f5; font:15px/1.6 -apple-system,"PingFang SC","Microsoft YaHei",sans-serif; color:#15241d; }}
.pv-wrap {{ max-width:760px; margin:0 auto; padding:14px; }}
.pv-head {{ margin-bottom:10px; }}
.pv-head h1 {{ font-size:19px; margin:0 0 2px; letter-spacing:-.3px; }}
.pv-head .s {{ font-size:11.5px; color:#8c9a95; }}
.pv-note {{ font-size:11.5px; color:#8c9a95; background:#fff; border:1px dashed #dfe6e3; border-radius:10px;
  padding:9px 11px; margin-bottom:12px; line-height:1.7; }}
{css}
</style>
</head>
<body>
<div class="pv-wrap">
  <div class="pv-head"><h1>健康管理 · 预览</h1><div class="s">药品台账 / 体检跟踪 · 独立预览页</div></div>
  <div class="pv-note">这是预览版：进来时已自动载入 3 个示例药品和 3 份往年报告。
  想看空白态就点页面底部「清空」或清浏览器缓存。上传 PDF 的功能需要放在 http 服务下（直接双击打开时浏览器会拦住本地 worker），
  其余功能都能用。</div>
  <div id="health-app"></div>
</div>
<script>
window.HEALTH_PDFJS_BASE = './assets/pdfjs/';
{js}
</script>
<script>
setTimeout(function () {{
  try {{
    var raw = localStorage.getItem('fh-health-preview-seeded');
    if (!raw && window.__health) {{ window.__health.seed(); localStorage.setItem('fh-health-preview-seeded', '1'); }}
  }} catch (e) {{}}
}}, 60);
</script>
</body>
</html>
""".format(css=css, js=js)

open("预览-health.html", "w", encoding="utf-8").write(html)
print("已生成 预览-health.html（%.0f KB）" % (len(html) / 1024))
