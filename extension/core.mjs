export const schedule =
  /^https:\/\/authedu\.mosreg\.ru\/teacher\/account\/schedule\/?(?:\?[^#]*)?$/;
export const allowed = (url) => schedule.test(url);

export const group =
  /^(?:[1-9]|1[01])-[А-ЯЁA-Z](?:\s*\(?(?:[1-9]\s*(?:подгруппа|группа)?|(?:подгруппа|группа)\s*№?\s*[1-9])\)?)?$/i;
function date(s) {
  return (
    /^\d{4}-\d{2}-\d{2}$/.test(s) &&
    Number.isFinite(Date.parse(s)) &&
    new Date(s).toISOString().startsWith(s)
  );
}
export function csv(rows) {
  const lines = [columns.join(";")];
  for (const values of checkedRows(rows)) {
    lines.push(
      columns
        .map((k) => values[k])
        .map((v) => (/[;"\r\n]/.test(v) ? `"${v.replaceAll('"', '""')}"` : v))
        .join(";"),
    );
  }
  return "\ufeff" + lines.join("\r\n") + "\r\n";
}
const columns = "date time group subject topic due".split(" ");
export function checkedRows(rows) {
  const result = [];
  rows.forEach(({ confirmed, values }, i) => {
    if (confirmed !== true) return;
    values = values.map((v) => v.trim());
    const [day, time, cls, subject, , due] = values;
    if (
      values.length !== 6 ||
      !date(day) ||
      !/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(time) ||
      !group.test(cls) ||
      !subject ||
      !values[4] ||
      !date(due) ||
      due < day ||
      values.some((v) => /^[=+@-]|[\x00-\x1f]/.test(v))
    ) {
      throw Error(
        `Урок ${i + 1}: проверьте дату, время, класс, предмет и срок. Формулы запрещены.`,
      );
    }
    result.push(Object.fromEntries(columns.map((k, i) => [k, values[i]])));
  });
  if (!result.length) throw Error("Подтвердите хотя бы один урок.");
  return result;
}

// Injected in isolation: no imports, no page writes, no raw text returned.
export function scan(pathPattern, groupPattern) {
  if (!new RegExp(pathPattern).test(location.href)) return null;
  const visible = (e) =>
    e.getClientRects().length &&
    e.checkVisibility({ opacityProperty: true, visibilityProperty: true });
  const buttons = [
    ...document.querySelectorAll(
      "aside button[data-test-id=schoolButtonChoice],aside button[data-test-component=schoolButtonChoice]",
    ),
  ].filter(visible);
  const lines = (e) =>
    e.innerText
      .split(/\n/)
      .map((x) => x.trim())
      .filter(Boolean);
  if (buttons.length !== 1) return null;
  const school = lines(buttons[0]);
  if (school.length !== 2 || school[1] !== "Учитель") return null;

  const cls = new RegExp(groupPattern, "i");
  const subjects =
    /^(?:Физика|Химия|Алгебра|Геометрия|Информатика|Математика|История|Биология|География|Обществознание|Литература|Русский язык|Английский язык|Физическая культура|Музыка|Технология|Вероятность и статистика|Труд \(технология\)|Окружающий мир|Литературное чтение|Изобразительное искусство|Немецкий язык|Французский язык|Испанский язык|Китайский язык|Иностранный язык|ОБЗР|Основы безопасности и защиты Родины|Астрономия|История России|Всеобщая история|Право|Экономика|Родной язык|Родная литература)$/i;
  function parseLabel(s) {
    const value = s.replace(/[–‑—]/g, "-").replace(/\s+/g, " ");
    if (cls.test(value)) return [value, ""];
    const m = value.match(/^(.+?) (\d{1,2}-.+)$/);
    return m && subjects.test(m[1]) && cls.test(m[2]) ? [m[2], m[1]] : null;
  }
  const rows = new Map();
  for (const span of document.querySelectorAll("span")) {
    if (span.children.length || !visible(span)) continue;
    const label = parseLabel(span.innerText.trim());
    if (!label) continue;
    const [name, subject] = label;
    const card = span.parentElement?.parentElement?.parentElement;
    if (!card || card === document.body || !visible(card)) continue;
    const parts = lines(card);
    if (
      parts.filter(parseLabel).length !== 1 ||
      parts.some((s) => /отмен[её]н/i.test(s))
    )
      continue;
    const times = parts
      .map((s) =>
        s.match(
          /^([01]?\d|2[0-3]):([0-5]\d)(?:\s*[-–—]\s*(?:[01]?\d|2[0-3]):[0-5]\d)?$/,
        ),
      )
      .filter(Boolean);
    if (times.length !== 1) continue;
    const dates = parts.filter((s) =>
      /^(?:\d{2}\.\d{2}\.\d{4}|\d{4}-\d{2}-\d{2})$/.test(s),
    );
    const day =
      dates.length === 1 ? dates[0].split(".").reverse().join("-") : "";
    const names = parts
      .map((s) => s.replace(/^Предмет:\s*/i, ""))
      .filter((s) => subjects.test(s));
    const time = times[0][1].padStart(2, "0") + ":" + times[0][2];
    if (subject && !names.includes(subject)) names.push(subject);
    const topics = parts
      .map((s) => s.match(/^Тема(?: урока)?:\s*(.{1,240})$/i)?.[1])
      .filter(Boolean);
    const row = [
      day,
      time,
      name,
      names.length === 1 ? names[0] : "",
      topics.length === 1 ? topics[0] : "",
      "",
    ];
    rows.set(JSON.stringify(row), row);
  }
  const result = [...rows.values()];
  for (const row of result) {
    if (!row[0] || !row[3]) continue;
    const next = result
      .filter((x) => x[2] === row[2] && x[3] === row[3] && x[0] > row[0])
      .map((x) => x[0])
      .sort()[0];
    if (next) row[5] = next;
  }
  return result;
}
