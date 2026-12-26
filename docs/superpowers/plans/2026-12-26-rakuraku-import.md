# 楽楽販売 CSV の自動反映 実装計画

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** ドライブの「楽楽販売CSV」フォルダに置いた CSV を1時間ごとに読み、顧客進捗（大阪・名古屋・中国）を直し、いないお客様は足す。

**Architecture:** 新しいファイル `gas/Rakuraku.gs`。読む・決める部分（`rkPlan_`、シートもドライブも触らない）と、書く部分（`rkImport`）を分ける。決める部分を jsc のテストで確かめる。

**Tech Stack:** Apps Script（V8）、DriveApp、`Utilities.parseCsv`、テストは Mac の jsc（`tests/rakuraku_test.js`）

**Spec:** `docs/superpowers/specs/2026-12-26-rakuraku-import-design.md`

## Global Constraints
- リポジトリは公開：フォルダ ID・お客様の情報・メンバー名をコードとテストに書かない（テストの名前は「山田」などの作り名）
- フォルダ ID はスクリプト プロパティ `RK_FOLDER_ID`・`RK_DONE_ID`
- 顧客進捗の列は `APP_HEAD`（A〜O）。直すのは G〜M だけ、N メモは触らない
- 選択肢は `ENTRY_STATUS`・`LINE_STATUS`。ないものは入れずにメモへ
- 書くときは `LockService.getScriptLock()`、書いたら `clearStats_()` と `CacheService.getScriptCache().remove('cust')`
- 日付は `dateKey_`（遅い `Utilities.formatDate` を行ごとに使わない）
- `rakurakuSetup` は本人が実行する。Claude は実行しない

## Review Focus
- アプリの行にカナが空（古い行）→ カナで合わないので二重に足される。**申込日＋お客様名（空白なし）でも探す**（Task 1 のテスト「カナがなくても名前で合う」）
- カナの書き方の違い（ひらがな・半角カナ・全角スペース）→ 同じ人として合う（Task 1「書き方が違っても合う」）
- CSV の日付に時刻が付く・`2026/1/5` の形 → 日付として入る。読めない日付は入れずにメモ（Task 1「日付の形」）
- 同じ CSV を2回置いた → 2回目は「直した0件・足した0件」（Task 1「2回目は何も足さない」）
- 先頭に BOM がある・Shift_JIS で出た → 1行目の列名が合わなければ、何も書かずに「列が見つからない」とメモして済みに移す（Task 2「列がない CSV」）

---

### Task 1: 決める部分（rkPlan_）

**Files:**
- Create: `gas/Rakuraku.gs`
- Test: `tests/rakuraku_test.js`（`load('gas/Code.gs'); load('gas/Rakuraku.gs');`、line_test.js と同じ `test`・`eq` の形）

**Interfaces:**
- Produces:
  - `rkNorm_(s) -> string`：NFKC、ひらがな→カタカナ、空白（半角・全角）を消す
  - `rkDate_(s) -> Date|null`：`yyyy/M/d`（後ろに時刻があってもよい）・`yyyy-MM-dd` を日本時間0時の Date に。空は null、読めないときは `undefined`
  - `rkAreaOf_(staff, pref, members) -> area`：メンバーにいて area があればそれ。なければ 愛知・岐阜・三重→名古屋、鳥取・島根・岡山・広島・山口→中国、ほか→大阪（「県」「府」なしやひらがなは `rkNorm_` 後に頭の文字で見る）
  - `rkPlan_(csv, books, members) -> {updates, adds, notes}`
    - `csv`：`Utilities.parseCsv` の結果（1行目が列名）
    - `books`：`{大阪: values[][], 名古屋: ..., 中国: ...}`（各シートの2行目〜、A〜O）
    - `members`：`memberList()` の形
    - `updates`：`{area, i, vals}`（i は books の行番号0始まり、vals は G〜M の7つ）。値が変わる行だけ
    - `adds`：`{area: [A〜O の行]}`（O は `'rk-' + Utilities.getUuid()`、F は `'au光'`）
    - `notes`：`{fixed, added:{area:件数}, confirm:[文], bad:[文], missing:[列名]}`
  - CSV の列名は定数 `RK_COLS`（設計メモの表のとおり。`コキャクセイ(カナ)`・`コキャクメイ(カナ)`・`申込日`・`顧客名（姓）`・`顧客名（名）`・`営業担当者名`・`都道府県`・`エントリーステータス`・`エントリー日`・`ジャンパ工事予定日`・`【回線】契約ステータス`・`【NET】締結年月日`・`【NET】課金開始日`）

- [ ] **Step 1: 失敗するテストを書く**（どれも作りのお客様）
  - 「直す」：アプリに山田タロウ 2026/12/01、CSV でエントリー済み・課金開始日 2026/12/20 → updates 1件、G=エントリー済み、L と M が 2026-12-20
  - 「空欄は消さない」：アプリの H に日付、CSV の H が空 → H はそのまま
  - 「工事完了日が入っていれば変えない」：M=12/18、課金開始日 12/20 → M は 12/18
  - 「選択肢にない」：エントリーステータス「ナゾ」→ G はそのまま、notes.bad に1件
  - 「足す」：メンバー（大阪以外のエリアの作りの人）が担当 → そのエリアに1行、F=au光、O が rk- で始まる
  - 「メンバーでない担当」：都道府県 岡山県→中国、愛知県→名古屋、東京都→大阪、おおさかふ→大阪
  - 「同じ人が2人」：CSV に同じカナ＋申込日が2行 → 触らず足さず、notes.confirm に1件
  - 「カナがなくても名前で合う」：アプリのカナが空、お客様名「山田 太郎」、CSV 姓 山田・名 太郎 → 足さずに直す
  - 「書き方が違っても合う」：アプリ「やまだ」「ﾀﾛｳ」、CSV「ヤマダ」「タロウ」→ 直す
  - 「日付の形」：`2026/1/5`・`2026/01/05 10:30` → 2026-01-05。`あした` → 入れずに bad
  - 「2回目は何も足さない」：rkPlan_ の adds を books に入れてもう一度 → updates 0・adds 0
  - 「列がない」：1行目に申込日がない → missing に列名、updates・adds なし
