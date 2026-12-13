from pathlib import Path
from playwright.sync_api import sync_playwright

with sync_playwright() as pw:
    browser = pw.chromium.launch(channel="chrome", headless=True)
    t = browser.new_page()
    t.set_default_timeout(4000)
    t.route(
        "**/*", lambda r: r.fulfill(path="publisher/" + r.request.url.split("/")[-1])
    )
    t.goto("https://offline.test/batch.html")
    t.evaluate("""()=>{
      const lessons=['7-А','7-Б'].map(group=>({date:'2031-02-10',time:'10:00',due:'2031-02-17',subject:'Физика',topic:'Трение',group,test:'Проверка'}));
      window.sent=[];window.current=9;window.fail=true;
      chrome.permissions={request:async()=>true};
      chrome.tabs={getCurrent:async()=>({id:9}),update:async id=>window.current=id,query:async q=>q.active?[{id:current,url:'https://authedu.mosreg.ru/teacher/account/schedule/'}]:[{id:1,url:'https://schoolauto-omega.vercel.app/'},...[2,3].map(id=>({id,url:'https://authedu.mosreg.ru/teacher/account/schedule/'}))]};
      chrome.scripting={executeScript:async ({target,args})=>{
       const id=target.tabId;let result=JSON.stringify(lessons);
       if(id!==1){const [j,action]=args;result=j.group!==lessons[id-2].group?'wrong':action==='previewBatch'?{slot:'2',start:'09:00'}:action==='check'?(fail&&id===3?'changed':'ready'):(sent.push(j.group),'verified')}
       return [{documentId:'doc'+id,result}];}};
    }""")
    t.evaluate("""()=>{
      const query=chrome.tabs.query,exec=chrome.scripting.executeScript;
      window.created=[];window.drafts=[];window.fail=false;
      chrome.tabs.query=async q=>q.active?query(q):(await query(q)).filter(t=>t.id===1||created.includes(t.id));
      chrome.tabs.create=async()=>{const id=2+created.length;created.push(id);return {id}};
      chrome.tabs.get=async id=>({id,status:'complete',url:'https://authedu.mosreg.ru/teacher/account/schedule/'});
      chrome.scripting.executeScript=async opts=>{if(opts.func.name==='prepareLesson'){drafts.push(opts.args[0].group);return [{documentId:'doc'+opts.target.tabId,result:'prepared'}]};return exec(opts)};
    }""")
    t.fill("#school", "Школа")
    t.click("#loadPlan")
    t.wait_for_selector("#autoPrepare")
    assert not t.evaluate("created")
    t.click("#autoPrepare")
    t.wait_for_selector("#inspect:enabled", timeout=12000)
    assert t.is_visible("#agree"), t.inner_text("body")
    assert t.evaluate("drafts") == ["7-А", "7-Б"] and not t.evaluate("sent")
    t.check("#agree")
    t.click("#send")
    t.wait_for_selector("#inspect:enabled")
    assert t.evaluate("sent") == ["7-А", "7-Б"]
    print("PASS: load without changes, 2 drafts, confirmation, 2 sends in simulation")
    browser.close()
