/* 割り勘電卓 app.js — 入力・画面操作・QR・表示。計算は calculation.js（WarikanCalc）。 */
var NAME_EXAMPLES = ['例：部長', '例：課長', '例：新人さん', '名前（任意）'];
var AMOUNT_EXAMPLES = ['10,000', '5,000', '1,000', '3,000'];

var MAX_AMOUNT_DIGITS = 11;
var MAX_TOTAL_PEOPLE = 99;
var preferredUnit = 100;
/* ページ内の版。assets/version.json と同じ値にそろえて、公開のたびに両方上げる。 */
var APP_VERSION = '2026.12.25.2';
/* 詳しい部分が開いているか。初期値は閉じたシンプル画面。 */
var detailOpen = false;

function normalizeDigits(value) {
  return String(value == null ? '' : value)
    .replace(/[０-９]/g, function (c) { return String.fromCharCode(c.charCodeAt(0) - 0xFEE0); })
    .replace(/，/g, ',');
}

function cleanupNumber(value) {
  var cleaned = normalizeDigits(value).replace(/,/g, '');
  if (!/^[0-9]*$/.test(cleaned)) return 0;
  return parseInt(cleaned, 10) || 0;
}

function getInt(id) {
  var v = parseInt(document.getElementById(id).value, 10);
  return isNaN(v) || v < 0 ? 0 : v;
}

function formatNumber(input) {
  var digits = normalizeDigits(input.value).replace(/,/g, '');
  if (digits === '') { input.value = ''; return; }
  var caretDigits = null;
  try {
    if (typeof input.selectionStart === 'number') {
      caretDigits = normalizeDigits(input.value.slice(0, input.selectionStart)).replace(/[^0-9]/g, '').length;
    }
  } catch (e) { caretDigits = null; }
  input.value = (parseInt(digits, 10) || 0).toLocaleString('ja-JP');
  if (caretDigits !== null && document.activeElement === input) {
    var pos = 0, seen = 0;
    while (pos < input.value.length && seen < caretDigits) {
      if (/[0-9]/.test(input.value.charAt(pos))) seen++;
      pos++;
    }
    try { input.setSelectionRange(pos, pos); } catch (e) {}
  }
}

function showInputNotice(message) {
  var box = document.getElementById('errorBox');
  box.textContent = message;
  box.classList.add('show');
  if (typeof showToast === 'function') showToast(message);
}

function hideResults() {
  var results = document.getElementById('results');
  if (results) results.style.display = 'none';
  setPromoVisible(false);
}

/* 金額欄: 数字とカンマだけ。マイナス・小数は入力も貼り付けも受け付けず、
   勝手に別の金額へ変えない（貼り付けはまるごと拒否する）。 */
function proposedValue(input, inserted) {
  var start = typeof input.selectionStart === 'number' ? input.selectionStart : input.value.length;
  var end = typeof input.selectionEnd === 'number' ? input.selectionEnd : input.value.length;
  return input.value.slice(0, start) + inserted + input.value.slice(end);
}

function attachAmountGuard(input, onChange) {
  input.dataset.prev = input.value || '';
  function reject() {
    showInputNotice('金額には数字だけ入力してください（マイナスや小数は使えません）');
  }
  function rejectTooLong() {
    showInputNotice('金額は' + MAX_AMOUNT_DIGITS + '桁まで入力できます');
  }
  input.addEventListener('beforeinput', function (e) {
    if (e.data == null) return;
    var text = normalizeDigits(e.data);
    if (!/^[0-9,]+$/.test(text)) { e.preventDefault(); reject(); return; }
    var digits = normalizeDigits(proposedValue(input, text)).replace(/[^0-9]/g, '').length;
    if (digits > MAX_AMOUNT_DIGITS) { e.preventDefault(); rejectTooLong(); }
  });
  input.addEventListener('paste', function (e) {
    var text = (e.clipboardData || window.clipboardData).getData('text');
    var normalized = normalizeDigits(text).trim();
    if (!/^[0-9,]+$/.test(normalized)) { e.preventDefault(); reject(); return; }
    var digits = normalizeDigits(proposedValue(input, normalized)).replace(/[^0-9]/g, '').length;
    if (digits > MAX_AMOUNT_DIGITS) { e.preventDefault(); rejectTooLong(); }
  });
  input.addEventListener('input', function () {
    var normalized = normalizeDigits(input.value);
    if (!/^[0-9,]*$/.test(normalized)) {
      input.value = input.dataset.prev || '';
      reject();
      return;
    }
    if (normalized.replace(/[^0-9]/g, '').length > MAX_AMOUNT_DIGITS) {
      input.value = input.dataset.prev || '';
      rejectTooLong();
      return;
    }
    input.value = normalized;
    formatNumber(input);
    input.dataset.prev = input.value;
    clearError();
    hideResults();
    if (onChange) onChange();
  });
}

/* 人数欄: 数字だけ（マイナス・小数・指数表記は不可）。上限超過は黙って丸めず、そのまま表示して知らせる。 */
function othersSum() {
  return getInt('kanji') + getInt('more') + getInt('less') + getFixedRows().length;
}

