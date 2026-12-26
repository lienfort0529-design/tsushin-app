// 楽楽販売 CSV の取り込み：ドライブ・シートに書く部分（gas/Rakuraku.gs の rkImport・rakurakuSetup）。ドライブとシートはにせもの
// /System/Library/Frameworks/JavaScriptCore.framework/Versions/A/Helpers/jsc tests/rakuraku_drive_test.js
var writes = [], props, sheets, logs, triggers, folders, uuid = 0, locked = false, cacheGone;
class Sheet {
  constructor(rows) { this.rows = rows; }
  getRange(r, c, h, w) {
    const S = this;
    if (r === 'A:A') return { getValues: () => S.rows.map(x => [x[0]]) };
    h = h || 1; w = w || 1;
    return {
      getValues: () => Array.from({ length: h }, (_, i) => Array.from({ length: w }, (_, j) => { const x = (S.rows[r - 1 + i] || [])[c - 1 + j]; return x === undefined ? '' : x; })),
      setValues: v => { if (!locked) throw new Error('ロックの外で書いた'); writes.push([S === sheets['顧客進捗（大阪）'] ? '大阪' : '?', r, h]); v.forEach((row, i) => { const t = S.rows[r - 1 + i] = S.rows[r - 1 + i] || []; row.forEach((x, j) => t[c - 1 + j] = x); }); },
    };
  }
}
var book = { getSheetByName: n => sheets[n] || null };
var SpreadsheetApp = { flush() {}, openById: () => book };
var PropertiesService = { getScriptProperties: () => ({ getProperty: k => props[k] || null, setProperty: (k, v) => { props[k] = v; }, deleteProperty: k => { delete props[k]; } }) };
var LockService = { getScriptLock: () => ({ waitLock() { locked = true; }, releaseLock() { locked = false; } }) };
var CacheService = { getScriptCache: () => ({ put() {}, remove: k => { cacheGone.push(k); }, get: () => null }) };
var Logger = { log: x => logs.push(x) };
var console = { log: x => logs.push(x), error: x => logs.push(x) };
var MimeType = { PLAIN_TEXT: 'text/plain' };
var Utilities = {
  getUuid: () => 'u' + (++uuid),
  parseCsv: t => t.split('\n').filter(Boolean).map(l => l.split(',').map(s => s.replace(/^"|"$/g, ''))),
};
// ドライブ：folders[id] = {name, files:[], kids:[]}
let fid = 0;
function mkFolder(name, parent) { const id = 'f' + (++fid), f = { id: id, name: name, files: [], kids: [] }; folders[id] = f; if (parent) parent.kids.push(f); return wrapF(f); }
function iter(a) { let i = 0; return { hasNext: () => i < a.length, next: () => a[i++] }; }
function wrapF(f) {
  return { isTrashed: () => !!f.trashed, getId: () => f.id, getUrl: () => 'https://drive/' + f.id, getName: () => f.name,
    getFiles: () => iter(f.files.map(x => wrapFile(x, f))),
    getFoldersByName: n => iter(f.kids.filter(k => k.name === n && !k.trashed).map(wrapF)),
    createFolder: n => mkFolder(n, f),
    createFile: (n, body, type) => { f.files.push({ name: n, body: body, type: type, t: Date.now() }); } };
}
function wrapFile(x, f) {
  return { getId: () => 'file-' + x.name, getName: () => x.name, getDateCreated: () => new Date(x.t), getBlob: () => ({ getDataAsString: cs => { if (cs !== 'UTF-8') throw new Error('文字の形'); return x.body; } }),
    moveTo: to => { f.files.splice(f.files.indexOf(x), 1); folders[to.getId()].files.push(x); } };
}
var root;
var DriveApp = { getRootFolder: () => root, getFolderById: id => { if (!folders[id]) throw new Error('ない'); return wrapF(folders[id]); }, createFolder: n => root.createFolder(n) };
var ScriptApp = { getProjectTriggers: () => triggers.slice(), newTrigger: fn => {
  const t = { getHandlerFunction: () => fn }, b = { timeBased: () => b, everyHours: h => (t.hours = h, b), create: () => triggers.push(t) };
  return b;
} };
load('gas/Code.gs'); load('gas/Rakuraku.gs');

function reset() {
  props = { SHEET_ID: 's' }; writes = []; logs = []; triggers = []; folders = {}; uuid = 0; cacheGone = []; fid = 0;
  root = mkFolder('マイドライブ');
  sheets = { 'メンバー': new Sheet([['名前', '在籍', '', '', '', 'エリア'], ['見本 一郎', true, '', '', '', '大阪']]) };
  APP_SHEETS.forEach(n => sheets[n] = new Sheet([APP_HEAD.slice()]));
}
let ng = 0, n = 0;
const eq = (a, b, m) => { n++; if (JSON.stringify(a) !== JSON.stringify(b)) { ng++; print('NG ' + m + '\n  実際 ' + JSON.stringify(a) + '\n  正解 ' + JSON.stringify(b)); } };
const test = (m, f) => { reset(); try { f(); } catch (e) { ng++; print('NG ' + m + '：' + e.message); } };
const HEAD = RK_COLS.join(',');
const line = (sei, date, entry, bill) => [sei, 'タロウ', date, sei, '太郎', '見本 一郎', '大阪府', entry, '', '', '', '', bill].join(',');
const osaka = () => sheets['顧客進捗（大阪）'].rows;
const put = (name, body) => folders[props.RK_FOLDER_ID].files.push({ name: name, body: body, t: Date.now() });

