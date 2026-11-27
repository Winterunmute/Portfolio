'use strict';

const desktop = document.querySelector('#desktop');
const shortcuts = desktop.querySelector('.desktop-icons');
const taskbar = document.querySelector('#taskbar');
const tasks = document.querySelector('#tasks');
const start = document.querySelector('#start');
const startMenu = document.querySelector('#start-menu');
const showDesktop = document.querySelector('#show-desktop');
const compact = matchMedia('(max-width: 760px)');
const windows = new Map();
let stack = [];
let active = null;

function icon(name) {
  const element = document.createElement('span');
  element.className = 'icon icon-' + name;
  element.setAttribute('aria-hidden', 'true');
  return element;
}

function control(action, label) {
  const button = document.createElement('button');
  const glyph = document.createElement('span');
  button.type = 'button';
  button.dataset.action = action;
  button.setAttribute('aria-label', label);
  button.title = label;
  glyph.className = 'control-symbol';
  glyph.setAttribute('aria-hidden', 'true');
  button.append(glyph);
  return button;
}

function clamp(value, min, max) {
  return Math.min(Math.max(value, min), max);
}

function defaultRectangle(id) {
  const width = desktop.clientWidth;
  const height = desktop.clientHeight;
  const rail = 112;
  const gap = 16;
  const available = Math.max(620, width - rail - 24);
  const aboutWidth = Math.min(442, Math.round((available - gap) * 0.45));
  const projectsWidth = Math.min(560, available - aboutWidth - gap);
  const left = Math.max(rail, Math.round((width + rail - aboutWidth - projectsWidth - gap) / 2));
  const top = clamp(Math.round(height * 0.075), 20, 58);

  if (id === 'about') return { x: left, y: top, w: aboutWidth, h: 425 };
  if (id === 'projects') {
    const w = Math.min(560, Math.max(300, Math.round(width * 0.42)));
    const aboutLeft = Math.max(rail, Math.round((width - 660) * 0.3));
    return { x: Math.max(rail, aboutLeft - 48), y: Math.round(height * 0.72), w, h: 444 };
  }

  const index = [...windows.keys()].indexOf(id);
  const offset = (index % 4) * 18;
  const dialog = id === 'contact';
  const preferredWidth = dialog ? 355 : 565;
  const preferredHeight = dialog ? 246 : id === 'skills' ? height : 472;
  return {
    x: Math.round((width - preferredWidth) / 2) + offset,
    y: top + 46 + offset,
    w: preferredWidth,
    h: preferredHeight
  };
}

function overlaps(a, b, gap = 0) {
  return a.x - gap < b.x + b.w && a.x + a.w + gap > b.x &&
    a.y - gap < b.y + b.h && a.y + a.h + gap > b.y;
}

const heightCache = new Map();
function naturalWindowHeight(app, windowWidth) {
  if (app.element.querySelector('.screenshot')) return desktop.clientHeight;
  const contentWidth = Math.max(120, Math.round(windowWidth - 8));
  const key = app.id + '@' + contentWidth + '@' + compact.matches;
  if (heightCache.has(key)) return heightCache.get(key);

  const content = app.element.querySelector('.window-content');
  const probe = content.cloneNode(true);
  probe.removeAttribute('tabindex');
  probe.removeAttribute('aria-labelledby');
  probe.querySelectorAll('[id]').forEach(element => element.removeAttribute('id'));
  Object.assign(probe.style, {
    position: 'absolute', top: '0', left: '0', visibility: 'hidden', pointerEvents: 'none',
    width: contentWidth + 'px', height: 'auto', flex: 'none', overflow: 'visible'
  });
  desktop.append(probe);
  const contentHeight = probe.getBoundingClientRect().height;
  probe.remove();

  const element = app.element;
  const chrome = 8 + 27 + (element.querySelector('.window-nav') ? 28 : 0) +
    (element.querySelector('.window-status') ? 25 : 0);
  const needed = Math.ceil(chrome + contentHeight + 20);
  heightCache.set(key, needed);
  return needed;
}

const mainWindowIds = ['about', 'projects', 'contact', 'experience', 'skills'];
function isMainWindow(id) {
  return mainWindowIds.includes(id);
}

