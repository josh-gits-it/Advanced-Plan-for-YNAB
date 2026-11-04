chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
    if (!sender || sender.id !== chrome.runtime.id) return;

    if (message.type === 'FOCUS_YNAB_TAB' && sender.tab) {
        const tabId = sender.tab.id;
        const windowId = sender.tab.windowId;

        // Activate YNAB tab inside its window
        chrome.tabs.update(tabId, { active: true }, () => {
            if (chrome.runtime.lastError) {
                console.warn('Error activating YNAB tab:', chrome.runtime.lastError.message);
                return;
            }
            // Bring YNAB's browser window to focus
            chrome.windows.update(windowId, { focused: true }, () => {
                if (chrome.runtime.lastError) {
                    console.warn('Error focusing YNAB window:', chrome.runtime.lastError.message);
                }
            });
        });
    }
});
