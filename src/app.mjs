import { examples, fields, format, HORIZON, inspectAt, prepare, progressAt, TAU_FRACTION } from './model.mjs';

const $ = (id) => document.getElementById(id);
const controls = Object.fromEntries(Object.keys(fields).map((key) => [key, $(key)]));
const chart = $('chart');
const plot = $('plot');
const slider = $('position');
let response;
let cursor, cursorDot;
let coords;
const behaviorLabel = { rise: '増加', decay: '減少', constant: '変化なし' };
const NS = 'http://www.w3.org/2000/svg';

function v(name, attrs, text) {
  const node = document.createElementNS(NS, name);
  for (const [key, value] of Object.entries(attrs)) node.setAttribute(key, value);
  if (text !== undefined) node.textContent = text;
  return node;
}

function line(x1, y1, x2, y2, cls) {
  return v('line', { x1, y1, x2, y2, class: cls });
}

function axisText(x, y, value, align, cls = '') {
  return v('text', { x, y, 'text-anchor': align, class: cls }, value);
}

function showPoint() {
  if (!response || !coords) return;
  const ratio = Number(slider.value);
  const { time, value, fraction } = inspectAt(response, ratio);
  const x = coords.xAt(ratio);
  cursor.setAttribute('x1', x);
  cursor.setAttribute('x2', x);
  cursor.setAttribute('data-on-tau', String(ratio === 1));
  cursorDot.setAttribute('cx', x);
  cursorDot.setAttribute('cy', coords.yAt(progressAt(ratio)));
  const atTime = format(time) + ' 秒';
  const atValue = format(value);
  const percent = fraction === null ? '' : ' ／ 変化量の ' + (fraction * 100).toFixed(1) + '%';
  $('position-value').textContent = 't = ' + atTime + ' ／ y(t) = ' + atValue + percent;
  slider.setAttribute('aria-valuetext', atTime + '、出力 ' + atValue + (fraction === null ? '' : '、変化量の ' + (fraction * 100).toFixed(1) + '%'));
  for (const button of document.querySelectorAll('[data-ratio]')) {
    button.setAttribute('aria-pressed', String(ratio === Number(button.dataset.ratio)));
  }
}

function draw() {
  if (!response) return;
  const width = Math.round(chart.clientWidth);
  const height = Math.round(chart.clientHeight);
  if (width < 100 || height < 100) return;
  chart.setAttribute('viewBox', '0 0 ' + width + ' ' + height);
  const left = 47, right = width - 15, top = 33, bottom = height - 44;
  const mid = (top + bottom) / 2;
  const positive = response.delta > 0;
  const flat = response.delta === 0;
  const edge = (bottom - top) * .12;
  const start = flat ? mid : positive ? bottom - edge : top + edge;
  const end = flat ? mid : positive ? top + edge : bottom - edge;
  const xAt = (ratio) => left + (right - left) * ratio / HORIZON;
  const yAt = (fraction) => start + (end - start) * fraction;
  coords = { xAt, yAt };
  const tauX = xAt(1), tauY = yAt(TAU_FRACTION);
  const nodes = [];
  if (!flat) nodes.push(line(left, start, right, start, 'guide'));
  nodes.push(line(left, end, right, end, 'steady'));
  nodes.push(axisText(left - 7, start + 4, flat ? 'y₀ = y∞' : 'y₀', 'end', flat ? 'legend-accent' : ''));
  if (!flat) nodes.push(axisText(left - 7, end + 4, 'y∞', 'end', 'legend-accent'));
  if (response.initial * response.steady < 0) {
    const zeroY = yAt(-response.initial / response.delta);
    nodes.push(line(left, zeroY, right, zeroY, 'guide'));
    if (Math.min(Math.abs(zeroY - start), Math.abs(zeroY - end)) >= 16) {
      nodes.push(axisText(left - 7, zeroY + 4, '0', 'end'));
    }
  }
  nodes.push(line(left, top, left, bottom, 'axis'), line(left, bottom, right, bottom, 'axis'));
  nodes.push(line(tauX, tauY, tauX, bottom, 'tau'));
  nodes.push(axisText(left, 20, '出力 y', 'start'), axisText(right, height - 6, '時刻 t', 'end'));
  for (const n of width < 410 ? [0, 1, 3, HORIZON] : [0, 1, 2, 3, 4, 5, HORIZON]) {
    const x = xAt(n);
    nodes.push(line(x, bottom, x, bottom + 5, n === 1 ? 'tau' : 'axis'));
    nodes.push(axisText(x, bottom + 20, n === 0 ? '0' : n === 1 ? 'τ' : n + 'τ',
      n === HORIZON ? 'end' : 'middle', n === 1 ? 'legend-accent' : ''));
  }
  const samples = 160;
  const d = Array.from({ length: samples + 1 }, (_, i) => {
    const ratio = i * HORIZON / samples;
    return (i === 0 ? 'M' : 'L') + xAt(ratio).toFixed(3) + ',' + yAt(progressAt(ratio)).toFixed(3);
  }).join(' ');
  nodes.push(v('path', { class: 'curve', d }));
  cursor = line(tauX, top, tauX, bottom, 'cursor');
  cursorDot = v('circle', { class: 'cursor-marker', cx: tauX, cy: tauY, r: 4.5 });
  nodes.push(cursor, v('circle', { class: 'tau-marker', cx: tauX, cy: tauY, r: 5.5 }), cursorDot);
  plot.replaceChildren(...nodes);
  showPoint();
}

