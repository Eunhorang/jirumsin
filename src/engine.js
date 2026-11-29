
/* ── 숫자·글자 도우미 ─────────────────────── */
const WAGE_MIN = 10320;   // 2026년 최저임금(시간당)
const RATE = 0.05;        // 기회비용 계산에 쓰는 연 수익률 가정
// 앱 전체의 금액 한도: 분석, 저금통·보류 기록, 공유 링크, 백업이 모두 이 값을 쓴다.
// 구독은 1년 치를 기록하므로 월 요금은 그 12분의 1까지다.
const MAX_WON = 1e12;
const priceLimit = type => (type === 'sub' ? Math.floor(MAX_WON / 12) : MAX_WON);
const USES_MAX = 30;      // 구독의 월 이용 횟수 상한(영수증 슬라이더와 공유 링크가 같이 쓴다)
const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => Array.from(el.querySelectorAll(s));
const clamp = (n, a, b) => Math.min(b, Math.max(a, n));
const esc = s => String(s ?? '').replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
const comma = n => Math.round(n).toLocaleString('ko-KR');
const norm = s => String(s || '').toLowerCase().replace(/[\s·.,'"!?()[\]{}~\-_/+]+/g, '');
const REASON_LABEL = Object.fromEntries(REASONS);
const SINCE_LABEL = Object.fromEntries(SINCE);

function krw(n) {
  n = Math.round(n || 0);
  const sign = n < 0 ? '-' : '';
  n = Math.abs(n);
  if (n < 10000) return `${sign}${comma(n)}원`;
  if (n < 1000000) {
    const man = Math.floor(n / 10000), rest = n % 10000;
    return `${sign}${man}만${rest ? ' ' + comma(rest) + '원' : ' 원'}`;
  }
  if (n < 1e8) return `${sign}${comma(Math.round(n / 10000))}만 원`;
  const eok = Math.floor(n / 1e8), man = Math.round((n % 1e8) / 10000);
  return `${sign}${comma(eok)}억${man ? ' ' + comma(man) + '만' : ''} 원`;
}
function fmtPct(p) {
  if (p >= 10) return String(Math.round(p));
  if (p >= 1) return String(Math.round(p * 10) / 10);
  if (p >= 0.1) return String(Math.round(p * 100) / 100);
  return String(Number(p.toPrecision(2)));
}
function restPct(p) {
  const dec = p >= 1 ? 1 : p >= 0.1 ? 2 : 3;
  return String(Number((100 - p).toFixed(dec)));
}
function oneIn(p) {
  const n = 100 / p;
  if (p >= 95) return '거의 모든 사람';
  if (n < 10) return `10명 중 약 ${Math.round(p / 10)}명`;
  return `약 ${comma(Number(n.toPrecision(2)))}명 중 1명`;
}
function hm(h) {
  if (h < 1) return `${Math.max(1, Math.round(h * 60))}분`;
  if (h < 10) return `${Math.round(h * 10) / 10}시간`;
  return `${comma(h)}시간`;
}
function hasBatchim(word) {
  const s = String(word).trim().replace(/\([^)]*\)$/, '').trim();
  const ch = s[s.length - 1];
  if (!ch) return false;
  const code = ch.charCodeAt(0);
  if (code >= 0xAC00 && code <= 0xD7A3) return (code - 0xAC00) % 28 !== 0;
  if (/[0-9]/.test(ch)) return '013678'.includes(ch);
  if (/[a-z]/i.test(ch)) return 'lmnrLMNR'.includes(ch);
  return false;
}
const j = (word, pair) => { const [a, b] = pair.split('/'); return hasBatchim(word) ? a : b; };
const ownVerb = t => ({ sub: '구독하고 있어요', invest: '보유하고 있어요', exp: '한 해에 경험해요' }[t] || '가지고 있어요');
const ownVerbShort = t => ({ sub: '구독하는', invest: '보유한', exp: '한 해에 경험하는' }[t] || '가진');
// '만'은 드문 것(20% 미만)에만 붙인다. 흔한 걸 "~명만"이라고 하면 근거의 "흔해요"와 부딪힌다.
const onlyJ = p => p < 20 ? '만' : '이';
function hash(s) { let h = 2166136261; for (const ch of String(s)) { h ^= ch.codePointAt(0); h = Math.imul(h, 16777619); } return h >>> 0; }
function mulberry32(a) { return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }

/* ── 품목 찾기 ───────────────────────────── */
const KB = ITEMS.map(([id, kw, label, cat, own, low, high, kr, price, basis, extra]) =>
  ({ id, kws: kw.split('|').map(norm).filter(Boolean), label, cat, own, low, high, kr, price, basis, ...(extra || {}),
    nots: extra && extra.not ? extra.not.split('|').map(norm) : null }));
const WORDS = {
  invest: /주식|주가|종목|매수|투자|etf|코인|상장|공모|배당|채권|펀드|주주/,
  sub: /구독|멤버십|요금제|월정액|정기결제|이용권/,
  luxury: /명품|보석|주얼리|다이아|럭셔리|하이엔드|금반지|금목걸이/,
  exp: /여행|숙소|호텔|공연|콘서트|식사|코스요리|클래스|체험|티켓|항공/,
};
const isNear = (a, b) => (a === 'goods' && b === 'luxury') || (a === 'luxury' && b === 'goods');
function detectWords(n) {
  for (const t of ['invest', 'sub', 'luxury', 'exp']) if (WORDS[t].test(n)) return t;
  return null;
}
// 품목 찾기: 기본은 가장 긴 낱말이 이긴다. 그 위에 규칙 세 가지를 둔다.
// ① 부속품: 이름의 머리(마지막 낱말)가 부속품 낱말이면 본체가 아니라 기기 액세서리다(data-items.js의 ACC_WORDS).
//    본체 값을 쓰는 건 ACC_KEEP에 적은 조합과 ACC_KEEP_TYPES(명품·보석 브랜드)뿐이다.
// ② weak: 'luxury'(가방·신발): 명품·보석 브랜드가 함께 맞으면 브랜드가 먼저고('샤넬 숄더백'), 다른 품목과 같은 길이면 진다('캠핑 가방').
// ③ not: 이 낱말이 따로 쓰이거나 다른 품목 이름 앞에 붙으면 그 항목은 고르지 않는다('헤어 스타일러', '헤어스타일러').
//    낱말 경계로 본다: '헤어라인'의 '헤어'는 걸리지 않는다.
const ACC_WORDS_N = ACC_WORDS.split('|').map(norm).sort((p, q) => q.length - p.length);
const ACC_ENTRY = KB.find(e => e.acc);
const ALL_KWS = new Set(KB.flatMap(e => e.kws));
const BODY_KWS = KB.filter(e => !e.acc).flatMap(e => e.kws);
// 낱말로 나누고, 끝에 붙은 수량('2개', '3세트')은 머리로 보지 않는다
function tokensOf(text) {
  const t = String(text || '').toLowerCase().split(/[\s,·/()[\]+]+/).map(norm).filter(Boolean);
  while (t.length > 1 && /^\d+(개|세트|장|매|ea|pcs)?$/.test(t[t.length - 1])) t.pop();
  return t;
}
// 머리 낱말이 부속품이면 그 부속품 낱말을 돌려준다. 붙여 쓴 경우는 앞부분이 본체 이름일 때만 인정한다('스틸케이스', '후지필름'은 아니다).
function accHead(tokens) {
  const h = tokens[tokens.length - 1] || '';
  for (const w of ACC_WORDS_N) {
    if (h === w) return w;
    if (h.length > w.length && h.endsWith(w)) {
      const p = h.slice(0, -w.length);
      if (p === '폰' || BODY_KWS.some(k => p.startsWith(k))) return w;
    }
  }
  return null;
}
const notHit = (e, tokens) => !!e.nots && tokens.some(t => e.nots.some(w => t === w || (t.startsWith(w) && ALL_KWS.has(t.slice(w.length)))));
function classify(text, choice) {
  const n = norm(text), tokens = tokensOf(text);
  const hint = choice !== 'auto' ? choice : detectWords(n);
  const hits = [];
  for (const e of KB) {
    if (notHit(e, tokens)) continue;
    let kw = '';
    for (const k of e.kws) if (k.length > kw.length && n.includes(k)) kw = k;
    if (!kw) continue;
    const t = CATS[e.cat].type, len = kw.length;
    let score = len * 10 - (e.weak ? 1 : 0);
    if (hint) score += t === hint ? 6 : isNear(t, hint) ? 0 : -6;
    hits.push({ e, kw, len, score, t });
  }
  const top = list => list.reduce((b, h) => (!b || h.score > b.score ? h : b), null);
  let best;
  const acc = accHead(tokens);
  if (acc) {
    const bodies = hits.filter(h => !h.e.acc);
    // ACC_KEEP(예: 전기차 + 충전기)은 그 본체 말고 다른 본체(물건·명품)가 입력에 없을 때만 쓴다.
    // '전기차 애플워치 충전기'처럼 다른 충전 대상이 적혀 있으면 일반 부속품 규칙을 따른다.
    const pair = bodies.filter(h => ACC_KEEP.some(([w, ids]) => norm(w) === acc && ids.includes(h.e.id)));
    // 예외 본체의 낱말을 지운 나머지에서 다른 본체를 찾는다('전기자동차' 안의 '자동차'는 다른 본체가 아니다)
    let rest = n;
    for (const k of pair.flatMap(h => h.e.kws).sort((p, q) => q.length - p.length)) rest = rest.split(k).join(' ');
    const others = bodies.filter(h => !pair.includes(h) && (h.t === 'goods' || h.t === 'luxury') && h.e.kws.some(k => rest.includes(k)));
    const keep = top([...bodies.filter(h => ACC_KEEP_TYPES.includes(h.t)), ...(others.length ? [] : pair)]);
    best = keep || { e: ACC_ENTRY };
  } else {
    best = top(hits);
    const lux = top(hits.filter(h => h.t === 'luxury' && !h.e.weak));
    if (best && best.e.weak === 'luxury' && lux) best = lux;
  }
  let entry = best ? best.e : null;
  let type = choice !== 'auto' ? choice : entry ? CATS[entry.cat].type : hint || 'goods';
  if (entry && !(CATS[entry.cat].type === type || isNear(CATS[entry.cat].type, type))) entry = null;
  if (entry) type = CATS[entry.cat].type;
  return { entry, type, cat: entry ? entry.cat : GENERIC_CAT[type] };
}

/* ── 세계 보유율 ─────────────────────────── */
function ownGuess(type, price) {
  let pct;
  if (type === 'sub') { const m = price || 10000; pct = m < 5000 ? 5 : m < 15000 ? 3 : m < 40000 ? 1.2 : m < 100000 ? 0.6 : 0.2; }
  else if (type === 'exp') { const p = price || 300000; pct = p < 100000 ? 15 : p < 500000 ? 5 : p < 3000000 ? 2 : 0.5; }
  else {
    const p = price || 300000;
    const tiers = [[30000, 30], [100000, 15], [300000, 7], [1000000, 3], [3000000, 1.2], [10000000, 0.4], [30000000, 0.15], [100000000, 0.04], [Infinity, 0.01]];
    pct = tiers.find(([lim]) => p < lim)[1];
  }
  return { pct, low: pct / 3, high: pct * 2.5 };
}
function ownership(m, price) {
  const e = m.entry || (m.type === 'invest' ? KB.find(x => x.id === 'stock') : null);
  // 생필품이나 목적지 없는 여행처럼 '몇 %가 가졌나'로 견줄 수 없는 품목은 숫자 대신 문장으로 보여 준다
  if (e && e.ownNote) return { none: true, note: e.ownNote, basic: !!e.basic, basis: e.basis, ref: e.label, pct: null, low: null, high: null, kr: null, conf: '낮음', broad: false };
  if (e) {
    const ratio = (e.high - e.low) / e.own;
    let conf = ratio <= .25 ? '높음' : ratio <= .8 ? '보통' : '낮음';
    if (/대략/.test(e.basis)) conf = '낮음';
    return { pct: e.own, low: e.low, high: e.high, kr: e.kr, basis: e.basis, conf, ref: e.label, broad: !m.entry };
  }
  const g = ownGuess(m.type, price);
  return { ...g, kr: null, conf: '낮음', ref: null, broad: true,
    basis: '사전에 없는 품목이라 가격대가 비슷한 물건의 보급률로 어림했어요.' };
}

/* ── 돈 계산 ────────────────────────────── */
function costParams(m) {
  const c = CATS[m.cat], e = m.entry || {};
  return {
    dep1: e.dep1 ?? c.dep1 ?? .4, depN: c.depN ?? .2, life: c.life ?? 3, uses: c.uses ?? 50, per: c.per || 'use',
    hiddenRatio: e.hidden ?? c.hidden ?? 0, hiddenT: e.hidden != null ? e.hiddenT : c.hiddenT || '', hiddenList: null,
    thrill: c.thrill ?? 14, usesM: c.usesM ?? 8, mdd: e.mdd ?? c.mdd ?? null, mddNote: e.note || null, fee: c.fee ?? 0,
  };
}
function computeMoney(a) {
  const c = a.cost, inp = a.input, wage = inp.wage || WAGE_MIN, m = { wage };
  if (a.type === 'sub') {
    const M = a.price, usesM = clamp(Math.round(inp.usesM || c.usesM || 8), 1, USES_MAX);
    Object.assign(m, { M, usesM, y1: M * 12, y5: M * 60, y10: M * 120, perUse: M / usesM, base: M * 12,
      fvSub: M * ((Math.pow(1 + RATE / 12, 120) - 1) / (RATE / 12)) });
    m.hours = m.y1 / wage;
  } else if (a.type === 'invest') {
    const A = a.price, mdd = clamp(c.mdd ?? .5, .05, .99);
    Object.assign(m, { A, mdd, after: A * (1 - mdd), recover: Math.round((1 / (1 - mdd) - 1) * 100), feeAmt: A * c.fee, base: A });
    m.hours = A / wage;
  } else {
    const P = a.price, life = Math.max(1, c.life);
    const hiddenTotal = c.hiddenList ? c.hiddenList.reduce((s, h) => s + h.v, 0) : P * c.hiddenRatio;
    const sold = c.dep1 < .99;
    const resale1 = sold ? P * (1 - c.dep1) : 0;
    const resaleEnd = sold ? P * (1 - c.dep1) * Math.pow(1 - c.depN, life - 1) : 0;
    const tco = P + hiddenTotal, gone = tco - resaleEnd;
    Object.assign(m, { P, life, hiddenTotal, resale1, resaleEnd, tco, gone, base: P,
      perDay: gone / (life * 365), perUse: gone / Math.max(1, c.uses * life), fv10: P * Math.pow(1 + RATE, 10) });
    m.hours = P / wage;
  }
  a.money = m;
}

/* ── 충동 지수 ───────────────────────────── */
const RS_PTS = { sale: 12, everyone: 12, stress: 16, reward: 10, limited: 16, rising: 18, sns: 12, upgrade: 6, need: -18, gift: -6 };
const SINCE_PTS = { today: 22, days: 10, weeks: 0, months: -12 };
const TYPE_PTS = { luxury: [8, '명품·보석은 충동이 큰 편'], invest: [6, '투자는 감정이 끼기 쉬움'], sub: [2, '구독은 해지를 미루기 쉬움'], exp: [-6, '경험 소비는 만족이 오래감'] };
const CAT_PTS = { gacha: [12, '뽑기 구조'], lev: [10, '레버리지 상품'], crypto: [6, '변동성이 큰 자산'], etf: [-14, '분산 투자 상품'] };
function levelOf(s, type) {
  const buy = type === 'invest' ? '매수' : '결제';
  if (s >= 70) return { key: 'stop', stamp: `${buy}\n중지`, head: '지름신이 강림했어요', line: `오늘은 ${buy} 버튼에서 손을 떼세요. 이 마음은 내일이면 꽤 식어 있을 거예요.` };
  if (s >= 50) return { key: 'hold', stamp: '72시간\n보류', head: '72시간만 재워 두세요', line: '사고 싶은 마음은 진짜예요. 사흘 뒤에도 같은 마음인지 확인해 봐요.' };
  if (s >= 30) return { key: 'think', stamp: '재고\n요망', head: '한 번 더 따져 볼 만해요', line: '충동이 크진 않아요. 아래 숫자들을 보고 결정해도 늦지 않아요.' };
  // 통과 문구도 종류에 맞춘다. 투자는 사라고 권하지 않는다.
  if (type === 'invest') return { key: 'ok', stamp: '통과', head: '계획에 가까운 결정이에요', line: '충동보다는 계획에 가까워 보여요. 잃어도 생활에 지장 없는 돈인지만 한 번 더 확인하세요.' };
  const tip = type === 'sub' ? '요금제를 비교하고, 해지할 날짜를 정해 두고 시작하세요.' : type === 'exp' ? '날짜와 값을 비교해 보고 결제하세요.' : '최저가와 중고부터 확인하고 사세요.';
  return { key: 'ok', stamp: '통과', head: '필요에 가까운 소비예요', line: `충동보다는 필요에 가까워 보여요. ${tip}` };
}
function scoreAndLevel(a) {
  const inp = a.input, parts = [['기본값', 30]];
  for (const r of inp.reasons) if (RS_PTS[r]) parts.push([REASON_LABEL[r], RS_PTS[r]]);
  if (SINCE_PTS[inp.since]) parts.push([SINCE_LABEL[inp.since], SINCE_PTS[inp.since]]);
  if (inp.similar) parts.push(['비슷한 걸 이미 가지고 있음', 14]);
  if (TYPE_PTS[a.type]) parts.push([TYPE_PTS[a.type][1], TYPE_PTS[a.type][0]]);
  if (CAT_PTS[a.cat]) parts.push([CAT_PTS[a.cat][1], CAT_PTS[a.cat][0]]);
  const h = a.money.hours;
  if (h > 480) parts.push(['석 달 치 넘는 노동', 12]);
  else if (h > 160) parts.push(['한 달 치 넘는 노동', 8]);
  else if (h < 4) parts.push(['반나절도 안 되는 노동', -6]);
  a.score = clamp(Math.round(parts.reduce((s, p) => s + p[1], 0)), 3, 97);
  a.parts = parts;
  a.level = levelOf(a.score, a.type);
}

/* ── 구매 심리 ───────────────────────────── */
function localPsych(a) {
  const inp = a.input, s = {};
  const add = (k, v) => { s[k] = (s[k] || 0) + v; };
  for (const [k, v] of Object.entries(CATS[a.cat].psy || {})) add(k, v);
  for (const r of inp.reasons) for (const [k, v] of Object.entries(TRIG[r] || {})) add(k, v);
  if (inp.since === 'today') { add('fomo', 15); add('emotion', 10); }
  if (inp.since === 'days') add('fomo', 5);
  if (inp.similar) { add('upgrade', 20); add('adapt', 10); }
  const damp = inp.reasons.includes('need') ? .8 : 1;
  const list = Object.entries(s).map(([id, v]) => ({ id, n: PSY[id][0], s: clamp(Math.round(v * damp), 8, 95), d: PSY[id][1] }));
  list.sort((x, y) => y.s - x.s);
  const top = list.filter(x => x.s >= 25).slice(0, 4);
  return top.length >= 3 ? top : list.slice(0, 3);
}

/* ── 사면 안 되는 이유 ───────────────────── */
// 영수증(가격·숨은 비용·되팔 때·노동 시간·10년 뒤), 보유율, 설렘 그래프가 이미 숫자를 보여 주므로
// 이유는 그 숫자를 되풀이하지 않고 다른 각도(습관, 상황, 스스로 해 볼 질문)로 말한다.
const R = {
  upgradeGap: a => (a.cat === 'phone' || a.cat === 'device') ? { t: '체감 차이는 광고보다 작아요', d: `새 모델과 1~2년 된 모델의 일상 사용 차이는 크지 않아요. ${a.input.similar ? '지금 기기가 멀쩡하다면 ' : ''}배터리 교체나 저장공간 정리로 충분할 수도 있어요.` } : null,
  dep: a => (a.money.P && a.cost.dep1 > .1 && a.cost.dep1 < .99) ? { t: `첫해에 값의 ${Math.round(a.cost.dep1 * 100)}%가 빠져요`, d: '포장을 뜯는 순간 새것은 중고가 돼요. 1년쯤 된 중고나 리퍼를 고르면 그 첫해 하락을 다른 사람이 대신 치른 값으로 살 수 있어요.' } : null,
  noresale: a => (a.money.P && a.cost.dep1 >= .99 && a.type === 'goods') ? { t: '되팔 수도 없어요', d: '쓰고 나면 돌려받을 돈이 거의 없어요. 중고로 팔기도, 다른 사람에게 넘기기도 어려운 물건이에요.' } : null,
  thrill: a => (a.cost.thrill && a.type !== 'invest') ? { t: '설렘은 결제한 날이 가장 커요', d: '갖고 싶은 마음이 가장 큰 지금이 판단하기에는 가장 나쁜 때이기도 해요. 장바구니에 넣어 두고 며칠 뒤에 다시 보면 그때 마음이 진짜에 가까워요.' } : null,
  hours: a => a.money.hours < 1 ? null : { t: '그 시간만큼 더 일할 수 있나요?', d: `영수증의 노동 시간을 떠올려 보세요. 그만큼 ${a.type === 'sub' ? '해마다 ' : ''}일해서 번 돈과 바꿀 만한지는 내가 가장 잘 알아요.` },
  opp: a => (a.type !== 'invest' && a.type !== 'sub' && a.money.base >= 100000) ? { t: '안 쓴 돈은 선택지로 남아요', d: '지금 쓰지 않은 돈은 나중에 정말 원하는 일이 생겼을 때 고를 수 있는 여유가 돼요. 저금통에 목표를 정해 두면 참은 돈이 어디로 가는지 눈에 보여요.' } : null,
  similar: a => a.input.similar ? { t: '이미 비슷한 게 있어요', d: '지금 가진 것으로 해결되는 부분이 많다면, 같은 기능에 돈을 두 번 내는 셈이에요.' } : null,
  sale: () => ({ t: '할인은 덜 쓰는 거지 버는 게 아니에요', d: '얼마를 아꼈는지보다 얼마를 쓰는지가 중요해요. 할인이 끝나도 사고 싶을지 생각해 보세요. 사지 않으면 100% 할인이에요.' }),
  stress: () => ({ t: '기분은 결제보다 빨리 돌아와요', d: '스트레스로 하는 소비는 결제하는 순간이 만족의 꼭대기예요. 카드 명세서가 나올 때 다시 스트레스가 되기 쉬워요.' }),
  limited: () => ({ t: '"지금 아니면"은 판매 전략이에요', d: '품절 임박, 마감 세일, 한정판은 생각할 시간을 빼앗는 장치예요. 정말 필요하면 기회는 또 와요.' }),
  everyone: () => ({ t: "'다들'은 내 주변 이야기예요", d: '주변과 피드에 자주 보이면 모두 가진 것처럼 느껴져요. 대개는 내가 보는 범위가 좁아서 생기는 착시예요.' }),
  sns: () => ({ t: '알고리즘은 당신의 지갑을 알아요', d: '추천 영상과 광고에 자주 보이면 원래 없던 욕구가 생겨요. 영상 속 모습은 잘 연출된 장면이에요.' }),
  reward: () => ({ t: '보상이 매번 결제일 필요는 없어요', d: '수고한 나를 챙기는 건 좋아요. 다만 보상이 늘 결제라면 다음 보상은 더 비싼 걸 원하게 돼요.' }),
  gift: () => ({ t: '선물은 크기보다 마음이에요', d: '받는 사람이 정말 원하는 물건인지 먼저 확인해 보세요. 비싼 선물은 받는 사람에게도 부담이 될 수 있어요.' }),
  ownRare: a => !a.own.none && a.own.pct < 5 ? { t: '없어도 잘 사는 사람이 대부분이에요', d: '없어서 불편한 게 아니라 있으면 좋겠다는 마음이라면 서두를 이유가 없어요. 갖고 싶은 마음은 기다려도 사라지지 않아요.' } : null,
  ownCommon: a => (a.own.none ? a.own.basic : a.own.pct >= 30) ? { t: '흔한 물건, 바꿔도 일상은 비슷해요', d: '새로 사도 하루하루가 크게 달라지지는 않아요. 지금 가진 것이 제 몫을 하고 있다면, 바꿀 이유를 먼저 적어 보세요.' } : null,
  sub10: () => ({ t: '요금은 오르기도 해요', d: '구독료는 몇 년에 한 번씩 오르는 일이 흔해요. 자동 결제로 이어지면 오른 값도 모르는 사이에 나가요.' }),
  subUse: () => ({ t: '지난달에 몇 번 썼나요?', d: '시청 기록이나 결제 내역을 열어 지난달 실제로 쓴 횟수를 세어 보세요. 생각보다 적다면 필요한 달에만 결제하는 편이 나아요.' }),
  subInertia: () => ({ t: '구독은 잊어버릴 때 돈을 벌어요', d: '무료 체험 뒤 자동 결제, 찾기 어려운 해지 메뉴는 흔한 방식이에요. 가입하기 전에 해지할 날짜부터 정해 두세요.' }),
  mdd: () => ({ t: '떨어질 때 버틸 수 있나요?', d: '큰 하락은 숫자로 볼 때보다 겪을 때 훨씬 견디기 어려워요. 반 토막 난 계좌를 보고도 팔지 않을 자신이 없다면 금액부터 줄여 보세요.' }),
  rising: a => a.input.reasons.includes('rising') ? { t: '오를 때 사고 싶은 건 모두 같아요', d: '많이 오른 뒤에 관심이 생기는 건 자연스럽지만, 개인 투자자가 손실을 보는 가장 흔한 패턴이기도 해요.' } : null,
  daytrade: () => ({ t: '개인 단타의 성적표', d: '브라질 연구(2019)에서 300일 넘게 데이트레이딩한 개인의 97%가 손실을 봤어요. 미국 대형주 액티브 펀드도 15년 동안 약 90%가 지수를 이기지 못했어요(S&P SPIVA).' }),
  etfOk: () => ({ t: '분산 투자 자체는 나쁘지 않아요', d: '지수 ETF를 정해진 날 나눠 사는 건 충동 매수와 거리가 먼 방법이에요. 다만 한 번에 큰돈을 넣거나 레버리지 상품을 고르는 건 다른 이야기예요.' }),
  levDecay: () => ({ t: '레버리지는 기다릴수록 불리해요', d: '오르내림이 반복되면 지수가 제자리여도 레버리지 상품은 가치가 깎여요. 오래 들고 있는 데는 맞지 않아요.' }),
  luxResale: () => ({ t: '되팔 때는 정가가 아니에요', d: '일부 인기 모델을 빼면 명품의 중고가는 정가보다 낮아요. "재테크"라는 말은 소수 모델에만 맞아요.' }),
  diamond: () => ({ t: '다이아몬드는 되팔기 어려워요', d: '소매가에 유통 마진이 크게 붙어 있어서, 되팔 때는 산 값의 절반도 받기 어려운 경우가 많아요.' }),
  goldVat: a => a.entryId === 'gold_bar'
    ? { t: '사는 순간 10%가 빠져요', d: '골드바를 살 때는 부가가치세 10%와 수수료가 붙어요. 금값이 그만큼 올라야 겨우 본전이에요.' }
    : { t: '공임비는 돌려받지 못해요', d: '금 장신구 값에는 디자인과 세공 비용이 붙어 있어요. 되팔 때는 금 시세만 쳐 줘요.' },
  carCost: () => ({ t: '차값보다 무서운 유지비', d: '보험료·자동차세·연료비·정비·주차비는 차를 타지 않는 날에도 나가요. 차값은 한 번이지만 유지비는 매달 고정비로 남아요.' }),
  hidden: a => (a.money.P && a.money.hiddenTotal >= a.money.P * .15 && a.cost.hiddenT) ? { t: '숨은 비용이 따라와요', d: `${a.cost.hiddenT} 같은 돈은 결제 화면에 보이지 않다가 ${a.type === 'exp' ? '그 자리에서' : '쓰는 동안'} 조금씩 나가요. 처음 값만 보고 정하면 예산을 넘기기 쉬워요.` } : null,
  gacha: () => ({ t: '확률은 당신 편이 아니에요', d: '뽑기는 원하는 게 나올 때까지 쓴 돈이 계속 늘어나는 구조예요. 서비스가 끝나면 아이템도 함께 사라져요.' }),
  expDebt: () => ({ t: '경험은 남지만 카드값도 남아요', d: '물건보다 경험이 만족을 오래 준다는 연구가 많아요. 그래도 할부로 떠나면 돌아온 뒤의 나에게 부담을 넘기게 돼요.' }),
  gearFirst: () => ({ t: '장비가 실력을 만들지 않아요', d: '취미를 시작하면서 비싼 장비부터 사면 몇 번 쓰고 보관만 하게 되기 쉬워요. 대여나 중고로 먼저 시작해 보세요.' }),
  kpopRandom: () => ({ t: '랜덤 포토카드는 뽑기예요', d: '원하는 멤버가 나올 때까지 여러 장 사게 만드는 구조예요. 응원은 스트리밍과 공연으로도 충분히 전해져요.' }),
  trendFade: () => ({ t: '유행은 카드값보다 빨리 지나가요', d: '유행하는 옷과 신발은 한두 시즌이면 손이 덜 가요. 오래 입을 수 있는 디자인인지 보세요.' }),
  beautyStock: () => ({ t: '다 쓰기 전에 사면 쌓여요', d: '화장품과 영양제는 유통기한이 있어요. 서랍 속에 쓰다 만 제품이 몇 개인지 먼저 세어 보세요.' }),
};
const USER_R = ['stress', 'limited', 'everyone', 'sale', 'sns', 'reward', 'gift'];
function localReasons(a) {
  const rs = CATS[a.cat].rs, inp = a.input;
  const order = [rs[0], ...USER_R.filter(r => inp.reasons.includes(r)), 'similar', ...rs.slice(1), 'ownRare', 'ownCommon', 'hours', 'opp'];
  const out = [], seen = new Set();
  for (const k of order) {
    if (seen.has(k) || !R[k]) continue;
    seen.add(k);
    const r = R[k](a);
    if (r) out.push(r);
    if (out.length === 4) break;
  }
  return out;
}

/* ── 잘 사는 법 (통과 판정) ─────────────── */
// 통과 판정이면 사지 말아야 할 이유 대신 덜 내고 잘 사는 방법을 보여 준다. 투자는 권유가 되지 않게 이 목록을 쓰지 않는다.
const USED_PICK = { phone: '상태 좋은 중고나 공식 리퍼 제품', device: '상태 좋은 중고나 공식 리퍼 제품', console: '상태 좋은 중고 본체', appliance: '전시 상품이나 공식 리퍼 제품', fashion: '상태 좋은 중고·빈티지', car: '인증 중고차' };
const BW = {
  price: a => a.type === 'sub' ? { t: '요금제부터 비교해요', d: '같은 서비스도 연간 결제, 가족·듀오 요금제, 통신사 결합에 따라 값이 달라져요. 내 쓰임에 맞는 요금제를 고르세요.' }
    : a.type === 'exp' ? { t: '날짜와 예약처를 비교해요', d: '같은 여행·공연·식사도 요일과 시기, 예약처에 따라 값이 꽤 달라요. 두세 군데만 비교해도 차이가 보여요.' }
    : { t: '최저가부터 비교해요', d: '같은 모델도 판매처와 시기에 따라 값이 달라요. 두세 곳만 비교해도 차이가 보여요.' },
  gift: a => a.input.reasons.includes('gift') ? { t: '받는 사람 취향부터 확인해요', d: '정말 갖고 싶어 하는 건지, 교환할 수 있는지 미리 알아 두면 선물이 서랍에 들어가지 않아요.' } : null,
  used: a => {
    if ((a.type !== 'goods' && a.type !== 'luxury') || !(a.cost.dep1 > .1 && a.cost.dep1 < .99)) return null;
    const pick = USED_PICK[a.cat] || (a.type === 'luxury' ? '정품 인증을 받은 중고' : '상태 좋은 중고');
    return { t: '중고도 살펴봐요', d: `새것은 1년이면 값의 약 ${Math.round(a.cost.dep1 * 100)}%가 빠져요. ${pick}${j(pick, '을/를')} 고르면 그만큼 아낄 수 있어요.` };
  },
  refund: a => a.type === 'sub' ? { t: '해지할 날짜를 정해 둬요', d: '무료 체험이 끝나는 날과 해지 메뉴를 미리 확인해 두면, 덜 쓰게 됐을 때 바로 멈출 수 있어요.' }
    : a.type === 'exp' ? { t: '취소·환불 규정을 확인해요', d: '일정이 바뀔 때를 대비해, 언제까지 얼마를 돌려받을 수 있는지 결제 전에 확인해 두세요.' }
    : { t: '반품·교환 조건을 확인해요', d: '받아 보고 생각과 다를 때 돌려보낼 수 있게, 반품 기한과 배송비를 누가 내는지 결제 전에 확인해 두세요.' },
  resell: a => a.input.similar && a.type !== 'sub' && a.type !== 'exp' ? { t: '쓰던 건 팔거나 물려줘요', d: '비슷한 걸 이미 가지고 있다면, 쓰던 걸 중고로 팔거나 필요한 사람에게 주세요. 실제로 드는 돈과 짐이 함께 줄어요.' } : null,
  perUse: a => a.type === 'sub' ? { t: '자주 쓸수록 본전이에요', d: '한 달에 몇 번 쓸지 정해 두고, 그보다 덜 쓰는 달이 이어지면 잠깐 쉬어 가세요.' } : null,
  exp: a => a.type === 'exp' ? { t: '경험은 만족이 오래가요', d: '물건보다 경험이 만족을 오래 준다는 연구가 많아요. 사진보다 그 순간을 즐기는 데 마음을 써 보세요.' } : null,
  cash: a => a.type !== 'sub' && a.money.hours >= 40 ? { t: '할부 없이 낼 수 있는지 봐요', d: '일시불로 낼 수 있는 범위라면 다음 달 카드값이 가벼워요. 할부가 필요하다면 몇 달 모은 뒤에 사도 늦지 않아요.' } : null,
};
function buyWell(a) {
  return ['price', 'gift', 'used', 'refund', 'resell', 'perUse', 'exp', 'cash'].map(k => BW[k](a)).filter(Boolean).slice(0, 4);
}

/* ── 미래의 나에게서 온 편지 ─────────────── */
// 노동 시간·설렘 일수·'사실 원하는 것'은 영수증과 구매 심리에서 이미 말하므로, 편지는 1년 뒤에 돌아본 장면으로 말한다.
const LETTER_LOOK = [
  // [고른 이유, 1년 뒤에 돌아보는 한 문장]. 앞에 있는 이유가 먼저다.
  ['limited', "'지금 아니면 끝'이라던 그 기회, 그 뒤로도 몇 번이나 다시 왔어."],
  ['sale', '그 할인, 알고 보니 철마다 돌아오더라.'],
  ['stress', '그날 힘들었던 건 기억나는데, 뭘 사려 했는지는 이제 가물가물해.'],
  ['everyone', '다들 가졌다던 그거, 지금은 아무도 얘기를 안 해.'],
  ['sns', '피드에서 자꾸 보이던 그 장면, 이제는 다른 광고로 바뀌었어.'],
  ['reward', '돌아보면 그때 나한테 필요했던 보상은 푹 쉬는 하루였던 것 같아.'],
  ['upgrade', '쓰던 걸 조금 손보니까 생각보다 오래 버텼어.'],
];
function localLetter(a) {
  const n = a.name, ok = a.level.key === 'ok', L = ['안녕, 1년 뒤의 나야.'], rs = a.input.reasons, gift = rs.includes('gift');
  if (gift) L.push(`그때 ${n}${j(n, '을/를')} 고르느라 한참 고민했지. 돌아보면 기억에 남은 건 값보다 마음이었어.`);
  else if (ok) {
    // 통과 판정이면 '사실 원한 건 다른 것'이라고 단정하지 않고, 따져 보고 고른 걸 응원한다. 투자는 결과를 장담하지 않는다.
    if (a.type === 'invest') L.push(`그때 ${n}${j(n, '을/를')} 서두르지 않고 따져 봤던 거 기억나?`);
    else {
      L.push(`그때 ${n}${j(n, '을/를')} ${a.type === 'sub' ? '시작하기' : '결제하기'} 전에 한 번 더 따져 봤던 거 기억나?`);
      L.push(a.type === 'exp' ? '덕분에 그날 얘기를 지금도 즐겁게 꺼내.' : a.type === 'sub' ? '덕분에 쓸 만큼만 쓰고, 안 쓸 때는 바로 멈출 수 있었어.' : '덕분에 지금도 아깝지 않게 잘 쓰고 있어.');
    }
    if (a.money.hours >= 8) L.push(a.type === 'invest' ? '일해서 모은 돈이라 더 신중했지.' : '일해서 번 돈이라 더 꼼꼼히 골랐지.');
  } else {
    if (a.type === 'invest') L.push(`그때 ${n}${j(n, '을/를')} 살까 말까 차트를 몇 번이나 새로고침했지.`);
    else if (a.type === 'sub') L.push(`그때 ${n} 결제 버튼 앞에서 잠깐 멈췄던 거 기억나?`);
    else L.push(`그때 ${n}${j(n, '을/를')} 장바구니에 넣고 한참 고민했던 거 기억나?`);
    const look = a.type === 'invest' ? null : LETTER_LOOK.find(([r]) => rs.includes(r));
    L.push(look ? look[1] : a.type === 'invest' ? '급하게 정한 결정일수록 나중에 다시 보면 이유가 잘 떠오르지 않더라.' : '몇 주 지나니까 그렇게 갖고 싶던 마음이 잘 기억나지 않아.');
  }
  if (!ok) L.push('딱 사흘만 기다려 줘. 그래도 필요하면 그때 사도 늦지 않으니까.');
  else L.push(a.type === 'invest' ? '정해 둔 원칙대로 하는 거라면 괜찮아. 남들이 몰릴 때 서두르지만 않으면 돼.'
    : a.type === 'sub' ? '필요한 거라면 구독해도 괜찮아. 대신 요금제는 꼭 비교하고.'
    : a.type === 'exp' ? '원하던 경험이라면 해도 괜찮아. 대신 날짜와 값은 꼭 비교하고.'
    : '필요한 거라면 사도 괜찮아. 대신 최저가는 꼭 확인하고.');
  return L.join(' ');
}

/* ── 기본 추정 분석 ──────────────────────── */
function analyzeLocal(inp) {
  const m = classify(inp.item, inp.type);
  const e = m.entry, known = inp.price != null && inp.price > 0;
  const a = {
    source: 'local', input: inp, name: inp.item.trim(), entryId: e ? e.id : null, label: e ? e.label : null,
    type: m.type, cat: m.cat,
    price: known ? inp.price : (e && e.price) || DEFAULT_PRICE[m.type],
    priceSource: known ? 'user' : (e && e.price) ? 'kb' : 'default',
    cost: costParams(m), ai: {},
  };
  a.own = ownership(m, a.price);
  computeMoney(a);
  scoreAndLevel(a);
  a.line = a.level.line;
  a.psych = localPsych(a);
  a.want = inp.reasons.includes('gift') ? '마음을 제대로 전하는 것' : WANT[a.psych[0] && a.psych[0].id] || '새것의 신선함';
  a.reasons = localReasons(a);
  a.alts = CATS[a.cat].alts.slice(0, 4).map(([t, d]) => ({ t, d }));
  a.letter = localLetter(a);
  return a;
}
