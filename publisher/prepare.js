// Injected only into a new tab after the teacher approves opening drafts.
async function prepareLesson(j) {
  let beforeCreate = true;
  const norm = (s) => s.trim().replace(/\s+/gu, " "),
    text = (e) => norm(e.innerText || ""),
    lines = (e) => e.innerText.split("\n").map(norm).filter(Boolean);
  const visible = (e) =>
    e?.getClientRects().length &&
    e.checkVisibility({ opacityProperty: true, visibilityProperty: true });
  const all = (selector, root = document) =>
    [...root.querySelectorAll(selector)].filter(visible);
  const must = (v, m) => {
    if (!v) throw Error(m);
    return v;
  };
  function single(arr, msg) {
    must(arr.length < 2, msg + " — несколько совпадений");
    return arr[0];
  }
  const pause = (ms) => new Promise((r) => setTimeout(r, ms));
  const school = () =>
    all(
      "aside button[data-test-id=schoolButtonChoice],aside button[data-test-component=schoolButtonChoice]",
    );
  const exact = (name, root = document) =>
    single(
      all("button", root).filter((e) => text(e) === name),
      name,
    );
  const leaf = (name, root) =>
    single(
      all("*", root).filter((e) => !e.children.length && text(e) === name),
      name,
    );
  function guard() {
    must(
      window === top &&
        location.origin === "https://authedu.mosreg.ru" &&
        /^\/teacher\/account\/schedule\/?$/.test(location.pathname) &&
        !location.hash &&
        document.visibilityState === "visible",
      "Откройте расписание учителя",
    );
    const b = single(school(), "Школа");
    must(
      b &&
        JSON.stringify(lines(b)) ===
          JSON.stringify([norm(j.school), "Учитель"]),
      "Школа или роль не совпадает",
    );
    must(
      !all("dialog[open],[role=alertdialog],[role=dialog]").length,
      "Неожиданное окно на портале",
    );
    must(
      !all('[data-test-id^="LILessonHomeworkCardViewHomeTask-"]').length &&
        !lines(document.body).some((x) => x.startsWith("Проверить к:")),
      "Возможно, ДЗ уже выдано",
    );
  }
  async function wait(fn, msg, ms = 6500) {
    const end = Date.now() + ms;
    do {
      guard();
      const v = fn();
      if (v) return v;
      await pause(130);
    } while (Date.now() < end);
    throw Error(msg);
  }
  function click(e, msg) {
    guard();
    must(
      visible(e) &&
        !e.disabled &&
        !e.closest("[aria-disabled=true],[disabled]"),
      msg || "Элемент недоступен",
    );
    e.click();
  }
  const scope = norm(
      j.group.startsWith(j.subject + " ") ? j.group : j.subject + " " + j.group,
    ),
    ru = j.date.split("-").reverse().join(".");
  const hasTime = (s) => s.split(/\s*[-–—]\s*/)[0].padStart(5, "0") === j.time;
  const hasDate = (ss) => {
    const dates = ss.filter((x) =>
      /^(\d\d\.\d\d\.\d{4}|\d{4}-\d\d-\d\d)$/.test(x),
    );
    return dates.length === 1 && [j.date, ru].includes(dates[0]);
  };
  const lesson = () =>
    single(
      all("span").filter((s) => {
        const card = s.parentElement?.parentElement?.parentElement;
        if (
          s.children.length ||
          text(s) !== scope ||
          !card ||
          card === document.body
        )
          return false;
        const ss = lines(card);
        return (
          ss.some(hasTime) &&
          hasDate(ss) &&
          ss.some(
            (x) => x.replace(/^Тема(?: урока)?:\s*/i, "") === norm(j.topic),
          ) &&
          !/отмен[её]н/i.test(text(card))
        );
      }),
      "Урок",
    );
  const search = () =>
    single(all('input[placeholder*="библиотеки" i]'), "Поиск библиотеки");
  const alias = () =>
    single(all("[class*=aliasesFilter]"), "Фильтр материалов");
  const toggle = () =>
    single(
      all("[class*=toggleFilter]").filter((e) => text(e) === "ЦДЗ"),
      "Фильтр ЦДЗ",
    )?.firstElementChild;
  const selected = () => /isOn/.test(toggle()?.className || "");
  function subject() {
    const filters = single(
      all("[class*=didacticUnitsFilter]"),
      "Фильтры",
    )?.parentElement;
    const grade = j.group.match(/(?:^|\s)(\d{1,2})[-–]/)?.[1];
    const s = filters && text(filters);
    return (
      grade &&
      s &&
      s.includes("Параллель") &&
      s.includes("Предмет") &&
      s.includes(j.subject) &&
      new RegExp("(?:^|\\D)" + grade + " класс(?:$|\\s)").test(s)
    );
  }
  function card() {
    return single(
      all("[class*=materialCard_]").filter((el) => {
        const title = el.querySelector(":scope > [class^=name_]");
        return (
          title &&
          text(title) === norm(j.test) &&
          lines(el).includes("ЦДЗ") &&
          lines(el).some((s) =>
            /^(Кратковременный|Тематический|Итоговый) тест$/.test(s),
          )
        );
      }),
      "Тест ЦДЗ",
    );
  }
  try {
    must(
      j.due >= j.date &&
        j.due >=
          new Intl.DateTimeFormat("sv-SE", {
            timeZone: "Europe/Moscow",
          }).format(new Date()),
      "Срок прошёл",
    );
    for (let i = 0; i < 60 && !school().length; i++) await pause(150);
    guard();
    must(
      !all("textarea").length && !exact("Создать домашнее задание"),
      "Нужна новая вкладка расписания",
    );
    await wait(
      () => all("span").some((e) => /\d{1,2}[-–][А-ЯЁA-Z]/i.test(text(e))),
      "Расписание не загрузилось",
    );
    const target = must(
      lesson(),
      "Нет точного совпадения даты, времени, класса и темы на открытой неделе",
    );
    click(target);
    const go = await wait(() => exact("К уроку"), "Нет кнопки «К уроку»");
    let valid = false;
    for (
      let n = go.parentElement, i = 0;
      n && n !== document.body && i < 3;
      i++, n = n.parentElement
    ) {
      const ss = lines(n);
      if (ss.includes(scope) && ss.some(hasTime) && hasDate(ss)) {
        valid = true;
        break;
      }
    }
    must(valid, "Не удалось повторно сверить дату урока");
    click(go);
    const create = await wait(
      () => exact("Создать домашнее задание"),
      "Нет кнопки создания ДЗ",
    );
    const panel = create.closest("section")?.parentElement;
    must(
      panel &&
        panel !== document.body &&
        lines(panel).includes("Домашнее задание отсутствует") &&
        lines(panel).some(
          (x) =>
            x.startsWith(scope + " (") && hasTime(x.slice(scope.length + 2)),
        ),
      "Нет явного подтверждения пустого ДЗ или времени",
    );
    beforeCreate = false;
    click(create);
    await wait(
      () => search() || exact("Добавить ещё материалов"),
      "Библиотека не открылась",
    );
    if (!search()) click(exact("Добавить ещё материалов"));
    await wait(
      () => alias() && toggle() && search() && subject(),
      "Не подтверждены предмет и параллель",
    );
    if (text(alias()).includes("Не выбрано")) {
      click(leaf("Не выбрано", alias()));
      click(await wait(() => leaf("Тесты", alias()), "Нет фильтра «Тесты»"));
      const save = await wait(
        () => exact("Сохранить", alias()),
        "Примените фильтр «Тесты» вручную",
      );
      click(save);
    }
    if (!selected()) click(toggle());
    await wait(selected, "ЦДЗ не выбран");
    const input = search();
    must(
      input && !input.value && !input.disabled && !input.readOnly,
      "Поиск уже заполнен",
    );
    Object.getOwnPropertyDescriptor(
      HTMLInputElement.prototype,
      "value",
    ).set.call(input, j.test);
    input.dispatchEvent(new Event("input", { bubbles: true }));
    await pause(1200);
    const hit = await wait(
      card,
      "Не найден единственный тест с точным названием",
    );
    await pause(350);
    must(
      search()?.value === j.test &&
        subject() &&
        selected() &&
        card() === hit &&
        !all("[aria-busy=true]").length &&
        !/Выбрано материалов:\s*[1-9]/.test(text(document.body)),
      "Список изменился или есть вложения",
    );
    click(leaf("Добавить к ДЗ", hit));
    await wait(
      () => lines(document.body).includes("Выбрано материалов: 1"),
      "Не подтверждено одно вложение",
    );
    click(
      await wait(() => exact("Открыть описание"), "Не открывается описание"),
    );
    await wait(() => all("textarea").length === 1, "Не видно описания");
    return "prepared";
  } catch (e) {
    return beforeCreate
      ? { beforeCreate: true, message: e.message }
      : e.message || "Подготовка остановлена";
  }
}