// Default rectangles for the five main windows. Positions are percentages of the
// desktop area above the taskbar; minimum widths keep the text readable on
// smaller screens. The columns are chosen so later windows never cover the text
// of earlier ones - only the outer frames may touch.
function mainLayout() {
  const width = desktop.clientWidth;
  const height = desktop.clientHeight;
  const rail = 112;
  const margin = 12;
  const gap = 8;
  const top = Math.max(8, Math.round(height * 0.01));

  const skillsW = clamp(Math.round(width * 0.24), 380, 620);
  const skills = { x: width - skillsW - margin, y: top, w: skillsW, h: height - top - margin };

  const aboutW = clamp(Math.round(width * 0.26), 380, 660);
  const about = {
    x: clamp(Math.round(width * 0.27), rail + gap, width - aboutW - margin),
    y: top,
    w: aboutW,
    h: 0
  };
  about.h = Math.min(naturalWindowHeight(windows.get('about'), about.w), height - top - margin);

  const projectsW = clamp(Math.min(Math.round(width * 0.23), about.x - rail - gap), 180, 560);
  const projectsY = Math.round(height * 0.48);
  const projects = {
    x: rail,
    y: projectsY,
    w: projectsW,
    h: Math.min(
      Math.max(Math.round(height * 0.5), naturalWindowHeight(windows.get('projects'), projectsW)),
      height - projectsY - margin
    )
  };

  const middleLeft = about.x + about.w + gap;
  const middleRight = skills.x - gap;
  const middleWidth = Math.max(160, middleRight - middleLeft);

  const contactW = clamp(Math.min(Math.round(width * 0.14), middleWidth), 160, 360);
  const contactY = Math.round(height * 0.18);
  const contact = {
    x: clamp(Math.round(width * 0.59), middleLeft, middleRight - contactW),
    y: contactY,
    w: contactW,
    h: Math.min(naturalWindowHeight(windows.get('contact'), contactW), height - contactY - margin)
  };

  const experienceW = clamp(Math.min(Math.round(width * 0.22), middleWidth), 160, 460);
  const experienceH = naturalWindowHeight(windows.get('experience'), experienceW);
  const minY = Math.max(top, contact.y + contact.h + gap);
  const desiredY = Math.max(minY, Math.round(height * 0.55));
  const experienceY = clamp(Math.min(desiredY, height - experienceH - margin), minY, desiredY);
  const experience = {
    x: clamp(Math.round(width * 0.52), middleLeft, middleRight - experienceW),
    y: experienceY,
    w: experienceW,
    h: Math.min(experienceH, height - experienceY - margin)
  };

  return { about, projects, contact, experience, skills };
}

