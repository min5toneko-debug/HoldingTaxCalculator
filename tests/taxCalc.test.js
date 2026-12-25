'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { calculate, compareYears, explainChange, propertyTax } = require('../js/taxCalc.js');

const E = 1e8;
const home = (price, extra) => ({ price: price * E, priorPrice: null, share: 1, resident: true, urban: true, adjusted: false, treatment: 'normal', ...extra });
const one = (price, owner, extra) => ({ type: 'one', owner: { age: 50, holdYears: 10, liveYears: 10, ...owner }, homes: [home(price, extra)], assumeSpecial: true });
const other = (...homes) => ({ type: 'other', owner: { age: 70, holdYears: 20, liveYears: 20 }, homes });
const p = (r) => r.persons[0];

test('1주택 20억 거주, 2027', () => {
  const r = calculate(2027, one(20));
  assert.deepEqual([p(r).base, p(r).gross, p(r).propertyCredit, p(r).tax, p(r).rural], [4.2 * E, 2340000, 756000, 950400, 190080]);
  assert.deepEqual([r.property[0].main, r.property[0].education, r.property[0].urban], [2970000, 594000, 1260000]);
  assert.equal(r.total, 4824000 + 950400 + 190080);
});

test('1주택 20억 비거주, 2027: 보유공제 절반', () => {
  const x = p(calculate(2027, one(20, { liveYears: 0 }, { resident: false })));
  assert.deepEqual([x.base, x.gross, x.propertyCredit, x.periodRate, x.tax, x.rural], [5.6 * E, 3320000, 1008000, 0.2, 1849600, 369920]);
});

test('과세 제외 기준은 공제액과 별개다', () => {
  const non = { resident: false };
  assert.equal(p(calculate(2027, one(14, {}, non))).tax, 0); // 공제 12억이지만 14억 이하는 제외
  assert.ok(p(calculate(2027, one(14.1, {}, non))).tax > 0);
  assert.equal(p(calculate(2027, one(14))).tax, 0);
  assert.equal(p(calculate(2026, one(12))).tax, 0);
  assert.ok(p(calculate(2026, one(12.1))).tax > 0);
  assert.equal(p(calculate(2027, other(home(9, non)))).tax, 0); // 공제 4억
  assert.ok(p(calculate(2027, other(home(9.1, non)))).tax > 0);
});

test('그 외 공제: 4억 + 5억 × 거주비율', () => {
  const x = p(calculate(2027, other(home(10), home(10, { resident: false }))));
  assert.equal(x.deduction, 6.5 * E);
  assert.equal(x.creditRate, 0);
  assert.equal(p(calculate(2026, other(home(10), home(10, { resident: false })))).deduction, 9 * E);
});

test('연령·기간 공제율 경계와 연도별 방식', () => {
  const rates = (year, o) => { const x = p(calculate(year, one(20, o))); return [x.ageRate, x.periodRate]; };
  assert.deepEqual([59, 60, 64, 65, 69, 70].map((age) => rates(2027, { age })[0]), [0, 0.2, 0.2, 0.3, 0.3, 0.4]);
  assert.deepEqual([4, 5, 10, 15].map((y) => rates(2027, { holdYears: 15, liveYears: y })[1]), [0.25, 0.25, 0.4, 0.5]);
  assert.deepEqual([2026, 2027, 2028].map((y) => rates(y, { holdYears: 15, liveYears: 0 })[1]), [0.5, 0.25, 0]);
  assert.equal(p(calculate(2027, one(20, { age: 70, holdYears: 15, liveYears: 15 }))).creditRate, 0.8);
});

test('세액공제 금액 한도 800만/600만', () => {
  const o = { age: 70, holdYears: 15, liveYears: 15 };
  assert.equal(p(calculate(2027, one(50, o))).credit, 8000000);
  assert.equal(p(calculate(2028, one(50, o))).credit, 6000000);
  assert.equal(p(calculate(2026, one(50, o))).creditCapped, false);
});

