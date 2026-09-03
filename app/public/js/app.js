(() => {
  const appEl = document.getElementById('app');

  let authMode = 'login';
  let authError = '';
  let stack = [{ route: 'buy', params: {} }];
  let lastData = {};
  let currentPicker = null;
  let chatPollTimer = null;
  let chatLastId = 0;

  function current() {
    return stack[stack.length - 1];
  }

  function stopChatPolling() {
    if (chatPollTimer) {
      clearInterval(chatPollTimer);
      chatPollTimer = null;
    }
  }

  function switchTab(route) {
    stopChatPolling();
    stack = [{ route, params: {} }];
    loadAndRender();
  }

  function go(route, params = {}) {
    stopChatPolling();
    stack.push({ route, params });
    loadAndRender();
  }

  function replaceTop(route, params) {
    stack[stack.length - 1] = { route, params };
  }

  function back() {
    stopChatPolling();
    if (stack.length > 1) stack.pop();
    loadAndRender();
  }

  const TOP_LEVEL = new Set(['buy', 'sell', 'messages', 'account']);

  function titleFor(route, params) {
    switch (route) {
      case 'buy': return 'Buying';
      case 'sell': return 'Selling';
      case 'messages': return 'Messages';
      case 'account': return 'Account';
      case 'buy-new': return 'New interest request';
      case 'buy-matches': return params.request ? 'Matched sellers' : 'Matches';
      case 'sell-new': return 'New listing';
      case 'sell-matches': return params.listing ? 'Matched buyers' : 'Matches';
      case 'chat': {
        const m = params.match;
        if (!m) return 'Conversation';
        if (m.seller_name && m.buyer_name) return m.is_buyer ? m.seller_name : m.buyer_name;
        return m.seller_name || m.buyer_name || 'Conversation';
      }
      default: return 'HomeMatch';
    }
  }

  async function fetchDataFor(route, params) {
    const user = Api.getUser();
    switch (route) {
      case 'buy': {
        const { requests } = await Api.get('/api/requests/mine');
        return { requests };
      }
      case 'buy-new':
        return { mode: params.mode || 'radius', values: params.values || {}, error: params.error };
      case 'buy-matches': {
        const { matches } = await Api.get(`/api/matches/for-request/${params.id}`);
        return { request: params.request, matches };
      }
      case 'sell': {
        const { listings } = await Api.get('/api/listings/mine');
        return { listings };
      }
      case 'sell-new':
        return { values: params.values || {}, error: params.error };
      case 'sell-matches': {
        const { matches } = await Api.get(`/api/matches/for-listing/${params.id}`);
        return { listing: params.listing, matches };
      }
      case 'messages': {
        const { matches } = await Api.get('/api/matches/mine');
        return { matches, userId: user.id };
      }
      case 'chat': {
        const { messages } = await Api.get(`/api/matches/${params.id}/messages?since_id=0`);
        chatLastId = messages.length ? messages[messages.length - 1].id : 0;
        return { match: params.match, messages, userId: user.id };
      }
      case 'account':
        return { user };
      default:
        return {};
    }
  }

  function bodyFor(route, data) {
    switch (route) {
      case 'buy': return Views.buyList({ requests: data.requests, error: data.error });
      case 'buy-new': return Views.buyNew({ mode: data.mode, values: data.values, error: data.error });
      case 'buy-matches': return Views.buyMatches({ request: data.request, matches: data.matches, error: data.error });
      case 'sell': return Views.sellList({ listings: data.listings, error: data.error });
      case 'sell-new': return Views.sellNew({ values: data.values, error: data.error });
      case 'sell-matches': return Views.sellMatches({ listing: data.listing, matches: data.matches, error: data.error });
      case 'messages': return Views.messagesList({ matches: data.matches, userId: data.userId, error: data.error });
      case 'chat': return Views.chat({ match: data.match, messages: data.messages, userId: data.userId, error: data.error });
      case 'account': return Views.account({ user: data.user });
      default: return '';
    }
  }

  function renderAuth() {
    appEl.innerHTML = Views.authScreen({ mode: authMode, error: authError });
  }

  function renderShell(route, params, body) {
    const topLevel = TOP_LEVEL.has(route);
    let footer = '';
    if (topLevel) footer = Views.bottomNav(route);
    else if (route === 'chat') {
      footer = `
        <form class="chat-input-bar" data-form="chat">
          <input type="text" name="body" autocomplete="off" placeholder="Type a message…" />
          <button type="submit">Send</button>
        </form>`;
    }
    appEl.innerHTML = `
      ${Views.topBar({ title: titleFor(route, params), back: !topLevel })}
      <main>${body}</main>
      ${footer}
    `;
  }

  async function loadAndRender() {
    if (!Api.getUser()) {
      renderAuth();
      return;
    }
    const { route, params } = current();
    renderShell(route, params, '<div class="spinner-inline">Loading…</div>');
    try {
      const data = await fetchDataFor(route, params);
      lastData = data;
      renderShell(route, params, bodyFor(route, data));
      afterRender(route, params, data);
    } catch (err) {
      lastData = {};
      const fallback = {
        requests: [], listings: [], matches: [], messages: [],
        user: Api.getUser(), userId: (Api.getUser() || {}).id,
        mode: params.mode || 'radius', values: params.values || {},
        error: err.message,
      };
      renderShell(route, params, bodyFor(route, fallback));
    }
  }

  function afterRender(route, params) {
    if (route === 'buy-new') {
      const mode = params.mode || 'radius';
      const mapEl = document.getElementById('map-picker');
      if (mode === 'radius') {
        currentPicker = MapUtil.createRadiusPicker(mapEl, {});
        const slider = document.getElementById('r-radius');
        const label = document.getElementById('radius-label');
        const updateLabel = () => {
          const km = Number(slider.value) / 1000;
          label.textContent = `${km.toFixed(km < 10 ? 1 : 0)} km`;
        };
        slider.addEventListener('input', () => {
          currentPicker.setRadius(Number(slider.value));
          updateLabel();
        });
        updateLabel();
      } else {
        currentPicker = MapUtil.createPolygonPicker(mapEl, {});
      }
    } else if (route === 'sell-new') {
      currentPicker = MapUtil.createPinPicker(document.getElementById('map-picker'), {});
    } else if (route === 'chat') {
      const thread = document.getElementById('chat-thread');
      if (thread) thread.scrollTop = thread.scrollHeight;
      startChatPolling(params.id);
    } else {
      currentPicker = null;
    }
  }

  function startChatPolling(matchId) {
    stopChatPolling();
    chatPollTimer = setInterval(async () => {
      try {
        const { messages } = await Api.get(`/api/matches/${matchId}/messages?since_id=${chatLastId}`);
        if (messages.length) appendMessages(messages);
      } catch (err) {
        // silent — will retry next tick
      }
    }, 4000);
  }

  function appendMessages(messages) {
    const thread = document.getElementById('chat-thread');
    if (!thread) return;
    const userId = Api.getUser().id;
    const wasAtBottom = thread.scrollHeight - thread.scrollTop - thread.clientHeight < 40;
    messages.forEach((m) => {
      chatLastId = Math.max(chatLastId, m.id);
      const div = document.createElement('div');
      div.className = `bubble ${m.sender_id === userId ? 'mine' : 'theirs'}`;
      div.innerHTML = `${escapeHtml(m.body)}<span class="meta">${m.sender_id === userId ? 'You' : escapeHtml(m.sender_name)} · just now</span>`;
      thread.appendChild(div);
    });
    if (wasAtBottom) thread.scrollTop = thread.scrollHeight;
  }

  function escapeHtml(str) {
    return String(str ?? '').replace(/[&<>"']/g, (c) => (
      { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]
    ));
  }

  function formValues(form) {
    const fd = new FormData(form);
    const out = {};
    for (const [k, v] of fd.entries()) out[k] = v;
    return out;
  }

  // ---- Actions (click delegation) ----

  const actions = {
    'go-signup': () => { authMode = 'signup'; authError = ''; renderAuth(); },
    'go-login': () => { authMode = 'login'; authError = ''; renderAuth(); },
    back: () => back(),
    tab: (el) => switchTab(el.dataset.tab),
    'go-buy-new': () => go('buy-new', { mode: 'radius' }),
    'go-sell-new': () => go('sell-new', {}),

    'area-mode': (el) => {
      const form = document.querySelector('[data-form="buy-new"]');
      const values = form ? formValues(form) : {};
      const { params } = current();
      replaceTop('buy-new', { ...params, mode: el.dataset.mode, values });
      loadAndRender();
    },
    'polygon-undo': () => currentPicker && currentPicker.undo(),
    'polygon-clear': () => currentPicker && currentPicker.clear(),

    'view-buy-matches': (el) => {
      const id = Number(el.dataset.id);
      const request = (lastData.requests || []).find((r) => r.id === id);
      go('buy-matches', { id, request });
    },
    'pause-request': (el) => updateRequestStatus(Number(el.dataset.id), 'paused'),
    'activate-request': (el) => updateRequestStatus(Number(el.dataset.id), 'active'),
    'delete-request': async (el) => {
      if (!confirm('Delete this interest request? This cannot be undone.')) return;
      await Api.del(`/api/requests/${el.dataset.id}`);
      loadAndRender();
    },

    'view-sell-matches': (el) => {
      const id = Number(el.dataset.id);
      const listing = (lastData.listings || []).find((l) => l.id === id);
      go('sell-matches', { id, listing });
    },
    'mark-sold': (el) => updateListingStatus(Number(el.dataset.id), 'sold'),
    'reactivate-listing': (el) => updateListingStatus(Number(el.dataset.id), 'active'),
    'delete-listing': async (el) => {
      if (!confirm('Delete this listing? This cannot be undone.')) return;
      await Api.del(`/api/listings/${el.dataset.id}`);
      loadAndRender();
    },

    'open-chat': (el) => {
      const id = Number(el.dataset.id);
      const match = (lastData.matches || []).find((m) => m.id === id);
      go('chat', { id, match });
    },

    logout: async () => {
      try { await Api.post('/api/auth/logout'); } catch (err) { /* ignore */ }
      Api.clearSession();
      authMode = 'login';
      stack = [{ route: 'buy', params: {} }];
      renderAuth();
    },
  };

  async function updateRequestStatus(id, status) {
    await Api.patch(`/api/requests/${id}`, { status });
    loadAndRender();
  }

  async function updateListingStatus(id, status) {
    await Api.patch(`/api/listings/${id}`, { status });
    loadAndRender();
  }

  appEl.addEventListener('click', (e) => {
    const el = e.target.closest('[data-action]');
    if (!el) return;
    const handler = actions[el.dataset.action];
    if (handler) handler(el);
  });

  // ---- Forms (submit delegation) ----

  appEl.addEventListener('submit', async (e) => {
    const form = e.target.closest('[data-form]');
    if (!form) return;
    e.preventDefault();
    const kind = form.dataset.form;

    if (kind === 'auth') {
      const values = formValues(form);
      try {
        const endpoint = authMode === 'signup' ? '/api/auth/signup' : '/api/auth/login';
        const { token, user } = await Api.post(endpoint, values);
        Api.setSession(token, user);
        authError = '';
        stack = [{ route: 'buy', params: {} }];
        loadAndRender();
      } catch (err) {
        authError = err.message;
        renderAuth();
      }
      return;
    }

    if (kind === 'buy-new') {
      const values = formValues(form);
      const { params } = current();
      const mode = params.mode || 'radius';
      const areaValue = currentPicker ? currentPicker.getValue() : null;
      if (!areaValue) {
        const msg = mode === 'radius' ? 'Tap the map to choose a point.' : 'Draw an area with at least 3 points.';
        replaceTop('buy-new', { mode, values, error: msg });
        loadAndRender();
        return;
      }
      const payload = { ...values, area_type: mode, ...areaValue };
      try {
        await Api.post('/api/requests', payload);
        switchTab('buy');
      } catch (err) {
        replaceTop('buy-new', { mode, values, error: err.message });
        loadAndRender();
      }
      return;
    }

    if (kind === 'sell-new') {
      const values = formValues(form);
      const point = currentPicker ? currentPicker.getValue() : null;
      if (!point) {
        replaceTop('sell-new', { values, error: 'Tap the map to place the property location.' });
        loadAndRender();
        return;
      }
      const payload = { ...values, ...point };
      try {
        await Api.post('/api/listings', payload);
        switchTab('sell');
      } catch (err) {
        replaceTop('sell-new', { values, error: err.message });
        loadAndRender();
      }
      return;
    }

    if (kind === 'chat') {
      const input = form.querySelector('input[name="body"]');
      const body = input.value.trim();
      if (!body) return;
      input.value = '';
      const { id } = current().params;
      try {
        const { message } = await Api.post(`/api/matches/${id}/messages`, { body });
        appendMessages([message]);
      } catch (err) {
        input.value = body;
        alert(err.message);
      }
    }
  });

  // ---- Boot ----

  if (Api.getUser()) {
    loadAndRender();
  } else {
    renderAuth();
  }
})();
