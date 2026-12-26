// 楽楽販売の CSV を顧客進捗に入れる（2026-12-26〜）
// 本人が楽楽販売から CSV を出して、ドライブの「楽楽販売CSV」フォルダに置く → 1時間ごとに rkImport が読む
// 合う人（カナ姓名＋申込日、だめなら お客様名＋申込日）は G〜M を直す。いない人は足す。読んだ CSV は「済み」へ
// フォルダの ID はスクリプト プロパティ RK_FOLDER_ID・RK_DONE_ID（rakurakuSetup で作る。本人が1回実行）

// CSV の列名（楽楽販売の BIGLOBE の顧客一覧）
const RK_SEI = 'コキャクセイ(カナ)', RK_MEI = 'コキャクメイ(カナ)', RK_DATE = '申込日', RK_LAST = '顧客名（姓）', RK_FIRST = '顧客名（名）';
const RK_STAFF = '営業担当者名', RK_PREF = '都道府県';
// 顧客進捗の G〜L に入れる列（順番どおり）。M 工事完了日は、空なら課金開始日
const RK_EDIT = ['エントリーステータス', 'エントリー日', 'ジャンパ工事予定日', '【回線】契約ステータス', '【NET】締結年月日', '【NET】課金開始日'];
const RK_COLS = [RK_SEI, RK_MEI, RK_DATE, RK_LAST, RK_FIRST, RK_STAFF, RK_PREF].concat(RK_EDIT);
const RK_PRODUCT = 'au光';
// メンバーでない担当のエリアは都道府県で（ほかは大阪）
const RK_PREFS = { '名古屋': ['愛知', '岐阜', '三重', 'アイチ', 'ギフ', 'ミエ'], '中国': ['鳥取', '島根', '岡山', '広島', '山口', 'トットリ', 'シマネ', 'オカヤマ', 'ヒロシマ', 'ヤマグチ'] };

// 比べるための形：全角・半角をそろえ、ひらがなをカタカナに、空白を消す
function rkNorm_(s) {
  return String(s === null || s === undefined ? '' : s).normalize('NFKC')
    .replace(/[\u3041-\u3096]/g, c => String.fromCharCode(c.charCodeAt(0) + 0x60)).replace(/[\s\u3000]/g, '');
}

// 'yyyy/M/d'（後ろに時刻があってもよい）・'yyyy-MM-dd' → 日本時間0時の Date。空は null、読めないときは undefined
function rkDate_(s) {
  if (s instanceof Date) return s;
  const t = String(s || '').trim();
  if (!t) return null;
  const m = t.match(/^(\d{4})[\/-](\d{1,2})[\/-](\d{1,2})(?!\d)/);
  return m ? new Date(Date.UTC(+m[1], m[2] - 1, +m[3]) - 9 * 3600000) : undefined;
}

// 担当の名前（空白の違いは無視）でメンバーを探す。いなければ null
function rkMember_(staff, members) {
  const me = rkNorm_(staff);
  return me && (members || []).find(x => rkNorm_(x.name) === me) || null;
}
function rkAreaOf_(staff, pref, members) {
  const m = rkMember_(staff, members);
  if (m && AREAS.includes(m.area)) return m.area;
  const p = rkNorm_(pref);
  return Object.keys(RK_PREFS).find(a => RK_PREFS[a].some(x => p.indexOf(x) === 0)) || '大阪';
}

const rkDay_ = v => v instanceof Date ? dateKey_(v) : '';
const rkSame_ = (a, b) => a instanceof Date || b instanceof Date ? rkDay_(a) === rkDay_(b) : String(a).trim() === String(b).trim();

