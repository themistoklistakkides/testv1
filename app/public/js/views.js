const Views = (() => {
  const TYPE_ICON = { house: '🏠', apartment: '🏢', land: '🌳', commercial: '🏬', any: '🏘️' };

  function esc(str) {
    return String(str ?? '').replace(/[&<>"']/g, (c) => (
      { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]
    ));
  }

  function money(n) {
    if (n == null) return null;
    return '$' + Number(n).toLocaleString();
  }

  function priceRange(min, max) {
    if (min == null && max == null) return 'Any budget';
    if (min != null && max != null) return `${money(min)} – ${money(max)}`;
    if (min != null) return `From ${money(min)}`;
    return `Up to ${money(max)}`;
  }

  function timeAgo(iso) {
    if (!iso) return '';
    const diffMs = Date.now() - new Date(iso.replace(' ', 'T') + 'Z').getTime();
    const mins = Math.floor(diffMs / 60000);
    if (mins < 1) return 'just now';
    if (mins < 60) return `${mins}m ago`;
    const hrs = Math.floor(mins / 60);
    if (hrs < 24) return `${hrs}h ago`;
    return `${Math.floor(hrs / 24)}d ago`;
  }

  function errorBanner(message) {
    return message ? `<div class="error-banner">${esc(message)}</div>` : '';
  }

  function authScreen({ mode, error, values = {} }) {
    const isLogin = mode === 'login';
    return `
      <div class="auth-screen">
        <div class="logo">🏠 HomeMatch</div>
        <div class="tagline">Declare what home you want. Let sellers come to you.</div>
        ${errorBanner(error)}
        <form data-form="auth">
          ${!isLogin ? `
            <label for="f-name">Full name</label>
            <input id="f-name" name="name" required value="${esc(values.name)}" />
            <label for="f-phone">Phone (optional)</label>
            <input id="f-phone" name="phone" type="tel" value="${esc(values.phone)}" />
          ` : ''}
          <label for="f-email">Email</label>
          <input id="f-email" name="email" type="email" required value="${esc(values.email)}" />
          <label for="f-password">Password</label>
          <input id="f-password" name="password" type="password" minlength="8" required />
          <div style="margin-top:20px;">
            <button class="primary" type="submit">${isLogin ? 'Log in' : 'Create account'}</button>
          </div>
        </form>
        <div class="auth-switch">
          ${isLogin
            ? `New here? <button class="link" data-action="go-signup">Create an account</button>`
            : `Already have an account? <button class="link" data-action="go-login">Log in</button>`}
        </div>
      </div>
    `;
  }

  function topBar({ title, back, backRoute }) {
    return `
      <div class="topbar">
        ${back ? `<button class="back" data-action="back">←</button>` : `<span style="width:28px"></span>`}
        <h1>${esc(title)}</h1>
        <span style="width:28px"></span>
      </div>
    `;
  }

  function bottomNav(active) {
    const items = [
      { key: 'buy', icon: '🔍', label: 'Buying' },
      { key: 'sell', icon: '🏷️', label: 'Selling' },
      { key: 'messages', icon: '💬', label: 'Messages' },
      { key: 'account', icon: '👤', label: 'Account' },
    ];
    return `
      <nav class="bottom-nav">
        ${items
          .map(
            (i) => `
          <button data-action="tab" data-tab="${i.key}" class="${active === i.key ? 'active' : ''}">
            <span class="icon">${i.icon}</span>${i.label}
          </button>`
          )
          .join('')}
      </nav>
    `;
  }

  function statusBadge(status) {
    return `<span class="badge ${esc(status)}">${esc(status)}</span>`;
  }

  function emptyState(icon, title, subtitle) {
    return `
      <div class="empty-state">
        <span class="icon">${icon}</span>
        <div>${esc(title)}</div>
        <p style="margin-top:4px;">${esc(subtitle)}</p>
      </div>
    `;
  }

  function buyList({ requests, error }) {
    const body = !requests.length
      ? emptyState('🔍', 'No interest requests yet', 'Tap + to declare interest in a location and property type.')
      : requests
          .map(
            (r) => `
        <div class="card">
          <div class="row">
            <h3>${TYPE_ICON[r.property_type] || ''} ${esc(r.title)}</h3>
            ${statusBadge(r.status)}
          </div>
          <p>${priceRange(r.min_price, r.max_price)}${r.min_bedrooms ? ` · ${r.min_bedrooms}+ bd` : ''}</p>
          <p>${r.area_type === 'polygon' ? 'Custom drawn area' : `Radius ${(r.radius_m / 1000).toFixed(1)} km`}</p>
          <div class="row" style="margin-top:10px;">
            <button class="link" data-action="view-buy-matches" data-id="${r.id}">
              ${r.match_count} matched seller${r.match_count === 1 ? '' : 's'} →
            </button>
            <div class="row-wrap">
              ${r.status === 'active'
                ? `<button class="secondary" data-action="pause-request" data-id="${r.id}">Pause</button>`
                : r.status === 'paused'
                ? `<button class="secondary" data-action="activate-request" data-id="${r.id}">Reactivate</button>`
                : ''}
              <button class="link danger-link" data-action="delete-request" data-id="${r.id}">Delete</button>
            </div>
          </div>
        </div>`
          )
          .join('');
    return `${errorBanner(error)}${body}<button class="fab" data-action="go-buy-new">+</button>`;
  }

  function areaModeToggle(mode) {
    return `
      <div class="area-mode-toggle">
        <button type="button" data-action="area-mode" data-mode="radius" class="${mode === 'radius' ? 'selected' : ''}">📍 Pin + radius</button>
        <button type="button" data-action="area-mode" data-mode="polygon" class="${mode === 'polygon' ? 'selected' : ''}">✏️ Draw area</button>
      </div>
    `;
  }

  function typeOptions(selected, includeAny) {
    const options = includeAny
      ? [['any', 'Any type'], ['house', 'House'], ['apartment', 'Apartment'], ['land', 'Land'], ['commercial', 'Commercial']]
      : [['house', 'House'], ['apartment', 'Apartment'], ['land', 'Land'], ['commercial', 'Commercial']];
    return options
      .map(([val, label]) => `<option value="${val}" ${selected === val ? 'selected' : ''}>${label}</option>`)
      .join('');
  }

  function buyNew({ error, mode, values = {} }) {
    return `
      ${errorBanner(error)}
      <form data-form="buy-new">
        <label for="r-title">Title</label>
        <input id="r-title" name="title" required placeholder="e.g. Family home near downtown" value="${esc(values.title)}" />

        <label for="r-type">Property type</label>
        <select id="r-type" name="property_type">
          ${typeOptions(values.property_type || 'any', true)}
        </select>

        <div class="field-group-2">
          <div>
            <label for="r-min">Min budget</label>
            <input id="r-min" name="min_price" type="number" min="0" placeholder="e.g. 200000" value="${esc(values.min_price)}" />
          </div>
          <div>
            <label for="r-max">Max budget</label>
            <input id="r-max" name="max_price" type="number" min="0" placeholder="e.g. 400000" value="${esc(values.max_price)}" />
          </div>
        </div>

        <label for="r-bed">Minimum bedrooms (optional)</label>
        <input id="r-bed" name="min_bedrooms" type="number" min="0" placeholder="e.g. 3" value="${esc(values.min_bedrooms)}" />

        <label for="r-notes">Notes for sellers (optional)</label>
        <textarea id="r-notes" name="notes" placeholder="Anything sellers should know: must-haves, timeline, etc.">${esc(values.notes)}</textarea>

        <label>Where do you want to buy?</label>
        ${areaModeToggle(mode)}
        <div id="map-picker" class="map-picker"></div>
        ${mode === 'radius'
          ? `<label for="r-radius">Radius: <span id="radius-label">2.0 km</span></label>
             <input id="r-radius" type="range" min="200" max="50000" step="100" value="2000" />
             <p class="hint">Tap the map to drop a pin, then adjust the radius.</p>`
          : `<div class="row" style="margin-top:8px;">
               <button type="button" class="secondary" data-action="polygon-undo">Undo point</button>
               <button type="button" class="secondary" data-action="polygon-clear">Clear</button>
             </div>
             <p class="hint">Tap the map to add points (at least 3) around the area you want.</p>`}

        <div style="margin-top:20px;">
          <button class="primary" type="submit">Post interest request</button>
        </div>
      </form>
    `;
  }

  function matchCardBuyer(m) {
    return `
      <div class="card">
        <div class="row">
          <h3>${TYPE_ICON[m.property_type] || ''} ${esc(m.title)}</h3>
          <span class="score-pill">${Math.round(m.score * 100)}% match</span>
        </div>
        <p>${money(m.price)}${m.bedrooms != null ? ` · ${m.bedrooms} bd` : ''}</p>
        ${m.address ? `<p>📍 ${esc(m.address)}</p>` : ''}
        ${m.description ? `<p>${esc(m.description)}</p>` : ''}
        <p>Seller: ${esc(m.seller_name)}</p>
        <div class="row" style="margin-top:8px;">
          ${statusBadge(m.status)}
          <button class="secondary" data-action="open-chat" data-id="${m.id}">
            💬 ${m.message_count ? `${m.message_count} messages` : 'Message seller'}
          </button>
        </div>
      </div>
    `;
  }

  function buyMatches({ request, matches, error }) {
    const summary = request
      ? `<div class="match-request-summary">
           Matching sellers for <strong>${esc(request.title)}</strong> — ${priceRange(request.min_price, request.max_price)}
         </div>`
      : '';
    const body = !matches.length
      ? emptyState('🕒', 'No matches yet', 'We will surface sellers here as soon as a listing overlaps your area and budget.')
      : matches.map(matchCardBuyer).join('');
    return `${summary}${errorBanner(error)}${body}`;
  }

  function sellList({ listings, error }) {
    const body = !listings.length
      ? emptyState('🏷️', 'No listings yet', 'Tap + to list a property and see who already wants it.')
      : listings
          .map(
            (l) => `
        <div class="card">
          <div class="row">
            <h3>${TYPE_ICON[l.property_type] || ''} ${esc(l.title)}</h3>
            ${statusBadge(l.status)}
          </div>
          <p>${money(l.price)}${l.bedrooms != null ? ` · ${l.bedrooms} bd` : ''}</p>
          ${l.address ? `<p>📍 ${esc(l.address)}</p>` : ''}
          <div class="row" style="margin-top:10px;">
            <button class="link" data-action="view-sell-matches" data-id="${l.id}">
              ${l.match_count} matched buyer${l.match_count === 1 ? '' : 's'} →
            </button>
            <div class="row-wrap">
              ${l.status === 'active'
                ? `<button class="secondary" data-action="mark-sold" data-id="${l.id}">Mark sold</button>`
                : l.status === 'closed' || l.status === 'sold'
                ? `<button class="secondary" data-action="reactivate-listing" data-id="${l.id}">Reactivate</button>`
                : ''}
              <button class="link danger-link" data-action="delete-listing" data-id="${l.id}">Delete</button>
            </div>
          </div>
        </div>`
          )
          .join('');
    return `${errorBanner(error)}${body}<button class="fab" data-action="go-sell-new">+</button>`;
  }

  function sellNew({ error, values = {} }) {
    return `
      ${errorBanner(error)}
      <form data-form="sell-new">
        <label for="l-title">Title</label>
        <input id="l-title" name="title" required placeholder="e.g. Renovated 3-bed with garden" value="${esc(values.title)}" />

        <label for="l-type">Property type</label>
        <select id="l-type" name="property_type">
          ${typeOptions(values.property_type || 'house', false)}
        </select>

        <div class="field-group-2">
          <div>
            <label for="l-price">Price</label>
            <input id="l-price" name="price" type="number" min="0" required placeholder="e.g. 350000" value="${esc(values.price)}" />
          </div>
          <div>
            <label for="l-bed">Bedrooms</label>
            <input id="l-bed" name="bedrooms" type="number" min="0" placeholder="e.g. 3" value="${esc(values.bedrooms)}" />
          </div>
        </div>

        <label for="l-address">Address (optional, shown to matched buyers)</label>
        <input id="l-address" name="address" placeholder="e.g. 123 Main St" value="${esc(values.address)}" />

        <label for="l-desc">Description</label>
        <textarea id="l-desc" name="description" placeholder="Key features, condition, etc.">${esc(values.description)}</textarea>

        <label>Property location</label>
        <div id="map-picker" class="map-picker"></div>
        <p class="hint">Tap the map to drop a pin on the property.</p>

        <div style="margin-top:20px;">
          <button class="primary" type="submit">Post listing</button>
        </div>
      </form>
    `;
  }

  function matchCardSeller(m) {
    return `
      <div class="card">
        <div class="row">
          <h3>${TYPE_ICON[m.property_type] || ''} ${esc(m.title)}</h3>
          <span class="score-pill">${Math.round(m.score * 100)}% match</span>
        </div>
        <p>${priceRange(m.min_price, m.max_price)}${m.min_bedrooms ? ` · ${m.min_bedrooms}+ bd` : ''}</p>
        ${m.notes ? `<p>“${esc(m.notes)}”</p>` : ''}
        <p>Buyer: ${esc(m.buyer_name)}</p>
        <div class="row" style="margin-top:8px;">
          ${statusBadge(m.status)}
          <button class="secondary" data-action="open-chat" data-id="${m.id}">
            💬 ${m.message_count ? `${m.message_count} messages` : 'Message buyer'}
          </button>
        </div>
      </div>
    `;
  }

  function sellMatches({ listing, matches, error }) {
    const summary = listing
      ? `<div class="match-request-summary">
           Matching buyers for <strong>${esc(listing.title)}</strong> — ${money(listing.price)}
         </div>`
      : '';
    const body = !matches.length
      ? emptyState('🕒', 'No matches yet', 'We will surface buyers here as soon as someone declares interest nearby.')
      : matches.map(matchCardSeller).join('');
    return `${summary}${errorBanner(error)}${body}`;
  }

  function messagesList({ matches, userId, error }) {
    const body = !matches.length
      ? emptyState('💬', 'No conversations yet', 'Matches with activity will show up here.')
      : matches
          .map((m) => {
            const otherName = m.is_buyer ? m.seller_name : m.buyer_name;
            const subject = m.is_buyer ? m.listing_title : m.request_title;
            return `
        <div class="card" data-action="open-chat" data-id="${m.id}" style="cursor:pointer;">
          <div class="row">
            <h3>${esc(otherName)}</h3>
            ${statusBadge(m.status)}
          </div>
          <p>${esc(subject)}</p>
          <p>${m.last_message ? esc(m.last_message).slice(0, 80) : 'No messages yet — say hello!'}
            ${m.last_message_at ? ` · ${timeAgo(m.last_message_at)}` : ''}</p>
        </div>`;
          })
          .join('');
    return `${errorBanner(error)}${body}`;
  }

  function chat({ match, messages, userId, error }) {
    const bubbles = messages
      .map(
        (m) => `
      <div class="bubble ${m.sender_id === userId ? 'mine' : 'theirs'}">
        ${esc(m.body)}
        <span class="meta">${m.sender_id === userId ? 'You' : esc(m.sender_name)} · ${timeAgo(m.created_at)}</span>
      </div>`
      )
      .join('');
    return `
      ${errorBanner(error)}
      <div class="chat-thread" id="chat-thread">
        ${bubbles || `<p class="hint">Say hello and introduce yourself — this is where you two connect.</p>`}
      </div>
    `;
  }

  function account({ user }) {
    return `
      <div class="card">
        <h3>${esc(user.name)}</h3>
        <p>${esc(user.email)}</p>
        ${user.phone ? `<p>${esc(user.phone)}</p>` : ''}
      </div>
      <button class="secondary" style="width:100%;" data-action="logout">Log out</button>
      <p class="hint" style="margin-top:20px; text-align:center;">HomeMatch — the reverse real estate marketplace. You declare where and what you want; sellers come to you.</p>
    `;
  }

  return {
    authScreen,
    topBar,
    bottomNav,
    buyList,
    buyNew,
    buyMatches,
    sellList,
    sellNew,
    sellMatches,
    messagesList,
    chat,
    account,
    money,
    priceRange,
  };
})();
