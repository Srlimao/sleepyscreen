const { ipcRenderer } = require('electron');

// ─── State ────────────────────────────────────────────
let displays = [];
let settings = {};
let schedule = {};
let pendingHotkeys = {};

// ─── Init ─────────────────────────────────────────────
async function init() {
  const [displaysData, stored] = await Promise.all([
    ipcRenderer.invoke('get-displays'),
    ipcRenderer.invoke('get-settings'),
  ]);

  displays = displaysData;
  settings = stored.settings;
  schedule = stored.schedule;
  pendingHotkeys = { ...(settings.hotkeys || {}) };

  renderMonitors();
  loadSchedule();
  loadHotkeys();
  loadGeneral();
}

// ─── Tab Navigation ────────────────────────────────────
document.querySelectorAll('.nav-item').forEach(btn => {
  btn.addEventListener('click', () => {
    const tab = btn.dataset.tab;
    document.querySelectorAll('.nav-item').forEach(b => b.classList.remove('active'));
    document.querySelectorAll('.tab').forEach(t => t.classList.remove('active'));
    btn.classList.add('active');
    document.getElementById(`tab-${tab}`).classList.add('active');
  });
});

// ─── Titlebar Controls ─────────────────────────────────
document.getElementById('btn-close').addEventListener('click', () => ipcRenderer.send('close-settings'));
document.getElementById('btn-minimize').addEventListener('click', () => ipcRenderer.send('minimize-settings'));

// ─── Monitors Tab ─────────────────────────────────────
function renderMonitors() {
  const grid = document.getElementById('monitor-grid');
  grid.innerHTML = '';

  displays.forEach((display, index) => {
    const card = document.createElement('div');
    card.className = `monitor-card${display.enabled ? ' dimmed' : ''}`;
    card.id = `monitor-card-${display.id}`;

    const pct = display.dimLevel || 60;
    const b = display.bounds;
    // Use saved custom bounds for the input fields if they exist
    const cb = display.customBounds;
    const inputB = cb || b;
    const isCustom = !!cb;

    card.innerHTML = `
      <div class="monitor-header">
        <div>
          <div class="monitor-name">
            <span class="monitor-icon">🖥</span>
            Monitor ${index + 1}
          </div>
          <div class="monitor-dims" id="dims-label-${display.id}">${b.width}×${b.height}${isCustom ? ' <span style="color:var(--accent2)">(custom)</span>' : ''}</div>
        </div>
        <div style="display:flex;align-items:center;gap:10px">
          <button class="edit-bounds-btn" id="edit-btn-${display.id}">Edit Overlay</button>
          <label class="toggle">
            <input type="checkbox" id="toggle-${display.id}" ${display.enabled ? 'checked' : ''}>
            <span class="toggle-track"><span class="toggle-thumb"></span></span>
          </label>
        </div>
      </div>

      <div class="slider-row" style="margin-top:0">
        <span class="slider-label">Dim level</span>
        <div class="slider-wrap">
          <input type="range" id="slider-${display.id}" min="5" max="95" value="${pct}" class="slider">
          <!-- <span class="slider-value" id="val-${display.id}">${pct}%</span> -->
        </div>
      </div>

      <div class="bounds-editor" id="bounds-editor-${display.id}">
        <div class="bounds-grid">
          <div class="bounds-field">
            <label>X Position</label>
            <input type="number" class="bounds-input" id="bounds-x-${display.id}" value="${inputB.x}">
          </div>
          <div class="bounds-field">
            <label>Y Position</label>
            <input type="number" class="bounds-input" id="bounds-y-${display.id}" value="${inputB.y}">
          </div>
          <div class="bounds-field">
            <label>Width</label>
            <input type="number" class="bounds-input" id="bounds-w-${display.id}" value="${inputB.width}">
          </div>
          <div class="bounds-field">
            <label>Height</label>
            <input type="number" class="bounds-input" id="bounds-h-${display.id}" value="${inputB.height}">
          </div>
        </div>
        <div class="bounds-actions">
          <button class="btn-sm btn-apply" id="bounds-apply-${display.id}">Apply</button>
          <button class="btn-sm btn-reset-bounds" id="bounds-reset-${display.id}">Reset to Auto</button>
        </div>
        <div class="bounds-note">Changes take effect immediately on the overlay window.</div>
      </div>
    `;

    grid.appendChild(card);

    // ── Slider ──
    const slider = card.querySelector(`#slider-${display.id}`);
    const valEl = card.querySelector(`#val-${display.id}`);
    // Must set after appendChild so element is in DOM
    requestAnimationFrame(() => updateSliderBg(slider));

    slider.addEventListener('input', () => {
      const level = parseInt(slider.value);
      valEl.textContent = `${level}%`;
      updateSliderBg(slider);
      const enabled = card.querySelector(`#toggle-${display.id}`).checked;
      ipcRenderer.send('set-dim-level', { displayId: display.id, level, enabled });
    });

    // ── Toggle ──
    const toggle = card.querySelector(`#toggle-${display.id}`);
    toggle.addEventListener('change', () => {
      const enabled = toggle.checked;
      const level = parseInt(slider.value);
      card.classList.toggle('dimmed', enabled);
      ipcRenderer.send('set-dim-level', { displayId: display.id, level, enabled });
    });

    // ── Edit Bounds ──
    const editBtn = card.querySelector(`#edit-btn-${display.id}`);
    const boundsPanel = card.querySelector(`#bounds-editor-${display.id}`);

    editBtn.addEventListener('click', () => {
      const open = boundsPanel.classList.toggle('open');
      editBtn.classList.toggle('active', open);
    });

    card.querySelector(`#bounds-apply-${display.id}`).addEventListener('click', () => {
      const bounds = {
        x: parseInt(card.querySelector(`#bounds-x-${display.id}`).value) || 0,
        y: parseInt(card.querySelector(`#bounds-y-${display.id}`).value) || 0,
        width: parseInt(card.querySelector(`#bounds-w-${display.id}`).value) || 800,
        height: parseInt(card.querySelector(`#bounds-h-${display.id}`).value) || 600,
      };
      ipcRenderer.send('set-overlay-bounds', { displayId: display.id, bounds });
      // Update label
      card.querySelector(`#dims-label-${display.id}`).textContent =
        `${bounds.width}×${bounds.height} (custom)`;
    });

    card.querySelector(`#bounds-reset-${display.id}`).addEventListener('click', () => {
      ipcRenderer.send('reset-overlay-bounds', { displayId: display.id });
      // Restore auto-detected display bounds in inputs
      card.querySelector(`#bounds-x-${display.id}`).value = b.x;
      card.querySelector(`#bounds-y-${display.id}`).value = b.y;
      card.querySelector(`#bounds-w-${display.id}`).value = b.width;
      card.querySelector(`#bounds-h-${display.id}`).value = b.height;
      card.querySelector(`#dims-label-${display.id}`).innerHTML = `${b.width}×${b.height}`;
    });
  });

  // ── Global Slider ──
  const globalSlider = document.getElementById('slider-global');
  const globalVal = document.getElementById('val-global');
  requestAnimationFrame(() => updateSliderBg(globalSlider));

  globalSlider.addEventListener('input', () => {
    const level = parseInt(globalSlider.value);
    globalVal.textContent = `${level}%`;
    updateSliderBg(globalSlider);
    displays.forEach(d => {
      const s = document.getElementById(`slider-${d.id}`);
      const v = document.getElementById(`val-${d.id}`);
      if (s) { s.value = level; updateSliderBg(s); }
      if (v) v.textContent = `${level}%`;
    });
  });

  // ── Dim All button ──
  document.getElementById('btn-toggle-all').addEventListener('click', () => {
    const level = parseInt(globalSlider.value);
    const anyEnabled = displays.some(d => {
      const t = document.getElementById(`toggle-${d.id}`);
      return t && t.checked;
    });
    displays.forEach(d => {
      const t = document.getElementById(`toggle-${d.id}`);
      const c = document.getElementById(`monitor-card-${d.id}`);
      if (t) t.checked = !anyEnabled;
      if (c) c.classList.toggle('dimmed', !anyEnabled);
      ipcRenderer.send('set-dim-level', { displayId: d.id, level, enabled: !anyEnabled });
    });
    document.getElementById('btn-toggle-all').textContent = anyEnabled ? 'Dim All' : 'Undim All';
  });
}

