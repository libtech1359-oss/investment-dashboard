'use strict';

const test   = require('node:test');
const assert = require('node:assert/strict');

const { validateArticle } = require('../lib/articleValidator');

function hasRule(warnings, ruleNum) {
  return warnings.some(w => new RegExp(`Rule ${ruleNum}\\b`).test(w));
}

test('Rule28: 20文字以上・句点で終わる文が記事内に重複していると検出する', () => {
  const dupSentence = 'これはテスト用の重複文であり二十文字以上の長さを持つ文章です。';
  const note = [
    '🌍 今日の市場',
    dupSentence,
    'その他の本文です。',
    '',
    '👑 秘書室長所見',
    dupSentence,
  ].join('\n');

  const result = validateArticle({
    note, pf: null, candidates: [], decisions: [], recs: [], articleNum: 'AC-TEST-0001', date: '2026-08-14',
  });
  assert.ok(hasRule(result.warnings, 28), 'Rule28警告が検出されるべき');
});

test('Rule28: 重複がなければ検出しない', () => {
  const note = [
    '🌍 今日の市場',
    'これはユニークな文です。',
    '👑 秘書室長所見',
    'これは別のユニークな文です。',
  ].join('\n');

  const result = validateArticle({
    note, pf: null, candidates: [], decisions: [], recs: [], articleNum: 'AC-TEST-0002', date: '2026-08-14',
  });
  assert.ok(!hasRule(result.warnings, 28), 'Rule28警告は検出されないべき');
});

// ── Rule33: 審査部の否定評価と結論の論理橋渡し ──────────────────────────
const GAI_BODY_NO_BRIDGE =
  '🧐 審査部（鬼塚ガイ）\n' +
  '判断：観測ポジション構築推奨\n' +
  '信頼度：75%\n' +
  '要約：\n' +
  '神谷の主張は根拠不足であり、市場環境の変化を過度に織り込んでいると判断します。' +
  '黒崎のリスク指摘は妥当ですが、単なる様子見に留まるのは機会損失につながります。' +
  'アオイの金額案は算出根拠が明確であり成立していますが、推奨銘柄の選択に偏りが見られます。' +
  '総合的に見て、Core候補を軸とした慎重な積み増しが最も合理的です。\n' +
  '\n⚖️ 最終判断\n本文\n';

const GAI_BODY_WITH_BRIDGE =
  '🧐 審査部（鬼塚ガイ）\n' +
  '判断：観測ポジション構築推奨\n' +
  '信頼度：75%\n' +
  '要約：\n' +
  '神谷の主張は根拠不足であり、市場環境の変化を過度に織り込んでいると判断します。' +
  'ただし黒崎の慎重論を踏まえ、縮小した金額であれば実害は小さいと判断します。' +
  'アオイの金額案は算出根拠が明確であり成立しています。' +
  '総合的に見て、縮小した金額での観測ポジション構築を支持します。\n' +
  '\n⚖️ 最終判断\n本文\n';

test('Rule33: 否定的評価の後に橋渡しなく結論を支持していると検出する', () => {
  const result = validateArticle({
    note: GAI_BODY_NO_BRIDGE, pf: null, candidates: [], decisions: [], recs: [], articleNum: 'AC-TEST-0003', date: '2026-08-14',
  });
  assert.ok(hasRule(result.warnings, 33), 'Rule33警告が検出されるべき');
});

test('Rule33: 「ただし」等の橋渡しがあれば検出しない', () => {
  const result = validateArticle({
    note: GAI_BODY_WITH_BRIDGE, pf: null, candidates: [], decisions: [], recs: [], articleNum: 'AC-TEST-0004', date: '2026-08-14',
  });
  assert.ok(!hasRule(result.warnings, 33), 'Rule33警告は検出されないべき');
});

// ── Rule33: 否定された部署の提案が結論とぶつかるときだけ警告する（2026-11-15） ────────
// 失敗ログ fail_articles.jsonl の誤検出パターン（別銘柄への批判・待機判断への批判・金額への批判）を再現。
function rule33Note(summary) {
  return (
    '🧐 審査部（鬼塚ガイ）\n判断：観測ポジション構築推奨\n信頼度：75%\n要約：' + summary + '\n' +
    '推奨：\nS&P500 ¥300,000\n\n⚖️ 最終判断\n本文\n'
  );
}
function rule33Run(summary, recs, finalAsset) {
  return validateArticle({
    note: rule33Note(summary), pf: null, candidates: [],
    decisions: [{ final_signal: 'ACCUMULATE', target_asset: finalAsset }],
    recs, articleNum: 'AC-TEST-0033', date: '2026-11-15',
  });
}

test('Rule33: 別銘柄の提案への批判は、別の銘柄を推していれば矛盾とみなさない（8/14・9/29の型）', () => {
  const recs = [{ department: 'マーケット分析部', recommendation_type: 'ACCUMULATE', asset_name: 'FANG+' }];
  const r = rule33Run('神谷のFANG+への期待は根拠不足であり、市場環境を過度に織り込んでいます。総合的にS&P500の積み増しが合理的です。', recs, 'S&P500');
  assert.ok(!hasRule(r.warnings, 33), '別銘柄を推しているので警告しない');
});

