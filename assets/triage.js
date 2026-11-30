/* ============================================================
   症状分诊 v1（纯前端，数据来自已有的 search_index.json）
   依赖：generate.py 注入的全局 diseaseData（loadDiseaseData() 拿到）
   对外接口：setTriageMode / runTriage / dropTerm / clearTriage
   ============================================================ */

var TRIAGE_STATE = { mode: 'triage', removed: new Set(), last: '' };

/* ---------- 同义词归并 ---------- */
var T_SYN = [
  ['拉肚子','腹泻'],['闹肚子','腹泻'],['坏肚子','腹泻'],
  ['发烧','发热'],['高烧','高热'],['低烧','低热'],
  ['喘不上气','呼吸困难'],['喘不过气','呼吸困难'],['憋气','呼吸困难'],
  ['心口疼','胸痛'],['胸口疼','胸痛'],['胸口闷','胸闷'],
  ['头疼','头痛'],['脑袋疼','头痛'],
  ['想吐','恶心'],
  ['肚子疼','腹痛'],['肚子痛','腹痛'],['肚子胀','腹胀'],
  ['睡不着','失眠'],['拉不出','便秘'],['没排便','便秘'],['不排便','便秘'],
  ['几天没拉','便秘'],['排便困难','便秘'],['大便干','便秘'],
  ['嗓子疼','咽痛'],['喉咙疼','咽痛'],
  ['眼睛红','眼红'],['看不清','视物模糊'],
  ['尿频尿急','尿频'],['腰疼','腰痛'],['腰酸','腰痛'],['腰背痛','腰痛'],
  ['腰背酸痛','腰痛'],['腰背部疼痛','腰痛'],['腰骶部酸痛','腰痛'],['腰骶疼痛','腰痛'],
  ['女性腰痛','腰痛'],['腰膝酸软','腰痛'],['腿麻','肢体麻木'],['脚麻','肢体麻木'],
  ['手足麻木','肢体麻木'],['偏身麻木','肢体麻木'],['肢体麻木无力','肢体麻木'],
  ['腿发麻','肢体麻木'],['腿脚发麻','肢体麻木'],['脚发麻','肢体麻木'],['腰腿痛','腰痛'],
  ['眼前发黑','黑矇'],['抽风','抽搐'],['晕倒','昏迷']
];

var T_STOP = ['驻站医','不详','其他','伴','等','无','不适'];