// ─── Schedule Tab ──────────────────────────────────────
function loadSchedule() {
  document.getElementById('schedule-enabled').checked = schedule.enabled || false;
  document.getElementById('schedule-start').value = schedule.startTime || '20:00';
  document.getElementById('schedule-end').value = schedule.endTime || '08:00';
  document.getElementById('schedule-dim').value = schedule.dimLevel || 70;
  document.getElementById('val-schedule-dim').textContent = `${schedule.dimLevel || 70}%`;

  const scheduledDays = schedule.days ?? [0, 1, 2, 3, 4, 5, 6];
  document.querySelectorAll('.day-btn').forEach(btn => {
    const day = parseInt(btn.dataset.day);
    btn.classList.toggle('active', scheduledDays.includes(day));
    btn.addEventListener('click', () => btn.classList.toggle('active'));
  });

  updateScheduleBodyState();
  document.getElementById('schedule-enabled').addEventListener('change', updateScheduleBodyState);

  // Schedule dim slider
  const scheduleDimSlider = document.getElementById('schedule-dim');
  updateSliderBg(scheduleDimSlider);
  scheduleDimSlider.addEventListener('input', () => {
    const v = parseInt(scheduleDimSlider.value);
    document.getElementById('val-schedule-dim').textContent = `${v}%`;
    updateSliderBg(scheduleDimSlider);
  });
}

function updateScheduleBodyState() {
  const enabled = document.getElementById('schedule-enabled').checked;
  document.getElementById('schedule-body').classList.toggle('disabled', !enabled);
}