test('Rule33: 待機判断への批判は、買いを推していれば矛盾とみなさない（9/8の型）', () => {
  const recs = [{ department: 'ポートフォリオ管理部', recommendation_type: 'WAIT', asset_name: 'なし' }];
  const r = rule33Run('アオイの待機判断は過小評価です。S&P500の積み増しを支持します。', recs, 'S&P500');
  assert.ok(!hasRule(r.warnings, 33), '待機への批判は買い支持と両立するので警告しない');
});

test('Rule33: 金額案への批判は銘柄支持と両立するので警告しない（9/3の型）', () => {
  const recs = [{ department: 'ポートフォリオ管理部', recommendation_type: 'ACCUMULATE', asset_name: 'S&P500' }];
  const r = rule33Run('アオイの金額案は算出根拠不足です。S&P500の観測買いを支持します。', recs, 'S&P500');
  assert.ok(!hasRule(r.warnings, 33), '金額への批判なので警告しない');
});

test('Rule33: 批判した部署の提案と同じ銘柄を橋渡しなく推していれば、従来どおり検出する', () => {
  const recs = [{ department: 'マーケット分析部', recommendation_type: 'ACCUMULATE', asset_name: 'FANG+' }];
  const r = rule33Run('神谷のFANG+への期待は根拠不足です。FANG+の積み増しを支持します。', recs, 'FANG+');
  assert.ok(hasRule(r.warnings, 33), '本物の矛盾は検出されるべき');
});

test('Rule33: 批判した部署の提案が最終採用銘柄の別名（フルネーム）でも同一銘柄として検出する', () => {
  const recs = [{ department: 'マーケット分析部', recommendation_type: 'ACCUMULATE', asset_name: 'eMAXIS Slim 米国株式（S&P500）' }];
  const r = validateArticle({
    note: rule33Note('神谷の主張は根拠不足です。S&P500の積み増しを支持します。'), pf: null,
    candidates: [{ asset_name: 'S&P500', full_name: 'eMAXIS Slim 米国株式（S&P500）' }],
    decisions: [{ final_signal: 'ACCUMULATE', target_asset: 'S&P500' }],
    recs, articleNum: 'AC-TEST-0034', date: '2026-11-15',
  });
  assert.ok(hasRule(r.warnings, 33), '別名でも同一銘柄なら検出する（双方向照合）');
});

test('Rule33: recsが空・部署不明のときは従来どおり検出する（安全側）', () => {
  const r = rule33Run('神谷のFANG+への期待は根拠不足です。S&P500の積み増しを支持します。', [], 'S&P500');
  assert.ok(hasRule(r.warnings, 33), '判定材料がなければ従来どおり警告する');
});

// ── Rule39: 部署要約が「自分の推奨とは別の資産」を提案として書いていないか ─────────
// 2026-08-25の実インシデント: 部署推奨はフルネーム（ニッセイNASDAQ100インデックスファンド）で
// 保存される一方 candidate_assets.asset_name は短名（NASDAQ100）のため、単純な !== 比較だと
// 同一銘柄の短名が「別資産」に混入し、正しい記述を誤検知して記事公開がブロックされていた。
const RULE39_CANDIDATES = [
  { asset_name: 'NASDAQ100', full_name: 'ニッセイNASDAQ100インデックスファンド' },
  { asset_name: 'S&P500',    full_name: 'eMAXIS Slim 米国株式（S&P500）' },
  { asset_name: 'ゴールド',   full_name: 'SBI・iシェアーズ・ゴールドファンド' },
];

function rule39Note(summaryText) {
  return [
    '😎 マーケット分析部（神谷シン）',
    '判断：観測ポジション構築推奨',
    '信頼度：80%',
    `要約：${summaryText}`,
    '推奨：',
    'ニッセイNASDAQ100インデックスファンド ¥450,000',
    '',
    '⚖️ 最終判断',
    '本文',
  ].join('\n');
}

const RULE39_RECS = [
  { department: 'マーケット分析部', asset_name: 'ニッセイNASDAQ100インデックスファンド', recommendation_type: 'ACCUMULATE', amount: 450000 },
];

test('Rule39: 自分の推奨銘柄を短名で書いても誤検知しない（同一銘柄の別名）', () => {
  const note = rule39Note('成長性に注目し、NASDAQ100インデックスファンドを提案します。');
  const result = validateArticle({
    note, pf: null, candidates: RULE39_CANDIDATES, decisions: [], recs: RULE39_RECS,
    articleNum: 'AC-TEST-0039', date: '2026-08-25',
  });
  assert.ok(!hasRule(result.warnings, 39), 'Rule39警告は検出されないべき（同一銘柄の短名表記）');
});

test('Rule39: 本当に別の銘柄を提案として書いていれば検出する', () => {
  const note = rule39Note('分散の観点から、S&P500を組み込むことを提案します。');
  const result = validateArticle({
    note, pf: null, candidates: RULE39_CANDIDATES, decisions: [], recs: RULE39_RECS,
    articleNum: 'AC-TEST-0040', date: '2026-08-25',
  });
  assert.ok(hasRule(result.warnings, 39), 'Rule39警告が検出されるべき（実際に別銘柄を提案）');
});
