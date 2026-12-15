// Technology page: small working models that run entirely in the browser.
// Nothing here sends data anywhere. Without JavaScript the static text in each panel stays correct.
(() => {
  const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
  const $ = (selector, root = document) => root.querySelector(selector);

  // 1. Live measurements read from the Performance API and the page's own security policy.
  const measure = $('[data-demo="measure"]');
  if (measure) {
    const set = (key, value) => document.querySelectorAll(`[data-measure="${key}"]`).forEach(el => { el.textContent = value; });
    const kb = bytes => `${(bytes / 1024).toFixed(1)} KB`;
    const policyText = $('meta[http-equiv="Content-Security-Policy"]')?.content || '';
    const directives = policyText.split(';').map(part => part.trim()).filter(Boolean);
    const plain = {
      'default-src': 'Anything not listed below is blocked.',
      'script-src': 'Scripts run from this site only.',
      'script-src-attr': 'No scripts inside page markup.',
      'style-src': 'Styles load from this site only.',
      'img-src': 'Images load from this site only.',
      'font-src': 'Fonts load from this site only.',
      'connect-src': 'The page can only talk to this site.',
      'form-action': 'Forms submit to this site only.',
      'base-uri': 'Links cannot be redirected elsewhere.',
      'object-src': 'No plug-ins.',
      'frame-src': 'No embedded pages from other sites.',
      'worker-src': 'No background workers.',
    };
    set('policy', String(directives.length));
    const list = $('[data-measure="policy-list"]', measure);
    if (list && directives.length) {
      list.replaceChildren(...directives.map(directive => {
        const name = directive.split(/\s+/)[0];
        const item = document.createElement('li');
        const code = document.createElement('code');
        code.textContent = name;
        item.append(code, ` ${plain[name] || 'Restricted.'}`);
        return item;
      }));
    }
    set('cookies', String(document.cookie ? document.cookie.split(';').length : 0));
    const report = () => {
      const nav = performance.getEntriesByType('navigation')[0];
      const resources = performance.getEntriesByType('resource');
      const code = [nav, ...resources.filter(entry => /\.(?:js|css)$/.test(new URL(entry.name).pathname))]
        .filter(Boolean).reduce((sum, entry) => sum + (entry.transferSize || entry.encodedBodySize || 0), 0);
      const total = [nav, ...resources].filter(Boolean).reduce((sum, entry) => sum + (entry.transferSize || entry.encodedBodySize || 0), 0);
      const third = resources.filter(entry => new URL(entry.name).origin !== location.origin).length;
      set('weight', total ? kb(total) : 'Served from cache');
      set('code', code ? kb(code) : 'Served from cache');
      set('requests', String(resources.length + 1));
      set('third', String(third));
      if (nav && nav.domContentLoadedEventEnd) set('ready', `${Math.round(nav.domContentLoadedEventEnd)} ms`);
    };
    if (document.readyState === 'complete') report();
    else window.addEventListener('load', () => setTimeout(report, 0), { once: true });
  }

  function pulse(element) {
    if (reduceMotion.matches || typeof element.animate !== 'function') return;
    element.animate([{ opacity: .55, transform: 'translateY(4px)' }, { opacity: 1, transform: 'translateY(0)' }], { duration: 320, easing: 'cubic-bezier(.22,1,.36,1)' });
  }
})();
