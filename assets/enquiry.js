// Project enquiry form. Progressive enhancement: without this script the form stays hidden
// and the visible email route on the page is the way to get in touch.
(() => {
  'use strict';
  const ENDPOINT = 'https://anmrzqcvzxhjvmitkczc.supabase.co/functions/v1/regent-venture-enquiries';
  const TIMEOUT_MS = 20000;
  const CONTACT = 'enquiries@regentcompany.co.uk';
  const form = document.getElementById('venture-enquiry-form');
  if (!form) return;

  const success = document.getElementById('form-success');
  const successReference = success?.querySelector('[data-reference]');
  const referenceLine = success?.querySelector('[data-reference-line]');
  const summary = document.getElementById('form-errors');
  const summaryTitle = summary?.querySelector('h2');
  const summaryList = document.getElementById('form-error-list');
  const status = document.getElementById('form-status');
  const submit = document.getElementById('submit-enquiry');
  const prefillNote = document.getElementById('prefill-note');
  const sendAnother = document.getElementById('send-another');
  const startedField = form.elements.form_started_at;
  const params = new URLSearchParams(location.search);
  let busy = false;
  let attempted = false;

  // Presets from the page the visitor came from. They are visible, editable and never a brief.
  const AUDIENCE = { founders: 'I have a new business idea', businesses: 'I run an existing business' };
  const SERVICE = {
    assessment: 'Venture assessment',
    strategy: 'Strategy',
    branding: 'Branding',
    systems: 'Business systems',
    operations: 'Operations',
  };

  const value = name => (form.elements[name]?.value ?? '');
  const serviceBoxes = () => [...form.querySelectorAll('input[name="requested_services"]')];
  const checkedServices = () => serviceBoxes().filter(box => box.checked).map(box => box.value);

  const applyPresets = () => {
    const applied = [];
    const select = form.elements.enquiry_type;
    const audienceValue = AUDIENCE[params.get('audience')];
    if (audienceValue && select && !select.value && [...select.options].some(option => option.value === audienceValue)) {
      select.value = audienceValue;
      applied.push(params.get('audience') === 'founders' ? 'starting a business' : 'running an established business');
    }
    const serviceValue = SERVICE[params.get('service')];
    const box = serviceBoxes().find(item => item.value === serviceValue);
    if (box && !box.checked) {
      box.checked = true;
      applied.push(box.closest('label').textContent.trim());
    }
    if (applied.length && prefillNote) {
      prefillNote.textContent = `We pre-selected ${applied.join(' and ')} from the page you came from. Check or change anything below before you send.`;
      prefillNote.hidden = false;
    }
  };

  // Messages say what is wrong and what to do, in the order the fields appear on the page.
  const checks = [
    { name: 'full_name', anchor: 'full_name', message: () => (value('full_name').trim().length >= 2 ? '' : 'Enter your full name.') },
    { name: 'email', anchor: 'email', message: () => (/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(value('email').trim()) ? '' : 'Enter an email address we can reply to, such as name@company.co.uk.') },
    { name: 'phone', anchor: 'phone', message: () => (value('phone').replace(/\D/g, '').length >= 7 ? '' : 'Enter a phone number we can call, including the area or country code.') },
    { name: 'enquiry_type', anchor: 'enquiry_type', message: () => (value('enquiry_type') ? '' : 'Choose the option that best describes you.') },
    { name: 'venture_stage', anchor: 'venture_stage', message: () => (value('venture_stage') ? '' : 'Choose the stage your business or idea has reached.') },
    { name: 'requested_services', anchor: 'services-field', message: () => (checkedServices().length ? '' : 'Choose at least one area you need help with.') },
    {
      name: 'enquiry_text', anchor: 'enquiry_text', message: () => {
        const text = value('enquiry_text').trim();
        if (!text) return 'Describe the business, problem or idea, so we can understand the work.';
        if (text.length < 40) return `Add a little more detail. We need at least 40 characters (you have ${text.length}).`;
        return '';
      },
    },
    { name: 'budget', anchor: 'budget', message: () => (value('budget') ? '' : 'Choose an approximate budget, or “Not yet determined”.') },
    { name: 'timeframe', anchor: 'timeframe', message: () => (value('timeframe') ? '' : 'Choose when you would like to start or launch.') },
    { name: 'consent', anchor: 'consent', message: () => (form.elements.consent?.checked ? '' : 'Tick the box to confirm we may contact you about this enquiry.') },
  ];

  const errorElement = name => document.getElementById('error-' + name);

  const setFieldError = (check, message) => {
    const error = errorElement(check.name);
    const controls = check.name === 'requested_services'
      ? serviceBoxes()
      : [form.elements[check.name]].filter(Boolean);
    if (error) {
      error.textContent = message;
      error.hidden = !message;
    }
    controls.forEach(control => {
      if (message) control.setAttribute('aria-invalid', 'true');
      else control.removeAttribute('aria-invalid');
    });
  };

  const validate = () => checks
    .map(check => ({ check, message: check.message() }))
    .filter(item => item.message);

  const renderSummary = problems => {
    summaryTitle.textContent = 'Please check the form';
    summaryList.replaceChildren(...problems.map(({ check, message }) => {
      const item = document.createElement('li');
      const link = document.createElement('a');
      link.href = '#' + check.anchor;
      link.textContent = message;
      item.append(link);
      return item;
    }));
    summary.hidden = false;
    summary.focus();
  };

  const hideSummary = () => {
    summary.hidden = true;
    summaryList.replaceChildren();
  };

  const showFailure = message => {
    summaryTitle.textContent = 'We could not send your enquiry';
    const item = document.createElement('li');
    item.textContent = message + ' Your details are still in the form.';
    summaryList.replaceChildren(item);
    summary.hidden = false;
    summary.focus();
  };

  const clearFieldErrors = () => checks.forEach(check => setFieldError(check, ''));

  checks.forEach(check => {
    const controls = check.name === 'requested_services' ? serviceBoxes() : [form.elements[check.name]].filter(Boolean);
    controls.forEach(control => control.addEventListener(control.type === 'checkbox' || control.tagName === 'SELECT' ? 'change' : 'input', () => {
      if (!attempted) return;
      setFieldError(check, check.message());
    }));
  });

  const setBusy = on => {
    busy = on;
    submit.disabled = on;
    submit.setAttribute('aria-busy', String(on));
    submit.textContent = on ? 'Sending…' : 'Send enquiry';
  };

  const messageForResponse = (statusCode, data) => {
    if (statusCode === 429) return 'Too many enquiries have been sent from this connection. Wait a few minutes, then try again.';
    if (statusCode >= 500) return `The enquiry service is unavailable right now. Try again in a few minutes, or email ${CONTACT}.`;
    if (statusCode >= 400 && typeof data.error === 'string' && data.error.length > 0 && data.error.length < 200) return data.error;
    return `We could not send your enquiry. Try again, or email ${CONTACT}.`;
  };

  const send = async payload => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
    let response;
    try {
      response = await fetch(ENDPOINT, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
        signal: controller.signal,
        credentials: 'omit',
        cache: 'no-store',
        referrerPolicy: 'no-referrer',
      });
    } catch (error) {
      if (error && error.name === 'AbortError') throw new Error('The enquiry service did not respond in time.');
      throw new Error('We could not reach the enquiry service. Check your connection.');
    } finally {
      clearTimeout(timer);
    }
    let data = {};
    try { data = await response.json(); } catch { data = {}; }
    if (!response.ok) throw new Error(messageForResponse(response.status, data));
    return data;
  };

  const buildPayload = () => {
    const sourceUrl = new URL(location.href);
    sourceUrl.search = '';
    sourceUrl.hash = '';
    return {
      action: 'submit',
      full_name: value('full_name'),
      email: value('email'),
      phone: value('phone'),
      company_name: value('company_name'),
      website: value('website'),
      enquiry_type: value('enquiry_type'),
      venture_stage: value('venture_stage'),
      requested_services: checkedServices(),
      enquiry_text: value('enquiry_text'),
      budget: value('budget'),
      timeframe: value('timeframe'),
      consent: form.elements.consent.checked,
      company_fax: value('company_fax'),
      form_started_at: Number(value('form_started_at')),
      source_url: sourceUrl.href,
    };
  };

  const showSuccess = data => {
    const reference = typeof data.reference === 'string' ? data.reference.slice(0, 40) : '';
    if (successReference) successReference.textContent = reference;
    if (referenceLine) referenceLine.hidden = !reference;
    hideSummary();
    if (status) status.textContent = '';
    form.hidden = true;
    success.hidden = false;
    success.focus({ preventScroll: false });
  };

  form.addEventListener('submit', async event => {
    event.preventDefault();
    if (busy) return;
    attempted = true;
    const problems = validate();
    clearFieldErrors();
    problems.forEach(({ check, message }) => setFieldError(check, message));
    if (problems.length) {
      renderSummary(problems);
      return;
    }
    hideSummary();
    setBusy(true);
    status.textContent = 'Sending your enquiry. This can take a few seconds.';
    try {
      const data = await send(buildPayload());
      form.reset();
      if (startedField) startedField.value = String(Date.now());
      setBusy(false);
      showSuccess(data || {});
    } catch (error) {
      setBusy(false);
      status.textContent = '';
      showFailure(error.message || `We could not send your enquiry. Try again, or email ${CONTACT}.`);
    }
  });

  sendAnother?.addEventListener('click', () => {
    success.hidden = true;
    form.hidden = false;
    attempted = false;
    clearFieldErrors();
    form.elements.full_name?.focus();
  });

  // Reveal the form only when this script runs; otherwise the email route stays the way in.
  if (startedField) startedField.value = String(Date.now());
  applyPresets();
  form.hidden = false;
  submit.disabled = false;
})();
