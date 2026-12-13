let planShown;
function resetQueue() {
  delete $("assign").dataset.jobs;
  $("queued").textContent = "";
  const count = $("groups").querySelectorAll("input:checked").length;
  $("stageJobs").disabled = !count || !$("testTitle").value.trim();
  $("stageJobs").textContent = "Подготовить к выдаче · " + count;
}
function showClasses() {
  $("assign").hidden = demo || mode !== "lessons";
  if (planShown === state && !$("assign").hidden) return;
  planShown = state;
  resetQueue();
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
      pick.add(new Option(`${r.date} ${r.time} · ${r.topic} → ${r.due}`, i));
    }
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
  $("queued").textContent =
    "Не отправлено. Для выдачи откройте расширение «Выдача» → «Выдать нескольким классам». Выбраны: " +
    jobs.map((j) => j.group).join(", ");
  $("guide").open = true;
};