/* proposed（文字列）が人数として入力できるか判定する。矛盾する人数は入力させない。 */
function validatePeopleValue(id, proposed) {
  if (proposed === '') {
    if (id === 'kanji') return { ok: false, message: '幹事は1人以上必要です（丸め調整枠です）' };
    return { ok: true };
  }
  if (!/^[0-9]+$/.test(proposed)) return { ok: false, message: '人数には数字だけ入力してください' };
  var num = parseInt(proposed, 10);
  var others = othersSum();
  if (id === 'totalPeople') {
    if (num < 1) return { ok: false, message: '全体の人数は1人以上です' };
    if (num > MAX_TOTAL_PEOPLE) return { ok: false, message: '全体の人数は' + MAX_TOTAL_PEOPLE + '人までです' };
    if (num < others) {
      if (!detailOpen) {
        var lessNow = getInt('less');
        return { ok: false, message: lessNow > 0
          ? '少なめでOKな人が' + lessNow + '人います。全体を' + num + '人にする前に、少なめの人数を減らしてください'
          : '全体の人数を増やしてください' };
      }
      return { ok: false, message: '内訳の合計が' + others + '人います。全体を' + num + '人にする前に、幹事・多め・少なめ・固定額の人数を減らしてください' };
    }
    return { ok: true };
  }
  if (id === 'kanji' && num < 1) return { ok: false, message: '幹事は1人以上必要です（丸め調整枠です）' };
  var totalEntered = document.getElementById('totalPeople').value.trim() !== '';
  var totalPeople = getInt('totalPeople');
  var limit = totalEntered && totalPeople > 0 ? totalPeople : MAX_TOTAL_PEOPLE;
  var newOthers = others - getInt(id) + num;
  if (newOthers > limit) {
    if (!detailOpen && id === 'less') {
      return { ok: false, message: totalEntered
        ? '少なめでOKな人は、全体の人数（' + limit + '人）より少なくしてください。全体を増やすか、少なめの人数を減らしてください'
        : '少なめでOKな人は' + (MAX_TOTAL_PEOPLE - 1) + '人までです' };
    }
    return { ok: false, message: totalEntered
      ? '全体の人数（' + limit + '人）を超えてしまいます。全体を増やすか、ほかの人数を減らしてください'
      : '内訳の合計は' + MAX_TOTAL_PEOPLE + '人までです（全体の人数の上限）' };
  }
  return { ok: true };
}

function attachPeopleGuard(input) {
  input.dataset.prev = input.value || '';
  function reject(message) {
    showInputNotice(message || '人数には数字だけ入力してください（マイナスや小数は使えません）');
  }
  input.addEventListener('beforeinput', function (e) {
    if (e.data == null) return;
    var text = normalizeDigits(e.data);
    if (!/^[0-9]+$/.test(text)) { e.preventDefault(); reject(); return; }
    var proposed = normalizeDigits(proposedValue(input, text));
    var v = validatePeopleValue(input.id, proposed);
    if (!v.ok) { e.preventDefault(); reject(v.message); }
  });
  input.addEventListener('paste', function (e) {
    var text = (e.clipboardData || window.clipboardData).getData('text');
    var normalized = normalizeDigits(text).trim();
    if (!/^[0-9]+$/.test(normalized)) { e.preventDefault(); reject(); return; }
    var proposed = normalizeDigits(proposedValue(input, normalized));
    var v = validatePeopleValue(input.id, proposed);
    if (!v.ok) { e.preventDefault(); reject(v.message); }
  });
  input.addEventListener('input', function () {
    var normalized = normalizeDigits(input.value).replace(/^0+(?=[0-9])/, '');
    if (!/^[0-9]*$/.test(normalized)) {
      input.value = input.dataset.prev || '';
      reject();
      return;
    }
    var v = validatePeopleValue(input.id, normalized);
    if (!v.ok) {
      input.value = input.dataset.prev || '';
      reject(v.message);
      updateCommonCount();
      return;
    }
    input.value = normalized;
    input.dataset.prev = input.value;
    clearError();
    hideResults();
    updateCommonCount();
  });
}

function escapeHtml(s) {
  return String(s).replace(/[&<>"']/g, function (c) {
    return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
  });
}

function roundToUnitFloor(val, unit) { return Math.floor(val / unit) * unit; }
function roundToUnitCeil(val, unit) { return Math.ceil(val / unit) * unit; }

function showError(message) {
  hideResults();
  var box = document.getElementById('errorBox');
  box.textContent = message;
  box.classList.add('show');
  box.scrollIntoView({ behavior: 'smooth', block: 'center' });
}

function setPromoVisible(visible) {
  var card = document.getElementById('promoCard');
  if (!card) return;
  card.classList.toggle('show', !!visible);
  if (visible) { card.removeAttribute('hidden'); }
  else { card.setAttribute('hidden', ''); }
}

function clearError() {
  var box = document.getElementById('errorBox');
  box.textContent = '';
  box.classList.remove('show');
}

/* ---- 固定額の人 ---- */
function getFixedRows() {
  var rows = [];
  document.querySelectorAll('#fixedRows .fixed-row').forEach(function (row) {
    rows.push({
      el: row,
      name: row.querySelector('.fixed-name').value.trim(),
      amount: cleanupNumber(row.querySelector('.fixed-amount').value)
    });
  });
  return rows;
}

