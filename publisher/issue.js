async function issue(j, action) {
  // Runs in Chrome's isolated world. No network or navigation.
  const visible = (e) =>
    e.getClientRects().length &&
    e.checkVisibility({ opacityProperty: true, visibilityProperty: true });
  const nodes = (q, root = document) =>
    [...root.querySelectorAll(q)].filter(visible);
  const norm = (s) => s.trim().replace(/\s+/gu, " ");
  const lines = (e) => e.innerText.split("\n").map(norm).filter(Boolean);
  const ru = (s) => s.split("-").reverse().join(".");
  const one = (a, msg) => {
    if (a.length !== 1) throw Error(msg);
    return a[0];
  };
  const btn = (root, s) =>
    one(
      nodes("button", root).filter((e) => norm(e.innerText) === s),
      "Кнопка «" + s + "» не определена",
    );
  const scope = norm(
    j.group.startsWith(j.subject + " ") ? j.group : j.subject + " " + j.group,
  );
  const dialogs = () => nodes("dialog[open],[role=dialog],[role=alertdialog]");
  const cards = () =>
    nodes('[data-test-id^="LILessonHomeworkCardViewHomeTask-"]');
  const require = (v, msg) => {
    if (!v) throw Error(msg);
  };
  const safe = () => {
    require(window === window.top &&
      location.origin === "https://authedu.mosreg.ru" &&
      /^\/teacher\/account\/schedule\/?$/.test(location.pathname) &&
      !location.hash &&
      document.visibilityState === "visible", "Откройте расписание учителя");
    const school = one(
      nodes(
        "aside button[data-test-id=schoolButtonChoice],aside button[data-test-component=schoolButtonChoice]",
      ),
      "Не видна школа",
    );
    const info = lines(school);
    require(info.length === 2 &&
      info[0] === norm(j.school) &&
      info[1] === "Учитель", "Школа или роль не совпадает");
    const local = new Intl.DateTimeFormat("sv-SE", {
      timeZone: "Europe/Moscow",
    }).format(new Date());
    require(j.due >= local &&
      j.due >= j.date &&
      j.text.trim() &&
      j.text.length <= 8000, "Проверьте срок и описание");
  };
  function inspect(value) {
    safe();
    const form = one(
      nodes(
        "[data-test-id=HTManagerSidePage],[data-test-component=HTManagerSidePage]",
      ),
      "Откройте боковую форму описания ДЗ",
    );
    const fields = lines(form);
    require(fields.includes(
      scope + " (" + ru(j.date) + ")",
    ), "Не совпадают группа или дата урока");
    const times = lines(document.body).filter(
      (s) => s.startsWith(scope + " (") && /\(\d{1,2}:\d\d\s*[-–]/.test(s),
    );
    require(times.length === 1 &&
      times[0].split("(").pop().split(/[-–]/)[0].trim().padStart(5, "0") ===
        j.time, "Не подтверждено время исходного урока");
    const date = one(
      nodes(
        "input[data-test-id=calendarInput],input[data-test-component=calendarInput]",
        form,
      ),
      "Не определена дата проверки",
    );
    require(date.value === ru(j.due), "Не совпадает срок");
    const slot = one(
      fields.filter((s) => /^\d+ урок \(/.test(s)),
      "Не определён урок проверки",
    ).match(/^(\d+) урок \((\d{1,2}:\d{2})\s*[-–]/);
    if (action === 'previewBatch' && slot) {
      j.slot=slot[1]; j.start=slot[2].padStart(5,'0');
    }
    require(slot &&
      slot[1] === j.slot &&
      slot[2].padStart(5, "0") === j.start, "Не совпадает урок проверки");
    require(btn(form, "Всему классу").getAttribute("aria-pressed") === "true" &&
      btn(form, "Выборочно").getAttribute("aria-pressed") ===
        "false", "Получатели не подтверждены. Нужна явная отметка «Всему классу»");
    if (j.test) {
      require(fields.includes("Добавлено к ДЗ (1)") &&
        nodes(
          "article,li,[class*=materialCard_],[data-test-id^=materialCardView-]",
          form,
        ).filter(
          (el) =>
            lines(el).includes(norm(j.test)) &&
            lines(el).some((s) =>
              /^(Кратковременный|Тематический|Итоговый) тест$/.test(s),
            ),
        ).length === 1, "Не подтверждено единственное вложение ЦДЗ");
    } else
      require(fields.includes("Материалы не выбраны") ||
        fields.includes(
          "Добавлено к ДЗ (0)",
        ), "Нельзя подтвердить отсутствие вложений");
    require(!cards().length &&
      !lines(document.body).some((s) =>
        s.startsWith("Проверить к:"),
      ), "Виден возможный дубль ДЗ");
    const box = one(nodes("textarea", form), "Не определено описание");
    require(!box.readOnly &&
      !box.disabled &&
      box.value === value &&
      j.text.length <=
        (box.maxLength < 0
          ? 8000
          : box.maxLength), "Поле уже занято или текст изменился");
    return { box, button: btn(form, "Выдать задание") };
  }
  const pause = () => new Promise((r) => setTimeout(r, 150));
  let started = false;
  try {
    const first = inspect("");
    const base = dialogs();
    require(base.every((d) => d.contains(first.box)) &&
      !nodes("button").some(
        (b) => norm(b.innerText) === "Выдать домашнее задание",
      ), "Закройте посторонние диалоги");
    if(action==='previewBatch')return {slot:j.slot,start:j.start};
    if (action !== "send") return "ready";
    started = true;
    Object.getOwnPropertyDescriptor(
      HTMLTextAreaElement.prototype,
      "value",
    ).set.call(first.box, j.text);
    first.box.dispatchEvent(new Event("input", { bubbles: true }));
    await pause();
    const current = inspect(j.text);
    require(current.box === first.box &&
      current.button === first.button &&
      dialogs().every((d) => base.includes(d)) &&
      !current.button.disabled &&
      current.button.getAttribute("aria-disabled") !==
        "true", "Форма изменилась");
    current.button.click();
    let confirmed = false;
    for (let i = 0; i < 55; i++) {
      await pause();
      safe();
      const saved = cards();
      if (saved.length) {
        const block = saved[0].closest(
          'article,li,[data-test-id^="LILessonHomeworkCard-"]',
        );
        if (
          saved.length === 1 &&
          block &&
          block.innerText.includes(j.text) &&
          lines(block).includes("Проверить к: " + ru(j.due)) &&
          lines(document.body).some((x) => x.startsWith(scope + " (" + j.time))
        )
          return "verified";
        return "unknown";
      }
      const fresh = dialogs().filter((d) => !base.includes(d));
      if (!confirmed && fresh.length) {
        const modal = one(fresh, "Несколько диалогов");
        const final = btn(modal, "Выдать домашнее задание");
        require(inspect(j.text).box === first.box &&
          !final.disabled &&
          final.getAttribute("aria-disabled") !== "true" &&
          !nodes("input,textarea,select", modal).length &&
          !/ошиб|изменение состава|заменить|повторно|выборочно/i.test(
            modal.innerText,
          ), "Проверьте подтверждение");
        const permitted = new Set([
          "Выдать домашнее задание",
          "Выдать домашнее задание?",
          "Подтверждение выдачи",
          "Отмена",
          "Отменить",
          "Закрыть",
          "Всему классу",
          scope,
          scope + " (" + ru(j.date) + ")",
          "Проверить к: " + ru(j.due),
        ]);
        require(lines(modal).every((s) =>
          permitted.has(s),
        ), "Неизвестный текст подтверждения");
        confirmed = true;
        final.click();
      }
    }
    return "unknown";
  } catch (e) {
    return started ? "unknown" : e.message;
  }
}