// 決めるだけ（シートもドライブも触らない）
//   csv：Utilities.parseCsv の結果（1行目が列名）、books：{エリア: 顧客進捗の2行目〜（A〜O）}、members：memberList() の形
//   返すもの：updates [{area, i, vals（G〜M の7つ）}]、adds {エリア: [A〜O]}、notes {fixed, added, confirm, bad, missing}
function rkPlan_(csv, books, members) {
  const notes = { fixed: 0, added: {}, confirm: [], bad: [], missing: [] }, updates = [], adds = {};
  const head = (csv[0] || []).map((h, j) => String(h).replace(j ? '' : /^\uFEFF/, '').trim()), col = {};
  RK_COLS.forEach(h => { col[h] = head.indexOf(h); if (col[h] < 0) notes.missing.push(h); });
  if (notes.missing.length) return { updates: updates, adds: adds, notes: notes };

  // アプリのお客様の索引：カナ姓名＋申込日、お客様名＋申込日
  // 日付なしの名前も覚える（申込日がずれていても二重に足さないため）
  const byKana = {}, byName = {}, anyName = {}, put = (o, k, x) => { if (k) (o[k] = o[k] || []).push(x); };
  Object.keys(books).forEach(area => books[area].forEach((v, i) => {
    const d = rkDay_(v[0]);
    if (!d) return;
    const kana = rkNorm_(v[3]) + rkNorm_(v[4]), name = rkNorm_(v[2]);
    put(byKana, kana && kana + '|' + d, { area: area, i: i });
    put(byName, name && name + '|' + d, { area: area, i: i });
    if (kana) anyName['k' + kana] = 1;
    if (name) anyName['n' + name] = 1;
  }));

  const rows = csv.slice(1).map((r, j) => ({ r: r, line: j + 2 })).filter(x => x.r.some(c => String(c).trim()));
  const get = (r, h) => String(r[col[h]] === undefined ? '' : r[col[h]]).trim();
  const label = x => x.line + '行目 ' + get(x.r, RK_LAST) + ' ' + get(x.r, RK_FIRST) + '（' + get(x.r, RK_DATE) + '）';
  const keyed = rows.map(x => {
    const d = rkDate_(get(x.r, RK_DATE));
    if (!d) { notes.bad.push(label(x) + '：申込日が読めない'); return null; }
    const day = dateKey_(d);
    const kn = rkNorm_(get(x.r, RK_SEI)) + rkNorm_(get(x.r, RK_MEI)), nn = rkNorm_(get(x.r, RK_LAST)) + rkNorm_(get(x.r, RK_FIRST));
    return { x: x, d: d, kn: kn, nn: nn, kana: kn + '|' + day, name: nn + '|' + day };
  }).filter(Boolean);
  const count = {}, told = {};
  keyed.forEach(k => count[k.kana] = (count[k.kana] || 0) + 1);

  keyed.forEach(k => {
    const x = k.x;
    if (count[k.kana] > 1) { if (!told[k.kana]) notes.confirm.push(label(x) + '：CSV に同じカナと申込日の人が' + count[k.kana] + '人'); told[k.kana] = 1; return; }
    const hits = byKana[k.kana] || byName[k.name] || [];
    if (hits.length > 1) return notes.confirm.push(label(x) + '：アプリに同じ人が' + hits.length + '人');
    const old = hits.length ? books[hits[0].area][hits[0].i].slice(6, 13) : Array(7).fill('');
    const vals = old.slice();
    RK_EDIT.forEach((h, j) => {
      const s = get(x.r, h);
      if (!s) return; // 空欄は手で入れた値を消さない
      if (j === 0 || j === 3) {
        if ((j === 0 ? ENTRY_STATUS : LINE_STATUS).includes(s)) vals[j] = s; else notes.bad.push(label(x) + '：' + h + '「' + s + '」は選択肢にない');
        return;
      }
      const d = rkDate_(s);
      if (d) vals[j] = d; else notes.bad.push(label(x) + '：' + h + '「' + s + '」は日付として読めない');
    });
    if (vals[6] === '' && vals[5] !== '') vals[6] = vals[5]; // 工事完了日が空なら課金開始日
    if (hits.length) {
      if (vals.some((v, j) => !rkSame_(v, old[j]))) { updates.push({ area: hits[0].area, i: hits[0].i, vals: vals }); notes.fixed++; }
      return;
    }
    if (k.kn && anyName['k' + k.kn] || k.nn && anyName['n' + k.nn]) return notes.confirm.push(label(x) + '：アプリに申込日の違う同じ名前の人がいる（足していません）');
    const area = rkAreaOf_(get(x.r, RK_STAFF), get(x.r, RK_PREF), members), m = rkMember_(get(x.r, RK_STAFF), members);
    (adds[area] = adds[area] || []).push([k.d, m ? m.name : get(x.r, RK_STAFF), (get(x.r, RK_LAST) + ' ' + get(x.r, RK_FIRST)).trim(), get(x.r, RK_SEI), get(x.r, RK_MEI), RK_PRODUCT]
      .concat(vals, ['', 'rk-' + Utilities.getUuid()]));
    notes.added[area] = (notes.added[area] || 0) + 1;
  });
  return { updates: updates, adds: adds, notes: notes };
}

