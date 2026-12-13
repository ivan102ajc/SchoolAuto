"use strict";
const $ = (id) => document.getElementById(id);
const statusText = (t) => ($("status").textContent = t);
let packet,
  checked,
  revision = 0;
function invalidate() {
  revision++;
  checked = null;
  $("confirm").hidden = true;
  $("agree").checked = false;
  $("send").disabled = true;
  statusText("");
}
$("review").oninput = invalidate;
$("file").onchange = async () => {
  invalidate();
  packet = null;
  $("summary").textContent = "";
  const f = $("file").files[0];
  try {
    if (!f || f.size > 50000) throw Error();
    const j = JSON.parse(await f.text());
    if (f !== $("file").files[0]) return;
    if (
      j.version !== 1 ||
      ![
        "date",
        "time",
        "group",
        "subject",
        "topic",
        "due",
        "test",
        "text",
      ].every(
        (k) =>
          typeof j[k] === "string" &&
          (k === "test" || j[k].trim()) &&
          (k === "text" || !/[\r\n]/.test(j[k])),
      ) ||
      ![j.date, j.due].every(
        (x) =>
          /^\d{4}-\d\d-\d\d$/.test(x) &&
          new Date(x).toISOString().startsWith(x),
      ) ||
      !/^([01]\d|2[0-3]):[0-5]\d$/.test(j.time) ||
      j.due < j.date
    )
      throw Error();
    const lines = j.text.split("\n");
    if (
      lines[0] !== j.topic ||
      lines.at(-1) !== "Сдать до " + j.due.split("-").reverse().join(".") ||
      lines.length < 3 ||
      !lines.slice(1, -1).every((s) => /^(ЦДЗ|ЦОК|ЦОР): .+/.test(s))
    )
      throw Error();
    const tests = lines.slice(1, -1).filter((x) => x.startsWith("ЦДЗ: "));
    if (
      j.test
        ? tests.length !== 1 ||
          !(
            tests[0] === "ЦДЗ: " + j.test ||
            tests[0].startsWith("ЦДЗ: " + j.test + " https://")
          )
        : tests.length
    )
      throw Error();
    packet = j;
    $("summary").textContent =
      `${j.subject} · ${j.group} · ${j.date} ${j.time}\n${j.text}`;
  } catch {
    statusText("Нужен файл из SchoolAuto «Для публикации».");
  }
};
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
      const req = mode === "get" ? store.get(key) : store[mode](value, key);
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
$("review").onsubmit = async (e) => {
  e.preventDefault();
  invalidate();
  const rev = revision;
  if (!packet) return statusText("Выберите файл задания.");
  const j = {
    ...packet,
    school: $("school").value.trim(),
    slot: $("slot").value,
    start: $("start").value,
  };
  $("check").disabled = true;
  try {
    const id = await active(),
      key = await fingerprint(j),
      prev = await record(key, "get");
    if (prev)
      return statusText(
        "Уже была попытка выдачи. Проверьте карточку вручную. Статус: " + prev,
      );
    const { result, documentId } = await execute(id, j, "check");
    if (rev !== revision) return;
    if (result !== "ready") return statusText(result || "Проверка не пройдена");
    checked = { j, id, documentId, key, expires: Date.now() + 90000 };
    $("confirm").hidden = false;
    statusText(
      `Проверено: ${j.school} · ${j.group} · всему классу · к ${j.due}, урок №${j.slot}, ${j.start}.`,
    );
  } catch {
    statusText(
      "Проверка недоступна. Откройте описание ДЗ в расписании учителя.",
    );
  } finally {
    $("check").disabled = false;
  }
};
$("agree").onchange = () => {
  $("send").disabled = !checked || !$("agree").checked;
};
$("send").onclick = async (e) => {
  if (!e.isTrusted || !checked || !$("agree").checked) return;
  const { j, id, key, documentId, expires } = checked;
  invalidate();
  $("review").inert = true;
  let reserved = false;
  try {
    if (Date.now() > expires || (await active()) !== id) throw Error();
    const check = await execute(id, j, "check", documentId);
    if (
      check.result !== "ready" ||
      check.documentId !== documentId ||
      Date.now() > expires
    )
      return statusText("Форма изменилась. Выдача остановлена.");
    await record(key, "add", "ожидает сверки");
    reserved = true;
    statusText("Проверяю результат. Не закрывайте окно.");
    const { result } = await execute(id, j, "send", documentId);
    if (result !== "verified") throw Error();
    await record(key, "put", "текст и срок сверены");
    statusText(
      "Найдена карточка с текстом и сроком. Сверьте вложения и получателей на портале.",
    );
  } catch {
    statusText(
      reserved
        ? "Исход не подтверждён. Не повторяйте отправку. Сверьте карточку на портале."
        : "Отправка остановлена: повтор, смена вкладки, ошибка локальной записи или истекло время проверки.",
    );
  } finally {
    $("review").inert = false;
  }
};
