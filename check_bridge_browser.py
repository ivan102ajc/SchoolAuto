"""Exercise the loaded MV3 popup and loopback transport in a fresh Chromium profile."""

import tempfile
import threading
from pathlib import Path

from playwright.sync_api import sync_playwright

from app import Handler, LocalServer
from test_plan import lesson

with (
    tempfile.TemporaryDirectory() as tmp,
    LocalServer(("127.0.0.1", 0), Handler) as server,
):
    server.host = f"127.0.0.1:{server.server_port}"
    server.db = Path(tmp) / "test.db"
    worker = threading.Thread(target=server.serve_forever)
    worker.start()
    try:
        with sync_playwright() as pw:
            extension = Path("extension").resolve()
            b = pw.chromium.launch_persistent_context(
                str(Path(tmp) / "chrome"),
                channel="chromium",
                headless=True,
                args=[
                    f"--disable-extensions-except={extension}",
                    f"--load-extension={extension}",
                    "--disable-background-networking",
                ],
            )
            b.set_default_timeout(6000)
            b.route(
                "**/*",
                lambda r: (
                    r.continue_()
                    if r.request.url.startswith(
                        (
                            "http://" + server.host + "/",
                            "chrome-extension://",
                            "chrome://",
                        )
                    )
                    else r.abort()
                ),
            )
            p = b.pages[0]
            p.goto("chrome://extensions/")
            card = p.locator("extensions-item").filter(has_text="Расписание учителя")
            card.wait_for()
            extension_id = card.get_attribute("id")
            assert extension_id
            p.goto("http://" + server.host + "/")
            p.click("#connect")
            code = p.input_value("#bridgeCode")
            q = b.new_page()
            q.goto("chrome-extension://" + extension_id + "/popup.html")
            q.evaluate(
                """() => {document.querySelector('#editor').hidden=false;document.querySelector('#add').click()}"""
            )  # Synthetic editor input, no portal tab.
            for i, k in enumerate(
                ("date", "time", "group", "subject", "topic", "due"), 1
            ):
                q.locator("#rows input").nth(i).fill(lesson[k])
            q.locator("#rows input").first.check()
            q.fill("#pair", code)
            q.click("#transfer")
            q.wait_for_function(
                "document.querySelector('#status').textContent.includes('Передано уроков: 1')"
            )
            p.click("#inbox")
            p.locator("#incoming li").get_by_text(
                lesson["topic"], exact=False
            ).wait_for()
            assert "Уроков: 0" in p.inner_text("#list")
            p.click("#save")
            p.wait_for_selector("#list .entry")
            p.reload()
            p.wait_for_selector("#list .cap")
            p.click("#all")
            assert lesson["topic"] in p.inner_text("#list")
            b.close()
        print(
            "PASS: loaded extension -> loopback -> review -> SQLite, no portal connection"
        )
    finally:
        server.shutdown()
        worker.join()
