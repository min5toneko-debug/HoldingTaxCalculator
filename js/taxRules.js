/*
 * 연도별 보유세 규정 (개인·주택). 세율이 바뀌면 이 파일만 고친다.
 * 종부세: 국세청 "2027 달라지는 세금제도" 7~9쪽 (종부법 §7~§10의2)
 * 재산세: 지방세법 §110~§112·§151, 같은 법 시행령 §109·§109의2
 * 확인일: 2026-12-25
 */
(function (root) {
  'use strict';
  const EOK = 1e8;
  const INF = Infinity;
  // [과세표준 상한, 세율]
  const table = (rates) => [3, 6, 12, 25, 50, 94, INF].map((limit, i) => [limit * EOK, rates[i]]);

  const HIGH = table([0.005, 0.007, 0.013, 0.02, 0.03, 0.04, 0.05]);
  const DEDUCTION_NEW = {
    oneResident: 14 * EOK, oneNonResident: 12 * EOK,
    jointResident: 9 * EOK, jointNonResident: 6 * EOK,
    otherBase: 4 * EOK, otherResidence: 5 * EOK, // 4억 + 5억 × 거주주택/합계
  };

  const COMPREHENSIVE = {
    2026: {
      // 공시가격 합계가 이 금액 이하이면 납세의무 없음 (§7①). 공제액과 별개다.
      threshold: { one: 12 * EOK, other: 9 * EOK },
      deduction: {
        oneResident: 12 * EOK, oneNonResident: 12 * EOK,
        jointResident: 9 * EOK, jointNonResident: 9 * EOK,
        otherBase: 9 * EOK, otherResidence: 0,
      },
      fairRatio: 0.6, fairRatioHigh: 0.6,
      brackets: {
        few: table([0.005, 0.007, 0.01, 0.013, 0.015, 0.02, 0.027]),
        many: table([0.005, 0.007, 0.01, 0.02, 0.03, 0.04, 0.05]),
      },
      holdWeight: 1, liveWeight: 0, creditCap: INF,
    },
    2027: {
      threshold: { one: 14 * EOK, other: 9 * EOK },
      deduction: DEDUCTION_NEW,
      // 법정 하한 70%. 시행령(§2의4)은 확인일 현재 60%로 남아 있어 개정 예정
      fairRatio: 0.7, fairRatioHigh: 0.7,
      brackets: { few: table([0.005, 0.007, 0.013, 0.015, 0.02, 0.027, 0.035]), many: HIGH },
      holdWeight: 0.5, liveWeight: 1, creditCap: 8000000,
    },
    2028: {
      threshold: { one: 14 * EOK, other: 9 * EOK },
      deduction: DEDUCTION_NEW,
      // 80%는 2026.8월 정부안 기준 추정 (3주택 이상 또는 조정대상지역, 1세대 1주택 제외)
      fairRatio: 0.7, fairRatioHigh: 0.8,
      brackets: { few: HIGH, many: HIGH },
      holdWeight: 0, liveWeight: 1, creditCap: 6000000,
    },
  };

  const RULES = {
    comprehensive: COMPREHENSIVE,
    // [이상, 공제율]
    ageCredit: [[70, 0.4], [65, 0.3], [60, 0.2]],
    periodCredit: [[15, 0.5], [10, 0.4], [5, 0.2]],
    creditRateCap: 0.8,
    burdenCap: 1.5, // 종부법 §10
    ruralTaxRate: 0.2, // 농어촌특별세
    property: {
      fairRatio: 0.6,
      // 1세대 1주택 공정시장가액비율 (9억원 초과 주택 포함). 시행령상 2026년분까지만 규정
      oneHouseFairRatio: [[3 * EOK, 0.43], [6 * EOK, 0.44], [INF, 0.45]],
      brackets: [[0.6 * EOK, 0.001], [1.5 * EOK, 0.0015], [3 * EOK, 0.0025], [INF, 0.004]],
      // 1세대 1주택 특례세율 (§111의2). 2026.12.28.까지 성립분만 유효, 연장안 국회 계류
      oneHouseBrackets: [[0.6 * EOK, 0.0005], [1.5 * EOK, 0.001], [3 * EOK, 0.002], [INF, 0.0035]],
      oneHousePriceLimit: 9 * EOK,
      baseCapRate: 0.05, // 과세표준상한율
      topRate: 0.004,
      educationRate: 0.2,
      urbanRate: 0.0014,
    },
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = RULES;
  else root.TAX_RULES = RULES;
})(typeof self !== 'undefined' ? self : this);
