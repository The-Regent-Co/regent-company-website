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

  // 2. Enquiry routing: the same rules the site's own pages follow.
  const routeForm = $('[data-route-form]');
  const routeResult = $('[data-route-result]');
  const needs = {
    strategy: { label: 'Strategy and business design', anchor: 'strategy', ask: 'who the offer serves, how it earns money and what to build first' },
    brand: { label: 'Branding and customer experience', anchor: 'brand', ask: 'how customers find, understand and choose the offer today' },
    systems: { label: 'Digital products and business systems', anchor: 'systems', ask: 'which tasks staff repeat by hand, and where information gets lost' },
    operations: { label: 'Operations and service delivery', anchor: 'operations', ask: 'who does what, and where work stalls between people' },
    unsure: { label: 'A first conversation', anchor: '', ask: 'what is happening in the business today and what you want to change' },
  };
  const route = ({ who, need, stage }) => {
    const area = needs[need];
    if (who === 'founder' && stage === 'idea') {
      return { title: 'Venture Assessment', body: `Test the market, the business model and the build before you commit. Assessments start from £495. We would first ask ${area.ask}.`, href: 'venture-assessment.html', link: 'About the Venture Assessment' };
    }
    if (need === 'unsure') {
      return { title: 'Send a project enquiry', body: `Describe the idea or the problem. We would first ask ${area.ask}.`, href: 'start-a-venture.html', link: 'Start an enquiry' };
    }
    const page = who === 'founder' ? 'for-founders.html' : 'for-businesses.html';
    const audience = who === 'founder' ? 'founders' : 'established businesses';
    return { title: area.label, body: `A scoped project for ${audience}. We would first ask ${area.ask}.`, href: area.anchor ? `what-we-do.html#${area.anchor}` : page, link: `Read about ${area.label.toLowerCase()}` };
  };
  const renderRoute = () => {
    if (!routeForm || !routeResult) return;
    const data = Object.fromEntries(new FormData(routeForm));
    const result = route(data);
    const [, title, body, link] = routeResult.children;
    title.textContent = result.title;
    body.textContent = result.body;
    link.textContent = result.link;
    link.href = result.href;
    pulse(routeResult);
  };
  routeForm?.addEventListener('change', renderRoute);
  routeForm?.addEventListener('submit', event => event.preventDefault());

  // 3. Idea test: three areas, each scored 0–2, combined the way an assessment weighs them.
  const assessForm = $('[data-assess-form]');
  const assessResult = $('[data-assess-result]');
  const renderAssess = () => {
    if (!assessForm || !assessResult) return;
    const score = name => Number(new FormData(assessForm).get(name) || 0);
    const s = { market: score('market'), model: score('model'), build: score('build') };
    Object.entries(s).forEach(([key, value]) => { const bar = $(`[data-meter="${key}"]`, assessResult); if (bar) bar.dataset.level = String(value); });
    const total = s.market + s.model + s.build;
    const weakest = Object.entries(s).sort((a, b) => a[1] - b[1])[0][0];
    const next = {
      market: 'who would buy, and what they pay today',
      model: 'pricing, likely costs and whether the basic economics hold',
      build: 'the technology, operations and launch work needed next',
    }[weakest];
    let title;
    if (total >= 5 && s.model > 0) title = 'Ready to scope';
    else if (s.market === 0 && s.model === 0) title = 'Gather evidence first';
    else title = 'Change the idea, then test again';
    const [, , heading, body] = assessResult.children;
    heading.textContent = title;
    body.textContent = title === 'Ready to scope'
      ? 'The evidence looks strong enough to scope development. An assessment would still check it before you commit budget.'
      : `An assessment would start with the weakest area: ${next}.`;
    assessResult.dataset.outcome = title === 'Ready to scope' ? 'go' : title === 'Gather evidence first' ? 'stop' : 'change';
    pulse(assessResult);
  };
  assessForm?.addEventListener('change', renderAssess);
  renderAssess();

  // 4. Delivery job: steps through each stage and handover, with a running log.
  const steps = $('[data-job-steps]');
  const runButton = $('[data-job-run]');
  const summary = $('[data-job-summary]');
  if (steps && runButton) {
    const items = [...steps.children];
    let timer = null;
    const clock = minutes => { const t = 9 * 60 + 2 + minutes; return `${String(Math.floor(t / 60)).padStart(2, '0')}:${String(t % 60).padStart(2, '0')}`; };
    const offsets = [0, 4, 31, 33, 71, 73];
    const finish = () => {
      timer = null;
      runButton.disabled = false;
      runButton.textContent = 'Run it again';
      summary.textContent = `Job closed at ${clock(offsets[5])}. Three handovers, each recorded, with proof of delivery kept on file.`;
    };
    const run = () => {
      items.forEach(item => { delete item.dataset.state; item.querySelector('time')?.remove(); });
      runButton.disabled = true;
      let index = 0;
      const advance = () => {
        if (index > 0) items[index - 1].dataset.state = 'done';
        if (index === items.length) return finish();
        const item = items[index];
        item.dataset.state = 'active';
        const time = document.createElement('time');
        time.textContent = clock(offsets[index]);
        item.prepend(time);
        summary.textContent = `${item.querySelector('strong').textContent} at ${clock(offsets[index])}.`;
        index += 1;
        timer = setTimeout(advance, reduceMotion.matches ? 0 : 900);
      };
      advance();
    };
    runButton.hidden = false;
    runButton.addEventListener('click', () => { if (!timer) run(); });
  }

  // 5. Home page console: the sample job loops quietly while the console is on screen.
  const consoleJob = $('[data-console-job]');
  if (consoleJob && !reduceMotion.matches) {
    const stages = [...consoleJob.querySelectorAll('.console-track li')];
    const status = $('[data-console-status]', consoleJob);
    const times = ['09:02', '09:06', '09:33', '09:35', '10:13', '10:15'];
    let step = -1, visible = true, loop = null;
    const tick = () => {
      if (!visible || document.hidden) return;
      step = (step + 1) % (stages.length + 1);
      if (step === stages.length) { stages.forEach(li => { delete li.dataset.state; }); status.textContent = 'Job closed and recorded. Starting the next one'; return; }
      stages.forEach((li, i) => { if (i < step) li.dataset.state = 'done'; else if (i === step) li.dataset.state = 'active'; else delete li.dataset.state; });
      status.textContent = `${stages[step].textContent} at ${times[step]}`;
    };
    if ('IntersectionObserver' in window) new IntersectionObserver(entries => { visible = entries[0].isIntersecting; }).observe(consoleJob);
    loop = setInterval(tick, 1300);
    tick();
    reduceMotion.addEventListener('change', event => { if (event.matches) clearInterval(loop); });
  }

  function pulse(element) {
    if (reduceMotion.matches || typeof element.animate !== 'function') return;
    element.animate([{ opacity: .55, transform: 'translateY(4px)' }, { opacity: 1, transform: 'translateY(0)' }], { duration: 320, easing: 'cubic-bezier(.22,1,.36,1)' });
  }
})();
