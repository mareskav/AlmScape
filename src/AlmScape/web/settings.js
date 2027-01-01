// The settings window. It shows the state the program sends and asks the program for changes; texts from
// outside go into the page only as text.
const host = window.chrome.webview;
const $ = id => document.getElementById(id);

let state;
let chosenMonitor = ''; // empty for all of them
let chosenCountry = ''; // whose views are shown, empty for all
let chosenKind = ''; // what they show, empty for all

const t = english => state.words[english] ?? english;
const filled = (english, ...values) => t(english).replace(/\{(\d)\}/g, (_, i) => values[i]);
const set = (key, value, more) => host.postMessage({ type: 'set', key, value, ...more });

function choice(className, group, value, text, chosen) {
  const label = document.createElement('label');
  label.className = className;
  const input = document.createElement('input');
  Object.assign(input, { type: 'radio', name: group, value, onchange: () => chosen(value) });
  const name = document.createElement('span');
  name.textContent = text;
  label.append(input, name);
  return label;
}

/** Makes the choices anew only when they are others, so that the focus stays where it is. */
function choices(box, items, make) {
  const signature = JSON.stringify(items);
  if (box.dataset.items !== signature) {
    box.dataset.items = signature;
    box.replaceChildren(...items.map(make));
  }
}

function check(box, value) {
  for (const input of box.querySelectorAll('input')) input.checked = input.value === value;
}

/** A drop-down of the names, with all of them first. */
function list(select, all, names, value, chosen) {
  choices(select, [['', all], ...names.map(name => [name, name])], ([id, name]) => new Option(name, id));
  select.value = value;
  select.onchange = () => chosen(select.value);
}

function showViews() {
  const { monitors } = state;
  if (!monitors.some(m => m.id === chosenMonitor)) chosenMonitor = '';
  $('monitors').hidden = monitors.length < 2;
  const named = [['', t('All monitors')], ...monitors.map(m => [m.id,
    filled(m.main ? 'Monitor {0} ({1} × {2}, main)' : 'Monitor {0} ({1} × {2})', m.number, m.width, m.height)])];
  choices($('monitors'), named, ([id, name]) => choice('chip', 'monitor', id, name, chosen => {
    chosenMonitor = chosen;
    showViews();
  }));
  check($('monitors'), chosenMonitor);

  const sorted = names => [...new Set(names)].sort((a, b) => a.localeCompare(b, state.language));
  const countries = sorted(state.views.map(view => view.country));
  if (!countries.includes(chosenCountry)) chosenCountry = '';
  // Only what the chosen country has, so that the two never leave nothing to show.
  const kinds = sorted(state.views.filter(view => !chosenCountry || view.country === chosenCountry).flatMap(view => view.kinds));
  if (!kinds.includes(chosenKind)) chosenKind = '';
  list($('countries'), t('All countries'), countries, chosenCountry, chosen => { chosenCountry = chosen; showViews(); });
  list($('kinds'), t('All categories'), kinds, chosenKind, chosen => { chosenKind = chosen; showViews(); });

  choices($('views'), state.views.map(({ id, name }) => ({ id, name })), ({ id, name }) => {
    const tile = choice('view', 'view', id, name,
      view => set('view', view, chosenMonitor ? { monitor: chosenMonitor } : {}));
    const picture = document.createElement('img');
    picture.alt = '';
    picture.onerror = () => picture.remove(); // the name alone then
    picture.src = `${id}-preview.webp`;
    tile.insertBefore(picture, tile.querySelector('span'));
    tile.append(document.createElement('small'));
    const star = document.createElement('button');
    Object.assign(star, { type: 'button', className: 'star', textContent: '★', onclick: () => set('favourite', id) });
    tile.append(star);
    return tile;
  });
  [...$('views').children].forEach((tile, i) => {
    const { country, kinds, files, favourite } = state.views[i];
    tile.hidden = (!!chosenCountry && country !== chosenCountry) || (!!chosenKind && !kinds.includes(chosenKind));
    const star = tile.querySelector('.star');
    star.title = star.ariaLabel = t('Show in the tray menu');
    star.ariaPressed = favourite;
    const said = tile.querySelector('small');
    said.hidden = files === 'ready';
    if (files === 'missing') said.textContent = t('Not downloaded yet');
    if (files === 'downloading') said.textContent = t('Downloading…');
    if (files === 'failed') said.textContent = t('Download failed');
  });
  check($('views'), chosenMonitor ? monitors.find(m => m.id === chosenMonitor).view : state.view);
}