// Put a new window in free space beside the open ones instead of on top of them.
function availableRectangle(app) {
  const preferred = defaultRectangle(app.id);
  if (app.id === 'about' || compact.matches) return preferred;

  const gap = app.id === 'projects' ? 8 : 12;
  const bottomMargin = app.id === 'projects' ? 4 : 12;
  const bounds = {
    left: 112, top: 12,
    right: desktop.clientWidth - 12, bottom: desktop.clientHeight - bottomMargin
  };
  const occupied = [...windows.values()]
    .filter(other => other !== app && other.state === 'open' && !other.maximized && other.rectangle)
    .map(other => other.rectangle);

  const bands = [{ side: 'center', x: bounds.left, y: bounds.top, w: bounds.right - bounds.left, h: bounds.bottom - bounds.top }];
  for (const other of occupied) {
    bands.push({ side: 'right', x: other.x + other.w + gap, y: bounds.top, w: bounds.right - other.x - other.w - gap, h: bounds.bottom - bounds.top });
    bands.push({ side: 'bottom', x: bounds.left, y: other.y + other.h + gap, w: bounds.right - bounds.left, h: bounds.bottom - other.y - other.h - gap });
    bands.push({ side: 'left', x: bounds.left, y: bounds.top, w: other.x - gap - bounds.left, h: bounds.bottom - bounds.top });
    bands.push({ side: 'top', x: bounds.left, y: bounds.top, w: bounds.right - bounds.left, h: other.y - gap - bounds.top });
  }

  const rank = app.id === 'projects'
    ? { bottom: 0, left: 1, right: 2, top: 3, center: 4 }
    : { right: 0, bottom: 1, left: 2, top: 3, center: 4 };
  const collect = (minWidth, minHeight, obstacles = occupied) => {
    const found = [];
    for (const band of bands) {
      if (band.w < minWidth || band.h < minHeight) continue;
      let regions = [band];
      for (const other of obstacles) {
        const next = [];
        for (const region of regions) {
          if (!overlaps(region, other, gap)) {
            next.push(region);
            continue;
          }
          const parts = [
            { x: region.x, y: region.y, w: other.x - gap - region.x, h: region.h },
            { x: other.x + other.w + gap, y: region.y, w: region.x + region.w - other.x - other.w - gap, h: region.h },
            { x: region.x, y: region.y, w: region.w, h: other.y - gap - region.y },
            { x: region.x, y: other.y + other.h + gap, w: region.w, h: region.y + region.h - other.y - other.h - gap }
          ];
          for (const part of parts) {
            if (part.w >= minWidth && part.h >= minHeight) next.push(part);
          }
        }
        regions = next;
      }
      for (const region of regions) {
        const w = Math.min(preferred.w, region.w);
        const needed = app.id === 'about' ? preferred.h : naturalWindowHeight(app, w);
        const h = Math.min(needed, region.h);
        const rectangle = {
          x: clamp(preferred.x, region.x, region.x + region.w - w),
          y: clamp(preferred.y, region.y, region.y + region.h - h),
          w, h
        };
        found.push({
          rectangle,
          order: rank[band.side],
          distance: Math.hypot(rectangle.x - preferred.x, rectangle.y - preferred.y)
        });
      }
    }
    return found;
  };

  const choose = candidates => {
    if (!candidates.length) return null;
    candidates.sort((a, b) => a.order - b.order || a.distance - b.distance);
    return candidates[0].rectangle;
  };
  for (const [minWidth, minHeight] of [[360, 220], [280, 180], [220, 140]]) {
    const rectangle = choose(collect(minWidth, minHeight));
    if (rectangle) return rectangle;
  }

  const about = windows.get('about');
  if (about !== app && about.state === 'open' && about.rectangle) {
    const rectangle = choose(collect(180, 120, [about.rectangle]));
    if (rectangle) return rectangle;
  }

  const cascade = (occupied.length % 4) * 18;
  return { ...preferred, x: preferred.x + cascade, y: preferred.y + cascade };
}

function place(app, rectangle) {
  const width = desktop.clientWidth;
  const height = desktop.clientHeight;
  const w = clamp(rectangle.w, Math.min(180, width), width);
  const h = clamp(rectangle.h, Math.min(120, height), height);
  const x = clamp(rectangle.x, 0, width - w);
  const y = clamp(rectangle.y, 0, height - h);
  Object.assign(app.element.style, { left: x + 'px', top: y + 'px', width: w + 'px', height: h + 'px' });
  app.rectangle = { x, y, w, h };
}

function render() {
  active = stack.at(-1) ?? null;
  shortcuts.hidden = Boolean(active && (compact.matches || active.maximized));
  for (const app of windows.values()) {
    const index = stack.indexOf(app);
    const focused = app === active;
    app.element.hidden = index === -1 || (compact.matches && !focused);
    app.element.style.zIndex = String(index + 1);
    app.element.classList.toggle('is-active', focused);
    app.element.classList.toggle('is-maximized', app.maximized);
    app.task.hidden = app.state === 'closed';
    app.task.setAttribute('aria-pressed', String(focused));
    if (app.shortcut && focused) app.shortcut.setAttribute('aria-current', 'location');
    else app.shortcut?.removeAttribute('aria-current');
    if (app.maximize) {
      const label = (app.maximized ? 'Restore ' : 'Maximize ') + app.label;
      app.maximize.setAttribute('aria-pressed', String(app.maximized));
      app.maximize.setAttribute('aria-label', label);
      app.maximize.title = label;
    }
  }
  if (active) revealTask(active.task);
}

