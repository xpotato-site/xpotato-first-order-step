export const HORIZON = 6;  // time displayed, in units of τ
export const TAU_FRACTION = -Math.expm1(-1);

const decimal = /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i;
export const fields = Object.freeze({
  gain: { label: 'ゲイン K', min: 1e-12, max: 1e12 },
  tau: { label: '時定数 τ', min: 1e-6, max: 1e6, positive: true },
  initial: { label: '初期値 y₀', min: 1e-12, max: 1e12 },
  step: { label: '入力 U₀', min: 1e-12, max: 1e12 },
});

export const examples = Object.freeze({
  rise: Object.freeze({ gain: '2', tau: '1.5', initial: '0', step: '3' }),
  decay: Object.freeze({ gain: '1', tau: '.5', initial: '4', step: '0' }),
  crosses: Object.freeze({ gain: '2', tau: '2', initial: '3', step: '-2' }),
});

function parse(raw, rule) {
  const token = String(raw ?? '').normalize('NFKC').replace(/[−‐]/g, '-').trim();
  if (token.length > 64 || !decimal.test(token)) return '整数・小数・指数表記で入力してください。';
  const value = Number(token);
  const representableZero = !/[1-9]/.test(token.split(/[eE]/)[0]);
  if (rule.positive && !(value >= rule.min && value <= rule.max)) {
    return '0.000001〜1000000 秒の範囲で入力してください。';
  }
  if (!Number.isFinite(value) || (value === 0 && !representableZero) ||
      (value !== 0 && (Math.abs(value) < rule.min || Math.abs(value) > rule.max))) {
    return '0、または絶対値が 10⁻¹²〜10¹² の数を入力してください。';
  }
  return value === 0 ? 0 : value;
}

export function prepare(values) {
  const parameters = {};
  const errors = {};
  for (const key of Object.keys(fields)) {
    const value = parse(values[key], fields[key]);
    if (typeof value === 'number') parameters[key] = value;
    else errors[key] = value;
  }
  if (Object.keys(errors).length > 0) return { errors };
  const { gain, tau, initial, step } = parameters;
  const steady = gain * step || 0;
  const delta = steady - initial;
  return { response: Object.freeze({
    gain, tau, initial, step, steady, delta,
    atTau: valueAt({ initial, steady, delta, tau }, 1),
    behavior: delta > 0 ? 'rise' : delta < 0 ? 'decay' : 'constant',
  }) };
}

export function progressAt(ratio) {
  if (!Number.isFinite(ratio) || ratio < 0) throw new RangeError('Expected finite t/τ ≥ 0.');
  return -Math.expm1(-ratio) || 0;
}

export function valueAt({ initial, steady, delta }, ratio) {
  const p = progressAt(ratio);
  if (ratio === 0 || delta === 0) return initial;
  // Near 0, avoid subtracting almost-equal exponentials; near ∞, add a tiny residual to y∞.
  return (ratio < 1 ? initial + delta * p : steady - delta * Math.exp(-ratio)) || 0;
}

export function inspectAt(response, ratio) {
  const p = progressAt(ratio);
  return {
    time: ratio * response.tau,
    value: valueAt(response, ratio),
    fraction: response.delta === 0 ? null : p,
  };
}

export function format(value, digits = 9) {
  if (value === 0) return '0';
  const magnitude = Math.abs(value);
  const compact = magnitude >= 1e7 || magnitude < 1e-4
    ? Number(value.toPrecision(digits)).toExponential()
    : String(Number(value.toPrecision(digits)));
  return compact.replaceAll('-', '−').replace('e+', 'e');
}
