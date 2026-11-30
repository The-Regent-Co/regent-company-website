(() => {
  'use strict';
  const AUTH_URL = 'https://anmrzqcvzxhjvmitkczc.supabase.co/auth/v1';
  const ENDPOINT = 'https://anmrzqcvzxhjvmitkczc.supabase.co/functions/v1/regent-venture-enquiries';
  const PUBLISHABLE_KEY = 'sb_publishable_Vx49qBswhnTo58pRILfz1A_hnTWNZPh';
  const STATUSES = ['New', 'Reviewing', 'Contacted', 'Qualified', 'Proposal Sent', 'In Progress', 'Closed', 'Not Proceeding'];
  const byId = id => document.getElementById(id);
  const loginBox = byId('admin-login'), loginForm = byId('admin-login-form'), loginFields = byId('admin-login-fields');
  const loginSubmit = byId('admin-login-submit'), loginStatus = byId('admin-login-status'), passwordInput = byId('admin-password');
  const dashboard = byId('admin-dashboard'), logoutButton = byId('admin-logout'), dashboardStatus = byId('admin-dashboard-status');
  const listEl = byId('enquiry-list'), detailEl = byId('enquiry-detail'), filter = byId('status-filter'), refreshButton = byId('refresh-enquiries');
  const mfaBox = byId('admin-mfa'), mfaTitle = byId('admin-mfa-title'), mfaInstructions = byId('admin-mfa-instructions');
  const factorField = byId('admin-factor-field'), factorSelect = byId('admin-factor'), enrollBox = byId('admin-mfa-enroll'), enrollButton = byId('admin-enroll');
  const setupBox = byId('admin-mfa-setup'), qrImage = byId('admin-totp-qr'), totpSecret = byId('admin-totp-secret');
  const mfaForm = byId('admin-mfa-form'), mfaFields = byId('admin-mfa-fields'), codeInput = byId('admin-mfa-code');
  const verifyButton = byId('admin-mfa-submit'), mfaStatus = byId('admin-mfa-status'), cancelButton = byId('admin-mfa-cancel');
  if ([loginForm, loginFields, loginSubmit, dashboard, mfaForm, mfaFields, verifyButton].some(node => !node)) return;
  // The host cannot set frame-ancestors from an HTML meta policy. Fail closed when framed.
  let framed = true;
  try { framed = window.top !== window.self; } catch { /* Cross-origin framing stays blocked. */ }
  if (framed) {
    loginForm.reset(); loginForm.hidden = true;
    const message = byId('admin-security-message');
    message.textContent = 'Open enquiry management directly in its own browser tab to sign in.';
    message.hidden = false;
    return;
  }
  // Remove credentials from older versions; this version never restores or stores a session.
  for (const name of ['sessionStorage', 'localStorage']) {
    try { for (const key of ['regent_admin_access', 'regent_admin_refresh']) window[name].removeItem(key); } catch {}
  }
  let generation = 0, session = null, phase = 'signed-out', controlApproved = false, mfaVerified = false;
  let factorId = '', selectedId = '', listVersion = 0, detailVersion = 0, refreshFlight = null;
  const requests = new Set(), uiTimers = new Set();
  class StaleOperation extends Error {}
  class HttpError extends Error {
    constructor(status, code = '') { super('Request failed'); this.status = status; this.code = code; }
  }
  const current = epoch => epoch === generation;
  const assertCurrent = epoch => { if (!current(epoch)) throw new StaleOperation(); };
  const text = value => String(value ?? '');
  const node = (tag, className = '', value) => {
    const result = document.createElement(tag);
    if (className) result.className = className;
    if (value !== undefined) result.textContent = text(value);
    return result;
  };
  const empty = (target, message) => target.replaceChildren(node('p', 'admin-empty', message));
  const status = (target, message, error = false) => { target.textContent = message; target.classList.toggle('error', error); };
  const dateText = value => { const date = new Date(value); return Number.isNaN(date.getTime()) ? 'Not recorded' : date.toLocaleString('en-GB'); };
  const tokenAal = token => {
    try { const part = token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/'); return JSON.parse(atob(part.padEnd(Math.ceil(part.length / 4) * 4, '='))).aal; }
    catch { return null; }
  };
  const clearSetup = () => { qrImage.removeAttribute('src'); qrImage.hidden = true; totpSecret.textContent = ''; setupBox.hidden = true; };
  const resetLocal = (message = '') => {
    generation += 1;
    for (const controller of requests) controller.abort();
    requests.clear();
    for (const timer of uiTimers) clearTimeout(timer);
    uiTimers.clear();
    session = null; refreshFlight = null; phase = 'signed-out'; controlApproved = false; mfaVerified = false;
    factorId = ''; selectedId = ''; listVersion += 1; detailVersion += 1;
    loginForm.reset(); mfaForm.reset(); passwordInput.value = ''; codeInput.value = '';
    factorSelect.replaceChildren(); factorSelect.disabled = false; clearSetup();
    empty(listEl, 'Sign in to view enquiries.'); empty(detailEl, 'Select an enquiry to review it.'); filter.value = 'All';
    status(dashboardStatus, ''); status(mfaStatus, ''); status(loginStatus, message);
    dashboard.hidden = true; mfaBox.hidden = true; loginBox.hidden = false; logoutButton.hidden = true;
    loginFields.disabled = false; loginSubmit.disabled = false; mfaFields.disabled = true; verifyButton.disabled = true; enrollButton.disabled = false;
    return generation;
  };
  const revokeToken = async (token, keepalive = false) => {
    if (!token) return true;
    const controller = new AbortController(), timeout = setTimeout(() => controller.abort(), 12000);
    try {
      const response = await fetch(`${AUTH_URL}/logout?scope=local`, {
        method: 'POST', headers: { apikey: PUBLISHABLE_KEY, Authorization: `Bearer ${token}` },
        cache: 'no-store', credentials: 'omit', referrerPolicy: 'no-referrer', signal: controller.signal, keepalive,
      });
      return response.ok;
    } catch { return false; }
    finally { clearTimeout(timeout); }
  };
  const signOut = async (message = 'Signed out.', keepalive = false) => {
    const token = session?.accessToken, epoch = resetLocal(message);
    if (!await revokeToken(token, keepalive) && current(epoch)) {
      status(loginStatus, 'Signed out on this page. Server sign-out could not be confirmed. Close this tab and contact your Regent administrator if the session must be revoked.', true);
    }
  };
  const stopForAuth = message => { void signOut(message); throw new StaleOperation(); };
  const requestJson = async (url, { method = 'POST', body, token = '', credentialResponse = false } = {}, epoch = generation) => {
    assertCurrent(epoch);
    const controller = new AbortController(); requests.add(controller);
    const timeout = setTimeout(() => controller.abort(), 20000);
    try {
      const headers = {};
      if (url.startsWith(`${AUTH_URL}/`)) headers.apikey = PUBLISHABLE_KEY;
      if (body !== undefined) headers['Content-Type'] = 'application/json';
      if (token) headers.Authorization = `Bearer ${token}`;
      const response = await fetch(url, { method, headers, body: body === undefined ? undefined : JSON.stringify(body), cache: 'no-store', credentials: 'omit', referrerPolicy: 'no-referrer', signal: controller.signal });
      const data = await response.json().catch(() => ({}));
      if (!current(epoch)) {
        if (credentialResponse && typeof data.access_token === 'string') void revokeToken(data.access_token);
        throw new StaleOperation();
      }
      if (!response.ok) throw new HttpError(response.status, text(data.error_code || data.code));
      return data;
    } catch (error) { if (!current(epoch)) throw new StaleOperation(); throw error; }
    finally { requests.delete(controller); clearTimeout(timeout); }
  };
  const saveSession = (data, epoch) => {
    assertCurrent(epoch);
    if (typeof data.access_token !== 'string' || !data.access_token || typeof data.refresh_token !== 'string' || !data.refresh_token) stopForAuth('The sign-in response was incomplete. Sign in again.');
    session = { accessToken: data.access_token, refreshToken: data.refresh_token };
  };
  const refreshSession = epoch => {
    assertCurrent(epoch);
    if (refreshFlight) return refreshFlight;
    const refreshToken = session?.refreshToken;
    if (!refreshToken) stopForAuth('Your session has ended. Sign in again.');
    const flight = (async () => {
      try {
        const data = await requestJson(`${AUTH_URL}/token?grant_type=refresh_token`, { body: { refresh_token: refreshToken }, credentialResponse: true }, epoch);
        saveSession(data, epoch);
        // AAL decoding controls UI state only. The Edge Function enforces AAL2 and membership.
        if (mfaVerified && tokenAal(session.accessToken) !== 'aal2') stopForAuth('Verify your authenticator again to continue.');
      } catch (error) { if (error instanceof StaleOperation) throw error; stopForAuth('Your session could not be renewed. Sign in again.'); }
    })();
    refreshFlight = flight;
    flight.finally(() => { if (refreshFlight === flight) refreshFlight = null; }).catch(() => {});
    return flight;
  };
  const rejectAccess = error => {
    if (error.code === 'MFA_REQUIRED') stopForAuth('Verify your authenticator again to continue.');
    stopForAuth('Your session is not authorised for this access. Sign in again or contact your Regent administrator.');
  };
  const authorizedRequest = async (url, options = {}, epoch = generation) => {
    assertCurrent(epoch);
    if (!session) throw new StaleOperation();
    try { return await requestJson(url, { ...options, token: session.accessToken }, epoch); }
    catch (error) {
      if (!(error instanceof HttpError)) throw error;
      if (error.status === 401) {
        await refreshSession(epoch);
        try { return await requestJson(url, { ...options, token: session.accessToken }, epoch); }
        catch (retryError) { if (retryError instanceof HttpError && [401, 403].includes(retryError.status)) rejectAccess(retryError); throw retryError; }
      }
      if (error.status === 403) rejectAccess(error);
      throw error;
    }
  };
  const adminApi = (payload, epoch = generation) => {
    assertCurrent(epoch);
    if (payload.action !== 'admin_access' && (!controlApproved || !mfaVerified)) throw new StaleOperation();
    return authorizedRequest(ENDPOINT, { body: payload }, epoch);
  };
  const errorText = (error, fallback) => error instanceof HttpError && error.status === 429 ? 'Too many attempts. Wait before trying again.' : error.name === 'AbortError' ? 'The request timed out. Try again.' : fallback;
  const detailCurrent = (epoch, version, id) => current(epoch) && version === detailVersion && selectedId === id;
  const renderList = (items, epoch) => {
    assertCurrent(epoch);
    if (!Array.isArray(items)) throw new Error('Invalid enquiry list');
    if (!items.length) { empty(listEl, 'No enquiries in this status.'); return; }
    listEl.replaceChildren(...items.map(item => {
      const row = node('button', 'enquiry-row'); row.type = 'button';
      row.classList.toggle('active', item.id === selectedId); row.setAttribute('aria-pressed', String(item.id === selectedId));
      row.append(node('strong', '', `${text(item.reference)} · ${text(item.full_name)}`), node('span', '', `${text(item.company_name || 'No company')} · ${text(item.status)} · ${dateText(item.created_at)}`));
      row.addEventListener('click', () => { if (current(epoch)) void loadDetail(text(item.id)); });
      return row;
    }));
  };
  const loadList = async () => {
    const epoch = generation, version = ++listVersion;
    if (phase !== 'dashboard') return;
    empty(listEl, 'Loading enquiries…'); status(dashboardStatus, '');
    try { const data = await adminApi({ action: 'list', status: filter.value }, epoch); if (current(epoch) && version === listVersion) renderList(data.enquiries, epoch); }
    catch (error) {
      if (!current(epoch) || error instanceof StaleOperation || version !== listVersion) return;
      empty(listEl, 'Enquiries could not be loaded.'); status(dashboardStatus, errorText(error, 'Enquiries could not be loaded. Try Refresh.'), true);
    }
  };
  const renderDetail = (enquiry, notes, epoch, version, id) => {
    const content = node('div', 'admin-detail-inner');
    content.append(node('span', 'badge', enquiry.status), node('h2', 'admin-reference', enquiry.reference), node('p', 'admin-enquiry-text', enquiry.enquiry_text));
    const meta = node('dl', 'admin-meta');
    const fields = [
      ['Client', enquiry.full_name], ['Company', enquiry.company_name || '—'], ['Email', enquiry.email], ['Phone', enquiry.phone], ['Type', enquiry.enquiry_type], ['Stage', enquiry.venture_stage],
      ['Services', Array.isArray(enquiry.requested_services) ? enquiry.requested_services.join(', ') : ''],
      ['Budget / timeframe', `${text(enquiry.budget)} · ${text(enquiry.timeframe)}`], ['Email status', `Internal: ${text(enquiry.internal_email_status)} · Client: ${text(enquiry.client_email_status)}`], ['Submitted', dateText(enquiry.created_at)],
    ];
    fields.forEach(([label, value]) => { const cell = node('div'); cell.append(node('dt', '', label), node('dd', '', value)); meta.append(cell); }); content.append(meta);
    const actions = node('div', 'admin-actions'), email = text(enquiry.email);
    if (email) { const reply = node('a', '', 'Reply by email'); reply.href = `mailto:${encodeURIComponent(email)}?subject=${encodeURIComponent(`Re: Regent Enquiry ${text(enquiry.reference)}`)}`; actions.append(reply); }
    [['Copy email', email], ['Copy phone', text(enquiry.phone)]].forEach(([label, value]) => {
      if (!value) return;
      const button = node('button', '', label); button.type = 'button';
      button.addEventListener('click', async () => {
        if (!detailCurrent(epoch, version, id)) return;
        try {
          await navigator.clipboard.writeText(value); if (!detailCurrent(epoch, version, id)) return;
          button.textContent = 'Copied'; const timer = setTimeout(() => { uiTimers.delete(timer); if (detailCurrent(epoch, version, id)) button.textContent = label; }, 1200); uiTimers.add(timer);
        } catch { if (detailCurrent(epoch, version, id)) button.textContent = 'Copy unavailable'; }
      }); actions.append(button);
    }); content.append(actions);
    const updateStatus = node('p', 'form-status'); updateStatus.setAttribute('role', 'status');
    const statusField = node('div', 'field admin-spaced'), statusLabel = node('label', '', 'Status'), statusSelect = node('select');
    statusLabel.htmlFor = 'enquiry-status'; statusSelect.id = 'enquiry-status';
    STATUSES.forEach(value => { const option = node('option', '', value); option.value = value; statusSelect.append(option); });
    statusSelect.value = STATUSES.includes(enquiry.status) ? enquiry.status : 'New'; statusField.append(statusLabel, statusSelect);
    statusSelect.addEventListener('change', async () => {
      if (!detailCurrent(epoch, version, id)) return;
      statusSelect.disabled = true; status(updateStatus, 'Saving status…');
      try { await adminApi({ action: 'update_status', id, status: statusSelect.value }, epoch); if (!detailCurrent(epoch, version, id)) return; await loadList(); if (detailCurrent(epoch, version, id)) await loadDetail(id); }
      catch (error) { if (detailCurrent(epoch, version, id) && !(error instanceof StaleOperation)) { statusSelect.value = STATUSES.includes(enquiry.status) ? enquiry.status : 'New'; status(updateStatus, errorText(error, 'The status could not be saved. Try again.'), true); } }
      finally { if (detailCurrent(epoch, version, id)) statusSelect.disabled = false; }
    }); content.append(statusField);
    const noteField = node('div', 'field admin-spaced'), noteLabel = node('label', '', 'Internal note'), noteInput = node('textarea'), addNote = node('button', 'btn btn-dark', 'Add internal note');
    noteLabel.htmlFor = 'internal-note'; noteInput.id = 'internal-note'; noteInput.maxLength = 4000; addNote.type = 'button'; noteField.append(noteLabel, noteInput, addNote);
    addNote.addEventListener('click', async () => {
      if (!detailCurrent(epoch, version, id)) return;
      const note = noteInput.value.trim(); if (!note || note.length > 4000) { status(updateStatus, 'Enter a note of 1–4,000 characters.', true); return; }
      addNote.disabled = true; status(updateStatus, 'Saving note…');
      try { await adminApi({ action: 'add_note', id, note }, epoch); if (detailCurrent(epoch, version, id)) await loadDetail(id); }
      catch (error) { if (detailCurrent(epoch, version, id) && !(error instanceof StaleOperation)) status(updateStatus, errorText(error, 'The note could not be saved. Try again.'), true); }
      finally { if (detailCurrent(epoch, version, id)) addNote.disabled = false; }
    }); content.append(noteField, updateStatus, node('h3', 'admin-spaced', 'Internal notes'));
    if (!notes.length) content.append(node('p', 'admin-muted', 'No internal notes.'));
    notes.forEach(note => { const entry = node('div', 'admin-note-entry'); entry.append(node('p', 'admin-enquiry-text', note.note), node('small', 'admin-muted', dateText(note.created_at))); content.append(entry); });
    detailEl.replaceChildren(content);
  };
  const loadDetail = async id => {
    const epoch = generation, version = ++detailVersion;
    if (phase !== 'dashboard') return;
    selectedId = id; empty(detailEl, 'Loading enquiry…');
    try {
      const data = await adminApi({ action: 'detail', id }, epoch);
      if (!detailCurrent(epoch, version, id)) return;
      if (!data.enquiry || !Array.isArray(data.notes ?? [])) throw new Error('Invalid enquiry');
      renderDetail(data.enquiry, data.notes || [], epoch, version, id); void loadList();
    } catch (error) { if (detailCurrent(epoch, version, id) && !(error instanceof StaleOperation)) empty(detailEl, errorText(error, 'This enquiry could not be loaded. Select it again to retry.')); }
  };
  const prepareMfa = async epoch => {
    const user = await authorizedRequest(`${AUTH_URL}/user`, { method: 'GET' }, epoch); assertCurrent(epoch);
    const factors = Array.isArray(user.factors) ? user.factors : [], totp = factors.filter(item => item.factor_type === 'totp' && item.status === 'verified');
    factorSelect.replaceChildren(); factorSelect.disabled = false;
    totp.forEach((item, index) => { const option = node('option', '', item.friendly_name || `Authenticator ${index + 1}`); option.value = text(item.id); factorSelect.append(option); });
    factorId = totp.length ? text(totp[0].id) : ''; phase = 'mfa'; loginBox.hidden = true; mfaBox.hidden = false; logoutButton.hidden = false;
    factorField.hidden = totp.length < 2; enrollBox.hidden = totp.length > 0;
    mfaTitle.textContent = totp.length ? 'Verify your identity' : 'Set up an authenticator';
    mfaInstructions.textContent = totp.length ? 'Enter the six-digit code from your authenticator app.' : 'Enquiry access requires an authenticator app. Set it up, then enter a code to confirm it.';
    if (!totp.length && factors.some(item => item.status === 'verified')) { enrollBox.hidden = true; mfaInstructions.textContent = 'This account uses a different second factor. Use Regent Control to add a TOTP authenticator, or contact your Regent administrator.'; }
    mfaFields.disabled = !factorId; verifyButton.disabled = !factorId;
    if (factorId) codeInput.focus(); else if (!enrollBox.hidden) enrollButton.focus();
  };
  loginForm.addEventListener('submit', async event => {
    event.preventDefault();
    if (phase !== 'signed-out' || loginSubmit.disabled || !loginForm.reportValidity()) return;
    const credentials = { email: byId('admin-email').value.trim(), password: passwordInput.value };
    passwordInput.value = ''; loginForm.reset();
    const epoch = generation; phase = 'signing-in'; loginFields.disabled = true; loginSubmit.disabled = true; status(loginStatus, 'Signing in…');
    try {
      const data = await requestJson(`${AUTH_URL}/token?grant_type=password`, { body: credentials, credentialResponse: true }, epoch); saveSession(data, epoch); logoutButton.hidden = false;
      const access = await adminApi({ action: 'admin_access' }, epoch); if (access.ok !== true) stopForAuth('This account cannot access enquiry management.');
      controlApproved = true; status(loginStatus, ''); await prepareMfa(epoch);
    } catch (error) {
      if (current(epoch) && !(error instanceof StaleOperation)) { const message = errorText(error, 'Sign-in could not be completed. Check your details or contact your Regent administrator.'); if (session) void signOut(message); else resetLocal(message); }
    } finally { credentials.password = ''; }
  });
  enrollButton.addEventListener('click', async () => {
    if (phase !== 'mfa' || !controlApproved || enrollButton.disabled) return;
    const epoch = generation; enrollButton.disabled = true; status(mfaStatus, 'Preparing authenticator setup…');
    try {
      const data = await authorizedRequest(`${AUTH_URL}/factors`, { body: { factor_type: 'totp', issuer: 'The Regent Collection' } }, epoch); assertCurrent(epoch);
      if (data.type !== 'totp' || !data.id || typeof data.totp?.secret !== 'string' || !data.totp.secret) throw new Error('Incomplete MFA enrollment');
      factorId = text(data.id); const qr = text(data.totp.qr_code);
      // QR is an isolated image, never HTML/SVG inserted into the page DOM.
      if (qr.trimStart().startsWith('<svg')) { qrImage.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(qr)}`; qrImage.hidden = false; }
      else if (qr.startsWith('data:image/svg+xml;')) { qrImage.src = qr; qrImage.hidden = false; }
      totpSecret.textContent = data.totp.secret; setupBox.hidden = false; enrollBox.hidden = true; mfaFields.disabled = false; verifyButton.disabled = false;
      status(mfaStatus, 'Scan the QR code or enter the setup key in your authenticator, then enter its six-digit code.'); codeInput.focus();
    } catch (error) { if (current(epoch) && !(error instanceof StaleOperation)) { enrollButton.disabled = false; status(mfaStatus, errorText(error, 'Authenticator setup could not be started. Try again or contact your Regent administrator.'), true); } }
  });
  factorSelect.addEventListener('change', () => { factorId = factorSelect.value; codeInput.value = ''; status(mfaStatus, ''); });
  mfaForm.addEventListener('submit', async event => {
    event.preventDefault(); if (phase !== 'mfa' || !factorId || verifyButton.disabled) return;
    const code = codeInput.value.replace(/\s/g, ''); codeInput.value = '';
    if (!/^\d{6}$/.test(code)) { status(mfaStatus, 'Enter the six-digit authenticator code.', true); codeInput.focus(); return; }
    const epoch = generation, factor = factorId; mfaFields.disabled = true; verifyButton.disabled = true; factorSelect.disabled = true; status(mfaStatus, 'Verifying code…');
    try {
      const challenge = await authorizedRequest(`${AUTH_URL}/factors/${encodeURIComponent(factor)}/challenge`, { body: {} }, epoch); if (!challenge.id) throw new Error('Incomplete MFA challenge');
      const data = await authorizedRequest(`${AUTH_URL}/factors/${encodeURIComponent(factor)}/verify`, { body: { challenge_id: challenge.id, code }, credentialResponse: true }, epoch); saveSession(data, epoch);
      if (tokenAal(session.accessToken) !== 'aal2') stopForAuth('Authenticator verification did not complete. Sign in again.');
      mfaVerified = true; clearSetup(); factorId = ''; factorSelect.replaceChildren(); mfaForm.reset(); status(mfaStatus, ''); phase = 'dashboard'; mfaBox.hidden = true; dashboard.hidden = false;
      byId('admin-dashboard-title').focus(); await loadList();
    } catch (error) { if (current(epoch) && !(error instanceof StaleOperation)) { mfaFields.disabled = false; verifyButton.disabled = false; factorSelect.disabled = false; status(mfaStatus, errorText(error, 'The code could not be verified. Enter a fresh code or contact your Regent administrator.'), true); codeInput.focus(); } }
  });
  filter.addEventListener('change', () => { void loadList(); }); refreshButton.addEventListener('click', () => { void loadList(); });
  logoutButton.addEventListener('click', () => { void signOut(); }); cancelButton.addEventListener('click', () => { void signOut(); });
  window.addEventListener('pagehide', () => { void signOut('', true); });
  window.addEventListener('pageshow', event => { if (event.persisted) resetLocal('Sign in again to continue.'); });
  // Last step: native submission remains disabled if initialization fails earlier.
  resetLocal();
})();
