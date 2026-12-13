import { readFileSync, mkdirSync, writeFileSync, copyFileSync } from "node:fs";
let html = readFileSync("index.html", "utf8");
function section(start, end, body) {
  const i = html.indexOf(start),
    j = html.indexOf(end, i + 1);
  if (i < 0 || j < 0) throw Error(start);
  html = html.slice(0, i) + body + "\n" + html.slice(j);
}
section(
  "async function api(",
  "async function commit(",
  readFileSync("web-api.js", "utf8"),
);
section(
  '$("exit").onclick',
  "// Training uses",
  `$("connect").onclick=()=>$("importer").click();`,
);
section(
  "Из расписания:</b>",
  "</p>",
  "Из расписания:</b> сохраните уроки в CSV через расширение и загрузите файл через «Импорт». Затем нажмите «Подготовить неделю».",
);
html = html
  .replace('<button id="exit">Выход</button>', "")
  .replace("Подключить расписание", "Расписание из CSV")
  .replace("Локальный план", "План хранится только в этом браузере")
  .replace(
    "Для книги ЦОК нужны столбцы E и G из исходного шаблона.",
    "Импорт Excel и прямая передача доступны в приложении Windows.",
  )
  .replace("Файл CSV или XLSX", "Файл CSV")
  .replace(".csv,.xlsx", ".csv")
  .replace("На этом компьютере", "Данные в браузере")
  .replace("SchoolAuto · План уроков", "SchoolAuto · Задания")
  .replace("</style>", () => readFileSync("classes.css", "utf8") + "\n</style>")
  .replace("<nav>", '<nav><button id="compose" class="on">Задать ЦДЗ</button>')
  .replace(
    "</nav>",
    () =>
      "</nav>" +
      readFileSync("classes.html", "utf8") +
      '<div id="planner" hidden>',
  )
  .replace("<footer>", "</div><footer>")
  .replace("m === mode);", 'm === mode && $("assign").hidden);')
  .replace(
    "function render() {",
    () =>
      readFileSync("classes.js", "utf8") +
      "\nfunction render() { showClasses();",
  )
  .replaceAll("Попробовать демо", "Учебный пример")
  .replace(
    "Сервер недоступен. Запустите SchoolAuto.exe.",
    "Не удалось открыть хранилище браузера.",
  );
mkdirSync("build/site", { recursive: true });
writeFileSync("build/site/index.html", html);
copyFileSync(
  "downloads/SchoolAuto-Publisher.zip",
  "build/site/SchoolAuto-Publisher.zip",
);
