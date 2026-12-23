"""
Smoke test for the public site, using synthetic entries and the local
Firebase emulators only. Start it with tests/run_smoke.sh.

Checks the visitor (read-only) view, the owner's editing, that the rules
refuse writes from visitors and other accounts, the stats, and that no view
scrolls sideways on phone sizes. Set SHOTS=<folder> to keep screenshots.
"""
import asyncio, hashlib, re, json, os, sys, tempfile, struct, zlib, urllib.request
from playwright.async_api import async_playwright

URL = os.environ.get("SIS_URL", "http://localhost:8777/index.html?emulator")
CHROME = os.environ.get("CHROME_PATH")
SHOTS = os.environ.get("SHOTS")
AUTH = "http://127.0.0.1:9099"
PROJECT = "shows-ive-seen"

def tiny_png(path, w=110, h=170):
    raw = b"".join(b"\x00" + bytes([40, 90, 160]) * w for _ in range(h))
    def chunk(t, d): return struct.pack(">I", len(d)) + t + d + struct.pack(">I", zlib.crc32(t + d) & 0xffffffff)
    open(path, "wb").write(b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", struct.pack(">IIBBBBB", w, h, 8, 2, 0, 0, 0))
                           + chunk(b"IDAT", zlib.compress(raw)) + chunk(b"IEND", b""))

def make_user(uid, email):
    req = urllib.request.Request(f"{AUTH}/identitytoolkit.googleapis.com/v1/projects/{PROJECT}/accounts",
        data=json.dumps({"localId": uid, "email": email, "password": "test-pass-123", "emailVerified": True}).encode(),
        headers={"Content-Type": "application/json", "Authorization": "Bearer owner"})
    urllib.request.urlopen(req).read()

VIS = "(s)=>{const e=document.querySelector(s);return !!e&&e.getClientRects().length>0&&getComputedStyle(e).visibility!=='hidden'}"
SIGNIN = "async(e)=>{await firebase.auth().signInWithEmailAndPassword(e,'test-pass-123')}"
DOCS = "async()=>(await firebase.firestore().collection('shows').get()).docs.map(d=>d.data())"
results = {}
def check(name, ok, detail=""):
    results[name] = bool(ok); print(("PASS " if ok else "FAIL ") + name + ("  " + str(detail) if detail != "" else ""))

errors = []
async def page(b, w=390, h=844):
    ctx = await b.new_context(viewport={"width": w, "height": h}, has_touch=w < 900, is_mobile=w < 900)
    pg = await ctx.new_page()
    pg.on("pageerror", lambda e: errors.append(str(e)))
    if not SHOTS: await pg.route("**fonts.g**", lambda r: r.abort())
    # the test owner, matching the rules run_smoke.sh gives the emulator
    async def cfg(route):
        body = re.sub(r"ownerEmailSha256: '[0-9a-f]+'", "ownerEmailSha256: '%s'" % hashlib.sha256(b"owner@example.test").hexdigest(),
                      (await (await route.fetch()).text()))
        await route.fulfill(body=body, content_type="application/javascript")
    await pg.route("**/firebase-config.js", cfg)
    return pg

async def opened(pg):
    await pg.wait_for_selector("#curtain", state="detached", timeout=15000)

async def go(pg, view):
    await pg.evaluate("v=>{location.hash=v}", view); await pg.wait_for_timeout(900)

async def shot(pg, name):
    if SHOTS: await pg.screenshot(path=os.path.join(SHOTS, name + ".jpg"), type="jpeg", quality=82)

async def totals(pg):
    await go(pg, "stats")
    return await pg.evaluate("()=>['sShows','sViews','sTitles','sRated','sFav'].map(i=>document.getElementById(i).textContent.trim())")

