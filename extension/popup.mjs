import { allowed, schedule, group, scan, csv, checkedRows } from "./core.mjs";

const get = (id) => document.getElementById(id);
const read = get("read"),
  status = get("status"),
  download = get("download");
const drafts = [];
function invalidate() {
  download.hidden = true;
  if (download.href) URL.revokeObjectURL(download.href);
  status.textContent = "";
}
function add(values = []) {
  invalidate();
  const row = document.createElement("div");
  row.className = "grid";
  const check = document.createElement("input");
  check.type = "checkbox";
  check.title = "Подтверждаю урок и отсутствие данных учеников";
  check.onchange = invalidate;
  row.append(check);
  const fields = ["Дата", "Время", "Класс", "Предмет", "Тема", "Срок"].map(
    (title, i) => {
      const field = document.createElement("input");
      field.type = i === 0 || i === 5 ? "date" : "text";
      field.autocomplete = "off";
      field.title = title;
      field.placeholder = ["", "08:30", "7-А", "Предмет", "Тема", ""][i];
      field.value = values[i] || "";
      field.oninput = () => {
        check.checked = false;
        invalidate();
      };
      row.append(field);
      return field;
    },
  );
  get("rows").append(row);
  drafts.push({ check, fields });
}
read.onclick = async () => {
  read.disabled = true;
  try {
    const [tab] = await chrome.tabs.query({
      active: true,
      currentWindow: true,
    });
    if (!allowed(tab?.url)) throw Error();
    const [{ result }] = await chrome.scripting.executeScript({
      target: { tabId: tab.id },
      func: scan,
      args: [schedule.source, group.source],
    });
    if (!Array.isArray(result)) throw Error();
    get("editor").hidden = false;
    result.forEach(add);
    status.textContent = result.length
      ? "Черновики: " + result.length + ". Дополните пропуски."
      : "Уроки не распознаны. Добавьте их вручную.";
  } catch {
    read.disabled = false;
    status.textContent =
      "Не удалось проверить расписание. Нужна открытая вкладка расписания и видимая кнопка школы «Учитель».";
  }
};
get("add").onclick = () => add();
get("prepare").onclick = () => {
  invalidate();
  try {
    const text = csv(
      drafts.map(({ check, fields }) => ({
        confirmed: check.checked,
        values: fields.map((f) => f.value),
      })),
    );
    download.href = URL.createObjectURL(
      new Blob([text], { type: "text/csv;charset=utf-8" }),
    );
    download.hidden = false;
  } catch (error) {
    status.textContent = error.message;
  }
};
async function receiver() {
  const tabs = await chrome.tabs.query({
    currentWindow: true,
    url: "http://127.0.0.1/*",
  });
  const choices = tabs.filter(
    (t) =>
      /^http:\/\/127\.0\.0\.1:\d+\/$/.test(t.url) &&
      t.title === "SchoolAuto · План уроков",
  );
  if (choices.length !== 1)
    throw Error(
      "Откройте одну вкладку SchoolAuto в этом окне и нажмите «Подключить расписание».",
    );
  const [{ result }] = await chrome.scripting.executeScript({
    target: { tabId: choices[0].id },
    func: () => {
      const field = document.querySelector("dialog[open] #bridgeCode");
      return field?.readOnly && field.value.startsWith(location.port + ":")
        ? field.value
        : null;
    },
  });
  if (!result)
    throw Error("Сначала нажмите «Подключить расписание» в SchoolAuto.");
  return result;
}
get("transfer").onclick = async () => {
  const button = get("transfer");
  button.disabled = true;
  try {
    const pair = /^(\d{1,5}):([A-Za-z0-9_-]{32})$/.exec(
      get("pair").value.trim() || (await receiver()),
    );
    if (!pair || +pair[1] < 1 || +pair[1] > 65535)
      throw Error("Вставьте код подключения из SchoolAuto целиком.");
    const rows = checkedRows(
      drafts.map(({ check, fields }) => ({
        confirmed: check.checked,
        values: fields.map((f) => f.value),
      })),
    );
    const response = await fetch(`http://127.0.0.1:${+pair[1]}/bridge/push`, {
      method: "POST",
      credentials: "omit",
      redirect: "error",
      signal: AbortSignal.timeout(8000),
      headers: { "Content-Type": "application/json", "X-SchoolAuto": "1" },
      body: JSON.stringify({ code: pair[2], rows }),
    }).catch(() => {
      throw Error("SchoolAuto не отвечает. Проверьте запуск программы и код.");
    });
    const data = await response.json();
    if (!response.ok || data.count !== rows.length)
      throw Error(data.error || "Подключение не подтверждено.");
    get("pair").value = "";
    status.textContent = `Передано уроков: ${data.count}. Вернитесь в SchoolAuto и сохраните изменения.`;
  } catch (e) {
    status.textContent = e.message;
  } finally {
    button.disabled = false;
  }
};