function addFixedRow(preset) {
  var container = document.getElementById('fixedRows');
  var totalEntered = document.getElementById('totalPeople').value.trim() !== '';
  var limit = totalEntered && getInt('totalPeople') > 0 ? getInt('totalPeople') : MAX_TOTAL_PEOPLE;
  if (othersSum() >= limit) {
    showInputNotice(totalEntered
      ? '全体の人数（' + limit + '人）いっぱいです。固定額の人を追加する前に、全体を増やすかほかの人数を減らしてください'
      : '内訳の合計は' + MAX_TOTAL_PEOPLE + '人までです（全体の人数の上限）');
    return;
  }
  hideResults();
  var idx = container.children.length;
  var row = document.createElement('div');
  row.className = 'fixed-row';
  row.innerHTML =
    '<span class="fixed-coin" aria-hidden="true">¥</span>' +
    '<input type="text" class="fixed-name" maxlength="6" placeholder="' + NAME_EXAMPLES[Math.min(idx, NAME_EXAMPLES.length - 1)] + '" aria-label="固定額の人の名前（任意、6文字まで）">' +
    '<span class="fixed-amount-wrap">' +
      '<input type="text" class="fixed-amount" inputmode="numeric" placeholder="' + AMOUNT_EXAMPLES[Math.min(idx, AMOUNT_EXAMPLES.length - 1)] + '" aria-label="固定額（円）">' +
      '<span class="en" aria-hidden="true">円</span>' +
    '</span>' +
    '<button type="button" class="fixed-remove" aria-label="この人を削除">×</button>';
  var amountInput = row.querySelector('.fixed-amount');
  attachAmountGuard(amountInput, function () {
    amountInput.classList.remove('invalid');
    updateCommonCount();
  });
  row.querySelector('.fixed-name').addEventListener('input', function () {
    hideResults();
    refreshDetailState();
  });
  row.querySelector('.fixed-remove').addEventListener('click', function () {
    row.remove();
    hideResults();
    updateCommonCount();
  });
  container.appendChild(row);
  if (preset) {
    row.querySelector('.fixed-name').value = preset.name || '';
    amountInput.value = preset.amount ? preset.amount.toLocaleString('ja-JP') : '';
    amountInput.dataset.prev = amountInput.value;
  }
  updateCommonCount();
  if (!preset) amountInput.focus();
}

/* ---- 人数の集計と表示 ---- */
function getCounts() {
  var totalPeopleEntered = document.getElementById('totalPeople').value.trim() !== '';
  var totalPeople = getInt('totalPeople');
  var kanji = getInt('kanji');
  var more = getInt('more');
  var less = getInt('less');
  var fixedRows = getFixedRows();
  var fixedCount = fixedRows.length;
  var fixedSum = fixedRows.reduce(function (a, r) { return a + r.amount; }, 0);
  var others = kanji + more + less + fixedCount;
  var common = totalPeopleEntered ? Math.max(0, totalPeople - others) : 0;
  var over = totalPeopleEntered ? Math.max(0, others - totalPeople) : 0;
  var limitMessage = '';
  if (totalPeople > MAX_TOTAL_PEOPLE) limitMessage = '全体の人数は' + MAX_TOTAL_PEOPLE + '人までだよ（いま' + totalPeople + '人）';
  else if (detailOpen && kanji < 1) limitMessage = '幹事は1人以上必要だよ（丸め調整枠だよ）';
  else if (detailOpen && others > MAX_TOTAL_PEOPLE) limitMessage = '内訳の合計は' + MAX_TOTAL_PEOPLE + '人までだよ（いま' + others + '人）';
  return {
    totalPeopleEntered: totalPeopleEntered,
    totalPeople: totalPeople, kanji: kanji, more: more, less: less,
    fixedRows: fixedRows, fixedCount: fixedCount, fixedSum: fixedSum,
    others: others, common: common, over: over,
    limitMessage: limitMessage,
    count: others + common
  };
}

function updateCommonCount() {
  var c = getCounts();
  var total = cleanupNumber(document.getElementById('total').value);

  document.getElementById('commonNum').textContent = c.totalPeopleEntered ? c.common : '—';
  document.getElementById('commonRow').classList.toggle('over', c.over > 0 || !!c.limitMessage);
  document.getElementById('fixedCount').textContent = c.fixedCount + '人';
  document.getElementById('moreSliderRow').classList.toggle('dim', c.more === 0);
  document.getElementById('lessSliderRow').classList.toggle('dim', c.less === 0);

  var eq = document.getElementById('countEquation');
  var parts = '幹事' + c.kanji + ' ＋ 多め' + c.more + ' ＋ 少なめ' + c.less +
              ' ＋ 固定' + c.fixedCount + ' ＋ 標準' + c.common;
  if (c.limitMessage) {
    eq.className = 'count-equation over';
    eq.textContent = c.limitMessage;
  } else if (c.over > 0) {
    eq.className = 'count-equation over';
    eq.innerHTML = parts + ' ＝ <span class="eq-num">' + c.others + '人</span>（全体より' + c.over + '人多いよ）';
  } else if (c.totalPeopleEntered) {
    eq.className = 'count-equation';
    eq.innerHTML = parts + ' ＝ <span class="eq-num">' + c.count + '人</span>';
  } else {
    eq.className = 'count-equation';
    eq.innerHTML = '幹事' + c.kanji + ' ＋ 多め' + c.more + ' ＋ 少なめ' + c.less +
      ' ＋ 固定' + c.fixedCount + ' ＋ 標準？（全体の人数を入れてね・必須）';
  }

  var summary = document.getElementById('fixedSummary');
  if (c.fixedCount === 0) {
    summary.className = 'fixed-summary';
    summary.innerHTML = '';
  } else if (total > 0 && c.fixedSum > total) {
    summary.className = 'fixed-summary show over';
    summary.textContent = '固定額の合計 ' + c.fixedSum.toLocaleString() + '円 が、お会計を超えているよ';
  } else if (total > 0) {
    summary.className = 'fixed-summary show';
    summary.innerHTML = '固定額の合計 <span class="sum">' + c.fixedSum.toLocaleString() + '円</span>' +
      ' ／ のこり <span class="rest">' + (total - c.fixedSum).toLocaleString() + '円</span> をみんなで分けるよ';
  } else {
    summary.className = 'fixed-summary show';
    summary.innerHTML = '固定額の合計 <span class="sum">' + c.fixedSum.toLocaleString() + '円</span>';
  }
  refreshDetailState();
}

