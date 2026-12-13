"""Offline DOM contract tests: every browser request is intercepted."""

from pathlib import Path
from playwright.sync_api import sync_playwright

fixture = """<aside><button data-test-id="schoolButtonChoice">Тестовая школа<br>Учитель</button></aside>
<div>Физика 7-А (10:00 - 10:45)</div><section data-test-id="HTManagerSidePage"><div>Физика 7-А (10.02.2031)</div>
<input data-test-id="calendarInput" value="17.02.2031"><div>2 урок (09:00-09:45)</div>
<button aria-pressed="true">Всему классу</button><button aria-pressed="false">Выборочно</button>
<div>Добавлено к ДЗ (1)</div><article><div>Проверка</div><div>Кратковременный тест</div></article>
<textarea placeholder="Введите значение..."></textarea><button id="send">Выдать задание</button></section>
<script>window.sends=0;send.onclick=()=>{window.sends++;const value=document.querySelector('textarea').value;
document.querySelector('section').remove();const card=document.createElement('article');card.innerText='Проверить к: 17.02.2031\\n'+value;
const h=document.createElement('button');h.dataset.testId='LILessonHomeworkCardViewHomeTask-1';card.append(h);document.body.append(card)}</script>"""
job = dict(
    school="Тестовая школа",
    group="7-А",
    subject="Физика",
    date="2031-02-10",
    time="10:00",
    due="2031-02-17",
    slot="2",
    start="09:00",
    topic="Трение",
    text="Трение\nЦДЗ: Проверка\nСдать до 17.02.2031",
    test="Проверка",
)
import json
from urllib.parse import urlparse

url = "https://authedu.mosreg.ru/teacher/account/schedule/"
page = """<aside><button data-test-id='schoolButtonChoice'>Тестовая школа<br>Учитель</button></aside>
<div id='view'><div><div><div><span id='lesson'>Физика 7-А</span></div></div><div>10.02.2031</div><div>10:00 - 10:45</div><div>Тема урока: Трение</div></div></div>
<script>window.events=[];window.sends=0;lesson.onclick=()=>{events.push('lesson');view.innerHTML='<div>Физика 7-А<br>10.02.2031<br>10:00 - 10:45<br><button id=go>К уроку</button></div>';go.onclick=()=>{view.innerHTML='<div><div>Физика 7-А (10:00 - 10:45)</div><section><div>Домашнее задание отсутствует</div><button id=create>Создать домашнее задание</button></section></div>';create.onclick=()=>{events.push('create');view.innerHTML=`<div>Физика 7-А (10:00 - 10:45)</div><div>Параллель 7 класс Предмет Физика<div class=didacticUnitsFilter></div></div><div class=aliasesFilter>Тесты</div><div class=toggleFilter><button class=isOn>ЦДЗ</button></div><input placeholder='Поиск по материалам библиотеки'><div id=list></div>`;
const search=view.querySelector('input');search.oninput=()=>{list.innerHTML='<article class=materialCard_><div class=name_>Проверка</div><div>ЦДЗ</div><div>Кратковременный тест</div><button id=attach>Добавить к ДЗ</button></article>';if(window.ambiguous)list.innerHTML+=list.innerHTML;else attach.onclick=()=>{events.push('attach');view.innerHTML='<div>Выбрано материалов: 1</div><button id=show>Открыть описание</button>';show.onclick=()=>{document.body.innerHTML=FORM;document.querySelector('#send').onclick=()=>{window.sends++;const box=document.querySelector('textarea');const card=document.createElement('article');card.innerText='Проверить к: 17.02.2031\\n'+box.value;document.querySelector('section').remove();const h=document.createElement('button');h.dataset.testId='LILessonHomeworkCardViewHomeTask-1';card.append(h);document.body.append(card)}}}}}}}</script>""".replace(
    "FORM", json.dumps(fixture.split("<script>")[0])
)
if __name__ == "__main__":
    with sync_playwright() as pw:
        browser = pw.chromium.launch(channel="chrome", headless=True)
        ctx = browser.new_context(service_workers="block")
        ctx.route(
            "**/*",
            lambda r: (
                r.fulfill(body=page, content_type="text/html; charset=utf-8")
                if r.request.url == url
                else r.abort()
            ),
        )
        p = ctx.new_page()
        p.goto(url)
        src = Path("publisher/prepare.js")
        assert src.exists(), "No automatic preparation adapter"

        def run(j):
            return p.evaluate("j=>(" + src.read_text(encoding="utf8") + ")(j)", j)

        for key, v in [
            ("date", "2031-02-11"),
            ("topic", "Иное"),
            ("school", "Иная"),
            ("time", "11:30"),
            ("group", "7-Б"),
        ]:
            assert run(dict(job, **{key: v}))["beforeCreate"] and not p.evaluate(
                "events"
            )
        p.evaluate("window.ambiguous=true")
        result = run(job)
        assert "несколько совпадений" in result and "attach" not in p.evaluate(
            "events"
        ), result
        p.reload()
        result = run(job)
        assert result == "prepared", result
        assert (
            p.evaluate("events") == ["lesson", "create", "attach"]
            and p.evaluate("sends") == 0
        )
        assert (
            p.evaluate(
                "j=>("
                + Path("publisher/issue.js").read_text(encoding="utf8")
                + ')(j,"check")',
                job,
            )
            == "ready"
        )
        print(
            "PASS: selected exact lesson & test, blocked ambiguity and mismatches, no publication"
        )
        browser.close()
