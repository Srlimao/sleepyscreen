const { ipcRenderer } = require('electron');

const overlay = document.getElementById('overlay');

ipcRenderer.on('set-dim', (event, opacity) => {
  overlay.style.opacity = Math.max(0, Math.min(0.95, opacity));
});