function revealTask(task) {
  const bar = tasks.getBoundingClientRect();
  const bounds = task.getBoundingClientRect();
  if (bounds.right > bar.right) tasks.scrollLeft += bounds.right - bar.right;
  else if (bounds.left < bar.left) tasks.scrollLeft += bounds.left - bar.left;
}

function activate(app) {
  if (app === active && app.state === 'open') return;
  if (!compact.matches) {
    if (isMainWindow(app.id)) place(app, mainLayout()[app.id]);
    else if (!app.rectangle) place(app, availableRectangle(app));
  }
  app.state = 'open';
  stack = stack.filter(window => window !== app);
  stack.push(app);
  render();
}

function focusContent(app) {
  const input = app?.element.querySelector('.utility-form input, #run-command');
  const content = app?.element.querySelector('.window-content');
  (input ?? content ?? start).focus({ preventScroll: true });
}

function setFragment(id, replace = false) {
  const fragment = id ? '#' + id : '';
  if (location.hash !== fragment) history[replace ? 'replaceState' : 'pushState'](null, '', fragment || location.href.split('#')[0]);
}

function open(app, { navigate = true, focus = true } = {}) {
  activate(app);
  if (navigate) setFragment(app.id);
  if (focus) focusContent(app);
}

function hide(app, state) {
  app.state = state;
  stack = stack.filter(window => window !== app);
  if (state === 'closed') {
    app.maximized = false;
    app.element.querySelector('.window-content').scrollTop = 0;
  }
  render();
  if (location.hash === '#' + app.id) setFragment(active?.id, true);
  if (state === 'minimized') {
    revealTask(app.task);
    app.task.focus({ preventScroll: true });
  }
  else if (active) focusContent(active);
  else (app.shortcut ?? start).focus({ preventScroll: true });
}

function toggleMaximized(app) {
  if (compact.matches || !app.maximize) return;
  app.maximized = !app.maximized;
  render();
}

function addGeometryControl(app, handle, resize = false) {
  const allowed = () => !compact.matches && !app.maximized;
  const update = (from, dx, dy) => {
    if (resize) {
      if (app.id === 'about') app.autoFit = false;
      place(app, {
        ...from,
        w: Math.min(from.w + dx, desktop.clientWidth - from.x),
        h: Math.min(from.h + dy, desktop.clientHeight - from.y)
      });
    } else {
      place(app, { ...from, x: from.x + dx, y: from.y + dy });
    }
  };
  let pointer = null;

  handle.addEventListener('pointerdown', event => {
    if (!allowed() || event.button !== 0 || pointer) return;
    activate(app);
    pointer = { id: event.pointerId, x: event.clientX, y: event.clientY, from: app.rectangle };
    handle.setPointerCapture(event.pointerId);
  });
  handle.addEventListener('pointermove', event => {
    if (pointer?.id !== event.pointerId || !allowed()) return;
    update(pointer.from, event.clientX - pointer.x, event.clientY - pointer.y);
  });
  handle.addEventListener('lostpointercapture', () => { pointer = null; });
  handle.addEventListener('keydown', event => {
    const directions = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
    const direction = directions[event.key];
    if (!direction || !allowed()) return;
    event.preventDefault();
    const step = event.shiftKey ? 4 : 18;
    update(app.rectangle, direction[0] * step, direction[1] * step);
  });
}