/* ---- シンプル画面と詳しい部分の開閉 ----
   詳しい値が初期値と違う間は閉じられず、ボタンは同じ場所で
   押せない見出し「くわしい分け方」になる。全部初期値に戻れば閉じられる。
   丸め単位は「選んだ単位（preferredUnit）」で判定するので、合計が小さくて
   自動で寄っただけでは詳しい入力にならない。 */
function isDetailUsedLive() {
  if (getInt('kanji') !== 1) return true;
  if (getInt('more') > 0) return true;
  if (Math.abs(parseFloat(document.getElementById('moreRatio').value) - 1.5) > 0.001) return true;
  if (getFixedRows().length > 0) return true;
  if (preferredUnit !== 100) return true;
  var mode = document.querySelector('input[name="kanjiMode"]:checked');
  if (mode && mode.value !== 'less') return true;
  return false;
}

function refreshDetailState() {
  var section = document.getElementById('detailSection');
  var toggle = document.getElementById('detailToggle');
  var heading = document.getElementById('detailHeading');
  if (!section || !toggle || !heading) return;
  var used = isDetailUsedLive();
  if (used) detailOpen = true;
  section.hidden = !detailOpen;
  section.inert = !detailOpen;
  var locked = detailOpen && used;
  toggle.hidden = locked;
  heading.hidden = !locked;
  toggle.setAttribute('aria-expanded', detailOpen ? 'true' : 'false');
  document.getElementById('detailToggleLabel').textContent = detailOpen ? 'とじる' : '分け方をさらに調整する';
  document.getElementById('detailChevron').textContent = detailOpen ? '▴' : '▾';
}

function toggleDetail() {
  if (isDetailUsedLive()) return;
  detailOpen = !detailOpen;
  refreshDetailState();
  if (detailOpen) {
    var toggle = document.getElementById('detailToggle');
    var rect = toggle.getBoundingClientRect();
    if (rect.top > window.innerHeight * 0.45) {
      var reduced = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      toggle.scrollIntoView({ behavior: reduced ? 'auto' : 'smooth', block: 'start' });
    }
  }
}

/* ---- 人数ステッパー ---- */
document.querySelectorAll('.step-btn').forEach(function (btn) {
  btn.addEventListener('click', function () {
    var input = document.getElementById(btn.getAttribute('data-target'));
    var delta = parseInt(btn.getAttribute('data-delta'), 10);
    var current = parseInt(input.value, 10) || 0;
    var next;
    if (input.id === 'totalPeople' && input.value.trim() === '' && delta > 0) {
      next = Math.max(1, othersSum());
    } else {
      next = current + delta;
    }
    if (next < 0) return;
    var v = validatePeopleValue(input.id, String(next));
    if (!v.ok) { showInputNotice(v.message); return; }
    input.value = (next === 0 && input.id !== 'kanji') ? '' : String(next);
    input.dataset.prev = input.value;
    clearError();
    hideResults();
    updateCommonCount();
  });
});

/* ---- 丸め単位の非アクティブ化 ----
   合計金額より大きい単位は選べない。合計が10円以下でも10円単位だけは例外で選べる。
   選択中の単位が選べなくなったら、選べる最大の単位へ自動で切り替える。
   合計を入力し直して元の単位がまた選べるようになったら、元の選択に戻す。 */
function updateUnitAvailability() {
  var total = cleanupNumber(document.getElementById('total').value);
  var radios = Array.prototype.slice.call(document.querySelectorAll('input[name="unit"]'));
  var anyDisabled = false;
  radios.forEach(function (radio) {
    var unit = parseInt(radio.value, 10);
    var disabled = total > 0 && unit > total && unit !== 10;
    radio.disabled = disabled;
    if (disabled) anyDisabled = true;
    var label = radio.closest ? radio.closest('.pill') : radio.parentNode;
    if (label && label.classList) label.classList.toggle('disabled', disabled);
  });
  var note = document.getElementById('unitNote');
  if (note) {
    note.textContent = anyDisabled ? '合計金額より大きい丸め単位は選べません' : '';
    note.classList.toggle('show', anyDisabled);
  }
  var checked = document.querySelector('input[name="unit"]:checked');
  var preferred = radios.filter(function (r) { return parseInt(r.value, 10) === preferredUnit; })[0];
  if (preferred && !preferred.disabled) {
    if (!checked || checked !== preferred) preferred.checked = true;
    return;
  }
  if (checked && !checked.disabled) return;
  var enabled = radios.filter(function (r) { return !r.disabled; });
  if (enabled.length > 0) enabled[enabled.length - 1].checked = true;
}

