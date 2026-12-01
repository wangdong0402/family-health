# -*- coding: utf-8 -*-
"""家庭健康资讯 · 慢病模块自检
把本文件放在仓库根目录（和 generate.py 同级），然后运行：python3 check_build.py
"""
import os, sys, re

ok, bad = [], []

def read(p):
    try:
        with open(p, encoding="utf-8") as f:
            return f.read()
    except Exception:
        return None

print("=" * 52)
print("家庭健康资讯 · 慢病模块自检")
print("=" * 52)

# 1. 当前目录对不对
if not os.path.exists("generate.py"):
    print("\n[×] 这里没有 generate.py，请把本脚本放到仓库根目录再运行。")
    sys.exit(1)
print("\n[√] 找到 generate.py（目录正确）")

# 2. generate.py 是否包含慢病模块的注入占位
g = read("generate.py")
for key in ("__CHRONIC_CSS__", "__CHRONIC_JS__"):
    if key in g:
        ok.append("generate.py 含 %s" % key)
    else:
        bad.append("generate.py 缺 %s —— 你用的 generate.py 不是带慢病模块的版本" % key)

# 3. assets/chronic.js 版本与腰围输入框
c = read(os.path.join("assets", "chronic.js"))
if c is None:
    bad.append("assets/chronic.js 不存在")
else:
    ver = re.search(r"CH_VER\s*=\s*'(v[\d.]+)'", c)
    ok.append("assets/chronic.js 版本 = %s" % (ver.group(1) if ver else "未知（低于 v3.0）"))
    if 'data-f="waist"' in c:
        ok.append("assets/chronic.js 含腰围输入框")
    else:
        bad.append("assets/chronic.js 没有腰围输入框 —— 这是 v2.1 及更早的文件，需要覆盖成本包里的 chronic.js")
    if "ageGroup" in c:
        ok.append("assets/chronic.js 含年龄段分层（v3.0 特征）")
    else:
        bad.append("assets/chronic.js 缺 ageGroup —— 这是 v2.x 的文件，儿童仍会被套成人标准")

# 4. 构建产物是否已经内联了最新 JS（没构建就会是旧的）
d = read(os.path.join("dist", "index.html"))
if d is None:
    bad.append("dist/index.html 不存在 —— 还没跑过 python3 generate.py")
else:
    if 'data-f="waist"' in d:
        ok.append("dist/index.html 已内联腰围输入框")
    else:
        bad.append("dist/index.html 里没有腰围输入框 —— 构建产物是旧的，请重新运行 python3 generate.py")
    ver2 = re.search(r"慢病管理模块", d)
    if "健康视野" in d:
        ok.append("标签已改为「健康视野」")
    else:
        ok.append("标签仍是「健康大视野」（若你想改名，见说明）")

print("\n—— 通过 ——")
for x in ok:
    print("  [√] " + x)
print("\n—— 待修 ——")
if bad:
    for x in bad:
        print("  [×] " + x)
else:
    print("  （无，状态正常）")

print("\n下一步：")
if bad:
    print("  1) 用本包 assets/chronic.js 覆盖仓库同名文件")
    print("  2) 在仓库根目录执行： python3 generate.py")
    print("  3) 再跑一次本脚本确认全绿，然后 git add / commit / push")
    print("  4) 手机端关闭页面重新打开（必要时清一次站点缓存）")
else:
    print("  提交并推送后，手机端强制刷新即可看到 v3.0 界面与年龄段标签。")
print("=" * 52)