// ===== ドライブとシート =====
const RK_FOLDER = '楽楽販売CSV', RK_DONE = '済み';

// 本人が1回実行：フォルダ「楽楽販売CSV」と、その中の「済み」を作り（あればそれを使う）、1時間ごとの rkImport を入れる
function rakurakuSetup() {
  const P = PropertiesService.getScriptProperties();
  const folder = rkFolder_(P, 'RK_FOLDER_ID', DriveApp.getRootFolder(), RK_FOLDER), done = rkFolder_(P, 'RK_DONE_ID', folder, RK_DONE);
  if (!ScriptApp.getProjectTriggers().some(t => t.getHandlerFunction() === 'rkImport')) ScriptApp.newTrigger('rkImport').timeBased().everyHours(1).create();
  Logger.log('楽楽販売の CSV はここに入れる：' + folder.getUrl() + '（読み終わると「' + done.getName() + '」に移ります）');
}
function rkFolder_(P, key, parent, name) {
  const id = P.getProperty(key);
  if (id) try { const f = DriveApp.getFolderById(id); if (!f.isTrashed()) return f; } catch (e) { /* 消されていたら作り直す */ }
  const it = parent.getFoldersByName(name), f = it.hasNext() ? it.next() : parent.createFolder(name);
  P.setProperty(key, f.getId());
  return f;
}

// 1時間ごと：フォルダの CSV を古い順に読む。読めた CSV は「済み」へ移し、隣に結果のメモを置く。失敗した CSV は残す（次の時間にもう一度）
function rkImport() {
  const P = PropertiesService.getScriptProperties(), fid = P.getProperty('RK_FOLDER_ID'), did = P.getProperty('RK_DONE_ID');
  if (!fid || !did) return Logger.log('楽楽販売CSVのフォルダがありません（rakurakuSetup を実行してください）');
  const done = DriveApp.getFolderById(did), files = [], it = DriveApp.getFolderById(fid).getFiles();
  while (it.hasNext()) { const f = it.next(); if (/\.csv$/i.test(f.getName())) files.push(f); }
  files.sort((a, b) => a.getDateCreated() - b.getDateCreated());
  files.forEach(f => {
    const base = f.getName().replace(/\.csv$/i, ''), key = 'RK_FAIL_' + f.getId();
    try {
      const memo = rkMemo_(rkApply_(Utilities.parseCsv(f.getBlob().getDataAsString('UTF-8').replace(/^\uFEFF/, ''))));
      P.deleteProperty(key);
      done.createFile('結果_' + base + '.txt', memo, MimeType.PLAIN_TEXT);
      f.moveTo(done);
    } catch (e) {
      // 1回目はメモを置いて残す（次の時間にもう一度）。3回続けて失敗したら済みへ移す
      const n = Number(P.getProperty(key) || 0) + 1;
      console.error('楽楽販売CSV「' + f.getName() + '」を読めない（' + n + '回目）：' + e.message);
      try {
        if (n === 1) done.createFile('エラー_' + base + '.txt', '楽楽販売 CSV「' + f.getName() + '」を読めませんでした：' + e.message + '\n1時間後にもう一度読みます。3回続けて読めなければ「済み」に移します', MimeType.PLAIN_TEXT);
        if (n >= 3) { P.deleteProperty(key); f.moveTo(done); } else P.setProperty(key, String(n));
      } catch (e2) { console.error('楽楽販売CSV：エラーのメモ：' + e2.message); }
    }
  });
}

