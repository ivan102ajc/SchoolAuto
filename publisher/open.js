chrome.runtime.onMessage.addListener((message, sender) => {
  if (
    ["review", "sync"].includes(message) &&
    sender.id === chrome.runtime.id &&
    sender.frameId === 0 &&
    sender.tab?.url === "https://schoolauto-omega.vercel.app/" &&
    sender.tab.active
  )
    chrome.tabs.create({
      windowId: sender.tab.windowId,
      url: chrome.runtime.getURL(
        message === "sync" ? "sync.html" : "batch.html",
      ),
    });
});
