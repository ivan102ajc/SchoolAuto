"""Synthetic portal API at an intercepted origin, no live tabs or portal data."""

from pathlib import Path
from playwright.sync_api import sync_playwright
import json
from urllib.parse import urlparse

with sync_playwright() as pw:
    browser = pw.chromium.launch(channel="chrome", headless=True)
    p = browser.new_page()
    p.set_default_timeout(3000)

    def respond(r):
        f = Path("publisher") / Path(urlparse(r.request.url).path).name
        if f.is_file():
            r.fulfill(path=f)
        else:
            r.abort()

    p.route("**/*", respond)
    p.add_init_script(
        """window.count=0;window.chrome.tabs={query:async()=>[{id:1,url:'https://authedu.mosreg.ru/teacher/account/schedule/'}]}; window.chrome.scripting={executeScript:async o=>{if(o.args[1]==='send') window.count++;return [{documentId:'page',result:o.args[1]==='check'?'ready':'unknown'}]}}"""
    )
    p.goto("https://local.invalid/popup.html")

    def review():
        p.set_input_files(
            "#file",
            dict(
                name="test.json",
                mimeType="application/json",
                buffer=json.dumps(
                    dict(
                        version=1,
                        topic="Трение",
                        group="7-А",
                        subject="Физика",
                        date="2031-02-10",
                        time="10:00",
                        due="2031-02-17",
                        text="Трение\nЦДЗ: Проверка\nСдать до 17.02.2031",
                        test="Проверка",
                    )
                ).encode(),
            ),
        )
        p.wait_for_selector("#summary:not(:empty)")
        p.fill("#school", "Школа")
        p.fill("#slot", "2")
        p.fill("#start", "09:00")
        p.click("#check")

    review()
    p.wait_for_selector("#agree")
    assert p.is_disabled("#send")
    assert not p.evaluate("count")
    p.check("#agree")
    p.click("#send")
    p.wait_for_function(
        "document.querySelector('#status').textContent.includes('Не повторяйте')"
    )
    assert p.evaluate("count") == 1
    p.reload()
    review()
    p.wait_for_function(
        "document.querySelector('#status').textContent.includes('попытка')"
    )
    assert p.is_hidden("#confirm") and p.evaluate("count") == 0
    browser.close()
    print("PASS: manual approval required; persistent duplicate lock")
