// 楽楽販売 CSV の取り込み（gas/Rakuraku.gs）のテスト。お客様・メンバーは作りの名前。リポジトリの直下で動かす（Mac）：
// /System/Library/Frameworks/JavaScriptCore.framework/Versions/A/Helpers/jsc tests/rakuraku_test.js
var props = {}, logs = [], uuid = 0;
var PropertiesService = { getScriptProperties: () => ({ getProperty: k => props[k] || null, setProperty: (k, v) => { props[k] = v; } }) };
var Logger = { log: x => logs.push(x) };
var console = { log: x => logs.push(x), error: x => logs.push(x) };
var Utilities = { getUuid: () => 'u' + (++uuid) };
load('gas/Code.gs'); load('gas/Rakuraku.gs');

let ng = 0, n = 0;
const eq = (a, b, m) => { n++; if (JSON.stringify(a) !== JSON.stringify(b)) { ng++; print('NG ' + m + '\n  実際 ' + JSON.stringify(a) + '\n  正解 ' + JSON.stringify(b)); } };
const test = (m, f) => { uuid = 0; try { f(); } catch (e) { ng++; print('NG ' + m + '：' + e.message); } };
const D = s => rkDate_(s);
const K = v => v instanceof Date ? dateKey_(v) : v;
// CSV：1行目は列名。o で列を上書き
const HEAD = RK_COLS.slice();
const csvRow = o => HEAD.map(h => (o || {})[h] === undefined ? ({ 'コキャクセイ(カナ)': 'ヤマダ', 'コキャクメイ(カナ)': 'タロウ', '申込日': '2026/12/01', '顧客名（姓）': '山田', '顧客名（名）': '太郎', '営業担当者名': '見本 一郎', '都道府県': '大阪府' })[h] || '' : o[h]);
const csv = (...rows) => [HEAD].concat(rows.map(csvRow));
// 顧客進捗の1行（A〜O）
const app = o => { const r = [D('2026/12/01'), '見本 一郎', '山田 太郎', 'ヤマダ', 'タロウ', 'au光', '', '', '', '', '', '', '', '', 'id1']; Object.keys(o || {}).forEach(k => r[k] = o[k]); return r; };
const books = (osaka, nagoya, chugoku) => ({ '大阪': osaka || [], '名古屋': nagoya || [], '中国': chugoku || [] });
const MEM = [{ name: '見本 一郎', area: '大阪' }, { name: '見本 四郎', area: '中国' }];