function tNorm(s) {
  return (s || '').replace(/[\s\u3000，。、,.!?！？；;：:（）()【】"'“”‘’·-]/g, '');
}
function tApplySyn(q) {
  var s = q;
  T_SYN.forEach(function (p) { s = s.split(p[0]).join(p[1]); });
  return s;
}
function tGrams(s, min, max) {
  min = min || 3; max = max || 6;
  var out = new Set();
  for (var L = min; L <= max; L++) {
    for (var i = 0; i + L <= s.length; i++) out.add(s.slice(i, i + L));
  }
  if (s.length < min) out.add(s);
  return Array.from(out);
}
function tEsc(s) {
  return String(s == null ? '' : s)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

/* ---------- 红旗症状 ---------- */
var T_RED = [
  { kw: ['胸痛','胸口疼','心口疼','压榨','心前区'], t: '⚠️ 胸痛属于急症信号', x: '胸痛可能是心梗、主动脉夹层等致命急症，不要等待、不要自行开车，立刻拨打 120 或去最近的胸痛中心急诊。' },
  { kw: ['呼吸困难','喘不上气','憋气','窒息','呼吸费力'], t: '⚠️ 呼吸困难属于急症信号', x: '突发呼吸困难可能提示肺栓塞、心衰、哮喘急性发作等，请立即急诊；若伴口唇发紫请呼叫 120。' },
  { kw: ['昏迷','意识不清','叫不醒','晕倒','抽搐','抽风','惊厥'], t: '⚠️ 意识障碍 / 抽搐属于急症信号', x: '请立即拨打 120，同时让患者侧卧、保持气道通畅，不要往嘴里塞任何东西。' },
  { kw: ['吐血','呕血','便血','大出血','血止不住','咯血'], t: '⚠️ 出血信号', x: '大量出血请立即急诊或拨 120，途中尽量平卧、不要进食。' },
  { kw: ['剧痛','剧烈腹痛','腹痛难忍','肚子剧痛'], t: '⚠️ 剧烈腹痛需急诊排查', x: '突发剧烈腹痛需排除阑尾炎、穿孔、胰腺炎、宫外孕等，建议立即急诊，不要先吃止痛药掩盖症状。' },
  { kw: ['嘴歪','说话不清','半身','偏瘫','一侧无力','口角歪斜'], t: '⚠️ 疑似脑卒中', x: '记住发病时间，立即拨打 120，尽量在 4.5 小时溶栓时间窗内到有卒中中心的医院。' },
  { kw: ['自杀','轻生','不想活','活着没意思'], t: '需要立刻获得帮助', x: '请立即联系身边可信赖的人陪着你，或拨打全国心理援助热线 12356；如有即时危险请拨 120 / 110。' },
  { kw: ['胎动减少','破水','孕晚期出血','临产'], t: '⚠️ 孕产急症信号', x: '请立即前往有产科的医院急诊，途中平卧、记录出血量和破水时间。' }
];

function tCheckRed(q) {
  if (/胸闷|胸口闷|胸部压榨/.test(q) && /出汗|大汗|湿透|冷汗/.test(q)) {
    return { t: '⚠️ 胸闷伴出汗需警惕心梗', x: '胸闷加出冷汗是心梗的典型表现，请立即拨打 120，不要自行走动或开车去医院。' };
  }
  var s = tNorm(q);
  for (var i = 0; i < T_RED.length; i++) {
    var f = T_RED[i];
    for (var j = 0; j < f.kw.length; j++) {
      if (s.indexOf(tNorm(f.kw[j])) >= 0) return { t: f.t, x: f.x };
    }
  }
  if (/(婴儿|新生儿|宝宝|孩子)/.test(q) && /(高热|发热|发烧)/.test(q) && /(3个月|三个月|满月|刚出生)/.test(q)) {
    return { t: '⚠️ 3 个月以下婴儿发热', x: '3 个月以下婴儿发热需立即就医，不要在家观察或自行用药。' };
  }
  return null;
}

/* ---------- 主诉 → 科室规则层 ---------- */
var T_RULES = [
  { kw: ['便秘','排不出','大便干','几天没拉'], adult: '消化内科', child: '儿科', note: '超过 3 天未排便、伴剧烈腹痛或呕吐，及时就医', keys: ['内科','儿科'] },
  { kw: ['腹泻','拉肚子'], adult: '消化内科', child: '儿科', note: '出现口干、尿少、眼窝凹陷等脱水表现要尽快就诊', keys: ['内科','儿科'] },
  { kw: ['发热','发烧'], adult: '发热门诊 / 感染科', child: '儿科发热门诊', note: '3 个月以下婴儿发热、高热伴抽搐或皮疹，直接急诊', keys: ['内科','传染科','儿科'] },
  { kw: ['咳嗽','咳痰'], adult: '呼吸内科', child: '儿科', note: '咳血、呼吸困难、胸痛，立即急诊', keys: ['内科','儿科'] },
  { kw: ['咽痛','嗓子疼','喉咙疼'], adult: '耳鼻喉科', child: '耳鼻喉科', note: '伴张口困难、吞咽困难、呼吸不畅要急诊', keys: ['五官科'] },
  { kw: ['头晕','眩晕','眼前发黑','黑矇'], adult: '神经内科 / 耳鼻喉科（眩晕门诊）', child: '儿科', note: '伴言语不清、肢体无力、口角歪斜，按卒中处理拨 120', keys: ['内科','五官科'] },
  { kw: ['头痛','头疼'], adult: '神经内科', child: '儿科', note: '突发最剧烈头痛、伴呕吐或意识改变，急诊', keys: ['内科'] },
  { kw: ['胸闷','心悸','心慌'], adult: '心血管内科', child: '儿科', note: '胸闷伴出汗、放射痛，立即拨 120', keys: ['内科'] },
  { kw: ['腹痛','肚子疼','肚子痛'], adult: '消化内科（右下腹持续痛请走普外科急诊）', child: '儿科', note: '剧痛、板状腹、便血要急诊', keys: ['内科','外科','儿科'] },
  { kw: ['腰痛','腰疼','腿麻','肢体麻木','腿痛'], adult: '骨科 / 脊柱外科', child: '儿科', note: '伴大小便失禁或下肢无力，尽快急诊', keys: ['外科','内科'] },
  { kw: ['关节痛','关节肿'], adult: '风湿免疫科 / 骨科', child: '儿科', note: '单个关节红肿热痛伴发热，警惕感染', keys: ['外科','内科'] },
  { kw: ['皮疹','瘙痒','起疹','红斑'], adult: '皮肤科', child: '皮肤科', note: '皮疹伴高热、口腔溃疡、眼红要急诊', keys: ['皮肤性病科'] },
  { kw: ['眼红','眼睛红','眼痛','视力下降','看不清'], adult: '眼科', child: '眼科', note: '突发视力下降、眼痛伴头痛恶心，急诊', keys: ['五官科'] },
  { kw: ['耳痛','耳鸣','听力下降'], adult: '耳鼻喉科', child: '耳鼻喉科', note: '耳痛伴面瘫或剧烈头痛，尽快就诊', keys: ['五官科'] },
  { kw: ['尿频','尿急','尿痛','血尿'], adult: '泌尿外科 / 肾内科', child: '儿科', note: '尿不出、发热寒战要急诊', keys: ['外科','内科'] },
  { kw: ['月经','经期','白带','妇科'], adult: '妇科', child: '妇科', note: '孕期出血、剧烈下腹痛，急诊', keys: ['妇产科'] },
  { kw: ['失眠','睡不着','焦虑','情绪低落'], adult: '精神心理科 / 睡眠门诊', child: '儿科心理门诊', note: '有自伤念头请立即联系心理援助热线 12356', keys: ['内科'] },
  { kw: ['体重下降','消瘦','多饮多尿'], adult: '内分泌科', child: '儿科', note: '短期内明显消瘦建议尽快查因', keys: ['内科'] },
  { kw: ['鼻塞','流涕','打喷嚏'], adult: '耳鼻喉科', child: '耳鼻喉科', note: '伴高热、面部胀痛考虑鼻窦炎', keys: ['五官科'] },
  { kw: ['牙痛','牙龈出血'], adult: '口腔科', child: '口腔科', note: '面部肿胀伴发热，尽快就诊', keys: ['五官科'] }
];

var T_CHILD = /孩子|宝宝|婴儿|小儿|小孩|新生儿|儿子|女儿/;
var T_ELDER = /老人|爷爷|奶奶|外公|外婆|父亲|母亲|我爸|我妈/;

/* 常见病白名单：命中的条目优先展示，避免罕见病顶到最前面 */
var T_COMMON = ['便秘','上呼吸道感染','急性胃肠炎','胃炎','腹泻','高血压','2型糖尿病','糖尿病','腰椎间盘突出','颈椎病','过敏性鼻炎','鼻窦炎','湿疹','荨麻疹','结膜炎','尿路感染','偏头痛','失眠','焦虑','贫血','甲状腺','高脂血症','脂肪肝','胆囊炎','肾结石','痛风','骨质疏松','白内障','中耳炎','扁桃体炎','支气管炎','肺炎','冠心病','心律失常','近视','龋齿','痔'];

function tIsCommon(title) {
  for (var i = 0; i < T_COMMON.length; i++) if (title.indexOf(T_COMMON[i]) >= 0) return true;
  return false;
}

/* ---------- 从 diseaseData 构造精简条目 + IDF（只算一次） ---------- */
var T_IDX = null;

function tEntries() {
  if (T_IDX) return T_IDX;
  var arr = (typeof diseaseData !== 'undefined' && diseaseData) ? diseaseData : [];
  var entries = arr.map(function (it) {
    var dept = String(it.department || '').split(/[，,]/)[0].trim();
    return {
      t: it.title || '',
      d: String(it.desc || '').slice(0, 200),
      s: it.symptom || '',
      p: dept,
      m: it.mapped_dept || ''
    };
  });

  var N = entries.length, df = {}, IDF = {};
  entries.forEach(function (e) {
    var seen = new Set(String(e.s).split(/[，,]/).map(function (x) { return x.trim(); })
      .filter(function (x) { return x && x.length >= 2 && T_STOP.indexOf(x) < 0; }));
    seen.forEach(function (tk) { df[tk] = (df[tk] || 0) + 1; });
  });
  for (var tk in df) IDF[tk] = Math.log((N + 1) / (df[tk] + 1)) + 1;

  T_IDX = { entries: entries, idf: IDF };
  return T_IDX;
}

function tScore(e, gs, q, IDF) {
  var symTokens = Array.from(new Set(String(e.s).split(/[，,]/).map(function (x) { return tApplySyn(x.trim()); })
    .filter(function (x) { return x && x.length >= 2 && T_STOP.indexOf(x) < 0; })));

  var matched = [], base = 0;
  symTokens.forEach(function (t) {
    for (var i = 0; i < gs.length; i++) {
      if (t.indexOf(gs[i]) >= 0 || gs[i].indexOf(t) >= 0) {
        matched.push(t); base += (IDF[t] || 1); return;
      }
    }
  });

  var precision = matched.length ? matched.length / Math.min(symTokens.length, 8) : 0;
  var titleBonus = 0;
  gs.forEach(function (g) { if (e.t.indexOf(g) >= 0) titleBonus = Math.max(titleBonus, g.length * 2.4); });
  var descHit = 0;
  gs.forEach(function (g) { if (g.length >= 4 && e.d.indexOf(g) >= 0) descHit++; });
  descHit = Math.min(descHit, 3) * 0.5;

  if (!matched.length && !titleBonus && descHit === 0) return null;

  var sc = base * (0.8 + 0.2 * Math.min(precision, 1)) + titleBonus + descHit;

  if (T_CHILD.test(q)) {
    if (e.p.indexOf('儿') >= 0) sc *= 1.3;
    else if (e.p.indexOf('妇') < 0) sc *= 0.75;
  }
  if (T_ELDER.test(q) && e.p.indexOf('儿') >= 0) sc *= 0.5;
  if (tIsCommon(e.t)) sc *= 1.5;

  return { e: e, sc: sc, matched: Array.from(new Set(matched)).slice(0, 4), titleHit: titleBonus > 0 };
}

function tMatchRule(q) {
  var s = tNorm(tApplySyn(q)), best = null;
  T_RULES.forEach(function (r) {
    r.kw.forEach(function (k) {
      if (s.indexOf(tNorm(k)) >= 0 && (!best || k.length > best.k.length)) best = { r: r, k: k };
    });
  });
  return best;
}

function computeTriage(q, removed, relax) {
  var s = tNorm(tApplySyn(q));
  if (removed && removed.size) {
    removed.forEach(function (t) { s = s.split(tNorm(t)).join(''); });
  }
  if (!s) return { list: [], depts: [], rule: null };

  var IDX = tEntries();
  var ruleHit = tMatchRule(q);
  var child = T_CHILD.test(q);
  var ruleDept = ruleHit ? (child ? (ruleHit.r.child || ruleHit.r.adult) : ruleHit.r.adult) : null;
  var ruleKey = ruleDept ? ruleDept.replace(/[（(].*?[)）]/g, '').split('/')[0].trim() : null;

  var gs = tGrams(s);
  var scored = [];
  IDX.entries.forEach(function (e) {
    var r = tScore(e, gs, q, IDX.idf);
    if (r) scored.push(r);
  });
  if (ruleKey) {
    scored.forEach(function (x) { if (x.e.p.indexOf(ruleKey.slice(0, 2)) >= 0) x.sc *= 1.35; });
  }
  scored.sort(function (a, b) {
    var ca = tIsCommon(a.e.t) ? 1 : 0, cb = tIsCommon(b.e.t) ? 1 : 0;
    return (cb - ca) || (b.sc - a.sc);
  });

  var thr = relax ? 0.5 : 1.7;
  var strong = scored.filter(function (x) { return x.sc >= thr && (x.matched.length >= 1 || x.titleHit); });
  var ruleKeys = ruleHit ? (ruleHit.r.keys || []) : [];
  var list;
  if (ruleKeys.length) {
    var keyed = strong.filter(function (x) {
      return ruleKeys.some(function (k) { return x.e.p.indexOf(k) >= 0; }) || (child && x.e.p.indexOf('儿') >= 0);
    });
    list = keyed.slice(0, relax ? 3 : 4);
    if (!list.length && !relax) list = strong.slice(0, 3);
  } else {
    list = strong.slice(0, relax ? 3 : 5);
  }

  var dScore = {};
  scored.slice(0, 8).forEach(function (x) {
    var d = String(x.e.p).split(/[，,]/)[0];
    if (d) dScore[d] = (dScore[d] || 0) + x.sc;
  });
  var autoDepts = Object.keys(dScore).sort(function (a, b) { return dScore[b] - dScore[a]; });

  /* 命中规则时，自动科室只保留与规则 keys 同类的，避免出现"眼科 + 妇产科"这种噪音 */
  var depts;
  if (ruleDept) {
    var extra = autoDepts.filter(function (d) {
      if (!ruleKeys.length) return true;
      return ruleKeys.some(function (k) { return d.indexOf(k.slice(0, 2)) >= 0; });
    }).filter(function (d) { return d !== ruleDept; });
    depts = [ruleDept].concat(extra).slice(0, 2);
  } else {
    depts = autoDepts.slice(0, 3);
  }

  return { list: list, depts: depts, rule: ruleHit ? { note: ruleHit.r.note, dept: ruleDept } : null };
}

/* ---------- 病名匹配（输入的是病名时优先给病名，而不是靠症状硬凑） ---------- */
function tNameHits(q) {
  var nq = tNorm(q);
  if (nq.length < 2) return [];
  var all = tEntries().entries;
  var exact = [], contains = [];
  all.forEach(function (e) {
    var nt = tNorm(e.t);
    if (nt === nq) exact.push(e);
    else if (nt.indexOf(nq) >= 0) contains.push(e);
  });
  contains.sort(function (a, b) { return a.t.length - b.t.length; });
  return exact.concat(contains).slice(0, 6);
}

/* ---------- 科室兜底：症状一条都没匹配上时，给该科室常见病 ---------- */
function tDeptFallback(ruleKeys) {
  if (!ruleKeys || !ruleKeys.length) return [];
  var all = tEntries().entries.filter(function (e) { return tIsCommon(e.t); });
  /* 严格按规则里第一个科室取；一个都没有时才退到第二个，避免"骨科"兜出便秘腹泻 */
  for (var i = 0; i < ruleKeys.length; i++) {
    var k = ruleKeys[i].slice(0, 2);
    var out = all.filter(function (e) { return e.p.indexOf(k) >= 0; });
    if (out.length) return out.slice(0, 3);
  }
  return [];
}

/* ---------- 渲染 ---------- */
function tDetail(title) {
  if (typeof window.triageOpenDetail === 'function') { window.triageOpenDetail(title); return; }
  window.open('https://h5.baike.qq.com/mobile/search.html?search=' + encodeURIComponent(title), '_blank');
}

function tHitCard(x) {
  var e = x.e;
  var ty = 'https://h5.baike.qq.com/mobile/search.html?search=' + encodeURIComponent(e.t);
  var tags = (x.matched && x.matched.length)
    ? '<div class="t-tags">' + x.matched.map(function (t) { return '<span class="t-tag">匹配：' + tEsc(t) + '</span>'; }).join('') + '</div>'
    : '';
  var safe = tEsc(e.t).replace(/'/g, "\\'");
  return '<div class="t-hit" onclick="triageDetail(\'' + safe + '\')">'
    + '<h3>' + tEsc(e.t) + '</h3>'
    + '<div class="t-meta">' + tEsc(e.p) + (e.m && e.m !== e.p ? ' · ' + tEsc(e.m) : '') + '</div>'
    + '<p>' + tEsc(e.d) + '</p>'
    + tags
    + '<div class="t-links">'
    + '<a href="javascript:;" onclick="event.stopPropagation();triageDetail(\'' + safe + '\')">查看本页要点</a>'
    + '<a href="' + ty + '" target="_blank" rel="noopener" onclick="event.stopPropagation()">腾讯医典延伸阅读 →</a>'
    + '</div></div>';
}

function tSteps(list, dept, isRed) {
  if (isRed) {
    return '<div class="t-steps"><b>现在要做的事</b><ol>'
      + '<li>立即拨打 120，说清「胸痛/大出血/意识不清」等症状和详细地址</li>'
      + '<li>不要让患者自己走动、爬楼或自行开车，让他半卧或侧卧休息</li>'
      + '<li>带上身份证、医保卡、既往病历和正在吃的药（药盒一起拿）</li>'
      + '<li>家属随行；等救护车期间保持通话畅通，门打开方便急救人员进入</li>'
      + '</ol><div class="t-src">以上是急救指引，不替代 120 调度员的判断；本页不接入真实医生。</div></div>';
  }
  var urgent = list.some(function (x) { return /急诊|高热|昏迷|抽搐/.test(x.e.s || ''); });
  var d = dept
    ? '挂「' + tEsc(dept) + '」；不确定就挂全科/内科，让医生转诊'
    : '先挂全科或内科，由医生分诊';
  return '<div class="t-steps"><b>就医前可以做的几件事</b><ol>'
    + '<li>记录症状开始时间、变化过程、体温/血压等数值，拍下既往检查单</li>'
    + '<li>整理正在吃的药（药盒拍照最省事），就诊时给医生看</li>'
    + '<li>' + d + '</li>'
    + '<li>' + (urgent ? '症状里有急症提示，建议今天就去，不要等' : '症状加重、出现胸痛/呼吸困难/意识不清，立即急诊') + '</li>'
    + '</ol><div class="t-src">若要线上问诊，可用医院官方互联网医院（如广西医科大一附院、贵州省人民医院），本页不接入真实医生。</div></div>';
}

function renderTriage(q, mode, removed) {
  var box = document.getElementById('disease-results');
  if (!box) return;
  if (!q) {
    box.innerHTML = '<div class="search-tips">输入病名或症状描述开始。例如：孩子两天没排便，肚子胀</div>';
    return;
  }
  var red = tCheckRed(q);

  /* 病名搜索：沿用原来的包含匹配 */
  if (mode === 'search') {
    var hits = diseaseData.filter(function (item) { return item.title.indexOf(q) >= 0 && (currentDept === 'all' || item.mapped_dept === currentDept); }).slice(0, 30);
    if (!hits.length) {
      hits = diseaseData.filter(function (item) { return tNorm(item.title).indexOf(tNorm(q)) >= 0; }).slice(0, 30);
    }
    if (!hits.length) { box.innerHTML = '<div class="search-tips">未找到相关疾病，请尝试其他关键词或科室。</div>'; return; }
    window.currentSearchResults = hits;
    box.innerHTML = hits.map(function (item, index) {
      var tag = '<span style="font-size:11px;background:#e5e7eb;color:#6b7280;padding:2px 6px;border-radius:4px;float:right;margin-top:2px;">' + tEsc(item.mapped_dept || '') + '</span>';
      return '<div class="disease-list-card" onclick="openModal(' + index + ')"><h3>' + tEsc(item.title) + ' ' + tag + '</h3><p>'
        + tEsc((item.desc || '暂无简介').substring(0, 40)) + '...</p></div>';
    }).join('');
    return;
  }

  /* 红旗命中：不给病种列表 */
  if (red) {
    box.innerHTML = '<div class="t-red"><div class="t-red-t">' + tEsc(red.t) + '</div><div class="t-red-x">' + tEsc(red.x) + '</div>'
      + '<a class="t-red-btn" href="tel:120">📞 拨打 120</a></div>'
      + tSteps([], null, true);
    return;
  }

  var tri = computeTriage(q, removed);
  var list = tri.list, depts = tri.depts, rule = tri.rule;

  /* 输入的是精确病名时，科室以该条目自身科室为准，不被"相关条目"的科室带偏 */
  var exactName = tEntries().entries.filter(function (e) { return tNorm(e.t) === tNorm(q); })[0];
  if (exactName && exactName.p) {
    depts = [exactName.p];
  }

  var recognized = [];
  list.forEach(function (x) { x.matched.forEach(function (t) { if (recognized.indexOf(t) < 0) recognized.push(t); }); });
  recognized = recognized.slice(0, 6);

  var deptHtml = depts.length
    ? depts.map(function (d) { return '<span class="t-dept">' + tEsc(d) + '</span>'; }).join('')
    : '<span class="t-dept">全科 / 内科</span>';
  var ruleHtml = (rule && rule.note) ? '<div class="t-rule">📌 ' + tEsc(rule.note) + '</div>' : '';
  var chips = recognized.length
    ? '<div class="t-terms">' + recognized.map(function (t) {
        return '<span class="t-term">' + tEsc(t) + '<button type="button" class="t-x" onclick="triageDrop(\'' + tEsc(t).replace(/'/g, "\\'") + '\')">×</button></span>';
      }).join('') + '</div>'
    : '';

  /* ① 病名命中：用户填的本身就是病名（高血压 / 糖尿病 / 近视…），先给病名，别用症状硬凑 */
  var nameHits = tNameHits(q);
  var html = '';
  if (nameHits.length) {
    html += '<div class="t-title t-title-out">病名匹配（站内疾病库里的同名 / 相关条目）</div>'
      + nameHits.map(function (e) {
        var safe = tEsc(e.t).replace(/'/g, "\\'");
        var ty = 'https://h5.baike.qq.com/mobile/search.html?search=' + encodeURIComponent(e.t);
        return '<div class="t-hit" onclick="triageDetail(\'' + safe + '\')">'
          + '<h3>' + tEsc(e.t) + (tNorm(e.t) === tNorm(q) ? ' <span class="t-exact">同名条目</span>' : '') + '</h3>'
          + '<div class="t-meta">' + tEsc(e.p) + (e.m && e.m !== e.p ? ' · ' + tEsc(e.m) : '') + '</div>'
          + '<p>' + tEsc(e.d) + '</p>'
          + '<div class="t-links">'
          + '<a href="javascript:;" onclick="event.stopPropagation();triageDetail(\'' + safe + '\')">查看本页要点</a>'
          + '<a href="' + ty + '" target="_blank" rel="noopener" onclick="event.stopPropagation()">腾讯医典延伸阅读 →</a>'
          + '</div></div>';
      }).join('');
  }

  /* ② 症状分诊（科室 + 识别症状），病名命中时仍然保留，方便同时看该挂哪个科 */
  html += '<div class="t-card"><div class="t-title">建议就诊科室</div>'
    + '<div class="t-depts">' + deptHtml + '</div>'
    + ruleHtml + chips
    + '<div class="t-tip">' + (recognized.length ? '识别到的症状可以点 × 去掉，结果会重新计算' : '没有识别到明确症状，可以再补一句持续时间或部位') + '</div></div>';

  /* ③ 可能相关；一条都没匹配上时，用该科室常见病兜底，并明确告知这是兜底 */
  if (list.length) {
    html += '<div class="t-title t-title-out">可能相关（常见病优先 + 症状匹配度排序，不是诊断）</div>' + list.map(tHitCard).join('');
  } else {
    var weak = computeTriage(q, removed, true).list;
    if (weak.length) {
      html += '<div class="t-title t-title-out">弱匹配（站内库对这个症状覆盖不全，仅按科室罗列，供了解）</div>'
        + weak.map(tHitCard).join('');
    } else {
      html += '<div class="search-tips">站内的 1500 条疾病库暂时覆盖不到这个症状。下面的科室判断仍然可用，详细内容请用下方腾讯医典入口搜索。</div>';
    }
  }

  /* ④ 兜底出口：任何情况下都能一键去腾讯医典搜原句 */
  html += tSteps(list, depts[0]);
  html += '<a class="t-ty-btn" target="_blank" rel="noopener" '
    + 'href="https://h5.baike.qq.com/mobile/search.html?search=' + encodeURIComponent(q) + '">'
    + '站内没找到想要的？把「' + tEsc(q.length > 14 ? q.slice(0, 14) + '…' : q) + '」拿到腾讯医典去搜 →</a>';

  box.innerHTML = html;
}

/* 从规则里取 keys，供兜底用 */
function matchRuleKeys(q) {
  var hit = tMatchRule(q);
  return hit ? (hit.r.keys || []) : [];
}

/* ---------- 对外接口 ---------- */
function triageDetail(title) {
  var e = tEntries().entries.filter(function (x) { return x.t === title; })[0];
  if (!e) { tDetail(title); return; }
  var body = '<div class="detail-section"><span class="detail-label label-desc">简介</span><div>' + tEsc(e.d) + '</div></div>'
    + '<div class="detail-section"><span class="detail-label label-desc">就诊科室</span><div>' + tEsc(e.p) + '</div></div>'
    + '<p style="font-size:12px;color:#8e8e93;margin:10px 0 0;">以上来自站内疾病库简介，仅用于理解概念，不作为诊断依据。完整词条（症状 / 病因 / 就医 / 治疗）请看腾讯医典。</p>'
    + '<p style="margin-top:14px;"><a style="color:#0071e3;font-weight:600;text-decoration:none;" target="_blank" rel="noopener" '
    + 'href="https://h5.baike.qq.com/mobile/search.html?search=' + encodeURIComponent(e.t) + '">去腾讯医典看完整词条 →</a></p>';
  var mt = document.getElementById('modal-title'), mb = document.getElementById('modal-body');
  if (mt && mb) {
    mt.innerText = e.t;
    mb.innerHTML = body;
    document.getElementById('modal-overlay').classList.add('show');
    document.getElementById('modal-content').classList.add('show');
    document.body.style.overflow = 'hidden';
  } else {
    window.open('https://h5.baike.qq.com/mobile/search.html?search=' + encodeURIComponent(e.t), '_blank');
  }
}

function triageDrop(term) {
  TRIAGE_STATE.removed.add(term);
  var q = document.getElementById('triage-input').value.trim();
  renderTriage(q, 'triage', TRIAGE_STATE.removed);
}

function setTriageMode(mode) {
  TRIAGE_STATE.mode = mode;
  var box = document.getElementById('search-mode-box');
  var tri = document.getElementById('triage-box');
  var b1 = document.getElementById('mode-triage');
  var b2 = document.getElementById('mode-search');
  if (box) box.style.display = (mode === 'search') ? 'block' : 'none';
  if (tri) tri.style.display = (mode === 'triage') ? 'block' : 'none';
  if (b1 && b2) {
    b1.classList.toggle('active', mode === 'triage');
    b2.classList.toggle('active', mode === 'search');
  }
  if (mode === 'search') {
    loadDiseaseData().then(performSearch).catch(function () {});
  } else {
    var q = document.getElementById('triage-input').value.trim();
    TRIAGE_STATE.removed = new Set();
    renderTriage(q, 'triage', TRIAGE_STATE.removed);
  }
}

function clearTriage() {
  var t = document.getElementById('triage-input');
  if (t) t.value = '';
  var s = document.getElementById('disease-search');
  if (s) s.value = '';
  TRIAGE_STATE.removed = new Set();
  var box = document.getElementById('disease-results');
  if (box) box.innerHTML = '<div class="search-tips">请选择科室或输入疾病名称查询。</div>';
}

function runTriage() {
  var q = document.getElementById('triage-input').value.trim();
  TRIAGE_STATE.removed = new Set();
  if (!q) { clearTriage(); return; }
  var box = document.getElementById('disease-results');
  if (!diseaseData) {
    if (box) box.innerHTML = '<div class="search-tips">⏳ 正在准备疾病知识库…</div>';
    loadDiseaseData().then(function () { renderTriage(q, 'triage', TRIAGE_STATE.removed); },
      function (err) {
        if (box) box.innerHTML = '<div class="search-tips" style="color:red;">⚠️ 加载失败: ' + tEsc(err.message) + '</div>';
      });
    return;
  }
  renderTriage(q, 'triage', TRIAGE_STATE.removed);
}

function triageSample(btn) {
  var t = document.getElementById('triage-input');
  if (!t) return;
  t.value = btn.textContent.trim();
  runTriage();
}
