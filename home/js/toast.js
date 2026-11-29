(function () {
  var D = window.D;
  if (!D) return;
  var el, timer, hideTimer;
  var pop = typeof HTMLElement !== 'undefined' && 'showPopover' in HTMLElement.prototype;
  function make() {
    el = document.createElement('div');
    el.className = 'toast';
    el.setAttribute('role', 'status');
    el.setAttribute('aria-live', 'polite');
    if (pop) el.setAttribute('popover', 'manual');
    document.body.appendChild(el);
  }
  make();
  D.toast = function (msg) {
    if (!msg) return;
    clearTimeout(timer);
    clearTimeout(hideTimer);
    el.classList.remove('show');
    if (pop) {
      try { el.hidePopover(); } catch (e) {}
      try { el.showPopover(); } catch (e) {} // re-shown last, so it sits above an open dialog
    }
    void el.offsetWidth; // restart the bar
    el.textContent = msg;
    el.classList.add('show');
    timer = setTimeout(function () {
      el.classList.remove('show');
      if (pop) hideTimer = setTimeout(function () { try { el.hidePopover(); } catch (e) {} }, 300);
    }, 4000);
  };
})();
