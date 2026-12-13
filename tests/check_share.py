"""Exercise the site as an unconnected teacher and a fresh student."""

import sys
from playwright.sync_api import sync_playwright
from pathlib import Path

with sync_playwright() as pw:
    browser = pw.chromium.launch(channel="chrome", headless=True)
    t = browser.new_page()
    t.set_default_timeout(5000)
    errors = []
    requests = []
    site = sys.argv[1] if len(sys.argv) > 1 else "https://web.test/"

    def setup(page):
        page.on("pageerror", lambda e: errors.append(str(e)))
        page.on("request", lambda r: requests.append((r.method, r.url)))
        if len(sys.argv) == 1:
            page.route(
                "**/*",
                lambda r: r.fulfill(
                    path="build/site/"
                    + ("task.html" if "/task.html" in r.request.url else "index.html"),
                    content_type="text/html; charset=utf-8",
                ),
            )

    setup(t)
    t.goto(site)
    t.wait_for_function("!!state")
    assert t.is_visible("#quick")
    assert not t.locator('a[href$=".zip"]').count() and not t.is_visible("#sync")
    t.fill("#quickSubject", "Литература")
    t.fill("#quickGroups", "7-А, 7-Б")
    t.fill("#quickWork", "Прочитайте «Капитанскую дочку».\nЧто значит честь?")
    t.fill("#quickDue", "2031-02-17")
    t.fill("#quickUrl", "https://example.org/read")
    t.click("#makeLinks")
    links = t.locator("#outbox a")
    assert links.count() == 2
    link = links.first.get_attribute("href")
    assert link and link.startswith(site + "task.html#")
    t.evaluate(
        "Object.defineProperty(navigator,'clipboard',{value:{writeText:async value=>window.copied=value}})"
    )
    t.locator("#outbox button").first.click()
    assert t.evaluate("window.copied") == link
    t.reload()
    t.wait_for_selector("#recent button")
    t.click("#recent button")
    assert t.locator("#outbox a").first.get_attribute("href") == link
    for width in [390, 1200]:
        t.set_viewport_size(dict(width=width, height=870))
        assert t.evaluate("document.documentElement.scrollWidth<=innerWidth")
        t.screenshot(path="build/quick-" + str(width) + ".png", full_page=True)
    s = browser.new_page()
    setup(s)
    s.goto(link)
    text = s.inner_text("body")
    assert (
        "7-А" in text
        and "7-Б" not in text
        and "Что значит честь?" in text
        and "17.02.2031" in text
        and "Литература" in text
    ), text
    assert s.locator("#material").get_attribute("href") == "https://example.org/read"
    assert not errors and all(
        method == "GET" and url.split("#")[0] in (site, site + "task.html")
        for method, url in requests
    ), (errors, requests)
    t.fill("#quickWork", "Новое")
    assert not t.locator("#outbox a").count()
    t.fill("#quickUrl", "javascript:alert(1)")
    t.click("#makeLinks")
    assert not t.locator("#outbox a").count()
    t.fill("#quickUrl", "https://www.gosuslugi.ru/example?orderExtId=synthetic")
    t.click("#makeLinks")
    assert not t.locator("#outbox a").count()
    print(
        "PASS: no install, two classes, saved links, student view isolated, no POST, mobile and desktop"
    )
    browser.close()
