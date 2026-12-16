"""
Smoke test for the standalone build, using synthetic entries only.

Run from the repo root:
    python3 -m http.server 8777 --directory standalone &
    python3 tests/smoke_standalone.py
Needs: pip install playwright && playwright install chromium
"""
import asyncio, json, os, sys, tempfile, struct, zlib
from playwright.async_api import async_playwright

URL = os.environ.get("SIS_URL", "http://localhost:8777/index.html")
CHROME = os.environ.get("CHROME_PATH")  # optional: use an installed Chrome

def tiny_png(path, w=110, h=170):
    raw = b"".join(b"\x00" + bytes([40, 90, 160]) * w for _ in range(h))
    def chunk(t, d): return struct.pack(">I", len(d)) + t + d + struct.pack(">I", zlib.crc32(t + d) & 0xffffffff)
    open(path, "wb").write(b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", struct.pack(">IIBBBBB", w, h, 8, 2, 0, 0, 0))
                           + chunk(b"IDAT", zlib.compress(raw)) + chunk(b"IEND", b""))

HDR = "()=>['sShows','sViews','sRated','sFav'].map(i=>document.getElementById(i).textContent.trim())"
results = {}
def check(name, ok, detail=""):
    results[name] = bool(ok); print(("PASS " if ok else "FAIL ") + name + ("  " + str(detail) if detail else ""))

async def main():
    img = os.path.join(tempfile.mkdtemp(), "cover.png"); tiny_png(img)
    async with async_playwright() as p:
        b = await p.chromium.launch(**({"executable_path": CHROME} if CHROME else {}))
        ctx = await b.new_context(viewport={"width": 390, "height": 844})
        pg = await ctx.new_page()
        await pg.route("**fonts.g**", lambda r: r.abort())
        await pg.goto(URL); await pg.wait_for_timeout(500)
        check("starts empty with real zeros", await pg.evaluate(HDR) == ["0", "0", "0", "0"], await pg.evaluate(HDR))
        check("empty message shown", "No shows yet" in await pg.inner_text("#empty"))
        # log a synthetic show
        await pg.click("#logBtn"); await pg.fill("#lTitle", "Synthetic Show A"); await pg.fill("#lVenue", "Test Theater")
        await pg.click("#logForm button"); await pg.wait_for_timeout(300)
        await pg.click("[data-rate='4']"); await pg.wait_for_timeout(150)
        await pg.select_option("#eY", "2024"); await pg.wait_for_timeout(100); await pg.select_option("#eS", "fall")
        await pg.fill("#eReview", "Synthetic review text."); await pg.click("#reviewForm button"); await pg.wait_for_timeout(150)
        await pg.set_input_files("#coverFile", img); await pg.wait_for_timeout(800)
        await pg.keyboard.press("Escape"); await pg.wait_for_timeout(200)
        check("totals after logging", await pg.evaluate(HDR) == ["1", "1", "1", "0"], await pg.evaluate(HDR))
        src = await pg.evaluate("()=>{const i=document.querySelector('#grid img.fit');return i?i.src:''}")
        check("cover stored and shown from this browser", src.startswith("blob:"), src[:20])
        # upcoming, then "I saw it"
        await pg.evaluate("()=>{location.hash='#upcoming'}"); await pg.wait_for_timeout(200)
        check("upcoming starts empty", "Nothing here yet" in await pg.inner_text("#upList"))
        await pg.fill("#uTitle", "Synthetic Show B"); await pg.click("#upForm .btn"); await pg.wait_for_timeout(300)
        check("upcoming entry added", "Synthetic Show B" in await pg.inner_text("#upList"))
        # reload: everything persists
        await pg.reload(); await pg.wait_for_timeout(600)
        check("diary persists after reload", await pg.evaluate(HDR) == ["1", "1", "1", "0"], await pg.evaluate(HDR))
        d = await pg.evaluate("()=>JSON.parse(localStorage.getItem('sis-local:v1:shows'))")
        s = list(d.values())[0]
        check("rating, season, review saved", s.get("rating") == 4 and s.get("date") == "2024" and s.get("season") == "fall" and s.get("review") == "Synthetic review text.", {k: s.get(k) for k in ("rating", "date", "season", "review")})
        src = await pg.evaluate("()=>{const i=document.querySelector('#grid img.fit');return i?i.src:''}")
        check("cover persists after reload", src.startswith("blob:"))
        await pg.evaluate("()=>{location.hash='#upcoming'}"); await pg.wait_for_timeout(250)
        await pg.click("[data-up=seen]"); await pg.wait_for_timeout(400); await pg.keyboard.press("Escape"); await pg.wait_for_timeout(150)
        check("'I saw it' moves to diary", await pg.evaluate(HDR) == ["2", "2", "1", "0"], await pg.evaluate(HDR))
        keys = await pg.evaluate("()=>Object.keys(localStorage)")
        ui_keys = {"showsUI", "rateIdx", "dateIdx"}  # the page's own view settings (sort, filter, progress)
        check("diary data only under sis-local: keys", all(k.startswith("sis-local:") or k in ui_keys for k in keys), keys)
        # a separate browser profile starts empty (isolated storage)
        ctx2 = await b.new_context(); pg2 = await ctx2.new_page(); await pg2.route("**fonts.g**", lambda r: r.abort())
        await pg2.goto(URL); await pg2.wait_for_timeout(500)
        check("separate browser profile is isolated", await pg2.evaluate(HDR) == ["0", "0", "0", "0"])
        # storage blocked -> clear error state, no fake zeros
        ctx3 = await b.new_context(); pg3 = await ctx3.new_page(); await pg3.route("**fonts.g**", lambda r: r.abort())
        await pg3.add_init_script("Storage.prototype.setItem=function(){throw new Error('blocked')}")
        await pg3.goto(URL); await pg3.wait_for_timeout(500)
        check("blocked storage shows error, not zeros", await pg3.evaluate(HDR) == ["—"] * 4 and "could not be loaded" in await pg3.inner_text("#empty"))
        # narrow layout sanity
        cols = await pg.evaluate("()=>{location.hash='#diary';return getComputedStyle(document.getElementById('grid')).gridTemplateColumns.split(' ').length}")
        check("2 columns at 390px", cols == 2, cols)
        check("no sideways scroll at 390px", await pg.evaluate("()=>document.documentElement.scrollWidth<=innerWidth"))
        await b.close()
    print(json.dumps({"passed": sum(results.values()), "total": len(results)}))
    sys.exit(0 if all(results.values()) else 1)

asyncio.run(main())
