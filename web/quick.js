const recentKey = "schoolauto.links.v1";
function modeChoice(quick) {
  $("quick").hidden = !quick;
  $("byLesson").hidden = quick;
  $("simpleMode").setAttribute("aria-pressed", String(quick));
  $("plannedMode").setAttribute("aria-pressed", String(!quick));
  if (quick) {
    delete $("assign").dataset.jobs;
    $("lessonLinks").replaceChildren();
    $("queued").textContent = "";
  }
}
$("simpleMode").onclick = () => modeChoice(true);
$("plannedMode").onclick = () => modeChoice(false);
$("quickDue").min = now();
$("quickDue").value = day(now(), 1);
function readRecent() {
  try {
    return JSON.parse(localStorage.getItem(recentKey) || "[]");
  } catch {
    return [];
  }
}
function groupNames() {
  return [
    ...new Set(
      $("quickGroups")
        .value.split(/[,;]+/)
        .map((x) => x.trim())
        .filter(Boolean),
    ),
  ];
}
function refreshChips() {
  const names = new Set([
    ...(state?.lessons || []).map((r) => r.group),
    ...readRecent().flatMap((list) => list.map((x) => x.group)),
  ]);
  $("suggested").replaceChildren();
  for (const name of [...names].slice(0, 20)) {
    const label = document.createElement("label"),
      box = document.createElement("input");
    box.type = "checkbox";
    box.checked = groupNames().includes(name);
    box.value = name;
    label.append(box, name);
    $("suggested").append(label);
    box.onchange = () => {
      const values = new Set(groupNames());
      if (box.checked) values.add(name);
      else values.delete(name);
      $("quickGroups").value = [...values].join(", ");
      clearLinks();
    };
  }
}
function clearLinks() {
  $("outbox").replaceChildren();
  $("shareHeading").textContent = "Для учеников";
  $("shareHint").hidden = false;
  $("quickError").textContent = "";
  for (const c of $("suggested").querySelectorAll("input"))
    c.checked = groupNames().includes(c.value);
}
$("simpleForm").oninput = clearLinks;
function makeLink(data) {
  const bytes = new TextEncoder().encode(JSON.stringify(data));
  return (
    location.origin +
    "/task.html#" +
    btoa(String.fromCharCode(...bytes))
      .replaceAll("+", "-")
      .replaceAll("/", "_")
      .replace(/=+$/, "")
  );
}
function displayLinks(list, target) {
  target.replaceChildren();
  if (target === $("outbox")) {
    $("shareHint").hidden = true;
    $("shareHeading").textContent = "Ссылки готовы";
  }
  for (const r of list) {
    const line = document.createElement("div"),
      a = document.createElement("a"),
      copy = document.createElement("button"),
      txt = document.createElement("button");
    line.className = "shareItem";
    a.href = makeLink(r);
    a.target = "_blank";
    a.rel = "noopener noreferrer";
    a.textContent = r.group + " · Открыть задание ↗";
    for (const [button, label, value] of [
      [copy, "Скопировать ссылку", a.href],
      [
        txt,
        "Скопировать текст",
        [
          r.subject + " · " + r.group,
          r.work,
          r.url,
          "Сдать до " + r.due.split("-").reverse().join("."),
        ]
          .filter(Boolean)
          .join("\n"),
      ],
    ]) {
      button.textContent = label;
      button.onclick = async () => {
        try {
          await navigator.clipboard.writeText(value);
          button.textContent = "Скопировано";
          setTimeout(() => (button.textContent = label), 1900);
        } catch {
          const input = document.createElement("input");
          input.readOnly = true;
          input.value = value;
          line.append(input);
          input.select();
          tell("Нажмите Ctrl+C для копирования");
        }
      };
    }
    line.append(a, copy, txt);
    target.append(line);
  }
}
function historyList() {
  const history = readRecent();
  $("history").hidden = !history.length;
  $("recent").replaceChildren();
  for (const list of history) {
    const b = document.createElement("button"),
      r = list[0];
    b.textContent =
      r.subject +
      " · " +
      list.map((x) => x.group).join(", ") +
      " · " +
      fmt(r.due);
    b.title = r.work;
    b.onclick = () => {
      $("quickSubject").value = r.subject;
      $("quickGroups").value = list.map((x) => x.group).join(", ");
      $("quickWork").value = r.work;
      $("quickDue").value = r.due;
      $("quickUrl").value = r.url;
      clearLinks();
      displayLinks(list, $("outbox"));
    };
    $("recent").append(b);
  }
}
$("simpleForm").onsubmit = (e) => {
  e.preventDefault();
  clearLinks();
  const subject = $("quickSubject").value.trim(),
    work = $("quickWork").value.trim(),
    due = $("quickDue").value,
    url = $("quickUrl").value.trim(),
    groups = groupNames();
  if (
    !subject ||
    !work ||
    !groups.length ||
    groups.length > 15 ||
    groups.some((g) => g.length > 48) ||
    due < now()
  )
    return ($("quickError").textContent =
      "Укажите предмет, задание, срок и от 1 до 15 классов.");
  if (url) {
    try {
      const u = new URL(url);
      if (u.searchParams.has("orderExtId"))
        return ($("quickError").textContent =
          "Классную ссылку ЦОК не включайте в общедоступное задание. Передайте её отдельно нужному классу.");
      if (u.protocol !== "https:" || u.username || u.password || !u.hostname)
        throw Error();
    } catch {
      return ($("quickError").textContent =
        "Введите ссылку HTTPS без логина и пароля.");
    }
  }
  const list = groups.map((group) => ({ subject, group, work, due, url }));
  displayLinks(list, $("outbox"));
  try {
    localStorage.setItem(
      recentKey,
      JSON.stringify(
        [
          list,
          ...readRecent().filter(
            (x) => JSON.stringify(x) !== JSON.stringify(list),
          ),
        ].slice(0, 10),
      ),
    );
    historyList();
    refreshChips();
  } catch {
    $("quickError").textContent =
      "Ссылки готовы. Не удалось сохранить историю в браузере.";
  }
  if (matchMedia("(max-width:800px)").matches)
    $("shareHeading").scrollIntoView({ block: "start" });
};
historyList();
