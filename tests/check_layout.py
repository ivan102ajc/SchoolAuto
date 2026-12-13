import sys
from pathlib import Path
from playwright.sync_api import sync_playwright

with sync_playwright() as pw:
    browser = pw.chromium.launch(channel="chrome", headless=True)
    t = browser.new_page()
    t.set_default_timeout(5000)
    errors = []
    t.on("pageerror", lambda e: errors.append(str(e)))
    posts = []
    t.on("request", lambda r: posts.append(r.url) if r.method != "GET" else None)
    if len(sys.argv) == 1:
        t.route(
            "https://web.test/",
            lambda r: r.fulfill(
                path="build/site/index.html"
                if Path("build/site/index.html").exists()
                else "index.html",
                content_type="text/html",
            ),
        )
    response = t.goto(
        sys.argv[1] if len(sys.argv) > 1 else "https://web.test/", timeout=25000
    )
    assert response and response.status == 200
    assert not posts, posts
    t.wait_for_function("!!state")
    assert t.locator("#assign").is_visible()
    t.click("#plannedMode")
    for group in ["7-А", "7-Б", "7-В"]:
        t.click("#addClass")
        for name, value in dict(group=group, subject="Физика", topic="Трение").items():
            t.fill("#fields [name=" + name + "]", value)
        t.click("#save")
        t.wait_for_selector("#modal", state="hidden")
    t.reload()
    t.click("#plannedMode")
    t.wait_for_selector("#testTitle")
    t.fill("#testTitle", "Проверка")
    t.click("#selectAll")
    assert t.locator("#groups input:checked").count() == 3
    t.click("#selectAll")
    assert not t.locator("#groups input:checked").count()
    for i in [0, 2]:
        t.locator("#groups input").nth(i).check()
    assert (
        t.evaluate(
            "new Set([...document.querySelectorAll('#groups .row')].map(e=>getComputedStyle(e).backgroundColor)).size"
        )
        == 2
    )
    for width in [1220, 390]:
        t.set_viewport_size(dict(width=width, height=820))
        t.screenshot(path="build/school-layout-" + str(width) + ".png", full_page=True)
        assert t.evaluate("document.documentElement.scrollWidth <= innerWidth"), width
    t.click("#lessons")
    assert t.is_visible("#prepareWeek")
    t.click("#compose")
    assert t.is_visible("#testTitle")
    t.click("#items")
    assert t.is_visible("#new")
    t.click("#compose")
    assert t.is_visible("#testTitle")
    assert not errors, errors
    print("Layout, planner navigation OK")
    browser.close()