test('自動実行は1つだけ・フォルダも1組', () => {
  rakurakuSetup(); rakurakuSetup();
  eq(triggers.map(t => [t.getHandlerFunction(), t.hours]), [['rkImport', 1]], 'トリガー');
  eq(root.getFoldersByName('楽楽販売CSV').hasNext(), true, 'フォルダ'); eq(folders['f1'].kids.length, 1, 'マイドライブに1つ');
  eq(folders[props.RK_FOLDER_ID].kids.map(k => k.name), ['済み'], '済み');
});
test('フォルダがないと何もしない', () => { rkImport(); eq(osaka().length, 1, '書かない'); });
test('読んで直して足して移す', () => {
  rakurakuSetup();
  osaka().push([rkDate_('2026/12/01'), '見本 一郎', '山田 太郎', 'ヤマダ', 'タロウ', 'au光', '', '', '', '', '', '', '', 'メモ', 'id1']);
  put('a.csv', '\uFEFF' + HEAD + '\n' + line('ヤマダ', '2026/12/01', 'エントリー済み', '2026/12/20') + '\n' + line('スズキ', '2026/12/02', '', '') + '\n');
  put('読まない.txt', 'x');
  rkImport();
  eq(osaka().length, 3, '1行足す'); eq(osaka()[1][6], 'エントリー済み', 'G'); eq(dateKey_(osaka()[1][12]), '2026-12-20', 'M'); eq(osaka()[1][13], 'メモ', 'メモはそのまま');
  eq(osaka()[2][3], 'スズキ', '足した人'); eq(locked, false, 'ロックを外す'); eq(cacheGone, ['cust'], '控えを消す');
  const box = folders[props.RK_FOLDER_ID], done = folders[props.RK_DONE_ID];
  eq(box.files.map(f => f.name), ['読まない.txt'], 'CSV は移る'); eq(done.files.map(f => f.name), ['結果_a.txt', 'a.csv'], '済み');
  const memo = done.files[0].body;
  eq([/直した：1件/.test(memo), /大阪 1件/.test(memo)], [true, true], 'メモ：' + memo);
});
test('列がない CSV', () => {
  rakurakuSetup();
  put('b.csv', 'なにか,ほか\n1,2\n'); rkImport();
  eq(osaka().length, 1, '書かない'); eq(/列が見つからない/.test(folders[props.RK_DONE_ID].files[0].body), true, 'メモ');
});
test('読めないときは残して次へ', () => {
  rakurakuSetup();
  folders[props.RK_FOLDER_ID].files.push({ name: 'c.csv', body: null, t: 1 });
  put('d.csv', HEAD + '\n' + line('スズキ', '2026/12/02', '', '') + '\n');
  rkImport();
  eq(folders[props.RK_FOLDER_ID].files.map(f => f.name), ['c.csv'], '読めない CSV は残る'); eq(osaka().length, 2, '次の CSV は入る'); eq(locked, false, 'ロック');
});

test('試しは書かない・移さない', () => {
  rakurakuSetup();
  put('e.csv', HEAD + '\n' + line('スズキ', '2026/12/02', '', '') + '\n'); rakurakuDryRun();
  eq(osaka().length, 1, '書かない'); eq(folders[props.RK_FOLDER_ID].files.length, 1, '移さない'); eq(/足す \{"大阪":1\}/.test(logs.join()), true, 'ログ：' + logs.join());
});

const cust = (sei, id, o) => Object.assign([rkDate_('2026/12/01'), '見本 一郎', '', sei, 'タロウ', 'au光', '', '', '', '', '', '', '', '', id], o || {});
test('変わった行だけ書く', () => {
  rakurakuSetup();
  osaka().push(cust('ヤマダ', 'id1'), cust('タナカ', 'id2', { 7: '手で書いた字' }));
  put('a.csv', HEAD + '\n' + line('ヤマダ', '2026/12/01', 'エントリー済み', '') + '\n'); rkImport();
  eq(writes, [['大阪', 2, 1]], '2行目だけ'); eq(osaka()[2][7], '手で書いた字', 'ほかの行はそのまま');
});
test('読んだあとで行がずれても、ID の行に書く', () => {
  rakurakuSetup();
  osaka().push(cust('ヤマダ', 'id1'));
  const orig = rkPlan_;
  rkPlan_ = function () { const p = orig.apply(null, arguments); osaka().splice(1, 0, cust('ハジメ', 'id0')); return p; };
  try { put('a.csv', HEAD + '\n' + line('ヤマダ', '2026/12/01', 'エントリー済み', '') + '\n'); rkImport(); } finally { rkPlan_ = orig; }
  eq([osaka()[1][6], osaka()[2][6]], ['', 'エントリー済み'], 'ID の行');
});
test('何度も失敗する CSV はメモを置き、3回目で済みへ', () => {
  rakurakuSetup();
  folders[props.RK_FOLDER_ID].files.push({ name: 'z.csv', body: null, t: 1 });
  rkImport();
  const done = folders[props.RK_DONE_ID];
  eq(done.files.map(f => f.name), ['エラー_z.txt'], '1回目：メモ'); eq(folders[props.RK_FOLDER_ID].files.length, 1, '1回目：残す');
  rkImport(); rkImport();
  eq(done.files.map(f => f.name).sort(), ['z.csv', 'エラー_z.txt'], '3回目：済みへ（メモは1つ）');
});
test('ごみ箱のフォルダは作り直す', () => {
  rakurakuSetup(); const old = props.RK_FOLDER_ID; folders[old].trashed = true; rakurakuSetup();
  eq(props.RK_FOLDER_ID !== old, true, '新しいフォルダ');
});

print(ng ? 'NG ' + ng + '件' : 'OK（' + n + '個）');
if (ng) quit(1);
