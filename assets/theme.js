/* 割り勘電卓 theme.js — 色合い（自動 / 明るい / ダーク）だけを担当する。
   ボタンのすぐ後で読み込む独立スクリプトなので、計算やQR側で問題が起きても
   色合いの切り替えと選択ハイライトは先に登録される。 */
(function () {
  var THEME_KEY = 'warikan-theme';
  var currentChoice = 'auto';

  function normalizeChoice(choice) {
    return choice === 'light' || choice === 'dark' || choice === 'auto' ? choice : 'auto';
  }

  function readChoice() {
    try {
      return normalizeChoice(window.localStorage.getItem(THEME_KEY));
    } catch (e) {
      return 'auto';
    }
  }

  function saveChoice(choice) {
    try {
      window.localStorage.setItem(THEME_KEY, choice);
    } catch (e) {
      /* 保存できなくても、その場の切り替えは続ける。 */
    }
  }

  function systemPrefersDark() {
    try {
      return !!(window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches);
    } catch (e) {
      return false;
    }
  }

  function applyTheme(choice) {
    currentChoice = normalizeChoice(choice);

    if (document.body) {
      document.body.setAttribute('data-warikan-theme', currentChoice);
    }

    var buttons = document.querySelectorAll('.theme-btn');
    for (var i = 0; i < buttons.length; i++) {
      var selected = buttons[i].getAttribute('data-theme-choice') === currentChoice;
      buttons[i].setAttribute('aria-pressed', selected ? 'true' : 'false');
      if (buttons[i].classList) {
        buttons[i].classList.toggle('is-selected', selected);
      }
    }

    var dark = currentChoice === 'dark' ||
      (currentChoice === 'auto' && systemPrefersDark());
    var meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', dark ? '#261a10' : '#f6a609');
  }

  var buttons = document.querySelectorAll('.theme-btn');
  for (var i = 0; i < buttons.length; i++) {
    (function (btn) {
      btn.addEventListener('click', function () {
        var choice = normalizeChoice(btn.getAttribute('data-theme-choice'));
        applyTheme(choice);
        saveChoice(choice);
      });
    })(buttons[i]);
  }

  try {
    if (window.matchMedia) {
      var colorSchemeQuery = window.matchMedia('(prefers-color-scheme: dark)');
      var onColorSchemeChange = function () {
        if (currentChoice === 'auto') applyTheme('auto');
      };
      if (colorSchemeQuery.addEventListener) {
        colorSchemeQuery.addEventListener('change', onColorSchemeChange);
      } else if (colorSchemeQuery.addListener) {
        colorSchemeQuery.addListener(onColorSchemeChange);
      }
    }
  } catch (e) {
    /* 端末設定の変化を監視できなくても、手動切り替えは使える。 */
  }

  applyTheme(readChoice());
})();
