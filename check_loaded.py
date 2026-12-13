"""Offline Chromium integration; temporary copy pregrants only packaged optional origins."""

import tempfile, shutil, json
from pathlib import Path
from playwright.sync_api import sync_playwright
from check_auto import page, url

site = "https://schoolauto-omega.vercel.app/"
with tempfile.TemporaryDirectory() as tmp, sync_playwright() as pw:
    ext = Path(tmp) / "publisher"
    shutil.copytree("publisher", ext)
    mf = ext / "manifest.json"
    conf = json.loads(mf.read_text(encoding="utf8"))
    conf["host_permissions"] = conf.pop("optional_host_permissions")
    mf.write_text(json.dumps(conf), encoding="utf8")
    b = pw.chromium.launch_persistent_context(
        str(Path(tmp) / "profile"),
        channel="chromium",
        headless=True,
        args=[
            f"--disable-extensions-except={ext}",
            f"--load-extension={ext}",
            "--disable-background-networking",
            "--host-resolver-rules=MAP * ~NOTFOUND",
        ],
    )
    b.set_default_timeout(8500)

    def respond(r):
        u = r.request.url
        if u == site:
            r.fulfill(
                path="build/site/index.html", content_type="text/html; charset=utf-8"
            )
        elif u == url:
            r.fulfill(body=page, content_type="text/html; charset=utf-8")
        elif u.startswith("chrome-extension://"):
            r.continue_()
        else:
            r.abort()

    b.route("**/*", respond)
    t = b.pages[0]
    t.goto(site)
    t.wait_for_selector("#publisherReady")
    src = b.new_page()
    src.goto(url)
    t.bring_to_front()
    with b.expect_page() as tab:
        t.click("#sync")
    s = tab.value
    s.click("#scan")
    s.wait_for_selector("#rows input[type=checkbox]")
    s.check("#rows input[type=checkbox]")
    s.fill("#rows input[name=due]", "2031-02-17")
    s.click("#transfer")
    t.wait_for_selector("#modal[open]")
    assert t.evaluate("state.lessons.length") == 0
    t.click("#save")
    t.wait_for_selector("#testTitle")
    assert t.evaluate("state.lessons[0].group") == "7-А"
    src.close()
    t.fill("#testTitle", "Проверка")
    t.check("#groups input")
    with b.expect_page() as tab:
        t.click("#stageJobs")
    x = tab.value
    x.wait_for_selector("#loadPlan")
    # Chrome can dispatch a new tab's first request before Playwright attaches.
    # Delay that navigation in this harness until the offline route is active.
    x.evaluate(
        """()=>{const open=chrome.tabs.create.bind(chrome.tabs);chrome.tabs.create=async opts=>{const t=await open({...opts,url:'about:blank'});await new Promise(r=>setTimeout(r,700));await chrome.tabs.update(t.id,{url:opts.url});return t}}"""
    )
    x.fill("#school", "Тестовая школа")
    x.click("#loadPlan")
    x.wait_for_selector("#autoPrepare")
    x.click("#autoPrepare")
    x.wait_for_selector("#inspect:enabled", timeout=30000)
    assert x.is_visible("#agree"), x.inner_text("body")
    portal = next(t for t in b.pages if t.url == url)
    assert portal.evaluate("sends") == 0
    x.check("#agree")
    x.click("#send")
    x.wait_for_selector("#inspect:enabled", timeout=20000)
    assert portal.evaluate(
        "sends"
    ) == 1 and "Карточек с совпадающим текстом и сроком: 1" in x.inner_text(
        "#status"
    ), x.inner_text("body")
    print(
        "PASS: loaded extension, intercepted planner to portal, one teacher approval and one simulated issue"
    )
    b.close()
