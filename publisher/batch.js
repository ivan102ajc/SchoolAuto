"use strict";
const $ = (id) => document.getElementById(id),
  say = (s) => ($("status").textContent = s);
const site = "https://schoolauto-omega.vercel.app/",
  portal = "https://authedu.mosreg.ru/";
let review,
  home,
  planned,
  managed = null;
function ensure(ok, msg = "Форма изменилась. Проверьте вкладки заново.") {
  if (!ok) throw Error(msg);
}
function reset() {
  review = null;
  planned = null;
  $("draftNotice").hidden = true;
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
  $("autoPrepare").disabled =
    $("loadPlan").disabled =
    $("inspect").disabled =
    $("school").disabled =
      value;
}
async function snapshot(loading = false) {
  const tabs = await chrome.tabs.query({ currentWindow: true });
  const sites = tabs.filter((t) => t.url === site);
  ensure(sites.length === 1, "Оставьте одну вкладку SchoolAuto в этом окне.");
  const forms = tabs
    .filter((t) => !managed || managed.has(t.id))
    .filter((t) =>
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
      (loading || forms.length === jobs.length),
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
    source: JSON.stringify([s.documentId, s.result]),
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
    managed = null;
    await verifyForms();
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
async function verifyForms() {
  const school = $("school").value.trim();
  $("results").replaceChildren();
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
}
$("loadPlan").onclick = async (e) => {
  if (!e.isTrusted) return;
  reset();
  lock(true);
  managed = null;
  $("results").replaceChildren();
  try {
    const school = $("school").value.trim();
    ensure(school, "Укажите школу.");
    ensure(
      await chrome.permissions.request({ origins: [site + "*", portal + "*"] }),
      "Разрешите доступ к сайту и расписанию.",
    );
    home = (await chrome.tabs.getCurrent()).id;
    const { jobs, source } = await snapshot(true);
    for (const j of jobs) {
      const key = await fingerprint({ ...j, school });
      ensure(
        !(await record(key, "get")) && !(await record("draft:" + key, "get")),
        j.group +
          ": была попытка создания или выдачи. Проверьте портал и используйте проверку открытых форм.",
      );
      const line = document.createElement("pre");
      line.textContent = `${school} · ${j.subject} · ${j.group} · всему классу\n${j.date} ${j.time} · ${j.topic} → до ${j.due}\nЦДЗ: ${j.test}`;
      $("results").append(line);
    }
    planned = { school, source, jobs };
    $("draftNotice").hidden = false;
    say("Сверьте список. На портале пока нет изменений.");
  } catch (err) {
    say(err.message);
  } finally {
    lock(false);
  }
};
$("autoPrepare").onclick = async (e) => {
  if (!e.isTrusted || !planned) return;
  const { school, source, jobs } = planned;
  reset();
  lock(true);
  managed = new Set();
  let group = "",
    count = 0;
  try {
    for (const job of jobs) {
      group = job.group;
      say("Подготовка: " + group);
      ensure((await snapshot(true)).source === source, "План изменён.");
      const j = { ...job, school },
        key = await fingerprint(j);
      ensure(!(await record(key, "get")), "Урок уже обработан.");
      const { id } = await chrome.tabs.create({
        url: portal + "teacher/account/schedule/",
        active: true,
      });
      managed.add(id);
      let ready = false;
      for (let i = 0; i < 80; i++) {
        const tab = await chrome.tabs.get(id);
        if (
          tab.status === "complete" &&
          tab.url?.startsWith(portal + "teacher/account/schedule")
        ) {
          ready = true;
          break;
        }
        await new Promise((r) => setTimeout(r, 200));
      }
      ensure(ready, "Войдите на портал учителя и проверьте расписание.");
      await focus(id);
      ensure((await snapshot(true)).source === source, "План изменён.");
      await record("draft:" + key, "add", "проверьте черновик");
      const [draft] = await chrome.scripting.executeScript({
        target: { tabId: id },
        func: prepareLesson,
        args: [j],
      });
      if (draft?.result?.beforeCreate) {
        await record("draft:" + key, "delete");
        throw Error(draft.result.message);
      }
      ensure(
        draft?.result === "prepared",
        draft?.result || "Форма не распознана",
      );
      const check = await execute(
        id,
        { ...j, text: j.topic },
        "previewBatch",
        draft.documentId,
      );
      ensure(
        check.result?.slot && check.documentId === draft.documentId,
        typeof check.result === "string"
          ? check.result
          : "Сверьте сроки вручную",
      );
      count++;
    }
    await verifyForms();
  } catch (err) {
    say(
      `${group}: ${err.message || "Проверка не пройдена"}. Готово форм: ${count}. Выдача не запускалась. Проверьте открытые вкладки, при необходимости завершите подготовку вручную.`,
    );
  } finally {
    await restore();
  }
};