test('3주택 이상 세율과 주택 수 제외·합산배제', () => {
  const h = (t) => home(12, { resident: false, treatment: t });
  const three = p(calculate(2027, other(h('normal'), h('normal'), h('normal'))));
  assert.equal(three.base, 22.4 * E); // (36-4)*0.7
  assert.equal(three.gross, 1500000 + 2100000 + 7800000 + 10.4 * E * 0.02);
  const two = p(calculate(2027, other(h('normal'), h('normal'), h('notCounted'))));
  assert.equal(two.houseCount, 2);
  assert.equal(two.gross, 1500000 + 2100000 + 7800000 + 10.4 * E * 0.015);
  const excluded = calculate(2027, other(h('normal'), h('exclude')));
  assert.equal(p(excluded).total, 12 * E);
  assert.equal(excluded.property.length, 2); // 재산세는 그대로 과세
});

test('2028 추정 비율 80%', () => {
  assert.equal(p(calculate(2028, other(home(10, { adjusted: true }), home(5, { resident: false })))).fairRatio, 0.8);
  assert.equal(p(calculate(2028, one(20, {}, { adjusted: true }))).fairRatio, 0.7);
  assert.equal(p(calculate(2027, other(home(10, { adjusted: true })))).fairRatio, 0.7);
});

test('공동명의: 특례와 각자 납세 중 적은 쪽', () => {
  const joint = (price, age, y) => ({ type: 'joint', owner: { age: 40, holdYears: y, liveYears: y }, spouse: { age, holdYears: y, liveYears: y }, homes: [home(price, { share: 0.5 })] });
  const young = calculate(2027, joint(20, 40, 3));
  assert.equal(young.joint.useSingle, false);
  assert.equal(young.persons.length, 2);
  assert.equal(young.persons[0].base, 0.7 * E);
  const old = calculate(2027, joint(20, 75, 15));
  assert.equal(old.joint.useSingle, true);
  assert.equal(old.joint.taxpayer, '배우자');
  for (const r of [young, old]) assert.equal(r.comprehensiveTotal, Math.min(r.joint.singleSum, r.joint.separateSum));
  const non = joint(18, 40, 3); non.homes[0].resident = false;
  assert.equal(calculate(2027, non).comprehensiveTotal, 0); // 1인당 9억 이하는 과세 제외
});

test('재산세 1주택 비율·특례세율', () => {
  const t = (price, special = true) => propertyTax(home(price), true, special);
  assert.deepEqual([3, 6, 9, 9.1].map((x) => t(x).ratio), [0.43, 0.44, 0.45, 0.45]);
  assert.deepEqual([9, 9.1].map((x) => t(x).specialRate), [true, false]);
  assert.equal(t(4).main, 172000); // 행안부 보도 예시: 공시 4억 → 17만2천원
  assert.equal(t(20, false).main, 4170000);
  const off = { ...one(20), assumeSpecial: false };
  assert.equal(calculate(2027, off).property[0].main, 4170000);
  assert.equal(calculate(2026, off).property[0].main, 2970000);
});

test('과세표준상한 5%', () => {
  const t = propertyTax(home(10, { priorPrice: 8 * E }), false, true);
  assert.equal(t.base, 8 * E * 0.6 + 10 * E * 0.6 * 0.05);
  assert.equal(t.baseCapped, true);
  assert.equal(propertyTax(home(10, { priorPrice: 12 * E }), false, true).baseCapped, false);
});

test('종부세 세부담상한 150%', () => {
  const x = p(calculate(2027, one(30, {}, { priorPrice: 15 * E })));
  assert.ok(x.capCut > 0);
  assert.ok(Math.abs(x.levied + x.tax - x.burdenLimit) < 10);
  assert.equal(p(calculate(2027, one(20))).capCut, 0);
});

