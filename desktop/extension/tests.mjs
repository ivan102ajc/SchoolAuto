import test from "node:test";
import assert from "node:assert/strict";
import * as core from "./core.mjs";
const url = "https://authedu.mosreg.ru/teacher/account/schedule";
test("exact schedule only", () => {
  for (const tail of ["", "/", "?x=2", "/?x=1"])
    assert.ok(core.allowed(url + tail));
  for (const bad of [
    url + "/lesson",
    url + "#x",
    url.replace("https", "http"),
    url.replace(".ru", ".ru.fake"),
  ])
    assert.ok(!core.allowed(bad));
});
const lesson = [
  "2026-12-02",
  "08:30",
  "7-А (1 подгруппа)",
  "Физика",
  'Сила; «А» "Б"',
  "2026-12-03",
];
test("CSV only confirmed, BOM, escaping and CRLF", () => {
  assert.equal(
    core.csv([{ values: [] }, { confirmed: true, values: lesson }]),
    '\ufeffdate;time;group;subject;topic;due\r\n2026-12-02;08:30;7-А (1 подгруппа);Физика;"Сила; «А» ""Б""";2026-12-03\r\n',
  );
  assert.throws(() => core.csv([]));
});
test("reject invalid fields and formulas", () => {
  for (const [i, v] of [
    [0, "2026-02-29"],
    [1, "24:10"],
    [2, "Ученик"],
    [3, ""],
    [4, " =SUM(A1)"],
    [5, "завтра"],
    [4, ""],
    [5, ""],
    [5, "2026-11-30"],
  ]) {
    const values = lesson.slice();
    values[i] = v;
    assert.throws(() => core.csv([{ values, confirmed: true }]));
  }
});

function page(role = "Учитель", visible = true, extra = "") {
  const el = (innerText) => ({
    innerText,
    children: [],
    getClientRects: () => [1],
    checkVisibility: () => true,
  });
  const button = { ...el("Школа\n" + role), checkVisibility: () => visible };
  const parentElement = {
    parentElement: {
      parentElement: el(
        "7-А\n8:30 – 9:15\n02.12.2026\nПредмет: Физика\nУченик: Секрет" + extra,
      ),
    },
  };
  globalThis.location = { href: url };
  globalThis.document = {
    querySelectorAll: (q) =>
      q.startsWith("aside")
        ? [button]
        : q === "span"
          ? [{ ...el("7-А"), parentElement }]
          : [],
  };
  return core.scan(core.schedule.source, core.group.source);
}
test("visible teacher required", () => {
  assert.equal(page("Родитель"), null);
  assert.equal(page("Учитель", false), null);
});
test("Russian and literature: full group labels, explicit lesson topic, next date by subject", () => {
  page();
  const query = document.querySelectorAll;
  const spans = [
    "Русский язык 7-А",
    "Литература 7-А",
    "Русский язык 7-А",
    "Астрономия 7-А",
  ].map((name, i) => {
    const span = query("span")[0];
    const card = {...span.parentElement.parentElement.parentElement};
    span.parentElement = {parentElement:{parentElement:card}};
    span.innerText = name;
    span.parentElement.parentElement.parentElement.innerText = `${name}\n09:00 - 09:45\n0${i + 1}.12.2031\nТема урока: Тема ${i}\nУченик: Секрет`;
    return span;
  });
  document.querySelectorAll = (q) => (q === "span" ? spans : query(q));
  const rows = core.scan(core.schedule.source, core.group.source);
  assert.equal(rows.length, 4);
  assert.equal(rows[3][3], "Астрономия");
  assert.deepEqual(rows[0], [
    "2031-12-01",
    "09:00",
    "7-А",
    "Русский язык",
    "Тема 0",
    "2031-12-03",
  ]);
  assert.equal(rows[1][3], "Литература");
  assert.equal(rows[1][5], "");
  assert.ok(!JSON.stringify(rows).includes("Секрет"));
});
test("minimal lesson, no student data, skip ambiguity", () => {
  assert.deepEqual(page(), [["2026-12-02", "08:30", "7-А", "Физика", "", ""]]);
  assert.deepEqual(page("Учитель", true, "\n09:30"), []);
});

import { readFileSync } from "node:fs";
test("minimal MV3 and explicit popup flow", async () => {
  const m = JSON.parse(
    readFileSync(new URL("./manifest.json", import.meta.url)),
  );
  assert.equal(m.manifest_version, 3);
  assert.deepEqual(m.permissions, ["activeTab", "scripting"]);
  assert.deepEqual(m.host_permissions, ["http://127.0.0.1/*"]);
  assert.ok(!m.content_scripts && !m.background);
  const html = readFileSync(
    new URL(m.action.default_popup, import.meta.url),
    "utf8",
  );
  const nodes = {};
  function node() {
    return {
      children: [],
      append(...items) {
        this.children.push(...items);
      },
      replaceChildren() {
        this.children = [];
      },
    };
  }
  for (const [, id] of html.matchAll(/id="(\w+)"/g)) nodes[id] = node();
  globalThis.document = {
    getElementById: (id) => nodes[id],
    createElement: node,
  };
  let calls = 0;
  globalThis.chrome = {
    tabs: { query: async () => [{ id: 1, url }] },
    scripting: {
      executeScript: async () => {
        calls++;
        return [{ result: [] }];
      },
    },
  };
  await import("./popup.mjs");
  assert.equal(calls, 0);
  await nodes.read.onclick();
  assert.equal(calls, 1);
  nodes.add.onclick();
  assert.equal(nodes.rows.children.length, 1);
  nodes.prepare.onclick();
  assert.ok(nodes.download.hidden);
  const [check, ...inputs] = nodes.rows.children[0].children;
  lesson.forEach((v, i) => (inputs[i].value = v));
  check.checked = true;
  nodes.prepare.onclick();
  assert.match(nodes.download.href, /^blob:/);
  assert.equal(nodes.download.hidden, false);
  nodes.pair.value = "4431:" + "a".repeat(32);
  let payload;
  globalThis.fetch = async (url, options) => {
    assert.equal(url, "http://127.0.0.1:4431/bridge/push");
    payload = JSON.parse(options.body);
    return { ok: true, json: async () => ({ count: 1 }) };
  };
  await nodes.transfer.onclick();
  assert.equal(payload.rows[0].topic, lesson[4]);
  assert.equal(nodes.pair.value, "");
  inputs[0].oninput();
  assert.equal(check.checked, false);
  assert.equal(nodes.download.hidden, true);
});
