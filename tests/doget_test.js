// 前のカウンター画面をやめたことの確認。動かし方は jsc tests/doget_test.js
var ContentService = { createTextOutput: t => ({ text: t }) };
load('gas/Code.gs');
const out = doGet();
if (!out.text.includes('https://lienfort0529-design.github.io/tsushin-app/')) { print('NG'); quit(1); }
if (/HtmlService\./.test(read('gas/Code.gs') + read('gas/Visit.gs'))) { print('NG：HtmlService が残っている'); quit(1); }
print('OK');
