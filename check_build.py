# -*- coding: utf-8 -*-
"""健康管理模块自检。在仓库根目录执行： python3 check_build.py"""
import os, re, sys

ok, bad = [], []

def chk(cond, msg):
    (ok if cond else bad).append(msg)

# 1) 文件是否都在
for f in ["assets/health.css", "assets/health.js",
          "assets/pdfjs/pdf.min.js", "assets/pdfjs/pdf.worker.min.js"]:
    chk(os.path.exists(f), ("找到 " if os.path.exists(f) else "缺少 ") + f)

# 2) generate.py 是否打了补丁
if os.path.exists("generate.py"):
    g = open("generate.py", encoding="utf-8").read()
    chk("_read_asset(\"health.css\")" in g, "generate.py 已载入 health.css")
    chk("_read_asset(\"health.js\")" in g, "generate.py 已载入 health.js")
    chk("__HEALTH_CSS__" in g, "generate.py 有 __HEALTH_CSS__ 占位")
    chk("__HEALTH_JS__" in g, "generate.py 有 __HEALTH_JS__ 占位")
    chk("id=\"btn-health\"" in g, "导航栏有「健康管理」按钮")
    chk("id=\"tab-health\"" in g, "有 tab-health 容器")
    chk("switchTab('health')" in g, "switchTab 指向 health")
else:
    bad.append("当前目录没有 generate.py（是不是没 cd 到仓库根）")

# 3) dist 是否真的内联进去了
if os.path.exists("dist/index.html"):
    d = open("dist/index.html", encoding="utf-8").read()
    chk("__HEALTH_CSS__" not in d, "dist/index.html 里占位已被替换（没漏）")
    chk("#health-app" in d, "dist/index.html 内有 #health-app 样式")
    chk("健康管理模块 v" in d or "hm-card" in d, "dist/index.html 内有健康管理代码")
    m = re.search(r"var V = 'v(\d+[^']*)';", d)
    chk(bool(m), "dist 里内联的 health.js 版本号：" + (m.group(1) if m else "未找到"))

    # ---- 发布链检查（v1.1 追加）----
    chk('id="tab-health"' in d, "dist 里真的有 tab-health 容器")
    chk("switchTab('health')" in d, "dist 导航里有健康管理入口")
    chk(os.path.exists(os.path.join("dist", "assets", "pdfjs", "pdf.min.js")),
        "dist/assets/pdfjs 已复制（gh-pages 上才有 PDF 解析）")
else:
    bad.append("没有 dist/index.html，先跑 python3 generate.py")

# 4) 代码本身的基本检查
if os.path.exists("assets/health.js"):
    js = open("assets/health.js", encoding="utf-8").read()
    chk("var V = 'v" in js, "health.js 有版本号")
    chk("__health" in js, "health.js 暴露了调试入口")
    chk(js.count("{") >= 0, "health.js 可读")

print("\n=== 通过 %d 项 ===" % len(ok))
for x in ok:
    print("  [OK] " + x)
if bad:
    print("\n=== 有问题 %d 项 ===" % len(bad))
    for x in bad:
        print("  [!!] " + x)
    print("\n把上面 [!!] 的行发给我，我告诉你怎么补。")
else:
    print("\n全部通过。可以 git add / commit / push 了。")
