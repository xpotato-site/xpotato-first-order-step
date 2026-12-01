import assert from 'node:assert/strict';
import { test } from 'node:test';
import { examples, format, inspectAt, prepare, progressAt, TAU_FRACTION, valueAt } from '../src/model.mjs';

function make(gain, tau, initial, step) {
  const result = prepare({ gain, tau, initial, step });
  assert.ok(result.response, JSON.stringify(result.errors));
  return result.response;
}
function near(result, expected, rel = 2e-10) {
  assert.ok(Math.abs(result - expected) <= rel * Math.max(1, Math.abs(expected)), result + ' != ' + expected);
}

test('example values including exact initial value and 63.2% of signed transition', () => {
  const expected = { rise: [0, 6], decay: [4, 0], crosses: [3, -4] };
  for (const [name, example] of Object.entries(examples)) {
    const r = prepare(example).response;
    const [initial, steady] = expected[name];
    assert.equal(valueAt(r, 0), initial);
    assert.equal(r.steady, steady);
    near(r.atTau, initial + (steady - initial) * (1 - Math.exp(-1)));
    near((r.atTau - initial) / (steady - initial), TAU_FRACTION);
    assert.equal((TAU_FRACTION * 100).toFixed(1), '63.2');
  }
});

test('constant when initial equals steady; progress fraction is undefined', () => {
  for (const [gain, tau, initial, step] of [[2, 1, 4, 2], [-2, 1, -4, 2], [0, 1, 0, -9], [1, 3, '−０', 0]]) {
    const r = make(gain, tau, initial, step);
    assert.equal(r.behavior, 'constant');
    for (const ratio of [0, 0.1, 1, 6, 30]) {
      const res = inspectAt(r, ratio);
      assert.equal(res.value, r.initial);
      assert.equal(res.fraction, null);
      assert.equal(res.time, ratio * r.tau);
    }
  }
});

test('several signs, zero gain/step, ticks and hand-calculated landmarks', () => {
  const zeroGain = make(0, 2, -5, 12);
  assert.equal(zeroGain.steady, 0);
  assert.equal(zeroGain.behavior, 'rise');
  near(valueAt(zeroGain, 1), -5 / Math.E);
  const negativeGain = make(-3, 2, -6, -2);
  assert.equal(negativeGain.steady, 6);
  near(valueAt(negativeGain, Math.log(2)), 0);
  const downward = make(2, 0.1, 1, -2);
  assert.equal(downward.behavior, 'decay');
  near(valueAt(downward, Math.log(5 / 4)), 0);
  near(valueAt(make(1, 1, 0, 1), 5), 0.9932620530009145);
});

test('reject nonnumeric, nonfinite, and unsupported magnitudes; accept fullwidth and scientific notation', () => {
  const base = { gain: '1', tau: '1', initial: '0', step: '2' };
  for (const tau of ['0', '-1', '1e-7', '1000001', '1e9999', 'Infinity', '1.5s', 'NaN', '1,000', '']) {
    assert.ok(prepare({ ...base, tau }).errors.tau, tau);
  }
  for (const field of ['gain', 'initial', 'step']) {
    for (const value of ['1e-500', '1e13', '0x6', '1/2', '.', '9'.repeat(65), '1e-13']) {
      assert.ok(prepare({ ...base, [field]: value }).errors[field], field + '/' + value);
    }
  }
  const r = make('−２.２ｅ１', '１.２５ｅ－３', '　−.２　', '+３');
  assert.deepEqual([r.gain, r.tau, r.initial, r.step, r.steady], [-22, .00125, -.2, 3, -66]);
  assert.throws(() => progressAt(-1), RangeError);
  assert.throws(() => progressAt(Infinity), RangeError);
});

test('finite time and output for large products, tiny values, and both extremes of τ', () => {
  for (const tau of [1e-6, 1e6]) {
    for (const gain of [1e12, -1e12, 1e-12, -1e-12]) {
      for (const step of [1e12, -1e12, 1e-12, -1e-12, 0]) {
        const r = make(gain, tau, -1e12, step);
        assert.equal(r.steady, gain * step || 0);
        for (let i = 0; i <= 600; i++) {
          const { time, value } = inspectAt(r, i / 100);
          assert.ok(Number.isFinite(time) && Number.isFinite(value));
          assert.ok(Number.isFinite(r.atTau));
          assert.ok(value >= Math.min(r.initial, r.steady) && value <= Math.max(r.initial, r.steady));
        }
      }
    }
  }
  const decay = make(0, 1, 1e12, 0);
  assert.equal(valueAt(decay, 40), 1e12 * Math.exp(-40));
  const rise = make(1e-12, 1, 0, 1e-12);
  assert.ok(Math.abs(valueAt(rise, 1e-14) - 1e-38) < 1e-51);
});

test('response satisfies the normalized ODE by independent finite difference', () => {
  const h = 1e-5;
  for (const gain of [-4, 0, 2]) {
    for (const tau of [1e-6, 2, 1e6]) {
      for (const initial of [-5, 0, 6]) {
        for (const step of [-7, 0, 4]) {
          const r = make(gain, tau, initial, step);
          for (const u of [.01, .7, 1, 3, 5]) {
            const gradient = (valueAt(r, u + h) - valueAt(r, u - h)) / (2 * h);
            near(gradient + valueAt(r, u), gain * step, 3e-9);
          }
        }
      }
    }
  }
});

test('independent Simpson quadrature matches Laplace expression including initial value', () => {
  for (const [gain, tau, initial, step] of [[2, 1.5, 4, 3], [-2, .01, 0, 3], [-8, 50, -5, 0], [0, .8, 0, 3]]) {
    const r = make(gain, tau, initial, step);
    for (const sigma of [1, 2, 4]) {
      // Integrate in x=t/τ, so dt=τ dx. sigma=τs.
      const s = sigma / tau;
      const n = 20000;
      const limit = 35;
      const f = (x) => valueAt(r, x) * Math.exp(-sigma * x) * tau;
      const h = limit / n;
      let total = f(0) + f(limit);
      for (let i = 1; i < n; i++) total += (i % 2 === 0 ? 2 : 4) * f(i * h);
      near(total * h / 3, (gain * step / s + tau * initial) / (1 + tau * s), 1e-9);
    }
  }
});

test('rounding chooses standard/scientific notation and removes signed zero', () => {
  assert.equal(format(-0), '0');
  assert.equal(format(-1.123456789e20), '−1.12345679e20');
  assert.equal(format(1e-24), '1e−24');
  assert.equal(format(123.45), '123.45');
});
