// Number of blocked videos on the badge, counted per tab.
chrome.action.setBadgeBackgroundColor({ color: '#1a73e8' });
chrome.action.setBadgeTextColor({ color: '#fff' });

chrome.runtime.onMessage.addListener((msg, sender) => {
  if (typeof msg?.hidden !== 'number' || !sender.tab) return;
  const text = msg.hidden > 999 ? '999+' : msg.hidden ? String(msg.hidden) : '';
  chrome.action.setBadgeText({ tabId: sender.tab.id, text }).catch(() => {}); // the tab is already closed
});