/** The slider's own number beside it, in its unit. */
const said = slider => { slider.nextElementSibling.value = `${slider.value}${slider.dataset.unit}`; };

let dragged; // the slider being dragged, which the program's state must not move

function showGroups() {
  for (const box of document.querySelectorAll('[data-group]')) {
    const key = box.dataset.group;
    let items = state.lists[key];
    // A clock time is chosen by its own button, which shows the field for it.
    const clock = key === 'timeOfDay' && /^\d/.test(state.timeOfDay);
    if (key === 'timeOfDay') items = [...items, { id: 'clock', name: t('Clock time') }];
    choices(box, items, ({ id, name }) => choice('chip', key, id, name, value => {
      set(key, value === 'clock' ? $('clock').value || '12:00' : value);
    }));
    check(box, clock ? 'clock' : state[key]);
  }
  const clock = /^\d/.test(state.timeOfDay);
  $('clock').hidden = !clock;
  if (clock && document.activeElement !== $('clock')) $('clock').value = state.timeOfDay.padStart(5, '0');
}

function show() {
  document.documentElement.lang = state.language;
  for (const element of document.querySelectorAll('[data-t]')) element.textContent = t(element.dataset.t);
  for (const element of document.querySelectorAll('[data-t-label]')) element.ariaLabel = t(element.dataset.tLabel);

  $('paused').hidden = !state.paused;
  $('version').textContent = `AlmScape ${state.version}`;
  showViews();

  showGroups();
  const lists = { ...state.lists, language: state.languages };
  const chosen = { provider: state.provider, language: state.languageChoice };
  for (const select of document.querySelectorAll('select[data-list]')) {
    choices(select, lists[select.dataset.list], ({ id, name }) => new Option(name, id));
    select.value = chosen[select.dataset.list];
  }
  for (const box of document.querySelectorAll('input[type="checkbox"]')) box.checked = state[box.dataset.set];
  for (const slider of document.querySelectorAll('input[type="range"]')) {
    if (slider === dragged) continue;
    slider.value = state[slider.dataset.set];
    said(slider);
  }
  for (const row of document.querySelectorAll('[data-custom]')) row.hidden = state.quality !== 'custom';
  $('battery').hidden = !state.loweredOnBattery;
  $('tmep').hidden = !state.tmep;
  $('warningsSaid').textContent = state.warningsSaid;
  showTyped();
  // After showTyped, which shows whatever this copy can do at all.
  $('installUpdate').hidden = !state.newer || !state.canInstall;
  $('download').hidden = !state.newer || state.canInstall;
  if (state.newer) {
    $('installUpdate').textContent = t('Install AlmScape {0}').replace('{0}', state.newer);
    $('download').textContent = t('Download AlmScape {0}…').replace('{0}', state.newer);
  }
  $('updateTitle').textContent = state.newer
    ? t('AlmScape {0} is available.').replace('{0}', state.newer)
    : `AlmScape ${state.version}`;
  $('updateSaid').textContent = state.updateSaid;
  $('updates').classList.toggle('newer', Boolean(state.newer));
  $('t-app').classList.toggle('newer', Boolean(state.newer));
}

const fields = [...document.querySelectorAll('[data-save]')];
const field = key => fields.find(input => input.dataset.save === key);
const complain = (at, text) => {
  for (const line of document.querySelectorAll(`[data-error="${at}"]`)) line.textContent = text;
};

/** The tabs with things to type: the place, the sensors, and what a weather source needs. */
function showTyped() {
  $('place').textContent = state.place ? filled('Location: {0}', state.place) : t('Location: at these coordinates');
  for (const input of fields) {
    // What is being typed stays until it is saved or given up.
    if (!input.dataset.typed) input.value = state[input.dataset.save] ?? '';
  }
  for (const part of document.querySelectorAll('[data-provider]')) part.hidden = state.provider !== part.dataset.provider;
  for (const element of document.querySelectorAll('[data-has]')) element.hidden = !state[element.dataset.has];
  $('shownAddress').textContent = state.shownAddress ?? '';

  $('sensors').hidden = !state.sensors.length;
  choices($('sensors'), state.sensors.map(shown => [shown, t('Remove')]), ([shown, text], index) => {
    const row = document.createElement('div');
    row.className = 'row';
    const name = document.createElement('span');
    name.textContent = shown;
    const remove = document.createElement('button');
    Object.assign(remove, { className: 'button', textContent: text, onclick: () => set('removeSensor', index, { shown }) });
    row.append(name, remove);
    return row;
  });
}