/* ---- 計算 ---- */
function calculate() {
  clearError();
  hideResults();
  updateUnitAvailability();
  var total = cleanupNumber(document.getElementById('total').value);
  if (total <= 0) { showError('合計金額を入力してください'); return; }

  var c = getCounts();

  if (!c.totalPeopleEntered || c.totalPeople <= 0) {
    showError('全体の人数を入力してください（必須です）');
    document.getElementById('totalPeople').focus();
    return;
  }
  if (c.kanji < 1) {
    if (detailOpen) {
      showError('幹事は1人以上必要です（丸め調整枠です）');
      document.getElementById('kanji').focus();
    } else {
      showError('人数を見直してください');
    }
    return;
  }
  if (c.limitMessage) { showError(c.limitMessage.replace('だよ', 'です')); return; }

  var emptyRow = null;
  c.fixedRows.forEach(function (r) {
    var input = r.el.querySelector('.fixed-amount');
    if (r.amount <= 0) { input.classList.add('invalid'); if (!emptyRow) emptyRow = input; }
  });
  if (emptyRow) {
    showError('固定額が入っていない行があります。金額を入れるか、×で削除してください');
    emptyRow.focus();
    return;
  }
  if (c.fixedSum > total) { showError('固定額の合計がお会計を超えています'); return; }
  if (c.over > 0) {
    showError(detailOpen
      ? '全体の人数（' + c.totalPeople + '人）より、内訳の合計（' + c.others + '人）が多くなっています。人数を見直してください'
      : '少なめでOKな人は、全体の人数（' + c.totalPeople + '人）より少なくしてください。全体を増やすか、少なめの人数を減らしてください');
    return;
  }

  var state = {
    total: total,
    totalPeople: c.totalPeople,
    kanji: c.kanji,
    more: c.more,
    moreRatio: parseFloat(document.getElementById('moreRatio').value),
    less: c.less,
    lessRatio: parseFloat(document.getElementById('lessRatio').value),
    unit: parseInt(document.querySelector('input[name="unit"]:checked').value, 10),
    kanjiMode: document.querySelector('input[name="kanjiMode"]:checked').value,
    fixedAmounts: c.fixedRows.map(function (r) { return r.amount; })
  };
  var alloc = WarikanCalc.calculateAllocation({
    total: state.total,
    kanji: state.kanji,
    more: state.more,
    common: c.common,
    less: state.less,
    fixed: c.fixedRows.map(function (r) { return { label: r.name || '固定', amount: r.amount }; }),
    moreRatio: state.moreRatio,
    lessRatio: state.lessRatio,
    unit: state.unit,
    kanjiMode: state.kanjiMode
  });
  if (!alloc.ok) { showError(alloc.error); return; }
  renderResults(alloc.people, total, alloc.notes, state);
}

function renderResults(people, total, notes, state) {
  var finalSum = people.reduce(function (a, b) { return a + (b.val || 0); }, 0);
  var isMismatch = total !== finalSum;
  var warningBox = isMismatch
    ? '<div class="warning-box">注意: お会計（' + total.toLocaleString() + '円）と計算合計（' + finalSum.toLocaleString() + '円）が異なります。差額: ' + (total - finalSum).toLocaleString() + '円</div>'
    : '';
  var notesHtml = (notes || []).map(function (n) {
    return '<div class="reason-box">' + escapeHtml(n) + '</div>';
  }).join('');
  var checkHtml = '<div class="check-line">合計 ' + finalSum.toLocaleString() + '円 ' +
    (isMismatch ? '<span class="mismatch-sum">（お会計と差があります）</span>' : '<span class="ok">ぴったり！</span>') + '</div>';

  var commonMembers = people.filter(function (p) { return p.type === 'common'; });
  var commonPay = commonMembers.length > 0
    ? commonMembers.reduce(function (s, p) { return s + p.val; }, 0) / commonMembers.length
    : (people.length > 0 ? total / people.length : 0);

  function payClass(p) {
    if (p.type === 'fixed') return 'pay-fixed';
    if (p.val > commonPay + 1) return 'pay-more';
    if (p.val < commonPay - 1) return 'pay-less';
    return 'pay-common';
  }
  function rolePill(p) {
    return '<span class="role-pill ' + p.type + '">' + escapeHtml(p.role) + '</span>';
  }

  // サマリー: 固定額の人は1人ずつ、それ以外は役割ごとに集計
  var summaryHtml = '';
  ['kanji', 'more', 'common', 'less'].forEach(function (type) {
    var group = people.filter(function (p) { return p.type === type; });
    if (group.length === 0) return;
    var pays = group.map(function (p) { return p.val; });
    var uniq = Array.from(new Set(pays));
    var payText = uniq.length === 1
      ? '<span class="pay-amount ' + payClass(group[0]) + '">' + uniq[0].toLocaleString() + '円/人</span>'
      : '<span class="pay-amount">' + Math.min.apply(null, uniq).toLocaleString() + '〜' + Math.max.apply(null, uniq).toLocaleString() + '円/人</span>';
    summaryHtml += '<div class="summary-line"><span>' + rolePill(group[0]) + group.length + '人</span>' + payText + '</div>';
  });
  people.filter(function (p) { return p.type === 'fixed'; }).forEach(function (p) {
    summaryHtml += '<div class="summary-line"><span>' + rolePill(p) + '1人</span>' +
      '<span class="pay-amount pay-fixed">' + p.val.toLocaleString() + '円/人</span></div>';
  });

  var detailHtml = '';
  people.forEach(function (p) {
    detailHtml += '<div class="result-line"><span>' + rolePill(p) + '</span>' +
      '<span class="pay-amount ' + payClass(p) + '">' + (p.val || 0).toLocaleString() + ' 円</span></div>';
  });

  document.getElementById('resultsSummary').innerHTML = summaryHtml + notesHtml + warningBox + checkHtml;
  document.getElementById('resultsDetail').innerHTML = detailHtml + notesHtml + warningBox + checkHtml;
  var results = document.getElementById('results');
  results.style.display = 'block';
  renderResultQr(state);
  setPromoVisible(true);
  results.scrollIntoView({ behavior: 'smooth', block: 'start' });
}