// CSV をシートに入れる。読む・決めるのはロックの外（アプリの保存を待たせない）。
// 書くときはロックの中で読み直し、ID（O列。なければ同じ行の申込日・お客様名・カナ）で行を探し直して、変わった行だけ書く
function rkApply_(csv) {
  const ss = ss_(), sh = {}, books = {};
  AREAS.forEach(ar => {
    const s = appSheet_(ar, ss), n = s ? lastFilled_(s) : 0;
    if (!s) return;
    sh[ar] = s; books[ar] = n > 1 ? s.getRange(2, 1, n - 1, APP_HEAD.length).getValues() : [];
  });
  const p = rkPlan_(csv, books, memberList(ss));
  if (!p.updates.length && !Object.keys(p.adds).length) return p.notes;
  const lock = LockService.getScriptLock(), ID = APP_HEAD.length - 1;
  lock.waitLock(30000);
  try {
    Object.keys(sh).forEach(ar => {
      const s = sh[ar], ups = p.updates.filter(u => u.area === ar), add = p.adds[ar];
      if (ups.length) {
        const n = lastFilled_(s), now = n > 1 ? s.getRange(2, 1, n - 1, APP_HEAD.length).getValues() : [];
        ups.forEach(u => {
          const was = books[ar][u.i], id = String(was[ID] || '');
          let k = id ? now.findIndex(v => String(v[ID]) === id) : -1;
          if (!id && now[u.i] && [0, 2, 3, 4].every(j => rkSame_(now[u.i][j], was[j]))) k = u.i;
          if (k < 0) { p.notes.fixed--; return p.notes.confirm.push('顧客進捗（' + ar + '）の ' + (was[2] || was[3] + was[4]) + '：取り込みの間に行が動いたので直していません（次の CSV で直ります）'); }
          s.getRange(k + 2, 7, 1, 7).setValues([u.vals]);
        });
      }
      if (add && add.length) s.getRange(lastFilled_(s) + 1, 1, add.length, APP_HEAD.length).setValues(add);
    });
    SpreadsheetApp.flush();
    clearStats_();
    CacheService.getScriptCache().remove('cust'); // アプリの顧客進捗の控え
  } finally {
    lock.releaseLock();
  }
  return p.notes;
}

// 結果のメモ（お客様の名前が入るので、本人だけが見られる「済み」フォルダに置く）
function rkMemo_(notes) {
  const out = ['楽楽販売 CSV の取り込み結果（' + new Date().toLocaleString('ja-JP', { timeZone: TZ }) + '）', ''];
  if (notes.missing.length) return out.concat(['列が見つからないので、何も入れていません：' + notes.missing.join('、'), '楽楽販売の BIGLOBE の顧客一覧の CSV か確かめてください']).join('\n');
  const added = Object.keys(notes.added).map(a => a + ' ' + notes.added[a] + '件');
  out.push('直した：' + notes.fixed + '件', '足した：' + (added.length ? added.join('、') : '0件'));
  if (notes.confirm.length) out.push('', '■ 確認が必要（入れていません）', ...notes.confirm);
  if (notes.bad.length) out.push('', '■ 入らなかった値', ...notes.bad);
  return out.join('\n');
}

// 試し：フォルダのいちばん新しい CSV で、何件直す・足すかだけを出す（シートには書かない・ファイルも移さない）
function rakurakuDryRun() {
  const P = PropertiesService.getScriptProperties(), fid = P.getProperty('RK_FOLDER_ID');
  if (!fid) return Logger.log('楽楽販売CSVのフォルダがありません（rakurakuSetup を実行してください）');
  let last = null;
  const it = DriveApp.getFolderById(fid).getFiles();
  while (it.hasNext()) { const f = it.next(); if (/\.csv$/i.test(f.getName()) && (!last || f.getDateCreated() > last.getDateCreated())) last = f; }
  if (!last) return Logger.log('フォルダに CSV がありません');
  const ss = ss_(), books = {};
  AREAS.forEach(ar => { const s = appSheet_(ar, ss), n = s ? lastFilled_(s) : 0; books[ar] = n > 1 ? s.getRange(2, 1, n - 1, APP_HEAD.length).getValues() : []; });
  const p = rkPlan_(Utilities.parseCsv(last.getBlob().getDataAsString('UTF-8').replace(/^\uFEFF/, '')), books, memberList(ss)), x = p.notes;
  Logger.log('試し（書いていません）「' + last.getName() + '」：直す ' + x.fixed + '件 / 足す ' + JSON.stringify(x.added) + ' / 確認 ' + x.confirm.length + '件 / 入らない値 ' + x.bad.length + '件' + (x.missing.length ? ' / 列がない：' + x.missing.join('、') : ''));
}
