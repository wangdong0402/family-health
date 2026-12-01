# -*- coding: utf-8 -*-
"""
一键把「健康管理」tab 接进 generate.py。
在仓库根目录执行：  python3 apply_health_patch.py

做的事（全部是插入，不改你已有的代码）：
1. 载入 assets/health.css、assets/health.js
2. <style> 里插入 __HEALTH_CSS__
3. 导航栏插入「健康管理」按钮
4. <main> 里插入 tab-health 容器
5. switchTab 里插入隐藏/取消选中两行
6. </script> 后插入 <script>__HEALTH_JS__</script>
7. 构建时把 assets/pdfjs 复制进 dist
8. 末尾 replace 链插入两项
幂等：已经打过补丁的会跳过；执行前自动备份 generate.py -> generate.py.bak
"""
import os
import shutil
import sys

GEN = "generate.py"


def fail(msg):
    print("[失败] " + msg)
    sys.exit(1)


if not os.path.exists(GEN):
    fail("当前目录下没有 generate.py，请先 cd 到仓库根目录再运行")

src = open(GEN, "r", encoding="utf-8").read()

if "assets/health.css" not in src and not os.path.exists("assets/health.css"):
    fail("没找到 assets/health.css，请把 assets/ 里的 health.css 和 health.js 一起放进仓库")
if not os.path.exists("assets/health.js"):
    fail("没找到 assets/health.js")

if "__HEALTH_JS__" in src:
    print("检测到已经打过补丁（含 __HEALTH_JS__），没有重复插入。")
    sys.exit(0)

backup = GEN + ".bak"
if not os.path.exists(backup):
    shutil.copy(GEN, backup)
    print("已备份原文件 -> " + backup)

ok = 0


def patch(name, old, new, count=1):
    """把 old 换成 new；old 必须存在。"""
    global src, ok
    if old not in src:
        print("[跳过] " + name + "：找不到锚点，可能你的 generate.py 与预期版本不同")
        return False
    src = src.replace(old, new, count)
    ok += 1
    print("[完成] " + name)
    return True


# 1. 载入资源
patch(
    "载入 health 资源",
    '    chronic_js = _read_asset("chronic.js")',
    '    chronic_js = _read_asset("chronic.js")\n'
    '    health_css = _read_asset("health.css")\n'
    '    health_js = _read_asset("health.js")',
)

# 2. CSS 占位
patch(
    "注入 CSS 占位",
    "__CHRONIC_CSS__\n",
    "__CHRONIC_CSS__\n__HEALTH_CSS__\n",
)

# 3. 导航按钮
patch(
    "导航栏加「健康管理」",
    '<button class="tab-btn" onclick="switchTab(\'chronic\')" id="btn-chronic">慢病管理</button>',
    '<button class="tab-btn" onclick="switchTab(\'chronic\')" id="btn-chronic">慢病管理</button>\n'
    '    <button class="tab-btn" onclick="switchTab(\'health\')" id="btn-health">健康管理</button>',
)

# 4. tab 容器
patch(
    "插入 tab-health 容器",
    '<div id="tab-chronic" style="display: none;">\n    <div id="chronic-app"></div>\n  </div>',
    '<div id="tab-chronic" style="display: none;">\n    <div id="chronic-app"></div>\n  </div>\n\n'
    '  <div id="tab-health" style="display: none;">\n    <div id="health-app"></div>\n  </div>',
)

# 5. switchTab 隐藏与取消选中
patch(
    "switchTab 隐藏 tab-health",
    "  document.getElementById('tab-chronic').style.display = 'none';",
    "  document.getElementById('tab-chronic').style.display = 'none';\n"
    "  var hTab = document.getElementById('tab-health'); if (hTab) hTab.style.display = 'none';",
)
patch(
    "switchTab 取消 active",
    "  document.getElementById('btn-chronic').classList.remove('active');",
    "  document.getElementById('btn-chronic').classList.remove('active');\n"
    "  var hBtn = document.getElementById('btn-health'); if (hBtn) hBtn.classList.remove('active');",
)

# 6. 脚本占位
patch(
    "注入 JS 脚本",
    "<script>__CHRONIC_JS__</script>\n",
    "<script>__CHRONIC_JS__</script>\n<script>__HEALTH_JS__</script>\n",
)

# 7. pdfjs 复制进 dist（体检报告上传要用）
patch(
    "构建时把 assets/pdfjs 复制进 dist",
    "                shutil.copy(os.path.join(_qr_src, _f), os.path.join(_qr_dst, _f))\n",
    "                shutil.copy(os.path.join(_qr_src, _f), os.path.join(_qr_dst, _f))\n\n"
    "    # PDF 解析引擎：assets/pdfjs/ 整目录复制进 dist，否则 gh-pages 上没有这个文件\n"
    "    _pdf_src = os.path.join(\"assets\", \"pdfjs\")\n"
    "    if os.path.isdir(_pdf_src):\n"
    "        _pdf_dst = os.path.join(\"dist\", \"assets\", \"pdfjs\")\n"
    "        os.makedirs(_pdf_dst, exist_ok=True)\n"
    "        for _f in os.listdir(_pdf_src):\n"
    "            shutil.copy(os.path.join(_pdf_src, _f), os.path.join(_pdf_dst, _f))\n",
)

# 8. replace 链
patch(
    "replace 链补两项",
    '                    .replace("__CHRONIC_JS__", chronic_js))',
    '                    .replace("__CHRONIC_JS__", chronic_js)\n'
    '                    .replace("__HEALTH_CSS__", health_css)\n'
    '                    .replace("__HEALTH_JS__", health_js))',
)

open(GEN, "w", encoding="utf-8").write(src)
print("\n共完成 %d / 9 处改动，已写入 %s" % (ok, GEN))
print("下一步： python3 generate.py   然后确认 dist/index.html 里出现了「健康管理」")
if ok < 9:
    print("\n注意：有 %d 处没找到锚点，请把上面 [跳过] 的说明发给我，我给你手工改法。" % (9 - ok))
