(function () {
  'use strict';
  const $ = (id) => document.getElementById(id);
  const form = $('calcForm');
  const homesBox = $('homes');
  const result = $('result');
  const YEARS = [2026, 2027, 2028];
  let calculated = false;

  const won = (v) => `${Math.round(v).toLocaleString('ko-KR')}원`;
  const pct = (v) => `${+(v * 100).toFixed(2)}%`;
  const digits = (s) => Number(String(s).replace(/[^\d]/g, ''));
  const type = () => form.elements.type.value;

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
    form.querySelectorAll('[data-joint]').forEach((el) => { el.hidden = t !== 'joint'; });
    $('ownerSection').hidden = t === 'other';
    $('specialSection').hidden = t === 'other';
    $('homeStep').textContent = t === 'other' ? '2' : '3';
    $('addHome').hidden = t !== 'other';
    [...homesBox.children].forEach((home, i) => {
      // 1주택 유형에서는 첫 주택만 쓴다. 나머지는 숨겨 두어 유형을 되돌리면 복원된다
      home.hidden = t !== 'other' && i > 0;
      home.querySelector('legend').textContent = t === 'other' ? `주택 ${i + 1}` : '보유 주택';
      home.querySelector('.remove-btn').hidden = t !== 'other' || homesBox.children.length === 1;
      home.querySelector('[data-share]').hidden = t === 'one';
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
      const name = t === 'other' ? `주택 ${i + 1}의 ` : '';
      const price = digits(field(h, 'price').value);
      if (!price) fail(field(h, 'price'), `${name}올해 공시가격을 입력하세요.`);
      const shareEl = field(h, 'share');
      const share = t === 'one' ? 100 : Number(shareEl.value);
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
    return r.property.map((p, i) => {
      const capNote = p.baseCapped ? ' · 과세표준상한 적용' : '';
      const shareNote = p.share < 1 ? `지분 ${pct(p.share)} 반영` : '';
      return (r.property.length > 1 ? `<h4>주택 ${i + 1}</h4>` : '') + tbl([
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
    const creditNote = credits + (p.ageRate + p.periodRate > p.creditRate + 1e-9 ? ` → 합계 한도 ${pct(p.creditRate)}` : '') + (p.creditCapped ? ` · 금액 한도 ${korean(p.credit)} 적용` : '');
    return title + tbl([
      row('공시가격 합계', won(p.total)),
      row('기본공제', `−${won(p.deduction)}`, p.residence > 0 ? '거주 주택 있음' : '비거주'),
      row('과세표준', won(p.base), `공제 후 금액 × ${pct(p.fairRatio)}`),
      row('산출세액', won(p.gross), p.houseCount >= 3 ? '3주택 이상 세율' : '1·2주택 세율'),
      row('재산세 공제', `−${won(p.propertyCredit)}`, '재산세와 겹치는 부분'),
      p.mode === 'one' && row('1세대 1주택 세액공제', `−${won(p.credit)}`, creditNote || '60세 이상 또는 5년 이상 거주(보유) 시 적용'),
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

  function render(input) {
    const results = YEARS.map((y) => TaxCalc.calculate(y, input));
    const r = results[1];
    const scope = { one: '', joint: '부부 합산', other: '본인 지분 기준' }[input.type];
    const notes = [];

    if (r.joint) {
      notes.push(`<b>공동명의 비교:</b> 1주택 특례(한 명이 납세) ${won(r.joint.singleSum)}, 부부 각자 납세 ${won(r.joint.separateSum)} → ${
        r.joint.singleSum === r.joint.separateSum ? '두 방식의 금액이 같습니다.' : `<b>${r.joint.useSingle ? '특례' : '각자 납세'}</b>가 유리해 이 금액을 적용했습니다.`} 비교 적용을 받으려면 9월 16~30일에 특례를 신청하세요.`);
    }
    if (input.type !== 'other') {
      const alt = TaxCalc.calculate(2027, { ...input, assumeSpecial: !input.assumeSpecial });
      notes.push(`<b>재산세 1주택 특례가 ${input.assumeSpecial ? '연장되지 않으면' : '연장되면'}</b> 2027년 보유세는 ${won(alt.total)}입니다 (${alt.total >= r.total ? '+' : '−'}${won(Math.abs(alt.total - r.total))}).`);
      if (!input.homes[0].resident) notes.push('1년 이상 거주하다가 취학·질병 요양·근무 등 부득이한 사유로 이사한 경우에는 신청해서 거주로 인정받을 수 있습니다. 요건에 맞으면 "거주"로 바꿔 계산하세요.');
    } else {
      notes.push('다른 세대원의 지분은 포함되지 않습니다. 종부세는 사람별로 매기므로 배우자 몫은 따로 계산하세요.');
    }
    if (input.homes.some((h) => !h.priorPrice)) notes.push('전년도 공시가격을 비운 주택은 올해와 같다고 보고 계산했습니다. 공시가격이 많이 올랐다면 입력해야 상한이 정확히 반영됩니다.');
    if (r.persons.some((p) => p.tax > 2500000)) notes.push('종부세가 250만원을 넘으면 나누어 낼 수 있습니다.');

    result.innerHTML = `
      <h2>2027년 계산 결과</h2>
      ${scope ? `<p class="result-basis">${scope}</p>` : ''}
      <div class="result-highlight">
        <div class="result-highlight-item"><span class="label">연간 보유세 합계</span><span class="value">${won(r.total)}</span></div>
      </div>
      <div class="result-highlight">
        <div class="result-highlight-item"><span class="label">재산세 등</span><span class="value">${won(r.propertyTotal)}</span></div>
        <div class="result-highlight-item"><span class="label">종부세 등</span><span class="value">${won(r.comprehensiveTotal)}</span></div>
      </div>
      ${notes.map((n) => `<p class="callout">${n}</p>`).join('')}
      <h3>연도별 비교 (같은 공시가격·나이·기간 기준)</h3>
      ${compareTable(results)}
      <h3>재산세 계산 내역</h3>
      ${propertyTable(r, input)}
      <h3>종합부동산세 계산 내역</h3>
      ${r.persons.map((p) => personTable(p, r.persons.length > 1)).join('')}`;
    result.hidden = false;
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

  $('lookupBtn').addEventListener('click', (e) => {
    // 입력 화면과 나란히 볼 수 있게 별도 창으로 연다. 차단되면 링크 기본 동작(새 탭)을 쓴다
    const w = window.open(e.currentTarget.href, 'realtyprice', 'width=1200,height=850,scrollbars=yes,resizable=yes');
    if (w) { e.preventDefault(); w.focus(); }
  });

  addHome();
})();
