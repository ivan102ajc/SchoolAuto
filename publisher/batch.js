"use strict";
const $ = (id) => document.getElementById(id),
  say = (s) => ($("status").textContent = s);
const site = "https://schoolauto-omega.vercel.app/",
  portal = "https://authedu.mosreg.ru/";
let review, home;
function ensure(ok, msg = "Форма изменилась. Проверьте вкладки заново.") {
  if (!ok) throw Error(msg);
}
function reset() {
  review = null;
  $("approval").hidden = true;
  $("agree").checked = false;
  $("send").disabled = true;
}
$("school").oninput = () => {
  reset();
  $("results").replaceChildren();
  say("");
};
$("agree").onchange = () => {
  $("send").disabled = !$("agree").checked;
};
function lock(value) {
  $("inspect").disabled = $("school").disabled = value;
}
async function snapshot() {
  const tabs = await chrome.tabs.query({ currentWindow: true });
  const sites = tabs.filter((t) => t.url === site);
  ensure(sites.length === 1, "Оставьте одну вкладку SchoolAuto в этом окне.");
  const forms = tabs.filter((t) =>
    /^https:\/\/authedu\.mosreg\.ru\/teacher\/account\/schedule\/?(?:\?[^#]*)?$/.test(
      t.url,
    ),
  );
  const [s] = await chrome.scripting.executeScript({
    target: { tabId: sites[0].id },
    func: () => document.querySelector("#assign:not([hidden])")?.dataset.jobs,
  });
  ensure(
    s?.result && s.result.length < 50000,
    "Нажмите «Подготовить к выдаче» на сайте.",
  );
  const jobs = JSON.parse(s.result);
  ensure(
    Array.isArray(jobs) &&
      jobs.length &&
      jobs.length <= 15 &&
      forms.length === jobs.length,
    "На каждый класс нужна ровно одна открытая вкладка расписания.",
  );
  const groups = new Set();
  for (const j of jobs) {
    for (const k of [
      "group",
      "test",
      "subject",
      "topic",
      "date",
      "due",
      "time",
    ])
      ensure(
        typeof j[k] === "string" &&
          j[k].trim() === j[k] &&
          j[k] &&
          j[k].length <= 240 &&
          !/[\x00-\x1f\u202a-\u202e\u2066-\u2069]/.test(j[k]),
      );
    ensure(
      j.subject === jobs[0].subject &&
        j.test === jobs[0].test &&
        /^([01]\d|2[0-3]):[0-5]\d$/.test(j.time) &&
        [j.date, j.due].every(
          (x) =>
            /^\d{4}-\d\d-\d\d$/.test(x) &&
            new Date(x).toISOString().startsWith(x),
        ),
    );
    groups.add(j.group.toLowerCase().replace(/\s+/g, " "));
  }
  ensure(groups.size === jobs.length);
  return {
    jobs,
    forms,
    stamp: JSON.stringify([
      s.documentId,
      s.result,
      forms.map((t) => t.id).sort(),
    ]),
  };
}
async function focus(id) {
  await chrome.tabs.update(id, { active: true });
  await new Promise((r) => setTimeout(r, 220));
  ensure((await active()) === id);
}
async function restore() {
  if (home) await chrome.tabs.update(home, { active: true }).catch(() => {});
  lock(false);
}
$("inspect").onclick = async (e) => {
  if (!e.isTrusted) return;
  reset();
  $("results").replaceChildren();
  lock(true);
  say("Сверяю формы без отправки…");
  try {
    const school = $("school").value.trim();
    ensure(school, "Введите название школы.");
    ensure(
      await chrome.permissions.request({ origins: [site + "*", portal + "*"] }),
      "Нужен доступ к сайту и расписанию.",
    );
    home = (await chrome.tabs.getCurrent()).id;
    const { jobs, forms, stamp } = await snapshot(),
      batch = [];
    for (const { id } of forms) {
      await focus(id);
      const matches = [];
      for (const { date, due, time, group, subject, topic, test } of jobs) {
        const j = {
          school,
          date,
          due,
          time,
          group,
          subject,
          topic,
          test,
          text: `${topic}\nЦДЗ: ${test}\nСдать до ${due.split("-").reverse().join(".")}`,
        };
        const { result, documentId } = await execute(id, j, "previewBatch");
        if (result?.slot && result.start)
          matches.push({
            id,
            documentId,
            j: { ...j, slot: result.slot, start: result.start },
          });
      }
      ensure(
        matches.length === 1,
        `Вкладка ${batch.length + 1}: не удалось однозначно сверить школу, урок, срок, тест и получателей. Ничего не отправлено.`,
      );
      const row = matches[0],
        j = row.j;
      row.key = await fingerprint(j);
      ensure(
        !batch.some((x) => x.j.group === j.group) &&
          !(await record(row.key, "get")),
        "Дубль класса или уже была попытка выдачи. Проверьте журнал.",
      );
      row.log = document.createElement("pre");
      row.log.textContent = `${school} · ${j.subject} · ${j.group} · всему классу\nУрок ${j.date} ${j.time} → проверка ${j.due} №${j.slot} ${j.start}\n${j.text}`;
      $("results").append(row.log);
      batch.push(row);
    }
    review = { batch, stamp, until: Date.now() + 90000 };
    $("approval").hidden = false;
    $("send").textContent = "Выдать ЦДЗ · классов: " + batch.length;
    say("Сверьте получателей. Подтверждение действует 90 секунд.");
  } catch (err) {
    say(err.message || "Проверка не пройдена");
  } finally {
    await restore();
  }
};
$("send").onclick = async (e) => {
  if (!e.isTrusted || !review || !$("agree").checked) return;
  const { batch, stamp, until } = review;
  reset();
  lock(true);
  say("Повторная сверка всех вкладок…");
  let uncertain = false,
    done = 0;
  try {
    for (const publish of [false, true])
      for (const { id, documentId, j, key, log } of batch) {
        ensure(Date.now() < until, "Истекло время проверки.");
        ensure((await snapshot()).stamp === stamp, "Список изменился.");
        await focus(id);
        const check = await execute(id, j, "check", documentId);
        ensure(check.documentId === documentId && check.result === "ready");
        if (!publish) continue;
        ensure((await active()) === id && Date.now() < until);
        await record(key, "add", "ожидает сверки");
        uncertain = true;
        log.textContent +=
          "\nПопытка зарегистрирована. Сверьте карточку вручную.";
        const res = await execute(id, j, "send", documentId);
        ensure(res.result === "verified" && res.documentId === documentId);
        await record(key, "put", "текст и срок сверены");
        done++;
        uncertain = false;
        log.textContent += "\n✓ Текст и срок найдены в карточке.";
      }
    say(
      `Карточек с совпадающим текстом и сроком: ${done}. Проверьте вложения и получателей на портале.`,
    );
  } catch (err) {
    say(
      `Остановлено. Сверено карточек: ${done}. ` +
        (uncertain
          ? "Исход неясен. Не повторяйте отправку. Сверьте журнал."
          : err.message || "Проверьте журнал."),
    );
  } finally {
    await restore();
  }
};
