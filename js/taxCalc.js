/* 보유세 계산. 화면과 무관한 순수 함수만 둔다. */
(function (root) {
  'use strict';
  const isNode = typeof module !== 'undefined' && module.exports;
  const R = isNode ? require('./taxRules.js') : root.TAX_RULES;

  // 부동소수점 오차를 정리한 뒤 10원 미만 절사
  const floor10 = (v) => Math.floor(Math.round(v * 100) / 1000) * 10;
  const round = (v) => Math.round(v);
  const sum = (list, f) => list.reduce((acc, x) => acc + f(x), 0);

  function progressive(base, brackets) {
    let tax = 0;
    let low = 0;
    for (const [limit, rate] of brackets) {
      if (base <= low) break;
      tax += (Math.min(base, limit) - low) * rate;
      low = limit;
    }
    return tax;
  }
  const pick = (rows, value) => (rows.find(([min]) => value >= min) || [0, 0])[1];

  /** years년 뒤(음수면 전)의 나이·기간. 거주 여부는 그대로라고 본다 */
  function shiftOwner(owner, years, resident) {
    const holdYears = Math.max(0, owner.holdYears + years);
    const liveYears = Math.max(0, owner.liveYears + (resident ? years : 0));
    return { age: owner.age + years, holdYears, liveYears: Math.min(liveYears, holdYears) };
  }

  /** 거주기간이 늘어나는 주택에 살고 있는지. 일시적 2주택은 기존 주택(첫 번째) 기준 */
  const livesInCounted = (type, homes) => (type === 'temp2' ? homes[0].resident : homes.some((h) => h.resident));

  /** 주택 1채 전체(지분 100%)의 재산세 */
  function propertyTax(home, oneHouse, special) {
    const P = R.property;
    const price = home.price;
    const prior = home.priorPrice || price;
    const useSpecial = oneHouse && special;
    const ratio = useSpecial ? P.oneHouseFairRatio.find(([limit]) => price <= limit)[1] : P.fairRatio;
    const rawBase = price * ratio;
    const capBase = prior * ratio + rawBase * P.baseCapRate;
    const base = round(Math.min(rawBase, capBase));
    const specialRate = useSpecial && price <= P.oneHousePriceLimit;
    const main = floor10(progressive(base, specialRate ? P.oneHouseBrackets : P.brackets));
    const education = floor10(main * P.educationRate);
    const urban = home.urban === false ? 0 : floor10(base * P.urbanRate);
    return { ratio, rawBase: round(rawBase), base, baseCapped: base < round(rawBase), specialRate, main, education, urban, total: main + education + urban };
  }

  /**
   * 납세의무자 1명의 종부세.
   * mode: 'one'(1세대1주택·공동명의 특례) | 'joint'(공동명의 각자) | 'temp2'(일시적 2주택) | 'other'
   * temp2의 homes는 [기존 주택, 새 주택] 순서다. 1세대 1주택자로 보되(종부법 §8⑤2) 새 주택은
   * 주택 수에서 빼고, 세액공제는 기존 주택분 세액에만 적용한다(§9⑦·⑪). 재산세 1주택 특례는 없다.
   * homes: [{ price, priorPrice, share(0~1), resident, urban, adjusted, treatment }]
   */
  function comprehensiveTax(year, owner, homes, mode, special, withCap) {
    const C = R.comprehensive[year];
    const oneHouse = mode === 'one' || mode === 'joint'; // 재산세 1주택 특례 대상
    const asOne = mode === 'one' || mode === 'temp2'; // 종부세 1세대 1주택자
    const list = homes.filter((h) => h.treatment !== 'exclude');
    const total = round(sum(list, (h) => h.price * h.share));
    const residence = round(sum(list.filter((h) => h.resident), (h) => h.price * h.share));
    const houseCount = mode === 'temp2' ? 1 : list.filter((h) => h.treatment !== 'notCounted').length;
    const D = C.deduction;

    let deduction;
    if (asOne) deduction = residence > 0 ? D.oneResident : D.oneNonResident;
    else if (mode === 'joint') deduction = residence > 0 ? D.jointResident : D.jointNonResident;
    else deduction = round(D.otherBase + (total > 0 ? D.otherResidence * residence / total : 0));

    const threshold = asOne ? C.threshold.one : C.threshold.other;
    const taxable = total > threshold;
    const high = mode === 'other' && (houseCount >= 3 || list.some((h) => h.adjusted));
    const fairRatio = high ? C.fairRatioHigh : C.fairRatio;
    const base = taxable ? round(Math.max(0, total - deduction) * fairRatio) : 0;
    const gross = round(progressive(base, houseCount >= 3 ? C.brackets.many : C.brackets.few));

    // 재산세 공제 (종부법 시행령 §4의3)
    const props = list.map((h) => ({ share: h.share, tax: propertyTax(h, oneHouse, special) }));
    const levied = sum(props, (p) => p.tax.main * p.share);
    const standard = progressive(sum(props, (p) => p.tax.base * p.share), R.property.brackets);
    const propRatio = props.length ? (oneHouse ? props[0].tax.ratio : R.property.fairRatio) : 0;
    const overlap = base * propRatio * R.property.topRate;
    const propertyCredit = standard > 0 ? Math.min(gross, round(levied * Math.min(1, overlap / standard))) : 0;
    const afterProperty = gross - propertyCredit;

    let ageRate = 0;
    let periodRate = 0;
    if (asOne) {
      ageRate = pick(R.ageCredit, owner.age);
      periodRate = Math.max(pick(R.periodCredit, owner.holdYears) * C.holdWeight, pick(R.periodCredit, owner.liveYears) * C.liveWeight);
    }
    const creditRate = Math.min(R.creditRateCap, ageRate + periodRate);
    const creditShare = mode === 'temp2' ? homes[0].price * homes[0].share / total : 1;
    const rawCredit = round(afterProperty * creditShare * creditRate);
    const credit = Math.min(rawCredit, C.creditCap);
    const beforeCap = afterProperty - credit;

    // 세부담상한: 올해(재산세 본세 + 종부세)가 직전연도 총액의 150%를 넘는 부분은 없는 것으로 본다.
    // 직전연도 총액은 실제 납부액이 아니라, 올해 주택을 직전연도에도 소유했다고 보고 그해 법으로
    // 다시 계산한 금액이다. 이때 과세표준상한·도시지역분·세부담상한은 적용하지 않는다 (시행령 §5②)
    let burdenLimit = null;
    let capCut = 0;
    if (withCap && beforeCap > 0) {
      const prevHomes = homes.map((h) => ({ ...h, price: h.priorPrice || h.price, priorPrice: null }));
      const prevOwner = shiftOwner(owner, -1, livesInCounted(mode, homes));
      const prevYear = Math.max(2026, year - 1);
      const prev = comprehensiveTax(prevYear, prevOwner, prevHomes, mode, prevYear === 2026 || special, false);
      burdenLimit = round((prev.levied + prev.tax) * R.burdenCap);
      capCut = Math.min(beforeCap, Math.max(0, round(levied) + beforeCap - burdenLimit));
    }
    const tax = floor10(beforeCap - capCut);
    const rural = floor10(tax * R.ruralTaxRate);
    return {
      mode, total, residence, houseCount, deduction, threshold, taxable, fairRatio, base, gross,
      levied: round(levied), propertyCredit, ageRate, periodRate, creditRate, creditShare, credit,
      creditCapped: credit < rawCredit, burdenLimit, capCut, tax, rural, sum: tax + rural,
    };
  }

  /**
   * input: { type: 'one'|'joint'|'temp2'|'other', owner, spouse?, homes, assumeSpecial }
   * joint 결과는 부부 합산, other 결과는 본인 지분 기준이다.
   */
  function calculate(year, input) {
    const oneHouse = input.type === 'one' || input.type === 'joint';
    // 특례세율·비율은 2026년분까지 확정, 이후는 연장 가정 여부에 따른다
    const special = year <= 2026 || input.assumeSpecial !== false;
    const homes = input.homes.map((h) => ({ ...h, share: input.type === 'one' || input.type === 'temp2' ? 1 : h.share }));

    const property = homes.map((h) => {
      const t = propertyTax(h, oneHouse, special);
      const share = input.type === 'other' ? h.share : 1;
      const main = floor10(t.main * share);
      const education = floor10(t.education * share);
      const urban = floor10(t.urban * share);
      return { ...t, share, main, education, urban, total: main + education + urban };
    });
    const propertyTotal = sum(property, (p) => p.total);

    let persons;
    let joint = null;
    if (input.type === 'joint') {
      const whole = homes.map((h) => ({ ...h, share: 1 }));
      const other = homes.map((h) => ({ ...h, share: 1 - h.share }));
      const asOwner = comprehensiveTax(year, input.owner, whole, 'one', special, true);
      const asSpouse = comprehensiveTax(year, input.spouse, whole, 'one', special, true);
      const byOwner = asOwner.sum <= asSpouse.sum;
      const single = byOwner ? asOwner : asSpouse;
      const separate = [
        comprehensiveTax(year, input.owner, homes, 'joint', special, true),
        comprehensiveTax(year, input.spouse, other, 'joint', special, true),
      ];
      const separateSum = separate[0].sum + separate[1].sum;
      const useSingle = single.sum < separateSum;
      joint = { singleSum: single.sum, separateSum, useSingle, taxpayer: byOwner ? '본인' : '배우자' };
      persons = useSingle
        ? [{ label: `특례 적용 (납세의무자: ${joint.taxpayer})`, ...single }]
        : [{ label: '본인', ...separate[0] }, { label: '배우자', ...separate[1] }];
    } else {
      persons = [{ label: '본인', ...comprehensiveTax(year, input.owner, homes, input.type, special, true) }];
    }
    const comprehensiveTotal = sum(persons, (p) => p.sum);
    return { year, special, property, propertyTotal, persons, joint, comprehensiveTotal, total: propertyTotal + comprehensiveTotal };
  }

  /**
   * 2027년 입력값으로 2026·2027·2028년 세액을 추산한다.
   * 2026년은 전년도 공시가격, 2028년은 2027년과 같은 공시가격을 쓰고 나이·기간은 해마다 1년씩 옮긴다.
   */
  function compareYears(input) {
    const resident = livesInCounted(input.type, input.homes);
    const at = (year) => {
      if (year === 2027) return calculate(year, input);
      const shift = year - 2027;
      const homes = input.homes.map((h) => ({ ...h, price: (shift < 0 && h.priorPrice) || h.price, priorPrice: null }));
      return calculate(year, {
        ...input,
        homes,
        owner: shiftOwner(input.owner, shift, resident),
        spouse: input.spouse && shiftOwner(input.spouse, shift, resident),
      });
    };
    return [2026, 2027, 2028].map(at);
  }

  /**
   * 2026→2027년 증감을 원인별로 나눈다. 조건을 하나씩 바꿔 가며 차이를 잰다.
   * 순서: 공시가격 → 나이·기간 → 종부세법 개정 → (해당 시) 재산세 1주택 특례 종료
   */
  function explainChange(input) {
    const resident = livesInCounted(input.type, input.homes);
    const lastYearPeople = {
      owner: shiftOwner(input.owner, -1, resident),
      spouse: input.spouse && shiftOwner(input.spouse, -1, resident),
    };
    const totals = [
      compareYears(input)[0],
      calculate(2026, { ...input, ...lastYearPeople }),
      calculate(2026, input),
      calculate(2027, { ...input, assumeSpecial: true }),
      calculate(2027, input),
    ].map((r) => r.total);
    const step = (i) => totals[i] - totals[i - 1];
    return { price: step(1), people: step(2), law: step(3), specialEnd: step(4), total: totals[4] - totals[0] };
  }

  const api = { calculate, compareYears, explainChange, propertyTax, comprehensiveTax, progressive };
  if (isNode) module.exports = api;
  else root.TaxCalc = api;
})(typeof self !== 'undefined' ? self : this);
