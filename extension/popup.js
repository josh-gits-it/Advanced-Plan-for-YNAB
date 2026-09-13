const toggle = document.getElementById('enableToggle');
const badge = document.getElementById('statusBadge');
const msg = document.getElementById('refreshMsg');
const versionBadge = document.getElementById('versionBadge');

if (versionBadge && chrome.runtime?.getManifest) {
  const manifest = chrome.runtime.getManifest();
  if (manifest?.version) {
    versionBadge.textContent = `v${manifest.version}`;
  }
}

// Load initial state
chrome.storage.local.get({ enabled: true }, (result) => {
  toggle.checked = result.enabled;
  updateUI(result.enabled);
});

// Save state on change
toggle.addEventListener('change', () => {
  const enabled = toggle.checked;
  chrome.storage.local.set({ enabled }, () => {
    updateUI(enabled);
    msg.style.display = 'block';
  });
});

function updateUI(enabled) {
  if (enabled) {
    badge.className = 'status-badge enabled';
    badge.innerHTML = '<span style="display:inline-block; width:6px; height:6px; background-color:currentColor; border-radius:50%"></span> <span>ACTIVE</span>';
  } else {
    badge.className = 'status-badge disabled';
    badge.innerHTML = '<span style="display:inline-block; width:6px; height:6px; background-color:currentColor; border-radius:50%"></span> <span>DISABLED</span>';
  }
}