test('지분 보유: 재산세 안분', () => {
  const r = calculate(2027, other(home(10, { share: 0.5 })));
  assert.equal(r.property[0].main, 1770000 / 2);
  assert.equal(p(r).total, 5 * E);
});

test('연도 비교: 2026년은 전년도 공시가격과 1년 전 나이·기간', () => {
  const input = one(20, { age: 60, holdYears: 10, liveYears: 10 }, { priorPrice: 18 * E });
  const [y26, y27, y28] = compareYears(input);
  assert.deepEqual([p(y26).total, p(y26).ageRate, p(y26).periodRate], [18 * E, 0, 0.2]);
  assert.deepEqual(y27, calculate(2027, input));
  assert.deepEqual([p(y28).total, p(y28).ageRate], [20 * E, 0.2]);
  assert.equal(y28.property[0].baseCapped, false); // 2027년 공시가격이 직전연도 기준
});

test('연도 비교: 비거주면 거주기간은 늘지도 줄지도 않는다', () => {
  const years = compareYears(one(20, { holdYears: 15, liveYears: 5 }, { resident: false }));
  assert.deepEqual(years.map((r) => p(r).periodRate), [0.4, 0.25, 0.2]);
});

test('증감 원인: 항목 합계가 전체 증감과 같다', () => {
  const input = one(20, {}, { priorPrice: 18 * E });
  const c = explainChange(input);
  assert.deepEqual([c.price + c.people, c.law, c.specialEnd, c.total], [423000, -224640, 0, 198360]);
  const off = { ...input, assumeSpecial: false };
  const d = explainChange(off);
  assert.ok(d.specialEnd > 0);
  assert.equal(d.price + d.people + d.law + d.specialEnd, d.total);
  const [a, b] = compareYears(off);
  assert.equal(d.total, b.total - a.total);
  assert.equal(explainChange(other(home(10), home(10, { resident: false }))).people, 0);
});

test('세부담상한의 전년도 세액에는 과세표준상한을 적용하지 않는다', () => {
  // 전년도 15억: 재산세 과표 6.75억 → 207만, 종부세 1.8억×0.5%=90만-32.4만=57.6만, 보유 9년 20% 공제
  const x = p(calculate(2027, one(30, {}, { priorPrice: 15 * E })));
  assert.equal(x.burdenLimit, (2070000 + 460800) * 1.5);
});

test('일시적 2주택: 합산 공제, 재산세는 주택별, 세액공제는 기존 주택분만', () => {
  const temp = (a, b, owner) => ({ type: 'temp2', owner: { age: 65, holdYears: 10, liveYears: 10, ...owner }, homes: [home(12, a), home(10, { resident: false, ...b })] });
  const r = calculate(2027, temp());
  const x = p(r);
  assert.deepEqual([x.deduction, x.base, x.gross, x.propertyCredit], [14 * E, 5.6 * E, 3320000, 1161910]);
  assert.equal(x.credit, 823998); // (3,320,000-1,161,910) × 12/22 × 70%
  assert.deepEqual([x.tax, x.rural, r.propertyTotal, r.total], [1334090, 266810, 6672000, 8272900]);
  assert.equal(r.property[1].ratio, 0.6);
  assert.equal(p(calculate(2027, temp({ resident: false }))).deduction, 12 * E);
  assert.equal(p(calculate(2028, temp({}, { adjusted: true }))).fairRatio, 0.7);
  assert.equal(p(calculate(2027, { ...temp(), homes: [home(8), home(6, { resident: false })] })).tax, 0); // 합계 14억 이하
  // 새 주택에 살면 기존 주택의 거주기간은 늘지 않는다
  const moved = compareYears(temp({ resident: false }, { resident: true }, { holdYears: 12, liveYears: 5 }));
  assert.deepEqual(moved.map((y) => p(y).periodRate), [0.4, 0.2, 0.2]);
  const c = explainChange(temp());
  assert.equal(c.specialEnd, 0);
  assert.equal(c.price + c.people + c.law, c.total);
});
