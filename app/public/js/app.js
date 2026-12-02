(() => {
  const appEl = document.getElementById('app');

  let view = 'form';
  let formValues = {};
  let pinLocation = null;
  let lastResult = null; // { estimate, comparables, property }
  let currentPicker = null;

  function formValuesFromForm(form) {
    const fd = new FormData(form);
    const out = {};
    for (const [k, v] of fd.entries()) out[k] = v;
    return out;
  }

  function renderForm(error) {
    appEl.innerHTML = `
      ${Views.topBar({ title: 'ValuScope', back: false })}
      <main>${Views.formView({ error, values: formValues })}</main>
    `;
    const mapEl = document.getElementById('map-picker');
    currentPicker = MapUtil.createPinPicker(mapEl, {
      initial: pinLocation,
      onPlace: (lat, lng) => { pinLocation = { lat, lng }; },
    });

    const typeSelect = document.getElementById('p-type');
    typeSelect.addEventListener('change', () => {
      const roomsFields = document.getElementById('rooms-fields');
      roomsFields.style.display = ['house', 'apartment'].includes(typeSelect.value) ? 'block' : 'none';
    });
  }

  function renderResults(error) {
    appEl.innerHTML = `
      ${Views.topBar({ title: 'Valuation result', back: true })}
      <main>${Views.resultsView({ ...lastResult, error })}</main>
    `;
    if (lastResult && !error) {
      MapUtil.renderResultsMap(document.getElementById('results-map'), lastResult.property, lastResult.comparables);
    }
  }

  function render(error) {
    if (view === 'form') renderForm(error);
    else renderResults(error);
  }

  const actions = {
    back: () => { view = 'form'; render(); },
    'value-another': () => {
      formValues = {};
      pinLocation = null;
      lastResult = null;
      view = 'form';
      render();
    },
  };

  appEl.addEventListener('click', (e) => {
    const el = e.target.closest('[data-action]');
    if (!el) return;
    const handler = actions[el.dataset.action];
    if (handler) handler(el);
  });

  appEl.addEventListener('submit', async (e) => {
    const form = e.target.closest('[data-form="valuate"]');
    if (!form) return;
    e.preventDefault();

    const values = formValuesFromForm(form);
    formValues = values;
    const point = currentPicker ? currentPicker.getValue() : null;
    if (!point) {
      renderForm('Tap the map to place a pin on the property.');
      return;
    }

    const submitBtn = document.querySelector('button[form="valuate-form"]');
    submitBtn.disabled = true;
    submitBtn.textContent = 'Valuing…';

    try {
      const payload = { ...values, ...point };
      const { estimate, comparables } = await Api.post('/api/valuate', payload);
      lastResult = { estimate, comparables, property: { ...payload } };
      view = 'results';
      render();
    } catch (err) {
      renderForm(err.message);
    }
  });

  render();
})();
