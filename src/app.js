
/* ── 기록 저장 (이 브라우저에만) ─────────── */
const STORE_KEY = 'jirumsin.v1';
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
// done: 보류함에서 처리한(참음·삼·취소) 보류의 id. 옛 백업을 합칠 때 같은 보류가 되살아나지 않게 남긴다.
// guessed: 합칠 때 이름·금액이 같아서 '처리한 것 같다'고 추정해 뺀 보류의 id. 실제 처리 기록이 아니라서 다음 합치기에서도 다시 묻는다.
const emptyState = () => ({ jar: [], bought: [], wait: [], goal: null, done: [], guessed: [] });
const ID_RE = /^[0-9a-z_-]{1,40}$/i;
// 사생활 보호 모드나 막힌 iframe에서는 localStorage를 읽기만 해도 오류가 나거나, 쓰기가 늘 실패한다
const STORE_OK = (() => {
  try { const k = STORE_KEY + '.test'; localStorage.setItem(k, '1'); localStorage.removeItem(k); return true; } catch (e) { return false; }
})();
// 저장된 기록(또는 가져온 백업)을 한 건씩 검사해, 모양이 어긋난 값이 화면을 깨뜨리지 않게 고쳐 담는다
const REC_TYPES = ['goods', 'sub', 'luxury', 'invest', 'exp'];
const cleanStr = (v, max) => typeof v === 'string' ? v.replace(/[\u0000-\u001f\u007f]+/g, ' ').trim().slice(0, max) : '';
const cleanNum = (v, lo, hi) => { const n = typeof v === 'string' && v.trim() !== '' ? Number(v) : v; return typeof n === 'number' && Number.isFinite(n) ? clamp(n, lo, hi) : null; };
function cleanList(v, kind) {
  if (!Array.isArray(v)) return [];
  const out = [], seen = new Set(), now = Date.now(), T0 = Date.UTC(2020, 0, 1);
  for (const x of v) {
    if (!x || typeof x !== 'object') continue;
    const name = cleanStr(x.name, 60);
    if (!name) continue;
    const at = cleanNum(x.at, T0, now + 864e5) ?? now, amount = Math.round(cleanNum(x.amount, 0, MAX_WON) ?? 0);
    // id가 없는 옛 기록은 내용으로 id를 만든다. 같은 백업을 두 번 가져와도 같은 id가 되어 늘지 않는다.
    let id = cleanStr(x.id, 40).replace(/[^0-9a-z_-]/gi, '') || 'r' + hash(`${kind}|${name}|${amount}|${at}|${x.until}`).toString(36);
    // 같은 목록 안의 중복 id는 끝에 번호를 붙여 고치되, 고친 id도 40자 한도를 지킨다(다시 가져올 때 버려지지 않게)
    if (seen.has(id)) { let k = 2, f; while (seen.has(f = id.slice(0, 40 - String(k).length - 1) + '-' + k)) k++; id = f; }
    seen.add(id);
    const r = { id, name, amount, at };
    if (kind === 'wait') {
      r.type = REC_TYPES.includes(x.type) ? x.type : 'goods';
      r.until = cleanNum(x.until, at, at + 400 * 864e5) ?? at + 72 * 3600e3;
      const ext = cleanNum(x.ext, 0, 999);
      if (ext) r.ext = Math.round(ext);
    }
    if (kind === 'bought' && x.need === true) r.need = true;
    // 보류함에서 처리해 생긴 기록이면 원래 보류 id를 남긴다
    if (kind !== 'wait' && typeof x.from === 'string' && ID_RE.test(x.from)) r.from = x.from;
    out.push(r);
  }
  return out;
}
// 금액 한도(MAX_WON)보다 큰 값은 한도로 맞춘다. 이전 버전에서 저장했거나 이전 버전 백업에 든 큰 금액에 함께 쓰는 정책이고,
// 백업을 가져올 때는 몇 건을 맞췄는지 확인 화면에 알린다. 새로 적는 금액은 입력하는 자리에서 막는다.
function cleanGoal(g) {
  if (!g || typeof g !== 'object') return null;
  const name = cleanStr(g.name, 30), amount = Math.round(cleanNum(g.amount, 0, MAX_WON) ?? 0);
  return name && amount > 0 ? { name, amount } : null;
}
const cleanDone = v => Array.isArray(v) ? [...new Set(v.filter(x => typeof x === 'string' && ID_RE.test(x)))] : [];
const cleanState = s => ({ jar: cleanList(s.jar, 'jar'), bought: cleanList(s.bought, 'bought'), wait: cleanList(s.wait, 'wait'), goal: cleanGoal(s.goal), done: cleanDone(s.done), guessed: cleanDone(s.guessed) });
function loadState() {
  let raw = null;
  try { raw = localStorage.getItem(STORE_KEY); } catch (e) { return emptyState(); }
  if (!raw) return emptyState();
  try {
    const s = JSON.parse(raw);
    if (s && typeof s === 'object' && !Array.isArray(s)) return cleanState(s);
  } catch (e) { /* 아래에서 깨진 기록을 따로 남긴다 */ }
  // 읽을 수 없는 기록은 다음 저장 때 덮어써지기 전에 옆 칸에 남겨 둔다(손으로 되살릴 여지를 둔다)
  try { localStorage.setItem(STORE_KEY + '.broken', raw); } catch (e) { /* 남길 수 없으면 그대로 넘어간다 */ }
  return emptyState();
}
let state = loadState();
let saveWarned = false;
function saveState() {
  let ok = false;
  try { localStorage.setItem(STORE_KEY, JSON.stringify(state)); ok = true; } catch (e) { ok = false; }
  // 저장이 안 되는 브라우저라는 걸 한 번은 알린다. 기록은 창을 닫을 때까지 화면에 남는다.
  if (!ok && !saveWarned) { saveWarned = true; setTimeout(() => toast('이 브라우저에는 기록을 저장할 수 없어요. 창을 닫으면 사라져요.'), 2800); }
  updateBadges();
}
const digits = s => { const n = Number(String(s || '').replace(/[^0-9]/g, '')); return n > 0 ? n : null; };
const fmtDate = t => { const d = new Date(t); return `${d.getMonth() + 1}월 ${d.getDate()}일`; };
const shortWon = n => n >= 1e8 ? `${Math.round(n / 1e7) / 10}억` : n >= 1e4 ? `${comma(Math.round(n / 1e4))}만` : comma(n);
const jarTotal = () => state.jar.reduce((s, x) => s + (Number(x.amount) || 0), 0);

let toastTimer = 0;
function toast(msg) {
  const t = $('#toast'), bar = $('#actions');
  // 화면 아래에 붙은 결정 바를 가리지 않도록 그 위로 띄운다
  const r = bar && bar.offsetParent ? bar.getBoundingClientRect() : null;
  t.style.bottom = r && r.top < innerHeight && r.bottom > innerHeight - 70 ? `${Math.round(innerHeight - r.top + 10)}px` : '';
  t.textContent = msg;
  t.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove('show'), 2600);
}
// 화면에는 버튼 글자로만 보이는 변화를 화면 읽기 프로그램에도 알린다
function say(msg) {
  const el = $('#sr-say');
  el.textContent = '';
  setTimeout(() => { el.textContent = msg; }, 60);
}
// 목록을 다시 그려도 키보드 포커스가 사라지지 않게, 같은 항목의 같은 버튼(없으면 이웃 항목)으로 돌려놓는다
function keepFocus(box, render) {
  const f = document.activeElement, item = box.contains(f) && f.closest('[data-id]');
  if (!item) { render(); return; }
  const at = $$('[data-id]', box).indexOf(item), key = f.dataset.w || f.dataset.j;
  render();
  const items = $$('[data-id]', box), same = items.find(x => x.dataset.id === item.dataset.id);
  const target = (same && key && $(`[data-w="${key}"], [data-j="${key}"]`, same))
    || $('button', same || items[Math.min(at, items.length - 1)] || box.querySelector('.empty') || box);
  if (target) target.focus();
}
function coinDrop(btn) {
  if (!btn || reduceMotion()) return;
  const r = btn.getBoundingClientRect(), c = document.createElement('span');
  c.className = 'coin';
  c.style.left = `${r.left + window.scrollX + r.width / 2 - 11}px`;
  c.style.top = `${r.top + window.scrollY - 6}px`;
  document.body.appendChild(c);
  setTimeout(() => c.remove(), 950);
}
// 클립보드에 넣고, 막혀 있으면(claude.ai 안, 오래된 브라우저) 글을 직접 골라 복사할 수 있는 창을 띄운다
function copyText(t, okMsg = '결과를 복사했어요.') {
  const legacy = () => {
    const ta = document.createElement('textarea');
    ta.value = t; ta.setAttribute('readonly', ''); ta.className = 'sr-only';
    document.body.appendChild(ta); ta.select();
    let ok = false;
    try { ok = document.execCommand('copy'); } catch (e) { ok = false; }
    ta.remove();
    return ok;
  };
  const done = ok => { if (ok) toast(okMsg); else showCopyBox(t); return ok; };
  try { return navigator.clipboard.writeText(t).then(() => done(true), () => done(legacy())); } catch (e) { return Promise.resolve(done(legacy())); }
}
function showCopyBox(t) {
  let dlg = $('#copy-dialog');
  if (!dlg) {
    // 영수증 이미지 창과 같은 모양을 쓴다. body.html을 건드리지 않게 여기서 만든다.
    dlg = document.createElement('dialog');
    dlg.className = 'card-dialog'; dlg.id = 'copy-dialog'; dlg.setAttribute('aria-labelledby', 'copy-title');
    dlg.innerHTML = `<div class="card-box">
      <h2 id="copy-title">직접 복사해 주세요</h2>
      <p class="hint" id="copy-hint">여기서는 바로 복사할 수 없어요. 아래 글을 길게 누르거나(휴대폰) 전체 선택해서(컴퓨터) 복사해 주세요.</p>
      <label class="sr-only" for="copy-text">복사할 글</label>
      <textarea class="input copy-text" id="copy-text" rows="6" readonly aria-describedby="copy-hint"></textarea>
      <div class="card-btns"><button class="btn btn-ghost" type="button" id="copy-close">닫기</button></div>
    </div>`;
    document.body.appendChild(dlg);
    $('#copy-close', dlg).addEventListener('click', () => dlg.close());
    dlg.addEventListener('click', ev => { if (ev.target === dlg) dlg.close(); });
  }
  const ta = $('#copy-text', dlg);
  ta.value = t;
  try { dlg.showModal(); } catch (e) { dlg.setAttribute('open', ''); }
  ta.focus(); ta.select();
}
// 파일 저장: claude.ai 안에서는 downloads 기능(card.js의 cardDownloads)을, 그 밖에서는 일반 다운로드를 쓴다.
// 결과: 'saved' 저장함 · 'declined' 사용자가 거절 · 'failed' 저장할 수 없음
async function saveFile(name, text, mime) {
  const file = new File([text], name, { type: mime });
  const dl = await cardDownloads;
  if (dl) {
    try { const r = await dl.save({ filename: name, data: file }); return r && r.status === 'saved' ? 'saved' : 'declined'; }
    catch (e) { return e && e.code === 'declined' ? 'declined' : 'failed'; }
  }
  // claude.ai처럼 window.claude가 있는데 downloads 기능이 없으면, 막힌 iframe이라 다운로드가 조용히 무시된다
  if (window.claude) return 'failed';
  try {
    const url = URL.createObjectURL(file), link = document.createElement('a');
    link.href = url; link.download = name;
    document.body.appendChild(link); link.click(); link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 30000);
    return 'saved';
  } catch (e) { return 'failed'; }
}

