let planShown,
  composing = true;
$("compose").onclick = () => {
  composing = true;
  switchMode("lessons");
};
$("lessons").addEventListener("click", () => (composing = false), true);
$("items").addEventListener("click", () => (composing = false), true);
function publisherMode() {
  const installed = !$("publisherReady").hidden;
  $("sync").hidden = !installed;
  if (installed) modeChoice(false);
}
new MutationObserver(publisherMode).observe($("publisherReady"), {
  attributes: true,
  attributeFilter: ["hidden"],
});
publisherMode();
$("csvLoad").onclick = () => $("importer").click();
$("selectAll").onclick = () => {
  const boxes = [...$("groups").querySelectorAll("input")];
  if (boxes.length > 15)
    return ($("queued").textContent = "Выберите до 15 классов вручную.");
  const on = !boxes.every((b) => b.checked);
  boxes.forEach((b) => (b.checked = on));
  resetQueue();
};
function chosen() {
  return [...$("groups").querySelectorAll("input:checked")].map(
    (b) => state.lessons[b.closest("div").querySelector("select").value],
  );
}
function showSummary() {
  const dest = $("destinations");
  dest.replaceChildren();
  const rows = chosen();
  $("selectAll").textContent =
    rows.length && rows.length === $("groups").children.length
      ? "Снять все"
      : "Выбрать все";
  $("brief").textContent =
    $("testTitle").value.trim() || "Укажите тест и отметьте классы.";
  for (const row of rows) {
    let line = document.createElement("div"),
      label = document.createElement("strong"),
      meta = document.createElement("small");
    label.textContent = row.group + " · до " + fmt(row.due);
    meta.textContent = fmt(row.date) + " в " + row.time + " · " + row.topic;
    line.append(label, meta);
    dest.append(line);
  }
}
function resetQueue() {
  delete $("assign").dataset.jobs;
  $("lessonLinks").replaceChildren();
  $("queued").textContent = "";
  const count = $("groups").querySelectorAll("input:checked").length;
  $("stageJobs").disabled = !count || !$("testTitle").value.trim();
  showSummary();
  $("stageJobs").textContent = $("publisherReady").hidden
    ? "Создать ссылки"
    : count
      ? "Проверить классы (" + count + ")"
      : "Перейти к проверке";
}
function showClasses() {
  if (!state) return;
  if (!demo) refreshChips();
  $("compose").disabled = demo;
  $("assign").hidden = demo || !composing || mode !== "lessons";
  $("planner").hidden = !$("assign").hidden;
  $("compose").classList.toggle("on", !$("assign").hidden);
  if (planShown === state && !$("assign").hidden) return;
  planShown = state;
  const subjects = [
    ...new Set(
      state.lessons.filter((r) => r.due >= now()).map((r) => r.subject),
    ),
  ];
  const prev = $("subjectPick").value;
  $("subjectPick").replaceChildren(...subjects.map((s) => new Option(s, s)));
  if (subjects.includes(prev)) $("subjectPick").value = prev;
  $("chooseClass").hidden = !subjects.length;
  $("emptyClass").hidden = !!subjects.length;
  fillGroups();
}
function fillGroups() {
  const subject = $("subjectPick").value,
    groups = new Map();
  $("testTitle").value = "";
  $("testList").replaceChildren(
    ...[
      ...new Set(
        state.items
          .filter((x) => x.kind === "ЦДЗ" && x.subject === subject)
          .map((x) => x.title),
      ),
    ].map((s) => new Option(s, s)),
  );
  state.lessons.forEach((r, i) => {
    if (r.subject !== subject || r.due < now()) return;
    const k = r.group.toLowerCase().replace(/\s+/g, " ");
    if (!groups.has(k)) groups.set(k, []);
    groups.get(k).push(i);
  });
  $("groups").replaceChildren();
  for (const ids of groups.values()) {
    const div = document.createElement("div");
    div.className = "row";
    div.style.marginBottom = "12px";
    const label = document.createElement("label"),
      box = document.createElement("input"),
      pick = document.createElement("select");
    box.type = "checkbox";
    box.style =
      "width:18px;vertical-align:middle;display:inline;margin-right:8px";
    label.append(box, state.lessons[ids[0]].group);
    pick.style = "flex:1;min-width:160px";
    for (const i of ids.sort((a, b) => {
      const x = state.lessons[a],
        y = state.lessons[b];
      return (x.date + x.time).localeCompare(y.date + y.time);
    })) {
      const r = state.lessons[i];
      pick.add(
        new Option(
          `${fmt(r.date)}, ${r.time} · ${r.topic} → до ${fmt(r.due)}`,
          i,
        ),
      );
    }
    pick.setAttribute("aria-label", "Урок для " + state.lessons[ids[0]].group);
    div.append(label, pick);
    $("groups").append(div);
  }
  resetQueue();
}
$("addClass").onclick = () => $("new").click();
$("subjectPick").onchange = fillGroups;
$("groups").oninput = resetQueue;
$("testTitle").oninput = resetQueue;
$("stageJobs").onclick = () => {
  resetQueue();
  if (demo || $("stageJobs").disabled) return;
  const test = $("testTitle").value.trim();
  const jobs = [...$("groups").querySelectorAll("input:checked")].map((b) => {
    const r = state.lessons[b.closest("div").querySelector("select").value];
    return { ...r, test };
  });
  if (jobs.length > 15 || jobs.some((j) => j.due < now()))
    return ($("queued").textContent =
      "Выберите до 15 классов с актуальным сроком.");
  $("assign").dataset.jobs = JSON.stringify(jobs);
  const installed = !$("publisherReady").hidden;
  if (installed) {
    $("queued").textContent = "Продолжите проверку во вкладке расширения.";
    return;
  }
  displayLinks(
    jobs.map((j) => ({
      subject: j.subject,
      group: j.group,
      due: j.due,
      work: j.topic + "\n" + j.test,
      url: "",
    })),
    $("lessonLinks"),
  );
  $("queued").textContent =
    "Скопируйте ссылки для классов. В журнал ничего не отправлено.";
};
$("sync").onclick = () => modeChoice(false);
$("incomingLessons").onchange = () => {
  if (demo || !state || $("assign").hidden || $("modal").open) return;
  try {
    const rows = JSON.parse($("incomingLessons").value);
    if (!Array.isArray(rows) || !rows.length || rows.length > 120) return;
    const d = clone(state),
      fresh = [];
    let skipped = 0;
    for (const row of rows) {
      const lesson = Object.fromEntries(schema.lessons.map((k) => [k, row[k]]));
      if (
        d.lessons.some(
          (r) =>
            r.date === lesson.date &&
            r.time === lesson.time &&
            r.group.toLowerCase() === lesson.group.toLowerCase(),
        )
      ) {
        skipped++;
        continue;
      }
      fresh.push(lesson);
      d.lessons.push(lesson);
    }
    browserPlans(d);
    modal(
      "Импорт из расписания",
      `<p>Новых уроков: ${fresh.length}. Занятые слоты пропущены: ${skipped}. Существующие уроки не изменятся.</p>` +
        fresh
          .map(
            (r) =>
              `<p>${esc(r.group + " · " + r.subject + " · " + r.topic)}<br>${esc(r.date + " " + r.time + " → " + r.due)}</p>`,
          )
          .join(""),
      async () => {
        if (fresh.length) await commit(d);
      },
    );
  } catch (e) {
    tell(e.message);
  }
};
