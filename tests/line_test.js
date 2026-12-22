// LINE通知（gas/Line.gs）のテスト。シートと LINE はにせもの。リポジトリの直下で動かす（Mac）：
// /System/Library/Frameworks/JavaScriptCore.framework/Versions/A/Helpers/jsc tests/line_test.js
const pad = n => String(n).padStart(2, '0');
var props, sheets, sent, code, logs, locked, triggers;
class Sheet {
  constructor(rows) { this.rows = rows; }
  getLastRow() { return this.rows.length; }
  appendRow(r) { this.rows.push(r.slice()); }
  deleteRow(n) { this.rows.splice(n - 1, 1); }
  setFrozenRows() {}
  getRange(r, c, h, w) {
    const S = this;
    if (r === 'A:A') return { getValues: () => S.rows.map(x => [x[0]]) };
    h = h || 1; w = w || 1;
    const R = {
      getValues: () => Array.from({ length: h }, (_, i) => Array.from({ length: w }, (_, j) => { const x = (S.rows[r - 1 + i] || [])[c - 1 + j]; return x === undefined ? '' : x; })),
      setValues: v => { v.forEach((row, i) => { const t = S.rows[r - 1 + i] = S.rows[r - 1 + i] || []; row.forEach((x, j) => t[c - 1 + j] = x); }); return R; },
      setFontWeight: () => R, setBackground: () => R,
    };
    return R;
  }
}
var book = { getSheetByName: n => sheets[n] || null, insertSheet: n => sheets[n] = new Sheet([]) };
var SpreadsheetApp = { flush() {}, openById: () => book };
var PropertiesService = { getScriptProperties: () => ({ getProperty: k => props[k] || null, setProperty: (k, v) => { props[k] = v; } }) };
var LockService = { getScriptLock: () => ({ waitLock() { locked = true; }, releaseLock() { locked = false; } }) };
var CacheService = { getScriptCache: () => ({ put() {}, remove() {}, get: () => null }) };
var Logger = { log: x => logs.push(x) };
var console = { log: x => logs.push(x), error: x => logs.push(x) };
var ContentService = { MimeType: { JSON: 1 }, createTextOutput: t => ({ text: t, setMimeType() { return this; } }) };
var Utilities = {
  formatDate: (d, tz, f) => { const j = new Date(d.getTime() + 9 * 3600000), y = j.getUTCFullYear(), m = pad(j.getUTCMonth() + 1), a = pad(j.getUTCDate()); return f === 'yyyy/MM/dd' ? y + '/' + m + '/' + a : f === 'yyyy-MM-dd' ? y + '-' + m + '-' + a : (() => { throw new Error('形 ' + f); })(); },
  parseDate: s => { const p = s.split(/[-\/]/).map(Number); return new Date(Date.UTC(p[0], p[1] - 1, p[2]) - 9 * 3600000); },
};
var UrlFetchApp = { fetch: (url, o) => {
  if (locked) throw new Error('ロック中に送っている');
  sent.push({ url: url, body: JSON.parse(o.payload) });
  const c = code.length ? code.shift() : 200;
  if (c === 'down') throw new Error('つながらない');
  return { getResponseCode: () => c, getContentText: () => 'x' };
} };
var ScriptApp = { getProjectTriggers: () => triggers.slice(), deleteTrigger: t => triggers.splice(triggers.indexOf(t), 1), newTrigger: fn => {
  const t = { fn: fn, getHandlerFunction: () => fn }, b = { timeBased: () => b, everyDays: () => b, atHour: h => (t.hour = h, b), nearMinute: () => b, inTimezone: () => b, create: () => triggers.push(t) };
  return b;
} };
load('gas/Code.gs'); load('gas/Visit.gs');
try { load('gas/Line.gs'); } catch (e) { print('Line.gs がない'); }