/* ── 익명 사용 통계 (GitHub Pages판에만) ─── */
// Umami 스크립트는 src/web-head.html에만 있어서 아티팩트판에는 없다. 피드백 버튼과 통계 안내도 이 값을 보고 Pages판에만 보인다.
const HAS_STATS = !!document.querySelector('script[data-website-id]');
// window.umami가 없거나(아티팩트, 광고 차단) ?notrack=1로 이 브라우저를 뺐으면 아무것도 보내지 않는다.
// 입력한 품목 이름, 정확한 금액, 시급, 저금통 목표 이름은 보내지 않는다. 금액은 아래 구간으로만 보낸다.
function track(name, data) {
  try {
    if (!window.umami || localStorage.getItem('umami.disabled')) return;
    window.umami.track(name, data);
  } catch (e) { /* 통계가 실패해도 앱은 그대로 동작한다 */ }
}
// 만 원 단위: 3만 미만 · 3만~10만 · 10만~50만 · 50만~200만 · 200만 이상
const priceBand = won => won < 3e4 ? 'under3' : won < 1e5 ? '3to10' : won < 5e5 ? '10to50' : won < 2e6 ? '50to200' : 'over200';

/* ── 결과 공유 링크 ─────────────────────────
   받은 사람이 링크를 열면 같은 신고서로 바로 분석이 나오게, 입력을 주소의 # 뒤(#s=)에 짧게 담는다.
   # 뒤는 브라우저가 서버로 보내지 않는다. 받는 쪽에서는 Umami 스크립트(defer)가 주소를 읽기 전에 지운다.
   2판 [2, 품목, 가격, 종류, 이유, 시기, 비슷한 것 보유(0/1), 보낸 쪽 충동 지수, 월 이용 횟수(구독 1~USES_MAX, 0=기본), 차이 원인]
   금액은 앱 전체 한도(MAX_WON, 구독은 1년 치 기준)를 넘으면 열지 않고 그 이유를 알린다.
   1판 [1, 품목, 가격, 종류, 이유, 시기, 비슷한 것 보유, 충동 지수]도 계속 연다(이미 퍼진 링크).
   담지 않는 것: 시급. 받은 쪽은 노동 시간을 최저임금으로 다시 계산한다.
   차이 원인: 'w' 보낸 쪽 시급 때문에 점수가 달랐음 · 'c' Claude 정밀 분석이 반영된 결과 · '' 없음 */
