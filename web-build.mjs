// Serve just the teacher and student pages. No archives, desktop code or user data.
import { readFileSync, writeFileSync, mkdirSync, rmSync } from "node:fs";
const out = "build/site";
rmSync(out, { recursive: true, force: true });
mkdirSync(out, { recursive: true });
for (const page of ["index.html", "task.html"]) {
  const html = readFileSync("web/" + page, "utf8").replace(
    /@@([a-z-]+\.(?:html|css|js))@@/g,
    (_, name) => readFileSync("web/" + name, "utf8"),
  );
  if (/@@|\.zip\b/i.test(html)) throw Error("Unexpected artifact in " + page);
  writeFileSync(`${out}/${page}`, html);
}
