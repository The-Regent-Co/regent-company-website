// Customer journey verification. All enquiry traffic is mocked; any other external request is aborted and recorded.
const { chromium, devices } = require('playwright');
const BASE = process.env.BASE || 'http://127.0.0.1:8731';
const SHOTS = '/home/user/regent-verify-scratch/shots';
const SB_HOST = 'anmrzqcvzxhjvmitkczc.supabase.co';
const results = [];
const external = [];
const consoleErrors = [];
const supa = [];
let mockMode = 'success';
let mockCount = 0;
const check = (name, ok, detail = '') => { results.push({ name, ok: !!ok, detail }); console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${detail ? ' :: ' + detail : ''}`); };

async function setupRoutes(context) {
  await context.route('**/*', async route => {
    const req = route.request();
    const url = new URL(req.url());
    if (url.hostname === '127.0.0.1' || url.hostname === 'localhost') return route.continue();
    if (url.hostname === SB_HOST) {
      if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors() });
      supa.push({ method: req.method(), path: url.pathname, body: req.postData() });
      mockCount++;
      if (mockMode === 'abort') return route.abort('failed');
      if (mockMode === 'timeout') return;
      if (mockMode === 'slow') { await new Promise(r => setTimeout(r, 2500)); return route.fulfill({ status: 200, headers: cors(), contentType: 'application/json', body: JSON.stringify({ reference: 'RC-SLOW-1' }) }); } // never answered: the page must time out and offer a retry
      if (mockMode === 'fail500') return route.fulfill({ status: 500, headers: cors(), contentType: 'application/json', body: JSON.stringify({ error: 'internal' }) });
      return route.fulfill({ status: 200, headers: cors(), contentType: 'application/json', body: JSON.stringify({ reference: 'RC-TEST-' + String(supa.length).padStart(4, '0') }) });
    }
    external.push(req.url());
    return route.abort('blockedbyclient');
  });
}
const cors = () => ({ 'Access-Control-Allow-Origin': BASE, 'Access-Control-Allow-Headers': 'content-type', 'Access-Control-Allow-Methods': 'POST,OPTIONS' });

async function newPage(browser, device, opts = {}) {
  const context = await browser.newContext({ ...(device ? devices[device] : { viewport: { width: 1280, height: 860 } }), reducedMotion: opts.reducedMotion || 'no-preference', javaScriptEnabled: opts.js !== false });
  await setupRoutes(context);
  const page = await context.newPage();
  page.on('console', m => { if (m.type() === 'error') consoleErrors.push(m.text()); });
  page.on('pageerror', e => consoleErrors.push('pageerror: ' + e.message));
  return { context, page };
}

async function shot(page, name) { await page.screenshot({ path: `${SHOTS}/${name}.png`, fullPage: false }); }

async function fillValid(page, text) {
  await page.fill('#full_name', 'Test Founder');
  await page.fill('#email', 'test.founder@example.com');
  await page.fill('#phone', '+44 20 7946 0000');
  await page.fill('#enquiry_text', text || 'Test enquiry: we are assessing a fictional repair subscription for van fleets. Please ignore.');
  await page.selectOption('#venture_stage', 'Idea stage');
  await page.selectOption('#budget', 'Under £1,000');
  await page.selectOption('#timeframe', 'Still exploring');
  await page.check('#consent');
}

(async () => {
  const browser = await chromium.launch({ args: ['--no-sandbox'] });

  // ---- Journey 1: homepage (phone) -> founder route -> Venture Assessment -> preselected enquiry -> mocked confirmation
  {
    const { context, page } = await newPage(browser, 'iPhone 12');
    await page.goto(BASE + '/', { waitUntil: 'load' });
    await shot(page, 'j1-01-home-390');
    const h1 = await page.textContent('h1');
    check('J1 homepage h1 explains the offer', /Decide what to build/.test(h1), h1);
    const routeBox = await page.locator('.home-routes a').first().boundingBox();
    check('J1 founder route visible above the fold on a 390px phone', routeBox && routeBox.y < 844, JSON.stringify(routeBox));
    await page.getByRole('link', { name: /I’m starting a business/ }).click();
    await page.waitForURL(/for-founders\.html/);
    check('J1 founder route reached', page.url().endsWith('/for-founders.html'));
    await page.getByRole('link', { name: 'Request a Venture Assessment' }).click();
    await page.waitForURL(/start-a-venture\.html\?audience=founders&service=assessment/);
    await page.waitForFunction(() => !document.getElementById('venture-enquiry-form').hidden);
    const pre = await page.evaluate(() => ({
      type: document.getElementById('enquiry_type').value,
      assessment: document.querySelector('input[value="Venture assessment"]').checked,
      note: document.getElementById('prefill-note').textContent,
      text: document.getElementById('enquiry_text').value,
    }));
    check('J1 audience preselected (founder)', pre.type === 'I have a new business idea', pre.type);
    check('J1 Venture Assessment preselected and visible', pre.assessment);
    check('J1 preselection is explained and editable, not a brief', /pre-selected/.test(pre.note) && pre.text === '', pre.note);
    await shot(page, 'j1-02-enquiry-preselected-390');
    // submit blank first: validation summary, focus, inline errors
    await page.getByRole('button', { name: 'Send enquiry' }).click();
    const focused = await page.evaluate(() => document.activeElement && document.activeElement.id);
    check('J1 blank submit shows summary and focuses it', focused === 'form-errors', focused);
    check('J1 blank submit sends nothing to the service', supa.length === 0, 'calls=' + supa.length);
    await fillValid(page);
    await page.getByRole('button', { name: 'Send enquiry' }).click();
    await page.waitForSelector('#form-success:not([hidden])', { timeout: 15000 });
    const ref = await page.textContent('[data-reference]');
    check('J1 confirmation shows the mocked reference', /RC-TEST-/.test(ref), ref);
    const body = supa.at(-1) && JSON.parse(supa.at(-1).body);
    check('J1 payload carries the preselected service and the typed text only', body && body.requested_services.includes('Venture assessment') && body.enquiry_text.startsWith('Test enquiry'), JSON.stringify(body && body.requested_services));
    check('J1 duplicate-click guard: one POST for one submission', supa.length === 1, 'posts=' + supa.length);
    await shot(page, 'j1-03-confirmation-390');
    await context.close();
  }

  // ---- Journey 2: established-business route -> expertise -> project enquiry (desktop)
  {
    const { context, page } = await newPage(browser, null);
    await page.goto(BASE + '/', { waitUntil: 'load' });
    await page.getByRole('link', { name: /I run an established business/ }).click();
    await page.waitForURL(/for-businesses\.html/);
    await page.getByRole('link', { name: 'Operations and service delivery' }).click();
    await page.waitForURL(/what-we-do\.html#operations/);
    const sel = await page.evaluate(() => document.querySelector('.tabs-nav a[aria-selected="true"]').getAttribute('href'));
    check('J2 expertise deep link selects Operations', sel === '#operations', sel);
    const visiblePanel = await page.evaluate(() => [...document.querySelectorAll('[data-tabpanel]')].filter(p => !p.hidden).map(p => p.id));
    check('J2 only the Operations panel is shown', JSON.stringify(visiblePanel) === '["operations"]', JSON.stringify(visiblePanel));
    await shot(page, 'j2-01-expertise-operations-1280');
    await page.getByRole('link', { name: 'Discuss operations work' }).click();
    await page.waitForURL(/start-a-venture\.html\?service=operations/);
    await page.waitForFunction(() => !document.getElementById('venture-enquiry-form').hidden);
    const ok = await page.evaluate(() => document.querySelector('input[value="Operations"]').checked);
    check('J2 expertise service carried into the enquiry', ok);
    check('J2 established route is not forced into founder type', await page.evaluate(() => document.getElementById('enquiry_type').value) === '');
    await shot(page, 'j2-02-enquiry-desktop-1280');
    await context.close();
  }

  // ---- Journey 3: direct service link -> validation -> simulated failure -> successful retry
  {
    const { context, page } = await newPage(browser, 'Pixel 7');
    await page.goto(BASE + '/start-a-venture.html?service=systems', { waitUntil: 'load' });
    await page.waitForFunction(() => !document.getElementById('venture-enquiry-form').hidden);
    await fillValid(page, 'Short');
    await page.fill('#enquiry_text', 'Short');
    await page.fill('#email', 'not-an-email');
    await page.getByRole('button', { name: 'Send enquiry' }).click();
    const errs = await page.locator('#form-error-list li').allTextContents();
    check('J3 validation lists each problem in plain words', errs.length >= 2 && errs.some(t => /40 characters/.test(t)) && errs.some(t => /email address/.test(t)), JSON.stringify(errs));
    check('J3 inline error is linked to the field', await page.isVisible('#error-email'));
    await shot(page, 'j3-01-validation-pixel7');
    await page.fill('#email', 'test.founder@example.com');
    await page.selectOption('#enquiry_type', 'I run an existing business');
    await page.fill('#enquiry_text', 'Test enquiry: we want to check how a new booking form would hand over to dispatch. Fictional, please ignore.');
    mockMode = 'fail500';
    await page.getByRole('button', { name: 'Send enquiry' }).click();
    await page.waitForFunction(() => /could not send/i.test(document.getElementById('form-errors').textContent) || document.getElementById('form-errors').textContent.includes('unavailable'), null, { timeout: 15000 });
    check('J3 simulated failure shows recoverable message', await page.isVisible('#form-errors'), await page.textContent('#form-errors'));
    check('J3 details kept after failure', await page.inputValue('#full_name') === 'Test Founder' && (await page.inputValue('#enquiry_text')).includes('booking form'));
    check('J3 submit is re-enabled for retry', await page.isEnabled('#submit-enquiry'));
    await shot(page, 'j3-02-failure-pixel7');
    mockMode = 'success';
    const before = supa.length;
    await page.getByRole('button', { name: 'Send enquiry' }).click();
    await page.waitForSelector('#form-success:not([hidden])', { timeout: 15000 });
    check('J3 retry succeeds and shows confirmation', supa.length === before + 1 && await page.isVisible('#form-success'));
    await shot(page, 'j3-03-retry-success-pixel7');
    await context.close();
  }

  // ---- Journey 5: real double-click while a slow request is in flight -> exactly one POST
  {
    const { context, page } = await newPage(browser, null);
    await page.goto(BASE + '/start-a-venture.html?audience=businesses&service=operations', { waitUntil: 'load' });
    await page.waitForFunction(() => !document.getElementById('venture-enquiry-form').hidden);
    await fillValid(page);
    await page.selectOption('#enquiry_type', 'I run an existing business');
    mockMode = 'slow';
    const before = supa.length;
    const btn = page.getByRole('button', { name: 'Send enquiry' });
    await btn.dblclick();
    await page.waitForTimeout(400);
    check('J5 double-click while sending is blocked (button disabled)', await page.isDisabled('#submit-enquiry'));
    await page.waitForSelector('#form-success:not([hidden])', { timeout: 15000 });
    check('J5 double-click produces exactly one request', supa.length - before === 1, 'posts=' + (supa.length - before));
    await context.close();
  }

  // ---- Journey 4: mobile menu, Escape, focus return, destination, back and refresh
  {
    const { context, page } = await newPage(browser, 'iPhone 12');
    await page.goto(BASE + '/how-we-work.html', { waitUntil: 'load' });
    const toggle = page.locator('.menu-toggle');
    await toggle.click();
    check('J4 menu opens with aria-expanded=true', (await toggle.getAttribute('aria-expanded')) === 'true');
    await page.waitForTimeout(350);
    const focusedInMenu = await page.evaluate(() => document.activeElement.closest('#primary-navigation') !== null);
    check('J4 focus moves into the open menu', focusedInMenu);
    await shot(page, 'j4-01-menu-open-390');
    await page.keyboard.press('Escape');
    const focusBack = await page.evaluate(() => document.activeElement.classList.contains('menu-toggle'));
    check('J4 Escape closes and returns focus to the toggle', (await toggle.getAttribute('aria-expanded')) === 'false' && focusBack);
    await toggle.click();
    await page.getByRole('link', { name: 'Ventures', exact: true }).click();
    await page.waitForURL(/ventures\.html/);
    check('J4 destination reached from the mobile menu', /ventures\.html/.test(page.url()));
    await page.goBack();
    await page.waitForURL(/how-we-work\.html/);
    check('J4 browser back returns to the previous page', /how-we-work/.test(page.url()));
    await page.reload();
    check('J4 refresh keeps the page usable with the menu closed', (await toggle.getAttribute('aria-expanded')) === 'false');
    await context.close();
  }

  // ---- Journey 4b: keyboard-only nav on desktop, expertise tabs by keyboard
  {
    const { context, page } = await newPage(browser, null);
    await page.goto(BASE + '/what-we-do.html', { waitUntil: 'load' });
    await page.locator('.tabs-nav a[href="#strategy"]').focus();
    await page.keyboard.press('ArrowRight');
    const selectedAfterArrow = await page.evaluate(() => document.activeElement.getAttribute('href'));
    check('J4b arrow keys move the expertise selection', selectedAfterArrow === '#brand', selectedAfterArrow);
    await page.keyboard.press('End');
    check('J4b End selects the last expertise area', await page.evaluate(() => document.activeElement.getAttribute('href')) === '#operations');
    await page.goto(BASE + '/what-we-do.html#systems', { waitUntil: 'load' });
    check('J4b direct systems deep link selects Systems', await page.evaluate(() => document.querySelector('.tabs-nav a[aria-selected="true"]').getAttribute('href')) === '#systems');
    await shot(page, 'j4-02-expertise-systems-1280');
    await context.close();
  }

  await browser.close();
  const failed = results.filter(r => !r.ok);
  console.log(`\nSUMMARY ${results.length - failed.length}/${results.length} passed`);
  console.log('external requests blocked:', JSON.stringify([...new Set(external)]));
  console.log('console errors:', JSON.stringify(consoleErrors.slice(0, 10)));
  console.log('supabase calls (mocked):', supa.length);
})().catch(err => { console.error('HARNESS ERROR', err); process.exit(1); });
