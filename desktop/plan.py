import csv
import io
import json
import re
import sqlite3
from datetime import date, datetime
from urllib.parse import parse_qs, urlsplit

LESSON = ["date", "time", "group", "subject", "topic", "due"]
ITEM = ["group", "subject", "topic", "kind", "title", "url"]
KINDS = ["ЦДЗ", "ЦОК", "ЦОР"]


def key(row, fields):
    return tuple(" ".join(row[f].casefold().split()) for f in fields)


def match(lesson, items):
    fields = ["group", "subject", "topic"]
    return [i for i in items if key(lesson, fields) == key(i, fields)]


def check(ok, msg):
    if not ok:
        raise ValueError(msg)


def validate(rows, fields):
    check(isinstance(rows, list) and len(rows) <= 5000, "Не более 5000 строк")
    seen = set()
    owners = {}
    for n, r in enumerate(rows, 1):
        err = f"Строка {n}: "
        check(isinstance(r, dict) and set(r) == set(fields), err + "неверные поля")
        for f, v in r.items():
            check(
                isinstance(v, str)
                and len(v) <= (2048 if f == "url" else 240)
                and v == v.strip()
                and not re.search(r"[\x00-\x1f]|^[=+@-]", v)
                and (v or f == "url"),
                err + "проверьте поле " + f,
            )
        if fields == LESSON:
            try:
                for f in ("date", "due"):
                    assert_date = date.fromisoformat(r[f]).isoformat()
                    check(assert_date == r[f], "Дата")
                check(
                    datetime.strptime(r["time"], "%H:%M").strftime("%H:%M")
                    == r["time"],
                    "Время",
                )
            except ValueError:
                raise ValueError(err + "проверьте дату и время") from None
            check(r["due"] >= r["date"], err + "срок раньше урока")
            identity = key(r, ["date", "time", "group"])
        else:
            check(r["kind"] in KINDS, err + "неизвестный вид материала")
            u = r["url"]
            if u:
                p = urlsplit(u)
                check(
                    p.scheme == "https"
                    and p.hostname
                    and not p.username
                    and "@" not in p.netloc
                    and not re.search(r"[\s\\]", u),
                    err + "нужна ссылка HTTPS",
                )
            if r["kind"] == "ЦОК":
                check(bool(u), err + "нужна ссылка ЦОК")
                q = parse_qs(p.query, keep_blank_values=True).get("orderExtId", [])
                check(
                    p.netloc == "www.gosuslugi.ru" and len(q) == 1 and q[0].strip(),
                    err + "нужна выданная ссылка ЦОК с orderExtId",
                )
                owner = key(r, ["group", "subject"])
                check(
                    owners.setdefault(q[0], owner) == owner,
                    err + "ссылка ЦОК другой группы",
                )
            identity = key(r, fields[:-1]) + (u,)
        check(identity not in seen, err + "повтор строки или занят урок")
        seen.add(identity)


def prepare(lessons, items):
    validate(lessons, LESSON)
    validate(items, ITEM)
    index = {}
    scope = ["group", "subject", "topic"]
    for i, x in enumerate(items):
        index.setdefault(key(x, scope), []).append(i)
    out = []
    for lesson in lessons:
        ids = index.get(key(lesson, scope), [])
        conflicts = [k for k in KINDS if sum(items[i]["kind"] == k for i in ids) > 1]
        text = ""
        if ids and not conflicts:
            lines = [lesson["topic"]]
            for i in ids:
                x = items[i]
                lines.append(f"{x['kind']}: {x['title']} {x['url']}".rstrip())
            lines.append(
                "Сдать до " + date.fromisoformat(lesson["due"]).strftime("%d.%m.%Y")
            )
            text = "\n".join(lines)
        out.append({"ids": ids, "conflicts": conflicts, "text": text})
    return out


def store(path, data=None):
    from contextlib import closing

    with closing(sqlite3.connect(path)) as db, db:
        db.execute(
            "CREATE TABLE IF NOT EXISTS planner(id INTEGER PRIMARY KEY, rev INTEGER, body TEXT)"
        )
        db.execute("BEGIN IMMEDIATE")
        row = db.execute("SELECT rev,body FROM planner WHERE id=1").fetchone()
        rev = row[0] if row else 0
        if data is None:
            data = json.loads(row[1]) if row else {"lessons": [], "items": []}
        else:
            check(
                data["rev"] == rev, "Другая вкладка изменила данные. Обновите страницу."
            )
            prepare(data["lessons"], data["items"])
            data = {k: data[k] for k in ("lessons", "items")}
            rev += 1
            db.execute(
                "REPLACE INTO planner VALUES(1,?,?)",
                (rev, json.dumps(data, ensure_ascii=False)),
            )
        return dict(**data, rev=rev, plans=prepare(data["lessons"], data["items"]))


def parse(text):
    reader = csv.DictReader(
        io.StringIO(text.lstrip("\ufeff")), delimiter=";", strict=True
    )
    check(
        reader.fieldnames in (LESSON, ITEM), "Неверный заголовок CSV. Скачайте шаблон."
    )
    rows = list(reader)
    check(rows, "Нет строк данных")
    validate(rows, reader.fieldnames)
    return rows
