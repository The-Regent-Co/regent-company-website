// Motion is progressive: the base document stays visible without JavaScript.
const motionPreference = window.matchMedia('(prefers-reduced-motion: reduce)');
const activeMotion = new Set();
const motionEase = 'cubic-bezier(.22,1,.36,1)';
const playMotion = (element, keyframes, options = {}) => {
  if (!element || motionPreference.matches || element.contains(document.activeElement) || typeof element.animate !== 'function') return null;
  element.dataset.motionElement = '';
  const animation = element.animate(keyframes, {
    duration: 520, easing: motionEase, fill: 'backwards', ...options,
  });
  activeMotion.add(animation);
  const release = () => activeMotion.delete(animation);
  animation.addEventListener('finish', release, { once: true });
  animation.addEventListener('cancel', release, { once: true });
  return animation;
};
const revealMotion = (element, delay = 0, distance = 18, duration = 520) => playMotion(element, [
  { opacity: 0, transform: `translateY(${distance}px)` },
  { opacity: 1, transform: 'translateY(0)' },
], { delay, duration });
motionPreference.addEventListener('change', event => {
  if (event.matches) [...activeMotion].forEach(animation => animation.cancel());
});
// Keyboard focus must never wait for an entrance effect.
document.addEventListener('focusin', event => {
  [...activeMotion].forEach(animation => {
    const target = animation.effect?.target;
    if (target instanceof Element && target.contains(event.target)) animation.cancel();
  });
});

const menuButton = document.querySelector('.menu-toggle');
const nav = document.querySelector('.site-header .nav-links');
const setMenuState = (open, restoreFocus = false) => {
  if (!menuButton || !nav) return;
  nav.classList.toggle('open', open);
  menuButton.setAttribute('aria-expanded', String(open));
  menuButton.setAttribute('aria-label', open ? 'Close navigation' : 'Open navigation');
  document.body.classList.toggle('menu-open', open);
  [nav, ...nav.querySelectorAll('a')].forEach(element => element.getAnimations?.().forEach(animation => animation.cancel()));
  if (open) {
    revealMotion(nav, 0, -10, 240);
    nav.querySelectorAll('a').forEach((link, index) => revealMotion(link, 35 + index * 28, 7, 260));
  }
  if (open) nav.querySelector('a')?.focus({ preventScroll: true });
  if (restoreFocus) menuButton.focus();
};
if (menuButton && nav) {
  nav.id ||= 'primary-navigation';
  menuButton.setAttribute('aria-controls', nav.id);
  menuButton.addEventListener('click', () => setMenuState(menuButton.getAttribute('aria-expanded') !== 'true'));
  nav.querySelectorAll('a').forEach(link => link.addEventListener('click', () => setMenuState(false)));
  document.addEventListener('click', event => {
    if (menuButton.getAttribute('aria-expanded') === 'true' && !nav.contains(event.target) && !menuButton.contains(event.target)) setMenuState(false);
  });
  document.addEventListener('keydown', event => {
    if (event.key === 'Escape' && menuButton.getAttribute('aria-expanded') === 'true') setMenuState(false, true);
  });
  window.addEventListener('resize', () => { if (window.innerWidth > 1000) setMenuState(false); });
  // The menu is not modal: moving focus out of the header closes it, so keyboard users are never stranded.
  document.addEventListener('focusin', event => {
    if (menuButton.getAttribute('aria-expanded') === 'true' && !nav.contains(event.target) && !menuButton.contains(event.target)) setMenuState(false);
  });
  document.documentElement.classList.add('nav-enhanced');
}
// Liquid-glass header: translucent once the page scrolls. The opaque background in CSS remains the fallback.
const siteHeader = document.querySelector('.site-header');
if (siteHeader) {
  const updateHeaderState = () => siteHeader.classList.toggle('is-scrolled', window.scrollY > 8);
  window.addEventListener('scroll', updateHeaderState, { passive: true });
  updateHeaderState();
}
document.querySelectorAll('[data-year]').forEach(element => { element.textContent = new Date().getFullYear(); });
// Progressive enhancement: without JavaScript every capability remains readable.
document.querySelectorAll('[data-tabs]').forEach(group => {
  const links = [...group.querySelectorAll('[data-tab]')];
  const panels = [...group.querySelectorAll('[data-tabpanel]')];
  const nav = group.querySelector('[data-tabs-nav]');
  if (!nav || !links.length || links.length !== panels.length) return;
  nav.setAttribute('role', 'tablist');
  nav.setAttribute('aria-label', 'Explore our expertise');
  const indicator = document.createElement('span');
  indicator.className = 'tab-indicator';
  indicator.setAttribute('aria-hidden', 'true');
  nav.append(indicator);
  nav.dataset.enhancedTabs = '';
  const positionIndicator = () => {
    const selected = links.find(item => item.getAttribute('aria-selected') === 'true');
    if (!selected) return;
    indicator.style.width = selected.offsetWidth + 'px';
    indicator.style.transform = `translate(${selected.offsetLeft}px, ${selected.offsetTop + selected.offsetHeight - 3}px)`;
  };
  const activate = (link, focus = false, updateUrl = false) => {
    const target = link.hash.slice(1);
    const previous = links.find(item => item.getAttribute('aria-selected') === 'true');
    links.forEach(item => {
      const selected = item === link;
      item.setAttribute('role', 'tab');
      item.setAttribute('aria-controls', item.hash.slice(1));
      item.setAttribute('aria-selected', String(selected));
      item.tabIndex = selected ? 0 : -1;
    });
    positionIndicator();
    if (previous && previous !== link) {
      panels.forEach(panel => panel.getAnimations?.().forEach(animation => animation.cancel()));
      revealMotion(panels.find(panel => panel.id === target), 0, 10, 280);
    }
    panels.forEach(panel => {
      panel.setAttribute('role', 'tabpanel');
      panel.setAttribute('aria-labelledby', 'tab-' + panel.id);
      panel.hidden = panel.id !== target;
    });
    if (focus) link.focus();
    if (updateUrl) history.replaceState(null, '', '#' + target);
  };
  links.forEach((link, index) => {
    link.addEventListener('click', event => { event.preventDefault(); activate(link, false, true); });
    link.addEventListener('keydown', event => {
      let target;
      if (event.key === 'ArrowRight') target = (index + 1) % links.length;
      else if (event.key === 'ArrowLeft') target = (index - 1 + links.length) % links.length;
      else if (event.key === 'Home') target = 0;
      else if (event.key === 'End') target = links.length - 1;
      else if (event.key === ' ' || event.key === 'Enter') target = index;
      else return;
      event.preventDefault();
      activate(links[target], true, true);
    });
  });
  const fromHash = () => links.find(link => link.hash === location.hash);
  activate(fromHash() || links[0]);
  window.addEventListener('hashchange', () => { const link = fromHash(); if (link) activate(link); });
  window.addEventListener('resize', positionIndicator);
  document.fonts?.ready.then(positionIndicator);
  if ('ResizeObserver' in window) {
    const tabResizeObserver = new ResizeObserver(positionIndicator);
    tabResizeObserver.observe(nav);
    links.forEach(link => tabResizeObserver.observe(link));
  }
});