// ─── Hotkeys Tab ───────────────────────────────────────
function loadHotkeys() {
  const hotkeys = settings.hotkeys || {};

  // Main toggle all
  setHotkeyFieldValue('hk-toggleAll', hotkeys.toggleAll || 'Ctrl+Shift+D');
  setupHotkeyField(document.getElementById('hk-toggleAll'), 'toggleAll');

  // Per-monitor hotkeys
  const card = document.getElementById('monitor-hotkeys-card');
  card.innerHTML = '';

  displays.forEach((display, index) => {
    const action = `monitor${index + 1}`;
    const defaultKey = `Ctrl+Shift+${index + 1}`;
    const currentKey = hotkeys[action] || defaultKey;

    const row = document.createElement('div');
    row.className = 'hotkey-row';
    row.innerHTML = `
      <div class="hotkey-label">
        <div class="card-label">Toggle Monitor ${index + 1}</div>
        <div class="card-sublabel">${display.bounds.width}×${display.bounds.height}</div>
      </div>
      <div class="hotkey-field" id="hk-${action}" data-action="${action}" tabindex="0">${currentKey}</div>
    `;
    card.appendChild(row);
    pendingHotkeys[action] = currentKey;
    setupHotkeyField(row.querySelector(`#hk-${action}`), action);
  });
}

function setHotkeyFieldValue(fieldId, value) {
  const el = document.getElementById(fieldId);
  if (el) el.textContent = value;
}

function setupHotkeyField(el, action) {
  pendingHotkeys[action] = el.textContent.trim();

  el.addEventListener('click', () => startRecording(el, action));
  el.addEventListener('keydown', e => {
    if (el.classList.contains('recording')) {
      e.preventDefault();
      const combo = buildCombo(e);
      if (combo) {
        el.textContent = combo;
        pendingHotkeys[action] = combo;
        el.classList.remove('recording');
      }
    }
  });
  el.addEventListener('blur', () => el.classList.remove('recording'));
}

function startRecording(el, action) {
  document.querySelectorAll('.hotkey-field.recording').forEach(f => f.classList.remove('recording'));
  el.classList.add('recording');
  el.textContent = 'Press keys...';
  el.focus();
}

function buildCombo(e) {
  const mods = [];
  if (e.ctrlKey) mods.push('Ctrl');
  if (e.altKey) mods.push('Alt');
  if (e.shiftKey) mods.push('Shift');
  if (e.metaKey) mods.push('Super');

  const ignore = ['Control', 'Alt', 'Shift', 'Meta', 'AltGraph'];
  if (ignore.includes(e.key)) return null;

  const key = e.key.length === 1 ? e.key.toUpperCase() : e.key;
  if (mods.length === 0) return null; // require at least one modifier

  return [...mods, key].join('+');
}

// ─── General Tab ──────────────────────────────────────
function loadGeneral() {
  document.getElementById('launch-startup').checked = settings.launchAtStartup || false;
  const defaultDim = settings.defaultDimLevel ?? 60;
  const defaultDimSlider = document.getElementById('default-dim');
  defaultDimSlider.value = defaultDim;
  document.getElementById('val-default-dim').textContent = `${defaultDim}%`;
  updateSliderBg(defaultDimSlider);

  defaultDimSlider.addEventListener('input', () => {
    const v = parseInt(defaultDimSlider.value);
    document.getElementById('val-default-dim').textContent = `${v}%`;
    updateSliderBg(defaultDimSlider);
  });
}

// ─── Save ─────────────────────────────────────────────
document.getElementById('btn-save').addEventListener('click', () => {
  const activeDays = [...document.querySelectorAll('.day-btn.active')].map(b => parseInt(b.dataset.day));

  const newSettings = {
    defaultDimLevel: parseInt(document.getElementById('default-dim').value),
    launchAtStartup: document.getElementById('launch-startup').checked,
    hotkeys: { ...pendingHotkeys },
  };

  const newSchedule = {
    enabled: document.getElementById('schedule-enabled').checked,
    startTime: document.getElementById('schedule-start').value,
    endTime: document.getElementById('schedule-end').value,
    dimLevel: parseInt(document.getElementById('schedule-dim').value),
    days: activeDays,
  };

  ipcRenderer.send('save-settings', { settings: newSettings, schedule: newSchedule });

  const hint = document.getElementById('save-hint');
  hint.textContent = '✓ Saved successfully';
  hint.classList.add('visible');
  setTimeout(() => hint.classList.remove('visible'), 2500);
});

// ─── Slider Gradient Helper ────────────────────────────
function updateSliderBg(slider) {
  const min = parseInt(slider.min) || 0;
  const max = parseInt(slider.max) || 100;
  const val = parseInt(slider.value);
  const pct = ((val - min) / (max - min)) * 100;
  slider.style.setProperty('--pct', `${pct}%`);
}

// ─── Bootstrap ────────────────────────────────────────
init();
