(function () {
  const D = window.D, el = D.mount('places');
  if (!el) return;
  const { S, W, esc } = D, P = W.places || {};
  const sections = (S.home && S.home.sections) || [];
  const cards = Object.keys((S.home && S.home.visit) || {}).map(id => {
    const leads = [];
    sections.forEach(sec => (sec.items || []).forEach(it => {
      if (it.lead && (it.room || sec.room) === id) leads.push(it.lead);
    }));
    return { id, leads: leads.slice(0, 3) };
  }).filter(c => c.leads.length);
  el.innerHTML = D.label(P.title, 'places-title') + '<div class="places-grid">' + cards.map(c =>
    `<a class="card" data-reveal data-tilt href="${esc(D.world(c.id))}"><h3>${esc((P.names || {})[c.id] || c.id)}</h3>` +
    `<ul>${c.leads.map(l => `<li>${esc(l)}</li>`).join('')}</ul>` +
    `<span class="go">${esc(P.go)} <span class="arw" aria-hidden="true">→</span></span></a>`).join('') + '</div>';
})();
