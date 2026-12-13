const storageKey = "schoolauto.plan.v1";
function requireField(ok, message) {
  if (!ok) throw Error(message);
}
function csvRows(text) {
  const table = [];
  let row = [],
    value = "",
    quoted = false,
    closed = false;
  for (const c of text.replace(/^\uFEFF/, "").replace(/\r\n?/g, "\n") + "\n") {
    if (quoted) {
      if (c === '"') {
        closed = true;
        quoted = false;
      } else value += c;
      continue;
    }
    if (c === ";" || c === "\n") {
      row.push(value);
      value = "";
      closed = false;
      if (c === "\n") {
        if (row.length > 1 || row[0]) table.push(row);
        row = [];
      }
      continue;
    }
    if (c === '"' && (!value || closed)) {
      if (closed) value += '"';
      quoted = true;
      closed = false;
      continue;
    }
    requireField(!closed && c !== '"', "Ошибка кавычек CSV");
    value += c;
  }
  const keys = table.shift();
  requireField(
    !quoted &&
      Object.values(schema).some(
        (k) => JSON.stringify(k) === JSON.stringify(keys),
      ),
    "Проверьте CSV и заголовки по шаблону",
  );
  return table.map((row) => {
    requireField(row.length === keys.length, "Неверное число столбцов");
    return Object.fromEntries(keys.map((k, i) => [k, row[i]]));
  });
}
function browserPlans({ lessons, items }) {
  const key = (...v) =>
    JSON.stringify(v.map((s) => s.toLowerCase().replace(/\s+/g, " ")));
  const topic = (r) => key(r.group, r.subject, r.topic),
    index = new Map(),
    owners = new Map(),
    seen = new Set();
  for (const [type, rows] of Object.entries({ items, lessons })) {
    requireField(rows.length <= 5000, "Максимум 5000 строк");
    for (const [i, r] of rows.entries()) {
      const msg = `Строка ${i + 1}: `;
      for (const f of schema[type]) {
        const v = r[f];
        requireField(
          typeof v === "string" &&
            (v || f === "url") &&
            v.trim() === v &&
            v.length <= (f === "url" ? 2048 : 240) &&
            !/[\x00-\x1f]|^[=+@-]/.test(v),
          msg + labels[f],
        );
      }
      let id;
      if (type === "items") {
        requireField(
          ["ЦОК", "ЦДЗ", "ЦОР"].includes(r.kind),
          msg + "вид материала",
        );
        if (r.url || r.kind === "ЦОК") {
          requireField(
            /^https:\/\/[^/@\s\\]+(?:[/?#]|$)/i.test(r.url) &&
              !/[\s\\]/.test(r.url),
            msg + "нужна ссылка HTTPS",
          );
          const u = new URL(r.url);
          if (r.kind === "ЦОК") {
            const q = u.searchParams.getAll("orderExtId"),
              owner = key(r.group, r.subject);
            requireField(
              u.hostname === "www.gosuslugi.ru" &&
                !u.port &&
                q.length === 1 &&
                q[0].trim(),
              msg + "нужна выданная ссылка ЦОК",
            );
            requireField(
              !owners.has(q[0]) || owners.get(q[0]) === owner,
              msg + "ссылка другой группы",
            );
            owners.set(q[0], owner);
          }
        }
        id = JSON.stringify([topic(r), key(r.kind, r.title), r.url]);
        if (!index.has(topic(r))) index.set(topic(r), []);
        index.get(topic(r)).push(i);
      } else {
        requireField(
          [r.date, r.due].every(
            (d) => /^\d{4}-\d\d-\d\d$/.test(d) && day(d, 0) === d,
          ) &&
            r.due >= r.date &&
            /^([01]\d|2[0-3]):[0-5]\d$/.test(r.time),
          msg + "проверьте даты и время",
        );
        id = key(r.date, r.time, r.group);
      }
      requireField(!seen.has(id), msg + "повтор или занятое время");
      seen.add(id);
    }
  }
  return lessons.map((r) => {
    const ids = index.get(topic(r)) || [],
      conflicts = ["ЦДЗ", "ЦОК", "ЦОР"].filter(
        (k) => ids.filter((i) => items[i].kind === k).length > 1,
      );
    const text =
      ids.length && !conflicts.length
        ? [
            r.topic,
            ...ids.map((i) => {
              const x = items[i];
              return `${x.kind}: ${x.title} ${x.url}`.trimEnd();
            }),
            "Сдать до " + r.due.split("-").reverse().join("."),
          ].join("\n")
        : "";
    return { ids, text, conflicts };
  });
}
async function api(path, data = {}) {
  if (path === "preview") return { plans: browserPlans(data) };
  if (path === "csv") return csvRows(data.text);
  if (path === "state") {
    const d = JSON.parse(localStorage.getItem(storageKey) || "null") || {
      rev: 0,
      items: [],
      lessons: [],
    };
    return { ...d, plans: browserPlans(d) };
  }
  if (path === "save")
    return navigator.locks.request(storageKey, () => {
      const previous = JSON.parse(localStorage.getItem(storageKey) || "null");
      requireField(
        (previous?.rev ?? 0) === data.rev,
        "Обновите страницу: план изменился в другой вкладке",
      );
      const plans = browserPlans(data),
        d = { ...data, rev: data.rev + 1 };
      localStorage.setItem(storageKey, JSON.stringify(d));
      return { ...d, plans };
    });
  throw Error("Эта функция доступна в версии для Windows");
}