function registerWindow(element) {
  const { id, dataset: { title: label, icon: glyph } } = element;
  const caption = document.createElement('span');
  const grip = document.createElement('div');
  const titleBar = document.createElement('header');
  const controls = document.createElement('div');
  const task = document.createElement('button');
  const taskLabel = document.createElement('span');
  const app = {
    id, label, element, task, state: 'closed', maximized: false, autoFit: id === 'about',
    shortcut: desktop.querySelector('.desktop-icons a[href="#' + id + '"]')
  };
  windows.set(id, app);

  titleBar.className = 'window-title';
  grip.className = 'window-grip';
  grip.tabIndex = 0;
  grip.setAttribute('aria-label', label + ' title bar. Use arrow keys to move the window.');
  caption.className = 'window-caption';
  caption.textContent = label;
  grip.append(icon(glyph), caption);
  controls.className = 'window-controls';
  const minimize = control('minimize', 'Minimize ' + label);
  const close = control('close', 'Close ' + label);
  controls.append(minimize);
  if (!element.hasAttribute('data-fixed')) {
    app.maximize = control('maximize', 'Maximize ' + label);
    app.maximize.addEventListener('click', () => toggleMaximized(app));
    controls.append(app.maximize);

    const resize = control('resize', 'Resize ' + label + ' with the arrow keys');
    resize.className = 'window-resize';
    element.append(resize);
    addGeometryControl(app, resize, true);
  }
  controls.append(close);
  titleBar.append(grip, controls);
  element.prepend(titleBar);

  task.type = 'button';
  task.title = label;
  task.setAttribute('aria-controls', id);
  taskLabel.textContent = label;
  task.append(icon(glyph), taskLabel);
  tasks.append(task);

  addGeometryControl(app, grip);
  grip.addEventListener('dblclick', () => toggleMaximized(app));
  element.addEventListener('pointerdown', () => activate(app));
  element.addEventListener('focusin', () => activate(app));
  minimize.addEventListener('click', () => hide(app, 'minimized'));
  close.addEventListener('click', () => hide(app, 'closed'));
  task.addEventListener('click', () => {
    if (active === app) hide(app, 'minimized');
    else open(app);
  });
}

function setMenu(isOpen, focusStart = false) {
  if (isOpen === !startMenu.hidden) return;
  startMenu.hidden = !isOpen;
  start.setAttribute('aria-expanded', String(isOpen));
  if (isOpen) startMenu.querySelector('summary, a').focus({ preventScroll: true });
  else {
    startMenu.querySelectorAll('details[open]').forEach(folder => { folder.open = false; });
    if (focusStart) start.focus({ preventScroll: true });
  }
}

function fromLocation() {
  let id;
  try { id = decodeURIComponent(location.hash.slice(1)); }
  catch { return; }
  const app = windows.get(id === 'hero' ? 'about' : id);
  if (app) open(app, { navigate: false, focus: false });
  else if (!id) activate(windows.get('about'));
}

for (const element of desktop.querySelectorAll('.portfolio-window')) registerWindow(element);
document.documentElement.classList.add('enhanced');
taskbar.hidden = false;
fromLocation();

document.addEventListener('click', event => {
  if (event.defaultPrevented || event.button !== 0 || event.ctrlKey || event.metaKey || event.altKey || event.shiftKey) return;
  const link = event.target.closest('a');
  const href = link?.getAttribute('href');
  if (!href) return;
  if (startMenu.contains(link)) setMenu(false, !href.startsWith('#'));
  if (href.startsWith('#') && windows.has(href.slice(1))) {
    event.preventDefault();
    open(windows.get(href.slice(1)));
  }
});
document.addEventListener('pointerdown', event => {
  if (!startMenu.contains(event.target) && !start.contains(event.target)) setMenu(false);
});
document.addEventListener('keydown', event => {
  if (event.key === 'Escape' && !startMenu.hidden) {
    event.preventDefault();
    setMenu(false, true);
  }
});
start.addEventListener('click', () => setMenu(startMenu.hidden, true));
startMenu.addEventListener('toggle', event => {
  if (event.target.matches('details') && event.target.open) {
    startMenu.querySelectorAll('details[open]').forEach(folder => {
      if (folder !== event.target) folder.open = false;
    });
  }
}, true);
showDesktop.addEventListener('click', () => {
  for (const app of stack) app.state = 'minimized';
  stack = [];
  render();
  setFragment(null, true);
  shortcuts.querySelector('a').focus({ preventScroll: true });
});

function layoutWindows() {
  const layout = compact.matches ? null : mainLayout();
  for (const app of windows.values()) {
    app.element.querySelector('.window-grip').tabIndex = compact.matches ? -1 : 0;
    if (compact.matches) continue;
    if (isMainWindow(app.id)) place(app, layout[app.id]);
    else if (app.rectangle) place(app, app.rectangle);
  }
  render();
}
compact.addEventListener('change', layoutWindows);
addEventListener('resize', layoutWindows);
addEventListener('hashchange', fromLocation);
layoutWindows();

