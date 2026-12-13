"""Run with .venv/Scripts/python smoke.py [dist/SchoolAuto.exe]."""

import os
import subprocess
import sys
import tempfile
import urllib.error
import urllib.request

from playwright.sync_api import sync_playwright

with tempfile.TemporaryDirectory() as tmp:
    cmd = sys.argv[1:] or [sys.executable, "app.py"]
    cmd[0] = os.path.abspath(cmd[0])
    with subprocess.Popen(
        cmd + ["--test"],
        env=dict(os.environ, SCHOOLAUTO_TEST=tmp),
        stdout=subprocess.PIPE,
        text=True,
    ) as server:
        try:
            assert server.stdout is not None
            url = server.stdout.readline().strip()
            assert url.startswith("http://127.0.0.1:"), url
            try:
                urllib.request.urlopen(url + "state", data=b"{}")
                raise AssertionError("unprotected")
            except urllib.error.HTTPError as e:
                assert e.code == 403
            with sync_playwright() as pw:
                b = pw.chromium.launch(channel="chrome", headless=True)
                p = b.new_page()
                errors = []
                p.on("pageerror", lambda e: errors.append(str(e)))
                p.set_default_timeout(4500)
                p.goto(url)
                p.click("#demo")
                p.wait_for_selector("#copy")
                assert p.locator("#prepareWeek").count() == 1, "No weekly action"
                p.click("#prepareWeek")
                assert p.locator("#weekRows details").count() == 4
                assert "Русский язык" in p.inner_text(
                    "#weekRows"
                ) and "Литература" in p.inner_text("#weekRows")
                with p.expect_download() as wk:
                    p.click("#weekDownload")
                report = wk.value.path().read_text(encoding="utf-8-sig")
                assert "цитат" in report and "предложени" in report and "ЦДЗ" in report
                p.click("#weekClose")
                p.screenshot(path=os.path.join(tmp, "school-demo.png"))
                assert p.is_enabled("#copy")
                assert "ЦДЗ" in p.inner_text("#draft")
                with p.expect_download() as d:
                    p.click("#export")
                assert "ЦДЗ" in d.value.path().read_text(encoding="utf-8-sig")
                p.click("#demo")
                p.click("#new")
                for name, val in {
                    "group": "7-А",
                    "subject": "Физика",
                    "topic": "Сила",
                }.items():
                    p.fill("[name=" + name + "]", val)
                p.click("#save")
                p.wait_for_selector("text=Сила")
                p.reload()
                p.wait_for_selector("text=Сила")
                p.click("#attach")
                p.fill("[name=title]", "Тест силы")
                p.click("#save")
                p.wait_for_selector("#copy:enabled")
                assert "Тест силы" in p.inner_text("#draft")
                with p.expect_download() as job:
                    p.click("#publishFile")
                import json

                packet = json.loads(job.value.path().read_text(encoding="utf-8"))
                assert packet["test"] == "Тест силы" and packet["group"] == "7-А"
                p.set_viewport_size({"width": 390, "height": 840})
                assert p.evaluate("document.documentElement.scrollWidth <= innerWidth")
                calls = []
                p.on("request", lambda req: calls.append(req.url))
                p.click("#learn")
                assert p.is_visible("#training") and p.is_disabled("#backStep")
                p.click("#nextStep")
                p.click("#backStep")
                p.click("#nextStep")
                p.click("#pickLesson")
                p.click("#nextStep")
                p.click("#pickWrong")
                assert p.is_disabled("#nextStep")
                p.click("#pickRight")
                p.wait_for_selector("#nextStep:enabled")
                assert "Тест" in p.inner_text("#exercise")
                p.click("#nextStep")
                p.click("#safeChoice")
                p.click("#nextStep")
                assert "Подключить расписание" in p.inner_text("#training")
                assert p.evaluate(
                    'document.querySelector("#training").scrollWidth <= document.querySelector("#training").clientWidth'
                )
                p.click("#nextStep")
                assert not p.is_visible("#training")
                assert calls == [url + "preview"], calls
                assert "Тест силы" in p.inner_text("#draft")
                p.click("#learn")
                p.keyboard.press("Escape")
                assert not p.is_visible("#training")
                print("PASS: guided training, exercise, no writes, resume planner")
                assert not errors, errors
                b.close()
            print("PASS: origin guard, demo, export, persistence, match, mobile")
        finally:
            if url.startswith("http://127.0.0.1:"):
                req = urllib.request.Request(
                    url + "quit",
                    data=b"{}",
                    headers={
                        "Origin": url.rstrip("/"),
                        "Content-Type": "application/json",
                        "X-SchoolAuto": "1",
                    },
                )
                urllib.request.urlopen(req)
            else:
                server.terminate()
