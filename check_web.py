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
    t.click("#demo")
    t.click("#prepareWeek")
    t.wait_for_selector("#weekly[open]")
    print(t.inner_text("#weekInfo"))
    t.reload()
    t.wait_for_function("!!state")
    assert t.evaluate("state.lessons.length") == 0
    t.evaluate("async()=>{const d=sample();d.rev=state.rev;await commit(d)}")
    t.reload()
    t.wait_for_function("state?.lessons.length>0")
    assert t.evaluate("state.plans.some(p=>p.text)")
    assert (
        t.evaluate(
            "async()=> (await api('csv',{text:'date;time;group;subject;topic;due\\n2031-02-01;09:00;7А;История;Лекция;2031-02-02'}))[0].topic"
        )
        == "Лекция"
    )
    assert not errors and not posts, (errors, posts)
    print("OK: demo, week, persistence, matching, CSV, no POST")
    browser.close()
