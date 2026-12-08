// Six Shooter Bar: jedna regulacja głośności dla całej strony (wszystkie gry).
// Każdy AudioContext na stronie dostaje wspólne pokrętło głośności, zapisane w przeglądarce.
(function () {
  var K = 'ss_master', v = parseFloat(localStorage.getItem(K)); if (!(v >= 0 && v <= 1)) v = 0.8;
  var muted = localStorage.getItem(K + '_mute') === '1', gains = [];
  var eff = function () { return muted ? 0 : v; };
  var A0 = window.AudioContext || window.webkitAudioContext;
  if (A0) {
    var A = function (o) {
      var ctx = o ? new A0(o) : new A0();
      var real = ctx.destination, g = ctx.createGain();
      g.gain.value = eff(); g.connect(real);
      try { Object.defineProperty(ctx, 'destination', { get: function () { return g; }, configurable: true }); } catch (e) { }
      gains.push(g); return ctx;
    };
    A.prototype = A0.prototype;
    window.AudioContext = A; window.webkitAudioContext = A;
  }
  function icon() { var x = eff(); return x === 0 ? '🔇' : x < 0.34 ? '🔈' : x < 0.67 ? '🔉' : '🔊'; }
  function apply() {
    localStorage.setItem(K, v); localStorage.setItem(K + '_mute', muted ? '1' : '0');
    gains.forEach(function (g) { try { g.gain.setTargetAtTime(eff(), g.context.currentTime, 0.03); } catch (e) { } });
    document.querySelectorAll('.ssvol-r').forEach(function (r) { r.value = Math.round(v * 100); });
    document.querySelectorAll('.ssvol-ic').forEach(function (e) { e.textContent = icon(); });
    document.querySelectorAll('.ssvol-p').forEach(function (e) { e.textContent = muted ? 'wyciszone' : Math.round(v * 100) + '%'; });
    document.querySelectorAll('.ssvol-m').forEach(function (e) { e.textContent = muted ? 'Włącz dźwięk' : 'Wycisz'; });
  }
  window.SSVOL = { get: eff, set: function (x) { v = Math.max(0, Math.min(1, x)); if (v > 0) muted = false; apply(); }, toggle: function () { muted = !muted; apply(); }, apply: apply };
  var pos = (document.currentScript && document.currentScript.dataset.pos) || 'br';
  function mount() {
    var css = '#ssvol{position:fixed;z-index:9000;' + (pos === 'tr' ? 'top:12px;right:14px' : 'right:16px;bottom:max(16px,env(safe-area-inset-bottom))') + ';font:600 13px system-ui,sans-serif;color:#e9eef5}' +
      '#ssvol .b{width:46px;height:46px;border-radius:50%;border:1px solid #ffffff2a;background:#0b0f14b3;backdrop-filter:blur(10px);-webkit-backdrop-filter:blur(10px);font-size:20px;cursor:pointer;box-shadow:0 8px 24px #0008;display:flex;align-items:center;justify-content:center;transition:transform .15s,background .2s}' +
      '#ssvol .b:hover{background:#ffffff1c;transform:scale(1.05)}' +
      '#ssvol .pp{position:absolute;' + (pos === 'tr' ? 'top:56px' : 'bottom:56px') + ';right:0;width:230px;padding:14px 14px 12px;border-radius:16px;background:#0d1118f2;border:1px solid #ffffff1f;box-shadow:0 20px 50px #000b;display:none}' +
      '#ssvol.on .pp{display:block}#ssvol .h{display:flex;justify-content:space-between;align-items:center;margin-bottom:10px;font-weight:800;letter-spacing:.02em}#ssvol .h span{color:#ffd84d;font-variant-numeric:tabular-nums}' +
      '#ssvol input{width:100%;accent-color:#ffd84d}#ssvol .m{margin-top:10px;width:100%;height:34px;border-radius:10px;border:1px solid #ffffff22;background:#ffffff0d;color:inherit;font:inherit;cursor:pointer}' +
      '#ssvol .s{margin-top:8px;font-size:11.5px;color:#8b95a5;font-weight:500}';
    var st = document.createElement('style'); st.textContent = css; document.head.appendChild(st);
    var d = document.createElement('div'); d.id = 'ssvol';
    d.innerHTML = '<button class="b ssvol-ic" aria-label="Głośność"></button><div class="pp"><div class="h">Głośność strony <span class="ssvol-p"></span></div><input class="ssvol-r" type="range" min="0" max="100" step="1" aria-label="Głośność całej strony"><button class="m ssvol-m"></button><div class="s">Działa na wszystkie gry na stronie.</div></div>';
    document.body.appendChild(d);
    d.querySelector('.b').onclick = function (e) { e.stopPropagation(); d.classList.toggle('on'); };
    d.querySelector('input').oninput = function (e) { window.SSVOL.set(e.target.value / 100); };
    d.querySelector('.m').onclick = function () { window.SSVOL.toggle(); };
    document.addEventListener('pointerdown', function (e) { if (!e.target.closest('#ssvol')) d.classList.remove('on'); });
    document.querySelectorAll('.ssvol-r').forEach(function (r) { if (r !== d.querySelector('input')) r.oninput = function (e) { window.SSVOL.set(e.target.value / 100); }; });
    apply();
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', mount); else mount();
})();