test('直す', () => {
  const p = rkPlan_(csv({ 'エントリーステータス': 'エントリー済み', '【NET】課金開始日': '2026/12/20' }), books([app()]), MEM);
  eq(p.updates.length, 1, '1件'); eq(p.updates[0].area, '大阪', 'エリア'); eq(p.updates[0].i, 0, '行');
  eq(p.updates[0].vals.map(K), ['エントリー済み', '', '', '', '', '2026-12-20', '2026-12-20'], 'G〜M');
  eq(p.notes.fixed, 1, '直した数'); eq(Object.keys(p.adds).length, 0, '足さない');
});
test('空欄は消さない', () => {
  const p = rkPlan_(csv({ '【回線】契約ステータス': '有効' }), books([app({ 7: D('2026/12/03') })]), MEM);
  eq(p.updates[0].vals.map(K), ['', '2026-12-03', '', '有効', '', '', ''], 'H はそのまま');
});
test('工事完了日が入っていれば変えない', () => {
  const p = rkPlan_(csv({ '【NET】課金開始日': '2026/12/20' }), books([app({ 12: D('2026/12/18') })]), MEM);
  eq(K(p.updates[0].vals[6]), '2026-12-18', 'M');
});
test('値が同じなら直さない', () => {
  const p = rkPlan_(csv({ 'エントリーステータス': 'エントリー済み' }), books([app({ 6: 'エントリー済み' })]), MEM);
  eq(p.updates.length, 0, '0件');
});
test('選択肢にない', () => {
  const p = rkPlan_(csv({ 'エントリーステータス': 'ナゾ', '【回線】契約ステータス': '有効' }), books([app()]), MEM);
  eq(p.updates[0].vals[0], '', 'G はそのまま'); eq(p.updates[0].vals[3], '有効', 'J は入る'); eq(p.notes.bad.length, 1, 'メモ');
});
test('足す', () => {
  const p = rkPlan_(csv({ '営業担当者名': '見本四郎', '都道府県': '東京都', 'エントリーステータス': 'エントリー済み', '【NET】課金開始日': '2026/12/20' }), books(), MEM);
  const r = p.adds['中国'];
  eq(r.length, 1, '中国に1行'); eq(K(r[0][0]), '2026-12-01', '申込日'); eq(r[0].slice(1, 6), ['見本 四郎', '山田 太郎', 'ヤマダ', 'タロウ', 'au光'], 'B〜F');
  eq(r[0].slice(6, 13).map(K), ['エントリー済み', '', '', '', '', '2026-12-20', '2026-12-20'], 'G〜M'); eq(r[0][13], '', 'メモ空'); eq(r[0][14], 'rk-u1', 'ID');
  eq(r[0].length, APP_HEAD.length, '列の数'); eq(p.notes.added, { '中国': 1 }, '足した数');
});
test('メンバーでない担当は都道府県', () => {
  eq(['岡山県', '愛知県', '東京都', 'おおさかふ', '和歌山県', 'ひろしまけん', ''].map(x => rkAreaOf_('だれか', x, MEM)), ['中国', '名古屋', '大阪', '大阪', '大阪', '中国', '大阪'], 'エリア');
  eq(rkAreaOf_('見本 一郎', '岡山県', MEM), '大阪', 'メンバーならメンバーのエリア');
  eq(rkAreaOf_('見本 五郎', '岡山県', [{ name: '見本 五郎', area: '' }]), '中国', 'エリアのないメンバーは都道府県');
});
test('同じ人が2人', () => {
  let p = rkPlan_(csv({}, {}), books(), MEM);
  eq(Object.keys(p.adds).length, 0, 'CSV に2行：足さない'); eq(p.notes.confirm.length, 1, 'CSV に2行：確認');
  p = rkPlan_(csv({ 'エントリーステータス': 'エントリー済み' }), books([app(), app({ 14: 'id2' })]), MEM);
  eq(p.updates.length, 0, 'アプリに2人：直さない'); eq(Object.keys(p.adds).length, 0, 'アプリに2人：足さない'); eq(p.notes.confirm.length, 1, 'アプリに2人：確認');
});
test('カナがなくても名前で合う', () => {
  const p = rkPlan_(csv({ 'エントリーステータス': 'エントリー済み' }), books([], [app({ 3: '', 4: '' })]), MEM);
  eq(p.updates.length, 1, '直す'); eq(p.updates[0].area, '名古屋', '名古屋のシート'); eq(Object.keys(p.adds).length, 0, '足さない');
});
test('書き方が違っても合う', () => {
  const p = rkPlan_(csv({ 'コキャクセイ(カナ)': 'ヤマダ　', 'エントリーステータス': 'エントリー済み' }), books([app({ 2: '', 3: 'やまだ', 4: 'ﾀﾛｳ' })]), MEM);
  eq(p.updates.length, 1, '直す'); eq(Object.keys(p.adds).length, 0, '足さない');
});
test('日付の形', () => {
  eq([D('2026/1/5'), D('2026/01/05 10:30'), D('2026-01-05')].map(K), ['2026-01-05', '2026-01-05', '2026-01-05'], '読める');
  eq(D(''), null, '空'); eq(D('あした'), undefined, '読めない');
  const p = rkPlan_(csv({ 'エントリー日': 'あした', 'エントリーステータス': 'エントリー済み' }), books([app()]), MEM);
  eq(p.updates[0].vals[1], '', '入れない'); eq(p.notes.bad.length, 1, 'メモ');
  const q = rkPlan_(csv({ '申込日': 'きのう' }), books(), MEM);
  eq(Object.keys(q.adds).length, 0, '申込日が読めない行は足さない'); eq(q.notes.bad.length, 1, '申込日のメモ');
});
test('2回目は何も足さない', () => {
  const c = csv({ 'エントリーステータス': 'エントリー済み', '【NET】課金開始日': '2026/12/20' }, { 'コキャクメイ(カナ)': 'ハナコ', '顧客名（名）': '花子' });
  const b = books([app({ 6: 'エントリー済み' })]), p = rkPlan_(c, b, MEM);
  p.updates.forEach(u => u.vals.forEach((x, j) => b[u.area][u.i][6 + j] = x));
  Object.keys(p.adds).forEach(a => b[a] = b[a].concat(p.adds[a]));
  const q = rkPlan_(c, b, MEM);
  eq([q.updates.length, Object.keys(q.adds).length], [0, 0], '0件・0件');
});
test('列がない', () => {
  const c = csv({}); c[0] = c[0].map(h => h === '申込日' ? '申込' : h);
  const p = rkPlan_(c, books([app()]), MEM);
  eq(p.notes.missing, ['申込日'], '見つからない列'); eq([p.updates.length, Object.keys(p.adds).length], [0, 0], '書かない');
});
test('BOM と空の行', () => {
  const c = csv({}); c[0][0] = '\uFEFF' + c[0][0]; c.push(HEAD.map(() => ''));
  const p = rkPlan_(c, books(), MEM);
  eq(p.notes.missing, [], 'BOM があっても列が合う'); eq(p.notes.added, { '大阪': 1 }, '空の行は数えない');
});

test('日付だけ違う同じ名前は足さずに確認', () => {
  let p = rkPlan_(csv({}), books([app({ 0: D('2026/11/30') })]), MEM);
  eq(Object.keys(p.adds).length, 0, 'カナが同じ：足さない'); eq(p.notes.confirm.length, 1, 'カナが同じ：確認');
  p = rkPlan_(csv({}), books([app({ 0: D('2026/11/30'), 3: '', 4: '' })]), MEM);
  eq(Object.keys(p.adds).length, 0, '名前が同じ：足さない'); eq(p.notes.confirm.length, 1, '名前が同じ：確認');
});
test('担当はメンバーの名前で入れる', () => {
  const p = rkPlan_(csv({ '営業担当者名': '見本一郎' }), books(), MEM);
  eq(p.adds['大阪'][0][1], '見本 一郎', 'B');
});

print(ng ? 'NG ' + ng + '件' : 'OK（' + n + '個）');
if (ng) quit(1);
