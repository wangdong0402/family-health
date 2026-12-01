/* 慢病管理（高血压 / 糖尿病 + 计算器 + 随访清单 + 日历提醒）
   全部本地计算与 localStorage 存储，不依赖任何外部接口。 */
(function () {
  'use strict';

  var KEY = 'fh-chronic-v1';
  var app = null;

  /* ---------------- 数据层 ---------------- */
  function uid() { return 'r' + Date.now() + Math.floor(Math.random() * 999); }

  function defaultState() {
    return {
      active: 'p1',
      profiles: [{
        id: 'p1', name: '我', sex: 'm', age: 45, height: 170, weight: 70,
        dm: false, ckd: false, cvd: false, smoker: false, follow: {}
      }],
      records: []
    };
  }

  var S = null;
  var EDIT = null; // {id, kind:'bp'|'glu'} 正在修改的记录
  var SHOWALL = false;
  var CH_VER = 'v3.0';

  function load() {
    try {
      var raw = localStorage.getItem(KEY);
      S = raw ? JSON.parse(raw) : defaultState();
    } catch (e) { S = defaultState(); }
    if (!S.profiles || !S.profiles.length) S = defaultState();
    if (!S.records) S.records = [];
    return S;
  }

  function save() {
    try { localStorage.setItem(KEY, JSON.stringify(S)); } catch (e) {}
  }

  function P() {
    for (var i = 0; i < S.profiles.length; i++) if (S.profiles[i].id === S.active) return S.profiles[i];
    return S.profiles[0];
  }

  function recs() {
    var pid = P().id;
    return S.records.filter(function (r) { return r.pid === pid; })
      .sort(function (a, b) { return a.date < b.date ? -1 : 1; });
  }

  /* ---------------- 工具 ---------------- */
  function n(v) { var x = parseFloat(v); return isFinite(x) ? x : null; }
  function f1(x) { return (Math.round(x * 10) / 10).toString(); }
  function today() {
    var d = new Date();
    return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
  }
  function pad(x) { return x < 10 ? '0' + x : '' + x; }
  function daysBetween(a, b) {
    var x = new Date(a + 'T00:00:00'), y = new Date(b + 'T00:00:00');
    return Math.round((y - x) / 86400000);
  }
  function daysAgo(days) {
    var d = new Date(); d.setDate(d.getDate() - days);
    return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
  }
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  /* ---------------- 年龄段分层 ---------------- */
  // 成人 / 老年 / 儿童的口径完全不同：儿童判定要百分位表，本模块只记录不判定
  function ageGroup(p) {
    var a = p && p.age ? p.age : 0;
    if (a < 18) return 'child';
    if (a >= 80) return 'oldest';
    if (a >= 65) return 'older';
    return 'adult';
  }
  function isChild(p) { return ageGroup(p) === 'child'; }
  function ageTag(p) {
    var g = ageGroup(p);
    return g === 'child' ? '儿童 / 青少年 &lt;18 岁'
      : g === 'oldest' ? '高龄 ≥80 岁'
      : g === 'older' ? '老年 65–79 岁' : '成人 18–64 岁';
  }

  /* ---------------- 医学规则（来源见页面底部说明） ---------------- */
  // 诊室血压分级（中国高血压防治指南 2024 切点）
  function bpGrade(sbp, dbp) {
    if (sbp == null && dbp == null) return null;
    if (isChild(P())) return { grade: -9, na: true, label: '儿童血压不按成人切点判读', sys: sbp, dia: dbp };
    var s = sbp == null ? 0 : sbp, d = dbp == null ? 0 : dbp;
    var g, label;
    if (s >= 180 || d >= 110) { g = 3; label = '3 级高血压（重度）'; }
    else if (s >= 160 || d >= 100) { g = 2; label = '2 级高血压（中度）'; }
    else if (s >= 140 || d >= 90) { g = 1; label = '1 级高血压（轻度）'; }
    else if (s >= 120 || d >= 80) { g = 0; label = '正常高值'; }
    else { g = -1; label = '正常血压'; }
    return { grade: g, label: label, sys: s || null, dia: d || null };
  }

  // 血压目标值：按年龄与合并症分层
  function bpTarget(p) {
    if (isChild(p)) return { na: true, sys: null, dia: null, note: '18 岁以下按年龄＋性别＋身高百分位判读（中国儿童青少年高血压防治指南），成人 140/90 与家庭 135/85 切点都不适用；本模块不判定，只用来自家趋势' };
    if (p.age >= 80) return { sys: 150, dia: 90, note: '高龄（≥80 岁）初始目标 <150/90，能耐受可降至 <140/90' };
    if (p.dm || p.ckd || p.cvd) return { sys: 130, dia: 80, note: '合并糖尿病 / 慢性肾病 / 心血管病：目标 <130/80（能耐受者）' };
    return { sys: 140, dia: 90, note: '一般成年人目标 <140/90' };
  }

  function bmi(h, w) {
    if (!h || !w) return null;
    var m = h / 100;
    return w / (m * m);
  }
  function bmiLabel(v) {
    if (v == null) return '';
    if (v < 18.5) return '偏低';
    if (v < 24) return '正常';
    if (v < 28) return '超重';
    return '肥胖';
  }
  function waistLabel(sex, cm) {
    if (cm == null) return '';
    var cut = sex === 'f' ? 85 : 90;
    return cm >= cut ? '腹型肥胖（≥' + cut + 'cm）' : '未达腹型肥胖切点（<' + cut + 'cm）';
  }

  // CKD-EPI 2021（肌酐，不含种族项）
  function egfr(scrUmol, age, sex) {
    if (!scrUmol || !age) return null;
    var scr = scrUmol / 88.4; // mg/dL
    var female = sex === 'f';
    var k = female ? 0.7 : 0.9, a = female ? -0.241 : -0.302;
    var e = 142 * Math.pow(Math.min(scr / k, 1), a) * Math.pow(Math.max(scr / k, 1), -1.2)
      * Math.pow(0.9938, age) * (female ? 1.012 : 1);
    return e;
  }
  function egfrStage(e) {
    if (e == null) return '';
    if (e >= 90) return 'G1（正常或偏高，需结合尿检）';
    if (e >= 60) return 'G2（轻度下降）';
    if (e >= 45) return 'G3a（轻中度下降）';
    if (e >= 30) return 'G3b（中重度下降）';
    if (e >= 15) return 'G4（重度下降）';
    return 'G5（肾衰竭期）';
  }

  // HbA1c ↔ 平均血糖（ADAG 关系式）
  function a1cToEag(a) { return 28.7 * a - 46.7; }               // mg/dL
  function eagToA1c(mgdl) { return (mgdl + 46.7) / 28.7; }

  // 心血管危险因素盘点（计数式，非 China-PAR 模型，仅作提醒）
  function riskCount(p, extra) {
    var c = 0, list = [];
    if ((p.sex === 'm' && p.age >= 45) || (p.sex === 'f' && p.age >= 55)) { c++; list.push('年龄（男≥45 / 女≥55）'); }
    if (p.smoker) { c++; list.push('吸烟'); }
    if (extra.bmi != null && extra.bmi >= 28) { c++; list.push('肥胖（BMI≥28）'); }
    if (extra.bpHi) { c++; list.push('血压升高'); }
    if (p.dm) { c++; list.push('糖尿病'); }
    if (extra.lipid) { c++; list.push('血脂异常'); }
    if (extra.family) { c++; list.push('早发心血管病家族史'); }
    return { count: c, list: list };
  }

  /* ---------------- 统计 ---------------- */
  function bpStats(days) {
    var t = bpTarget(P()), since = daysAgo(days), rs = recs().filter(function (r) {
      return r.date >= since && (r.sbp != null || r.dbp != null);
    });
    if (!rs.length) return null;
    var ss = 0, dd = 0, ok = 0, cnt = 0;
    rs.forEach(function (r) {
      if (r.sbp != null && r.dbp != null) {
        ss += r.sbp; dd += r.dbp; cnt++;
        if (r.sbp < t.sys && r.dbp < t.dia) ok++;
      }
    });
    if (!cnt) return null;
    return {
      n: cnt, sys: ss / cnt, dia: dd / cnt,
      rate: t.na ? null : Math.round(ok / cnt * 100)
    };
  }

  function gluStats(days) {
    var since = daysAgo(days), rs = recs().filter(function (r) {
      return r.date >= since && (r.fpg != null || r.ppg != null || r.hba1c != null);
    });
    if (!rs.length) return null;
    var f = [], pp = [], a1 = [];
    rs.forEach(function (r) {
      if (r.fpg != null) f.push(r.fpg);
      if (r.ppg != null) pp.push(r.ppg);
      if (r.hba1c != null) a1.push(r.hba1c);
    });
    function avg(a) { return a.length ? a.reduce(function (x, y) { return x + y; }, 0) / a.length : null; }
    return { n: rs.length, fpg: avg(f), ppg: avg(pp), a1c: a1.length ? a1[a1.length - 1] : null };
  }

  /* ---------------- 图表 ---------------- */
  function chartBP() {
    var t = bpTarget(P());
    var rs = recs().filter(function (r) { return r.sbp != null && r.dbp != null; }).slice(-8);
    if (rs.length < 2) return '<div class="ch-empty">再记 1 次完整血压（收缩压 + 舒张压）就能看到趋势线，至少需要 2 次</div>';
    var W = 340, H = 190, pl = 36, pr = 18, pt = 20, pb = 30;
    var vals = rs.reduce(function (a, r) { return a.concat([r.sbp, r.dbp]); }, []);
    if (!t.na) vals = vals.concat([t.sys, t.dia]);
    var lo = Math.max(30, Math.floor((Math.min.apply(null, vals) - 6) / 10) * 10);
    var hi = Math.min(220, Math.ceil((Math.max.apply(null, vals) + 6) / 10) * 10);
    function x(i) { return pl + i * (W - pl - pr) / (rs.length - 1); }
    function y(v) { return H - pb - (v - lo) / (hi - lo) * (H - pt - pb); }
    var svg = '<svg viewBox="0 0 ' + W + ' ' + H + '" width="100%" height="' + H + '" role="img" aria-label="近期血压趋势">';
    // 横向网格 + 刻度
    [lo, (lo + hi) / 2, hi].forEach(function (v) {
      svg += '<line x1="' + pl + '" y1="' + y(v) + '" x2="' + (W - pr) + '" y2="' + y(v) + '" stroke="#eceff3" stroke-width="1"/>'
        + '<text x="' + (pl - 4) + '" y="' + (y(v) + 3) + '" font-size="9" fill="#a9b1bb" text-anchor="end">' + Math.round(v) + '</text>';
    });
    // 目标线（儿童无成人目标值，不画）
    if (!t.na) {
      svg += '<line x1="' + pl + '" y1="' + y(t.sys) + '" x2="' + (W - pr) + '" y2="' + y(t.sys) + '" stroke="#8ec5a4" stroke-width="1" stroke-dasharray="4 3"/>'
        + '<line x1="' + pl + '" y1="' + y(t.dia) + '" x2="' + (W - pr) + '" y2="' + y(t.dia) + '" stroke="#8ec5a4" stroke-width="1" stroke-dasharray="4 3"/>';
    }
    // 折线
    var sP = [], dP = [];
    rs.forEach(function (r, i) {
      sP.push(x(i) + ',' + y(r.sbp));
      dP.push(x(i) + ',' + y(r.dbp));
    });
    svg += '<polyline points="' + sP.join(' ') + '" fill="none" stroke="#c0392b" stroke-width="2"/>'
      + '<polyline points="' + dP.join(' ') + '" fill="none" stroke="#2b6cb0" stroke-width="2"/>';
    // 点 + 数值 + 日期
    rs.forEach(function (r, i) {
      var xi = x(i);
      svg += '<circle cx="' + xi + '" cy="' + y(r.sbp) + '" r="2.8" fill="#c0392b"/>'
        + '<text x="' + xi + '" y="' + (y(r.sbp) - 7) + '" font-size="9.5" font-weight="600" fill="#c0392b" text-anchor="middle">' + r.sbp + '</text>'
        + '<circle cx="' + xi + '" cy="' + y(r.dbp) + '" r="2.8" fill="#2b6cb0"/>'
        + '<text x="' + xi + '" y="' + (y(r.dbp) + 14) + '" font-size="9.5" font-weight="600" fill="#2b6cb0" text-anchor="middle">' + r.dbp + '</text>'
        + '<text x="' + xi + '" y="' + (H - 8) + '" font-size="8.5" fill="#a9b1bb" text-anchor="middle">' + r.date.slice(5) + '</text>';
    });
    svg += '</svg>';
    return '<div class="ch-chart">' + svg
      + '<div class="ch-legend"><i style="background:#c0392b"></i>收缩压 <i style="background:#2b6cb0"></i>舒张压 '
      + (t.na ? '<span>儿童不设成人目标线</span>' : '<i class="ln-dash"></i>目标 ' + t.sys + '/' + t.dia)
      + ' · 最近 ' + rs.length + ' 次</div></div>';
  }

  function chartGlu() {
    var rs = recs().filter(function (r) {
      return (r.fpg != null || r.ppg != null) && r.date;
    }).slice(-8);
    if (rs.length < 2) return '<div class="ch-empty">再记 1 次血糖就能看到趋势线（至少 2 次）</div>';
    var W = 340, H = 180, pl = 36, pr = 18, pt = 18, pb = 30;
    var vals = rs.reduce(function (a, r) {
      if (r.fpg != null) a.push(r.fpg);
      if (r.ppg != null) a.push(r.ppg);
      return a;
    }, []).concat([7.0, 10.0]);
    var lo = Math.max(2, Math.floor(Math.min.apply(null, vals) - 0.6));
    var hi = Math.min(20, Math.ceil(Math.max.apply(null, vals) + 0.6));
    function x(i) { return pl + i * (W - pl - pr) / (rs.length - 1); }
    function y(v) { return H - pb - (v - lo) / (hi - lo) * (H - pt - pb); }
    var svg = '<svg viewBox="0 0 ' + W + ' ' + H + '" width="100%" height="' + H + '" role="img" aria-label="近期血糖趋势">';
    [lo, (lo + hi) / 2, hi].forEach(function (v) {
      svg += '<line x1="' + pl + '" y1="' + y(v) + '" x2="' + (W - pr) + '" y2="' + y(v) + '" stroke="#eceff3" stroke-width="1"/>'
        + '<text x="' + (pl - 4) + '" y="' + (y(v) + 3) + '" font-size="9" fill="#a9b1bb" text-anchor="end">' + v.toFixed(1) + '</text>';
    });
    svg += '<line x1="' + pl + '" y1="' + y(7) + '" x2="' + (W - pr) + '" y2="' + y(7) + '" stroke="#8ec5a4" stroke-width="1" stroke-dasharray="4 3"/>'
      + '<line x1="' + pl + '" y1="' + y(10) + '" x2="' + (W - pr) + '" y2="' + y(10) + '" stroke="#e0b98a" stroke-width="1" stroke-dasharray="4 3"/>'
;
    ['fpg', 'ppg'].forEach(function (k, si) {
      var color = si === 0 ? '#2b6cb0' : '#c9761b';
      var pts = [], has = false;
      rs.forEach(function (r, i) {
        if (r[k] != null) { pts.push(x(i) + ',' + y(r[k])); has = true; }
      });
      if (!has) return;
      svg += '<polyline points="' + pts.join(' ') + '" fill="none" stroke="' + color + '" stroke-width="2"/>';
      rs.forEach(function (r, i) {
        if (r[k] == null) return;
        var dy = si === 0 ? -7 : 13;
        svg += '<circle cx="' + x(i) + '" cy="' + y(r[k]) + '" r="2.8" fill="' + color + '"/>'
          + '<text x="' + x(i) + '" y="' + (y(r[k]) + dy) + '" font-size="9.5" font-weight="600" fill="' + color + '" text-anchor="middle">' + f1(r[k]) + '</text>';
      });
    });
    rs.forEach(function (r, i) {
      svg += '<text x="' + x(i) + '" y="' + (H - 8) + '" font-size="8.5" fill="#a9b1bb" text-anchor="middle">' + r.date.slice(5) + '</text>';
    });
    svg += '</svg>';
    return '<div class="ch-chart">' + svg
      + '<div class="ch-legend"><i style="background:#2b6cb0"></i>空腹 <i style="background:#c9761b"></i>餐后 2h '
      + '<i class="ln-dash"></i>目标 空腹 7.0 / 餐后 10.0 · 最近 ' + rs.length + ' 次</div></div>';
  }

  function recentBP() {
    var t = bpTarget(P());
    var rs = recs().filter(function (r) { return r.sbp != null || r.dbp != null || r.waist != null; }).slice(-5).reverse();
    if (!rs.length) return '';
    return '<div class="ch-sub">最近 5 次（可点「改」「删」）</div>'
      + '<table class="ch-mini"><thead><tr><th>日期</th><th>血压</th><th>腰围</th><th>目标</th><th>判断</th><th class="ops">操作</th></tr></thead><tbody>'
      + rs.map(function (r) {
        var hasBP = r.sbp != null && r.dbp != null;
        var ok = hasBP && r.sbp < t.sys && r.dbp < t.dia;
        return '<tr><td>' + r.date.slice(5) + '</td><td>' + (hasBP ? r.sbp + '/' + r.dbp : '—') + '</td>'
          + '<td class="' + (r.waist != null && r.waist >= (P().sex === 'f' ? 85 : 90) ? 'warn' : '') + '">' + (r.waist != null ? f1(r.waist) : '—') + '</td>'
          + '<td>&lt;' + t.sys + '/' + t.dia + '</td>'
          + '<td class="' + (hasBP ? (ok ? 'ok' : 'warn') : '') + '">' + (hasBP ? (ok ? '达标' : '超标') : '—') + '</td>'
          + '<td class="ops">' + rowOps(r.id) + '</td></tr>';
      }).join('') + '</tbody></table>'
      + '<div style="text-align:right"><button class="ch-tiny" data-act="allRecs">查看全部记录 / 批量管理 ›</button></div>';
  }

  function recentGlu() {
    var rs = recs().filter(function (r) { return r.fpg != null || r.ppg != null || r.hba1c != null; }).slice(-5).reverse();
    if (!rs.length) return '';
    return '<div class="ch-sub">最近 5 次血糖记录（可点「改」「删」）</div>'
      + '<table class="ch-mini"><thead><tr><th>日期</th><th>空腹</th><th>餐后2h</th><th>HbA1c</th><th class="ops">操作</th></tr></thead><tbody>'
      + rs.map(function (r) {
        return '<tr><td>' + r.date.slice(5) + '</td>'
          + '<td class="' + (r.fpg != null && r.fpg > 7.0 ? 'warn' : '') + '">' + (r.fpg != null ? f1(r.fpg) : '—') + '</td>'
          + '<td class="' + (r.ppg != null && r.ppg > 10.0 ? 'warn' : '') + '">' + (r.ppg != null ? f1(r.ppg) : '—') + '</td>'
          + '<td class="' + (r.hba1c != null && r.hba1c > 7.0 ? 'warn' : '') + '">' + (r.hba1c != null ? r.hba1c.toFixed(1) : '—') + '</td>'
          + '<td class="ops">' + rowOps(r.id) + '</td></tr>';
      }).join('') + '</tbody></table>'
      + '<div style="text-align:right"><button class="ch-tiny" data-act="allRecs">查看全部记录 / 批量管理 ›</button></div>';
  }

  function rowOps(id) {
    return '<button class="ch-tiny" data-edit="' + id + '">改</button>'
      + '<button class="ch-tiny del" data-del="' + id + '">删</button>';
  }

  function allRecords() {
    var rs = recs().slice().reverse();
    if (!rs.length) return '<div class="ch-empty">还没有任何记录</div>';
    var t = bpTarget(P());
    var rows = rs.map(function (r) {
      var hasBP = r.sbp != null || r.dbp != null;
      return '<tr><td>' + r.date + '</td>'
        + '<td>' + (hasBP ? r.sbp + '/' + r.dbp : '—') + '</td>'
        + '<td>' + (r.fpg != null ? f1(r.fpg) : '—') + '</td>'
        + '<td>' + (r.ppg != null ? f1(r.ppg) : '—') + '</td>'
        + '<td>' + (r.hba1c != null ? r.hba1c.toFixed(1) : '—') + '</td>'
        + '<td>' + (r.weight != null ? f1(r.weight) : '—') + '</td>'
        + '<td>' + (r.waist != null ? f1(r.waist) : '—') + '</td>'
        + '<td class="ops">' + rowOps(r.id) + '</td></tr>';
    }).join('');
    return '<div class="ch-card" id="ch-allrecs"><h3>全部记录 <span class="ch-badge">共 ' + rs.length + ' 条</span></h3>'
      + '<div class="ch-target">点「改」把这条载入上方表单修改，点「删」删除该条；删除后均值与达标率会立即重算。</div>'
      + '<div class="ch-scroll"><table class="ch-mini"><thead><tr><th>日期</th><th>血压</th><th>空腹</th><th>餐后2h</th><th>HbA1c</th><th>体重</th><th>腰围</th><th class="ops">操作</th></tr></thead><tbody>'
      + rows + '</tbody></table></div></div>';
  }

  /* ---------------- 随访清单 ---------------- */
  var FOLLOW_BP = [
    { k: 'bp3m', label: '体重 / 腰围 / 静息心率', days: 90 },
    { k: 'lab6m', label: '血脂四项 + 肌酐 / 血钾', days: 180 },
    { k: 'uacr', label: '尿微量白蛋白 / 肌酐比', days: 365 },
    { k: 'fundus', label: '眼底检查', days: 365 },
    { k: 'ecg', label: '心电图（必要时超声心动）', days: 365 }
  ];
  var FOLLOW_DM = [
    { k: 'hba1c', label: 'HbA1c', days: 90 },
    { k: 'foot', label: '足部检查（感觉 / 血供）', days: 365 },
    { k: 'uacr_dm', label: '尿微量白蛋白 / 肌酐比', days: 365 },
    { k: 'fundus_dm', label: '眼底检查', days: 365 },
    { k: 'lip_renal', label: '血脂 + 肾功能', days: 365 }
  ];

  function followHTML(items) {
    var p = P();
    return '<div class="ch-sub">随访清单（填上次完成日期，自动算下次）</div><ul class="ch-list">'
      + items.map(function (it) {
        var last = p.follow && p.follow[it.k] ? p.follow[it.k] : '';
        var due = '', cls = 'due';
        if (last) {
          var next = daysBetween(last, today()) >= 0 ? it.days - daysBetween(last, today()) : it.days;
          if (next < 0) { due = '已逾期 ' + (-next) + ' 天'; cls = 'due bad'; }
          else if (next <= 14) { due = '还剩 ' + next + ' 天'; cls = 'due warn'; }
          else due = '还剩 ' + next + ' 天';
        } else due = '未记录';
        return '<li><span>' + esc(it.label) + '</span>'
          + '<span style="display:flex;align-items:center;gap:8px">'
          + '<span class="' + cls + '">' + due + '</span>'
          + '<input type="date" data-follow="' + it.k + '" value="' + esc(last) + '">'
          + '</span></li>';
      }).join('')
      + '</ul>';
  }

  /* ---------------- 日历提醒（.ics） ---------------- */
  function icsDate(d, hhmm) {
    // 浮动本地时间，避免各客户端时区换算差异
    return d.getFullYear() + pad(d.getMonth() + 1) + pad(d.getDate()) + 'T' + hhmm + '00';
  }
  function utcStamp() {
    var d = new Date();
    return d.getUTCFullYear() + pad(d.getUTCMonth() + 1) + pad(d.getUTCDate()) + 'T'
      + pad(d.getUTCHours()) + pad(d.getUTCMinutes()) + pad(d.getUTCSeconds()) + 'Z';
  }
  function buildICS(events, calName) {
    var lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//family-health//chronic//CN', 'CALSCALE:GREGORIAN',
      'X-WR-CALNAME:' + calName];
    events.forEach(function (e) {
      lines.push('BEGIN:VEVENT');
      lines.push('UID:' + e.uid + '@family-health');
      lines.push('DTSTAMP:' + utcStamp());
      lines.push('DTSTART:' + e.start);
      if (e.rrule) lines.push('RRULE:' + e.rrule);
      if (e.duration) lines.push('DURATION:' + e.duration);
      lines.push('SUMMARY:' + e.title);
      if (e.desc) lines.push('DESCRIPTION:' + e.desc);
      lines.push('BEGIN:VALARM', 'TRIGGER:-PT10M', 'ACTION:DISPLAY', 'DESCRIPTION:' + e.title, 'END:VALARM');
      lines.push('END:VEVENT');
    });
    lines.push('END:VCALENDAR');
    return lines.join('\r\n');
  }
  function download(name, text, mime) {
    var blob = new Blob([text], { type: mime || 'text/plain;charset=utf-8' });
    var a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = name;
    document.body.appendChild(a); a.click();
    setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 800);
  }

  /* ---------------- 渲染 ---------------- */
  function headHTML() {
    return '<div class="ch-head">'
      + '<div class="ch-pair"><label>成员</label><select data-act="profile">' + S.profiles.map(function (p) {
        return '<option value="' + p.id + '"' + (p.id === S.active ? ' selected' : '') + '>' + esc(p.name) + '</option>';
      }).join('') + '</select></div>'
      + '<button class="ch-btn ghost" data-act="addProfile">+ 成员</button>'
      + '<div class="ch-pair"><label>性别</label><select data-act="sex"><option value="m"' + (P().sex === 'm' ? ' selected' : '') + '>男</option><option value="f"' + (P().sex === 'f' ? ' selected' : '') + '>女</option></select></div>'
      + '<div class="ch-pair"><label>年龄</label><input class="ch-num" type="number" min="1" max="110" data-act="age" value="' + P().age + '"></div>'
      + '<div class="ch-pair"><label>身高 cm</label><input class="ch-num" type="number" data-act="height" value="' + P().height + '"></div>'
      + '<div class="ch-pair"><label>体重 kg</label><input class="ch-num" type="number" data-act="weight" value="' + P().weight + '"></div>'
      + '<span class="ch-ageTag">' + ageTag(P()) + '</span>'
      + '</div>';
  }

  // 备份提醒：记录≥10 条且 30 天未导出时提示
  function backupBanner() {
    var n = recs().length;
    if (n < 10) return '';
    var last = S.lastExport || '';
    var age = last ? daysBetween(last, today()) : null; // 距上次导出天数（正数）
    if (age != null && age < 30) {
      return '<div class="ch-backup ok">已备份：' + (age === 0 ? '今天刚导出过' : '上次导出 ' + age + ' 天前') + '（共 ' + n + ' 条记录）。</div>';
    }
    var txt = age == null ? '还没有导出过备份' : '已 ' + age + ' 天没有导出备份';
    return '<div class="ch-backup"><b>该备份了：</b>' + txt + '，当前共 ' + n + ' 条记录。'
      + '手机清理软件、清浏览器"网站数据"都会让记录消失，导出一次最稳。'
      + '<button class="ch-tiny" data-act="exportJson">立即导出</button></div>';
  }

  // 筛查清单：儿童 / 成人 / 老年三套
  function screeningList(p, g) {
    var scr = [];
    if (g === 'child') {
      scr.push('生长发育：每年测身高体重并画生长曲线（对照 WS/T 423-2022 参考值）');
      scr.push('视力：学龄期每半年–1 年查一次，6 岁起可建立屈光档案');
      scr.push('口腔：每半年检查；六龄齿萌出后做窝沟封闭');
      scr.push('血压：3 岁起每次儿保体检都测（儿童高血压少见，但有筛的必要）');
      scr.push('疫苗：按国家免疫规划接种，入托入学前核对接种本');
      if (p.age < 7) scr.push('0–6 岁：国家基本公共卫生服务 13 次儿童健康管理（满月、3/6/8/12/18/24/30/36 月龄、4/5/6 岁）');
      return scr;
    }
    scr.push('血压：每年至少 1 次' + (p.age >= 40 ? '（已 ≥40 岁，建议每次体检都测）' : ''));
    if (p.age >= 20) scr.push('血脂四项：' + (p.age >= 40 ? '每年 1 次' : '每 3–5 年 1 次'));
    if (p.age >= 40 || p.dm) scr.push('空腹血糖或 HbA1c：每年 1 次');
    if (p.age >= 45) scr.push('结直肠癌筛查：便潜血每年、肠镜每 5–10 年');
    if (p.sex === 'f' && p.age >= 25) scr.push('宫颈癌筛查（HPV / TCT）：每 3–5 年');
    if (p.sex === 'f' && p.age >= 40) scr.push('乳腺超声或钼靶：每 1–2 年');
    if (p.age >= 65) scr.push('骨密度（DXA）：女性 65 岁起、男性 70 岁起查 1 次');
    if (p.age >= 65) scr.push('流感疫苗每年 1 次；肺炎球菌疫苗按医生建议');
    if (p.age >= 65) scr.push('每年一次跌倒风险与认知筛查（社区体检时可一并做）');
    if (p.dm) scr.push('眼底 + 尿微量白蛋白：每年');
    if (p.ckd) scr.push('肾功能与尿检：每 3–6 个月');
    return scr;
  }

  function noteText(g) {
    if (g === 'child') return '说明：儿童部分的活动、睡眠、视力、口腔、疫苗建议来自 WHO 身体活动指南、国家基本公共卫生服务规范与儿童口腔/近视筛查要求；凡需百分位表的指标（BMI、腰围、血压）本模块只给数值不判定，请由儿科或儿保医生对照生长曲线判读。';
    if (g === 'older' || g === 'oldest') return '说明：成人区间来自中国高血压防治指南、中国成人 BMI 与腰围标准、中国居民膳食指南；老年人的适老 BMI 范围、限水与防跌倒提醒来自老年医学共识。筛查起始年龄各家指南略有差异，请以体检机构和医生意见为准。';
    return '说明：这是按公开成人标准算的参考区间，不是处方。筛查起始年龄各家指南略有差异（如血脂有"20 岁起每 5 年"和"40 岁起每年"两说），请以体检机构和医生意见为准。';
  }

  // 儿童模式：只给数值 + 不给成人结论
  function childBaseline(p, v) {
    var lastWaist = null;
    recs().forEach(function (r) { if (r.waist != null) lastWaist = r.waist; });
    var scr = screeningList(p, 'child');
    return '<div class="ch-card">'
      + '<h3>健康基线 <span class="ch-badge">儿童模式 · 只记录不判定</span></h3>'
      + '<div class="ch-target">18 岁以下的身高体重、腰围、血压都要对照"年龄＋性别"百分位，成人切点套不住，所以这里只显示数值。</div>'
      + '<div class="ch-out" style="margin-top:10px"><span class="big">BMI ' + v.toFixed(1) + '</span>'
      + '身高 ' + p.height + ' cm、体重 ' + p.weight + ' kg。儿童 BMI 需按年龄＋性别对照百分位（WS/T 586-2018 学龄儿童青少年超重与肥胖筛查），成人 24 / 28 切点不适用，故此处不标"超重 / 肥胖"。<br>'
      + '腰围同样按年龄性别百分位（WS/T 611-2018），成人男 90 / 女 85 不适用，下面的记录只当趋势看'
      + (lastWaist != null ? '，最近一次 ' + f1(lastWaist) + ' cm' : '') + '。'
      + '<div class="ch-waistline">量腰围：<input type="number" step="0.5" min="30" max="200" data-f="waistQuick" placeholder="60" inputmode="decimal"> cm'
      + '<button class="ch-save sm" data-act="saveWaist">记录</button>'
      + '<span class="ch-hint">肚脐水平、呼气末</span></div>'
      + '身体活动：每天中高强度累计 ≥60 分钟（WHO 2020 / 中国儿童青少年身体活动指南）；睡眠：小学生 10 小时、初中生 9 小时、高中生 8 小时；饮水与食盐按年龄递减，不套成人 30 ml/kg 与 &lt;5 g 的算法。'
      + '</div>'
      + '<div class="ch-sub">这个年龄段该排进日程的检查</div>'
      + '<ul class="ch-bullet">' + scr.map(function (x) { return '<li>' + x + '</li>'; }).join('') + '</ul>'
      + '<div class="ch-note" style="font-size:11px;color:#98a0aa;line-height:1.7">' + noteText('child') + '</div></div>';
  }

  // 健康基线卡：按年龄段切换口径
  function baselineHTML() {
    var p = P();
    if (!p.height || !p.weight) return '';
    var g = ageGroup(p);
    var v = bmi(p.height, p.weight);
    if (g === 'child') return childBaseline(p, v);

    var loW = 18.5 * Math.pow(p.height / 100, 2);
    var hiW = 23.9 * Math.pow(p.height / 100, 2);
    var water = Math.round(p.weight * 30 / 50) * 50;
    var waistCut = p.sex === 'f' ? 85 : 90;
    var lastWaist = null;
    recs().forEach(function (r) { if (r.waist != null) lastWaist = r.waist; });
    var gap = v > 23.9 ? '超出上限约 ' + (p.weight - hiW).toFixed(1) + ' kg' : (v < 18.5 ? '低于下限约 ' + (loW - p.weight).toFixed(1) + ' kg' : '在正常区间内');
    var cls = v >= 28 ? 'bad' : (v >= 24 || v < 18.5 ? 'hi' : 'ok');

    var oldNote = '';
    if (g === 'older' || g === 'oldest') {
      if (v < 20) oldNote = '<br><b>老年人 BMI 低于 20 提示营养不良与肌少症风险，不建议再减重。</b>';
      else if (v <= 26.9) oldNote = '<br>对老年人来说 BMI 在 20.0–26.9 之间更合适，比成人理想区间更宽。';
      else oldNote = '<br>老年人 BMI &gt;26.9 时减重要慢，重点是保肌肉而不是掉秤，请医生一起定目标。';
    }
    var life;
    if (g === 'older' || g === 'oldest') {
      life = '每日饮水参考约 ' + water + ' ml（按 30 ml/kg 估；<b>有心衰、肾病或浮肿时按医嘱限水</b>）；食盐 &lt;5 g/天；'
        + '每周中等强度有氧 150 分钟，<b>另加每周 2 次抗阻与平衡训练</b>（防跌倒、保肌肉）；睡眠 7–8 小时。';
    } else {
      life = '每日饮水参考约 ' + water + ' ml（按 30 ml/kg 估）；食盐 &lt;5 g/天；每周中等强度运动 150 分钟 + 2 次抗阻训练；睡眠 7–9 小时。';
    }
    var scr = screeningList(p, g);

    return '<div class="ch-card">'
      + '<h3>健康基线 <span class="ch-badge">' + (g === 'older' || g === 'oldest' ? '老年口径' : '成人口径') + ' · 自动算出</span></h3>'
      + '<div class="ch-target">以下全部用档案里的年龄、性别、身高、体重算出，改上面任一数字都会跟着变。</div>'
      + '<div class="ch-out ' + cls + '" style="margin-top:0"><span class="big">BMI ' + v.toFixed(1) + '（' + bmiLabel(v) + '）</span>'
      + '理想体重区间（BMI 18.5–23.9）：<b>' + loW.toFixed(1) + '–' + hiW.toFixed(1) + ' kg</b>，你当前 ' + p.weight + ' kg，' + gap + '。' + oldNote + '<br>'
      + '腰围上限 ' + waistCut + ' cm' + (lastWaist != null ? '，最近一次记录 ' + f1(lastWaist) + ' cm' + (lastWaist >= waistCut ? '<b style="color:#c9761b">（已超上限 ' + (lastWaist - waistCut).toFixed(1) + ' cm）</b>' : '<b style="color:#2f7d55">（距上限还有 ' + (waistCut - lastWaist).toFixed(1) + ' cm）</b>') : '（还没有记录，就在下面填一次）')
      + '<div class="ch-waistline">量腰围：<input type="number" step="0.5" min="30" max="200" data-f="waistQuick" placeholder="90" inputmode="decimal"> cm'
      + '<button class="ch-save sm" data-act="saveWaist">记录</button>'
      + '<span class="ch-hint">肚脐水平、呼气末、皮尺贴皮不勒紧</span></div>'
      + life
      + '</div>'
      + '<div class="ch-sub">按你的年龄性别，这些筛查值得排进日程</div>'
      + '<ul class="ch-bullet">' + scr.map(function (x) { return '<li>' + x + '</li>'; }).join('') + '</ul>'
      + '<div class="ch-note" style="font-size:11px;color:#98a0aa;line-height:1.7">' + noteText(g) + '</div></div>';
  }

  function bpCardHTML() {
    var t = bpTarget(P());
    var s7 = bpStats(7), s30 = bpStats(30);
    return '<div class="ch-card">'
      + '<h3>高血压管理 <span class="ch-badge">' + (t.na ? '儿童不设成人目标' : '目标 ' + t.sys + '/' + t.dia) + '</span></h3>'
      + '<div class="ch-target">' + esc(t.note) + (t.na ? '。' : '；家庭自测判读阈值 <b>135/85</b>（相当于诊室 140/90）。') + '</div>'
      + '<div class="ch-sub">记录一次血压（静坐 5 分钟后测，取两次平均）；体重、腰围可只填一项，也可不填</div>'
      + '<div class="ch-row ch-form">'
      + '<div class="ch-field"><span>日期</span><input type="date" data-f="date" value="' + today() + '"></div>'
      + '<div class="ch-field"><span>收缩压</span><input type="number" data-f="sbp" placeholder="120"></div>'
      + '<div class="ch-field"><span>舒张压</span><input type="number" data-f="dbp" placeholder="80"></div>'
      + '<div class="ch-field"><span>体重kg</span><input type="number" step="0.1" data-f="weight" placeholder="70"></div>'
      + '<div class="ch-field"><span>腰围cm</span><input type="number" step="0.5" data-f="waist" placeholder="90"></div>'
      + '<button class="ch-save" data-act="saveBP">' + (EDIT && EDIT.kind === 'bp' ? '保存修改' : '保存') + '</button>'
      + (EDIT && EDIT.kind === 'bp' ? '<button class="ch-del" data-act="cancelEdit">取消</button>' : '')
      + '</div>'
      + '<div class="ch-stats">'
      + statBox('近 7 天均值', s7 ? Math.round(s7.sys) + '/' + Math.round(s7.dia) : '—', s7 ? s7.n + ' 次' : '暂无', s7 && !t.na && (s7.sys >= t.sys || s7.dia >= t.dia) ? 'warn' : 'good')
      + (t.na
        ? statBox('近 30 天记录', s30 ? s30.n + ' 次' : '—', '只做趋势', 'good')
          + statBox('近 30 天均值', s30 ? Math.round(s30.sys) + '/' + Math.round(s30.dia) : '—', '儿童不判达标', '')
        : statBox('近 7 天达标率', s7 ? s7.rate + '%' : '—', '目标 ' + t.sys + '/' + t.dia, s7 && s7.rate < 60 ? 'warn' : 'good')
          + statBox('近 30 天达标率', s30 ? s30.rate + '%' : '—', s30 ? s30.n + ' 次' : '暂无', s30 && s30.rate < 60 ? 'warn' : 'good'))
      + '</div>'
      + chartBP()
      + recentBP()
      + followHTML(FOLLOW_BP)
      + '<div class="ch-row" style="margin-top:12px">'
      + '<button class="ch-save" data-act="icsBP">导出血压测量提醒（.ics）</button>'
      + '<button class="ch-del" data-act="icsVisit">导出季度复诊提醒（.ics）</button>'
      + '</div>'
      + '</div>';
  }

  function dmCardHTML() {
    var g = gluStats(30), a1c = g && g.a1c != null ? g.a1c : null;
    var a1cTarget = isChild(P()) ? 7.0 : (P().age >= 65 ? 8.0 : 7.0);
    return '<div class="ch-card">'
      + '<h3>糖尿病管理 <span class="ch-badge">HbA1c &lt;' + a1cTarget.toFixed(1) + '%</span></h3>'
      + '<div class="ch-target">' + (isChild(P())
        ? '儿童糖尿病按 ISPAD 指南：多数年龄段 HbA1c &lt;7.0%（学龄前可放宽至 &lt;7.5%，低血糖风险高者更宽），请遵儿科内分泌医嘱。'
        : '一般目标 HbA1c &lt;7.0%；高龄或合并症多者放宽至 &lt;8.0%（体弱多病可更宽）；空腹 4.4–7.0 mmol/L，餐后 2h &lt;10.0 mmol/L。')
      + '</div>'
      + '<div class="ch-sub">记录血糖 / 体重（可只填其中几项）</div>'
      + '<div class="ch-row ch-form">'
      + '<div class="ch-field"><span>日期</span><input type="date" data-f="date" value="' + today() + '"></div>'
      + '<div class="ch-field"><span>空腹</span><input type="number" step="0.1" data-f="fpg" placeholder="6.2"></div>'
      + '<div class="ch-field"><span>餐后2h</span><input type="number" step="0.1" data-f="ppg" placeholder="8.5"></div>'
      + '<div class="ch-field"><span>HbA1c%</span><input type="number" step="0.1" data-f="hba1c" placeholder="6.8"></div>'
      + '<div class="ch-field"><span>体重kg</span><input type="number" step="0.1" data-f="weight" placeholder="70"></div>'
      + '<button class="ch-save" data-act="saveGlu">' + (EDIT && EDIT.kind === 'glu' ? '保存修改' : '保存') + '</button>'
      + (EDIT && EDIT.kind === 'glu' ? '<button class="ch-del" data-act="cancelEdit">取消</button>' : '')
      + '</div>'
      + '<div class="ch-stats">'
      + statBox('近 30 天空腹均值', g && g.fpg != null ? f1(g.fpg) + ' mmol/L' : '—', g ? g.n + ' 次记录' : '暂无', g && g.fpg != null && g.fpg > 7.0 ? 'warn' : 'good')
      + statBox('近 30 天餐后均值', g && g.ppg != null ? f1(g.ppg) + ' mmol/L' : '—', '目标 <10.0', g && g.ppg != null && g.ppg > 10.0 ? 'warn' : 'good')
      + statBox('最近 HbA1c', a1c != null ? a1c.toFixed(1) + '%' : '—', '目标 <' + a1cTarget.toFixed(1) + '%', a1c != null && a1c > a1cTarget ? 'warn' : 'good')
      + '</div>'
      + chartGlu()
      + recentGlu()
      + followHTML(FOLLOW_DM)
      + '<div class="ch-row" style="margin-top:12px">'
      + '<button class="ch-save" data-act="icsGlu">导出血糖监测提醒（.ics）</button>'
      + '</div>'
      + '</div>';
  }

  function statBox(k, v, sub, cls) {
    return '<div class="ch-stat ' + (cls || '') + '"><div class="k">' + k + '</div>'
      + '<div class="v">' + v + ' <small>' + sub + '</small></div></div>';
  }

  function calcHTML() {
    var p = P();
    return '<div class="ch-card"><h3>计算器 <span class="ch-badge">输入即算</span></h3>'
      + '<div class="ch-target">用来判断“我现在这个数算什么水平、下次复查该盯哪个指标”，不作为诊断依据。</div>'

      + '<div class="ch-calc-grid">'

      // 1 血压判读
      + '<div class="ch-calc"><h4>① 血压判读与个人目标</h4>'
      + '<div class="ch-row">'
      + '<div class="ch-field"><span>收缩压</span><input type="number" data-c="sbp" placeholder="145"></div>'
      + '<div class="ch-field"><span>舒张压</span><input type="number" data-c="dbp" placeholder="92"></div>'
      + '<button class="ch-save" data-act="calcBP">判读</button></div>'
      + '<div class="ch-out" id="out-bp">输入数值后点判读</div>'
      + '<div class="ch-note">' + (isChild(p)
        ? '儿童不做成人分级；判读要对照年龄＋性别＋身高百分位，本模块只帮你把数值记下来（当前 ' + p.age + ' 岁）。'
        : '分级切点按《中国高血压防治指南》诊室标准；目标值已按你的年龄（' + p.age + '）与合并症自动调整。') + '</div></div>'

      // 2 BMI / 腰围
      + '<div class="ch-calc"><h4>② BMI 与腹型肥胖</h4>'
      + '<div class="ch-row">'
      + '<div class="ch-field"><span>身高 cm</span><input type="number" data-c="bmiH" value="' + p.height + '"></div>'
      + '<div class="ch-field"><span>体重 kg</span><input type="number" data-c="bmiW" value="' + p.weight + '"></div>'
      + '<div class="ch-field"><span>腰围 cm</span><input type="number" data-c="waist" placeholder="92"></div>'
      + '<button class="ch-save" data-act="calcBmi">计算</button></div>'
      + '<div class="ch-out" id="out-bmi">输入后点计算</div>'
      + '<div class="ch-note">' + (isChild(p)
        ? '儿童 BMI 与腰围要按年龄＋性别百分位判断（WS/T 586-2018、WS/T 611-2018），成人 24/28 与男 90/女 85 不适用，这里只给数值。'
        : '中国成人标准：BMI 18.5–23.9 正常，24–27.9 超重，≥28 肥胖；腰围男 ≥90cm、女 ≥85cm 为腹型肥胖。') + '</div></div>'

      // 3 肾功能
      + '<div class="ch-calc"><h4>③ eGFR（估算肾小球滤过率）</h4>'
      + '<div class="ch-row">'
      + '<div class="ch-field"><span>肌酐 μmol/L</span><input type="number" step="0.1" data-c="scr" placeholder="88"></div>'
      + '<button class="ch-save" data-act="calcEgfr">计算</button></div>'
      + '<div class="ch-out" id="out-egfr">输入血肌酐后计算（年龄性别取顶部资料）</div>'
      + '<div class="ch-note">' + (isChild(P())
        ? 'CKD-EPI 2021 是成人公式，<b>18 岁以下不能用</b>；儿童用 Schwartz 公式（0.413 × 身高 cm ÷ 血肌酐 mg/dL），本模块未内置，请交给儿科医生算。'
        : '公式为 CKD-EPI 2021（肌酐版，无种族系数）。单纯 eGFR 下降不等于肾病，需结合尿检与持续时间。') + '</div></div>'

      // 4 HbA1c 换算
      + '<div class="ch-calc"><h4>④ HbA1c ↔ 平均血糖</h4>'
      + '<div class="ch-row">'
      + '<div class="ch-field"><span>HbA1c %</span><input type="number" step="0.1" data-c="a1c" placeholder="7.2"></div>'
      + '<div class="ch-field"><span>或 平均血糖 mmol/L</span><input type="number" step="0.1" data-c="eag" placeholder="9.0"></div>'
      + '<button class="ch-save" data-act="calcA1c">换算</button></div>'
      + '<div class="ch-out" id="out-a1c">填其中一项即可</div>'
      + '<div class="ch-note">换算关系：平均血糖(mg/dL) = 28.7 × HbA1c − 46.7，1 mmol/L = 18 mg/dL。换算值是群体平均，个体会有差异。</div></div>'

      // 5 风险因素盘点
      + '<div class="ch-calc"><h4>⑤ 心血管危险因素盘点</h4>'
      + '<div class="ch-row" style="gap:14px;font-size:13px;color:#40506b">'
      + '<label><input type="checkbox" data-c="rfSmoke"' + (p.smoker ? ' checked' : '') + '> 吸烟</label>'
      + '<label><input type="checkbox" data-c="rfLipid"> 血脂异常</label>'
      + '<label><input type="checkbox" data-c="rfFamily"> 早发心血管病家族史</label>'
      + '<label><input type="checkbox" data-c="rfDm"' + (p.dm ? ' checked' : '') + '> 糖尿病</label>'
      + '<label><input type="checkbox" data-c="rfBp"> 血压升高</label>'
      + '<label><input type="checkbox" data-c="rfFat"> 肥胖（BMI≥28）</label>'
      + '<button class="ch-save" data-act="calcRisk">盘点</button></div>'
      + '<div class="ch-out" id="out-risk">勾选后点盘点</div>'
      + '<div class="ch-note">' + (isChild(P())
        ? '这套危险因素盘点与 China-PAR 都是<b>成人模型</b>，18 岁以下不适用，此处仅列出条目供家长了解。'
        : '这是危险因素计数提醒，<b>不是</b> China-PAR 十年风险模型。真正的百分比风险需要按模型系数逐项核对后单独实现。') + '</div></div>'

      + '</div></div>';
  }

  function render() {
    var t = bpTarget(P());
    app.innerHTML = '<div class="ch-wrap">'
      + '<div class="ch-tip"><b>先看这句：</b>本板块做的是「自我记录 + 参考区间 + 复查提醒」，不做诊断、不给调药建议。血压计、血糖仪读数和化验单请以医院结果为准。</div>'
      + headHTML()
      + (isChild(P()) ? '<div class="ch-tip" style="border-color:#f0dcb4;background:#fdf8ef"><b>儿童模式：</b>下方把儿童与成人的口径分开了——血压、BMI、腰围、eGFR 这些成人标准<b>不判定</b>，只记录趋势；活动、睡眠、视力、口腔、疫苗换成儿童版建议。</div>' : '')
      + backupBanner()
      + baselineHTML()
      + bpCardHTML()
      + dmCardHTML()
      + calcHTML()
      + '<div class="ch-foot"><span id="chVer">慢病管理模块 ' + CH_VER + '</span>（用于核对是否加载到最新版）<br>数据只存在你这台设备的浏览器里（localStorage），不上传任何服务器。'
      + '<br>换设备或清缓存前，请用下方按钮导出备份。</div>'
      + '<div class="ch-row" style="justify-content:center;margin-bottom:22px">'
      + '<button class="ch-del" data-act="exportJson">导出全部数据（JSON）</button>'
      + '<button class="ch-del" data-act="exportCsv">导出记录（CSV）</button>'
      + '<button class="ch-del" data-act="importJson">导入备份</button>'
      + '</div>'
      + '<div class="ch-row" style="justify-content:center;gap:10px;margin-bottom:26px">'
      + '<button class="ch-del" data-act="clearRecs">清空本成员记录</button>'
      + '<button class="ch-del" data-act="delProfile">删除当前成员</button>'
      + '</div>'
      + (SHOWALL ? allRecords() : '')
      + '</div>';
    bindCalcDefaults();
    prefillForm();
  }

  function bindCalcDefaults() {
    var p = P();
    var el = app.querySelector('[data-c="bmiH"]'); if (el) el.value = p.height;
    el = app.querySelector('[data-c="bmiW"]'); if (el) el.value = p.weight;
  }

  function prefillForm() {
    if (!EDIT) return;
    var r = null;
    for (var i = 0; i < S.records.length; i++) if (S.records[i].id === EDIT.id) r = S.records[i];
    if (!r) { EDIT = null; return; }
    var forms = app.querySelectorAll('.ch-form');
    var f = forms[EDIT.kind === 'bp' ? 0 : 1];
    if (!f) return;
    function set(k, v) {
      var e = f.querySelector('[data-f="' + k + '"]');
      if (e && v != null) e.value = v;
    }
    set('date', r.date);
    ['sbp', 'dbp', 'fpg', 'ppg', 'hba1c', 'weight', 'waist'].forEach(function (k) {
      if (r[k] != null) set(k, r[k]);
    });
  }

  /* ---------------- 事件 ---------------- */
  function val(sel) { var e = app.querySelector(sel); return e ? e.value : ''; }

  function readForm(formEl) {
    function v(k) {
      var e = formEl ? formEl.querySelector('[data-f="' + k + '"]') : app.querySelector('[data-f="' + k + '"]');
      return e ? e.value : '';
    }
    var o = { date: v('date') || today() };
    ['sbp', 'dbp', 'fpg', 'ppg', 'hba1c', 'weight', 'waist'].forEach(function (k) {
      var x = n(v(k));
      if (x != null) o[k] = x;
    });
    return o;
  }

  function afterSave(msg) {
    save();
    render();
    toast(msg);
  }

  function toast(msg) {
    var t = document.getElementById('hospToast');
    if (!t) return;
    t.textContent = msg;
    t.classList.add('show');
    clearTimeout(window.__chToastTimer);
    window.__chToastTimer = setTimeout(function () { t.classList.remove('show'); }, 2600);
  }

  function bind() {
    app.addEventListener('click', function (e) {
      // 行内「改 / 删」
      var ed = e.target.closest ? e.target.closest('[data-edit]') : null;
      if (ed) {
        var rid = ed.getAttribute('data-edit');
        var rr = null;
        for (var i2 = 0; i2 < S.records.length; i2++) if (S.records[i2].id === rid) rr = S.records[i2];
        if (!rr) return;
        EDIT = { id: rid, kind: (rr.sbp != null || rr.dbp != null || rr.waist != null) ? 'bp' : 'glu' };
        render();
        var form = app.querySelectorAll('.ch-form')[EDIT.kind === 'bp' ? 0 : 1];
        if (form) form.scrollIntoView({ block: 'center' });
        toast('已载入上方表单，改完点「保存修改」');
        return;
      }
      var dl = e.target.closest ? e.target.closest('[data-del]') : null;
      if (dl) {
        var did = dl.getAttribute('data-del');
        if (!confirm('删除这条记录？（会影响均值与达标率，删除后不可撤销）')) return;
        S.records = S.records.filter(function (r) { return r.id !== did; });
        if (EDIT && EDIT.id === did) EDIT = null;
        afterSave('已删除 1 条记录');
        return;
      }
      var b = e.target.closest ? e.target.closest('[data-act]') : null;
      if (!b) return;
      var act = b.getAttribute('data-act');
      var p = P();

      if (act === 'saveBP' || act === 'saveGlu') {
        var o = readForm(b.closest ? b.closest('.ch-form') : null);
        if (o.sbp == null && o.dbp == null && o.fpg == null && o.ppg == null && o.hba1c == null && o.weight == null && o.waist == null) {
          toast('至少填一项数值'); return;
        }
        if (EDIT && EDIT.kind === (act === 'saveBP' ? 'bp' : 'glu')) {
          for (var i = 0; i < S.records.length; i++) {
            if (S.records[i].id === EDIT.id) {
              var old = S.records[i];
              S.records[i] = { id: old.id, pid: old.pid, date: o.date };
              ['sbp', 'dbp', 'fpg', 'ppg', 'hba1c', 'weight', 'waist'].forEach(function (k) {
                var v = o[k] != null ? o[k] : old[k];
                if (v != null) S.records[i][k] = v;
              });
              break;
            }
          }
          EDIT = null;
          if (o.weight != null) p.weight = o.weight;
          afterSave('已修改（' + o.date + '）');
        } else {
          o.id = uid(); o.pid = p.id;
          S.records.push(o);
          if (o.weight != null) p.weight = o.weight;
          afterSave('已保存（' + o.date + '）');
        }
      } else if (act === 'addProfile') {
        var name = prompt('成员称呼（如：爸爸、妈妈）', '家人');
        if (!name) return;
        S.profiles.push({
          id: 'p' + Date.now(), name: name.slice(0, 8), sex: p.sex === 'm' ? 'f' : 'm',
          age: 60, height: 160, weight: 60, dm: false, ckd: false, cvd: false, smoker: false, follow: {}
        });
        S.active = S.profiles[S.profiles.length - 1].id;
        save(); render();
      } else if (act === 'icsBP') {
        var d = new Date();
        var evs = [
          { uid: 'bpam', start: icsDate(d, '0700'), rrule: 'FREQ=DAILY', title: '家庭血压测量（晨起）', desc: '静坐5分钟后测，连测两次取平均，记录到家庭健康资讯·慢病管理' },
          { uid: 'bppm', start: icsDate(d, '1900'), rrule: 'FREQ=DAILY', title: '家庭血压测量（晚间）', desc: '晚饭前或睡前测，连测两次取平均' }
        ];
        download('血压测量提醒.ics', buildICS(evs, '家庭血压测量提醒'), 'text/calendar;charset=utf-8');
        toast('已生成 .ics，导入手机日历后系统级提醒');
      } else if (act === 'icsVisit') {
        var d2 = new Date(); d2.setDate(d2.getDate() + 7);
        download('复诊提醒.ics', buildICS([{
          uid: 'visit', start: icsDate(d2, '0900'), rrule: 'FREQ=MONTHLY;INTERVAL=3',
          title: '慢病复诊 / 开药', desc: '带上家庭血压记录与近期化验单；提前 1 周挂号'
        }], '慢病复诊提醒'), 'text/calendar;charset=utf-8');
        toast('已生成复诊提醒，默认每 3 个月一次');
      } else if (act === 'icsGlu') {
        var d3 = new Date();
        download('血糖监测提醒.ics', buildICS([
          { uid: 'fpg', start: icsDate(d3, '0700'), rrule: 'FREQ=WEEKLY;INTERVAL=1;BYDAY=MO,WE,FR', title: '空腹血糖测量（每周 3 次）' },
          { uid: 'ppg', start: icsDate(d3, '2000'), rrule: 'FREQ=WEEKLY;INTERVAL=1;BYDAY=TU,TH', title: '餐后 2 小时血糖测量（每周 2 次）' },
          { uid: 'a1c', start: icsDate(d3, '0900'), rrule: 'FREQ=MONTHLY;INTERVAL=3', title: 'HbA1c 复查（每 3 个月）' }
        ], '血糖监测提醒'), 'text/calendar;charset=utf-8');
        toast('已生成血糖提醒');
      } else if (act === 'calcBP') {
        var s = n(val('[data-c="sbp"]')), dd = n(val('[data-c="dbp"]'));
        var g = bpGrade(s, dd), t = bpTarget(p);
        if (!g) { document.getElementById('out-bp').textContent = '请至少填收缩压或舒张压'; return; }
        if (g.na) {
          var box0 = document.getElementById('out-bp');
          box0.className = 'ch-out';
          box0.innerHTML = '<span class="big">' + (s == null ? '—' : s) + '/' + (dd == null ? '—' : dd) + ' mmHg</span>'
            + '儿童血压要按<b>年龄＋性别＋身高百分位</b>判读（中国儿童青少年高血压防治指南），成人的 140/90 与家庭自测 135/85 都不适用，所以这里不给"几级"的结论。<br>'
            + '能做的是：把每次测量记下来，看趋势；如果连续多次明显偏高，或伴有头痛、头晕、视物模糊、胸闷、乏力，直接找儿科医生。';
          return;
        }
        var over = (s != null && s >= t.sys) || (dd != null && dd >= t.dia);
        var cls = g.grade >= 1 || over ? (g.grade >= 2 ? 'bad' : 'hi') : 'ok';
        var html = '<span class="big">' + g.label + '</span>'
          + '你的个人目标：<b>&lt;' + t.sys + '/' + t.dia + ' mmHg</b>（' + esc(t.note) + '）<br>'
          + (over
            ? '当前数值高于目标值。若连续 7 天家庭自测平均值都高于目标，建议带着记录找医生评估用药，<b>不要自行加减药</b>。'
            : '当前数值达到目标。继续保持，每周至少记录 3 天。')
          + (g.grade >= 3 ? '<br><b style="color:#c0392b">3 级高血压范围：如伴胸痛、呼吸困难、意识改变、视物模糊，请立即就医或拨打 120。</b>' : '');
        var box = document.getElementById('out-bp');
        box.className = 'ch-out ' + cls;
        box.innerHTML = html;
      } else if (act === 'calcBmi') {
        var hh = n(val('[data-c="bmiH"]')), ww = n(val('[data-c="bmiW"]')), wa = n(val('[data-c="waist"]'));
        var v = bmi(hh, ww);
        if (v == null) { document.getElementById('out-bmi').textContent = '请填身高和体重'; return; }
        if (isChild(p)) {
          var cb = document.getElementById('out-bmi');
          cb.className = 'ch-out';
          cb.innerHTML = '<span class="big">BMI ' + v.toFixed(1) + '</span>'
            + '身高 ' + hh + ' cm、体重 ' + ww + ' kg。儿童 BMI 要按年龄＋性别查百分位（WS/T 586-2018），成人 24 / 28 的切点不能套用，因此不判"超重 / 肥胖"。'
            + (wa != null ? '<br>腰围 ' + wa + ' cm 同理按年龄性别百分位（WS/T 611-2018），成人男 90 / 女 85 不适用。' : '')
            + '<br>要看孩子胖不胖，最准的是把每年的身高体重画到生长曲线上看趋势，或直接问儿保医生。';
          return;
        }
        var cls2 = v >= 28 ? 'bad' : (v >= 24 ? 'hi' : 'ok');
        var html2 = '<span class="big">BMI ' + v.toFixed(1) + '（' + bmiLabel(v) + '）</span>';
        if (wa != null) html2 += '腰围 ' + wa + ' cm：' + waistLabel(p.sex, wa) + '<br>';
        html2 += v >= 24
          ? '体重每下降 5%–10%，血压可下降约 5–20 mmHg，血糖与血脂也会同步改善；先把腰围降到切点以下更关键。'
          : '体重在正常范围。建议每月固定一天称重、量腰围，盯趋势而不是单日数字。';
        var b2 = document.getElementById('out-bmi'); b2.className = 'ch-out ' + cls2; b2.innerHTML = html2;
      } else if (act === 'calcEgfr') {
        var scr = n(val('[data-c="scr"]'));
        if (isChild(p)) {
          var eb = document.getElementById('out-egfr');
          eb.className = 'ch-out';
          eb.innerHTML = '<span class="big">不适用</span>CKD-EPI 2021 是成人公式，18 岁以下不能用。儿童按 Schwartz 公式：eGFR = 0.413 × 身高(cm) ÷ 血肌酐(mg/dL)，请让儿科医生算，本模块不提供。';
          return;
        }
        var e = egfr(scr, p.age, p.sex);
        if (e == null) { document.getElementById('out-egfr').textContent = '请填血肌酐'; return; }
        var cls3 = e >= 60 ? 'ok' : (e >= 45 ? 'hi' : 'bad');
        var b3 = document.getElementById('out-egfr');
        b3.className = 'ch-out ' + cls3;
        b3.innerHTML = '<span class="big">eGFR ' + Math.round(e) + ' mL/min/1.73m²</span>' + egfrStage(e)
          + (e < 60 ? '<br>低于 60 需在 3 个月后复查确认，并查尿微量白蛋白；很多降压药与降糖药需要按 eGFR 调整剂量。' : '');
      } else if (act === 'calcA1c') {
        var a = n(val('[data-c="a1c"]')), mg = n(val('[data-c="eag"]'));
        var b4 = document.getElementById('out-a1c');
        if (a != null) {
          var mgdl = a1cToEag(a), mmol = mgdl / 18;
          b4.className = 'ch-out ' + (a > 7.0 ? 'hi' : 'ok');
          b4.innerHTML = '<span class="big">HbA1c ' + a.toFixed(1) + '% ≈ 平均血糖 ' + mmol.toFixed(1) + ' mmol/L</span>'
            + '（' + Math.round(mgdl) + ' mg/dL）' + (a > 7.0 ? '<br>高于一般目标 7.0%，若近期都在这个水平，请带上记录找医生。' : '<br>在一般目标范围内。');
        } else if (mg != null) {
          var a1 = eagToA1c(mg * 18);
          b4.className = 'ch-out ' + (a1 > 7.0 ? 'hi' : 'ok');
          b4.innerHTML = '<span class="big">平均血糖 ' + mg.toFixed(1) + ' mmol/L ≈ HbA1c ' + a1.toFixed(1) + '%</span>换算仅供参考，以化验结果为准。';
        } else { b4.textContent = '填 HbA1c 或平均血糖其中一项'; }
      } else if (act === 'calcRisk') {
        if (isChild(p)) {
          var rb = document.getElementById('out-risk');
          rb.className = 'ch-out';
          rb.innerHTML = '<span class="big">不适用</span>这套危险因素盘点与 China-PAR 十年风险都是成人模型，18 岁以下不适用，勾选也不会给出意义正确的结果。儿童的心血管风险主要看家族史、血压与体重趋势，交给儿科评估。';
          return;
        }
        var smoke = app.querySelector('[data-c="rfSmoke"]').checked;
        var lipid = app.querySelector('[data-c="rfLipid"]').checked;
        var family = app.querySelector('[data-c="rfFamily"]').checked;
        var dm = app.querySelector('[data-c="rfDm"]').checked;
        var bpH = app.querySelector('[data-c="rfBp"]').checked;
        var fat = app.querySelector('[data-c="rfFat"]').checked;
        var bvv = bmi(p.height, p.weight);
        var r = riskCount({ sex: p.sex, age: p.age, smoker: smoke, dm: dm },
          { bmi: fat ? 28.1 : bvv, lipid: lipid, family: family, bpH: bpH });
        var b5 = document.getElementById('out-risk');
        b5.className = 'ch-out ' + (r.count >= 3 ? 'bad' : (r.count >= 2 ? 'hi' : 'ok'));
        b5.innerHTML = '<span class="big">危险因素 ' + r.count + ' 项'
          + (r.count >= 3 ? '（多项叠加，风险偏高）' : (r.count >= 2 ? '（需重点关注）' : '（风险因素较少）')) + '</span>'
          + (r.list.length ? '命中：' + r.list.join('、') : '暂无勾选因素')
          + '<br>' + (r.count >= 3
            ? '建议尽快做一次血脂、空腹血糖、尿微量白蛋白评估，并与医生讨论是否需要更严格的目标值。'
            : '保持每年一次基础体检即可，重点盯血压、血脂、血糖三项。')
          + '<br><span style="color:#98a0aa">提示：这是因素计数，不等于十年风险百分比。</span>';
      } else if (act === 'saveWaist') {
        var iw = app.querySelector('[data-f="waistQuick"]');
        var wv = iw ? n(iw.value) : null;
        if (wv == null || wv < 30 || wv > 200) { toast('请填 30–200 之间的腰围（cm）'); return; }
        var rec = { id: uid(), pid: P().id, date: today(), waist: wv };
        S.records.push(rec);
        afterSave('已记录腰围 ' + wv + ' cm（' + today() + '）');
      } else if (act === 'cancelEdit') {
        EDIT = null; render(); toast('已取消修改');
      } else if (act === 'allRecs') {
        SHOWALL = true; render();
        var sec = document.getElementById('ch-allrecs');
        if (sec) sec.scrollIntoView({ block: 'start' });
      } else if (act === 'clearRecs') {
        if (!confirm('清空「' + P().name + '」的全部记录？（建议先导出备份，清空不可撤销）')) return;
        S.records = S.records.filter(function (r) { return r.pid !== P().id; });
        EDIT = null; afterSave('已清空本成员记录');
      } else if (act === 'delProfile') {
        if (S.profiles.length <= 1) { toast('至少保留一个成员'); return; }
        if (!confirm('删除成员「' + P().name + '」及其全部记录？')) return;
        var pid = P().id;
        S.profiles = S.profiles.filter(function (x) { return x.id !== pid; });
        S.records = S.records.filter(function (r) { return r.pid !== pid; });
        S.active = S.profiles[0].id; EDIT = null; afterSave('已删除成员');
      } else if (act === 'exportJson') {
        S.lastExport = today();
        save();
        download('慢病数据备份.json', JSON.stringify(S, null, 2), 'application/json');
        render();
      } else if (act === 'exportCsv') {
        var rows = [['成员', '日期', '收缩压', '舒张压', '空腹血糖', '餐后2h', 'HbA1c', '体重', '腰围']];
        recs().forEach(function (r) {
          rows.push([P().name, r.date, r.sbp || '', r.dbp || '', r.fpg || '', r.ppg || '', r.hba1c || '', r.weight || '', r.waist || '']);
        });
        download('慢病记录.csv', '\uFEFF' + rows.map(function (x) { return x.join(','); }).join('\n'), 'text/csv;charset=utf-8');
      } else if (act === 'importJson') {
        var input = document.createElement('input'); input.type = 'file'; input.accept = '.json';
        input.onchange = function () {
          var file = input.files[0]; if (!file) return;
          var fr = new FileReader();
          fr.onload = function () {
            try {
              var d = JSON.parse(fr.result);
              if (!d.profiles || !d.records) throw new Error('格式不对');
              S = d; S.active = S.profiles[0].id; save(); render(); toast('已导入备份');
            } catch (err) { toast('导入失败：文件不是慢病备份'); }
          };
          fr.readAsText(file);
        };
        input.click();
      }
    });

    app.addEventListener('change', function (e) {
      var t = e.target;
      if (t.getAttribute && t.getAttribute('data-follow')) {
        var k = t.getAttribute('data-follow');
        P().follow[k] = t.value; save(); render(); return;
      }
      var a = t.getAttribute ? t.getAttribute('data-act') : null;
      if (a === 'profile') { S.active = t.value; save(); render(); }
      else if (a === 'sex') { P().sex = t.value; save(); render(); }
      else if (a === 'age') { P().age = parseInt(t.value, 10) || 0; save(); render(); }
      else if (a === 'height') { P().height = parseFloat(t.value) || 0; save(); render(); }
      else if (a === 'weight') { P().weight = parseFloat(t.value) || 0; save(); render(); }
    });
  }

  /* ---------------- 启动 ---------------- */
  function init() {
    app = document.getElementById('chronic-app');
    if (!app) return;
    load();
    render();
    console.log('[chronic] ' + CH_VER + ' loaded, waist inputs:', document.querySelectorAll('[data-f="waist"]').length);
    bind();
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
