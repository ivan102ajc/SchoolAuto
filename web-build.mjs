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
  .replace(
    "<main>",
    `<main><p class="muted">Веб-версия · Данные сохраняются только в этом браузере. Для переноса используйте CSV. <a href="https://github.com/ivan102ajc/SchoolAuto" target="_blank" rel="noreferrer">Версия для Windows</a></p>`,
  );
html = html
  .replace("<nav>", () => readFileSync("classes.html", "utf8") + "<nav>")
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