const U = c => 'U' + c.repeat(32), G = 'C' + 'a'.repeat(32);
function reset() {
  props = { SHEET_ID: 's', PASS: 'p', LINE_TOKEN: 't', LINE_HOOK_KEY: 'k', LINE_GROUP_ID: G };
  sheets = { 'メンバー': new Sheet([['名前', '在籍', '', '', '', 'エリア'], ['見本 一郎', true, '', '', '', '大阪'], ['見本 二郎', true, '', '', '', '大阪'], ['見本 三郎', false, '', '', '', '大阪'], ['見本 四郎', true, '', '', '', '名古屋'], ['見本 五郎', true]]), '日の目標': new Sheet([Array(5).fill('h')]), '活動ログ': new Sheet([Array(7).fill('h')]),
    '顧客進捗（大阪）': new Sheet([APP_HEAD.slice()]), '顧客進捗（名古屋）': new Sheet([APP_HEAD.slice()]),
    'LINE名簿': new Sheet([['名前', 'ユーザーID', '登録日時'], ['見本 一郎', U('1'), '']]) };
  sent = []; code = []; logs = []; locked = false; triggers = [];
}
let ng = 0, n = 0;
const eq = (a, b, m) => { n++; if (JSON.stringify(a) !== JSON.stringify(b)) { ng++; print('NG ' + m + '\n  実際 ' + JSON.stringify(a) + '\n  正解 ' + JSON.stringify(b)); } };
const test = (m, f) => { reset(); try { f(); } catch (e) { ng++; print('NG ' + m + '：' + e.message); } };
const rec = (id, name, o) => Object.assign({ id: id, name: name, result: '獲得', ts: Date.now(), product: 'au光', area: '大阪' }, o);
const hook = (text, o) => doPost({ parameter: { line: (o || {}).key || 'k' }, postData: { contents: JSON.stringify({ events: [{ type: 'message', replyToken: 'r', message: { type: 'text', text: text }, source: { type: 'group', groupId: (o || {}).g || G, userId: (o || {}).u || U('2') } }] }) } });
const goal = (name, won, k) => sheets['日の目標'].rows.push([dayOf_(new Date(Date.now() + (k || 0) * 86400000)), name, 10, won, new Date()]);
const msgs = i => sent[i].body.messages;

