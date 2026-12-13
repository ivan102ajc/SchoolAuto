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
    /^(?:Физика|Химия|Алгебра|Геометрия|Информатика|Математика|История|Биология|География|Обществознание|Литература|Русский язык|Английский язык|Физическая культура|Музыка|Технология|Вероятность и статистика)$/i;
  const rows = new Map();
  for (const span of document.querySelectorAll("span")) {
    if (span.children.length || !visible(span)) continue;
    const name = span.innerText.trim().replace(/[–‑—]/g, "-");
    if (!cls.test(name)) continue;
    const card = span.parentElement?.parentElement?.parentElement;
    if (!card || card === document.body || !visible(card)) continue;
    const parts = lines(card);
    if (
      parts.filter((s) => cls.test(s.replace(/[–‑—]/g, "-"))).length !== 1 ||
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
    const row = [day, time, name, names.length === 1 ? names[0] : "", "", ""];
    rows.set(JSON.stringify(row), row);
  }
  return [...rows.values()];
}