const clock = document.querySelector('#clock');
const localTime = new Intl.DateTimeFormat(undefined, { hour: 'numeric', minute: '2-digit' });
const localDate = new Intl.DateTimeFormat(undefined, { dateStyle: 'full' });
function updateClock() {
  const now = new Date();
  clock.textContent = localTime.format(now);
  clock.dateTime = now.toISOString();
  clock.title = localDate.format(now);
  setTimeout(updateClock, 60_000 - (Date.now() % 60_000));
}
updateClock();

const findForm = document.querySelector('#find-form');
const queryInput = document.querySelector('#find-query');
const resultList = document.querySelector('#find-results');
const resultStatus = document.querySelector('#find-status');
const index = [...document.querySelectorAll('#projects .project-list a')].map(link => {
  const id = link.hash.slice(1);
  const app = windows.get(id);
  return { id, title: app.label, type: 'Project', text: link.textContent + ' ' + app.element.querySelector('.window-content').textContent };
});
for (const group of document.querySelectorAll('#skills .skill-list > div')) {
  const title = group.querySelector('dt').textContent;
  for (const skill of group.querySelectorAll('li')) {
    index.push({ id: 'skills', title: skill.textContent, type: title, text: title + ' ' + skill.textContent, skill });
  }
}

function find() {
  const tokens = queryInput.value.toLocaleLowerCase().trim().split(/\s+/).filter(Boolean);
  resultList.replaceChildren();
  if (!tokens.length) {
    resultStatus.textContent = '';
    return;
  }
  const matches = index.filter(entry => tokens.every(token => entry.text.toLocaleLowerCase().includes(token)));
  resultStatus.textContent = matches.length === 1 ? '1 result' : matches.length + ' results';
  for (const entry of matches) {
    const item = document.createElement('li');
    const link = document.createElement('a');
    const type = document.createElement('span');
    link.href = '#' + entry.id;
    link.textContent = entry.title;
    if (entry.skill) link.addEventListener('click', event => {
      if (event.ctrlKey || event.metaKey || event.altKey || event.shiftKey) return;
      event.preventDefault();
      open(windows.get('skills'), { focus: false });
      entry.skill.tabIndex = -1;
      entry.skill.focus({ preventScroll: true });
      entry.skill.scrollIntoView({ block: 'nearest' });
    });
    type.textContent = entry.type;
    item.append(link, type);
    resultList.append(item);
  }
}
findForm.addEventListener('submit', event => { event.preventDefault(); find(); });
queryInput.addEventListener('input', find);

const runForm = document.querySelector('#run-form');
const runInput = document.querySelector('#run-command');
const terminal = document.querySelector('#terminal-output');

function terminalLine(message, prompt = false) {
  const line = document.createElement('p');
  line.textContent = (prompt ? 'RB> ' : '') + message;
  if (prompt) line.className = 'terminal-prompt';
  terminal.append(line);
  if (terminal.childElementCount > 60) terminal.firstElementChild.remove();
  terminal.scrollTop = terminal.scrollHeight;
}

runForm.addEventListener('submit', event => {
  event.preventDefault();
  const input = runInput.value.trim();
  if (!input) return;
  runInput.value = '';
  terminalLine(input, true);
  const [command, ...words] = input.toLowerCase().split(/\s+/);
  const argument = words.join(' ');
  switch (command) {
    case 'help':
      terminalLine('open <name>  Open a portfolio window. Try “open projects” or “open SEELE”.');
      terminalLine('find <text>  Search projects and skills.');
      terminalLine('list         List available windows.');
      terminalLine('clear        Clear this command log.');
      break;
    case 'list':
      terminalLine([...windows.keys()].join(', '));
      break;
    case 'clear':
      terminal.replaceChildren();
      break;
    case 'open': {
      const app = windows.get(argument) ?? [...windows.values()].find(candidate => candidate.label.toLowerCase() === argument);
      if (app) open(app);
      else terminalLine('Window not found. Type “list” for available names.');
      break;
    }
    case 'find':
      queryInput.value = input.slice(command.length).trim();
      find();
      open(windows.get('find'));
      break;
    default:
      terminalLine('Unknown command. Type “help” for available commands.');
  }
});
