import { boot, ready, fail } from './lab.js';
import { createScene } from './scene.js';
import { designs } from './designs.js';

const $ = id => document.getElementById(id);
const canvas = $('view'), STEPS = 240;
const sizeNames = { ball: ['공 무게', 'kg'], ramp: ['길이', ''], lever: ['길이', ''], pulley: ['줄 길이', ''], domino: ['높이', ''], block: ['크기', ''], pad: ['폭', ''], box: ['폭', ''] };

let lab, scene, kinds, design, setup, selected = 0;
let state = 'idle', carry = 0, seen = 0, after = 0;
const past = [], future = [];

const all = (d = design) => [d.ball, d.cabinet, ...d.parts];
const clone = d => JSON.parse(JSON.stringify(d));
const snap = v => Math.round(v * 20) / 20;
const particle = word => (word.charCodeAt(word.length - 1) - 0xac00) % 28 ? '을' : '를';
const say = text => { $('note').textContent = text; };

// 공유 설계가 주소의 # 부분을 쓰고 있으면 페이지 안에서 초점과 스크롤만 옮긴다.
for (const link of document.querySelectorAll('a[href^="#"]')) {
  link.onclick = e => {
    if (!location.hash.startsWith('#d=') || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return;
    e.preventDefault();
    const target = $(link.hash.slice(1));
    target.focus({ preventScroll: true });
    target.scrollIntoView();
  };
}

// ── 설계 ──────────────────────────────────────────────────

/** C#이 검사·보정한 설계만 화면에 올린다. 잘못된 설계면 이유를 던지고 지금 작업을 남긴다. */
async function load(next) {
  const result = JSON.parse(lab.Load(typeof next === 'string' ? next : JSON.stringify(next)));
  if (result.error) throw new Error(result.error);
  design = result.design; setup = result;
  selected = Math.min(selected ?? 0, design.parts.length + 1);
  setState('idle');
  $('time').textContent = '0.00초'; $('acted').textContent = '0';
  showOpen(0);
  $('result').hidden = true;
  showChain([]);
  showPanel();
  if (!await scene.assemble(setup)) return;
  scene.reward(0);
  outline();
}

function outline() {
  scene.mark(state === 'idle' ? selected : null, state === 'idle' ? setup.issues.map(i => i.part) : []);
  scene.draw();
}

/** 되돌릴 수 있는 편집. 같은 슬라이더를 끄는 동안은 한 번으로 묶는다. */
let group = '';
function edit(change, name = '') {
  if (!name || name !== group) { past.push(JSON.stringify(design)); if (past.length > 100) past.shift(); }
  group = name; future.length = 0;
  const next = clone(design);
  change(next);
  if (!name.startsWith('example')) $('example').value = '';
  say('');
  return load(next).catch(report);
}

const step = (from, to) => {
  if (!from.length) return;
  to.push(JSON.stringify(design)); group = '';
  load(from.pop()).catch(report);
};
const report = error => { say(error.message); };

function add(kind) {
  if (design.parts.length >= 40) return say('부품은 40개까지 놓을 수 있습니다.');
  // 다른 부품에서 가장 먼 빈자리에 놓는다.
  let spot = [7, 4], best = -1;
  for (let x = 1.5; x <= 9; x += .5) for (let y = 1.5; y <= 6.5; y += .5) {
    const room = Math.min(...all().map(p => Math.hypot((p.x - x) * .8, p.y - y))) - .08 * Math.hypot(x - 6, y - 4);
    if (room > best) { best = room; spot = [x, y]; }
  }
  selected = design.parts.length + 2;
  edit(d => d.parts.push({ k: kind, x: spot[0], y: spot[1], r: kind === 'hammer' ? -90 : 0, s: 0 }));
}

function remove() {
  if (selected < 2) return;
  const index = selected - 2;
  selected = 0;
  edit(d => d.parts.splice(index, 1));
}

function duplicate() {
  if (selected < 2) return;
  const source = clone(all()[selected]);
  selected = design.parts.length + 2;
  edit(d => d.parts.push({ ...source, x: source.x + .5 }));
}

const move = (dx, dy, name) => edit(d => { const p = all(d)[selected]; p.x = snap(p.x + dx); p.y = snap(p.y + dy); }, name);
const turn = by => edit(d => { all(d)[selected].r += by; }, 'turn' + selected);

// ── 실행 ──────────────────────────────────────────────────

async function run() {
  if (setup.blocked) return say('겹친 부품을 먼저 떼어 놓으세요.');
  if (state !== 'idle') await load(design);
  say('');
  lab.Start();
  carry = seen = after = 0;
  setState('running');
  outline();
  scene.trace(true);
}

const reset = () => load(design).then(() => scene.home()).catch(report);

function setState(value) {
  state = value;
  document.body.dataset.run = value;
  $('run').textContent = value === 'idle' ? '공 놓기' : value === 'running' ? '처음부터' : '다시 보기';
}

function advance(dt) {
  if (state === 'idle') return;
  if (state !== 'running' && (after += dt) > 2.5) return;
  carry += Math.min(dt, .1) * STEPS * $('speed').value;
  const count = Math.floor(carry);
  if (!count) return;
  carry -= count;
  const [phase, time, open, events, ...poses] = lab.Step(count);
  scene.pose(poses);
  if (state === 'running') {
    scene.trace();
    $('time').textContent = time.toFixed(2) + '초';
    if (events !== seen) follow(JSON.parse(lab.Report()));
    if (phase) finish(JSON.parse(lab.Report()));
  }
  showOpen(open);
  const lift = state === 'success' ? Math.min(1, after / 1.2) : 0;
  scene.reward(open, 1 - (1 - lift) ** 3);
}

function follow({ events }) {
  for (const e of events.slice(seen)) {
    const at = scene.pulse(e.part);
    if ($('follow').checked) scene.look(at.x, at.y, innerWidth < 660 ? 2.4 : 1.8);
  }
  seen = events.length;
  $('acted').textContent = events.length - 1;
  showChain(events);
}

function finish(outcome) {
  setState(outcome.state);
  if ($('follow').checked && outcome.state === 'success') scene.look(all()[1].x - 1.5, all()[1].y + 1.5, 1.8);
  $('time').textContent = outcome.time.toFixed(2) + '초';
  $('verdict').textContent = outcome.state === 'success' ? '서랍을 열었습니다' : '연쇄가 멈췄습니다';
  $('reason').textContent = outcome.text;
  const s = outcome.score, rows = outcome.state === 'success' ? [['성공', s.goal], ['연쇄 단계', s.links], ['놓은 부품', s.parts], ['걸린 시간', s.time], ['점수', s.total]] : [];
  $('score').replaceChildren(...rows.flatMap(([name, value], i) => ['dt', 'dd'].map((tag, j) => {
    const node = document.createElement(tag);
    node.textContent = j ? (value > 0 && i < 4 ? '+' : '') + value : name;
    if (i === 4) node.className = 'total';
    return node;
  })));
  $('result').hidden = false;
  showChain(outcome.path.length ? outcome.events.filter(e => outcome.path.includes(e.part)) : outcome.events);
}

// ── 패널 ──────────────────────────────────────────────────

const label = index => {
  const p = all()[index], name = kinds[p.k].name;
  if (index < 2) return name;
  const same = design.parts.filter(q => q.k === p.k);
  return same.length > 1 ? `${name} ${same.indexOf(p) + 1}` : name;
};

function showOpen(open) {
  const percent = Math.round(open * 100);
  $('open').textContent = percent + '%'; $('open-bar').value = percent;
}

function showChain(events) {
  if (!events.length) {
    const li = document.createElement('li');
    li.className = 'empty'; li.textContent = '공을 놓으면 어느 부품이 무엇을 움직였는지 차례로 나타납니다.';
    return $('chain').replaceChildren(li);
  }
  $('chain').replaceChildren(...events.map(e => {
    const li = document.createElement('li'), b = document.createElement('button'), t = document.createElement('time');
    b.type = 'button'; b.textContent = label(e.part);
    if (e.cause >= 0) b.title = `${label(e.cause)}에서 힘을 받음`;
    t.textContent = e.t.toFixed(2);
    b.append(t);
    b.onclick = () => { const p = scene.position(e.part); scene.pulse(e.part); scene.look(p.x, p.y, 1.8); };
    if (e.part === 1) li.className = 'goal';
    li.append(b);
    return li;
  }));
}

function showPanel() {
  const p = all()[selected], kind = kinds[p.k];
  $('part').replaceChildren(...all().map((_, i) => new Option(label(i), i, false, i === selected)));
  $('count').textContent = `${design.parts.length}/40`;
  if (document.activeElement !== $('x')) $('x').value = +p.x.toFixed(2);
  if (document.activeElement !== $('y')) $('y').value = +p.y.toFixed(2);
  $('turn-row').hidden = !kind.turn;
  $('turn').min = -kind.turn; $('turn').max = kind.turn; $('turn').value = p.r;
  $('turn-value').textContent = Math.round(p.r) + '°';
  const [name, unit] = sizeNames[p.k] ?? [];
  $('size-row').hidden = !name;
  if (name) {
    $('size-name').textContent = name;
    $('size').min = kind.min; $('size').max = kind.max; $('size').value = p.s;
    $('size-value').textContent = p.s.toFixed(2) + unit;
  }
  $('copy').disabled = $('remove').disabled = selected < 2;
  $('undo').disabled = !past.length; $('redo').disabled = !future.length;
  $('issues').replaceChildren(...setup.issues.map(i => Object.assign(document.createElement('li'), { textContent: i.text })));
  $('run').disabled = setup.blocked; $('reset').disabled = false;
}

async function select(index) {
  selected = index; group = '';
  if (state !== 'idle') await load(design); else { showPanel(); outline(); }
}

// ── 파일과 링크 ─────────────────────────────────────────────

const compact = d => JSON.stringify([d.v, d.name, ...all(d).map(p => [p.k, p.x, p.y, p.r, p.s])]);
function expand(text) {
  const [v, name, ...rows] = JSON.parse(text);
  const [ball, cabinet, ...parts] = rows.map(([k, x, y, r, s]) => ({ k, x, y, r, s }));
  return { v, name, ball, cabinet, parts };
}
const encode = text => btoa(String.fromCharCode(...new TextEncoder().encode(text))).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '');
const decode = text => new TextDecoder().decode(Uint8Array.from(atob(text.replaceAll('-', '+').replaceAll('_', '/')), c => c.charCodeAt(0)));

