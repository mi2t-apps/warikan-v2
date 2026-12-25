/* 割り勘電卓 calculation.js
   純粋な配分・丸め計算と、結果QRデータの変換だけを置く（DOMに触らない）。
   Nodeから require して自動テストできる（calculation.test.js 参照）。 */
var WarikanCalc = (function () {
  'use strict';

  /* QRが細かくなりすぎて読み取りにくくなる上限。
     73モジュール = QRバージョン14。これを超えたらQRを出さない。 */
  var MAX_QR_MODULES = 73;
  var APP_URL = 'https://mi2t-apps.github.io/warikan-v2/';

  function roundFloor(val, unit) { return Math.floor(val / unit) * unit; }
  function roundCeil(val, unit) { return Math.ceil(val / unit) * unit; }

  /* diff円を対象者へできるだけ均等に配る（引くときは0円未満にしない）。 */
  function distributeDiff(arr, indices, diff) {
    if (diff === 0 || indices.length === 0) return;
    if (diff > 0) {
      var q = Math.floor(diff / indices.length);
      var r = diff - q * indices.length;
      indices.forEach(function (idx, k) {
        arr[idx].val = (arr[idx].val || 0) + q + (k < r ? 1 : 0);
      });
      return;
    }
    var excess = -diff;
    while (excess > 0) {
      var active = indices.filter(function (idx) { return (arr[idx].val || 0) > 0; });
      if (active.length === 0) break;
      active.sort(function (a, b) { return arr[b].val - arr[a].val; });
      var share = Math.ceil(excess / active.length);
      var progressed = false;
      for (var k = 0; k < active.length && excess > 0; k++) {
        var take = Math.min(arr[active[k]].val, share, excess);
        if (take > 0) {
          arr[active[k]].val -= take;
          excess -= take;
          progressed = true;
        }
      }
      if (!progressed) break;
    }
  }

  /* 配分計算。入力は数値と固定額リストだけ。結果かエラーメッセージを返す。
     input: { total, kanji, more, common, less,
              fixed: [{ label, amount }], moreRatio, lessRatio,
              unit, kanjiMode: 'less'|'more' } */
  function calculateAllocation(input) {
    var total = input.total;
    var fixed = input.fixed || [];
    var fixedSum = fixed.reduce(function (a, r) { return a + r.amount; }, 0);
    var people = [];
    var i;
    for (i = 0; i < input.kanji; i++) people.push({ role: '幹事', type: 'kanji', val: 0 });
    for (i = 0; i < input.more; i++) people.push({ role: '多め', type: 'more', val: 0 });
    for (i = 0; i < input.common; i++) people.push({ role: '標準', type: 'common', val: 0 });
    for (i = 0; i < input.less; i++) people.push({ role: '少なめ', type: 'less', val: 0 });
    fixed.forEach(function (r) {
      people.push({ role: r.label || '固定', type: 'fixed', val: r.amount });
    });

    var calcMembers = people.filter(function (p) { return p.type !== 'fixed'; });
    var currentTotal = total - fixedSum;
    var notes = [];

    if (calcMembers.length === 0) {
      if (currentTotal !== 0) {
        return { ok: false, error: 'のこり' + currentTotal.toLocaleString() + '円を分ける人がいません。人数か固定額を見直してください' };
      }
    } else {
      if (currentTotal <= 0) {
        return { ok: false, error: '固定額だけでお会計に達しています。人数か固定額を見直してください' };
      }

      calcMembers.forEach(function (p) {
        if (p.type === 'more') p.w = input.moreRatio;
        else if (p.type === 'less') p.w = input.lessRatio;
        else p.w = 1;
      });

      var sumW = calcMembers.reduce(function (a, b) { return a + b.w; }, 0);
      var base = sumW > 0 ? currentTotal / sumW : 0;
      var kanjiMembers = calcMembers.filter(function (p) { return p.type === 'kanji'; });
      var others = calcMembers.filter(function (p) { return p.type !== 'kanji'; });
      var roundingMembers = kanjiMembers.length > 0 ? others : calcMembers;

      /* 丸め単位が大きすぎて合計が合わない／誰かが0円やマイナスになる場合は、
         単位を1段ずつ細かくして配分し直す。最後は必ず合計ぴったりに調整する。 */
      var unitOptions = [1000, 500, 100, 10].filter(function (u) { return u <= input.unit; });
      var effectiveUnit = 10;
      for (i = 0; i < unitOptions.length; i++) {
        var u = unitOptions[i];
        var feasible;
        if (input.kanjiMode === 'less') {
          var ceilSum = roundingMembers.reduce(function (a, p) { return a + roundCeil(base * p.w, u); }, 0);
          feasible = ceilSum <= currentTotal;
        } else {
          feasible = roundingMembers.every(function (p) {
            return base * p.w < 1 || roundFloor(base * p.w, u) > 0;
          });
        }
        if (feasible || u === 10) { effectiveUnit = u; break; }
      }

      if (effectiveUnit < input.unit) {
        notes.push('選んだ丸め単位（' + input.unit.toLocaleString() + '円ごと）では合計が合わないため、' +
          effectiveUnit.toLocaleString() + '円ごとに細かくして計算しました。');
      }
      var roundFunc = (input.kanjiMode === 'more')
        ? function (v) { return roundFloor(v, effectiveUnit); }
        : function (v) { return roundCeil(v, effectiveUnit); };
      roundingMembers.forEach(function (p) {
        p.val = Math.max(0, roundFunc(base * p.w));
      });

      if (kanjiMembers.length > 0) {
        var sumOthers = others.reduce(function (a, p) { return a + p.val; }, 0);
        if (sumOthers > currentTotal) {
          var otherIndices = [];
          people.forEach(function (p, idx) { if (p.type !== 'kanji' && p.type !== 'fixed') otherIndices.push(idx); });
          distributeDiff(people, otherIndices, currentTotal - sumOthers);
          sumOthers = others.reduce(function (a, p) { return a + p.val; }, 0);
        }
        var kanjiShare = Math.max(0, currentTotal - sumOthers);
        var kanjiBase = Math.floor(kanjiShare / kanjiMembers.length);
        var kanjiRest = kanjiShare - kanjiBase * kanjiMembers.length;
        kanjiMembers.forEach(function (p, idx) {
          p.val = kanjiBase + (idx < kanjiRest ? 1 : 0);
        });
      } else {
        var sumNow = calcMembers.reduce(function (a, p) { return a + p.val; }, 0);
        var diff = currentTotal - sumNow;
        if (diff !== 0) {
          var targets = [];
          people.forEach(function (p, idx) { if (p.type !== 'fixed') targets.push(idx); });
          distributeDiff(people, targets, diff);
        }
      }
    }

    /* 最終確認: 合計が必ずお会計と一致し、誰もマイナスにならないこと */
    var finalSum = people.reduce(function (a, b) { return a + (b.val || 0); }, 0);
    if (finalSum !== total) {
      var adjustTargets = [];
      people.forEach(function (p, idx) { if (p.type !== 'fixed') adjustTargets.push(idx); });
      distributeDiff(people, adjustTargets, total - finalSum);
      finalSum = people.reduce(function (a, b) { return a + (b.val || 0); }, 0);
      if (finalSum !== total) {
        return { ok: false, error: '合計が合うように計算できませんでした。金額や人数を見直してください' };
      }
    }

    /* 少なめの人が幹事より多くなった場合は、その理由を結果に表示する（配分自体は変えない）。 */
    var kanjiVals = people.filter(function (p) { return p.type === 'kanji'; }).map(function (p) { return p.val; });
    var lessVals = people.filter(function (p) { return p.type === 'less'; }).map(function (p) { return p.val; });
    if (kanjiVals.length > 0 && lessVals.length > 0 &&
        Math.max.apply(null, lessVals) > Math.min.apply(null, kanjiVals)) {
      var reason;
      if (input.kanjiMode === 'less') {
        reason = '丸め単位（' + input.unit.toLocaleString() + '円ごと）で少なめの人の金額を切り上げたため、' +
          '端数を調整する幹事の分が小さくなりました';
      } else if (kanjiVals.length > 1) {
        reason = '端数を複数の幹事で分けて調整したため、幹事1人あたりの分が小さくなりました';
      } else {
        reason = '端数を幹事側で調整したため、幹事の分が小さくなりました';
      }
      if (Math.min.apply(null, kanjiVals) === 0) reason += '（幹事は0円になっています）';
      notes.push('少なめの人が幹事より多くなっています。' + reason + '。');
    }

    return { ok: true, people: people, notes: notes, finalSum: finalSum };
  }

  /* 固定額の人の代替文字列: 0→A, 25→Z, 26→AA, 27→AB … */
  function fixedLabel(index) {
    var n = index + 1;
    var label = '';
    while (n > 0) {
      var rem = (n - 1) % 26;
      label = String.fromCharCode(65 + rem) + label;
      n = Math.floor((n - 1) / 26);
    }
    return label;
  }

  /* 結果再現データをURLの#以降へ入れる形式（名前は入れない）。
     #r=1.合計.全体.幹事.多め.多め比率×10.少なめ.少なめ比率×10.丸め単位.幹事モード(0=少なめ,1=多め).固定額,固定額,… */
  function encodeResultHash(state) {
    var fixedPart = (state.fixedAmounts || []).join(',');
    return '#r=1.' + [
      state.total, state.totalPeople, state.kanji,
      state.more, Math.round(state.moreRatio * 10),
      state.less, Math.round(state.lessRatio * 10),
      state.unit, state.kanjiMode === 'more' ? 1 : 0
    ].join('.') + '.' + fixedPart;
  }

  function decodeResultHash(hash) {
    if (typeof hash !== 'string' || hash.indexOf('#r=') !== 0) return null;
    var parts = hash.slice(3).split('.');
    if (parts.length !== 11 || parts[0] !== '1') return null;
    var nums = [];
    for (var i = 1; i <= 9; i++) {
      if (!/^[0-9]+$/.test(parts[i])) return null;
      nums.push(parseInt(parts[i], 10));
    }
    var total = nums[0], totalPeople = nums[1], kanji = nums[2];
    var more = nums[3], moreRatio10 = nums[4];
    var less = nums[5], lessRatio10 = nums[6];
    var unit = nums[7], mode = nums[8];
    if (total < 1 || total > 99999999999) return null;
    if (totalPeople < 1 || totalPeople > 99) return null;
    if (kanji < 1 || kanji > 99) return null;
    if (more > 99 || less > 99) return null;
    if (moreRatio10 < 10 || moreRatio10 > 30) return null;
    if (lessRatio10 < 1 || lessRatio10 > 10) return null;
    if ([10, 100, 500, 1000].indexOf(unit) < 0) return null;
    if (mode !== 0 && mode !== 1) return null;
    var fixedAmounts = [];
    if (parts[10] !== '') {
      var fixedParts = parts[10].split(',');
      if (fixedParts.length > 98) return null;
      for (var j = 0; j < fixedParts.length; j++) {
        if (!/^[0-9]{1,11}$/.test(fixedParts[j])) return null;
        var amount = parseInt(fixedParts[j], 10);
        if (amount < 1) return null;
        fixedAmounts.push(amount);
      }
    }
    if (kanji + more + less + fixedAmounts.length > totalPeople) return null;
    var fixedSum = fixedAmounts.reduce(function (a, b) { return a + b; }, 0);
    if (fixedSum > total) return null;
    return {
      total: total, totalPeople: totalPeople, kanji: kanji,
      more: more, moreRatio: moreRatio10 / 10,
      less: less, lessRatio: lessRatio10 / 10,
      unit: unit, kanjiMode: mode === 1 ? 'more' : 'less',
      fixedAmounts: fixedAmounts
    };
  }

  /* 合計が小さいために丸め単位が自動で10円ごとへ寄っただけか。
     この場合はユーザーが選んだわけではないので、詳しい入力とはみなさない。 */
  function isAutoForcedUnit(total, unit) {
    return unit === 10 && total < 100;
  }

  /* 計算条件から「詳しい機能を使ったか」を判定する（QRには開閉状態を入れない）。
     幹事1人・多め0人・多め比率×1.5・固定額なし・丸め100円ごと・幹事が少なめ が初期値。
     多め0人でも比率だけ変えていれば使ったことになる。
     丸め単位は、合計が小さくて自動で寄っただけなら使ったことにならない。 */
  function usesDetail(state) {
    if (!state) return false;
    if (state.kanji !== 1) return true;
    if (state.more > 0) return true;
    if (Math.abs(state.moreRatio - 1.5) > 0.001) return true;
    if (state.fixedAmounts && state.fixedAmounts.length > 0) return true;
    if (state.kanjiMode !== 'less') return true;
    if (state.unit !== 100 && !isAutoForcedUnit(state.total, state.unit)) return true;
    return false;
  }

  return {
    APP_URL: APP_URL,
    MAX_QR_MODULES: MAX_QR_MODULES,
    calculateAllocation: calculateAllocation,
    fixedLabel: fixedLabel,
    encodeResultHash: encodeResultHash,
    decodeResultHash: decodeResultHash,
    isAutoForcedUnit: isAutoForcedUnit,
    usesDetail: usesDetail
  };
})();

if (typeof module !== 'undefined' && module.exports) {
  module.exports = WarikanCalc;
}
