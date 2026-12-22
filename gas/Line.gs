// LINE通知（2026-12-22〜）：獲得したときと工事日を、担当者へのメンション付きで LINE グループに送る
// スクリプト プロパティ（値はコードにもリポジトリにも書かない）：
//   LINE_TOKEN    チャネルアクセストークン（長期）
//   LINE_HOOK_KEY LINE から届く URL に付ける鍵（Webhook URL＝ウェブアプリの URL ＋ ?line=この鍵）。Apps Script では LINE の署名を確かめられないため
//   LINE_GROUP_ID 送り先のグループ（グループで「ここに通知」と送ると入る。変えるときは消してから送り直す）
//   LINE_OFF      何か入れると通知を止める
const LINE_SHEET = 'LINE名簿', LINE_HEAD = ['名前', 'ユーザーID', '登録日時'];
const LINE_MAX_MENTION = 20, LINE_MAX_MSG = 5; // LINE の決まり：メンションは1つのメッセージに20個まで、1回に送れるメッセージは5つまで

const lineProp_ = k => PropertiesService.getScriptProperties().getProperty(k) || '';
const lineReady_ = () => !!(lineProp_('LINE_TOKEN') && lineProp_('LINE_GROUP_ID') && !lineProp_('LINE_OFF'));

// ===== 手動で実行するもの =====

// 工事日の通知を毎日 18時ごろ（明日の分）と 7時ごろ（今日の分）に動かす。何度実行しても二重にならない
function lineTriggers() {
  const fns = { lineTomorrow: 18, lineToday: 7 };
  ScriptApp.getProjectTriggers().filter(t => fns[t.getHandlerFunction()]).forEach(t => ScriptApp.deleteTrigger(t));
  Object.keys(fns).forEach(f => ScriptApp.newTrigger(f).timeBased().everyDays(1).atHour(fns[f]).nearMinute(0).inTimezone(TZ).create());
}

// 送らずに、明日と今日の工事の文をログに出す
function linePreview() {
  [1, 0].forEach(d => Logger.log(JSON.stringify(lineMsgs_(lineJumper_(d), {}).map(m => m.text))));
}

// ===== 獲得 =====

// addRecords・undoLast・visitPush から（ロックを外した後）。rows は活動ログの行。undo なら取り消した行。送れなくても記録・取り消しは成功のまま
// ss・log（記録・取り消しをした後の活動ログの行）は、呼ぶ側で読んであれば渡す。シートを開く・読むのは1回ごとに遅いため
function lineWon_(rows, undo, ss, log) {
  const t0 = Date.now();
  try {
    const today = dateKey_(new Date()), won = rows.filter(r => r[3] === '獲得' && dateKey_(r[1]) === today);
    if (!won.length || !lineReady_()) return;
    ss = ss || ss_(); log = log || todayRows_(ss.getSheetByName(LOG_SHEET)).rows;
    const total = {};
    log.forEach(r => { if (r[3] === '獲得' && dateKey_(r[1]) === today) total[r[2]] = (total[r[2]] || 0) + 1; });
    // 同じ人が何件かあるときは、後ろから数えて「今日◯件目」にする
    const items = won.slice().reverse().map(r => ({ area: r[6], name: r[2], text: undo
      ? '　' + (r[5] || '獲得') + 'を1件取り消しました。今日' + (total[r[2]] || 0) + '件'
      : (r[5] ? '　' + r[5] : '') + '　今日' + total[r[2]]-- + '件目' })).reverse();
    const blocks = AREAS.concat('').map(a => ({ a: a && '｜' + a, items: items.filter(x => x.area === a) })).filter(b => b.items.length)
      .map((b, i) => ({ head: (i ? '\n' : '') + (undo ? '↩️【獲得の取り消し' + b.a + '】' : '🎉【獲得' + b.a + '】🎉'), items: b.items, join: i > 0 }));
    let board = [];
    try { board = lineBoard_(won, ss, log); } catch (e) { console.error('LINE通知（目標の一覧）：' + e.message); } // 一覧が作れなくても獲得は知らせる
    const t1 = Date.now();
    lineSend_(blocks.concat(board), ss);
    console.log('LINE通知：準備 ' + (t1 - t0) + 'ms、送信 ' + (Date.now() - t1) + 'ms');
  } catch (e) {
    console.error('LINE通知（獲得）：' + e.message);
  }
}