function resetAll() {
  document.getElementById('total').value = '';
  document.getElementById('totalPeople').value = '';
  document.getElementById('kanji').value = '1';
  document.getElementById('more').value = '';
  document.getElementById('less').value = '';
  document.getElementById('fixedRows').innerHTML = '';
  document.getElementById('moreRatio').value = 1.5;
  document.getElementById('moreVal').textContent = '×1.5';
  document.getElementById('lessRatio').value = 0.5;
  document.getElementById('lessVal').textContent = '×0.5';
  preferredUnit = 100;
  detailOpen = false;
  document.querySelector('input[name="unit"][value="100"]').checked = true;
  document.querySelector('input[name="kanjiMode"][value="less"]').checked = true;
  ['total', 'totalPeople', 'kanji', 'more', 'less'].forEach(function (id) {
    document.getElementById(id).dataset.prev = document.getElementById(id).value;
  });
  currentResultHash = '';
  hideResults();
  clearError();
  updateCommonCount();
  updateUnitAvailability();
  try {
    if (location.hash) history.replaceState(null, '', location.pathname + location.search);
  } catch (e) {}
}

var toastTimer = null;
function showToast(message) {
  var toast = document.getElementById('toast');
  if (!toast) return;
  toast.textContent = message;
  toast.classList.add('show');
  if (toastTimer) clearTimeout(toastTimer);
  toastTimer = setTimeout(function () {
    toast.classList.remove('show');
    toastTimer = null;
  }, 2200);
}

function copyResult(mode, btn) {
  if (btn.disabled) return;
  var targetId = mode === 'summary' ? 'resultsSummary' : 'resultsDetail';
  var resultDiv = document.getElementById(targetId);
  if (resultDiv.innerHTML === '') { showError('先に計算してください'); return; }
  btn.disabled = true;
  var finished = false;
  function done(msg) {
    if (finished) return;
    finished = true;
    showToast(msg);
    setTimeout(function () {
      btn.disabled = false;
    }, 2200);
  }
  function fallbackSelect() {
    try {
      var range = document.createRange();
      range.selectNodeContents(resultDiv);
      var selection = window.getSelection();
      selection.removeAllRanges();
      selection.addRange(range);
      done('選択しました！コピーしてね');
    } catch (e) {
      done('コピーできませんでした');
    }
  }
  if (navigator.clipboard && navigator.clipboard.writeText) {
    navigator.clipboard.writeText(resultDiv.innerText).then(function () {
      done('コピーしました！');
    }).catch(fallbackSelect);
  } else {
    fallbackSelect();
  }
}

attachAmountGuard(document.getElementById('total'), function () {
  updateCommonCount();
  updateUnitAvailability();
});
['totalPeople', 'kanji', 'more', 'less'].forEach(function (id) {
  attachPeopleGuard(document.getElementById(id));
});
['moreRatio', 'lessRatio'].forEach(function (id) {
  document.getElementById(id).addEventListener('input', function () {
    hideResults();
    refreshDetailState();
  });
});
document.querySelectorAll('input[name="unit"]').forEach(function (radio) {
  radio.addEventListener('change', function () {
    if (!radio.disabled) preferredUnit = parseInt(radio.value, 10);
    hideResults();
    refreshDetailState();
  });
});
document.querySelectorAll('input[name="kanjiMode"]').forEach(function (radio) {
  radio.addEventListener('change', function () {
    hideResults();
    refreshDetailState();
  });
});
document.getElementById('detailToggle').addEventListener('click', toggleDetail);

/* 色合いの切り替えは assets/theme.js が独立して担当する。 */

/* ---- QRコード（結果QRとアプリQR） ---- */
var currentResultHash = '';