const SHARE_R = ['sale', 'everyone', 'stress', 'reward', 'limited', 'sns', 'upgrade', 'rising', 'need', 'gift']; // 순서를 바꾸면 옛 링크가 깨진다
const b64u = {
  enc: s => { let bin = ''; new TextEncoder().encode(s).forEach(b => { bin += String.fromCharCode(b); }); return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); },
  dec: s => {
    const b = s.replace(/-/g, '+').replace(/_/g, '/');
    const bin = atob(b + '==='.slice((b.length + 3) % 4));
    return new TextDecoder('utf-8', { fatal: true }).decode(Uint8Array.from(bin, c => c.charCodeAt(0)));
  },
};
// 가격을 링크에 담는 방식. 지금은 정확한 원 단위 정수(0은 미입력)다. 구간으로 바꾸려면 여기만 고치고 판 번호를 올린다.
const SHARE_PRICE = {
  enc: won => (won && won > 0 ? Math.round(won) : 0),
  // 판마다 읽는 법. 잘못된 값이면 undefined, 미입력이면 null
  dec: (v, ver) => (Number.isInteger(v) && v >= 0 ? (v || null) : undefined),
};
function shareCode(a) {
  const inp = a.input, usedAI = Object.values(a.ai || {}).some(Boolean);
  const r = SHARE_R.map((k, i) => inp.reasons.includes(k) ? i.toString(36) : '').join('');
  // Claude가 가격이나 종류를 바꿨다면 화면에 보인 값을 넘긴다(받은 쪽은 앱 통계로 다시 계산한다)
  const price = usedAI && a.priceSource === 'ai' ? a.price : inp.price;
  const type = usedAI && a.type !== classify(inp.item, inp.type || 'auto').type ? a.type : inp.type || 'auto';
  let why = usedAI ? 'c' : '';
  if (!why && (inp.wage || WAGE_MIN) !== WAGE_MIN && analyzeLocal({ ...inp, wage: WAGE_MIN }).score !== a.score) why = 'w';
  const uses = a.type === 'sub' && inp.usesM ? clamp(Math.round(inp.usesM), 1, USES_MAX) : 0;
  return b64u.enc(JSON.stringify([2, inp.item.slice(0, 60), SHARE_PRICE.enc(price), type, r, inp.since || 'days', inp.similar ? 1 : 0, a.score, uses, why]));
}
const shareLink = a => `${APP_URL}?utm_source=result_link#s=${shareCode(a)}`;
// 첫 진입과 같은 탭의 주소 바뀜이 같은 규칙으로 #s= 값을 꺼낸다(& 뒤는 버린다)
const hashShareCode = hash => { const m = /^#s=([^&]*)/.exec(hash || ''); return m ? m[1] : null; };
// 링크 글자를 믿지 않고 필드마다 타입과 범위를 검사한다. 하나라도 어긋나면 null(깨진 링크)로 본다.
function readShareCode(code) {
  try {
    if (!/^[A-Za-z0-9_-]{8,800}$/.test(code)) return null;
    const v = JSON.parse(b64u.dec(code));
    if (!Array.isArray(v) || !((v[0] === 1 && v.length === 8) || (v[0] === 2 && v.length === 10))) return null;
    const ver = v[0];
    if (typeof v[1] !== 'string' || typeof v[3] !== 'string' || typeof v[4] !== 'string' || typeof v[5] !== 'string') return null;
    const item = cleanStr(v[1], 60), price = SHARE_PRICE.dec(v[2], ver), type = v[3], since = v[5];
    if (!item || price === undefined || !TYPES.some(([t]) => t === type) || !SINCE.some(([s]) => s === since)) return null;
    if (!/^[0-9a-z]*$/.test(v[4]) || [...v[4]].some(ch => parseInt(ch, 36) >= SHARE_R.length)) return null;
    if (v[6] !== 0 && v[6] !== 1) return null;
    if (v[7] !== null && !(Number.isInteger(v[7]) && v[7] >= 0 && v[7] <= 100)) return null;
    let usesM = null, why = '';
    if (ver === 2) {
      if (!(Number.isInteger(v[8]) && v[8] >= 0 && v[8] <= USES_MAX) || !['', 'c', 'w'].includes(v[9])) return null;
      usesM = v[8] || null; why = v[9];
    }
    const reasons = [...new Set([...v[4]].map(ch => SHARE_R[parseInt(ch, 36)]))];
    // 형식은 맞지만 금액이 앱 한도를 넘는 링크(예: 한도가 생기기 전의 1판)는 이유를 따로 알린다
    if (price && price > priceLimit(classify(item, type).type)) return { bad: true, why: 'amount' };
    return { ver, item, price, type, reasons, since, similar: v[6] === 1, score: v[7], usesM, why };
  } catch (e) { return null; }
}
const SHARED = (() => {
  let code = null;
  try { code = hashShareCode(location.hash); } catch (e) { return null; }
  if (code == null) return null;
  // 받은 사람의 방문 기록과 통계에 품목 이름이 남지 않게 주소에서 바로 지운다
  try { history.replaceState(history.state, '', location.pathname + location.search); } catch (e) { /* 막힌 iframe이면 그대로 둔다 */ }
  return readShareCode(code) || { bad: true };
})();
// '결과 복사' 글의 끝 주소를 이 결과를 그대로 여는 링크로 바꾼다(문구는 render.js의 summaryText)
function shareText(a) {
  const s = summaryText(a), tail = `나도 해 보기: ${APP_URL}`, link = `같은 결과 보기: ${shareLink(a)}`;
  return s.includes(tail) ? s.replace(tail, link) : `${s}\n${link}`;
}

/* ── 지름 신고서 ─────────────────────────── */
// 예시 칩이 채운 값. 다른 물건을 적기 시작하면 이 값 그대로인 칸만 비운다.
let exFill = null;
// 보통 가격과 크게 달라 한 번 확인을 받은 금액. 같은 금액으로 다시 내면 그대로 분석한다.
let priceOk = null;
// 직접 고른 종류가 이름으로 짐작한 종류와 다를 때 화면 읽기 프로그램에 읽어 줄 안내
let typeNote = '';
function buildForm() {
  $('#examples').innerHTML = EXAMPLES.map((x, i) => `<button class="ex" type="button" data-ex="${i}">${esc(x.item)}</button>`).join('');
  $('#type-seg').innerHTML = TYPES.map(([v, l], i) => `<label class="pick"><input type="radio" name="type" value="${v}"${i === 0 ? ' checked' : ''}><span>${esc(l)}</span></label>`).join('');
  $('#reasons').innerHTML = REASONS.map(([v, l]) => `<label class="pick${v === 'need' ? ' is-need' : ''}" data-r="${v}"${v === 'rising' ? ' hidden' : ''}><input type="checkbox" name="reason" value="${v}"><span>${esc(l)}</span></label>`).join('');
  $('#since-seg').innerHTML = SINCE.map(([v, l], i) => `<label class="pick"><input type="radio" name="since" value="${v}"${i === 1 ? ' checked' : ''}><span>${esc(l)}</span></label>`).join('');
}
function readForm() {
  return {
    item: $('#item').value.trim(),
    price: digits($('#price').value),
    type: ($('#type-seg input:checked') || {}).value || 'auto',
    reasons: $$('#reasons input:checked').filter(x => !x.closest('[hidden]')).map(x => x.value),
    since: ($('#since-seg input:checked') || {}).value || 'days',
    similar: $('#similar').checked,
    wage: digits($('#wage').value) || WAGE_MIN,
  };
}
// from: 'example' 예시 칩 · 'link' 받은 공유 링크. 어느 쪽이든 다른 물건을 적기 시작하면 채운 값 그대로인 칸을 비운다.
function fillForm(x, from = 'example') {
  $('#item').value = x.item;
  $('#price').value = x.price ? comma(x.price) : '';
  $$('#type-seg input').forEach(r => { r.checked = r.value === (x.type || 'auto'); });
  $$('#reasons input').forEach(c => { c.checked = (x.reasons || []).includes(c.value); });
  $$('#since-seg input').forEach(r => { r.checked = r.value === (x.since || 'days'); });
  $('#similar').checked = !!x.similar;
  exFill = { from, item: x.item, price: $('#price').value, type: x.type || 'auto', reasons: [...(x.reasons || [])].sort().join(), since: x.since || 'days', similar: !!x.similar };
  priceOk = null;
  $('#ex-note').hidden = true;
  clearItemError();
  syncTypeUI();
}
// 예시와 다른 물건을 적기 시작하면, 예시의 가격·종류·이유가 남아 엉뚱한 분석이 나오지 않게 예시 값 그대로인 칸만 비우고 알린다
function clearExample() {
  if (!exFill) return;
  const text = $('#item').value.trim();
  const was = classify(exFill.item, 'auto').entry, now = text ? classify(text, 'auto').entry : null;
  if (was && now && was.id === now.id) return; // 같은 물건을 고쳐 적는 중이면 그대로 둔다
  const x = exFill, gone = [], pick = (name, v) => $(`#${{ type: 'type-seg', since: 'since-seg' }[name]} input[value="${v}"]`);
  exFill = null;
  if (x.price && $('#price').value === x.price) { $('#price').value = ''; gone.push('가격'); }
  if (x.type !== 'auto' && pick('type', x.type).checked) { pick('type', 'auto').checked = true; gone.push('종류'); }
  const boxes = $$('#reasons input');
  if (x.reasons && boxes.filter(c => c.checked).map(c => c.value).sort().join() === x.reasons) { boxes.forEach(c => { c.checked = false; }); gone.push('이유'); }
  if (x.since !== SINCE[1][0] && pick('since', x.since).checked) { pick('since', SINCE[1][0]).checked = true; gone.push('시기'); }
  if (x.similar && $('#similar').checked) { $('#similar').checked = false; gone.push('보유 여부'); }
  if (!gone.length) return;
  const msg = `${x.from === 'link' ? '링크로' : '예시로'} 채운 ${gone.join('·')}${j(gone[gone.length - 1], '은/는')} 지웠어요. 내 상황에 맞게 다시 채워 주세요.`;
  const note = $('#ex-note');
  note.textContent = msg;
  note.hidden = false;
  say(msg);
}
function syncTypeUI() {
  const choice = ($('#type-seg input:checked') || {}).value || 'auto';
  const text = $('#item').value.trim();
  const m = text ? classify(text, choice) : null;
  const type = choice !== 'auto' ? choice : m ? m.type : 'goods';
  $('#price-label').textContent = type === 'sub' ? '월 요금' : type === 'invest' ? '투자 금액' : '가격';
  $('#price-hint').classList.remove('is-check');
  $('#price-hint').textContent = type === 'invest' ? '얼마를 넣을지 적어 주세요. 비우면 100만 원으로 계산해요.'
    : type === 'sub' ? '한 달 요금이에요. 비우면 보통 요금으로 계산해요.' : '비워 두면 보통 가격으로 계산해요.';
  // 직접 고른 종류가 이름으로 짐작한 종류와 크게 다르면, 고른 것은 그대로 두고 바꿀 길을 알려 준다
  const guess = text && choice !== 'auto' ? classify(text, 'auto') : null;
  const off = guess && (guess.entry || detectWords(norm(text))) && guess.type !== choice && !isNear(guess.type, choice);
  typeNote = '';
  if (off) {
    const what = TYPE_NAME[guess.type] + (guess.entry ? ` · ${guess.entry.label}` : '');
    const to = TYPES.find(([v]) => v === guess.type)[1], mine = TYPES.find(([v]) => v === choice)[1];
    $('#type-hint').innerHTML = `자동 감지로는 ${esc(what)}${j(what, '이에요/예요')}. <button class="link-btn" type="button" data-type="${guess.type}">${esc(to)}${j(to, '으로/로')} 바꾸기</button>`;
    typeNote = `종류를 ${mine}${j(mine, '으로/로')} 골랐는데, 자동 감지로는 ${what}${j(what, '이에요/예요')}. 종류에서 바꿀 수 있어요.`;
  } else {
    $('#type-hint').textContent = choice !== 'auto' ? ''
      : m ? `자동 감지: ${TYPE_NAME[m.type]}${m.entry ? ` · ${m.entry.label}` : ''}` : '이름을 적으면 종류를 알아서 찾아요.';
  }
  $('[data-r="rising"]').hidden = type !== 'invest';
}
// 사전에 있는 물건인데 적은 금액이 보통 가격의 10배를 넘거나 10분의 1도 안 되면, 0을 잘못 누르지 않았는지 분석 전에 한 번 묻는다
function checkPrice(inp) {
  // 앱 전체 금액 한도(MAX_WON)를 넘으면 분석하지 않고 그 자리에서 알린다. 다시 눌러도 넘어가지 않는다.
  const lim = inp.price ? priceLimit(classify(inp.item, inp.type).type) : 0;
  if (inp.price && inp.price > lim) {
    const hint = $('#price-hint');
    hint.textContent = lim < MAX_WON ? `구독은 1년 치가 1조 원을 넘지 않게, 월 ${krw(lim)}까지 적을 수 있어요.` : '금액은 1조 원까지 적을 수 있어요. 금액을 줄여서 다시 적어 주세요.';
    hint.classList.add('is-check');
    priceOk = null;
    $('#price').focus();
    return false;
  }
  if (!inp.price || inp.price === priceOk) return true;
  const m = classify(inp.item, inp.type), e = m.entry;
  if (m.type === 'invest') return true;
  let msg;
  if (e && e.price) {
    const r = inp.price / e.price;
    if (r <= 10 && r >= 0.1) return true;
    msg = `${e.label}의 보통 가격은 ${m.type === 'sub' ? '월 ' : ''}${krw(e.price)}쯤이에요.`;
  } else {
    // 사전에 없는 물건도 0을 몇 개 더 누른 듯한 금액이면 묻는다(구독 월 100만 원 넘게, 그 밖은 10억 원 이상)
    if (m.type === 'sub' ? inp.price <= 1e6 : inp.price < 1e9) return true;
    msg = m.type === 'sub' ? '한 달 요금으로는 아주 큰 금액이에요.' : '아주 큰 금액이에요.';
  }
  priceOk = inp.price;
  const hint = $('#price-hint');
  hint.textContent = `${msg} 적은 ${krw(inp.price)}${j(krw(inp.price), '이/가')} 맞으면 '지름신 퇴치하기'를 한 번 더 눌러 주세요.`;
  hint.classList.add('is-check');
  $('#price').focus(); // 가격 칸이 이 안내를 설명으로 달고 있어서, 포커스가 가면 화면 읽기 프로그램도 읽는다
  return false;
}
function bindMoney(input) {
  input.addEventListener('input', () => { const n = digits(input.value); input.value = n ? comma(n) : ''; });
}
function clearItemError() {
  const item = $('#item');
  item.removeAttribute('aria-invalid'); item.removeAttribute('aria-describedby');
  $('#item-err').hidden = true;
}
function markStale(ev) {
  if (ev.target.id === 'ai-on' || !current || current.example) return;
  const st = $('#status');
  // Claude 분석이 도착하는 중이면 진행 안내를 덮지 않는다. 같은 안내를 거듭 읽어 주지 않게 한 번만 바꾼다.
  if (!st || ['stale', 'ai-wait', 'ai-stream'].includes(st.dataset.kind)) return;
  setStatus('stale');
}
function analyze(inp, opts = {}) {
  if (ai.ctl) ai.ctl.abort();
  if (ai.chatCtl) { ai.chatCtl.abort(); ai.chatCtl = null; ai.chatBusy = false; } // 늦게 끝나는 이전 담판이 새 결과를 막지 않게
  const a = analyzeLocal(inp);
  a.example = !!opts.example;
  renderResult(a, opts.example ? 'example' : 'local');
  if (!opts.example) {
    track('analyze', { cat: a.type, item: a.entryId || 'other', price: priceBand(a.price), priced: a.priceSource === 'user' ? 'yes' : 'no', verdict: a.level.key });
    if (aiOn()) runAI(a);
    $('#sec-verdict h2').focus({ preventScroll: true });
    $('#result').scrollIntoView({ behavior: reduceMotion() ? 'auto' : 'smooth', block: 'start' });
  }
  return a;
}

/* ── 보류함 ─────────────────────────────── */
function leftText(ms) {
  if (ms <= 0) return '다 기다렸어요';
  const h = Math.floor(ms / 3600e3), mnt = Math.floor(ms % 3600e3 / 60e3);
  if (h >= 48) return `${Math.floor(h / 24)}일 ${h % 24}시간 남음`;
  if (h >= 1) return `${h}시간 ${mnt}분 남음`;
  return `${Math.max(1, mnt)}분 남음`;
}
const holdLabel = h => h >= 168 ? h / 24 + '일' : h + '시간';
function addWait(a, hours) {
  const now = Date.now(), w = { id: uid(), name: a.name, amount: Math.round(saveAmount(a)), type: a.type, at: now, until: now + hours * 3600e3 };
  state.wait.unshift(w);
  saveState();
  return w.id;
}
// 지우기·보류 취소 확인은 시간 제한 없이 그 자리에 '정말 할까요? [하기] [그대로 두기]'를 보여 준다.
// 화면을 다시 그려도(30초마다) 확인 중인 항목이 풀리지 않게 id로 기억한다.
let waitAsk = null, jarAsk = null;
const storeNote = () => STORE_OK ? '' : `<p class="hint is-check store-note">이 브라우저는 기록을 저장하지 못해요(사생활 보호 모드 등). 창을 닫으면 사라지니, 저금통 아래 '기록 옮기기'에서 백업 코드를 복사해 두세요.</p>`;
function renderWait() {
  const el = $('#wait-list'), now = Date.now();
  if (!state.wait.length) {
    el.innerHTML = `${storeNote()}<div class="empty"><p>보류함이 비어 있어요.</p><p>분석 결과에서 '보류함에 넣기'를 누르면 여기서 시간을 재요.</p><button class="btn" type="button" data-go="analyze">분석하러 가기</button></div>`;
    return;
  }
  el.innerHTML = storeNote() + state.wait.map(w => {
    const total = Math.max(1, w.until - w.at), left = w.until - now, ready = left <= 0, prog = clamp(1 - left / total, 0, 1);
    const dsc = `aria-describedby="wt-${esc(w.id)}"`;
    const btns = waitAsk === w.id
      ? `<p class="ask" id="wq-${esc(w.id)}">보류를 취소할까요? 저금통에는 남지 않아요.</p><button class="btn btn-sm" type="button" data-w="remove-yes" aria-describedby="wt-${esc(w.id)} wq-${esc(w.id)}">네, 취소할게요</button><button class="btn btn-ghost btn-sm" type="button" data-w="remove-no" ${dsc}>그대로 둘게요</button>`
      : ready
        ? `<p class="ask">다 기다렸어요. 아직도 사고 싶나요?</p><button class="btn btn-save" type="button" data-w="resist" ${dsc}>아니요, 참을래요</button><button class="btn" type="button" data-w="buy" ${dsc}>네, 살게요</button><button class="btn btn-ghost" type="button" data-w="extend" ${dsc}>7일 더 기다리기</button>`
        : `<button class="btn btn-save btn-sm" type="button" data-w="resist" ${dsc}>지금 포기하고 저금하기</button><button class="btn btn-sm" type="button" data-w="ics" ${dsc}>캘린더에 알림 넣기</button><button class="btn btn-ghost btn-sm" type="button" data-w="remove" ${dsc}>보류 취소</button>`;
    return `<article class="wcard${ready ? ' ready' : ''}" data-id="${esc(w.id)}">
      <div><h3 id="wt-${esc(w.id)}">${esc(w.name)}</h3><p class="meta">${krw(w.amount)}${w.type === 'sub' ? ' (1년 치)' : ''} · ${fmtDate(w.at)}에 보류${ready ? '' : ` · ${fmtDate(w.until)} ${pad(new Date(w.until).getHours())}:${pad(new Date(w.until).getMinutes())}에 끝나요`}</p></div>
      <div class="clock">${leftText(left)}</div>
      <div class="progress" role="img" aria-label="기다린 시간 ${Math.round(prog * 100)}%"><i style="width:${(prog * 100).toFixed(1)}%"></i></div>
      <div class="btns">${btns}</div>
    </article>`;
  }).join('');
}
// 보류가 끝나는 때를 캘린더 알림으로 넣는 .ics(RFC 5545). 서버 푸시 없이 휴대폰·컴퓨터 캘린더가 알려 준다.
function icsText(w) {
  const t = ms => new Date(ms).toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
  const escT = s => String(s).replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n');
  // 한 줄은 75바이트(UTF-8)를 넘지 않게 접는다. 이어지는 줄은 빈칸 하나로 시작한다.
  const fold = line => {
    const enc = new TextEncoder(), out = [];
    let cur = '', n = 0;
    for (const ch of line) {
      const len = enc.encode(ch).length;
      if (n + len > (out.length ? 74 : 75)) { out.push(cur); cur = ''; n = 0; }
      cur += ch; n += len;
    }
    out.push(cur);
    return out.join('\r\n ');
  };
  // 개인 일정 가져오기라 METHOD(iTIP)는 쓰지 않는다. METHOD:PUBLISH를 쓰면 ORGANIZER도 있어야 한다(RFC 5546).
  const url = `${APP_URL}#wait`, title = `보류 끝: ${w.name}`;
  const desc = `${fmtDate(w.at)}에 보류한 ${w.name}(${krw(w.amount)}${w.type === 'sub' ? ', 1년 치' : ''})의 보류 시간이 끝났어요. 아직도 사고 싶은지 지름신 퇴치소 보류함에서 확인해 보세요.\n${url}`;
  return [
    'BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//jirumsin.com//Jirumsin Hold Reminder//KO', 'CALSCALE:GREGORIAN',
    'BEGIN:VEVENT', `UID:hold-${w.id}@jirumsin.com`, `SEQUENCE:${w.ext || 0}`, `DTSTAMP:${t(Date.now())}`,
    `DTSTART:${t(w.until)}`, `DTEND:${t(w.until + 15 * 60e3)}`, `SUMMARY:${escT(title)}`, `DESCRIPTION:${escT(desc)}`, `URL:${url}`, 'TRANSP:TRANSPARENT',
    'BEGIN:VALARM', 'ACTION:DISPLAY', `DESCRIPTION:${escT(title)}`, 'TRIGGER:PT0M', 'END:VALARM',
    'END:VEVENT', 'END:VCALENDAR',
  ].map(fold).join('\r\n') + '\r\n';
}
async function saveIcs(w) {
  const safe = w.name.replace(/[\\/:*?"<>|\s]+/g, ' ').trim().slice(0, 30) || '보류';
  const r = await saveFile(`보류 끝 ${safe}.ics`, icsText(w), 'text/calendar');
  if (r === 'saved') toast('캘린더 파일을 받았어요. 열면 끝나는 시각에 알림이 와요.');
  else if (r === 'failed') toast(`여기서는 파일을 받을 수 없어요. 보류는 ${fmtDate(w.until)}에 끝나요.`);
}
function onWaitClick(ev) {
  const b = ev.target.closest('[data-w]');
  if (!b) return;
  const id = b.closest('[data-id]').dataset.id, w = state.wait.find(x => x.id === id);
  if (!w) return;
  const act = b.dataset.w, box = $('#wait-list');
  const refocus = key => { const card = $$('[data-id]', box).find(x => x.dataset.id === id), t = card && $(`[data-w="${key}"]`, card); if (t) t.focus(); };
  if (act === 'remove') { waitAsk = id; renderWait(); refocus('remove-no'); say('보류를 취소할까요? 저금통에는 남지 않아요.'); return; }
  if (act === 'remove-no') { waitAsk = null; renderWait(); refocus('remove'); return; }
  if (act === 'ics') { track('wait_action', { action: 'ics' }); saveIcs(w); return; }
  waitAsk = null;
  track('wait_action', { action: act === 'remove-yes' ? 'remove' : act });
  // 처리한 보류는 done에 id를 남기고, 저금·구매 기록에는 from으로 원래 보류를 잇는다(옛 백업을 합칠 때 되살아나지 않게)
  const settle = () => { state.wait = state.wait.filter(x => x !== w); if (!state.done.includes(w.id)) state.done.push(w.id); };
  if (act === 'resist') {
    settle();
    state.jar.unshift({ id: uid(), name: w.name, amount: w.amount, at: Date.now(), from: w.id });
    coinDrop(b); toast(`잘 참았어요! ${krw(w.amount)}을 저금했어요.`);
  } else if (act === 'buy') {
    settle();
    state.bought.unshift({ id: uid(), name: w.name, amount: w.amount, at: Date.now(), from: w.id });
    toast('기다린 끝에 내린 결정이라면 괜찮아요.');
  } else if (act === 'extend') {
    w.at = Date.now(); w.until = Date.now() + 168 * 3600e3; w.ext = (w.ext || 0) + 1;
    toast('7일 더 기다려 볼게요. 캘린더에 넣어 뒀다면 새로 넣어 주세요.');
  } else if (act === 'remove-yes') {
    settle();
    toast('보류를 취소했어요.');
  }
  saveState(); keepFocus(box, renderWait);
}
// 앱을 다시 열었을 때, 그리고 켜 둔 사이에 보류 시간이 끝나면 분석 화면 맨 위에서 먼저 묻는다
// mode: 'notify' 새로 끝난 보류를 알림으로 알림 · 'init' 첫 화면(배너만 띄우고 이미 끝난 건 알린 것으로 침) · 없음 배너만 고침.
// 알린 기록은 id와 종료 시각으로 기억해, '7일 더 기다리기' 뒤 다시 끝나면 또 알린다.
const dueSeen = new Set();
function renderDue(mode) {
  const due = state.wait.filter(w => w.until <= Date.now());
  let el = $('#due-note');
  if (!due.length) { if (el) el.remove(); return; }
  if (!el) {
    el = document.createElement('div');
    el.className = 'status due-note'; el.id = 'due-note';
    const intro = $('#view-analyze .intro');
    intro.parentNode.insertBefore(el, intro);
  }
  const first = due[0].name, more = due.length > 1 ? ` 말고도 ${due.length - 1}개` : '';
  el.innerHTML = `<span class="flag">보류 끝</span><span class="grow">'${esc(first)}'${more}의 보류 시간이 끝났어요. 아직도 사고 싶은지 확인해 볼까요?</span><button class="btn btn-sm" type="button" data-go="wait">보류함에서 확인하기</button>`;
  if (mode !== 'notify' && mode !== 'init') return;
  const key = w => `${w.id}:${w.until}`, fresh = due.filter(w => !dueSeen.has(key(w)));
  fresh.forEach(w => dueSeen.add(key(w)));
  if (mode === 'notify' && fresh.length) toast(`'${fresh[0].name}'${fresh.length > 1 ? ` 말고도 ${fresh.length - 1}개` : ''}의 보류 시간이 끝났어요. 보류함에서 확인해 보세요.`);
}

/* ── 저금통 ─────────────────────────────── */
function jarSVG(level, coins) {
  const lv = clamp(level, 0, 1), top = 62, bottom = 198, fillY = bottom - (bottom - top) * lv;
  const body = 'M46 50 Q46 60 36 68 Q26 78 26 98 L26 182 Q26 198 42 198 L128 198 Q144 198 144 182 L144 98 Q144 78 134 68 Q124 60 124 50 Z';
  let pile = '';
  for (let i = 0; i < Math.min(coins, 30); i++) {
    const row = Math.floor(i / 6), col = i % 6;
    pile += `<circle class="jar-coin" cx="${40 + col * 18 + (row % 2) * 9}" cy="${188 - row * 13}" r="8"/>`;
  }
  return `<svg class="jar-svg" viewBox="0 0 170 210" role="img" aria-label="저금통이 ${Math.round(lv * 100)}% 찼어요">
    <defs><clipPath id="jar-clip"><path d="${body}"/></clipPath></defs>
    <g clip-path="url(#jar-clip)"><rect class="jar-fill" x="0" y="${fillY.toFixed(1)}" width="170" height="${(210 - fillY).toFixed(1)}"/>${pile}</g>
    <path class="jar-glass" d="${body}"/>
    <rect class="jar-lid" x="40" y="34" width="90" height="18" rx="4"/>
    <rect class="jar-slot" x="70" y="40" width="30" height="5" rx="2"/>
  </svg>`;
}
let goalEditing = false;
// 기록 옮기기 화면 상태: paste 붙여 넣기 칸을 열었는지, pending 확인을 기다리는 백업, err 형식 오류 문장
const bk = { paste: false, pending: null, err: '' };
const countText = s => [`보류 ${s.wait.length}개`, `참은 기록 ${s.jar.length}개`, `산 기록 ${s.bought.length}개`, ...(s.goal ? ['목표 1개'] : [])].join(' · ');
const isEmptyState = s => !s.wait.length && !s.jar.length && !s.bought.length && !s.goal;
// 처리 기록(done)만 있어도 빈 장부가 아니다. 옛 백업이 확인 없이 보류를 되살리지 않게 하고, 이 기록도 백업으로 옮길 수 있다.
const hasHistory = s => !isEmptyState(s) || (s.done || []).length > 0;
const REC_KIND = { jar: '참았어요', bought: '샀어요' };
function backupHTML() {
  const empty = !hasHistory(state), P = bk.pending;
  const ask = P ? `
      <div class="bk-ask" role="group" aria-labelledby="bk-q">
        <p id="bk-q">백업에는 <b>${countText(P.data)}</b>가 있어요.${P.badLists.length ? ` 읽을 수 없는 목록(${P.badLists.map(k => BK_LIST_NAME[k]).join('·')})은 빼고 가져와요.` : ''}${P.bad ? ` 형식이 맞지 않는 기록 ${P.bad}건은 빼고 가져와요.` : ''}${P.over ? ` 1조 원이 넘는 금액 ${P.over}건은 앱의 금액 한도인 1조 원으로 맞춰 가져와요.` : ''}${empty ? ' 가져올까요?' : ` ${isEmptyState(state) ? '이 브라우저에는 보류를 처리한 기록만 있어요.' : `이 브라우저에도 ${countText(state)}가 있어요.`}${P.known ? ` 백업의 보류 가운데 ${P.known}개는 이 브라우저에서 이미 처리해서, 합쳐도 다시 넣지 않아요.` : ''} 어떻게 할까요?`}</p>
        ${!empty && P.suspects.length ? `<label class="check"><input type="checkbox" id="bk-skip" checked> 이미 저금했거나 산 것 같은 보류 ${P.suspects.length}개('${esc(P.suspects[0].name)}'${P.suspects.length > 1 ? ' 등' : ''})는 빼고 합치기</label>
        <p class="hint">이 브라우저의 저금통·구매 기록과 이름·금액이 같은 보류예요. 예전에 만든 백업이라 처리했는지 확인할 수 없어서 물어봐요.${P.suspects.some(w => state.guessed.includes(w.id)) ? ' 지난번 합칠 때도 뺀 보류가 들어 있어요.' : ''}</p>` : ''}
        ${!empty && P.conflicts.length ? `<div class="bk-conf" role="group" aria-labelledby="bk-cq"><p id="bk-cq">두 기기에서 같은 보류를 다르게 처리했어요. 어느 쪽을 따를까요?</p>
          ${P.conflicts.map((c, i) => `<p><b>${esc(c.name)}</b></p>
          <label class="check"><input type="radio" name="bk-c-${i}" value="cur" data-from="${esc(c.from)}" checked> 이 브라우저 기록(${REC_KIND[c.cur]})</label>
          <label class="check"><input type="radio" name="bk-c-${i}" value="add" data-from="${esc(c.from)}"> 백업 기록(${REC_KIND[c.add]})</label>`).join('')}</div>` : ''}
        <div class="btns">${empty
          ? '<button class="btn btn-save btn-sm" type="button" data-j="bk-new">가져오기</button>'
          : '<button class="btn btn-save btn-sm" type="button" data-j="bk-merge">합치기</button><button class="btn btn-sm" type="button" data-j="bk-replace">백업으로 바꾸기</button>'}
          <button class="btn btn-ghost btn-sm" type="button" data-j="bk-cancel">그만두기</button>
        </div>
        ${empty ? '' : '<p class="hint">합치기는 두 기록을 모두 남기고, 같은 기록은 한 번만 넣어요. 같은 보류가 양쪽에 있으면 더 나중까지 연장된 쪽을 따라요. 바꾸기는 지금 이 브라우저의 기록을 지우고 백업 내용으로 바꿔요.</p>'}
      </div>` : '';
  const paste = bk.paste && !bk.pending ? `
      <form class="bk-form" id="bk-form">
        <label for="bk-text">백업 코드</label>
        <textarea class="input" id="bk-text" rows="3" spellcheck="false" autocomplete="off" placeholder="복사해 둔 백업 코드(JRS1.로 시작)나 백업 파일 내용을 붙여 넣으세요"${bk.err ? ' aria-invalid="true" aria-describedby="bk-err"' : ''}></textarea>
        <div class="btns"><button class="btn btn-sm" type="submit">가져오기</button><button class="btn btn-ghost btn-sm" type="button" data-j="bk-paste-close">닫기</button></div>
      </form>` : '';
  return `
    <section class="sec backup" aria-labelledby="bk-h">
      <div class="sec-h"><h3 id="bk-h">기록 옮기기</h3></div>
      <p class="hint">보류함과 저금통 기록은 이 브라우저에만 있어요. 기기나 브라우저를 바꾸기 전에 백업해 두고, 새 곳에서 가져오세요. 백업은 내 기기에만 저장되고 어디로도 보내지 않아요.</p>
      <div class="btns">
        <button class="btn btn-sm" type="button" data-j="bk-file">백업 파일 저장</button>
        <button class="btn btn-sm" type="button" data-j="bk-code">백업 코드 복사</button>
        <button class="btn btn-sm" type="button" data-j="bk-open">백업 파일 가져오기</button>
        <button class="btn btn-sm" type="button" data-j="bk-paste" aria-expanded="${bk.paste && !bk.pending}">코드 붙여 넣기</button>
      </div>
      <input type="file" id="bk-input" accept=".json,application/json,text/plain" hidden>
      ${paste}
      ${bk.err ? `<p class="hint is-check" id="bk-err" role="alert">${esc(bk.err)}</p>` : ''}
      ${ask}
    </section>`;
}
function renderJar() {
  const total = jarTotal(), n = state.jar.length, b = state.bought.length, g = state.goal;
  // 통과 판정에서 산 것(필요한 소비)은 참은 비율에 넣지 않는다
  const need = state.bought.filter(x => x.need).length, rated = n + b - need;
  const level = g && g.amount ? total / g.amount : Math.min(1, Math.log10(total / 10000 + 1) / 3);
  const goalHTML = g && !goalEditing
    ? `<p><b>${esc(g.name)}</b>까지 ${Math.min(100, Math.round(total / g.amount * 100))}%${total < g.amount ? ` · ${krw(g.amount - total)} 남음` : ' · 목표를 이뤘어요!'}</p>
       <div class="goal-bar" role="img" aria-label="목표 달성률 ${Math.min(100, Math.round(total / g.amount * 100))}%"><i style="width:${Math.min(100, total / g.amount * 100).toFixed(1)}%"></i></div>
       <p><button class="link-btn" type="button" data-j="goal-edit">목표 바꾸기</button></p>`
    : `<form class="goal-form" id="goal-form">
         <label class="sr-only" for="goal-name">목표 이름</label><input class="input" id="goal-name" maxlength="30" placeholder="모아서 하고 싶은 것 (예: 제주 여행)" value="${g ? esc(g.name) : ''}">
         <label class="sr-only" for="goal-amt">목표 금액</label><span class="money sm"><input id="goal-amt" type="text" inputmode="numeric" placeholder="1,000,000" value="${g ? comma(g.amount) : ''}"><span>원</span></span>
         <button class="btn btn-sm" type="submit">목표 정하기</button></form>`;
  const rows = [...state.jar.map(x => ({ ...x, kind: 'jar' })), ...state.bought.map(x => ({ ...x, kind: 'bought' }))].sort((p, q) => q.at - p.at);
  $('#jar-view').innerHTML = `
    ${storeNote()}
    <div class="jar-top">
      ${jarSVG(level, n)}
      <div class="jar-info">
        <p class="eyebrow">지금까지 참은 돈</p>
        <p class="jar-total">${krw(total)}</p>
        <p class="jar-stats">참은 횟수 ${n}번 · 산 기록 ${b}번${rated ? ` · 참은 비율 ${Math.round(n / rated * 100)}%${need ? '(필요해서 산 건 빼고)' : ''}` : ''}</p>
        ${goalHTML}
      </div>
    </div>
    ${total > 0 ? `<div class="panel-swap">${swapHTML(total, '참은 돈이면')}</div>` : ''}
    <div class="sec">
      <div class="sec-h"><h3>기록</h3></div>
      ${rows.length ? `<ul class="ledger">${rows.map(x => `
        <li data-id="${esc(x.id)}" data-kind="${x.kind}">
          <span class="nm" id="lg-${esc(x.id)}">${esc(x.name)}</span>
          <span class="dt">${fmtDate(x.at)} · ${x.kind === 'jar' ? '참았어요' : x.need ? '필요해서 샀어요' : '샀어요'}</span>
          <span class="amt${x.kind === 'jar' ? '' : ' spent'}">${x.kind === 'jar' ? '+' : ''}${krw(x.amount)}</span>
          ${jarAsk === x.id
            ? `<span class="row-ask"><span id="lq-${esc(x.id)}">이 기록을 지울까요?</span><button class="btn btn-sm" type="button" data-j="del-yes" aria-describedby="lg-${esc(x.id)} lq-${esc(x.id)}">지우기</button><button class="btn btn-ghost btn-sm" type="button" data-j="del-no" aria-describedby="lg-${esc(x.id)}">그대로 두기</button></span>`
            : `<button class="link-btn x" type="button" data-j="del" aria-describedby="lg-${esc(x.id)}">지우기</button>`}
        </li>`).join('')}</ul>`
        : `<div class="empty"><p>아직 기록이 없어요.</p><p>분석 결과에서 '참았어요'를 누르면 그 금액이 여기에 쌓여요.</p><button class="btn" type="button" data-go="analyze">분석하러 가기</button></div>`}
    </div>
    ${backupHTML()}`;
  const amt = $('#goal-amt');
  if (amt) bindMoney(amt);
}

/* ── 기록 백업·옮기기 ────────────────────── */
// 파일은 사람이 읽을 수 있는 JSON, 코드는 메신저에 붙여도 따옴표가 바뀌지 않게 JRS1. + base64url(JSON)
const backupData = () => ({ app: 'jirumsin', kind: 'backup', v: 1, savedAt: new Date().toISOString(), wait: state.wait, jar: state.jar, bought: state.bought, goal: state.goal, done: state.done, guessed: state.guessed });
const BK_BAD = '지름신 퇴치소 백업 형식이 아니에요. 복사한 코드나 파일 내용 전체를 넣었는지 확인해 주세요.';
// 파일과 붙여 넣기에 같은 한도를 쓴다: 백업 내용(UTF-8) 5MB. 코드는 풀기 전 글자 수와 푼 뒤 크기를 따로 본다.
const BK_MAX = 5e6;
const BK_BIG = '백업이 너무 커요(5MB 넘음). 지름신 퇴치소에서 만든 백업인지 확인해 주세요.';
const BK_LISTS = ['wait', 'jar', 'bought'];
const BK_LIST_NAME = { wait: '보류', jar: '참은 기록', bought: '산 기록' };
// 가져올 기록 한 건이 쓸 만한지 본다. 이 앱이 만든 백업(v1)이면 id도 있어야 한다.
function backupRowOk(x, kind, needId) {
  const num = (v, lo, hi) => typeof v === 'number' && Number.isFinite(v) && v >= lo && v <= hi;
  if (!x || typeof x !== 'object' || Array.isArray(x)) return false;
  if (!cleanStr(x.name, 60) || (needId ? !(typeof x.id === 'string' && ID_RE.test(x.id)) : x.id != null && typeof x.id !== 'string')) return false;
  if (!num(x.amount, 0, Number.MAX_SAFE_INTEGER) || !num(x.at, Date.UTC(2020, 0, 1), Date.now() + 864e5)) return false;
  if (kind === 'wait' && (!num(x.until, x.at, x.at + 400 * 864e5) || (x.type != null && !REC_TYPES.includes(x.type)))) return false;
  return true;
}
// 받아들이는 형식은 둘이다.
// ① 이 앱이 만든 백업: { app: 'jirumsin', kind: 'backup', v: 1, wait, jar, bought, goal, done }. 세 목록이 모두 배열이어야 하고 기록마다 id가 있다.
// ② 판 표시 없는 옛 형식: localStorage의 jirumsin.v1 값을 그대로 옮긴 { wait, jar, bought, goal }. id가 없으면 내용으로 같은 id를 만든다.
// 읽을 수 없는 목록(null·문자열 등)과 쓸 수 없는 기록은 빼되, 빼는 것을 적용 전에 확인 화면에 보여 준다.
function parseBackup(text) {
  let t = String(text || '');
  if (t.length > Math.ceil(BK_MAX * 4 / 3) + 64) return { err: BK_BIG };
  t = t.replace(/^﻿/, '').trim();
  if (!t) return { err: '붙여 넣은 내용이 비어 있어요.' };
  let o;
  try {
    if (/^JRS1\./.test(t)) {
      const body = t.slice(5).replace(/\s+/g, '');
      if (Math.floor(body.length * 3 / 4) > BK_MAX) return { err: BK_BIG };
      const json = b64u.dec(body);
      if (json.length > BK_MAX) return { err: BK_BIG };
      o = JSON.parse(json);
    } else {
      if (t.length > BK_MAX || new TextEncoder().encode(t).length > BK_MAX) return { err: BK_BIG };
      o = JSON.parse(t);
    }
  } catch (e) { return { err: BK_BAD }; }
  if (!o || typeof o !== 'object' || Array.isArray(o)) return { err: BK_BAD };
  const v1 = 'app' in o || 'kind' in o || 'v' in o;
  if (v1) {
    if (o.app !== 'jirumsin' || o.kind !== 'backup') return { err: BK_BAD };
    if (Number.isInteger(o.v) && o.v > 1) return { err: '이 앱보다 새 버전에서 만든 백업이라 읽을 수 없어요. 페이지를 새로 고친 뒤 다시 해 주세요.' };
    if (o.v !== 1) return { err: '알 수 없는 백업 버전이에요. 지름신 퇴치소에서 만든 백업인지 확인해 주세요.' };
  } else if (!BK_LISTS.some(k => k in o) && !o.goal) return { err: BK_BAD };
  const badLists = BK_LISTS.filter(k => (v1 || k in o) && !Array.isArray(o[k]));
  const pick = {}, given = {};
  for (const k of BK_LISTS) {
    const list = Array.isArray(o[k]) ? o[k] : [];
    given[k] = list.length;
    pick[k] = list.filter(x => backupRowOk(x, k, v1));
  }
  pick.goal = o.goal == null ? null : o.goal;
  pick.done = o.done; pick.guessed = o.guessed;
  const over = BK_LISTS.reduce((s2, k) => s2 + pick[k].filter(x => x.amount > MAX_WON).length, 0) + (o.goal && typeof o.goal.amount === 'number' && o.goal.amount > MAX_WON ? 1 : 0);
  const data = cleanState(pick);
  // 실제로 남은 건수로 센다(검사를 지나도 정리 단계에서 빠지는 기록까지 포함)
  let bad = BK_LISTS.reduce((s, k) => s + given[k] - data[k].length, 0);
  if (o.goal != null && !data.goal) bad++;
  if (!hasHistory(data)) return { err: bad || badLists.length ? `형식이 맞지 않는 기록${bad ? ` ${bad}건` : ''}뿐이라 가져올 게 없어요.` : '백업에 옮길 기록이 없어요.' };
  return { data, bad, badLists, over };
}
// 처리한 보류 id: done 목록과, 보류에서 생긴 저금·구매 기록의 from(추정으로 뺀 guessed는 넣지 않는다)
const resolvedIds = s => new Set([...(s.done || []), ...s.jar.map(x => x.from), ...s.bought.map(x => x.from)].filter(Boolean));
// 처리 기록(done·from)이 생기기 전의 옛 기록과 견줄 때: 이 브라우저에 이름·금액이 같고 그 뒤에 생긴 저금·구매 기록이 있으면
// 이미 처리한 보류일 수 있다. 확인할 수 없으니 확인 화면에서 사용자가 빼도록 한다.
function suspectWaits(cur, add) {
  const res = resolvedIds(cur), have = new Set(cur.wait.map(w => w.id)), recs = [...cur.jar, ...cur.bought].filter(r => !r.from);
  return add.wait.filter(w => !have.has(w.id) && !res.has(w.id) && recs.some(r => r.name === w.name && r.amount === w.amount && r.at >= w.at));
}
// 원래 보류(from)별로 어떻게 처리했는지: from → 'jar' | 'bought'
const fromKinds = s => new Map([...s.jar.map(x => [x.from, 'jar']), ...s.bought.map(x => [x.from, 'bought'])].filter(([f]) => f));
// 같은 보류를 두 기기에서 다르게 처리한 것(한쪽은 참음, 한쪽은 구매)
function fromConflicts(cur, add) {
  const ck = fromKinds(cur), out = [];
  for (const k of ['jar', 'bought']) for (const x of add[k]) {
    if (x.from && ck.has(x.from) && ck.get(x.from) !== k && !out.some(c => c.from === x.from)) out.push({ from: x.from, name: x.name, cur: ck.get(x.from), add: k });
  }
  return out;
}
// 같은 id는 같은 기록이다. 보류는 더 많이 연장했거나(ext), 같으면 더 늦게 끝나는 쪽을 최신으로 본다.
// 어느 한쪽에서 이미 처리한 보류는 되살리지 않는다. 같은 보류를 두 기기에서 같게 처리한 기록은 한 건만 남기고,
// 다르게 처리했으면 choices[from]('cur' | 'add')대로 한쪽만 남긴다. skip은 추정으로 뺀 보류 id다.
function mergeState(cur, add, skip = [], choices = {}) {
  const newer = (p, q) => (q.ext || 0) > (p.ext || 0) || ((q.ext || 0) === (p.ext || 0) && q.until > p.until);
  const curRes = resolvedIds(cur), addRes = resolvedIds(add), skipSet = new Set(skip), ck = fromKinds(cur);
  const n = { added: 0, updated: 0, kept: 0, closed: 0, dupe: 0, conflict: 0 };
  const base = { jar: [...cur.jar], bought: [...cur.bought] }, incoming = { jar: [], bought: [] };
  for (const k of ['jar', 'bought']) for (const x of add[k]) {
    const mine = x.from && ck.get(x.from);
    if (!mine) { incoming[k].push(x); continue; }
    if (mine === k) { if (!base[k].some(y => y.id === x.id)) n.dupe++; continue; }  // 같은 처리: 이 브라우저 기록 하나만
    n.conflict++;
    if (choices[x.from] === 'add') { base[mine] = base[mine].filter(y => y.from !== x.from); incoming[k].push(x); }
  }
  const byId = (a, b, kind) => {
    const map = new Map();
    for (const x of a) {
      if (kind === 'wait' && addRes.has(x.id)) { n.closed++; continue; }
      map.set(x.id, x);
    }
    for (const x of b) {
      if (kind === 'wait' && (curRes.has(x.id) || skipSet.has(x.id))) { if (!map.has(x.id)) n.kept++; continue; }
      const had = map.get(x.id);
      if (!had) { map.set(x.id, x); n.added++; }
      else if (kind === 'wait' && newer(had, x)) { map.set(x.id, x); n.updated++; }
    }
    return [...map.values()].sort((p, q) => q.at - p.at);
  };
  const out = { wait: byId(cur.wait, add.wait, 'wait'), jar: byId(base.jar, incoming.jar), bought: byId(base.bought, incoming.bought), goal: cur.goal || add.goal,
    done: [...new Set([...cur.done, ...add.done])], guessed: [...new Set([...cur.guessed, ...add.guessed, ...skipSet])] };
  return { state: out, ...n };
}
function applyBackup(p, how) {
  let merged = null;
  if (how === 'merge') {
    const box = $('#bk-skip'), skip = box && box.checked ? p.suspects.map(w => w.id) : [];
    const choices = {};
    $$('.bk-conf input:checked').forEach(r => { choices[r.dataset.from] = r.value; });
    merged = mergeState(state, p.data, skip, choices);
    state = merged.state;
  } else state = p.data;
  bk.pending = null; bk.paste = false; bk.err = '';
  jarAsk = null; waitAsk = null;
  track('backup', { action: 'import', how });
  saveState(); renderJar(); renderDue();
  const parts = [];
  if (merged) {
    if (merged.added) parts.push(`새 기록 ${merged.added}개를 더했어요`);
    if (merged.updated) parts.push(`보류 ${merged.updated}개를 백업의 새 종료 시각으로 맞췄어요`);
    if (merged.kept) parts.push(`이미 처리했거나 뺀 보류 ${merged.kept}개는 다시 넣지 않았어요`);
    if (merged.closed) parts.push(`다른 기기에서 처리한 보류 ${merged.closed}개를 정리했어요`);
    if (merged.dupe) parts.push(`두 기기에서 같은 보류를 같게 처리한 기록 ${merged.dupe}개는 한 건으로 합쳤어요`);
    if (merged.conflict) parts.push(`다르게 처리한 보류 ${merged.conflict}개는 고른 쪽만 남겼어요`);
  }
  const msg = !merged ? `백업을 가져왔어요. ${countText(state)}예요.` : parts.length ? `백업을 합쳤어요. ${parts.join('. ')}.` : '백업을 합쳤어요. 이미 다 있는 기록이라 바뀐 건 없어요.';
  toast(msg); say(msg);
  $('[data-j="bk-open"]').focus();
}
function takeBackup(text) {
  const r = parseBackup(text);
  if (r.err) { bk.err = r.err; bk.pending = null; renderJar(); const ta = $('#bk-text'); (ta || $('[data-j="bk-open"]')).focus(); return; }
  bk.err = '';
  r.suspects = suspectWaits(state, r.data);
  r.conflicts = fromConflicts(state, r.data);
  const res = resolvedIds(state);
  r.known = r.data.wait.filter(w => res.has(w.id)).length;
  // 이 브라우저에 기록도 처리 이력도 없고, 빼거나 맞출 것도 없으면 덮어쓸 것이 없으니 바로 가져온다
  if (!hasHistory(state) && !r.bad && !r.badLists.length && !r.over) { applyBackup(r, 'new'); return; }
  bk.pending = r;
  renderJar();
  $(hasHistory(state) ? '[data-j="bk-merge"]' : '[data-j="bk-new"]').focus();
}
async function exportBackup(how) {
  if (!hasHistory(state)) { toast('아직 옮길 기록이 없어요.'); return; }
  track('backup', { action: how });
  if (how === 'code') {
    copyText('JRS1.' + b64u.enc(JSON.stringify(backupData())), '백업 코드를 복사했어요. 새 기기에서 \'코드 붙여 넣기\'로 가져오세요.');
    return;
  }
  const d = new Date(), name = `지름신 퇴치소 백업 ${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}.json`;
  const r = await saveFile(name, JSON.stringify(backupData(), null, 2), 'application/json');
  if (r === 'saved') toast('백업 파일을 저장했어요. 새 기기에서 \'백업 파일 가져오기\'로 여세요.');
  // 파일로 받을 수 없는 곳이면 같은 내용을 코드로 대신 건넨다
  else if (r === 'failed') copyText('JRS1.' + b64u.enc(JSON.stringify(backupData())), '여기서는 파일을 저장할 수 없어서 백업 코드를 대신 복사했어요.');
}
function onJarChange(ev) {
  if (ev.target.id !== 'bk-input') return;
  const f = ev.target.files && ev.target.files[0];
  if (!f) return;
  if (f.size > BK_MAX) { bk.err = BK_BIG; renderJar(); $('[data-j="bk-open"]').focus(); return; }
  const read = f.text ? f.text() : new Promise((res, rej) => { const fr = new FileReader(); fr.onload = () => res(fr.result); fr.onerror = rej; fr.readAsText(f); });
  read.then(takeBackup, () => { bk.err = '파일을 읽지 못했어요. 다시 골라 주세요.'; renderJar(); $('[data-j="bk-open"]').focus(); });
}
function onJarClick(ev) {
  const b = ev.target.closest('[data-j]');
  if (!b) return;
  const act = b.dataset.j, view = $('#jar-view');
  if (act === 'goal-edit') { goalEditing = true; renderJar(); const n = $('#goal-name'); if (n) n.focus(); return; }
  if (act === 'bk-file' || act === 'bk-code') { exportBackup(act === 'bk-file' ? 'file' : 'code'); return; }
  if (act === 'bk-open') { bk.err = ''; $('#bk-input').click(); return; }
  if (act === 'bk-paste') { bk.paste = !bk.paste; bk.err = ''; bk.pending = null; renderJar(); (bk.paste ? $('#bk-text') : $('[data-j="bk-paste"]')).focus(); return; }
  if (act === 'bk-paste-close') { bk.paste = false; bk.err = ''; renderJar(); $('[data-j="bk-paste"]').focus(); return; }
  if (act === 'bk-cancel') { bk.pending = null; renderJar(); $('[data-j="bk-open"]').focus(); say('가져오기를 그만뒀어요.'); return; }
  if (act === 'bk-merge' || act === 'bk-replace' || act === 'bk-new') { if (bk.pending) applyBackup(bk.pending, act === 'bk-merge' ? 'merge' : act === 'bk-new' ? 'new' : 'replace'); return; }
  const li = b.closest('li');
  if (!li) return;
  const id = li.dataset.id, again = key => { const row = $$('[data-id]', view).find(x => x.dataset.id === id), t = row && $(`[data-j="${key}"]`, row); if (t) t.focus(); };
  if (act === 'del') { jarAsk = id; renderJar(); again('del-no'); say('이 기록을 지울까요?'); return; }
  if (act === 'del-no') { jarAsk = null; renderJar(); again('del'); return; }
  if (act === 'del-yes') {
    const key = li.dataset.kind === 'jar' ? 'jar' : 'bought';
    jarAsk = null;
    state[key] = state[key].filter(x => x.id !== id);
    saveState(); keepFocus(view, renderJar); toast('기록을 지웠어요.');
  }
}
function onJarSubmit(ev) {
  if (ev.target.id === 'bk-form') { ev.preventDefault(); takeBackup($('#bk-text').value); return; }
  if (ev.target.id !== 'goal-form') return;
  ev.preventDefault();
  const name = $('#goal-name').value.trim(), amount = digits($('#goal-amt').value);
  if (!name || !amount) { toast('목표 이름과 금액을 모두 적어 주세요.'); return; }
  if (amount > MAX_WON) { toast('목표 금액은 1조 원까지 정할 수 있어요.'); $('#goal-amt').focus(); return; }
  state.goal = { name, amount };
  track('jar_goal_set');
  goalEditing = false;
  saveState(); renderJar(); $('[data-j="goal-edit"]').focus(); toast('목표를 정했어요. 참을 때마다 가까워져요.');
}

/* ── 화면 전환·배지 ─────────────────────── */
function updateBadges() {
  $('#wait-badge').textContent = state.wait.length ? String(state.wait.length) : '';
  const total = jarTotal();
  $('#jar-badge').textContent = total ? shortWon(total) : '';
  renderDue();
}
function showView(v) {
  if (!['analyze', 'wait', 'jar'].includes(v)) v = 'analyze';
  const opened = $(`#view-${v}`).hidden; // 이미 보던 탭을 다시 누른 건 열기로 세지 않는다
  $$('.tab').forEach(t => { const on = t.dataset.view === v; t.setAttribute('aria-selected', String(on)); t.tabIndex = on ? 0 : -1; });
  $$('.view').forEach(s => { s.hidden = s.id !== 'view-' + v; });
  if (v === 'wait') { renderWait(); if (opened) track('open_wait'); }
  if (v === 'jar') { renderJar(); if (opened) track('open_jar'); }
  if (v === 'analyze' && current) {
    const d = current.decided;
    // 보류함·저금통에서 그 기록을 이미 정리했다면 결정 바 문구도 맞춰 둔다
    if (d && !d.closed && !state[d.key].some(x => x.id === d.id)) {
      d.closed = true; d.msg = d.key === 'wait' ? '보류함에서 정리했어요.' : '저금통에서 기록을 지웠어요.';
      renderActions(current);
    }
    requestAnimationFrame(() => drawCrowd(current, false));
  }
}
// 버튼으로 화면을 옮겼다면 키보드 포커스도 그 화면 첫머리로 옮긴다
function focusView(v) {
  const el = v === 'analyze' ? $('#item') : $(`#view-${v} h2`);
  if (el) el.focus({ preventScroll: true });
}

/* ── 시작 ───────────────────────────────── */
function start() {
  document.documentElement.lang = 'ko';
  $('#stats-note').hidden = !HAS_STATS;
  buildForm();
  bindMoney($('#price'));
  bindMoney($('#wage'));
  // 품목·종류·가격 중 하나라도 바꾸면, 앞서 확인받은 금액은 잊고 다음 제출 때 다시 본다
  $('#item').addEventListener('input', () => { clearItemError(); priceOk = null; clearExample(); syncTypeUI(); });
  // 품목을 다 적고 나왔을 때 고른 종류와 맞지 않으면 화면 읽기 프로그램에도 알린다
  $('#item').addEventListener('change', () => { if (typeNote) say(typeNote); });
  $('#price').addEventListener('input', () => { priceOk = null; if ($('#price-hint').classList.contains('is-check')) syncTypeUI(); });
  $('#type-seg').addEventListener('change', () => { priceOk = null; syncTypeUI(); });
  // 결과를 낸 뒤 신고서를 고치면, 아래 결과가 고치기 전 입력으로 낸 것임을 알린다
  $('#form').addEventListener('input', markStale);
  $('#form').addEventListener('change', markStale);
  $('#type-hint').addEventListener('click', ev => {
    const b = ev.target.closest('[data-type]');
    if (!b) return;
    const r = $(`#type-seg input[value="${b.dataset.type}"]`);
    r.checked = true;
    priceOk = null;
    markStale({ target: r }); // 코드로 바꾼 선택은 change가 오지 않으니 직접 알린다
    syncTypeUI();
    r.focus(); // 누른 링크가 사라지니 포커스를 새로 고른 종류로 옮긴다
  });
  $('#examples').addEventListener('click', ev => {
    const b = ev.target.closest('[data-ex]');
    if (!b) return;
    const x = EXAMPLES[Number(b.dataset.ex)];
    fillForm(x);
    analyze(readForm());
  });
  $('#form').addEventListener('submit', ev => {
    ev.preventDefault();
    const inp = readForm();
    if (!inp.item) {
      // 알림은 몇 초 뒤 사라지니, 오류 문장을 입력칸 아래에 남기고 입력칸의 설명으로 이어 둔다
      const item = $('#item');
      item.setAttribute('aria-invalid', 'true'); item.setAttribute('aria-describedby', 'item-err');
      $('#item-err').hidden = false;
      item.focus();
      return;
    }
    if (!checkPrice(inp)) return;
    if ($('#price-hint').classList.contains('is-check')) syncTypeUI(); // 확인을 받았으니 안내 문구를 원래대로 돌린다
    $('#ex-note').hidden = true;
    analyze(inp);
  });
  $('#result').addEventListener('click', ev => {
    const b = ev.target.closest('[data-act]');
    if (!b || !current) return;
    const a = current, act = b.dataset.act;
    // 신고서를 비운 뒤의 이전 결과로는 새로 기록하지 않는다(되돌리기·복사·이미지는 그대로 된다)
    if (a.retired && ['resist', 'hold', 'buy', 'bought'].includes(act)) { toast('새 신고서를 쓰는 중이에요. 이 결과로 기록하려면 다시 분석해 주세요.'); return; }
    if (['resist', 'hold', 'bought'].includes(act) && saveAmount(a) > MAX_WON) { toast('1조 원이 넘는 금액은 저금통과 보류함에 기록할 수 없어요.'); return; }
    if (act === 'resist' || act === 'hold' || act === 'bought') track('decide', { action: act });
    else if (act === 'copy' || act === 'card') track('share', { how: act });
    else if (act === 'mine') track('shared_mine');
    // 결정을 기록하고 결정 바를 다시 그린다. 키보드로 눌렀다면 포커스를 바 안에 돌려놓는다.
    const settle = (d, msg) => {
      const refocus = document.activeElement === b;
      a.decided = d;
      renderActions(a);
      if (refocus) $('#actions button').focus();
      toast(msg);
    };
    if (act === 'resist') {
      const x = { id: uid(), name: a.name, amount: Math.round(saveAmount(a)), at: Date.now() };
      state.jar.unshift(x);
      saveState(); coinDrop(b);
      settle({ key: 'jar', id: x.id, go: 'jar', msg: `${a.type === 'sub' ? '1년 치 ' : ''}${krw(x.amount)}을 저금했어요.` }, `저금통에 ${krw(x.amount)}을 넣었어요.`);
    } else if (act === 'hold') {
      const h = Number($('#hold-dur').value) || 72;
      settle({ key: 'wait', id: addWait(a, h), go: 'wait', msg: `${holdLabel(h)} 동안 보류 중이에요.` }, `${holdLabel(h)} 동안 보류함에 넣어 둘게요.`);
    } else if (act === 'buy') {
      const p = $('#buy-panel');
      p.hidden = !p.hidden;
      // 점검 창을 닫는 클릭은 결정이 아니므로 열 때만 센다
      if (!p.hidden) { track('decide', { action: 'buy' }); p.scrollIntoView({ block: 'nearest', behavior: reduceMotion() ? 'auto' : 'smooth' }); }
    } else if (act === 'bought') {
      const x = { id: uid(), name: a.name, amount: Math.round(saveAmount(a)), at: Date.now() };
      if (a.level.key === 'ok') x.need = true; // 통과 판정에서 산 건 '필요해서 샀어요'로 남기고 참은 비율에서 뺀다
      state.bought.unshift(x);
      saveState();
      settle({ key: 'bought', id: x.id, go: 'jar', msg: '구매를 기록했어요.' }, '구매 기록을 남겼어요. 잘 쓰세요!');
    } else if (act === 'undo') {
      const d = a.decided;
      if (!d) return;
      if (!state[d.key].some(x => x.id === d.id)) { toast('보류함이나 저금통에서 이미 정리한 기록이라 되돌릴 게 없어요.'); return; }
      state[d.key] = state[d.key].filter(x => x.id !== d.id);
      saveState();
      settle(null, '결정을 되돌렸어요.');
    } else if (act === 'vote') {
      // 한 분석에 한 번만 보낸다. 다시 그려도 a.voted가 남아 있어 '고마워요!'로 보인다.
      if (a.voted) return;
      const refocus = document.activeElement === b;
      a.voted = b.dataset.vote === 'down' ? 'down' : 'up';
      track('feedback', { vote: a.voted });
      renderFeedback(a);
      if (refocus) $('#feedback .fb-done').focus();
    } else if (act === 'copy') copyText(shareText(a), '결과와 같은 결과를 여는 링크를 복사했어요.');
    else if (act === 'mine') {
      // 링크로 받은 결과를 보던 사람이 자기 것을 적도록 신고서를 비우고 품목 칸으로 데려간다.
      // render.js에 '다른 것 따져 보기'(newSlip, 시급은 남김)가 있으면 같은 길을 쓴다.
      if (typeof newSlip === 'function') { newSlip(); return; }
      resetForm(); retireResult();
      $('.slip').scrollIntoView({ behavior: reduceMotion() ? 'auto' : 'smooth', block: 'start' });
      $('#item').focus({ preventScroll: true });
    }
    else if (act === 'card') openCard(a, b);
    else if (act === 'stop') { if (ai.ctl) ai.ctl.abort(); }
    else if (act === 'retry') runAI(a);
  });
  $('#wait-list').addEventListener('click', onWaitClick);
  $('#jar-view').addEventListener('click', onJarClick);
  $('#jar-view').addEventListener('submit', onJarSubmit);
  $('#jar-view').addEventListener('change', onJarChange);
  // 다른 탭에서 기록을 바꾸면 이 탭도 따라간다
  window.addEventListener('storage', ev => {
    if (ev.key !== STORE_KEY && ev.key !== null) return;
    state = loadState(); waitAsk = null; jarAsk = null;
    updateBadges();
    if (!$('#view-wait').hidden) renderWait();
    if (!$('#view-jar').hidden) renderJar();
  });
  document.addEventListener('click', ev => {
    const g = ev.target.closest('[data-go]');
    if (g) { showView(g.dataset.go); window.scrollTo({ top: 0 }); focusView(g.dataset.go); }
    const t = ev.target.closest('.tab');
    if (t) showView(t.dataset.view);
    // 주소의 #analyze가 그대로면 hashchange가 오지 않으니 로고는 직접 첫 화면으로 돌린다
    if (ev.target.closest('#brand')) showView('analyze');
  });
  $('.tabs').addEventListener('keydown', ev => {
    if (!['ArrowRight', 'ArrowLeft', 'Home', 'End'].includes(ev.key)) return;
    const tabs = $$('.tab'), i = tabs.indexOf(document.activeElement);
    if (i < 0) return;
    ev.preventDefault();
    const next = ev.key === 'Home' ? tabs[0] : ev.key === 'End' ? tabs[tabs.length - 1]
      : tabs[(i + (ev.key === 'ArrowRight' ? 1 : tabs.length - 1)) % tabs.length];
    next.focus(); showView(next.dataset.view);
  });
  window.addEventListener('hashchange', () => {
    // 이미 열린 탭에 공유 링크를 붙여 넣으면 새로 읽지 않고 주소 뒤만 바뀌니 여기서도 받는다
    const code = hashShareCode(location.hash);
    if (code != null) {
      try { history.replaceState(history.state, '', location.pathname + location.search); } catch (e) { /* 그대로 둔다 */ }
      showView('analyze');
      if (openShared(readShareCode(code) || { bad: true })) showSharedResult();
      return;
    }
    showView(location.hash.slice(1));
  });
  let rz = 0;
  window.addEventListener('resize', () => { clearTimeout(rz); rz = setTimeout(() => { if (current) { drawCrowd(current, false); renderCurve(current); } }, 150); });
  const mq = window.matchMedia && matchMedia('(prefers-color-scheme: dark)');
  if (mq && mq.addEventListener) mq.addEventListener('change', () => current && drawCrowd(current, false));
  new MutationObserver(() => current && drawCrowd(current, false)).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
  setInterval(() => { renderDue('notify'); updateBadges(); if (!$('#view-wait').hidden) keepFocus($('#wait-list'), renderWait); }, 30000);

  syncTypeUI();
  initAI();
  initCard();
  const shared = SHARED && openShared(SHARED);
  if (!shared) {
    const ex = EXAMPLES[0];
    analyze({ item: ex.item, price: ex.price, type: 'auto', reasons: ex.reasons, since: ex.since, similar: !!ex.similar, wage: WAGE_MIN }, { example: true });
  }
  updateBadges();
  renderDue('init');
  showView(shared ? 'analyze' : location.hash.slice(1));
  if (shared) showSharedResult();
}
// 받은 공유 링크로 분석을 그린다. 보낸 사람의 시급은 없으니 최저임금으로 계산하고, 결정 기록·통계의 '분석'으로는 세지 않는다.
function openShared(x) {
  if (!x || x.bad) {
    const msg = x && x.why === 'amount' ? '링크에 담긴 금액이 앱이 계산할 수 있는 한도(1조 원)를 넘어서 열 수 없어요.' : '공유 링크를 읽지 못했어요. 링크가 중간에 잘리지 않았는지 확인해 주세요.';
    setTimeout(() => toast(msg), 300);
    return false;
  }
  fillForm(x, 'link');
  const inp = { item: x.item, price: x.price, type: x.type, reasons: x.reasons, since: x.since, similar: x.similar, wage: WAGE_MIN };
  if (x.usesM) inp.usesM = x.usesM;
  const a = analyzeLocal(inp);
  a.example = true; a.shared = { score: x.score, why: x.why, ver: x.ver };
  renderResult(a, 'shared');
  track('open_shared', { cat: a.type, item: a.entryId || 'other', verdict: a.level.key });
  return true;
}
function showSharedResult() {
  requestAnimationFrame(() => {
    $('#result').scrollIntoView({ block: 'start' });
    $('#sec-verdict h2').focus({ preventScroll: true });
  });
}
// 새 신고서로 넘어갈 때 아래의 이전 결과를 잠근다: 진행 중인 Claude 분석을 멈추고, 결정 버튼을 끄고, '이전 결과'로 표시한다
function retireResult() {
  const a = current;
  if (!a || a.retired) return;
  a.retired = true;
  if (ai.ctl) ai.ctl.abort();
  if (ai.chatCtl) { ai.chatCtl.abort(); ai.chatCtl = null; ai.chatBusy = false; } // 늦게 끝나는 이전 담판이 새 결과를 막지 않게
  setStatus('stale');
  lockDecisions(a);
}
// 이전 결과의 결정 버튼·구매 점검·담판 입력을 끈다. render.js의 renderActions가 다시 그린 뒤에도 부른다.
function lockDecisions(a) {
  if (!a || !a.retired) return;
  $$('#actions [data-act="resist"], #actions [data-act="hold"], #actions [data-act="buy"], #actions select, #buy-panel button, #buy-panel input, #chat-in, #chat-go').forEach(el => { el.disabled = true; });
  const panel = $('#buy-panel');
  if (panel) panel.hidden = true;
}
function resetForm() {
  fillForm({ item: '', price: null, type: 'auto', reasons: [], since: SINCE[1][0], similar: false });
  exFill = null;
}
if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start);
else start();