- [ ] **Step 2: 動かして失敗を確かめる**
  Run: `/System/Library/Frameworks/JavaScriptCore.framework/Versions/A/Helpers/jsc tests/rakuraku_test.js`
  Expected: `rkPlan_` がないので NG
- [ ] **Step 3: `gas/Rakuraku.gs` に上の関数を書く**。照らし合わせは books 全部から `カナ姓+カナ名+申込日` と `名前(空白なし)+申込日` の2つの表を作り、CSV 側も同じ2つで引く。片方でも2人以上なら confirm
- [ ] **Step 4: 動かして全部 OK を確かめる**（同じ Run。Expected: `OK（12個）` 以上）。`tests/line_test.js` と `tests/doget_test.js` も OK のまま
- [ ] **Step 5: コミット**（`git add gas/Rakuraku.gs tests/rakuraku_test.js`）

### Task 2: 書く部分（rkImport・rakurakuSetup）

**Files:**
- Modify: `gas/Rakuraku.gs`
- Test: `tests/rakuraku_test.js`（DriveApp・ScriptApp のにせもの：フォルダ、`getFilesByType`/`getFiles`、`getBlob().getDataAsString('UTF-8')`、`moveTo`、`createFile`）

**Interfaces:**
- Consumes: `rkPlan_`、`appSheet_`、`memberList`、`clearStats_`
- Produces:
  - `rkImport()`：自動実行の入口。`RK_FOLDER_ID` がなければ何もしない。フォルダの `.csv` を古い順に1つずつ：中身を UTF-8 で読み、先頭の BOM を消し、`Utilities.parseCsv`、ロックの中で3つのシートを読む → `rkPlan_` → updates はシートごとに G2:M の塊を1回で書く、adds は `lastFilled_ + 1` から1回で書く → `clearStats_()`・`'cust'` の控えを消す → ファイルを済みに移す → 済みに `結果_<元の名前>.txt` を作る
  - 1つの CSV で失敗しても、そのファイルは残して次へ（メモに理由。次の時間にもう一度読む）
  - `rakurakuSetup()`：マイドライブに「楽楽販売CSV」とその中に「済み」を作り（あればそれを使う）、ID をプロパティに。`rkImport` の1時間ごとの自動実行を、まだなければ1つだけ作る。最後にフォルダの URL を Logger に出す
  - `rkMemo_(notes) -> string`：結果のメモの文（直した件数、エリアごとの足した件数、確認が必要、入らなかった値、見つからない列）

- [ ] **Step 1: 失敗するテストを書く**
  - 「読んで直して移す」：CSV 1つ → シートの値が変わる、ファイルが済みに、結果メモが1つ
  - 「列がない CSV」：書かずに済みへ移し、メモに「列が見つからない」
  - 「自動実行は1つだけ」：`rakurakuSetup` を2回 → トリガー1つ、フォルダも1組
  - 「フォルダがないと何もしない」
- [ ] **Step 2: 動かして失敗を確かめる**（同じ Run）
- [ ] **Step 3: `rkImport`・`rakurakuSetup`・`rkMemo_` を書く**
- [ ] **Step 4: 動かして全部 OK**（3つのテスト全部）。`osascript -l JavaScript` の `new Function` で4つの .gs の文の誤りもなし
- [ ] **Step 5: コミット**

### Task 3: 本物の CSV で数だけ確かめる

**Files:** なし（スクラッチパッドの使い捨てスクリプト）

- [ ] **Step 1:** jsc で本物の CSV を `rkPlan_` に通す（books は空、members は今のメンバー）。出すのは件数だけ：足す件数のエリアごと、confirm の件数、bad の件数、missing。お客様の名前は出さない
  Expected: missing なし、足す合計＋confirm の行数 = 138、confirm は 4行（2組）
- [ ] **Step 2:** おかしければ Task 1 に戻る

### Task 4: 公開と反映（本人の返事のあと）

- [ ] **Step 1:** 本人の OK のあと、ブラウザで GitHub の新しい枝に上げて PR → 本人の OK でマージ
- [ ] **Step 2:** Apps Script の編集画面を読み込み直し、今の中身と main を照らし合わせてから Rakuraku.gs を足す → デプロイを管理 → 編集 → 新バージョン（本人の OK のあと）
- [ ] **Step 3:** 本人に `rakurakuSetup` を実行してもらう（Google の許可の画面）
- [ ] **Step 4:** 本人が CSV を1つ置き、`rkImport` を手で1回動かして結果のメモを本人と見る
- [ ] **Step 5:** iCloud の写しを main とそろえ、共有ノートと設置手順を直す