/* 誤り訂正レベル中（M）で描く。細かくなりすぎる場合は描かずに理由を返す。 */
function drawQr(canvas, text, targetPx) {
  var qr;
  try {
    qr = qrcode(0, 'M');
    qr.addData(text);
    qr.make();
  } catch (e) {
    return { ok: false, reason: 'too-big' };
  }
  var modules = qr.getModuleCount();
  if (modules > WarikanCalc.MAX_QR_MODULES) {
    return { ok: false, reason: 'too-fine', modules: modules };
  }
  var quiet = 4;
  var scale = Math.max(1, Math.floor(targetPx / (modules + quiet * 2)));
  var size = scale * (modules + quiet * 2);
  canvas.width = size;
  canvas.height = size;
  canvas.style.width = size + 'px';
  var ctx = canvas.getContext('2d');
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, size, size);
  ctx.fillStyle = '#000000';
  for (var r = 0; r < modules; r++) {
    for (var c = 0; c < modules; c++) {
      if (qr.isDark(r, c)) {
        ctx.fillRect((c + quiet) * scale, (r + quiet) * scale, scale, scale);
      }
    }
  }
  return { ok: true, modules: modules };
}

function renderResultQr(state) {
  var wrap = document.getElementById('resultQrWrap');
  var tooBig = document.getElementById('resultQrTooBig');
  if (!state) {
    currentResultHash = '';
    wrap.style.display = 'none';
    tooBig.textContent = '';
    tooBig.classList.remove('show');
    return;
  }
  currentResultHash = WarikanCalc.encodeResultHash(state);
  var result = drawQr(
    document.getElementById('resultQrCanvas'),
    WarikanCalc.APP_URL + currentResultHash,
    248
  );
  if (result.ok) {
    wrap.style.display = '';
    tooBig.textContent = '';
    tooBig.classList.remove('show');
  } else {
    /* QRに収まらない／細かくなりすぎるデータ量ではQRを出力しない */
    wrap.style.display = 'none';
    tooBig.textContent = 'データが多くてQRコードに収まらないため、表示していません。テキストコピーをご利用ください。';
    tooBig.classList.add('show');
  }
}

/* QRから読み取った計算条件を画面へ入れて、同じ結果を表示する。
   固定額の人の名前はA、B…の代替文字列になる。 */
function applyState(state) {
  detailOpen = false;
  function setField(id, value) {
    var input = document.getElementById(id);
    input.value = value;
    input.dataset.prev = value;
  }
  setField('total', state.total.toLocaleString('ja-JP'));
  setField('totalPeople', String(state.totalPeople));
  setField('kanji', String(state.kanji));
  setField('more', state.more ? String(state.more) : '');
  setField('less', state.less ? String(state.less) : '');
  document.getElementById('moreRatio').value = state.moreRatio;
  document.getElementById('moreVal').textContent = '×' + state.moreRatio.toFixed(1);
  document.getElementById('lessRatio').value = state.lessRatio;
  document.getElementById('lessVal').textContent = '×' + state.lessRatio.toFixed(1);
  /* 合計が小さくて自動で10円ごとに寄っただけなら、選んだ単位は100円のまま */
  preferredUnit = WarikanCalc.isAutoForcedUnit(state.total, state.unit) ? 100 : state.unit;
  document.querySelector('input[name="unit"][value="' + state.unit + '"]').checked = true;
  document.querySelector('input[name="kanjiMode"][value="' + state.kanjiMode + '"]').checked = true;
  document.getElementById('fixedRows').innerHTML = '';
  refreshDetailState();
  state.fixedAmounts.forEach(function (amount, idx) {
    addFixedRow({ name: WarikanCalc.fixedLabel(idx), amount: amount });
  });
  clearError();
  updateCommonCount();
  updateUnitAvailability();
  refreshDetailState();
  calculate();
  /* 受け取った側は結果の場所から見せる */
  if (window.requestAnimationFrame) {
    requestAnimationFrame(function () {
      var results = document.getElementById('results');
      if (results && results.style.display !== 'none') {
        var reduced = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
        results.scrollIntoView({ behavior: reduced ? 'auto' : 'smooth', block: 'start' });
      }
    });
  }
}

function restoreFromHash() {
  if (!location.hash || location.hash.indexOf('#r=') !== 0) return false;
  var state = WarikanCalc.decodeResultHash(location.hash);
  if (!state) {
    showError('QRコードのデータを読み取れませんでした');
    return false;
  }
  applyState(state);
  return true;
}

/* アプリ自体のプレーンなアドレスのQR（計算結果は含まない） */
var appQrDrawn = false;
function openAppQr() {
  if (!appQrDrawn) {
    drawQr(document.getElementById('appQrCanvas'), WarikanCalc.APP_URL, 288);
    appQrDrawn = true;
  }
  document.getElementById('appQrBackdrop').classList.add('show');
  document.getElementById('btnAppQrClose').focus();
}
function closeAppQr() {
  document.getElementById('appQrBackdrop').classList.remove('show');
  document.getElementById('btnAppQr').focus();
}
document.getElementById('btnAppQr').addEventListener('click', openAppQr);
document.getElementById('btnAppQrClose').addEventListener('click', closeAppQr);
document.getElementById('appQrBackdrop').addEventListener('click', function (e) {
  if (e.target === this) closeAppQr();
});
document.addEventListener('keydown', function (e) {
  if (e.key !== 'Escape') return;
  if (document.getElementById('updateConfirmBackdrop').classList.contains('show')) {
    closeUpdateConfirm();
  } else if (document.getElementById('appQrBackdrop').classList.contains('show')) {
    closeAppQr();
  }
});
window.addEventListener('hashchange', restoreFromHash);

