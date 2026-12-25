(function () {
  'use strict';
  const $ = (id) => document.getElementById(id);
  const form = $('calcForm');
  const homesBox = $('homes');
  const result = $('result');
  let calculated = false;
  let lastReport = null; // 화면에 보이는 결과와 그 입력값

  const won = (v) => `${Math.round(v).toLocaleString('ko-KR')}원`;
  const pct = (v) => `${+(v * 100).toFixed(2)}%`;
  const digits = (s) => Number(String(s).replace(/[^\d]/g, ''));
  const type = () => form.elements.type.value;
  const homeTitle = (t, i) => ({ other: `주택 ${i + 1}`, temp2: ['기존 주택', '새 주택'][i] }[t] || '보유 주택');
  const homeLimit = { one: 1, joint: 1, temp2: 2, other: Infinity }; // 유형별 입력 주택 수

  function korean(v) {
    if (!v) return '';
    const eok = Math.floor(v / 1e8);
    const man = Math.floor((v % 1e8) / 1e4);
    const rest = v % 1e4;
    return [eok && `${eok.toLocaleString('ko-KR')}억`, man && `${man.toLocaleString('ko-KR')}만`, rest && rest.toLocaleString('ko-KR')].filter(Boolean).join(' ') + '원';
  }

  /* ---------- 입력 화면 ---------- */
  function field(home, name) { return home.querySelector(`[data-f="${name}"]`); }

  function addHome() {
    const node = $('homeTemplate').content.firstElementChild.cloneNode(true);
    if (homesBox.children.length) field(node, 'resident').value = 'no';
    homesBox.append(node);
    refresh();
    return node;
  }

  function refresh() {
    const t = type();
    if (t === 'temp2' && homesBox.children.length < 2) { addHome(); return; }
    form.querySelectorAll('[data-temp2]').forEach((el) => { el.hidden = t !== 'temp2'; });
    form.querySelectorAll('[data-joint]').forEach((el) => { el.hidden = t !== 'joint'; });
    $('ownerSection').hidden = t === 'other';
    $('specialSection').hidden = t === 'other' || t === 'temp2';
    $('homeStep').textContent = t === 'other' ? '2' : '3';
    $('addHome').hidden = t !== 'other';
    [...homesBox.children].forEach((home, i) => {
      // 유형에 필요한 주택만 보인다. 나머지는 숨겨 두어 유형을 되돌리면 복원된다
      home.hidden = i >= homeLimit[t];
      home.querySelector('legend').textContent = homeTitle(t, i);
      home.querySelector('.remove-btn').hidden = t !== 'other' || homesBox.children.length === 1;
      home.querySelector('[data-share]').hidden = t === 'one' || t === 'temp2';
      home.querySelector('[data-other]').hidden = t !== 'other';
    });
  }

  /* ---------- 입력값 읽기 ---------- */
  function read() {
    const t = type();
    form.querySelectorAll('[aria-invalid]').forEach((el) => el.removeAttribute('aria-invalid'));
    const fail = (el, message) => { throw Object.assign(new Error(message), { el }); };

    function number(el, label, max, fallback) {
      if (el.value.trim() === '' && !el.validity.badInput) {
        if (fallback !== undefined) return fallback;
        fail(el, `${label} 값을 입력하세요.`);
      }
      const v = Number(el.value);
      if (el.validity.badInput || !Number.isInteger(v) || v < 0 || v > max) fail(el, `${label} 값은 0~${max} 사이의 정수로 입력하세요.`);
      return v;
    }
    function person(prefix, who, base) {
      const id = (name) => $(prefix ? prefix + name[0].toUpperCase() + name.slice(1) : name);
      const p = {
        age: number(id('age'), `${who} 나이`, 130),
        holdYears: number(id('holdYears'), `${who} 보유기간`, 100, base && base.holdYears),
        liveYears: number(id('liveYears'), `${who} 거주기간`, 100, base && base.liveYears),
      };
      if (p.liveYears > p.holdYears) fail(id('liveYears'), `${who} 거주기간은 보유기간보다 길 수 없습니다. 소유한 뒤 거주한 기간만 입력하세요.`);
      return p;
    }

    const input = { type: t, owner: { age: 0, holdYears: 0, liveYears: 0 }, assumeSpecial: $('assumeSpecial').checked };
    if (t !== 'other') input.owner = person('', '본인');
    if (t === 'joint') input.spouse = person('spouse', '배우자', input.owner);

    const nodes = [...homesBox.children].filter((h) => !h.hidden);
    input.homes = nodes.map((h, i) => {
      const name = nodes.length > 1 ? `${homeTitle(t, i)}의 ` : '';
      const price = digits(field(h, 'price').value);
      if (!price) fail(field(h, 'price'), `${name}올해 공시가격을 입력하세요.`);
      const shareEl = field(h, 'share');
      const share = t === 'one' || t === 'temp2' ? 100 : Number(shareEl.value);
      if (!(share > 0 && share <= 100)) fail(shareEl, `${name}지분율은 0보다 크고 100 이하로 입력하세요.`);
      if (t === 'joint' && share === 100) fail(shareEl, '공동명의는 본인 지분율을 100 미만으로 입력하세요.');
      return {
        price,
        priorPrice: digits(field(h, 'priorPrice').value) || null,
        share: share / 100,
        resident: field(h, 'resident').value === 'yes',
        urban: field(h, 'urban').checked,
        adjusted: t === 'other' && field(h, 'adjusted').checked,
        treatment: t === 'other' ? field(h, 'treatment').value : 'normal',
      };
    });
    const residents = nodes.filter((h) => field(h, 'resident').value === 'yes');
    if (residents.length > 1) fail(field(residents[1], 'resident'), '거주 주택은 한 채만 선택할 수 있습니다.');
    return input;
  }

  /* ---------- 결과 표시 (숫자와 고정 문구만 넣는다) ---------- */
  const row = (label, value, sub, cls) =>
    `<tr${cls ? ` class="${cls}"` : ''}><th scope="row">${label}${sub ? `<span class="sub">${sub}</span>` : ''}</th><td>${value}</td></tr>`;
  const tbl = (rows) => `<table class="result-table"><tbody>${rows.filter(Boolean).join('')}</tbody></table>`;

  function propertyTable(r, input) {
    const many = r.property.length > 1;
    return r.property.map((p, i) => {
      const capNote = p.baseCapped ? ' · 과세표준상한 적용' : '';
      const shareNote = p.share < 1 ? `지분 ${pct(p.share)} 반영` : '';
      return (many ? `<h4>${homeTitle(input.type, i)}</h4>` : '') + tbl([
        row('과세표준', won(p.base), `공시가격 ${won(input.homes[i].price)} × ${pct(p.ratio)}${capNote}`),
        row('재산세', won(p.main), [p.specialRate ? '1세대 1주택 특례세율' : '표준세율 0.1~0.4%', shareNote].filter(Boolean).join(' · ')),
        row('지방교육세', won(p.education), '재산세의 20%'),
        row('도시지역분', won(p.urban), '과세표준의 0.14%'),
        row('소계', won(p.total), '', 'total-row'),
      ]);
    }).join('');
  }

  function personTable(p, many) {
    const title = many || p.label !== '본인' ? `<h4>${p.label}</h4>` : '';
    if (!p.taxable) {
      return title + tbl([row('종합부동산세', '0원', `공시가격 합계 ${won(p.total)} — ${korean(p.threshold)} 이하라 과세 대상이 아닙니다`, 'total-row')]);
    }
    const credits = [p.ageRate && `연령 ${pct(p.ageRate)}`, p.periodRate && `보유·거주 ${pct(p.periodRate)}`].filter(Boolean).join(' + ');
    const creditNote = (p.mode === 'temp2' && credits ? `기존 주택분 세액(${pct(p.creditShare)})에 ` : '') + credits + (p.ageRate + p.periodRate > p.creditRate + 1e-9 ? ` → 합계 한도 ${pct(p.creditRate)}` : '') + (p.creditCapped ? ` · 금액 한도 ${korean(p.credit)} 적용` : '');
    return title + tbl([
      row('공시가격 합계', won(p.total)),
      row('기본공제', `−${won(p.deduction)}`, p.residence > 0 ? '거주 주택 있음' : '비거주'),
      row('과세표준', won(p.base), `공제 후 금액 × ${pct(p.fairRatio)}`),
      row('산출세액', won(p.gross), p.houseCount >= 3 ? '3주택 이상 세율' : '1·2주택 세율'),
      row('재산세 공제', `−${won(p.propertyCredit)}`, '재산세와 겹치는 부분'),
      (p.mode === 'one' || p.mode === 'temp2') && row('1세대 1주택 세액공제', `−${won(p.credit)}`, creditNote || '60세 이상 또는 5년 이상 거주(보유) 시 적용'),
      p.capCut > 0 && row('세부담상한 초과액', `−${won(p.capCut)}`, `전년도 총세액의 150%(${won(p.burdenLimit)})까지`),
      row('종합부동산세', won(p.tax)),
      row('농어촌특별세', won(p.rural), '종부세의 20%'),
      row('소계', won(p.sum), '', 'total-row'),
    ]);
  }

  function compareTable(results) {
    const line = (label, f, cls) => `<tr${cls ? ` class="${cls}"` : ''}><th scope="row">${label}</th>${results.map((r) => `<td${r.year === 2027 ? ' class="current"' : ''}>${won(f(r))}</td>`).join('')}</tr>`;
    return `<div class="table-scroll"><table class="result-table compare-table"><thead><tr><th scope="col">구분</th><th scope="col">2026년<span class="sub">개정 전</span></th><th scope="col">2027년</th><th scope="col">2028년<span class="sub">추정</span></th></tr></thead><tbody>${
      line('재산세 등', (r) => r.propertyTotal)}${line('종부세 등', (r) => r.comprehensiveTotal)}${line('합계', (r) => r.total, 'total-row')}</tbody></table></div>`;
  }

  function change(now, was) {
    const d = now - was;
    if (d === 0) return '<span class="change">2026년과 같음</span>';
    const rate = was > 0 ? ` (${d > 0 ? '+' : '−'}${Math.abs(d / was * 100).toFixed(1)}%)` : '';
    return `<span class="change ${d > 0 ? 'up' : 'down'}">2026년보다 ${won(Math.abs(d))} ${d > 0 ? '증가' : '감소'}${rate}</span>`;
  }

  function causeTable(input) {
    const c = TaxCalc.explainChange(input);
    const signed = (v) => (v === 0 ? '0원' : `${v > 0 ? '+' : '−'}${won(Math.abs(v))}`);
    const noPrior = input.homes.every((h) => !h.priorPrice);
    return tbl([
      row('공시가격 변동', signed(c.price), noPrior ? '전년도 공시가격을 입력하면 계산됩니다' : ''),
      input.type !== 'other' && row('나이·보유·거주기간 변화', signed(c.people)),
      row('종부세법 개정', signed(c.law), '공제·공정시장가액비율·세율·세액공제'),
      c.specialEnd !== 0 && row('재산세 1주택 특례 종료', signed(c.specialEnd)),
      row('2026년 대비 증감', signed(c.total), '', 'total-row'),
    ]);
  }

  function render(input) {
    const results = TaxCalc.compareYears(input);
    const [before, r] = results;
    const scope = { one: '', joint: '부부 합산', temp2: '일시적 2주택 · 두 주택 합산', other: '본인 지분 기준' }[input.type];
    const notes = [];

    if (r.joint) {
      notes.push(`<b>공동명의 비교:</b> 1주택 특례(한 명이 납세) ${won(r.joint.singleSum)}, 부부 각자 납세 ${won(r.joint.separateSum)} → ${
        r.joint.singleSum === r.joint.separateSum ? '두 방식의 금액이 같습니다.' : `<b>${r.joint.useSingle ? '특례' : '각자 납세'}</b>가 유리해 이 금액을 적용했습니다.`} 비교 적용을 받으려면 9월 16~30일에 특례를 신청하세요.`);
    }
    if (input.type === 'temp2') {
      notes.push('<b>일시적 2주택은 신청해야 적용됩니다.</b> 9월 16~30일에 관할 세무서에 신청하고, 6월 1일 현재 새 주택 취득일부터 3년(두 집 모두 조정대상지역이면 원칙적으로 2년)이 지나지 않아야 합니다.');
      notes.push('재산세에는 일시적 2주택 특례가 없어 두 채 모두 일반 세율로 계산했습니다.');
      notes.push('2026년과 2028년에도 두 집을 일시적 2주택으로 보유한다고 가정했습니다. 새 주택을 2026년 6월 1일 후에 샀다면 실제 증가액은 표시된 금액보다 큽니다.');
      if (input.homes[1].resident) notes.push('새 주택에 거주하는 경우에도 거주 공제 14억원을 적용했습니다. 거주 판정 기준은 시행령으로 정해질 예정이라 달라질 수 있습니다.');
      if (!input.homes.some((h) => h.resident)) notes.push('두 집 모두 비거주라 기본공제 12억원을 적용했습니다.');
    } else if (input.type !== 'other') {
      const alt = TaxCalc.calculate(2027, { ...input, assumeSpecial: !input.assumeSpecial });
      notes.push(`<b>재산세 1주택 특례가 ${input.assumeSpecial ? '연장되지 않으면' : '연장되면'}</b> 2027년 보유세는 ${won(alt.total)}입니다 (${alt.total >= r.total ? '+' : '−'}${won(Math.abs(alt.total - r.total))}).`);
      if (!input.homes[0].resident) notes.push('1년 이상 거주하다가 취학·질병 요양·근무 등 부득이한 사유로 이사한 경우에는 신청해서 거주로 인정받을 수 있습니다. 요건에 맞으면 "거주"로 바꿔 계산하세요.');
    } else {
      notes.push('다른 세대원의 지분은 포함되지 않습니다. 종부세는 사람별로 매기므로 배우자 몫은 따로 계산하세요.');
    }
    if (input.homes.some((h) => !h.priorPrice)) notes.push('전년도 공시가격을 비운 주택은 올해와 같다고 보고 계산했습니다. 공시가격이 달라졌다면 입력해야 2026년 대비 증감과 상한이 정확히 계산됩니다.');
    if (r.persons.some((p) => p.tax > 2500000)) notes.push('종부세가 250만원을 넘으면 나누어 낼 수 있습니다.');

    const body = `
      <h2>2027년 계산 결과</h2>
      ${scope ? `<p class="result-basis">${scope}</p>` : ''}
      <div class="result-highlight">
        <div class="result-highlight-item"><span class="label">연간 보유세 합계</span><span class="value">${won(r.total)}</span>${change(r.total, before.total)}</div>
      </div>
      <div class="result-highlight">
        <div class="result-highlight-item"><span class="label">재산세 등</span><span class="value">${won(r.propertyTotal)}</span>${change(r.propertyTotal, before.propertyTotal)}</div>
        <div class="result-highlight-item"><span class="label">종부세 등</span><span class="value">${won(r.comprehensiveTotal)}</span>${change(r.comprehensiveTotal, before.comprehensiveTotal)}</div>
      </div>
      ${notes.map((n) => `<p class="callout">${n}</p>`).join('')}
      <h3>연도별 비교</h3>
      ${compareTable(results)}
      <p class="field-help">2026년에도 같은 주택을 같은 조건으로 보유했다고 보고, 전년도 공시가격(비우면 올해 공시가격)과 한 살 적은 나이, 1년 짧은 기간으로 추산했습니다. 2028년은 올해 공시가격이 그대로라고 가정했습니다.</p>
      <h3>증감 원인</h3>
      ${causeTable(input)}
      <p class="field-help">위에서부터 조건을 하나씩 2027년으로 바꿔 가며 계산한 차이입니다. 바꾸는 순서에 따라 항목별 금액은 조금 달라질 수 있습니다.</p>
      <h3>재산세 계산 내역</h3>
      ${propertyTable(r, input)}
      <h3>종합부동산세 계산 내역</h3>
      ${r.persons.map((p) => personTable(p, r.persons.length > 1)).join('')}`;
    lastReport = { input, body };
    result.innerHTML = `${body}<button type="button" id="downloadBtn" class="download-btn">계산 결과 다운로드 (HTML)</button>`;
    result.hidden = false;
  }

  /* ---------- 결과 다운로드 ---------- */
  function inputTable(input) {
    const person = (p) => `만 ${p.age}세 · 보유 ${p.holdYears}년 · 거주 ${p.liveYears}년`;
    const typeName = { one: '1세대 1주택', joint: '부부 공동명의 1주택', temp2: '일시적 2주택', other: '그 외' }[input.type];
    const treatment = { normal: '', notCounted: '주택 수에서 제외', exclude: '합산배제' };
    return tbl([
      row('보유 유형', typeName),
      input.type !== 'other' && row('본인', person(input.owner)),
      input.type === 'joint' && row('배우자', person(input.spouse)),
      ...input.homes.map((h, i) => row(
        homeTitle(input.type, i),
        won(h.price),
        [
          h.priorPrice ? `전년도 ${won(h.priorPrice)}` : '전년도 미입력(올해와 같다고 봄)',
          h.resident ? '거주' : '비거주',
          (input.type === 'joint' || input.type === 'other') && `본인 지분 ${pct(h.share)}`,
          h.urban ? '도시지역' : '도시지역 아님',
          h.adjusted && '조정대상지역',
          treatment[h.treatment],
        ].filter(Boolean).join(' · '),
      )),
      (input.type === 'one' || input.type === 'joint') && row('재산세 1주택 특례', input.assumeSpecial ? '연장된다고 가정' : '연장되지 않는다고 가정'),
    ]);
  }

  // 인터넷이나 다른 파일 없이 열리도록 스타일을 모두 포함한다
  function buildReport({ input, body }, at) {
    const notices = [...document.querySelectorAll('.notice li:not([data-page-only])')].map((li) => li.outerHTML).join('');
    return `<!DOCTYPE html>
<html lang="ko">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>2027년 주택 보유세 계산 결과</title>
<style>
  * { box-sizing: border-box; }
  body { margin: 0; background: #f5f6f8; color: #1c1e21; line-height: 1.5; font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", "Malgun Gothic", "Apple SD Gothic Neo", sans-serif; }
  .page { max-width: 720px; margin: 24px auto; padding: 32px; background: #fff; border: 1px solid #e1e3e6; border-radius: 10px; }
  h1 { margin: 0 0 4px; font-size: 1.5rem; }
  h2 { margin: 28px 0 10px; padding-bottom: 4px; font-size: 1.15rem; border-bottom: 2px solid #2f6fed; }
  h3 { margin: 22px 0 8px; font-size: 1rem; color: #5f6368; }
  h4 { margin: 14px 0 4px; }
  .meta, .result-basis, .field-help, .sub { color: #5f6368; font-size: 0.82rem; }
  .meta, .result-basis { margin: 0 0 12px; }
  .field-help { margin: 6px 0 0; }
  .sub { display: block; font-weight: 400; }
  .result-highlight { display: flex; gap: 12px; margin-bottom: 10px; }
  .result-highlight-item { flex: 1; padding: 14px; text-align: center; background: #eef3ff; border-radius: 8px; }
  .label { display: block; font-size: 0.85rem; color: #5f6368; }
  .value { display: block; font-size: 1.35rem; font-weight: 700; color: #2f6fed; }
  .change { display: block; margin-top: 4px; font-size: 0.85rem; font-weight: 600; color: #5f6368; }
  .up { color: #c5221f; }
  .down { color: #1a5fd0; }
  .callout { margin: 10px 0 0; padding: 10px 12px; font-size: 0.88rem; background: #f7f9fc; border-left: 3px solid #2f6fed; }
  table { width: 100%; border-collapse: collapse; font-size: 0.95rem; }
  th, td { padding: 7px 4px; border-bottom: 1px solid #e1e3e6; text-align: left; vertical-align: top; }
  th { font-weight: 500; color: #5f6368; }
  td, .compare-table th:not(:first-child) { text-align: right; font-variant-numeric: tabular-nums; }
  .current { background: #eef3ff; }
  .total-row th, .total-row td { font-weight: 700; color: #1c1e21; background: #f7f9fc; }
  .notices { padding-left: 20px; color: #5f6368; font-size: 0.82rem; }
  @media (max-width: 480px) {
    .page { margin: 0; padding: 18px; border: none; }
    .result-highlight { flex-direction: column; }
    table { font-size: 0.85rem; }
  }
  @media print {
    body { background: #fff; }
    .page { max-width: none; margin: 0; padding: 0; border: none; }
    tr, .callout, .result-highlight { break-inside: avoid; }
    h2, h3, h4 { break-after: avoid; }
    .result-highlight-item, .callout, .current, .total-row th, .total-row td { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
  }
</style>
</head>
<body>
<div class="page">
  <h1>2027년 주택 보유세 계산 결과</h1>
  <p class="meta">계산일시 ${at.toLocaleString('ko-KR')} · 세법 확인일 2026.12.25.</p>
  <h2>입력 조건</h2>
  ${inputTable(input)}
  ${body}
  <h2>안내</h2>
  <ul class="notices">${notices}<li>본 결과는 참고용이며 법적 효력이 없습니다. 실제 세액은 고지서와 홈택스·위택스에서 확인하세요.</li></ul>
</div>
</body>
</html>
`;
  }

  function download() {
    const at = new Date();
    const two = (n) => String(n).padStart(2, '0');
    const url = URL.createObjectURL(new Blob([buildReport(lastReport, at)], { type: 'text/html;charset=utf-8' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = `보유세계산결과_${at.getFullYear()}${two(at.getMonth() + 1)}${two(at.getDate())}_${two(at.getHours())}${two(at.getMinutes())}.html`;
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  function run(showError) {
    const error = $('formError');
    try {
      render(read());
      calculated = true;
      error.hidden = true;
      return true;
    } catch (e) {
      if (!e.el) throw e;
      result.hidden = true; // 입력과 맞지 않는 이전 결과를 남기지 않는다
      if (showError) {
        error.textContent = e.message;
        error.hidden = false;
        e.el.setAttribute('aria-invalid', 'true');
        e.el.focus();
      }
      return false;
    }
  }

  /* ---------- 이벤트 ---------- */
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    if (run(true)) result.scrollIntoView({ behavior: 'smooth', block: 'start' });
  });

  form.addEventListener('input', (e) => {
    const name = e.target.dataset.f;
    if (name === 'price' || name === 'priorPrice') {
      const el = e.target;
      const after = el.value.slice(el.selectionStart).replace(/\D/g, '').length; // 커서 뒤 숫자 개수 유지
      const v = Math.min(digits(el.value), 1e13);
      el.value = v ? v.toLocaleString('ko-KR') : '';
      let pos = el.value.length;
      for (let n = after; n > 0 && pos > 0; pos--) if (/\d/.test(el.value[pos - 1])) n--;
      el.setSelectionRange(pos, pos);
      el.closest('.field').querySelector('.amount-hint').textContent = korean(v);
    }
    if (e.target.name === 'type') {
      const share = field(homesBox.firstElementChild, 'share');
      if (type() === 'joint' && share.value === '100') share.value = '50';
      else if (type() !== 'joint' && share.value === '50') share.value = '100';
      refresh();
    }
    $('formError').hidden = true;
    if (calculated) run(false);
  });

  $('addHome').addEventListener('click', () => {
    field(addHome(), 'price').focus();
    if (calculated) run(false);
  });

  homesBox.addEventListener('click', (e) => {
    if (!e.target.classList.contains('remove-btn')) return;
    e.target.closest('.home').remove();
    refresh();
    if (calculated) run(false);
  });

  result.addEventListener('click', (e) => { if (e.target.id === 'downloadBtn') download(); });

  $('lookupBtn').addEventListener('click', (e) => {
    // 입력 화면과 나란히 볼 수 있게 별도 창으로 연다. 차단되면 링크 기본 동작(새 탭)을 쓴다
    const w = window.open(e.currentTarget.href, 'realtyprice', 'width=1200,height=850,scrollbars=yes,resizable=yes');
    if (w) { e.preventDefault(); w.focus(); }
  });

  addHome();
})();