test('獲得：メンション・商材・件数、ロックの外で送る', () => {
  addRecords([rec('a', '見本 一郎')]); addRecords([rec('b', '見本 一郎')]);
  eq(sent.length, 2, '2回送る'); eq(sent[1].body.to, G, '送り先');
  eq(msgs(1), [{ type: 'textV2', text: '🎉【獲得｜大阪】🎉\n{m0}　au光　今日2件目\n\n【今日の目標まで】\n■ 大阪\n見本 一郎　目標なし（2件）\n大阪計　目標なし（2件）', substitution: { m0: { type: 'mention', mentionee: { type: 'user', userId: U('1') } } } }], '文');
});
test('獲得：同じID・前の日・獲得以外は送らない', () => {
  addRecords([rec('a', '見本 一郎')]); addRecords([rec('a', '見本 一郎'), rec('o', '見本 一郎', { ts: Date.now() - 86400000 }), rec('x', '見本 一郎', { result: '不在' })]);
  eq(sent.length, 1, '1回だけ'); eq(sheets['活動ログ'].rows.length, 4, '記録は入る');
});
test('獲得：まとめて届いたら送信は1回・エリアごと・未登録は名前', () => {
  addRecords([rec('a', '見本 一郎'), rec('b', '見本 一郎'), rec('c', '見本 二郎', { area: '名古屋' }), rec('d', '見本 二郎', { area: '', product: '' })]);
  eq(sent.length, 1, '1回');
  eq(msgs(0).map(m => m.text), ['🎉【獲得｜大阪】🎉\n{m0}　au光　今日1件目\n{m1}　au光　今日2件目\n\n🎉【獲得｜名古屋】🎉\n見本 二郎　au光　今日1件目\n\n🎉【獲得】🎉\n見本 二郎　今日2件目\n\n【今日の目標まで】\n■ 大阪\n見本 一郎　目標なし（2件）\n見本 二郎　目標なし（2件）\n大阪計　目標なし（4件）'], '文');
});
const board = i => msgs(i)[0].text.split('【今日の目標まで】\n')[1];
test('一覧：同じエリアの動いた人だけ・多い順・計は合計どうし', () => {
  goal('見本 一郎', 1); goal('見本 二郎', 1); goal('見本 四郎', 3); goal('見本 二郎', 9, -1);
  addRecords([rec('a', '見本 二郎')]); eq(board(0), '■ 大阪\n見本 二郎　達成🎉（1／1）\n見本 一郎　あと1件（0／1）\n大阪計　あと1件（1／2）', '1件目');
  addRecords([rec('b', '見本 二郎')]); eq(board(1), '■ 大阪\n見本 二郎　達成🎉（2／1）\n見本 一郎　あと1件（0／1）\n大阪計　達成🎉（2／2）', '2件目');
});
test('一覧：記録だけの人も出る・動いていない人は出ない', () => {
  addRecords([rec('x', '見本 一郎', { result: '不在' })]); addRecords([rec('a', '見本 二郎')]);
  eq(board(0), '■ 大阪\n見本 二郎　目標なし（1件）\n見本 一郎　目標なし（0件）\n大阪計　目標なし（1件）', '文');
});
test('一覧：エリアはメンバーのもの。空なら記録のエリア、それもなければその他', () => {
  addRecords([rec('a', '見本 四郎')]); eq(board(0).split('\n')[0], '■ 名古屋', 'メンバー');
  addRecords([rec('b', '見本 五郎')]); eq(board(1), '■ 大阪\n見本 五郎　目標なし（1件）\n大阪計　目標なし（1件）', '記録');
  addRecords([rec('c', '見本 五郎', { area: '' })]); eq(board(2).split('\n')[0], '■ その他', 'その他');
});
test('一覧が作れなくても獲得は知らせる', () => {
  const f = todayBoard; todayBoard = () => { throw new Error('x'); }; try { addRecords([rec('a', '見本 一郎')]); } finally { todayBoard = f; }
  eq(msgs(0)[0].text, '🎉【獲得｜大阪】🎉\n{m0}　au光　今日1件目', '文');
});
test('取り消し（カウンター）：直した件数で流す・獲得だけ・ロックの外', () => {
  goal('見本 一郎', 1); addRecords([rec('a', '見本 一郎')]); addRecords([rec('b', '見本 一郎')]); const c = undoLast('見本 一郎');
  eq(sent.length, 3, '3回'); eq(c['獲得'], 1, '返事は今までどおり'); eq(sheets['顧客進捗（大阪）'].rows.length, 2, '顧客進捗');
  eq(msgs(2)[0].text, '↩️【獲得の取り消し｜大阪】\n{m0}　au光を1件取り消しました。今日1件\n\n【今日の目標まで】\n■ 大阪\n見本 一郎　達成🎉（1／1）\n大阪計　達成🎉（1／1）', '文');
  addRecords([rec('x', '見本 一郎', { result: '不在' })]); undoLast('見本 一郎'); undoLast('見本 二郎'); eq(sent.length, 3, '獲得以外・記録なしは流さない');
  code = ['down']; eq(undoLast('見本 一郎')['獲得'], 0, 'LINE が落ちていても取り消せる');
});
test('取り消し（訪問）：流す・前の日の分は流さない・二重に流さない', () => {
  addRecords([rec('a', '見本 一郎', { product: '' }), rec('o', '見本 一郎', { ts: Date.now() - 86400000 })]); sent = [];
  const f = [visitSheet_, visitUpsert_, visitPull, visitClear_], none = new Sheet([Array(10).fill('h')]);
  visitSheet_ = () => none; visitUpsert_ = () => () => {}; visitPull = () => ({}); visitClear_ = () => {};
  try {
    const del = rid => visitPush([{ op: 'del', id: 'd' + rid, name: '見本 一郎', rid: rid }]);
    eq(del('a').ids, ['da'], '返事'); del('a'); del('o');
  } finally { [visitSheet_, visitUpsert_, visitPull, visitClear_] = f; }
  eq(sent.length, 1, '1回'); eq(msgs(0)[0].text.split('\n').slice(0, 2), ['↩️【獲得の取り消し｜大阪】', '{m0}　獲得を1件取り消しました。今日0件'], '文');
  eq(sheets['活動ログ'].rows.length, 1, '記録は両方消える');
});
test('LINE が落ちていても記録は成功', () => {
  code = ['down']; eq(addRecords([rec('a', '見本 一郎')]), { ids: ['a'] }, '返事'); eq(sheets['顧客進捗（大阪）'].rows.length, 2, '顧客進捗');
});
test('メンションが断られたら名前で送り直す', () => {
  code = [400]; addRecords([rec('a', '見本 一郎')]);
  eq(sent.length, 2, '2回'); eq(msgs(1), [{ type: 'textV2', text: '🎉【獲得｜大阪】🎉\n見本 一郎　au光　今日1件目\n\n【今日の目標まで】\n■ 大阪\n見本 一郎　目標なし（1件）\n大阪計　目標なし（1件）' }], '文');
});
test('上限超え（429）は送り直さない', () => { code = [429]; addRecords([rec('a', '見本 一郎')]); eq(sent.length, 1, '1回'); });
test('止めている・設定前は送らない', () => {
  props.LINE_OFF = '1'; addRecords([rec('a', '見本 一郎')]); props.LINE_OFF = ''; props.LINE_GROUP_ID = ''; addRecords([rec('b', '見本 一郎')]); eq(sent.length, 0, '0回');
});
const cust = (k, o) => { const d = Object.assign({ staff: '見本 一郎', name: '見本 花子', sei: 'ミホン', product: 'au光', entry: '', line: '', done: '' }, o);
  return [new Date(), d.staff, d.name, d.sei, 'ハナコ', d.product, d.entry, '', typeof k === 'number' ? dayOf_(new Date(Date.now() + k * 86400000)) : k, d.line, '', '', d.done, '', 'i']; };
