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
source = Path("publisher/issue.js")
assert source.exists(), "No publication adapter"
with sync_playwright() as pw:
    browser = pw.chromium.launch(channel="chrome", headless=True)
    p = browser.new_page()
    p.route(
        "**/*",
        lambda route: route.fulfill(
            content_type="text/html; charset=utf-8", body=fixture
        ),
    )
    p.goto("https://authedu.mosreg.ru/teacher/account/schedule/")

    def issue(data, action):
        return p.evaluate(
            "([j,a])=>(" + source.read_text(encoding="utf8") + ")(j,a)", [data, action]
        )

    assert issue(dict(job,slot='',start=''), 'previewBatch') == {'slot':'2','start':'09:00'}
    assert issue(job, "check") == "ready"
    for k, v in dict(
        group="7-Б",
        school="Другая",
        slot="1",
        start="09:05",
        test="Другой",
        due="2031-02-18",
        date="2031-02-11",
    ).items():
        assert issue(dict(job, **{k: v}), "send") != "ready"
        assert p.evaluate("sends") == 0 and not p.input_value("textarea")
    for change in [
        'document.querySelector("textarea").value="есть текст"',
        'document.querySelector("[aria-pressed]").removeAttribute("aria-pressed")',
        'document.querySelector("aside").remove()',
        "send.disabled=true",
        "send.after(send.cloneNode(true))",
        'document.querySelector("article").remove()',
    ]:
        p.reload()
        p.evaluate(change)
        assert issue(job, "send") != "verified"
        assert p.evaluate("sends") == 0
    p.reload()
    assert issue(job, "send") == "verified"
    assert p.evaluate("sends") == 1
    assert issue(job, "send") != "verified" and p.evaluate("sends") == 1
    p.reload()
    p.evaluate(
        """() => {let save=send.onclick;send.onclick=()=>{let dialog=document.createElement('dialog');dialog.innerHTML='<button>Выдать домашнее задание</button>';document.body.append(dialog);dialog.showModal();dialog.firstChild.onclick=()=>{dialog.remove();save()}}}"""
    )
    assert issue(job, "send") == "verified" and p.evaluate("sends") == 1
    p.reload()
    p.evaluate("""() => {send.onclick=()=>{const d=document.createElement('dialog');d.innerHTML='<div>Физика 7-Б</div><button>Выдать домашнее задание</button>';document.body.append(d);d.showModal();d.lastChild.onclick=()=>{window.sends++}}}""")
    assert issue(job,'send')=='unknown' and p.evaluate('sends')==0
    p.reload()
    p.evaluate("() => {send.onclick=()=>{window.sends++}}")
    assert issue(job, "send") == "unknown" and p.evaluate("sends") == 1
    browser.close()
    print(
        "PASS: offline publication, mismatches, blocked duplicates, uncertain outcome"
    )
