import { scan, checkedRows, schedule, group } from "./core.mjs";
const $ = (s) => document.getElementById(s),
  say = (s) => ($("status").textContent = s),
  site = "https://schoolauto-omega.vercel.app/";
const fields = ["date", "time", "group", "subject", "topic", "due"];
const labels = ["Дата", "Время", "Класс", "Предмет", "Тема урока", "Срок"];
async function tab(fn, message) {
  const list = (await chrome.tabs.query({ currentWindow: true })).filter((t) =>
    fn(t.url),
  );
  if (list.length !== 1) throw Error(message);
  return list[0].id;
}
let target;
$("scan").onclick = async (e) => {
  if (!e.isTrusted) return;
  $("rows").replaceChildren();
  $("transfer").hidden = true;
  $("scan").disabled = true;
  let home;
  try {
    if (
      !(await chrome.permissions.request({
        origins: [site + "*", "https://authedu.mosreg.ru/*"],
      }))
    )
      throw Error("Разрешите доступ к двум сайтам");
    home = (await chrome.tabs.getCurrent()).id;
    target = await tab((u) => u === site, "Оставьте одну вкладку SchoolAuto.");
    const tabId = await tab(
      (u) => schedule.test(u),
      "Оставьте одну вкладку расписания учителя.",
    );
    await chrome.tabs.update(tabId, { active: true });
    await new Promise((r) => setTimeout(r, 240));
    const [{ result }] = await chrome.scripting.executeScript({
      target: { tabId },
      func: scan,
      args: [schedule.source, group.source],
    });
    if (!result?.length)
      throw Error(
        "Не найдены уроки. Проверьте роль «Учитель» и выбранную неделю.",
      );
    if (result.length > 120)
      throw Error("Слишком много строк. Откройте одну неделю.");
    for (const row of result) {
      const card = document.createElement("fieldset"),
        legend = document.createElement("legend"),
        select = document.createElement("input");
      select.type = "checkbox";
      const label = document.createElement("label");
      label.append(
        select,
        " " + row[2] + " · " + (row[3] || "Уточните предмет"),
      );
      legend.append(label);
      card.append(legend);
      fields.forEach((key, i) => {
        const label = document.createElement("label"),
          input = document.createElement("input");
        input.type = i === 0 || i === 5 ? "date" : i === 1 ? "time" : "text";
        input.name = key;
        input.maxLength = 240;
        input.value = row[i];
        label.append(labels[i], input);
        card.append(label);
      });
      $("rows").append(card);
    }
    say(
      "Отметьте уроки, заполните пропуски и проверьте предложенные сроки. Не указывайте данные учеников.",
    );
    $("transfer").hidden = false;
  } catch (err) {
    say(err.message);
  } finally {
    if (home) await chrome.tabs.update(home, { active: true }).catch(() => {});
    $("scan").disabled = false;
  }
};
$("transfer").onclick = async (e) => {
  if (!e.isTrusted) return;
  try {
    const rows = checkedRows(
      [...$("rows").children].map((card) => ({
        confirmed: card.querySelector("input").checked,
        values: fields.map((k) => card.querySelector(`[name=${k}]`).value),
      })),
    );
    if (
      (await tab(
        (u) => u === site,
        "Откройте только одну вкладку SchoolAuto.",
      )) !== target
    )
      throw Error("Окно SchoolAuto изменилось.");
    const [{ result }] = await chrome.scripting.executeScript({
      target: { tabId: target },
      func: (rows) => {
        if (location.href !== "https://schoolauto-omega.vercel.app/")
          return false;
        const input = document.querySelector(
          "#assign:not([hidden]) #incomingLessons",
        );
        if (!input || document.querySelector("dialog[open]")) return false;
        input.value = JSON.stringify(rows);
        input.dispatchEvent(new Event("change"));
        input.value = "";
        return !!document.querySelector("#modal[open]");
      },
      args: [rows],
    });
    if (!result)
      throw Error("На сайте выберите «Задать ЦДЗ» и закройте другие формы.");
    await chrome.tabs.update(target, { active: true });
    say("На сайте проверьте список и сохраните уроки.");
  } catch (err) {
    say(err.message);
  }
};
