// The settings window. It shows the state the program sends and asks the program for changes; texts from
// outside go into the page only as text.
const host = window.chrome.webview;
const $ = id => document.getElementById(id);

let state;
let chosenMonitor = ''; // empty for all of them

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

  choices($('views'), state.views, ({ id, name }) => {
    const tile = choice('view', 'view', id, name,
      view => set('view', view, chosenMonitor ? { monitor: chosenMonitor } : {}));
    const picture = document.createElement('img');
    picture.alt = '';
    picture.onerror = () => picture.remove(); // the name alone then
    picture.src = `${id}-preview.webp`;
    tile.insertBefore(picture, tile.lastChild);
    return tile;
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
  for (const select of document.querySelectorAll('select')) {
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
  $('source').hidden = !['openweathermap', 'custom'].includes(state.provider);
  $('update').hidden = !state.newer;
  if (state.newer) $('update').firstElementChild.textContent = t('Download AlmScape {0}…').replace('{0}', state.newer);
}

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

host.addEventListener('message', event => {
  state = event.data;
  show();
});
host.postMessage({ type: 'ready' });
