/* calculation.js の自動テスト。実行: node calculation.test.js */
'use strict';
var assert = require('assert');
var WarikanCalc = require('./calculation.js');
var qrcode = require('./qrcode.js');

function sum(people) { return people.reduce(function (a, p) { return a + p.val; }, 0); }
function alloc(input) {
  var r = WarikanCalc.calculateAllocation(input);
  assert.strictEqual(r.ok, true, r.error);
  assert.strictEqual(sum(r.people), input.total, '合計がお会計と一致すること');
  r.people.forEach(function (p) { assert.ok(p.val >= 0, 'マイナスの人がいないこと'); });
  return r;
}

/* 通常計算 */
alloc({ total: 59980, kanji: 1, more: 2, common: 5, less: 1,
        fixed: [{ label: '部長', amount: 10000 }], moreRatio: 1.5, lessRatio: 0.5,
        unit: 100, kanjiMode: 'less' });
alloc({ total: 12345, kanji: 2, more: 0, common: 3, less: 2,
        fixed: [], moreRatio: 1.5, lessRatio: 0.5, unit: 500, kanjiMode: 'more' });

/* 99人 */
var r99 = alloc({ total: 990000, kanji: 1, more: 10, common: 80, less: 8,
                  fixed: [], moreRatio: 2.0, lessRatio: 0.5, unit: 100, kanjiMode: 'less' });
assert.strictEqual(r99.people.length, 99);

/* 固定額が多数（同じ金額でもまとめない） */
var manyFixed = [];
for (var i = 0; i < 40; i++) manyFixed.push({ label: WarikanCalc.fixedLabel(i), amount: 3000 });
var rFixed = alloc({ total: 200000, kanji: 1, more: 0, common: 9, less: 0,
                     fixed: manyFixed, moreRatio: 1.5, lessRatio: 0.5, unit: 100, kanjiMode: 'less' });
assert.strictEqual(rFixed.people.filter(function (p) { return p.type === 'fixed'; }).length, 40);

/* 代替文字列 */
assert.strictEqual(WarikanCalc.fixedLabel(0), 'A');
assert.strictEqual(WarikanCalc.fixedLabel(25), 'Z');
assert.strictEqual(WarikanCalc.fixedLabel(26), 'AA');
assert.strictEqual(WarikanCalc.fixedLabel(27), 'AB');
assert.strictEqual(WarikanCalc.fixedLabel(97), 'CT');

/* QRデータの往復（名前は入らず、同じ固定額も1人ずつ保持） */
var state = { total: 59980, totalPeople: 10, kanji: 1, more: 2, moreRatio: 1.5,
              less: 1, lessRatio: 0.5, unit: 100, kanjiMode: 'less',
              fixedAmounts: [10000, 10000, 1000] };
var hash = WarikanCalc.encodeResultHash(state);
assert.deepStrictEqual(WarikanCalc.decodeResultHash(hash), state);
assert.strictEqual(WarikanCalc.decodeResultHash('#r=broken'), null);
assert.strictEqual(WarikanCalc.decodeResultHash('#r=1.100.200.1.0.15.0.5.100.0.'), null);

/* QRの細かさ: 通常は上限内、固定額が極端に多いと上限超え（=QRを出さない） */
function qrModules(text) {
  var qr = qrcode(0, 'M');
  qr.addData(text);
  qr.make();
  return qr.getModuleCount();
}
assert.ok(qrModules(WarikanCalc.APP_URL + hash) <= WarikanCalc.MAX_QR_MODULES);
var huge = { total: 99999999999, totalPeople: 99, kanji: 1, more: 0, moreRatio: 1.5,
             less: 0, lessRatio: 0.5, unit: 100, kanjiMode: 'less',
             fixedAmounts: [] };
for (var j = 0; j < 98; j++) huge.fixedAmounts.push(999999999);
assert.ok(qrModules(WarikanCalc.APP_URL + WarikanCalc.encodeResultHash(huge)) > WarikanCalc.MAX_QR_MODULES);

/* ランダムな組み合わせでも合計が一致する */
var seed = 42;
function rnd(n) { seed = (seed * 1103515245 + 12345) % 2147483648; return seed % n; }
for (var t = 0; t < 500; t++) {
  var kanji = 1 + rnd(3), more = rnd(5), less = rnd(5), common = rnd(20);
  var fixed = [];
  var fixedCount = rnd(6);
  for (var k = 0; k < fixedCount; k++) fixed.push({ label: 'F' + k, amount: 100 + rnd(20000) });
  var fixedSum = fixed.reduce(function (a, f) { return a + f.amount; }, 0);
  alloc({ total: fixedSum + 1000 + rnd(200000), kanji: kanji, more: more, common: common,
          less: less, fixed: fixed, moreRatio: 1 + rnd(21) / 10, lessRatio: (1 + rnd(10)) / 10,
          unit: [10, 100, 500, 1000][rnd(4)], kanjiMode: rnd(2) ? 'more' : 'less' });
}

console.log('calculation.test.js: all tests passed');