const startPageMotion = () => {
  if (motionPreference.matches || document.body.matches('.document-page,.error-page')) return;
  const headline = document.querySelector('.home-proposition h1');
  if (headline) {
    const fragment = document.createDocumentFragment();
    let wordIndex = 0;
    headline.textContent.split(/(\s+)/).forEach(token => {
      if (!token) return;
      if (/^\s+$/.test(token)) { fragment.append(document.createTextNode(token)); return; }
      const mask = document.createElement('span');
      const word = document.createElement('span');
      mask.className = 'motion-word-mask';
      word.className = 'motion-word';
      word.textContent = token;
      mask.append(word);
      fragment.append(mask);
      word.dataset.wordIndex = String(wordIndex++);
    });
    headline.replaceChildren(fragment);
    headline.querySelectorAll('.motion-word').forEach((word, index) => playMotion(word, [
      { transform: 'translateY(105%)' },
      { transform: 'translateY(0)' },
    ], { duration: 620, delay: 60 + index * 65 }));
    // The opening paragraph is the largest text on the page: it never starts fully transparent, so it counts as painted at once.
    playMotion(document.querySelector('.home-proposition>p'), [
      { opacity: .25, transform: 'translateY(18px)' },
      { opacity: 1, transform: 'translateY(0)' },
    ], { delay: 230 });
    revealMotion(document.querySelector('.home-proposition>.btn'), 320, 12);
    document.querySelectorAll('.home-routes>*').forEach((item, index) => revealMotion(item, 330 + index * 85, 14));
  } else {
    document.querySelectorAll('.page-intro .container>*,.route-intro-copy>*,.about-introduction .container>h1,.approach-introduction .container>*')
      .forEach((element, index) => revealMotion(element, Math.min(index, 3) * 75, 16, 480));
  }
  if (!('IntersectionObserver' in window)) return;
  const selector = '.hero-console,.systems-grid>li,.demo-panel,.build-facts>div,.service-index>div,.relationship-list>article,.working-rules>li,.decision-row,.plain-list>.plain-row,.client-entry,.project-row,.contact-grid>article,.note-layout,.scope-note-layout,.about-profile';
  const observer = new IntersectionObserver(entries => {
    entries.filter(entry => entry.isIntersecting).forEach((entry, index) => {
      observer.unobserve(entry.target);
      entry.target.dataset.revealState = 'played';
      revealMotion(entry.target, Math.min(index, 3) * 65, 20, 560);
    });
  }, { threshold: .08, rootMargin: '0px 0px -32px 0px' });
  document.querySelectorAll(selector).forEach(element => {
    element.dataset.revealState = 'ready';
    observer.observe(element);
  });
  motionPreference.addEventListener('change', event => { if (event.matches) observer.disconnect(); });
  window.addEventListener('beforeprint', () => [...activeMotion].forEach(animation => animation.cancel()));
};
startPageMotion();
// How we work: each stage is marked reached as it comes into view. Content stays visible without JavaScript or with reduced motion.
const processList = document.querySelector('.process-narrative');
if (processList && !motionPreference.matches && 'IntersectionObserver' in window) {
  processList.classList.add('is-enhanced');
  const stepObserver = new IntersectionObserver(entries => {
    entries.forEach(entry => {
      if (!entry.isIntersecting) return;
      entry.target.dataset.reached = '';
      stepObserver.unobserve(entry.target);
    });
  }, { rootMargin: '0px 0px -35% 0px' });
  [...processList.children].forEach(step => stepObserver.observe(step));
  motionPreference.addEventListener('change', event => {
    if (event.matches) processList.classList.remove('is-enhanced');
  });
}