test('工事日：明日の分だけ・除くもの・両エリア', () => {
  sheets['顧客進捗（大阪）'].rows.push(cust(1), cust(0), cust(''), cust(1, { entry: 'キャンセル依頼' }), cust(1, { line: '申込取消' }), cust(1, { done: new Date() }));
  sheets['顧客進捗（名古屋）'].rows.push(cust(1, { staff: '見本 二郎', sei: '', product: '' }));
  lineTomorrow(); eq(sent.length, 1, '1回');
  const t = msgs(0)[0].text.split('\n');
  eq(/^🔧【明日の工事】\d+\/\d+（[日月火水木金土]）$/.test(t[0]), true, '見出し ' + t[0]);
  eq(t.slice(1), ['', '■ 大阪', '{m0}　ミホン様（au光）', '', '■ 名古屋', '見本 二郎　お客様'], '中身');
  eq(JSON.stringify(sent).includes('花子'), false, 'お客様名は出さない');
  lineToday(); eq(msgs(1)[0].text.startsWith('🔧【今日の工事】'), true, '当日');
});
test('工事日：同じ日に2回は送らない', () => { sheets['顧客進捗（大阪）'].rows.push(cust(1)); lineTomorrow(); lineTomorrow(); eq(sent.length, 1, '1回'); });
test('工事日：なければ送らない／失敗はエラーにする', () => {
  lineTomorrow(); eq(sent.length, 0, '0回');
  sheets['顧客進捗（大阪）'].rows.push(cust(1)); code = [500]; let e = ''; try { lineTomorrow(); } catch (x) { e = x.message; } eq(e.includes('500'), true, 'エラー');
});
test('メンションは1つのメッセージに20個まで・1回に5つまで', () => {
  for (let i = 0; i < 101; i++) sheets['顧客進捗（大阪）'].rows.push(cust(1));
  lineTomorrow(); eq(sent.map(s => s.body.messages.length), [5, 1], '分け方');
  eq(sent.flatMap(s => s.body.messages).map(m => Object.keys(m.substitution).length), [20, 20, 20, 20, 20, 1], '数');
});
test('登録：名前が合えば入る（空白の違いは同じ）', () => {
  hook('登録　見本二郎'); eq(sheets['LINE名簿'].rows[2].slice(0, 2), ['見本 二郎', U('2')], '名簿'); eq(sent[0].url.endsWith('/reply'), true, '返事');
  hook('登録 見本二郎'); eq(sheets['LINE名簿'].rows.length, 3, '二重に入らない');
});
test('登録：ない名前・在籍していない人・ほかの人の名前は入らない', () => {
  hook('登録 だれか'); hook('登録 見本三郎'); hook('登録 見本一郎'); eq(sheets['LINE名簿'].rows.length, 2, '増えない'); eq(sheets['LINE名簿'].rows[1][1], U('1'), '変わらない');
});
test('登録：名前を間違えた本人はやり直せる', () => { hook('登録 見本二郎', { u: U('1') }); eq(sheets['LINE名簿'].rows.slice(1).map(r => r.slice(0, 2)), [['見本 二郎', U('1')]], '入れかえ'); });
test('鍵ちがい・別のグループ・ふつうの会話は無視', () => {
  hook('登録 見本二郎', { key: 'bad' }); hook('登録 見本二郎', { g: 'Cx' }); hook('登録しておいて'); hook('ここに通知', { g: 'Cx' });
  eq(sheets['LINE名簿'].rows.length, 2, '名簿'); eq(sent.length, 0, '返事なし'); eq(props.LINE_GROUP_ID, G, '送り先');
  props.LINE_HOOK_KEY = ''; hook('登録 見本二郎'); eq(sheets['LINE名簿'].rows.length, 2, '鍵の設定前');
});
test('ここに通知：最初のグループだけ決まる・名簿がなければ作る', () => {
  props.LINE_GROUP_ID = ''; delete sheets['LINE名簿']; hook('ここに通知'); eq(props.LINE_GROUP_ID, G, '送り先'); hook('登録 見本二郎'); eq(sheets['LINE名簿'].rows.length, 2, '名簿');
});
test('空の知らせ（LINEの検証）・こわれた中身でも落ちない', () => {
  eq(doPost({ parameter: { line: 'k' }, postData: { contents: '{"events":[]}' } }).text, 'ok', '検証'); eq(doPost({ parameter: { line: 'k' }, postData: { contents: 'x' } }).text, 'ok', 'こわれた');
});
test('今までの API はそのまま', () => {
  eq(JSON.parse(doPost({ parameter: {}, postData: { contents: '{"pass":"no"}' } }).text), { auth: true }, '合言葉ちがい');
  eq(JSON.parse(doPost({ parameter: {}, postData: { contents: JSON.stringify({ pass: 'p', fn: 'addRecords', args: [[rec('z', '見本 一郎', { result: '不在' })]] }) } }).text), { result: { ids: ['z'] } }, '記録');
});
test('日付の変換：Google の関数を使わない（1行ずつ呼ぶと何秒もかかる）・日本時間の0時で変わる', () => {
  const f = Utilities.formatDate; Utilities.formatDate = () => { throw new Error('呼んだ'); };
  try {
    eq(['2026-12-21T14:59:59Z', '2026-12-21T15:00:00Z', '2026-12-31T15:00:00Z'].map(s => dateKey_(new Date(s))), ['2026-12-21', '2026-12-22', '2027-01-01'], '日付');
    eq(dateKey_(''), '1970-01-01', '空でも落ちない');
  } finally { Utilities.formatDate = f; }
});
test('訪問の送信：全データの読み直しは、書き込みを終えてロックを外した後', () => {
  const f = [visitSheet_, visitUpsert_, visitPull, visitClear_, SpreadsheetApp.flush], none = new Sheet([Array(10).fill('h')]), log = [];
  visitSheet_ = () => none; visitUpsert_ = () => () => {}; visitClear_ = () => {};
  SpreadsheetApp.flush = () => log.push('flush ' + locked); visitPull = () => { log.push('pull ' + locked); return { a: 1 }; };
  try { eq(visitPush([]), { ids: [], data: { a: 1 } }, '返事'); eq(log, ['flush true', 'pull false'], '順番'); }
  finally { [visitSheet_, visitUpsert_, visitPull, visitClear_, SpreadsheetApp.flush] = f; }
});
test('速さ：獲得と取り消しで、本体を開くのは1回・活動ログを大きく読むのも1回', () => {
  const open = SpreadsheetApp.openById, range = Sheet.prototype.getRange; let opens = 0, reads = 0;
  for (let i = 0; i < 5; i++) sheets['活動ログ'].rows.push([new Date(), dayOf_(new Date()), '見本 二郎', '不在', 'o' + i, '', '大阪']);
  goal('見本 一郎', 2);
  SpreadsheetApp.openById = id => { if (id === 's') opens++; return book; };
  Sheet.prototype.getRange = function (r, c, h, w) { const R = range.call(this, r, c, h, w), g = R.getValues; if (this === sheets['活動ログ']) R.getValues = () => { reads++; return g(); }; return R; };
  try {
    addRecords([rec('a', '見本 一郎')]); eq([opens, reads, sent.length], [1, 1, 1], '獲得');
    eq(msgs(0)[0].text, '🎉【獲得｜大阪】🎉\n{m0}　au光　今日1件目\n\n【今日の目標まで】\n■ 大阪\n見本 一郎　あと1件（1／2）\n見本 二郎　目標なし（0件）\n大阪計　あと1件（1／2）', '文');
    opens = reads = 0; undoLast('見本 一郎'); eq([opens, reads, sent.length], [1, 1, 2], '取り消し');
    eq(msgs(1)[0].text.split('\n')[1], '{m0}　au光を1件取り消しました。今日0件', '取り消しの文');
  } finally { SpreadsheetApp.openById = open; Sheet.prototype.getRange = range; }
});
test('訪問の一時保存：2回目は保存から・こわれていたらシートから・圧縮できなくても返事する', () => {
  const f = [visitSheet_, CacheService.getScriptCache], keep = {}; let reads = 0;
  visitSheet_ = () => { reads++; return new Sheet([Array(10).fill('h')]); };
  CacheService.getScriptCache = () => ({ get: k => keep[k] || null, put: (k, v) => { keep[k] = v; }, remove: k => { delete keep[k]; } });
  Object.assign(Utilities, { newBlob: s => s, gzip: s => ({ getBytes: () => s }), base64Encode: s => 'z' + s, base64Decode: s => s.slice(1), ungzip: s => ({ getDataAsString: () => s }) });
  try {
    keep.visitVer = 'v'; const a = visitPull(), n1 = reads; eq(visitPull(), a, '同じ中身'); eq(reads, n1, '2回目はシートを読まない');
    keep.visit_v = 'こわれた'; eq(visitPull(), a, 'こわれていても返る'); eq(reads, n1 * 2, '読み直す');
    delete keep.visit_v; Utilities.gzip = () => { throw new Error('x'); }; eq(visitPull(), a, '圧縮できない');
  } finally { [visitSheet_, CacheService.getScriptCache] = f; ['newBlob', 'gzip', 'base64Encode', 'base64Decode', 'ungzip'].forEach(k => delete Utilities[k]); }
});
test('訪問の版：同じなら送り直さない・ほかの人が書いたら全部返す', () => {
  const f = [visitSheet_, visitUpsert_, CacheService.getScriptCache], keep = {};
  const s = new Sheet([Array(10).fill('h')]); visitSheet_ = () => s; visitUpsert_ = () => () => {};
  CacheService.getScriptCache = () => ({ get: k => keep[k] || null, put: (k, v) => { keep[k] = v; }, remove: k => { delete keep[k]; } });
  try {
    const a = visitPull(''); eq(!!a.ver && Array.isArray(a.recs), true, '初めは全部');
    eq(visitPull(a.ver), { ver: a.ver, same: true }, '同じ版');
    const b = visitPush([{ op: 'x', id: '1', name: '見本 一郎' }], a.ver); eq([b.ids, b.data, !!b.ver && b.ver !== a.ver], [['1'], undefined, true], '自分だけ');
    eq(visitPull(b.ver).same, true, '書いた後の版');
    const c = visitPush([], a.ver); eq([c.ver, !!c.data.ver && !!c.data.recs], [undefined, true], 'ほかの人が書いた後');
    eq(!!visitPull(b.ver).recs, true, '古い版には全部'); eq(!!visitPush([]).data, true, '古い画面には全部');
  } finally { [visitSheet_, visitUpsert_, CacheService.getScriptCache] = f; }
});
test('今日の分の読み方：後ろだけ・今日の分が多い日や前の日の分が混ざっても漏れない', () => {
  const L = sheets['活動ログ'], today = dayOf_(new Date()), old = dayOf_(new Date(Date.now() - 86400000));
  const add = (n, d) => { for (let i = 0; i < n; i++) L.rows.push([new Date(), d, '見本 二郎', '不在', 'z' + L.rows.length, '', '大阪']); };
  add(3000, old); add(5, today); eq([todayRows_(L).rows.length, getToday('見本 二郎')['不在']], [1000, 5], '少ない日');
  add(1500, today); eq(getToday('見本 二郎')['不在'], 1505, '1000件を超えた日');
  L.rows.length = 1; add(1500, old); add(30, today); add(20, old); add(990, today); eq(getToday('見本 二郎')['不在'], 1020, '混ざった日');
  undoLast('見本 二郎'); eq([L.rows.length, getToday('見本 二郎')['不在']], [2540, 1019], '取り消しは最後の1行だけ');
});
test('顧客進捗の控え：なければ null・獲得・更新・取り消しが反映され、シートの一覧と同じ', () => {
  const f = CacheService.getScriptCache, keep = {}, by = l => l.slice().sort((a, b) => a.id < b.id ? -1 : 1);
  CacheService.getScriptCache = () => ({ get: k => keep[k] || null, put: (k, v) => { keep[k] = v; }, remove: k => { delete keep[k]; } });
  Object.assign(Utilities, { newBlob: s => s, gzip: s => ({ getBytes: () => s }), base64Encode: s => 'z' + s, base64Decode: s => s.slice(1), ungzip: s => ({ getDataAsString: () => s }) });
  const same = m => { const q = by(custList(true)); eq(q.map(c => Object.assign({}, c, { row: 0 })), by(custList()).map(c => Object.assign({}, c, { row: 0 })), m); };
  try {
    eq(custList(true), null, 'まだない'); addRecords([rec('a', '見本 一郎')]); eq(custList(true), null, '控えがなければ作らない');
    custList(); addRecords([rec('b', '見本 四郎', { area: '名古屋', customer: 'テスト' }), rec('c', '見本 一郎')]); eq(custList(true).length, 3, '獲得'); same('獲得の中身');
    const b = custList(true).find(c => c.id === 'b'); custUpdate(Object.assign({}, b, { memo: 'メモ' })); eq(custList(true).find(c => c.id === 'b').memo, 'メモ', '更新'); same('更新の中身');
    undoLast('見本 一郎'); eq(custList(true).map(c => c.id).sort(), ['a', 'b'], '取り消し'); same('取り消しの中身');
    keep.cust = 'こわれた'; eq(custList(true), null, 'こわれた控え'); addRecords([rec('d', '見本 一郎')]); eq(custList().length, 3, 'こわれていても記録できる');
    Utilities.gzip = () => { throw new Error('x'); }; custList(); eq(custList(true), null, '入れられないときは古い控えを残さない');
  } finally { CacheService.getScriptCache = f; ['newBlob', 'gzip', 'base64Encode', 'base64Decode', 'ungzip'].forEach(k => delete Utilities[k]); }
});
test('取り消し：ID で指した1件だけ・二度送っても1件・ほかの人の分は消さない・開くファイルは1つ', () => {
  addRecords([rec('a', '見本 一郎'), rec('b', '見本 四郎', { area: '名古屋' }), rec('c', '見本 一郎', { result: '不在' })]); sent = [];
  const L = () => sheets['活動ログ'].rows.slice(1).map(r => r[4]), f = appSheet_, seen = []; appSheet_ = (ar, ss) => { seen.push(ar); return f(ar, ss); };
  try {
    eq(undoLast('見本 一郎', 'b')['獲得'], 1, 'ほかの人の ID'); eq([L(), sent.length], [['a', 'b', 'c'], 0], '消えない');
    const r = undoLast('見本 一郎', 'a'); eq([r['獲得'], r['不在'], L()], [0, 1, ['b', 'c']], '後ろの記録は残る');
    undoLast('見本 一郎', 'a'); eq([L(), sent.length, sheets['顧客進捗（大阪）'].rows.length], [['b', 'c'], 1, 1], '二度目は何もしない');
    seen.length = 0; undoLast('見本 四郎', 'b'); eq([seen, sheets['顧客進捗（名古屋）'].rows.length], [['名古屋'], 1], '記録したエリアだけ開く');
    undoLast('見本 一郎'); eq(L(), [], 'ID がなければ直前の1件');
  } finally { appSheet_ = f; }
});
test('自動実行は2つだけ', () => { lineTriggers(); lineTriggers(); eq(triggers.map(t => [t.fn, t.hour]), [['lineTomorrow', 18], ['lineToday', 7]], '時刻'); });
print(ng ? 'NG ' + ng + '件' : 'OK（' + n + '個）');
if (ng) quit(1);