async function openShared() {
  const code = location.hash.match(/^#d=(.+)$/)?.[1];
  if (!code) return false;
  try {
    let shared;
    try { shared = expand(decode(code)); } catch { throw new Error('공유 링크가 손상되어 기본 예제를 열었습니다.'); }
    await load(shared);
    $('example').value = '';
    say('공유받은 설계를 열었습니다.');
    return true;
  } catch (error) { report(error); return false; }
}

function save() {
  const url = URL.createObjectURL(new Blob([JSON.stringify(design, null, 2)], { type: 'application/json' }));
  Object.assign(document.createElement('a'), { href: url, download: 'goldberg.json' }).click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  say('goldberg.json으로 저장했습니다.');
}

async function share() {
  const url = new URL(location.href);
  url.hash = 'd=' + encode(compact(design));
  history.replaceState(null, '', url);
  try { await navigator.clipboard.writeText(url.href); say('이 설계가 담긴 링크를 복사했습니다.'); }
  catch { say('주소창에 설계 링크를 만들었습니다. 주소를 복사하세요.'); }
}

// ── 입력 ──────────────────────────────────────────────────

function bindPanel() {
  $('example').replaceChildren(new Option('직접 만든 설계', '', false, false), ...designs.map((d, i) => new Option(d.name, i)));
  $('example').options[0].hidden = true;
  $('example').value = '0';
  $('example').onchange = e => {
    const pickIndex = e.target.value;
    selected = 0;
    scene.trace(true); scene.home();
    edit(d => Object.assign(d, clone(designs[pickIndex])), 'example' + pickIndex);
  };
  $('run').onclick = run; $('reset').onclick = reset;
  $('speed').oninput = e => { $('speed-value').textContent = +e.target.value + '×'; };
  $('dismiss').onclick = () => { $('result').hidden = true; };
  $('home').onclick = () => scene.home();
  const zoom = by => { scene.stay(); scene.change({ zoom: scene.view().zoom * by }); };
  $('zoom-in').onclick = () => zoom(1.3); $('zoom-out').onclick = () => zoom(1 / 1.3);
  $('follow').checked = innerWidth < 660;
  $('part').onchange = e => select(+e.target.value);
  for (const axis of ['x', 'y']) $(axis).onchange = e => {
    const value = e.target.valueAsNumber;
    e.target.blur();
    if (Number.isFinite(value)) edit(d => { all(d)[selected][axis] = value; }); else showPanel();
  };
  $('turn').oninput = e => edit(d => { all(d)[selected].r = +e.target.value; }, 'turn' + selected);
  $('size').oninput = e => edit(d => { all(d)[selected].s = +e.target.value; }, 'size' + selected);
  $('turn').onchange = $('size').onchange = () => { group = ''; };
  $('copy').onclick = duplicate; $('remove').onclick = remove;
  $('undo').onclick = () => step(past, future); $('redo').onclick = () => step(future, past);
  $('save').onclick = save; $('share').onclick = share;
  $('open-file').onclick = () => $('file').click();
  $('file').onchange = async e => {
    const [file] = e.target.files;
    if (!file) return;
    const before = JSON.stringify(design);
    try {
      if (file.size > 100_000) throw new Error('설계 파일이 너무 큽니다.');
      selected = 0;
      await load(await file.text());
      past.push(before); future.length = 0; group = '';
      $('example').value = '';
      showPanel();
      say(`${file.name}${particle(file.name)} 불러왔습니다.`);
    } catch (error) { report(error); }
    e.target.value = '';
  };
  window.onhashchange = openShared;
}

async function fillPalette() {
  for (const [kind, info] of Object.entries(kinds)) {
    if (kind === 'ball' || kind === 'cabinet') continue;
    const b = document.createElement('button');
    b.type = 'button'; b.dataset.kind = kind;
    const img = Object.assign(new Image(), { alt: '', width: 104, height: 78, src: await scene.thumbnail(kind, info.usual) });
    b.append(img, info.name);
    b.onclick = () => add(kind);
    $('palette').append(b);
  }
}

function bindCanvas() {
  const fingers = new Map();
  let drag = null, pinch = null;
  const spread = () => { const [a, b] = [...fingers.values()]; return { d: Math.hypot(a.x - b.x, a.y - b.y), x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }; };
  const unit = () => 14.2 / canvas.clientWidth / scene.view().zoom;

  async function drop() {
    const d = drag;
    drag = null;
    canvas.style.cursor = 'grab';
    if (!d?.moved || d.part == null) return;
    const p = d.place;
    await edit(next => { Object.assign(all(next)[d.part], p); });
  }

  canvas.onpointerdown = async e => {
    canvas.focus({ preventScroll: true });
    canvas.setPointerCapture(e.pointerId);
    fingers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    scene.stay();
    if (fingers.size === 2) {
      if (drag?.moved && drag.part != null) load(design).catch(report);
      drag = null; pinch = { ...spread(), view: scene.view() };
      return;
    }
    if (fingers.size > 2) return;
    const hit = scene.pick(e.clientX, e.clientY, e.pointerType === 'touch' ? .3 : .08);
    // 실행 중에는 시점만 돌린다. 끝난 뒤 부품을 누르면 편집으로 돌아간다.
    const part = state === 'running' || e.button ? null : hit.part;
    drag = { part, x: e.clientX, y: e.clientY, at: hit.at, view: scene.view(), pan: e.button > 0 || e.shiftKey };
    if (part == null) return;
    const mine = drag;
    await select(part);
    const p = all()[part];
    mine.origin = { x: p.x, y: p.y }; mine.place = { x: p.x, y: p.y };
    canvas.style.cursor = 'grabbing';
  };
  canvas.onpointermove = e => {
    if (!fingers.has(e.pointerId)) return;
    fingers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pinch && fingers.size === 2) {
      const now = spread(), v = pinch.view;
      scene.change({ zoom: v.zoom * now.d / pinch.d });
      scene.change({ x: v.x - (now.x - pinch.x) * unit(), y: v.y + (now.y - pinch.y) * unit() });
      return;
    }
    if (!drag) return;
    const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
    if (!drag.moved && Math.hypot(dx, dy) < 4) return;
    if (drag.part == null) {
      drag.moved = true;
      if (drag.pan) scene.change({ x: drag.view.x - dx * unit(), y: drag.view.y + dy * unit() });
      else scene.change({ yaw: drag.view.yaw - dx * .004, pitch: drag.view.pitch + dy * .004 });
      return;
    }
    const at = scene.cast(e.clientX, e.clientY);
    if (!drag.origin || !at) return;
    drag.moved = true;
    const x = Math.min(14, Math.max(0, snap(drag.origin.x + at.x - drag.at.x))), y = Math.min(8, Math.max(0, snap(drag.origin.y + at.y - drag.at.y)));
    scene.nudge(drag.part, x - drag.place.x, y - drag.place.y);
    drag.place = { x, y };
    scene.mark(drag.part, []); scene.draw();
    $('x').value = x; $('y').value = y;
  };
  canvas.onpointerup = canvas.onpointercancel = e => {
    fingers.delete(e.pointerId);
    if (fingers.size < 2) pinch = null;
    if (!fingers.size) drop();
  };
  canvas.oncontextmenu = e => e.preventDefault();
  canvas.addEventListener('wheel', e => {
    e.preventDefault(); scene.stay();
    const before = scene.cast(e.clientX, e.clientY);
    scene.change({ zoom: scene.view().zoom * Math.exp(-e.deltaY * .0012) });
    const now = scene.cast(e.clientX, e.clientY), v = scene.view();
    if (before && now) scene.change({ x: v.x + before.x - now.x, y: v.y + before.y - now.y });
  }, { passive: false });

  canvas.onkeydown = e => {
    if (e.ctrlKey || e.metaKey) return;
    const far = e.shiftKey ? .5 : .05, count = design.parts.length + 2;
    const act = {
      ArrowLeft: () => move(-far, 0, 'move' + selected), ArrowRight: () => move(far, 0, 'move' + selected),
      ArrowUp: () => move(0, far, 'move' + selected), ArrowDown: () => move(0, -far, 'move' + selected),
      KeyQ: () => turn(e.shiftKey ? 15 : 1), KeyE: () => turn(e.shiftKey ? -15 : -1),
      BracketLeft: () => select((selected + count - 1) % count), BracketRight: () => select((selected + 1) % count),
      Delete: remove, Backspace: remove, Space: run, KeyR: reset
    }[e.code];
    if (!act) return;
    e.preventDefault(); act();
  };
  addEventListener('keydown', e => {
    if (!(e.ctrlKey || e.metaKey) || e.code !== 'KeyZ' && e.code !== 'KeyY' || e.target.matches('input[type=number]')) return;
    e.preventDefault();
    if (e.code === 'KeyY' || e.shiftKey) step(future, past); else step(past, future);
  });
}

// ── 시작 ──────────────────────────────────────────────────

try {
  const { exports } = await boot();
  lab = exports.Goldberg;
  kinds = JSON.parse(lab.Catalog());
  scene = await createScene(canvas);
  bindPanel();
  if (!await openShared()) await load(clone(designs[0]));
  await fillPalette();
  bindCanvas();
  let last = performance.now();
  scene.frame(0);
  requestAnimationFrame(function tick(now) {
    const dt = Math.min(.1, Math.max(0, now - last) / 1000);
    last = now;
    advance(dt);
    scene.frame(dt);
    requestAnimationFrame(tick);
  });
  ready();
} catch (error) { fail(error); }
