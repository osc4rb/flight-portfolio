/* doors: renders the two doors into #doors; stirs the porthole when the world door is entered or focused. */
(function () {
  const D = window.D, W = D.W.doors || {}, host = D.mount('doors');
  if (!host) return;
  host.innerHTML =
    `<a class="door door-world" data-tilt href="${D.esc(D.world())}"><span class="porthole" data-porthole></span><span>${D.esc(W.world)}</span><span class="arw" aria-hidden="true">→</span></a>` +
    `<a class="door door-cv" href="#cv"><span>${D.esc(W.cv)}</span><span class="arw" aria-hidden="true">→</span></a>`;
  const door = host.querySelector('.door-world'), port = door.querySelector('.porthole');
  const stir = () => port.dispatchEvent(new CustomEvent('stir'));
  door.addEventListener('pointerenter', stir);
  door.addEventListener('focus', () => { if (door.matches(':focus-visible')) stir(); });
})();