/* ---- 新しいバージョンがあります ----
   起動時に assets/version.json を見て、ページ内の版と違えばトップに小さく知らせる。
   ×でそのときだけ閉じられる（次に開いたときは、また知らせる）。
   切り替える前に、デフォルトから変えた入力が消える場合は確認する。
   ただしQRの結果をそのまま開いている場合は、再読み込みしても結果が
   復元されるので確認しない（固定額の人の名前がある場合を除く。名前は
   QRに入っていないため、A、B…に置き換わってしまう）。
   詳しい部分を開いただけ・合計が小さくて丸め単位が自動で寄っただけ・
   色合いの選択は、入力の変更には数えない。 */
function showUpdateNotice() {
  var notice = document.getElementById('updateNotice');
  if (notice) notice.hidden = false;
}
function checkForUpdate() {
  if (!window.fetch) return;
  fetch('assets/version.json?t=' + Date.now(), { cache: 'no-store' })
    .then(function (res) { return res.ok ? res.json() : null; })
    .then(function (data) {
      if (data && data.version && data.version !== APP_VERSION) showUpdateNotice();
    })
    .catch(function () {});
}

/* デフォルトから変えた入力があるか */
function isInputDirty() {
  if (cleanupNumber(document.getElementById('total').value) > 0) return true;
  if (document.getElementById('totalPeople').value.trim() !== '') return true;
  if (getInt('less') > 0) return true;
  if (Math.abs(parseFloat(document.getElementById('lessRatio').value) - 0.5) > 0.001) return true;
  if (getInt('kanji') !== 1) return true;
  if (getInt('more') > 0) return true;
  if (Math.abs(parseFloat(document.getElementById('moreRatio').value) - 1.5) > 0.001) return true;
  if (getFixedRows().length > 0) return true;
  if (preferredUnit !== 100) return true;
  var mode = document.querySelector('input[name="kanjiMode"]:checked');
  if (mode && mode.value !== 'less') return true;
  return false;
}

/* いまの入力が、アドレスの#にあるQRの結果とぴったり同じか。
   同じなら再読み込みしても復元される。固定額の人の名前がA、B…以外なら、
   名前が消えるので「同じ」にはしない。 */
function inputsMatchHash() {
  if (!location.hash || location.hash.indexOf('#r=') !== 0) return false;
  var state = WarikanCalc.decodeResultHash(location.hash);
  if (!state) return false;
  if (cleanupNumber(document.getElementById('total').value) !== state.total) return false;
  if (getInt('totalPeople') !== state.totalPeople) return false;
  if (getInt('kanji') !== state.kanji) return false;
  if (getInt('more') !== state.more) return false;
  if (getInt('less') !== state.less) return false;
  if (Math.round(parseFloat(document.getElementById('moreRatio').value) * 10) !== Math.round(state.moreRatio * 10)) return false;
  if (Math.round(parseFloat(document.getElementById('lessRatio').value) * 10) !== Math.round(state.lessRatio * 10)) return false;
  var unit = document.querySelector('input[name="unit"]:checked');
  if (!unit || parseInt(unit.value, 10) !== state.unit) return false;
  /* 合計が小さくて自動で寄った単位なら、選んだ単位は100円のままが復元時の姿 */
  var expectedPreferred = WarikanCalc.isAutoForcedUnit(state.total, state.unit) ? 100 : state.unit;
  if (preferredUnit !== expectedPreferred) return false;
  var mode = document.querySelector('input[name="kanjiMode"]:checked');
  if (!mode || mode.value !== state.kanjiMode) return false;
  var rows = getFixedRows();
  if (rows.length !== state.fixedAmounts.length) return false;
  for (var i = 0; i < rows.length; i++) {
    if (rows[i].amount !== state.fixedAmounts[i]) return false;
    if (rows[i].name !== '' && rows[i].name !== WarikanCalc.fixedLabel(i)) return false;
  }
  return true;
}

function needsUpdateConfirm() {
  if (!isInputDirty()) return false;
  if (inputsMatchHash()) return false;
  return true;
}

function openUpdateConfirm() {
  document.getElementById('updateConfirmBackdrop').classList.add('show');
  document.getElementById('updateConfirmCancel').focus();
}
function closeUpdateConfirm() {
  document.getElementById('updateConfirmBackdrop').classList.remove('show');
  var main = document.getElementById('updateNoticeMain');
  if (main && !document.getElementById('updateNotice').hidden) main.focus();
}
document.getElementById('updateNoticeMain').addEventListener('click', function () {
  if (needsUpdateConfirm()) openUpdateConfirm();
  else location.reload();
});
document.getElementById('updateNoticeClose').addEventListener('click', function () {
  document.getElementById('updateNotice').hidden = true;
});
document.getElementById('updateConfirmCancel').addEventListener('click', closeUpdateConfirm);
document.getElementById('updateConfirmOk').addEventListener('click', function () {
  location.reload();
});
document.getElementById('updateConfirmBackdrop').addEventListener('click', function (e) {
  if (e.target === this) closeUpdateConfirm();
});
updateCommonCount();
updateUnitAvailability();
refreshDetailState();
checkForUpdate();
restoreFromHash();