async def main():
    make_user("test-owner", "owner@example.test"); make_user("someone-else", "other@example.test")
    img = os.path.join(tempfile.mkdtemp(), "cover.png"); tiny_png(img)
    async with async_playwright() as p:
        b = await p.chromium.launch(**({"executable_path": CHROME} if CHROME else {}))
        # ---- visitor, empty diary ----
        v = await page(b); await v.goto(URL); await opened(v)
        check("visitor: empty diary says so", "No shows yet" in await v.inner_text("#bill"))
        check("visitor: no Log a show or Upcoming", not await v.evaluate(VIS, "#add") and not await v.evaluate(VIS, "#dock .owner"))
        check("visitor: starts with real zeros", await totals(v) == ["0"] * 5, await totals(v))
        check("visitor: sign-in link shown", "Owner sign-in" in await v.inner_text("#auth"))
        # ---- owner ----
        o = await page(b); await o.goto(URL); await opened(o)
        await o.evaluate(SIGNIN, "owner@example.test"); await o.wait_for_selector("html:not(.ro)"); await o.wait_for_timeout(1500); await opened(o)
        check("owner: edit controls shown", await o.evaluate(VIS, "#add") and await o.evaluate(VIS, "#dock .owner"))
        await o.click("#add"); await o.fill("#nT", "Synthetic Show A"); await o.fill("#nV", "Test Theater")
        await o.select_option("#nY", "2024"); await o.select_option("#nS", "fall"); await o.set_input_files("#nP", img)
        await o.locator("#tk .stars").focus()
        for _ in range(6): await o.keyboard.press("ArrowRight")   # up to 4 stars
        await o.wait_for_timeout(300); await shot(o, "ticket"); await o.click("#go"); await o.wait_for_timeout(2200)
        d = await o.evaluate(DOCS)
        check("owner: logged show is saved", len(d) == 1 and {k: d[0][k] for k in ("title", "venue", "rating", "date", "season", "count", "n")}
              == {"title": "Synthetic Show A", "venue": "Test Theater", "rating": 4, "date": "2024", "season": "fall", "count": 1, "n": 1}, d)
        src = await o.evaluate("()=>document.querySelector('.p img')?.src||''")
        check("owner: uploaded cover shown", src.startswith("data:image/"), src[:20])
        await shot(o, "owner-stage")
        await o.locator("#rail button").first.click(); await o.wait_for_timeout(900)
        await o.fill("#eReview", "Synthetic review text."); await o.click("#fav"); await o.click("#more"); await o.wait_for_timeout(700)
        await o.select_option("#eS", "winter"); await o.wait_for_timeout(500)
        s = await o.locator("#info .stars").bounding_box(); await o.mouse.click(s["x"] + s["width"] * .88, s["y"] + s["height"] / 2); await o.wait_for_timeout(500)
        d = (await o.evaluate(DOCS))[0]
        check("owner: edits are saved", (d["review"], d["fav"], d["count"], d["season"], d["rating"]) == ("Synthetic review text.", True, 2, "winter", 4.5), d)
        await o.click("#toast button"); await o.wait_for_timeout(500)
        check("owner: undo puts the rating back", (await o.evaluate(DOCS))[0]["rating"] == 4)
        await shot(o, "owner-show"); await o.click("#more2 summary"); await o.fill("#eVenue", "Test Theater (Cast 2)"); await o.click("#editForm button"); await o.wait_for_timeout(700)
        check("owner: details are saved", (await o.evaluate(DOCS))[0]["venue"] == "Test Theater (Cast 2)")
        # ---- upcoming ----
        await go(o, "upcoming"); await o.fill("#uTitle", "Synthetic Show B"); await o.fill("#uDate", "2024-01-05"); await o.click("#upForm button"); await o.wait_for_timeout(600)
        check("owner: upcoming entry added", "Synthetic Show B" in await o.inner_text("#upList"))
        await shot(o, "upcoming"); await o.click("[data-a=seen]"); await o.wait_for_timeout(1500)
        check("owner: I saw it moves it to the diary", await o.inner_text("#info h2") == "Synthetic Show B" and len(await o.evaluate(DOCS)) == 2)
        await go(o, "upcoming"); check("owner: upcoming is empty again", "Nothing here yet" in await o.inner_text("#upList"))
        await o.reload(); await opened(o)
        t = await totals(o); check("owner: diary persists after reload", t == ["2", "3", "2", "1", "1"], t)
        # ---- visitor sees it live, read-only ----
        t = await totals(v); check("visitor: sees the new shows live", t == ["2", "3", "2", "1", "1"], t)
        await go(v, "wall"); check("visitor: sees the cover", (await v.evaluate("()=>document.querySelector('.p img')?.src||''")).startswith("data:image/"))
        await v.locator(".p[aria-label^='Synthetic Show A']").click(); await v.wait_for_timeout(900)
        info = await v.inner_text("#info")
        check("visitor: read-only details", all(x in info for x in ("Great", "Synthetic review text.", "Winter 2024", "Seen 2 times", "Favorite"))
              and await v.evaluate("()=>!document.querySelector('#info textarea,#info select,#info input,#info [role=slider],#del')"), info[:160])
        await go(v, "upcoming"); check("visitor: Upcoming is not reachable", await v.evaluate("()=>document.body.dataset.v") == "stage")
        # ---- delete ----
        await go(o, "wall"); await o.locator(".p[aria-label^='Synthetic Show B']").click(); await o.wait_for_timeout(900)
        await o.click("#more2 summary"); await o.click("#del"); await o.click("#del"); await o.wait_for_timeout(1000)
        check("owner: delete works and leaves the page", len(await o.evaluate(DOCS)) == 1 and await o.evaluate("()=>document.body.dataset.v") == "wall")
        # ---- the rules, not just the page, stop other people ----
        denied = await v.evaluate("""async()=>{const out={};
          try{await firebase.firestore().collection('shows').doc('x').set({title:'nope'});out.write='allowed'}catch(e){out.write=e.code}
          try{await firebase.firestore().collection('upcoming').get();out.upRead='allowed'}catch(e){out.upRead=e.code}
          return out}""")
        check("rules: visitor cannot write or read Upcoming", denied == {"write": "permission-denied", "upRead": "permission-denied"}, denied)
        x = await page(b); await x.goto(URL); await opened(x)
        await x.evaluate(SIGNIN, "other@example.test"); await x.wait_for_timeout(1200); await go(x, "wall")
        check("other account: stays read-only", not await x.evaluate(VIS, "#add") and "can’t edit" in await x.inner_text("#auth"))
        w = await x.evaluate("async()=>{try{await firebase.firestore().collection('shows').doc('x').set({title:'nope'});return 'allowed'}catch(e){return e.code}}")
        check("rules: other account cannot write", w == "permission-denied", w)
        # ---- a fuller diary: layout, search, filters, swiping ----
        await o.evaluate("""async()=>{const c=firebase.firestore().collection('shows');for(let i=0;i<40;i++)await c.doc('seed'+i).set({title:['Alpha','Beta Jr','Beta','A Very Long Synthetic Title For Wrapping','Gamma'][i%5]+(i>19?' '+i:''),venue:'House '+(i%9),n:i+10,count:1+(i%4===0),rating:[0,1,2,2.5,3,3.5,4,4.5,5][i%9],fav:i%7===0,cover:'',review:'',date:i%3?String(2019+i%7):'',season:'',dateNote:''})}""")
        await go(v, "wall"); check("visitor: wall shows all 41", await v.evaluate("()=>[...document.querySelectorAll('.p')].filter(p=>p.style.visibility!=='hidden').length") == 41)
        await v.select_option("#fSel", "fav"); await v.wait_for_timeout(900)
        check("filter: favorites", "Favorites: 7 of 41" in await v.inner_text("#hl"), await v.inner_text("#hl")); await v.select_option("#fSel", "all")
        await v.click("#findBtn"); await v.fill("#q", "house 3"); await v.wait_for_timeout(900)
        check("search finds a theater", "for “house 3”" in await v.inner_text("#hl"), await v.inner_text("#hl")); await v.keyboard.press("Escape")
        for w, h in ((320, 568), (390, 844), (844, 390), (1280, 800)):
            z = await page(b, w, h); await z.goto(URL); await opened(z); wide = []
            for view in ("stage", "wall", "stats", "stars", "years", "theaters", "show-seed3"):
                await go(z, view)
                if await z.evaluate("()=>document.documentElement.scrollWidth>innerWidth"): wide.append(view)
            check(f"no sideways scroll at {w}x{h}", not wide, wide or "")
            if w == 390:
                await go(z, "stage"); a = await z.input_value("#scrub"); cdp = await z.context.new_cdp_session(z)
                back = await z.evaluate("()=>+scrub.value>5")
                xs = range(80, 320, 10) if back else range(320, 80, -10)
                for i, px in enumerate(xs):
                    await cdp.send("Input.dispatchTouchEvent", {"type": "touchMove" if i else "touchStart", "touchPoints": [{"x": px, "y": 300}]}); await z.wait_for_timeout(12)
                await cdp.send("Input.dispatchTouchEvent", {"type": "touchEnd", "touchPoints": []})
                await z.wait_for_timeout(900); check("a finger swipe moves the stage", a != await z.input_value("#scrub"), (a, await z.input_value("#scrub")))
        await o.set_viewport_size({"width": 320, "height": 568}); wide = []
        for view in ("stage", "wall", "stats", "upcoming", "show-seed3"):
            await go(o, view); await shot(o, "owner320-" + view)
            if await o.evaluate("()=>document.documentElement.scrollWidth>innerWidth"): wide.append(view)
        await o.evaluate("()=>document.getElementById('add').click()"); await o.wait_for_timeout(500); await shot(o, "owner320-ticket")
        check("owner: no sideways scroll at 320", not wide, wide or "")
        check("no script errors", not errors, errors or "")
        await b.close()
    print(json.dumps({"passed": sum(results.values()), "total": len(results)}))
    sys.exit(0 if all(results.values()) else 1)

asyncio.run(main())