// Liquid glass: real refraction over the home hero and the footer skyline, started once the page
// has loaded so it never competes with first paint. Without WebGL2, or with reduced transparency,
// the CSS frosted glass stays in place.
const startGlass = () => {
  if (typeof window.LiquidGlass !== 'function' || window.matchMedia('(prefers-reduced-transparency: reduce)').matches) return;
  const hero = document.querySelector('.home-opening');
  if (hero) {
    const narrow = window.matchMedia('(max-width: 800px)');
    const heroBackground = () => narrow.matches
      ? { image: 'assets/hero-backdrop.webp', left: 0, fade: 0, opacity: 0.4, position: [0.78, 0.5] }
      : { image: 'assets/hero-backdrop.webp', left: 0.36, fade: 0.42, opacity: 1, position: [0.6, 0.5] };
    const heroGlass = window.LiquidGlass(hero, { tint: 0.42, background: heroBackground() });
    narrow.addEventListener('change', () => heroGlass.set({ background: heroBackground() }));
  }
  const footer = document.querySelector('.site-footer');
  if (footer && footer.querySelector('[data-glass]')) {
    window.LiquidGlass(footer, { tint: 0.5, rimWidth: 30, background: { image: 'assets/footer-skyline.webp', position: [0.5, 1] } });
  }
};
if (document.readyState === 'complete') startGlass();
else window.addEventListener('load', () => (window.requestIdleCallback || setTimeout)(startGlass), { once: true });

// Rising footer: once the page content reaches its end it holds still (sticky), and the footer slides
// up over it like a sheet. A frosted glass strip along the footer's top edge blurs what it covers and
// the content dims as it is covered. Off with reduced motion; without JavaScript the page scrolls normally.
const riseFooter = () => {
  const footer = document.querySelector('.site-footer');
  const main = document.querySelector('main');
  // Never on pages with a form: the footer must not slide over a Send button.
  if (!footer || !main || motionPreference.matches || main.querySelector('form')) return;
  const root = document.documentElement;
  root.classList.add('footer-rise');
  let queued = false;
  const pin = () => { main.style.top = `${Math.min(0, window.innerHeight - main.offsetHeight)}px`; };
  const update = () => {
    queued = false;
    const vh = window.innerHeight;
    const risen = Math.max(0, Math.min(vh - footer.getBoundingClientRect().top, footer.offsetHeight));
    main.style.setProperty('--cover', (risen / Math.max(footer.offsetHeight, 1) * 0.55).toFixed(3));
  };
  const request = () => { if (!queued) { queued = true; requestAnimationFrame(update); } };
  const resize = () => { pin(); request(); };
  new ResizeObserver(resize).observe(main);
  window.addEventListener('resize', resize);
  window.addEventListener('scroll', request, { passive: true });
  motionPreference.addEventListener('change', event => {
    if (!event.matches) return;
    window.removeEventListener('scroll', request);
    main.style.top = ''; main.style.removeProperty('--cover');
    root.classList.remove('footer-rise');
  });
  resize();
};
riseFooter();
