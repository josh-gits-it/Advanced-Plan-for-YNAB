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
    msg.style.display = 'flex';
  });
});

// Account Reconciliation settings (chrome.storage.sync — live-applied without page refresh)
const showReconcileIndicatorToggle = document.getElementById('showReconcileIndicatorToggle');
const enableBulkReconcileToggle = document.getElementById('enableBulkReconcileToggle');
const reconcileIncludeTrackingToggle = document.getElementById('reconcileIncludeTrackingToggle');

if (chrome.storage?.sync) {
  chrome.storage.sync.get(
    {
      showReconcileIndicator: true,
      enableBulkReconcile: true,
      reconcileIncludeTracking: false
    },
    (result) => {
      if (showReconcileIndicatorToggle) {
        showReconcileIndicatorToggle.checked = result.showReconcileIndicator !== false;
      }
      if (enableBulkReconcileToggle) {
        enableBulkReconcileToggle.checked = result.enableBulkReconcile !== false;
      }
      if (reconcileIncludeTrackingToggle) {
        reconcileIncludeTrackingToggle.checked = Boolean(result.reconcileIncludeTracking);
      }
    }
  );

  showReconcileIndicatorToggle?.addEventListener('change', () => {
    chrome.storage.sync.set({ showReconcileIndicator: showReconcileIndicatorToggle.checked });
  });
  enableBulkReconcileToggle?.addEventListener('change', () => {
    chrome.storage.sync.set({ enableBulkReconcile: enableBulkReconcileToggle.checked });
  });
  reconcileIncludeTrackingToggle?.addEventListener('change', () => {
    chrome.storage.sync.set({ reconcileIncludeTracking: reconcileIncludeTrackingToggle.checked });
  });
}

function updateUI(enabled) {
  if (!badge) return;
  badge.className = enabled ? 'status-badge enabled' : 'status-badge disabled';
  const spans = badge.querySelectorAll('span');
  const labelSpan = spans.length >= 2 ? spans[1] : null;
  if (labelSpan) {
    labelSpan.textContent = enabled ? 'ACTIVE' : 'DISABLED';
  } else {
    const dot = document.createElement('span');
    dot.style.display = 'inline-block';
    dot.style.width = '6px';
    dot.style.height = '6px';
    dot.style.backgroundColor = 'currentColor';
    dot.style.borderRadius = '50%';
    const label = document.createElement('span');
    label.textContent = enabled ? 'ACTIVE' : 'DISABLED';
    badge.replaceChildren(dot, label);
  }
}