function showFound(places) {
  $('found').hidden = !places.length;
  $('found').replaceChildren(...places.map((name, index) => {
    const button = document.createElement('button');
    Object.assign(button, { className: 'row found', textContent: name,
      onclick: () => host.postMessage({ type: 'pick', index }) });
    return button;
  }));
}

/** What the program says about one request, apart from how things stand. */
function answer({ answer: kind, at, text, places, tab }) {
  if (kind === 'tab') open(tabs.findIndex(one => one.id === `t-${tab}`), true);
  if (kind === 'error') complain(at, text);
  if (kind === 'found') showFound(places);
  if (kind !== 'done') return;
  complain(at, '');
  if (at === 'place') showFound([]);
  const input = field(at === 'place' ? 'coordinates' : at);
  if (!input) return;
  delete input.dataset.typed;
  input.value = state[input.dataset.save] ?? '';
}

for (const input of fields) {
  const key = input.dataset.save;
  const send = () => { if (input.value.trim()) set(key, input.value); };
  input.oninput = () => {
    input.dataset.typed = '1';
    complain(key, '');
  };
  input.onkeydown = event => {
    if (event.key === 'Enter') send();
    if (event.key !== 'Escape') return;
    delete input.dataset.typed;
    input.value = state[key] ?? '';
    complain(key, '');
  };
  document.querySelector(`[data-send="${key}"]`).onclick = send;
}
for (const button of document.querySelectorAll('[data-forget]')) {
  button.onclick = () => set('forget', button.dataset.forget);
}
const search = () => {
  complain('place', '');
  showFound([]);
  if ($('search').value.trim()) host.postMessage({ type: 'search', text: $('search').value.trim() });
};
$('find').onclick = search;
$('search').onkeydown = event => { if (event.key === 'Enter') search(); };
$('locate').onclick = () => {
  complain('place', '');
  host.postMessage({ type: 'locate' });
};

const tabs = [...document.querySelectorAll('[role="tab"]')];
const selected = () => tabs.findIndex(tab => tab.ariaSelected === 'true');

function open(index, focus) {
  const chosen = tabs.at(index % tabs.length);
  for (const tab of tabs) {
    tab.ariaSelected = String(tab === chosen);
    tab.tabIndex = tab === chosen ? 0 : -1;
    $(tab.getAttribute('aria-controls')).hidden = tab !== chosen;
  }
  document.querySelector('main').scrollTop = 0;
  if (focus) chosen.focus();
}

tabs.forEach((tab, i) => {
  tab.onclick = () => open(i);
  tab.onkeydown = event => {
    const to = { ArrowDown: i + 1, ArrowRight: i + 1, ArrowUp: i - 1, ArrowLeft: i - 1, Home: 0, End: tabs.length - 1 }[event.key];
    if (to === undefined) return;
    event.preventDefault();
    open(to, true);
  };
});
addEventListener('keydown', event => {
  if (!event.ctrlKey || event.key !== 'Tab') return;
  event.preventDefault();
  open(selected() + (event.shiftKey ? -1 : 1), true);
});

$('continue').onclick = () => set('paused', false);
for (const control of document.querySelectorAll('[data-set]')) {
  // A slider says its number while it moves and is saved when it is let go.
  if (control.type === 'range') control.oninput = () => { dragged = control; said(control); };
  control.onchange = () => {
    dragged = undefined;
    const value = { checkbox: control.checked, range: Number(control.value) }[control.type];
    set(control.dataset.set, value ?? control.value);
  };
}
$('clock').onchange = () => { if ($('clock').value) set('timeOfDay', $('clock').value); };
for (const button of document.querySelectorAll('[data-open]')) {
  button.onclick = () => host.postMessage({ type: 'open', what: button.dataset.open });
}

$('checkUpdates').onclick = () => host.postMessage({ type: 'checkUpdates' });
$('installUpdate').onclick = () => host.postMessage({ type: 'installUpdate' });

host.addEventListener('message', event => {
  if (event.data.answer) {
    answer(event.data);
    return;
  }
  state = event.data;
  show();
});
host.postMessage({ type: 'ready' });
