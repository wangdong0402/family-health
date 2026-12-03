/* 健康管理（v2.1）
   药品台账：药名+有效期必填、常用药模板、语音输入提示、成员/分类、余量流水、临期/过期/余量不足标注
   体检跟踪：上传 PDF / 粘贴文本 → 解析 → 人工核对 → 14 项核心指标趋势
   全部本地存储，不上传任何服务器；不做诊断、不给用药建议。 */
(function () {
  'use strict';

  var V = 'v2.1';
  var KEY = 'fh-health-v1';
  var CHRONIC_KEY = 'fh-chronic-v1';

  var S = { members: [], active: '', meds: [], reports: [], barcodes: {}, customMeds: [] };
  var SUB = 'med';
  var FILTER = 'all';       // all | warn | bad | low
  var FMEM = '';            // 成员筛选（用药人名字，空=全部）
  var FCAT = '';            // 分类筛选（空=全部）
  var EDIT = null;          // 正在编辑的药品 id
  var PEND = null;          // 待核对的体检解析结果
  var NEWDEFAULT = null;    // 「保存并继续录」时保留的默认值

  var CATS = ['内服', '外用', '慢病', '应急', '其他'];
  var UNITS = ['片', '粒', '支', '瓶', '盒', '袋', '滴', '包', '卷', '贴'];

  /* 常用药预选库：只是「录入快捷键」，不含功效/剂量/禁忌，也不代表建议常备。
     字段：n 通用名 / s 常见规格（可改） / u 默认单位 / c 库分类 / k 归到台账的哪个分类 */
  var LIB_CATS = ['感冒发烧', '咳嗽咽喉', '肠胃消化', '外伤外用', '过敏皮肤', '慢病用药', '五官眼耳'];
  var LIB_K = {
    '感冒发烧': '内服', '咳嗽咽喉': '内服', '肠胃消化': '内服',
    '外伤外用': '外用', '过敏皮肤': '内服', '慢病用药': '慢病', '五官眼耳': '外用'
  };
  var MEDLIB = [
    { n: '对乙酰氨基酚片', s: '0.5g × 10 片', u: '片', c: '感冒发烧' },
    { n: '布洛芬缓释胶囊', s: '0.3g × 20 粒', u: '粒', c: '感冒发烧' },
    { n: '布洛芬混悬液', s: '100ml · 混悬液', u: '瓶', c: '感冒发烧' },
    { n: '复方氨酚烷胺片', s: '12 片 / 盒', u: '片', c: '感冒发烧' },
    { n: '连花清瘟胶囊', s: '0.35g × 24 粒', u: '粒', c: '感冒发烧' },
    { n: '感冒清热颗粒', s: '12g × 10 袋', u: '袋', c: '感冒发烧' },
    { n: '小柴胡颗粒', s: '10g × 10 袋', u: '袋', c: '感冒发烧' },
    { n: '抗病毒口服液', s: '10ml × 12 支', u: '支', c: '感冒发烧' },

    { n: '氨溴索口服溶液', s: '100ml', u: '瓶', c: '咳嗽咽喉' },
    { n: '川贝枇杷膏', s: '150ml', u: '瓶', c: '咳嗽咽喉' },
    { n: '西瓜霜含片', s: '24 片 / 盒', u: '片', c: '咳嗽咽喉' },
    { n: '右美沙芬糖浆', s: '100ml', u: '瓶', c: '咳嗽咽喉' },
    { n: '复方甘草片', s: '100 片 / 瓶', u: '片', c: '咳嗽咽喉' },
    { n: '银黄含片', s: '24 片 / 盒', u: '片', c: '咳嗽咽喉' },
    { n: '生理性海水鼻腔喷雾', s: '50ml', u: '瓶', c: '咳嗽咽喉' },

    { n: '蒙脱石散', s: '3g × 10 袋', u: '袋', c: '肠胃消化' },
    { n: '口服补液盐Ⅲ', s: '5.125g × 6 袋', u: '袋', c: '肠胃消化' },
    { n: '奥美拉唑肠溶胶囊', s: '20mg × 14 粒', u: '粒', c: '肠胃消化' },
    { n: '多潘立酮片', s: '10mg × 30 片', u: '片', c: '肠胃消化' },
    { n: '乳果糖口服溶液', s: '100ml', u: '瓶', c: '肠胃消化' },
    { n: '铝碳酸镁咀嚼片', s: '0.5g × 20 片', u: '片', c: '肠胃消化' },
    { n: '双歧杆菌三联活菌胶囊', s: '24 粒 / 盒', u: '粒', c: '肠胃消化' },
    { n: '健胃消食片', s: '0.8g × 32 片', u: '片', c: '肠胃消化' },

    { n: '碘伏消毒液', s: '100ml', u: '瓶', c: '外伤外用' },
    { n: '75% 酒精棉片', s: '50 片 / 盒', u: '片', c: '外伤外用' },
    { n: '创可贴', s: '20 片 / 盒', u: '片', c: '外伤外用' },
    { n: '无菌纱布', s: '5 片 / 包', u: '包', c: '外伤外用' },
    { n: '红霉素软膏', s: '10g', u: '支', c: '外伤外用' },
    { n: '莫匹罗星软膏', s: '5g', u: '支', c: '外伤外用' },
    { n: '云南白药气雾剂', s: '85g', u: '瓶', c: '外伤外用' },
    { n: '医用胶带', s: '1 卷', u: '卷', c: '外伤外用' },

    { n: '氯雷他定片', s: '10mg × 6 片', u: '片', c: '过敏皮肤' },
    { n: '西替利嗪滴剂', s: '10ml', u: '瓶', c: '过敏皮肤' },
    { n: '炉甘石洗剂', s: '100ml', u: '瓶', c: '过敏皮肤', k: '外用' },
    { n: '糠酸莫米松乳膏', s: '5g', u: '支', c: '过敏皮肤', k: '外用' },
    { n: '地奈德乳膏', s: '15g', u: '支', c: '过敏皮肤', k: '外用' },
    { n: '复方醋酸地塞米松乳膏', s: '20g', u: '支', c: '过敏皮肤', k: '外用' },

    { n: '氨氯地平片', s: '5mg × 7 片', u: '片', c: '慢病用药' },
    { n: '缬沙坦胶囊', s: '80mg × 7 粒', u: '粒', c: '慢病用药' },
    { n: '二甲双胍片', s: '0.5g × 20 片', u: '片', c: '慢病用药' },
    { n: '阿卡波糖片', s: '50mg × 30 片', u: '片', c: '慢病用药' },
    { n: '阿托伐他汀钙片', s: '20mg × 7 片', u: '片', c: '慢病用药' },
    { n: '阿司匹林肠溶片', s: '100mg × 30 片', u: '片', c: '慢病用药' },
    { n: '硝酸甘油片', s: '0.5mg × 100 片', u: '片', c: '慢病用药' },

    { n: '左氧氟沙星滴眼液', s: '5ml', u: '支', c: '五官眼耳' },
    { n: '玻璃酸钠滴眼液', s: '5ml', u: '支', c: '五官眼耳' },
    { n: '氧氟沙星滴耳液', s: '5ml', u: '支', c: '五官眼耳' },
    { n: '红霉素眼膏', s: '2g', u: '支', c: '五官眼耳' },
    { n: '复方氯己定含漱液', s: '200ml', u: '瓶', c: '五官眼耳' },
    { n: '碳酸氢钠滴耳液', s: '10ml', u: '支', c: '五官眼耳' }
  ];

  var LIB_SEL = '★';     // 当前选中的库分类，'★' = 我的常用
  var LIB_MANAGE = false; // 我的常用是否处于删除态
  var PDFJ_BASE = (typeof window !== 'undefined' && window.HEALTH_PDFJS_BASE) || 'assets/pdfjs/';
  var pdfLoading = null;

  /* ---------------- 基础工具 ---------------- */
  function uid(p) { return (p || 'h') + Date.now().toString(36) + Math.floor(Math.random() * 999).toString(36); }
  function pad(n) { return n < 10 ? '0' + n : '' + n; }
  function iso(d) { return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); }
  function today() { return iso(new Date()); }
  function parseD(s) { var p = String(s).split('-'); return new Date(+p[0], +p[1] - 1, +p[2] || 1); }
  function addDays(s, n) { var d = parseD(s); d.setDate(d.getDate() + n); return iso(d); }
  function daysBetween(a, b) { return Math.round((parseD(b) - parseD(a)) / 86400000); }
  function lastDayOfMonth(ym) {
    var p = String(ym).split('-'); var y = +p[0], m = +p[1];
    var d = new Date(y, m, 0); return iso(d);
  }
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function toast(msg) {
    var t = document.getElementById('hmToast');
    if (!t) { t = document.createElement('div'); t.className = 'hm-toast'; t.id = 'hmToast'; document.body.appendChild(t); }
    t.textContent = msg; t.className = 'hm-toast show';
    clearTimeout(t._tm); t._tm = setTimeout(function () { t.className = 'hm-toast'; }, 2200);
  }
  function n1(v) { return Math.round(v * 10) / 10; }
  function fmt(v) {
    if (v == null || isNaN(v)) return '—';
    var a = Math.abs(v);
    if (a >= 100) return String(Math.round(v));
    if (a >= 10) return String(n1(v));
    return String(Math.round(v * 100) / 100);
  }

  /* ---------------- 存储 ---------------- */
  function load() {
    try {
      var raw = localStorage.getItem(KEY);
      if (raw) {
        var d = JSON.parse(raw);
        if (d && typeof d === 'object') {
          S.meds = d.meds || [];
          S.reports = d.reports || [];
          S.barcodes = d.barcodes || {};
          S.customMeds = d.customMeds || [];
          S.members = d.members || [];
          S.active = d.active || '';
        }
      }
    } catch (e) { }
    if (!S.members.length) S.members = [{ id: 'me', name: '我', sex: '', age: '' }];
    if (!S.active) S.active = S.members[0].id;
  }
  function save() {
    try {
      localStorage.setItem(KEY, JSON.stringify({
        members: S.members, active: S.active, meds: S.meds,
        reports: S.reports, barcodes: S.barcodes, customMeds: S.customMeds || [], savedAt: new Date().toISOString()
      }));
      return true;
    } catch (e) {
      alert('保存失败：浏览器本地存储写满了（大约 5MB）。\n\n先点「导出 CSV」把药品台账备份出去，再删掉一些旧的体检报告/药品记录，就能继续保存。');
      return false;
    }
  }
  function syncMembersFromChronic() {
    var has = false;
    try {
      var c = JSON.parse(localStorage.getItem(CHRONIC_KEY) || 'null');
      if (c && c.profiles && c.profiles.length) {
        var list = c.profiles.map(function (p, i) {
          return { id: p.id || ('pm' + i), name: p.name || ('成员' + (i + 1)), sex: p.sex || '', age: p.age || '' };
        });
        if (list.length) { S.members = list; has = true; }
      }
    } catch (e) { }
    if (!has && !S.members.length) S.members = [{ id: 'me', name: '我', sex: '', age: '' }];
    if (!S.active || !S.members.some(function (m) { return m.id === S.active; })) S.active = S.members[0].id;
  }
  function activeMember() {
    for (var i = 0; i < S.members.length; i++) if (S.members[i].id === S.active) return S.members[i];
    return S.members[0] || { id: 'me', name: '我', sex: '', age: '' };
  }

  /* ---------------- 指标字典（14 项核心） ---------------- */
  var IND = [
    { k: 'TC', name: '总胆固醇', unit: 'mmol/L', alias: ['总胆固醇', '胆固醇', '血清总胆固醇', 'tc', 'chol', 'tcho', 't-ch'], conv: { 'mg/dl': 0.02586 } },
    { k: 'TG', name: '甘油三酯', unit: 'mmol/L', alias: ['甘油三酯', '三酰甘油', 'tg', 'trig', 'tg-ab'], conv: { 'mg/dl': 0.01129 } },
    { k: 'HDL', name: '高密度脂蛋白胆固醇', unit: 'mmol/L', alias: ['高密度脂蛋白胆固醇', '高密度脂蛋白', 'hdl', 'hdl-c', 'hdlc'], conv: { 'mg/dl': 0.02586 } },
    { k: 'LDL', name: '低密度脂蛋白胆固醇', unit: 'mmol/L', alias: ['低密度脂蛋白胆固醇', '低密度脂蛋白', 'ldl', 'ldl-c', 'ldlc'], conv: { 'mg/dl': 0.02586 } },
    { k: 'GLU', name: '空腹血糖', unit: 'mmol/L', alias: ['空腹血糖', '葡萄糖', '血糖', 'glu', 'fpg', 'glu-1', 'fbg'], conv: { 'mg/dl': 0.0555 } },
    { k: 'UA', name: '血尿酸', unit: 'μmol/L', alias: ['尿酸', '血尿酸', 'ua', 'uric', 'uric acid'], conv: { 'mg/dl': 59.48 } },
    { k: 'ALT', name: '谷丙转氨酶', unit: 'U/L', alias: ['谷丙转氨酶', '丙氨酸氨基转移酶', 'alt', 'gpt'], conv: {} },
    { k: 'AST', name: '谷草转氨酶', unit: 'U/L', alias: ['谷草转氨酶', '天门冬氨酸氨基转移酶', 'ast', 'got'], conv: {} },
    { k: 'GGT', name: '谷氨酰转肽酶', unit: 'U/L', alias: ['谷氨酰转肽酶', 'γ-谷氨酰转肽酶', 'r-谷氨酰转肽酶', 'ggt', 'γ-gt', 'r-gt'], conv: {} },
    { k: 'CR', name: '血肌酐', unit: 'μmol/L', alias: ['肌酐', '血肌酐', 'crea', 'cr', 'scr'], conv: { 'mg/dl': 88.4 } },
    { k: 'EGFR', name: 'eGFR', unit: 'mL/min/1.73m²', alias: ['egfr', '肾小球滤过率', '估算肾小球滤过率', 'gfr'], conv: {} },
    { k: 'HGB', name: '血红蛋白', unit: 'g/L', alias: ['血红蛋白', 'hgb', 'hb', 'hemoglobin'], conv: { 'g/dl': 10 } },
    { k: 'WBC', name: '白细胞计数', unit: '×10⁹/L', alias: ['白细胞', '白细胞计数', 'wbc', 'wbc计数'], conv: {} },
    { k: 'PLT', name: '血小板计数', unit: '×10⁹/L', alias: ['血小板', '血小板计数', 'plt', 'plt计数'], conv: {} }
  ];
  var IND_MAP = {};
  IND.forEach(function (x) { IND_MAP[x.k] = x; });

  function normKey(s) {
    return String(s || '').normalize ? String(s || '').normalize('NFKC')
      .replace(/[\s\u3000]/g, '').replace(/[（]/g, '(').replace(/[）]/g, ')')
      .replace(/[:：]/g, '').replace(/[—–-]/g, '-').toLowerCase()
      : String(s || '')
      .replace(/[\s\u3000]/g, '')
      .replace(/[（]/g, '(').replace(/[）]/g, ')')
      .replace(/[:：]/g, '')
      .replace(/[—–-]/g, '-')
      .toLowerCase();
  }
  function matchInd(name) {
    var n = normKey(name);
    if (!n) return '';
    var i, j, best = '', bestLen = 0;
    for (i = 0; i < IND.length; i++) {
      if (n === normKey(IND[i].name) || n === normKey(IND[i].k)) return IND[i].k;
      for (j = 0; j < IND[i].alias.length; j++) if (n === normKey(IND[i].alias[j])) return IND[i].k;
    }
    // 包含匹配：取命中别名最长的那个，避免「胆固醇」把「高密度脂蛋白胆固醇」抢走
    for (i = 0; i < IND.length; i++) {
      for (j = 0; j < IND[i].alias.length; j++) {
        var a = normKey(IND[i].alias[j]);
        if (a.length >= 3 && n.indexOf(a) >= 0 && a.length > bestLen) { best = IND[i].k; bestLen = a.length; }
      }
    }
    return best;
  }
  function normUnit(u) {
    return String(u || '')
      .replace(/[\s]/g, '')
      .replace(/μ/g, 'u').replace(/µ/g, 'u')
      .replace(/⁰/g, '0').replace(/¹/g, '1').replace(/²/g, '2').replace(/³/g, '3').replace(/⁴/g, '4')
      .replace(/⁵/g, '5').replace(/⁶/g, '6').replace(/⁷/g, '7').replace(/⁸/g, '8').replace(/⁹/g, '9')
      .replace(/\/min\/1\.73m2$/i, '/min/1.73')
      .toLowerCase();
  }
  function convValue(ind, v, unit) {
    if (!unit) return { v: v, unit: ind.unit, ok: true, converted: false };
    var u = normUnit(unit);
    if (u === normUnit(ind.unit)) return { v: v, unit: ind.unit, ok: true, converted: false };
    var conv = ind.conv || {};
    for (var key in conv) {
      if (u === normUnit(key)) return { v: v * conv[key], unit: ind.unit, ok: true, converted: true };
    }
    return { v: v, unit: unit, ok: false, converted: false };
  }

  /* ---------------- 文本解析（PDF 抽取 / 粘贴共用） ---------------- */
  var RE_NUM = /^[<>≤≥]?\s*[0-9]+(?:[.．][0-9]+)?$/;
  var RE_UNIT = /^[a-zA-Zμµ%][a-zA-Z0-9μµ%\/·^*.\-]{0,14}$/;
  var RE_RANGE = /^(?:[<>≤≥]\s*)?([0-9]+(?:[.．][0-9]+)?)\s*(?:[-~～—–]|至)\s*([0-9]+(?:[.．][0-9]+)?)$/;
  var RE_SINGLE = /^[<>≤≥]\s*[0-9]+(?:[.．][0-9]+)?$/;

  function toHalf(s) {
    return String(s || '').replace(/[０-９]/g, function (c) {
      return String.fromCharCode(c.charCodeAt(0) - 65248);
    }).replace(/[．]/g, '.');
  }
  function isNumTok(t) { return RE_NUM.test(toHalf(t)); }
  function numOf(t) { return parseFloat(toHalf(t).replace(/[^0-9.]/g, '')); }
  function parseRangeTok(t) {
    var s = toHalf(t).replace(/\s+/g, '');
    var m;
    if ((m = RE_RANGE.exec(s))) return { low: +m[1], high: +m[2] };
    if ((m = /^[<>≤≥]([0-9]+(?:\.[0-9]+)?)$/.exec(s))) {
      var v = +m[1];
      if (s.charAt(0) === '<' || s.charAt(0) === '≤') return { low: null, high: v };
      return { low: v, high: null };
    }
    return null;
  }

  /* 单行 → 指标行 */
  function parseOneLine(line, idx) {
    var raw = String(line || '');
    if (raw.normalize) raw = raw.normalize('NFKC');
    raw = raw.replace(/\u3000/g, ' ').trim();
    if (!raw || raw.length < 4) return null;
    if (/^(项目|名称|结果|单位|参考|检验|报告|科别|姓名|性别|年龄|标本|备注|说明|医师)/.test(raw)) return null;

    var toks = raw.split(/\s+/).filter(Boolean);
    var name = '', val = null, unit = '', rng = null, flag = '';

    if (toks.length >= 2) {
      var vi = -1, i;
      for (i = 1; i < toks.length; i++) { if (isNumTok(toks[i])) { vi = i; break; } }
      if (vi > 0) {
        name = toks.slice(0, vi).join('').replace(/^[0-9]+[.、:：\)]?\s*/, '').replace(/[：:]/g, '').trim();
        val = numOf(toks[vi]);
        var rest = toks.slice(vi + 1);
        for (i = 0; i < rest.length; i++) {
          var r = rest[i];
          if (/↑|↓|偏高|偏低|异常|阳性/.test(r)) { flag = r; continue; }
          var rr = parseRangeTok(r);
          if (!rng && rr) { rng = rr; continue; }
          if (!unit && RE_UNIT.test(toHalf(r)) && !isNumTok(r)) { unit = r; continue; }
        }
      }
    }

    /* 没有空格的情况（PDF 里常粘连） */
    if (!name || val == null) {
      var s = toHalf(raw).replace(/\s+/g, '');
      var nums = [];
      var re = /[<>≤≥]?[0-9]+(?:\.[0-9]+)?/g, m;
      while ((m = re.exec(s)) !== null) nums.push({ s: m[0], i: m.index, e: m.index + m[0].length });
      if (nums.length < 1) return null;
      var first = nums[0];
      var nm = s.slice(0, first.i).replace(/^[0-9]+[.、:：]/, '').replace(/[：:]/g, '');
      if (!nm || !/[a-zA-Z\u4e00-\u9fa5]/.test(nm)) return null;
      name = nm; val = parseFloat(first.s);
      var tail = s.slice(first.e);
      // 区间：从尾部任意位置找，区间之前的部分当单位
      var rm = /([<>≤≥]\s*)?([0-9]+(?:\.[0-9]+)?)\s*(?:[-~～—–]|至)\s*([<>≤≥]?\s*[0-9]+(?:\.[0-9]+)?)/.exec(tail);
      var sm = rm ? null : /[<>≤≥]\s*[0-9]+(?:\.[0-9]+)?/.exec(tail);
      var unitEnd = tail.length;
      if (rm) { rng = { low: +rm[2], high: parseFloat(rm[3].replace(/[^0-9.]/g, '')) }; unitEnd = rm.index; }
      else if (sm) { rng = parseRangeTok(sm[0]); unitEnd = sm.index; }
      var unitRaw = tail.slice(0, unitEnd).replace(/[\s,;，、]/g, '');
      if (unitRaw && /[a-zA-Zμµ%]/.test(unitRaw) && unitRaw.length <= 16 && !isNumTok(unitRaw)) unit = unitRaw;
      if (/↑|偏高/.test(raw)) flag = '↑';
      if (/↓|偏低/.test(raw)) flag = '↓';
    }

    if (!name || val == null || isNaN(val)) return null;
    name = name.replace(/^[\.\-·、]+/, '').trim();
    if (name.length < 2 || name.length > 28) return null;
    if (val < 0 || val > 1000000) return null;

    var std = matchInd(name);
    var conv = std ? convValue(IND_MAP[std], val, unit) : { v: val, unit: unit, ok: true, converted: false };
    return {
      raw: raw, name: name, std: std, val: conv.v, unit: conv.unit,
      rawUnit: unit, unitOk: conv.ok, converted: conv.converted,
      low: rng ? rng.low : null, high: rng ? rng.high : null, flag: flag, idx: idx
    };
  }

  function parseText(text) {
    var lines = String(text || '').split(/\r?\n/);
    var out = [], seen = {};
    for (var i = 0; i < lines.length; i++) {
      var it = parseOneLine(lines[i], i);
      if (!it) continue;
      var key = normKey(it.name) + '|' + it.val;
      if (seen[key]) continue;
      seen[key] = 1;
      out.push(it);
    }
    return out;
  }

  /* ---------------- PDF 抽取（按坐标还原表格行） ---------------- */
  var PDFJ_CANDIDATES = [PDFJ_BASE].concat(['assets/pdfjs/', './assets/pdfjs/', '../assets/pdfjs/', 'pdfjs/']);
  function loadScriptOnce(src) {
    return new Promise(function (resolve, reject) {
      var s = document.createElement('script');
      s.src = src;
      s.onload = function () { resolve(src); };
      s.onerror = function () { s.remove(); reject(new Error('load fail: ' + src)); };
      document.head.appendChild(s);
    });
  }
  function ensurePdfJs() {
    if (window.pdfjsLib) return Promise.resolve(window.pdfjsLib);
    if (pdfLoading) return pdfLoading;
    var bases = [];
    PDFJ_CANDIDATES.forEach(function (b) { if (b && bases.indexOf(b) < 0) bases.push(b); });
    pdfLoading = bases.reduce(function (chain, base) {
      return chain.catch(function () { return loadScriptOnce(base + 'pdf.min.js').then(function () { PDFJ_BASE = base; }); });
    }, Promise.reject(new Error('start'))).then(function () {
      if (!window.pdfjsLib) throw new Error('pdf.js 没加载成功');
      return window.pdfjsLib;
    }).catch(function () {
      pdfLoading = null;
      throw new Error('找不到 pdf.js：请确认 assets/pdfjs/pdf.min.js 已上传到站点');
    });
    return pdfLoading;
  }

  function pdfToLines(file) {
    return ensurePdfJs().then(function (pdfjs) {
      pdfjs.GlobalWorkerOptions.workerSrc = PDFJ_BASE + 'pdf.worker.min.js';
      return new Promise(function (resolve, reject) {
        var fr = new FileReader();
        fr.onerror = function () { reject(new Error('读取文件失败')); };
        fr.onload = function () {
          var task;
          try {
            task = pdfjs.getDocument({ data: new Uint8Array(fr.result), useSystemFonts: true });
          } catch (e) { reject(e); return; }
          task.promise.then(function (doc) {
            var pages = [];
            for (var p = 1; p <= doc.numPages; p++) pages.push(p);
            var allLines = [], totalChars = 0;
            pages.reduce(function (chain, p) {
              return chain.then(function () {
                return doc.getPage(p).then(function (page) { return page.getTextContent(); }).then(function (tc) {
                  var items = tc.items.filter(function (it) { return it.str && it.str.trim(); });
                  totalChars += items.reduce(function (a, it) { return a + it.str.length; }, 0);
                  // 按 y 聚成行
                  var rows = {};
                  items.forEach(function (it) {
                    var x = it.transform[4], y = it.transform[5];
                    var bucket = Math.round(y / 4);
                    (rows[bucket] = rows[bucket] || []).push({ x: x, y: y, w: it.width || 0, s: it.str });
                  });
                  Object.keys(rows).sort(function (a, b) { return b - a; }).forEach(function (bk) {
                    var arr = rows[bk].sort(function (a, b) { return a.x - b.x; });
                    var line = '', prevEnd = null;
                    arr.forEach(function (it) {
                      if (prevEnd != null && it.x - prevEnd > 2.2) line += ' ';
                      line += it.s;
                      prevEnd = it.x + (it.w || 0);
                    });
                    allLines.push(line);
                  });
                });
              });
            }, Promise.resolve()).then(function () {
              resolve({ lines: allLines, chars: totalChars, pages: doc.numPages });
            }, reject);
          }, reject);
        };
        fr.readAsArrayBuffer(file);
      });
    });
  }

  /* ---------------- 药品台账 ---------------- */
  function medExpiry(m) {
    var up = m.exp ? lastDayOfMonth(m.exp) : null;
    var opened = null;
    if (m.openDate && m.openDays) opened = addDays(m.openDate, +m.openDays);
    var end = up;
    if (opened && (!up || opened < up)) end = opened;
    return { up: up, opened: opened, end: end };
  }
  // 余量统一成数字；老数据只有文本（如「半盒」）时返回 null，列表按文字显示
  function medQtyNum(m) {
    if (typeof m.qtyNum === 'number' && !isNaN(m.qtyNum)) return m.qtyNum;
    if (m.qty == null || m.qty === '') return null;
    var s = String(m.qty).trim();
    if (!/^[0-9]+(\.[0-9]+)?$/.test(s)) return null;
    return parseFloat(s);
  }
  // 余量是否低于阈值（独立判断，不受「临期/过期」优先级影响）
  function medLow(m) {
    var qn = medQtyNum(m), low = +(m.lowQty || 0);
    return qn != null && low > 0 && qn <= low;
  }
  function medState(m) {
    var e = medExpiry(m);
    var lowFlag = medLow(m);
    if (!e.end) {
      if (lowFlag) return { level: 'low', text: '余量不足', left: null, end: '' };
      return { level: '', text: '未填有效期', left: null, end: '' };
    }
    var left = daysBetween(today(), e.end);
    if (left < 0) return { level: 'bad', text: '已过期 ' + (-left) + ' 天', left: left, end: e.end };
    if (left === 0) return { level: 'warn', text: '今天到期', left: 0, end: e.end };
    if (left <= 30) return { level: 'warn', text: '还有 ' + left + ' 天到期', left: left, end: e.end };
    if (lowFlag) return { level: 'low', text: '余量不足', left: left, end: e.end };
    return { level: '', text: '有效期至 ' + e.end.slice(0, 7), left: left, end: e.end };
  }
  function sortedMeds() {
    return S.meds.slice().sort(function (a, b) {
      var ea = medExpiry(a).end || '9999-12-31', eb = medExpiry(b).end || '9999-12-31';
      return ea < eb ? -1 : ea > eb ? 1 : 0;
    });
  }
  function medPass(m) {
    var st = medState(m);
    if (FILTER === 'warn' && st.level !== 'warn') return false;
    if (FILTER === 'bad' && st.level !== 'bad') return false;
    if (FILTER === 'low' && !medLow(m)) return false;
    if (FMEM && (m.member || '') !== FMEM) return false;
    if (FCAT && (m.category || '') !== FCAT) return false;
    return true;
  }
  function medListHTML() {
    var list = sortedMeds().filter(medPass);
    if (!S.meds.length) {
      return '<div class="hm-empty">还没有药。点上面「＋ 添加药品」，先记最常用的那几盒：药名 + 有效期就够。</div>';
    }
    if (!list.length) return '<div class="hm-empty">这个筛选条件下没有药品。点「全部」看回全部。</div>';
    return list.map(function (m) {
      var st = medState(m), e = medExpiry(m), qn = medQtyNum(m);
      var meta = [];
      if (m.member) meta.push('用药人：<b>' + esc(m.member) + '</b>');
      if (m.category) meta.push('分类：<b>' + esc(m.category) + '</b>');
      if (m.place) meta.push('位置：<b>' + esc(m.place) + '</b>');
      if (m.openDate && e.opened) meta.push('开封 <b>' + m.openDate + '</b>，按 <b>' + e.opened + '</b> 算');
      if (m.batchNo) meta.push('批号 ' + esc(m.batchNo));
      if (m.note) meta.push(esc(m.note));
      var qtyTxt = qn != null
        ? '<b>' + fmt(qn) + '</b> ' + esc(m.unit || '')
        : (m.qty ? esc(m.qty) : '<span style="color:#a8b4af">未填</span>');
      return '<div class="hm-med ' + st.level + '">'
        + '<div class="med-top"><div>'
        + '<div class="med-name">' + esc(m.name) + '</div>'
        + (m.spec ? '<div class="med-spec">' + esc(m.spec) + '</div>' : '')
        + '</div><div class="st-wrap"><div class="st ' + st.level + '">' + st.text + '</div>'
        + (medLow(m) && st.level !== 'low' ? '<div class="st low">余量不足</div>' : '')
        + '</div></div>'
        + (meta.length ? '<div class="meta">' + meta.map(function (x) { return '<span>' + x + '</span>'; }).join('') + '</div>' : '')
        + '<div class="med-foot"><div class="qty">余量 ' + qtyTxt + '</div>'
        + '<div class="acts">'
        + '<button class="hm-btn line tiny" data-med-minus="' + m.id + '" title="取用 1 个单位">−</button>'
        + '<button class="hm-btn line tiny" data-med-plus="' + m.id + '" title="补货 1 个单位">＋</button>'
        + '<button class="hm-btn line tiny" data-med-edit="' + m.id + '">改</button>'
        + '<button class="hm-btn line tiny" data-med-log="' + m.id + '">流水</button>'
        + '<button class="hm-btn danger tiny" data-med-del="' + m.id + '">删</button>'
        + '</div></div></div>';
    }).join('');
  }
  function addLog(m, delta, note) {
    m.logs = m.logs || [];
    m.logs.unshift({ t: new Date().toISOString().slice(0, 16).replace('T', ' '), d: delta, note: note || '' });
    if (m.logs.length > 80) m.logs.length = 80;
  }
  function showLog(m) {
    var logs = m.logs || [];
    if (!logs.length) { alert('「' + m.name + '」还没有取用/补货记录。\n\n在卡片上点「−」记一次取用，点「＋」记一次补货。'); return; }
    var txt = logs.map(function (x) {
      return x.t + '　' + (x.d > 0 ? '＋' + x.d : '−' + (-x.d)) + (x.note ? '　' + x.note : '');
    }).join('\n');
    alert('「' + m.name + '」变动记录（最近 ' + logs.length + ' 条）\n\n' + txt);
  }

  /* ---------------- 体检报告 ---------------- */
  function reportsOf(mid) {
    return S.reports.filter(function (r) { return r.member === mid; })
      .sort(function (a, b) { return a.date < b.date ? 1 : a.date > b.date ? -1 : 0; });
  }
  function seriesOf(memberId, indKey) {
    var pts = [];
    reportsOf(memberId).forEach(function (r) {
      (r.items || []).forEach(function (it) {
        if (it.std === indKey && typeof it.val === 'number' && it.unitOk !== false) {
          pts.push({ date: r.date, v: it.val, low: it.low, high: it.high, hosp: r.hospital || '' });
        }
      });
    });
    pts.sort(function (a, b) { return a.date < b.date ? -1 : 1; });
    return pts;
  }
  function latestRange(pts, it) {
    for (var i = pts.length - 1; i >= 0; i--) {
      if (pts[i].low != null || pts[i].high != null) return pts[i];
    }
    return it && (it.low != null || it.high != null) ? it : null;
  }

  function svgTrend(pts, ind, range) {
    var W = 640, H = 210, PL = 46, PR = 16, PT = 22, PB = 34;
    var vals = pts.map(function (p) { return p.v; });
    var lo = range && range.low != null ? range.low : null;
    var hi = range && range.high != null ? range.high : null;
    var mn = Math.min.apply(null, vals), mx = Math.max.apply(null, vals);
    if (lo != null) mn = Math.min(mn, lo);
    if (hi != null) mx = Math.max(mx, hi);
    if (mn === mx) { mn = mn - 1; mx = mx + 1; }
    var padY = (mx - mn) * 0.12;
    mn -= padY; mx += padY;
    if (mn < 0 && Math.min.apply(null, vals) >= 0) mn = 0;
    var x0 = PL, x1 = W - PR, y0 = PT, y1 = H - PB;
    function X(i) { return pts.length === 1 ? (x0 + x1) / 2 : x0 + (x1 - x0) * i / (pts.length - 1); }
    function Y(v) { return y1 - (y1 - y0) * (v - mn) / (mx - mn); }

    var s = '<svg viewBox="0 0 ' + W + ' ' + H + '" preserveAspectRatio="xMidYMid meet">';
    // 网格 + 轴线
    s += '<line x1="' + x0 + '" y1="' + y1 + '" x2="' + x1 + '" y2="' + y1 + '" stroke="#dbe4e0" stroke-width="1"/>';
    s += '<text x="' + (PL - 6) + '" y="' + (y0 + 4) + '" font-size="11" fill="#8c9a95" text-anchor="end" font-family="inherit">' + fmt(mx) + '</text>';
    s += '<text x="' + (PL - 6) + '" y="' + (y1 + 2) + '" font-size="11" fill="#8c9a95" text-anchor="end" font-family="inherit">' + fmt(mn) + '</text>';
    // 参考区间带
    if (hi != null || lo != null) {
      var yTop = hi != null ? Y(hi) : y0, yBot = lo != null ? Y(lo) : y1;
      s += '<rect x="' + x0 + '" y="' + Math.min(yTop, yBot) + '" width="' + (x1 - x0) + '" height="' + Math.abs(yBot - yTop) + '" fill="#f1f8f5"/>';
      s += '<line x1="' + x0 + '" y1="' + Y(hi != null ? hi : mx) + '" x2="' + x1 + '" y2="' + Y(hi != null ? hi : mx) + '" stroke="#bfe0d2" stroke-width="1" stroke-dasharray="4 4"/>';
      if (lo != null) s += '<line x1="' + x0 + '" y1="' + Y(lo) + '" x2="' + x1 + '" y2="' + Y(lo) + '" stroke="#bfe0d2" stroke-width="1" stroke-dasharray="4 4"/>';
    }
    // 折线
    var ptsXY = pts.map(function (p, i) { return { x: X(i), y: Y(p.v), p: p }; });
    s += '<polyline fill="none" stroke="#14785e" stroke-width="2.5" stroke-linejoin="round" points="'
      + ptsXY.map(function (q) { return q.x.toFixed(1) + ',' + q.y.toFixed(1); }).join(' ') + '"/>';
    // 点 + 数值
    ptsXY.forEach(function (q, i) {
      var out = (range && ((range.high != null && q.p.v > range.high) || (range.low != null && q.p.v < range.low)));
      s += '<circle cx="' + q.x.toFixed(1) + '" cy="' + q.y.toFixed(1) + '" r="4" fill="' + (out ? '#b03a2e' : '#14785e') + '"/>';
      if (pts.length <= 8 || i === pts.length - 1) {
        s += '<text x="' + q.x.toFixed(1) + '" y="' + (q.y - 10).toFixed(1) + '" font-size="11" text-anchor="middle" fill="' + (out ? '#b03a2e' : '#15241d') + '" font-family="inherit">' + fmt(q.p.v) + '</text>';
      }
    });
    // x 轴日期
    pts.forEach(function (p, i) {
      if (pts.length <= 6 || i % 2 === 0 || i === pts.length - 1) {
        s += '<text x="' + X(i).toFixed(1) + '" y="' + (H - 12) + '" font-size="10.5" text-anchor="middle" fill="#8c9a95" font-family="inherit">' + p.date.slice(2, 7) + '</text>';
      }
    });
    s += '</svg>';
    return s;
  }

  function trendHTML() {
    var mid = S.active;
    var reps = reportsOf(mid);
    if (!reps.length) {
      return '<div class="hm-empty">还没有体检报告。上传一份 PDF（医院系统导出的电子报告）或把报告文字粘贴进来，就能看到多年趋势。</div>';
    }
    return IND.map(function (ind) {
      var pts = seriesOf(mid, ind.k);
      if (!pts.length) {
        return '<div class="hm-trend-card"><div class="hm-trend-head"><div><span class="n">' + ind.name + '</span><span class="u">' + ind.unit + '</span></div><span class="last">—</span></div>'
          + '<div class="hm-trend-note">报告里没识别到这一项</div></div>';
      }
      var last = pts[pts.length - 1];
      var range = latestRange(pts, last);
      var out = range && ((range.high != null && last.v > range.high) || (range.low != null && last.v < range.low));
      var note = '最近一次 ' + last.date + (last.hosp ? '（' + esc(last.hosp) + '）' : '');
      if (range && (range.low != null || range.high != null)) {
        note += ' · 参考区间 ' + (range.low != null ? range.low : '') + (range.high != null ? '–' + range.high : '') + ' ' + ind.unit;
      } else {
        note += ' · 报告未给参考区间';
      }
      if (pts.length > 1) note += ' · 共 ' + pts.length + ' 次';
      if (last.converted) note += ' · 原单位已换算';
      return '<div class="hm-trend-card">'
        + '<div class="hm-trend-head"><div><span class="n">' + ind.name + '</span><span class="u">' + ind.unit + '</span></div>'
        + '<span class="last ' + (out ? 'bad' : 'good') + '">' + fmt(last.v) + '</span></div>'
        + '<div class="hm-trend-note">' + note + '</div>'
        + svgTrend(pts, ind, range)
        + '</div>';
    }).join('');
  }

  function reportListHTML() {
    var reps = reportsOf(S.active);
    if (!reps.length) return '<div class="hm-empty">这位成员还没有报告。</div>';
    return reps.map(function (r) {
      var core = (r.items || []).filter(function (it) { return it.std; }).length;
      return '<div class="hm-rep"><div class="top"><span class="d">' + r.date + '</span>'
        + '<span class="h">' + esc(r.hospital || '未填来源') + '</span></div>'
        + '<div class="meta">共 ' + (r.items || []).length + ' 项，其中 ' + core + ' 项进入趋势</div>'
        + '<div class="acts"><button class="hm-btn line tiny" data-rep-view="' + r.id + '">看明细</button>'
        + '<button class="hm-btn danger tiny" data-rep-del="' + r.id + '">删除</button></div></div>';
    }).join('');
  }

  /* ---------------- 渲染 ---------------- */
  function render() {
    var root = document.getElementById('health-app');
    if (!root) return;
    var html = '';

    html += '<div class="hm-subbar">'
      + '<button class="hm-sub ' + (SUB === 'med' ? 'on' : '') + '" data-sub="med">药品台账</button>'
      + '<button class="hm-sub ' + (SUB === 'exam' ? 'on' : '') + '" data-sub="exam">体检跟踪</button>'
      + '</div>';

    if (SUB === 'med') {
      var cnt = { warn: 0, bad: 0, low: 0 };
      var memNames = [];
      S.meds.forEach(function (m) {
        var st = medState(m);
        if (st.level === 'warn') cnt.warn++;
        if (st.level === 'bad') cnt.bad++;
        if (medLow(m)) cnt.low++;
        if (m.member && memNames.indexOf(m.member) < 0) memNames.push(m.member);
      });
      S.members.forEach(function (mm) { if (memNames.indexOf(mm.name) < 0) memNames.push(mm.name); });

      html += '<div class="hm-head"><h2>药品台账</h2>'
        + '<p>只记录家里有什么药、谁在用、放哪、还剩多少、什么时候到期。不做用药建议。</p></div>';

      html += '<div class="hm-kpis four">'
        + '<div class="hm-kpi"><div class="k">药品总数</div><div class="v">' + S.meds.length + '</div></div>'
        + '<div class="hm-kpi ' + (cnt.warn ? 'warn' : 'good') + '"><div class="k">30天内到期</div><div class="v">' + cnt.warn + '</div></div>'
        + '<div class="hm-kpi ' + (cnt.bad ? 'bad' : 'good') + '"><div class="k">已过期</div><div class="v">' + cnt.bad + '</div></div>'
        + '<div class="hm-kpi ' + (cnt.low ? 'low' : 'good') + '"><div class="k">余量不足</div><div class="v">' + cnt.low + '</div></div>'
        + '</div>';

      html += '<div class="hm-chips">'
        + '<button class="hm-chip ' + (FILTER === 'all' ? 'on' : '') + '" data-filter="all">全部</button>'
        + '<button class="hm-chip ' + (FILTER === 'warn' ? 'on' : '') + '" data-filter="warn">临期</button>'
        + '<button class="hm-chip ' + (FILTER === 'bad' ? 'on' : '') + '" data-filter="bad">过期</button>'
        + '<button class="hm-chip ' + (FILTER === 'low' ? 'on' : '') + '" data-filter="low">余量不足</button>'
        + '</div>';

      html += '<div class="hm-fline">'
        + '<select id="hmFMem"><option value="">成员：全部</option>'
        + memNames.map(function (n) { return '<option value="' + esc(n) + '"' + (FMEM === n ? ' selected' : '') + '>' + esc(n) + '</option>'; }).join('')
        + '</select>'
        + '<select id="hmFCat"><option value="">分类：全部</option>'
        + CATS.map(function (c) { return '<option value="' + esc(c) + '"' + (FCAT === c ? ' selected' : '') + '>' + esc(c) + '</option>'; }).join('')
        + '</select>'
        + '</div>';

      html += '<div class="hm-actions" style="margin:0 0 12px">'
        + '<button class="hm-btn" id="hmAddMed">＋ 添加药品</button>'
        + '<button class="hm-btn line" id="hmExportMed">导出 CSV</button>'
        + '</div>';

      html += '<div id="hmMedList">' + medListHTML() + '</div>';

      html += medFormHTML();

      html += '<div class="hm-hint" style="margin-top:14px">'
        + '不填数字余量也能用，只是「余量不足」统计不到你。做了取用记录后点「流水」能看最近 80 条。<br>'
        + '这一页不会推送提醒、不做用药建议，也不判断两种药能不能一起吃，这些请问医生或药师。</div>';

    } else {
      var mem = activeMember();
      html += '<div class="hm-tip"><b>只解析「数值 + 单位 + 参考区间」，不做解读。</b>'
        + '优先上传医院导出的电子 PDF（有文字层的那种），解析完会停在「核对」这一步，改错后确认才入库；扫描件、照片不会自动识别，用手动录入。'
        + '<ol><li>只对 14 项核心指标画趋势：血脂 4 项、空腹血糖、尿酸、ALT、AST、GGT、肌酐、eGFR、血红蛋白、白细胞、血小板。</li>'
        + '<li>参考区间用报告自己写的，不同医院会有差异，图上标出是哪一次报告。</li></ol></div>';

      html += '<div class="hm-member"><span>成员</span>'
        + '<select id="hmMember">' + S.members.map(function (m) {
          return '<option value="' + esc(m.id) + '"' + (m.id === S.active ? ' selected' : '') + '>' + esc(m.name)
            + (m.age ? '（' + esc(m.age) + '岁）' : '') + '</option>';
        }).join('') + '</select>'
        + '<button class="hm-btn ghost tiny" id="hmAddMember">+ 成员</button>'
        + '<button class="hm-btn ghost tiny" id="hmSyncMembers">从慢病档案同步</button>'
        + '<span style="flex:1"></span><span style="font-size:11px;color:#8c9a95">' + reportsOf(S.active).length + ' 份报告</span></div>';

      html += '<div class="hm-card"><h3>导入报告 <span class="hm-badge">PDF / 粘贴文字</span></h3>'
        + '<div class="hm-grid">'
        + '<div class="hm-f"><span>报告日期</span><input type="date" id="hmRepDate"></div>'
        + '<div class="hm-f"><span>来源（医院/体检中心）</span><input type="text" id="hmRepHosp" placeholder="如：广西区人民医院体检中心"></div>'
        + '<div class="hm-f full"><span>上传 PDF（推荐，需有文字层）</span>'
        + '<label class="hm-file" for="hmRepFile"><span class="hm-file-btn">选择 PDF 文件</span>'
        + '<span class="hm-file-name" id="hmFileName">未选择文件</span></label>'
        + '<input type="file" id="hmRepFile" accept=".pdf,application/pdf" style="display:none"></div>'
        + '<div class="hm-f full"><span>或把报告文字粘贴进来</span><textarea id="hmRepText" rows="5" placeholder="直接 Ctrl+A 复制 PDF 里的文字粘贴，或从医院公众号报告页复制"></textarea></div>'
        + '</div>'
        + '<div class="hm-actions"><button class="hm-btn" id="hmParseBtn">解析并核对</button>'
        + '<button class="hm-btn line" id="hmManualBtn">手动录入</button></div>'
        + '<div class="hm-hint">解析不上传文件，全部在这台手机上完成。识别率取决于报告版式，识别完后一定要看一眼核对页。</div>'
        + '</div>';

      html += '<div class="hm-card" id="hmCheckCard" style="display:none"><h3>核对 <span class="hm-badge">改完再保存</span></h3>'
        + '<div id="hmCheckBox"></div></div>';

      html += '<div class="hm-card"><h3>趋势 <span class="hm-badge">14 项核心指标</span></h3>'
        + '<div id="hmTrend">' + trendHTML() + '</div>'
        + '<div class="hm-actions"><button class="hm-btn line" id="hmExportCsv">导出趋势（CSV）</button>'
        + '<button class="hm-btn line" id="hmPrint">打印这一页</button></div></div>';

      html += '<div class="hm-card"><h3>报告记录 <span class="hm-badge">' + reportsOf(S.active).length + ' 份</span></h3>'
        + '<div id="hmRepList">' + reportListHTML() + '</div></div>';
    }

    html += '<div class="hm-hint" style="text-align:center;margin:14px 0 0">健康管理模块 ' + V
      + '（用于核对是否加载到最新版）<br>数据只存在这台设备的浏览器里（localStorage），不上传任何服务器。</div>';

    root.innerHTML = html;
    bind();
    if (SUB === 'med' && NEWDEFAULT) { var nd = NEWDEFAULT; NEWDEFAULT = null; openForm(nd); }
    var dEl = document.getElementById('hmRepDate');
    if (dEl && !dEl.value) dEl.value = today();
    var fEl = document.getElementById('hmRepFile');
    if (fEl) fEl.addEventListener('change', function () {
      var nm = document.getElementById('hmFileName');
      if (nm) nm.textContent = fEl.files && fEl.files[0] ? fEl.files[0].name : '未选择文件';
    });
  }

  /* ---------------- 药品表单 ---------------- */
  function memberOptions() {
    var names = [];
    S.members.forEach(function (mm) { if (mm.name && names.indexOf(mm.name) < 0) names.push(mm.name); });
    S.meds.forEach(function (m) { if (m.member && m.member !== '全家' && names.indexOf(m.member) < 0) names.push(m.member); });
    return names.map(function (n) { return '<option value="' + esc(n) + '">' + esc(n) + '</option>'; }).join('');
  }

  function medFormHTML() {
    return '<div class="hm-form" id="hmMedForm">'

      + '<div class="hm-voice">药名、规格、用法可以直接用手机输入法的「语音输入」说，比打字快。'
      + '只填<b>药名 + 有效期</b>就能保存，其他空着以后补也行。</div>'

      + '<div class="hm-lib" id="hmLib">' + libHTML() + '</div>'

      + '<div class="hm-group"><h4>基本信息</h4>'
      + '<div class="hm-f"><span>药名 *</span><input type="text" id="hmMName" placeholder="如：布洛芬混悬液"></div>'
      + '<div class="hm-f"><span>规格 / 剂型</span><input type="text" id="hmMSpec" placeholder="如：100ml · 混悬液"></div>'
      + '<div class="hm-f"><span>条码（可不填）</span>'
      + '<div class="hm-row"><input type="text" inputmode="numeric" id="hmMBar" placeholder="扫码带出，或直接粘贴条码数字">'
      + '<button class="hm-btn line" id="hmMScan">扫码</button></div></div>'
      + '<div class="hm-grid">'
      + '<div class="hm-f"><span>用药人</span><select id="hmMMember">'
      + '<option value="">未指定</option>'
      + memberOptions()
      + '<option value="全家">全家</option></select></div>'
      + '<div class="hm-f"><span>分类</span><select id="hmMCat">'
      + CATS.map(function (c) { return '<option value="' + esc(c) + '">' + esc(c) + '</option>'; }).join('')
      + '</select></div></div>'
      + '</div>'

      + '<div class="hm-group"><h4>效期与开封</h4>'
      + '<div class="hm-grid">'
      + '<div class="hm-f"><span>生产日期（可不填）</span><input type="date" id="hmMProd"></div>'
      + '<div class="hm-f"><span>有效期至 *</span><input type="month" id="hmMExp"></div>'
      + '<div class="hm-f"><span>开封日期（可不填）</span><input type="date" id="hmMOpen"></div>'
      + '<div class="hm-f"><span>开封后可放几天</span><input type="number" inputmode="numeric" id="hmMOpenDays" min="1" max="3650" placeholder="如 28"></div>'
      + '</div>'
      + '<div class="hm-calc" id="hmMCalc"></div>'
      + '</div>'

      + '<div class="hm-group"><h4>库存与归属</h4>'
      + '<div class="hm-grid">'
      + '<div class="hm-f"><span>余量（数字，可不填）</span><input type="number" inputmode="decimal" step="0.5" id="hmMQty" placeholder="如 12"></div>'
      + '<div class="hm-f"><span>单位</span><select id="hmMUnit">'
      + UNITS.map(function (u) { return '<option value="' + esc(u) + '">' + esc(u) + '</option>'; }).join('')
      + '</select></div>'
      + '<div class="hm-f"><span>低库存阈值（可不填）</span><input type="number" inputmode="numeric" id="hmMLow" placeholder="低于该值提示余量不足"></div>'
      + '<div class="hm-f"><span>批号（可不填）</span><input type="text" id="hmMBatch" placeholder="药盒上的批号"></div>'
      + '</div>'
      + '<div class="hm-f"><span>存放位置</span><input type="text" id="hmMPlace" placeholder="客厅药箱 / 冰箱冷藏 / 出行药包"></div>'
      + '<div class="hm-f"><span>备注</span><input type="text" id="hmMNote" placeholder="谁在用、饭前饭后、注意事项"></div>'
      + '</div>'

      + '<div class="hm-actions">'
      + '<button class="hm-btn" id="hmMSave">保存</button>'
      + '<button class="hm-btn line" id="hmMSaveNext">保存并继续录</button>'
      + '<button class="hm-btn line" id="hmMCancel">收起</button>'
      + '</div>'
      + '</div>';
  }

  /* ---------------- 常用药预选库 ---------------- */
  function customMeds() {
    var l = Array.isArray(S.customMeds) ? S.customMeds : [];
    return l.length > 60 ? l.slice(0, 60) : l;   // 上限 60，超出按最久未用淘汰
  }

  function libItems() {
    if (LIB_SEL === '★') return customMeds();
    return MEDLIB.filter(function (x) { return x.c === LIB_SEL; });
  }

  function libHTML() {
    var cats = ['★'].concat(LIB_CATS);
    var items = libItems();
    var h = '<div class="hm-lib-head"><span>从常用药里选（点一下就填好）</span>'
      + (LIB_SEL === '★' && items.length ? '<button class="hm-lib-mng" data-libmanage="1">' + (LIB_MANAGE ? '完成' : '管理') + '</button>' : '')
      + '</div>'
      + '<div class="hm-lib-cats">' + cats.map(function (c) {
        var label = c === '★' ? '我的常用' : c;
        var n = c === '★' ? customMeds().length : MEDLIB.filter(function (x) { return x.c === c; }).length;
        return '<button class="hm-chip ' + (LIB_SEL === c ? 'on' : '') + '" data-libcat="' + esc(c) + '">'
          + esc(label) + (n ? '<i>' + n + '</i>' : '') + '</button>';
      }).join('') + '</div>';

    if (!items.length) {
      h += '<div class="hm-lib-empty">' + (LIB_SEL === '★'
        ? '还没有自己加的药品。下面手填一盒，保存后自动出现在这里，下次点一下就行。'
        : '这一类还没收录，直接在下面手填。') + '</div>';
    } else {
      h += '<div class="hm-lib-items">' + items.map(function (it, i) {
        return '<button class="hm-chip lib-item" data-libitem="' + i + '">' + esc(it.n)
          + (it.s ? '<em>' + esc(it.s) + '</em>' : '')
          + (LIB_MANAGE && LIB_SEL === '★' ? '<span class="lib-del" data-libdel="' + i + '">×</span>' : '')
          + '</button>';
      }).join('') + '</div>';
    }
    h += '<div class="hm-lib-note">这里只是录入快捷键，不代表建议常备，也不含用法用量。</div>';
    return h;
  }

  function renderLib() {
    var box = document.getElementById('hmLib');
    if (box) box.innerHTML = libHTML();
  }

  function applyLib(item) {
    var g = function (id) { return document.getElementById(id); };
    if (!g('hmMName')) return;
    g('hmMName').value = item.n;
    g('hmMSpec').value = item.s || '';
    g('hmMUnit').value = item.u || '片';
    var cat = item.k || LIB_K[item.c] || '内服';
    g('hmMCat').value = cat;
    LIB_MANAGE = false;
    renderLib();
    g('hmMExp').focus();
    toast('已填入「' + item.n + '」，接着选有效期');
  }

  // 把药名记进「我的常用」：按 药名+规格 去重，同一规格只留一条并刷新使用时间，上限 60
  function pushCustom(name, spec, unit, cat) {
    if (!name) return;
    var key = name + '|' + (spec || '');
    var list = customMeds().filter(function (x) { return (x.n + '|' + (x.s || '')) !== key; });
    list.unshift({ n: name, s: spec || '', u: unit || '片', k: cat || '', t: new Date().toISOString() });
    if (list.length > 60) list = list.slice(0, 60);
    S.customMeds = list;
  }

  function openForm(dft) {
    var box = document.getElementById('hmMedForm');
    if (!box) return;
    fillMedForm(null, dft);
    box.scrollIntoView({ block: 'start', behavior: 'smooth' });
  }

  function fillMedForm(m, dft) {
    var g = function (id) { return document.getElementById(id); };
    if (!g('hmMName')) return;
    dft = dft || {};
    g('hmMName').value = m ? (m.name || '') : '';
    g('hmMSpec').value = m ? (m.spec || '') : (dft.spec || '');
    g('hmMBar').value = m ? (m.barcode || '') : '';
    g('hmMProd').value = m ? (m.prodDate || '') : '';
    g('hmMExp').value = m ? (m.exp || '') : '';
    g('hmMOpen').value = m ? (m.openDate || '') : '';
    g('hmMOpenDays').value = m ? (m.openDays || '') : '';
    var qn = m ? medQtyNum(m) : null;
    g('hmMQty').value = qn == null ? '' : qn;
    g('hmMUnit').value = (m && m.unit) || dft.unit || '片';
    g('hmMLow').value = m && m.lowQty != null ? m.lowQty : '';
    g('hmMBatch').value = m ? (m.batchNo || '') : '';
    g('hmMPlace').value = m ? (m.place || '') : (dft.place || '');
    g('hmMNote').value = m ? (m.note || '') : '';
    var memSel = g('hmMMember');
    if (memSel) memSel.value = (m && m.member) || dft.member || '';
    var catSel = g('hmMCat');
    if (catSel) catSel.value = (m && m.category) || dft.category || '内服';
    EDIT = m ? m.id : null;
    updateMedCalc();
    g('hmMedForm').className = 'hm-form show';
    g('hmMSaveNext').style.display = m ? 'none' : '';
  }

  function updateMedCalc() {
    var box = document.getElementById('hmMCalc');
    if (!box) return;
    var expEl = document.getElementById('hmMExp');
    if (!expEl) return;
    var exp = expEl.value;
    var prod = document.getElementById('hmMProd').value;
    var open = document.getElementById('hmMOpen').value;
    var days = document.getElementById('hmMOpenDays').value;
    var t = today(), parts = [];
    if (exp) {
      var end = lastDayOfMonth(exp), left = daysBetween(t, end);
      parts.push('包装到期 <b>' + end + '</b>（' + (left < 0 ? '已过期 ' + (-left) + ' 天' : '还有 ' + left + ' 天') + '）');
      if (prod) {
        var months = (+exp.split('-')[0] - +prod.split('-')[0]) * 12 + (+exp.split('-')[1] - +prod.split('-')[1]);
        if (months > 0) parts.push('按生产日期算保质期约 <b>' + months + ' 个月</b>');
      }
    }
    if (open && days) {
      var oend = addDays(open, +days), oleft = daysBetween(t, oend);
      parts.push('按开封算 <b>' + oend + '</b>（' + (oleft < 0 ? '已过期 ' + (-oleft) + ' 天' : '还有 ' + oleft + ' 天') + '）');
      if (exp && oend < lastDayOfMonth(exp)) parts.push('列表里按更早的这个日期标注');
    }
    box.innerHTML = parts.length ? parts.join('　·　') : '填好有效期，这里会自动算还剩多少天。';
  }

  function saveMed(cont) {
    var g = function (id) { return document.getElementById(id); };
    var name = g('hmMName').value.trim();
    var exp = g('hmMExp').value;
    if (!name) { toast('药名必填'); g('hmMName').focus(); return; }
    if (!exp) { toast('有效期请选到月份（药盒上印的「有效期至」）'); g('hmMExp').focus(); return; }
    var qtyRaw = g('hmMQty').value.trim();
    var qtyNum = qtyRaw === '' ? null : parseFloat(qtyRaw);
    if (qtyNum != null && isNaN(qtyNum)) qtyNum = null;
    var old = null;
    if (EDIT) { for (var i = 0; i < S.meds.length; i++) if (S.meds[i].id === EDIT) old = S.meds[i]; }
    var obj = {
      id: EDIT || uid('m'), name: name,
      spec: g('hmMSpec').value.trim(),
      barcode: g('hmMBar').value.trim(),
      member: g('hmMMember').value,
      category: g('hmMCat').value,
      prodDate: g('hmMProd').value,
      exp: exp,
      openDate: g('hmMOpen').value,
      openDays: g('hmMOpenDays').value,
      qtyNum: qtyNum,
      qty: qtyNum == null ? (old && old.qty && old.qtyNum == null ? old.qty : '') : '',
      unit: g('hmMUnit').value,
      lowQty: g('hmMLow').value === '' ? '' : +g('hmMLow').value,
      batchNo: g('hmMBatch').value.trim(),
      place: g('hmMPlace').value.trim(),
      note: g('hmMNote').value.trim(),
      logs: old && old.logs ? old.logs : []
    };
    var idx = -1;
    for (var j = 0; j < S.meds.length; j++) if (S.meds[j].id === obj.id) idx = j;
    if (idx >= 0) S.meds[idx] = obj; else S.meds.push(obj);
    if (obj.barcode) S.barcodes[obj.barcode] = obj.name;
    pushCustom(obj.name, obj.spec, obj.unit, obj.category);
    EDIT = null;
    if (cont) {
      NEWDEFAULT = { member: obj.member, category: obj.category, place: obj.place, unit: obj.unit };
      toast('已保存「' + obj.name + '」，接着录下一个');
    } else {
      toast('已保存');
    }
    save(); render();
  }

  /* ---------------- 扫码 ---------------- */
  var scanStream = null, scanTimer = null, scanDetector = null;
  function openScan(cb) {
    var modal = document.getElementById('hmScanModal');
    if (!modal) {
      modal = document.createElement('div');
      modal.id = 'hmScanModal'; modal.className = 'hm-scan';
      modal.innerHTML = '<div class="hm-scan-box"><video id="hmScanVideo" playsinline muted></video>'
        + '<p id="hmScanMsg">把药盒上的条码对准框里</p>'
        + '<div class="hm-scan-manual"><input type="text" inputmode="numeric" id="hmScanInput" placeholder="扫不出来就手填条码数字">'
        + '<button class="hm-btn" id="hmScanOk">用这个</button></div>'
        + '<div class="hm-actions" style="justify-content:center"><button class="hm-btn line" id="hmScanClose">关闭</button></div></div>';
      document.body.appendChild(modal);
      modal.querySelector('#hmScanClose').addEventListener('click', closeScan);
      modal.querySelector('#hmScanOk').addEventListener('click', function () {
        var v = (document.getElementById('hmScanInput').value || '').trim();
        if (!v) { document.getElementById('hmScanInput').focus(); return; }
        closeScan(); cb(v);
      });
    }
    document.getElementById('hmScanInput').value = '';
    modal.className = 'hm-scan show';
    var msg = document.getElementById('hmScanMsg');
    if (!('BarcodeDetector' in window)) {
      msg.innerHTML = '这个浏览器不带网页扫码引擎（iOS Safari、UC/微信内置浏览器常见）。<br>'
        + '<b>最快办法：</b>退出这里，用手机「相机」或微信「扫一扫」扫药盒条码，把数字复制/手填到上面输入框，点「用这个」。';
      return;
    }
    var formats = ['ean_13', 'ean_8', 'code_128', 'code_39', 'qr_code', 'data_matrix', 'upc_a', 'upc_e'];
    var supported = [];
    Promise.resolve(BarcodeDetector.getSupportedFormats ? BarcodeDetector.getSupportedFormats() : formats)
      .then(function (list) {
        supported = formats.filter(function (f) { return !list || list.indexOf(f) >= 0; });
        scanDetector = new BarcodeDetector({ formats: supported.length ? supported : formats });
        return navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' } } });
      })
      .then(function (stream) {
        scanStream = stream;
        var v = document.getElementById('hmScanVideo');
        v.srcObject = stream;
        return v.play();
      })
      .then(function () {
        msg.textContent = '把药盒上的条码对准框里，识别到会自动填进条码框';
        var v = document.getElementById('hmScanVideo');
        var tick = function () {
          if (!scanDetector || !v || v.readyState < 2) { scanTimer = setTimeout(tick, 250); return; }
          scanDetector.detect(v).then(function (codes) {
            if (codes && codes.length) {
              var code = (codes[0].rawValue || '').trim();
              if (code) { closeScan(); cb(code); return; }
            }
            scanTimer = setTimeout(tick, 220);
          }).catch(function () { scanTimer = setTimeout(tick, 400); });
        };
        tick();
      })
      .catch(function (err) {
        msg.innerHTML = '打不开摄像头：' + esc(err.message || err.name) + '<br>直接手填条码数字，点下面「用这个」也可以。';
      });
  }
  function closeScan() {
    if (scanTimer) { clearTimeout(scanTimer); scanTimer = null; }
    if (scanStream) { scanStream.getTracks().forEach(function (t) { t.stop(); }); scanStream = null; }
    scanDetector = null;
    var m = document.getElementById('hmScanModal');
    if (m) m.className = 'hm-scan';
  }

  /* ---------------- 核对页 ---------------- */
  function checkRowHTML(it) {
    it = it || {};
    return '<div class="hm-citem">'
      + '<div class="l1">'
      + '<input type="checkbox" class="ck"' + (it.std || it.val != null ? ' checked' : '') + '>'
      + '<input type="text" class="nmIn" value="' + esc(it.name || '') + '" placeholder="报告上的项目名">'
      + '<input type="text" class="num vIn" value="' + (it.val == null ? '' : fmt(it.val)) + '" placeholder="数值">'
      + '</div>'
      + '<div class="l2">'
      + '<select class="stdIn"><option value="">— 不进趋势 —</option>'
      + IND.map(function (x) {
        return '<option value="' + x.k + '"' + (x.k === it.std ? ' selected' : '') + '>' + x.name + '</option>';
      }).join('') + '</select>'
      + '<input type="text" class="uIn" value="' + esc(it.unit || '') + '" placeholder="单位">'
      + '<span class="rg"><input type="text" class="num loIn" value="' + (it.low == null ? '' : it.low) + '" placeholder="下限">'
      + '<em>–</em><input type="text" class="num hiIn" value="' + (it.high == null ? '' : it.high) + '" placeholder="上限"></span>'
      + '</div></div>';
  }

  function checkHTML(items, meta) {
    var core = items.filter(function (it) { return it.std; }).length;
    var head = items.length
      ? '<div class="hm-hint" style="margin-bottom:10px">识别到 <b>' + items.length + '</b> 行，其中 <b>' + core
        + '</b> 行匹配上核心指标。数值、单位、参考区间都在卡片里，改完勾选着保存；不想入库的取消勾选。</div>'
      : '<div class="hm-hint" style="margin-bottom:10px">手动录入：填好一项点「增加一行」继续。只有选了「对应指标」的才会进趋势。</div>';
    return head
      + '<div class="hm-check" id="hmCheckList">' + (items.length ? items.map(checkRowHTML).join('') : checkRowHTML({})) + '</div>'
      + '<div class="hm-actions"><button class="hm-btn" id="hmCheckSave">确认入库（' + (meta.date || today()) + '）</button>'
      + '<button class="hm-btn line" id="hmCheckAddRow">＋ 增加一行</button>'
      + '<button class="hm-btn line" id="hmCheckCancel">取消</button></div>';
  }

  function showCheck(items, meta) {
    PEND = { items: items, meta: meta };
    var card = document.getElementById('hmCheckCard');
    var box = document.getElementById('hmCheckBox');
    if (!card || !box) { toast('核对页加载失败'); return; }
    card.style.display = '';
    box.innerHTML = checkHTML(items, meta);
    card.scrollIntoView({ block: 'start', behavior: 'smooth' });
    var saveBtn = document.getElementById('hmCheckSave');
    var cancelBtn = document.getElementById('hmCheckCancel');
    saveBtn.addEventListener('click', saveChecked);
    var addBtn = document.getElementById('hmCheckAddRow');
    if (addBtn) addBtn.addEventListener('click', function () {
      var box = document.getElementById('hmCheckList');
      if (box) {
        box.insertAdjacentHTML('beforeend', checkRowHTML({}));
        var items = box.querySelectorAll('.hm-citem');
        if (items.length) items[items.length - 1].scrollIntoView({ block: 'center' });
      }
    });
    cancelBtn.addEventListener('click', function () {
      card.style.display = 'none'; PEND = null;
    });
  }

  function saveChecked() {
    if (!PEND) return;
    var rows = document.querySelectorAll('#hmCheckBox .hm-citem');
    var items = [];
    rows.forEach(function (tr) {
      var ck = tr.querySelector('.ck');
      if (!ck.checked) return;
      var name = tr.querySelector('.nmIn').value.trim();
      var std = tr.querySelector('.stdIn').value;
      var val = parseFloat(tr.querySelector('.vIn').value);
      var unit = tr.querySelector('.uIn').value.trim();
      var lo = tr.querySelector('.loIn').value.trim();
      var hi = tr.querySelector('.hiIn').value.trim();
      if (!name || isNaN(val)) return;
      var conv = std ? convValue(IND_MAP[std], val, unit) : { v: val, unit: unit, ok: true, converted: false };
      items.push({
        name: name, std: std, val: conv.v, unit: conv.unit, unitOk: conv.ok, converted: conv.converted,
        low: lo === '' ? null : parseFloat(lo), high: hi === '' ? null : parseFloat(hi)
      });
    });
    if (!items.length) { toast('没有勾选任何行'); return; }
    var rep = {
      id: uid('r'), member: S.active, date: PEND.meta.date || today(),
      hospital: PEND.meta.hospital || '', items: items, createdAt: new Date().toISOString()
    };
    S.reports.push(rep);
    save();
    document.getElementById('hmCheckCard').style.display = 'none';
    PEND = null;
    toast('已入库 ' + items.length + ' 项');
    render();
  }

  /* ---------------- 导出 ---------------- */
  function download(name, text, mime) {
    var blob = new Blob([text], { type: mime || 'text/plain;charset=utf-8' });
    var a = document.createElement('a');
    a.href = URL.createObjectURL(blob); a.download = name;
    document.body.appendChild(a); a.click();
    setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 800);
  }
  function csvCell(v) {
    var s = String(v == null ? '' : v);
    return /[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
  }
  function exportMed() {
    if (!S.meds.length) { toast('药箱是空的'); return; }
    var rows = [['药名', '规格', '用药人', '分类', '条码', '批号', '有效期至', '开封日期', '开封后可放天数', '实际到期日', '状态', '余量', '单位', '低库存阈值', '存放', '备注', '最近变动']];
    sortedMeds().forEach(function (m) {
      var e = medExpiry(m), st = medState(m), qn = medQtyNum(m);
      var last = (m.logs && m.logs[0]) ? (m.logs[0].t + ' ' + (m.logs[0].d > 0 ? '+' : '') + m.logs[0].d) : '';
      rows.push([m.name, m.spec || '', m.member || '', m.category || '', m.barcode || '', m.batchNo || '',
        m.exp || '', m.openDate || '', m.openDays || '', e.end || '', st.text,
        qn == null ? (m.qty || '') : qn, m.unit || '', m.lowQty || '', m.place || '', m.note || '', last]);
    });
    download('家庭药箱-' + today() + '.csv', '\ufeff' + rows.map(function (r) { return r.map(csvCell).join(','); }).join('\n'), 'text/csv;charset=utf-8');
  }
  function exportCsv() {
    var rows = [['日期', '成员', '来源', '指标', '数值', '单位', '参考下限', '参考上限']];
    reportsOf(S.active).forEach(function (r) {
      (r.items || []).forEach(function (it) {
        if (!it.std) return;
        rows.push([r.date, activeMember().name, r.hospital || '', IND_MAP[it.std] ? IND_MAP[it.std].name : it.std, it.val, it.unit || '', it.low == null ? '' : it.low, it.high == null ? '' : it.high]);
      });
    });
    if (rows.length === 1) { toast('没有可导出的趋势数据'); return; }
    download('体检趋势-' + activeMember().name + '-' + today() + '.csv', rows.map(function (r) { return r.map(csvCell).join(','); }).join('\n'), 'text/csv;charset=utf-8');
  }

  /* ---------------- 事件绑定 ---------------- */
  function bind() {
    var root = document.getElementById('health-app');
    if (!root || root._bound) return;
    root._bound = true;

    root.addEventListener('click', function (e) {
      var t = e.target.closest ? e.target.closest('button, [data-sub], [data-filter], [data-med-edit], [data-med-del], [data-med-open], [data-med-minus], [data-med-plus], [data-med-log], [data-libcat], [data-libitem], [data-libmanage], [data-libdel], [data-rep-view], [data-rep-del]') : null;
      if (!t) return;
      var id;

      if (t.hasAttribute('data-sub')) { SUB = t.getAttribute('data-sub'); render(); document.getElementById('health-app').scrollIntoView({ block: 'start' }); return; }
      if (t.hasAttribute('data-filter')) { FILTER = t.getAttribute('data-filter'); render(); return; }

      if ((id = t.getAttribute('data-libdel'))) {
        var del = customMeds()[+id];
        if (!del) return;
        if (confirm('把「' + del.n + '」从我的常用里删掉？（不影响已录入的药品）')) {
          S.customMeds = customMeds().filter(function (x) { return x !== del; });
          save(); renderLib();
        }
        return;
      }
      if (t.hasAttribute('data-libmanage')) {
        LIB_MANAGE = !LIB_MANAGE; renderLib(); return;
      }
      if ((id = t.getAttribute('data-libcat'))) {
        LIB_SEL = id; LIB_MANAGE = false; renderLib(); return;
      }
      if ((id = t.getAttribute('data-libitem'))) {
        var item = libItems()[+id];
        if (item) applyLib(item);
        return;
      }

      if ((id = t.getAttribute('data-med-edit'))) {
        var med = S.meds.filter(function (m) { return m.id === id; })[0];
        if (!med) return;
        var f = document.getElementById('hmMedForm');
        if (f) f.className = 'hm-form show';
        fillMedForm(med);
        if (f) f.scrollIntoView({ block: 'start', behavior: 'smooth' });
        return;
      }
      if ((id = t.getAttribute('data-med-minus')) || (id = t.getAttribute('data-med-plus'))) {
        var d = t.hasAttribute('data-med-plus') ? 1 : -1;
        var mm = S.meds.filter(function (x) { return x.id === id; })[0];
        if (!mm) return;
        var q = medQtyNum(mm);
        if (q == null) { toast('这盒药还没填数字余量，点「改」填一下才能记取用'); return; }
        var nq = Math.max(0, q + d);
        mm.qtyNum = nq; mm.unit = mm.unit || '片'; mm.qty = '';
        addLog(mm, d, d < 0 ? '取用' : '补货');
        save(); render();
        toast('「' + mm.name + '」余量 ' + fmt(nq) + ' ' + mm.unit);
        return;
      }
      if ((id = t.getAttribute('data-med-log'))) {
        var ml = S.meds.filter(function (x) { return x.id === id; })[0];
        if (ml) showLog(ml);
        return;
      }
      if ((id = t.getAttribute('data-med-open'))) {
        var md = S.meds.filter(function (m) { return m.id === id; })[0];
        if (!md) return;
        var d0 = today();
        md.openDate = d0;
        if (!md.openDays) md.openDays = 30;
        save(); render(); toast('已记为 ' + d0 + ' 开封（默认按 30 天算，可点「改」调整）');
        return;
      }
      if ((id = t.getAttribute('data-med-del'))) {
        var m2 = S.meds.filter(function (m) { return m.id === id; })[0];
        if (!m2) return;
        if (!confirm('删除「' + m2.name + '」？')) return;
        S.meds = S.meds.filter(function (m) { return m.id !== id; });
        save(); render(); return;
      }
      if ((id = t.getAttribute('data-rep-view'))) {
        var rep = S.reports.filter(function (r) { return r.id === id; })[0];
        if (!rep) return;
        var list = (rep.items || []).map(function (it) { return esc(it.name) + '：' + fmt(it.val) + ' ' + esc(it.unit || '') + (it.low != null ? '（' + it.low + '–' + (it.high == null ? '' : it.high) + '）' : ''); }).join('\n');
        alert(rep.date + '　' + (rep.hospital || '') + '\n\n' + list);
        return;
      }
      if ((id = t.getAttribute('data-rep-del'))) {
        if (!confirm('删除这份报告？趋势会跟着变。')) return;
        S.reports = S.reports.filter(function (r) { return r.id !== id; });
        save(); render(); return;
      }

      switch (t.id) {
        case 'hmAddMed': openForm(null); break;
        case 'hmMSaveNext': saveMed(true); break;
        case 'hmMCancel':
          EDIT = null; document.getElementById('hmMedForm').className = 'hm-form'; break;
        case 'hmMScan':
          openScan(function (code) {
            document.getElementById('hmMBar').value = code;
            var known = S.barcodes[code];
            if (known && !document.getElementById('hmMName').value) document.getElementById('hmMName').value = known;
            toast(known ? '已带出：' + known : '已填入条码，药名请手填');
          });
          break;
        case 'hmMSave': saveMed(false); break;
        case 'hmExportMed': exportMed(); break;
        case 'hmExportCsv': exportCsv(); break;
        case 'hmPrint': window.print(); break;
        case 'hmParseBtn': doParse(); break;
        case 'hmManualBtn': showCheck([], { date: document.getElementById('hmRepDate').value || today(), hospital: document.getElementById('hmRepHosp').value.trim() }); break;
        case 'hmAddMember': {
          var nm = prompt('新成员名字（如：妈妈）');
          if (!nm) return;
          S.members.push({ id: uid('pm'), name: nm.trim(), sex: '', age: '' });
          S.active = S.members[S.members.length - 1].id;
          save(); render(); break;
        }
        case 'hmSyncMembers': syncMembersFromChronic(); save(); render(); toast('已同步慢病档案里的成员'); break;
      }
    });

    root.addEventListener('change', function (e) {
      if (e.target.id === 'hmMember') { S.active = e.target.value; save(); render(); return; }
      if (e.target.id === 'hmFMem') { FMEM = e.target.value; render(); return; }
      if (e.target.id === 'hmFCat') { FCAT = e.target.value; render(); return; }
      if (e.target.id === 'hmMExp' || e.target.id === 'hmMProd' || e.target.id === 'hmMOpen' || e.target.id === 'hmMOpenDays') updateMedCalc();
    });
    root.addEventListener('input', function (e) {
      if (e.target.id === 'hmMExp' || e.target.id === 'hmMProd' || e.target.id === 'hmMOpen' || e.target.id === 'hmMOpenDays') updateMedCalc();
    });
  }

  function doParse() {
    var dateEl = document.getElementById('hmRepDate');
    var hospEl = document.getElementById('hmRepHosp');
    var meta = { date: (dateEl && dateEl.value) || today(), hospital: (hospEl && hospEl.value || '').trim() };
    var fileEl = document.getElementById('hmRepFile');
    var textEl = document.getElementById('hmRepText');
    var file = fileEl && fileEl.files && fileEl.files[0];

    if (file) {
      toast('正在解析 PDF…');
      pdfToLines(file).then(function (res) {
        if (res.chars < 80) {
          toast('这份 PDF 没有文字层（扫描或拍照转的），读不出文字');
          alert('这份 PDF 里没有可选中的文字，通常是扫描件或图片转的，自动识别不可靠。\n\n'
            + '建议：① 换医院系统导出的原始 PDF；② 打开 PDF 全选复制文字粘贴进来；③ 点「手动录入」。');
          return;
        }
        var items = parseText(res.lines.join('\n'));
        if (!items.length) { toast('没解析出指标行'); alert('没识别到指标行。可能版式比较特殊，建议用「把报告文字粘贴进来」或手动录入。'); return; }
        showCheck(items, meta);
        toast('解析完成，请核对');
      }).catch(function (err) {
        toast('解析失败：' + (err.message || err));
      });
      return;
    }
    if (textEl && textEl.value.trim()) {
      var items2 = parseText(textEl.value);
      if (!items2.length) { alert('粘贴的文本里没识别到指标行，检查一下是不是复制到了表格内容。'); return; }
      showCheck(items2, meta);
      toast('解析完成，请核对');
      return;
    }
    toast('先选一个 PDF，或把报告文字粘贴进来');
  }

  /* ---------------- 初始化 ---------------- */
  function init() {
    if (!document.getElementById('health-app')) return;   // 该 tab 不存在时不动
    if (window.__healthInited) return;
    window.__healthInited = true;
    load();
    syncMembersFromChronic();
    if (!S.reports.length && !S.meds.length) { /* 空态正常渲染 */ }
    render();
    console.log('[health] ' + V + ' loaded, meds:', S.meds.length, 'reports:', S.reports.length);
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();

  // 供自检/调试使用
  window.__health = {
    ver: V, parseText: parseText, parseOneLine: parseOneLine, matchInd: matchInd,
    convValue: convValue, render: render, pdfToLines: pdfToLines, state: function () { return S; },
    seed: function () {
      S.meds = [
        { id: 'dm1', name: '氨氯地平片', spec: '5mg × 7 片', barcode: '6901234567890', member: '爸爸', category: '慢病', prodDate: '2025-03-01', exp: '2027-02', openDate: '', openDays: '', qtyNum: 21, unit: '片', lowQty: 7, place: '客厅药箱', note: '每天早上一片', logs: [] },
        { id: 'dm2', name: '布洛芬混悬液', spec: '100ml · 混悬液', barcode: '', member: '孩子', category: '内服', prodDate: '2024-06-01', exp: '2027-02', openDate: '2026-10-20', openDays: 30, qtyNum: 0.5, unit: '瓶', lowQty: 0, place: '冰箱冷藏', note: '发烧 38.5 以上用', logs: [] },
        { id: 'dm3', name: '左氧氟沙星滴眼液', spec: '5ml · 眼药水', barcode: '', member: '妈妈', category: '外用', prodDate: '2024-01-01', exp: '2026-12', openDate: '2026-11-05', openDays: 28, qtyNum: 1, unit: '支', lowQty: 0, place: '客厅药箱', note: '', logs: [] }
      ];
      S.barcodes = { '6901234567890': '氨氯地平片' };
      S.reports = [
        { id: 'dr1', member: S.active, date: '2024-05-12', hospital: '广西区人民医院体检中心', items: [
          { name: '总胆固醇', std: 'TC', val: 5.42, unit: 'mmol/L', low: 3.1, high: 5.2 },
          { name: '甘油三酯', std: 'TG', val: 2.31, unit: 'mmol/L', low: 0.4, high: 1.7 },
          { name: '高密度脂蛋白胆固醇', std: 'HDL', val: 1.12, unit: 'mmol/L', low: 1.0, high: 1.55 },
          { name: '低密度脂蛋白胆固醇', std: 'LDL', val: 3.41, unit: 'mmol/L', low: 0, high: 3.4 },
          { name: '空腹血糖', std: 'GLU', val: 5.6, unit: 'mmol/L', low: 3.9, high: 6.1 },
          { name: '尿酸', std: 'UA', val: 452, unit: 'μmol/L', low: 208, high: 428 }
        ] },
        { id: 'dr2', member: S.active, date: '2025-06-03', hospital: '广西区人民医院体检中心', items: [
          { name: '总胆固醇', std: 'TC', val: 5.88, unit: 'mmol/L', low: 3.1, high: 5.2 },
          { name: '甘油三酯', std: 'TG', val: 2.66, unit: 'mmol/L', low: 0.4, high: 1.7 },
          { name: '高密度脂蛋白胆固醇', std: 'HDL', val: 1.05, unit: 'mmol/L', low: 1.0, high: 1.55 },
          { name: '低密度脂蛋白胆固醇', std: 'LDL', val: 3.72, unit: 'mmol/L', low: 0, high: 3.4 },
          { name: '空腹血糖', std: 'GLU', val: 6.0, unit: 'mmol/L', low: 3.9, high: 6.1 },
          { name: '尿酸', std: 'UA', val: 486, unit: 'μmol/L', low: 208, high: 428 },
          { name: '谷丙转氨酶', std: 'ALT', val: 46, unit: 'U/L', low: 9, high: 50 }
        ] },
        { id: 'dr3', member: S.active, date: '2026-06-20', hospital: '广西区人民医院体检中心', items: [
          { name: '总胆固醇', std: 'TC', val: 6.12, unit: 'mmol/L', low: 3.1, high: 5.2 },
          { name: '甘油三酯', std: 'TG', val: 2.94, unit: 'mmol/L', low: 0.4, high: 1.7 },
          { name: '高密度脂蛋白胆固醇', std: 'HDL', val: 1.02, unit: 'mmol/L', low: 1.0, high: 1.55 },
          { name: '低密度脂蛋白胆固醇', std: 'LDL', val: 3.95, unit: 'mmol/L', low: 0, high: 3.4 },
          { name: '空腹血糖', std: 'GLU', val: 6.4, unit: 'mmol/L', low: 3.9, high: 6.1 },
          { name: '尿酸', std: 'UA', val: 512, unit: 'μmol/L', low: 208, high: 428 },
          { name: '谷丙转氨酶', std: 'ALT', val: 58, unit: 'U/L', low: 9, high: 50 },
          { name: '血红蛋白', std: 'HGB', val: 148, unit: 'g/L', low: 130, high: 175 },
          { name: '血小板计数', std: 'PLT', val: 212, unit: '×10⁹/L', low: 125, high: 350 }
        ] }
      ];
      save(); render();
    }
  };
})();