// 今日の目標まであと何件か（住宅設備のアポ速報と同じ形）。won の人と同じエリアで、今日の目標か記録がある人だけ
function lineBoard_(won, ss, log) {
  const area = {}, etc = 'その他', mem = memberList(ss);
  mem.forEach(m => { area[m.name] = m.area; });
  won.forEach(r => { area[r[2]] = area[r[2]] || r[6]; }); // メンバーのエリアが空なら、記録のエリア
  const of = n => area[n] || etc, mine = won.map(r => of(r[2]));
  const rows = todayBoard(ss, mem.filter(m => m.active).map(m => m.name), log).rows.map(x => ({ name: x.name, won: x.won, goal: (x.goal || {}).won || 0, on: x.visit > 0 })).filter(x => x.goal > 0 || x.on)
    .sort((a, b) => b.won - a.won || (b.goal > 0) - (a.goal > 0));
  const line = (label, n, g) => label + '　' + (!g ? '目標なし（' + n + '件）' : (n >= g ? '達成🎉（' : 'あと' + (g - n) + '件（') + n + '／' + g + '）');
  return AREAS.concat(etc).filter(a => mine.includes(a)).map(a => ({ a: a, list: rows.filter(x => of(x.name) === a) })).filter(b => b.list.length)
    .map((b, i) => ({ join: true, items: [], head: (i ? '' : '\n【今日の目標まで】') + '\n■ ' + b.a + '\n' + b.list.map(x => line(x.name, x.won, x.goal)).join('\n') +
      '\n' + line(b.a + '計', b.list.reduce((n, x) => n + x.won, 0), b.list.reduce((n, x) => n + x.goal, 0)) }));
}

// ===== 工事日 =====

function lineTomorrow() { lineJumperSend_(1); }
function lineToday() { lineJumperSend_(0); }

// 送れなかったときはエラーのままにする（自動実行の失敗として記録に残る）
function lineJumperSend_(plus) {
  if (!lineReady_()) return;
  // 同じ日に2回は送らない（通数の節約）
  const k = 'LINE_SENT_' + (plus ? 'TOMORROW' : 'TODAY'), today = dateKey_(new Date());
  if (lineProp_(k) === today) return;
  const blocks = lineJumper_(plus);
  if (!blocks.length) return;
  lineSend_(blocks);
  PropertiesService.getScriptProperties().setProperty(k, today);
}

// plus 日後がジャンパ工事予定日のお客様（キャンセル系・申込取消・工事完了は除く）。お客様名は名字のカナだけ
function lineJumper_(plus) {
  const d = new Date(Date.now() + plus * 86400000), key = dateKey_(d), [y, m, day] = key.split('-').map(Number);
  const list = custList().filter(c => c.jumper === key && !CANCEL_ENTRY.includes(c.entry) && c.line !== '申込取消' && !c.done);
  const title = '🔧【' + (plus ? '明日' : '今日') + 'の工事】' + m + '/' + day + '（' + '日月火水木金土'[new Date(Date.UTC(y, m - 1, day)).getUTCDay()] + '）';
  return AREAS.map(a => ({ a: a, items: list.filter(c => c.area === a).map(c => ({ name: c.staff, text: '　' + (c.sei ? c.sei + '様' : 'お客様') + (c.product ? '（' + c.product + '）' : '') })) }))
    .filter(b => b.items.length).map((b, i) => ({ head: (i ? '' : title + '\n') + '\n■ ' + b.a, items: b.items, join: i > 0 }));
}

// ===== 送る =====

// blocks: [{head, items: [{name, text}], join}] を LINE のメッセージにする。join なら前のメッセージに続ける
// ids（名前→ユーザーID）にいる人はメンション、いない人は名前だけ
function lineMsgs_(blocks, ids) {
  const safe = s => String(s).replace(/\{/g, '｛').replace(/\}/g, '｝'); // { } は LINE の置きかえの印なので全角にする
  const out = [];
  let cur = null, cnt = 0;
  const open = () => { cur = { type: 'textV2', text: '' }; cnt = 0; out.push(cur); };
  const add = s => { cur.text += (cur.text ? '\n' : '') + s; };
  blocks.forEach(b => {
    if (!cur || !b.join || cur.text.length + b.head.length > 4800) open(); // 文は5000字まで
    add(safe(b.head));
    b.items.forEach(it => {
      if (cnt >= LINE_MAX_MENTION || cur.text.length > 4000) open();
      const id = ids[it.name];
      if (!id) return add(safe(it.name + it.text));
      const k = 'm' + cnt++;
      (cur.substitution = cur.substitution || {})[k] = { type: 'mention', mentionee: { type: 'user', userId: id } };
      add('{' + k + '}' + safe(it.text));
    });
  });
  return out;
}