function displayMetric(id, value, digits) {
  const element = $(id);
  element.textContent = format(value, digits);
  element.title = String(value);
}

function update() {
  const parsed = prepare(Object.fromEntries(Object.entries(controls).map(([key, input]) => [key, input.value])));
  for (const key of Object.keys(controls)) {
    const msg = parsed.errors?.[key] ?? '';
    const error = $(key + '-error');
    controls[key].setAttribute('aria-invalid', String(Boolean(msg)));
    error.hidden = !msg;
    error.textContent = msg;
  }
  response = parsed.response;
  $('valid').hidden = !response;
  $('invalid').hidden = Boolean(response);
  $('behavior').textContent = response ? behaviorLabel[response.behavior] : '';
  if (!response) return;

  const { initial, atTau, steady, delta, behavior } = response;
  const values = [initial, atTau, steady];
  // Expand only when genuinely distinct values would otherwise be displayed as the same number.
  const digits = new Set(values.map((value) => format(value))).size < new Set(values).size ? 17 : 9;
  displayMetric('initial-value', initial, digits);
  displayMetric('tau-value', atTau, digits);
  displayMetric('steady-value', steady, digits);
  $('chart-note').textContent = delta === 0
    ? '初期値と定常値が同じため、出力は変化しません。'
    : 't = τ（' + format(response.tau) + ' 秒）で、初期値から定常値までの変化量の 63.2% に達します。';
  $('chart-desc').textContent = '初期値 ' + format(initial, digits) + '、定常値 ' + format(steady, digits) +
    '、時定数 ' + format(response.tau) + ' 秒。' +
    (behavior === 'constant' ? '出力は一定。' : '時定数での出力は ' + format(atTau, digits) + '。');
  draw();
}

for (const input of Object.values(controls)) {
  input.addEventListener('input', (event) => { if (!event.isComposing) update(); });
  input.addEventListener('compositionend', update);
}
for (const button of document.querySelectorAll('[data-preset]')) {
  button.addEventListener('click', () => {
    const values = examples[button.dataset.preset];
    for (const key of Object.keys(controls)) controls[key].value = values[key];
    slider.value = '1';
    update();
  });
}
for (const button of document.querySelectorAll('[data-ratio]')) {
  button.addEventListener('click', () => {
    slider.value = button.dataset.ratio;
    showPoint();
  });
}
slider.addEventListener('input', showPoint);
new ResizeObserver(draw).observe(chart);
update();
