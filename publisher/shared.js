// IndexedDB.add reserves a lesson atomically even across two popup windows.
async function record(key, mode, value) {
  const db = await new Promise((ok, no) => {
    const r = indexedDB.open("schoolauto-issue", 1);
    r.onupgradeneeded = () => r.result.createObjectStore("lessons");
    r.onsuccess = () => ok(r.result);
    r.onerror = no;
  });
  try {
    return await new Promise((ok, no) => {
      const tx = db.transaction(
        "lessons",
        mode === "get" ? "readonly" : "readwrite",
      );
      const store = tx.objectStore("lessons");
      const req =
        mode === "get"
          ? store.get(key)
          : mode === "delete"
            ? store.delete(key)
            : store[mode](value, key);
      tx.oncomplete = () => ok(req.result);
      tx.onabort = no;
      tx.onerror = no;
    });
  } finally {
    db.close();
  }
}
async function fingerprint(j) {
  const group = j.group.startsWith(j.subject + " ")
    ? j.group
    : j.subject + " " + j.group;
  const str = JSON.stringify(
    [j.school, group, j.date, j.time].map((s) =>
      s.trim().replace(/\s+/g, " ").replace(/–/g, "-").toLowerCase(),
    ),
  );
  return Array.from(
    new Uint8Array(
      await crypto.subtle.digest("SHA-256", new TextEncoder().encode(str)),
    ),
    (v) => v.toString(16).padStart(2, "0"),
  ).join("");
}
async function active() {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (
    !/^https:\/\/authedu\.mosreg\.ru\/teacher\/account\/schedule\/?(?:\?[^#]*)?$/.test(
      tab?.url,
    )
  )
    throw Error();
  return tab.id;
}
async function execute(tabId, j, action, doc) {
  const target = doc ? { tabId, documentIds: [doc] } : { tabId };
  const results = await chrome.scripting.executeScript({
    target,
    func: issue,
    args: [j, action],
  });
  if (results.length !== 1 || !results[0].documentId) throw Error();
  return results[0];
}