function lineSend_(blocks, ss) {
  const ids = {}, to = lineProp_('LINE_GROUP_ID');
  lineRows_(ss).forEach(r => ids[r[0]] = r[1]);
  const all = lineMsgs_(blocks, ids);
  for (let i = 0; i < all.length; i += LINE_MAX_MSG) {
    const part = all.slice(i, i + LINE_MAX_MSG);
    let c = lineCall_('push', { to: to, messages: part });
    // グループを抜けた人がいるとメンションが断られるので、名前だけにして送り直す
    if (c === 400 && part.some(m => m.substitution)) {
      const names = {};
      Object.keys(ids).forEach(n => names[ids[n]] = n);
      c = lineCall_('push', { to: to, messages: part.map(m => ({ type: 'textV2', text: m.text.replace(/\{(m\d+)\}/g, (x, k) => names[m.substitution[k].mentionee.userId]) })) });
    }
    if (c >= 300) throw new Error('LINE に送れません（' + c + (c === 429 ? '：今月の通数の上限か、送りすぎ' : '') + '）');
  }
}

function lineCall_(kind, body) {
  return UrlFetchApp.fetch('https://api.line.me/v2/bot/message/' + kind, {
    method: 'post', contentType: 'application/json', muteHttpExceptions: true,
    headers: { Authorization: 'Bearer ' + lineProp_('LINE_TOKEN') }, payload: JSON.stringify(body),
  }).getResponseCode();
}

// ===== LINE から届くもの（doPost から）。「ここに通知」と「登録 名前」だけ見て、ほかの発言は保存しない =====

function lineHook_(e) {
  try {
    const key = lineProp_('LINE_HOOK_KEY');
    if (key && e.parameter.line === key) (JSON.parse(e.postData.contents).events || []).forEach(lineEvent_);
  } catch (err) {
    console.error('LINE の受け取り：' + err.message);
  }
  return ContentService.createTextOutput('ok');
}

function lineEvent_(ev) {
  const s = ev.source || {};
  if (ev.type !== 'message' || !ev.message || ev.message.type !== 'text' || s.type !== 'group') return;
  const text = String(ev.message.text).trim(), group = lineProp_('LINE_GROUP_ID'), m = text.match(/^登録[\s:：]+(.+)$/);
  let say = '';
  if (text === 'ここに通知' && !group) {
    PropertiesService.getScriptProperties().setProperty('LINE_GROUP_ID', s.groupId);
    say = 'このグループに通知します。\nメンションを付けるため、1人ずつ「登録 名前」と送ってください（例：登録 山田太郎）。名前はアプリと同じものです。';
  } else if (m && s.groupId === group && s.userId) {
    say = lineRegister_(m[1], s.userId);
  }
  if (say) lineCall_('reply', { replyToken: ev.replyToken, messages: [{ type: 'text', text: say }] });
}

// 名簿に入れて、返事の文を返す。1人1行。ほかの人が登録済みの名前は変えない
function lineRegister_(input, userId) {
  const flat = x => String(x).replace(/\s/g, ''), name = getConfig().names.find(x => flat(x) === flat(input));
  if (!name) return '「' + input + '」はアプリのメンバーにありません。アプリと同じ名前で送ってください。';
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    const rows = lineRows_(), sh = lineSheet_(), used = rows.find(r => r[0] === name);
    if (used && used[1] !== userId) return name + 'さんは、ほかのLINEで登録済みです。変えるときは管理者に伝えてください。';
    const i = rows.findIndex(r => r[1] === userId);
    sh.getRange(i >= 0 ? i + 2 : rows.length + 2, 1, 1, 3).setValues([[name, userId, new Date()]]);
    return name + 'さんを登録しました。';
  } finally {
    lock.releaseLock();
  }
}

function lineSheet_() {
  const ss = ss_();
  let sh = ss.getSheetByName(LINE_SHEET);
  if (!sh) {
    sh = ss.insertSheet(LINE_SHEET);
    sh.getRange(1, 1, 1, LINE_HEAD.length).setValues([LINE_HEAD]).setFontWeight('bold').setBackground('#e8eaed');
    sh.setFrozenRows(1);
  }
  return sh;
}

// 名簿の行 [名前, ユーザーID]（上から順。空の行もそのまま）
function lineRows_(ss) {
  const sh = (ss || ss_()).getSheetByName(LINE_SHEET), n = sh ? sh.getLastRow() : 0;
  return n < 2 ? [] : sh.getRange(2, 1, n - 1, 2).getValues().map(r => [String(r[0]).trim(), String(r[1]).trim()]);
}
