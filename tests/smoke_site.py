"""
Smoke test for the public site, using synthetic entries and the local
Firebase emulators only. Start it with tests/run_smoke.sh.

Checks the visitor (read-only) view, the owner's editing, that the rules
refuse writes from visitors and other accounts, and the narrow layout.
"""
import asyncio, hashlib, re, json, os, sys, tempfile, struct, zlib, urllib.request
from playwright.async_api import async_playwright

URL = os.environ.get("SIS_URL", "http://localhost:8777/index.html?emulator")
CHROME = os.environ.get("CHROME_PATH")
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

HDR = "()=>['sShows','sViews','sRated','sFav'].map(i=>document.getElementById(i).textContent.trim())"
VIS = "(s)=>{const e=document.querySelector(s);return !!e&&getComputedStyle(e).display!=='none'&&!e.hidden}"
SIGNIN = "async(e)=>{await firebase.auth().signInWithEmailAndPassword(e,'test-pass-123')}"
results = {}
def check(name, ok, detail=""):
    results[name] = bool(ok); print(("PASS " if ok else "FAIL ") + name + ("  " + str(detail) if detail else ""))

async def page(b):
    ctx = await b.new_context(viewport={"width": 390, "height": 844})
    pg = await ctx.new_page()
    await pg.route("**fonts.g**", lambda r: r.abort())
    # the test owner, matching the rules run_smoke.sh gives the emulator
    async def cfg(route):
        body = re.sub(r"ownerEmailSha256: '[0-9a-f]+'", "ownerEmailSha256: '%s'" % hashlib.sha256(b"owner@example.test").hexdigest(),
                      (await (await route.fetch()).text()))
        await route.fulfill(body=body, content_type="application/javascript")
    await pg.route("**/firebase-config.js", cfg)
    return pg

async def main():
    make_user("test-owner", "owner@example.test"); make_user("someone-else", "other@example.test")
    img = os.path.join(tempfile.mkdtemp(), "cover.png"); tiny_png(img)
    async with async_playwright() as p:
        b = await p.chromium.launch(**({"executable_path": CHROME} if CHROME else {}))
        # ---- visitor ----
        v = await page(b); await v.goto(URL); await v.wait_for_timeout(1500)
        check("visitor: starts empty with real zeros", await v.evaluate(HDR) == ["0", "0", "0", "0"], await v.evaluate(HDR))
        check("visitor: no Log a show button", not await v.evaluate(VIS, "#logBtn"))
        check("visitor: no Rate all or Upcoming tabs", not await v.evaluate(VIS, "#tRate") and not await v.evaluate(VIS, "#tUp"))
        check("visitor: sign-in link shown", "Owner sign-in" in await v.inner_text(".sis-auth"))
        # ---- owner ----
        o = await page(b); await o.goto(URL); await o.wait_for_timeout(1000)
        await o.evaluate(SIGNIN, "owner@example.test"); await o.wait_for_timeout(2500)  # page reloads into edit mode
        check("owner: edit controls shown", await o.evaluate(VIS, "#logBtn") and await o.evaluate(VIS, "#tRate"))
        await o.click("#logBtn"); await o.fill("#lTitle", "Synthetic Show A"); await o.fill("#lVenue", "Test Theater")
        await o.click("#logForm button"); await o.wait_for_timeout(500)
        await o.click("[data-rate='4']"); await o.wait_for_timeout(300)
        await o.select_option("#eY", "2024"); await o.wait_for_timeout(200); await o.select_option("#eS", "fall")
        await o.fill("#eReview", "Synthetic review text."); await o.click("#reviewForm button"); await o.wait_for_timeout(300)
        await o.set_input_files("#coverFile", img); await o.wait_for_timeout(1500)
        await o.keyboard.press("Escape"); await o.wait_for_timeout(300)
        check("owner: totals after logging", await o.evaluate(HDR) == ["1", "1", "1", "0"], await o.evaluate(HDR))
        src = await o.evaluate("()=>{const i=document.querySelector('#grid img.fit');return i?i.src:''}")
        check("owner: uploaded cover shown", src.startswith("data:image/"), src[:20])
        await o.evaluate("()=>{location.hash='#upcoming'}"); await o.wait_for_timeout(300)
        await o.fill("#uTitle", "Synthetic Show B"); await o.click("#upForm .btn"); await o.wait_for_timeout(600)
        check("owner: upcoming entry added", "Synthetic Show B" in await o.inner_text("#upList"))
        await o.reload(); await o.wait_for_timeout(2500)
        check("owner: diary persists after reload", await o.evaluate(HDR) == ["1", "1", "1", "0"], await o.evaluate(HDR))
        # ---- visitor sees it live, read-only ----
        await v.wait_for_timeout(500)
        check("visitor: sees the new show live", await v.evaluate(HDR) == ["1", "1", "1", "0"], await v.evaluate(HDR))
        vsrc = await v.evaluate("()=>{const i=document.querySelector('#grid img.fit');return i?i.src:''}")
        check("visitor: sees the cover", vsrc.startswith("data:image/"), vsrc[:20])
        await v.click("#grid [data-id]"); await v.wait_for_timeout(300)
        sheet = await v.inner_text("#sheet")
        check("visitor: read-only details", "Great" in sheet and "Synthetic review text." in sheet and "Fall 2024" in sheet
              and await v.evaluate("()=>!document.querySelector('#sheet textarea,#sheet [data-rate],#sheet [data-a=del]')"), sheet[:120])
        await v.keyboard.press("Escape")
        # ---- the rules, not just the page, stop other people ----
        denied = await v.evaluate("""async()=>{const out={};
          try{await firebase.firestore().collection('shows').doc('x').set({title:'nope'});out.write='allowed'}catch(e){out.write=e.code}
          try{await firebase.firestore().collection('upcoming').get();out.upRead='allowed'}catch(e){out.upRead=e.code}
          return out}""")
        check("rules: visitor cannot write or read Want to see", denied == {"write": "permission-denied", "upRead": "permission-denied"}, denied)
        x = await page(b); await x.goto(URL); await x.wait_for_timeout(1000)
        await x.evaluate(SIGNIN, "other@example.test"); await x.wait_for_timeout(1500)
        check("other account: stays read-only", not await x.evaluate(VIS, "#logBtn") and "can’t edit" in await x.inner_text(".sis-auth"))
        w = await x.evaluate("async()=>{try{await firebase.firestore().collection('shows').doc('x').set({title:'nope'});return 'allowed'}catch(e){return e.code}}")
        check("rules: other account cannot write", w == "permission-denied", w)
        # ---- layout ----
        cols = await v.evaluate("()=>getComputedStyle(document.getElementById('grid')).gridTemplateColumns.split(' ').length")
        check("2 columns at 390px", cols == 2, cols)
        check("no sideways scroll at 390px", await v.evaluate("()=>document.documentElement.scrollWidth<=innerWidth"))
        await b.close()
    print(json.dumps({"passed": sum(results.values()), "total": len(results)}))
    sys.exit(0 if all(results.values()) else 1)

asyncio.run(main())
