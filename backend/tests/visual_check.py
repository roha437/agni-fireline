"""Headless Edge visual regression run on the built app using isolated loopback sockets."""
import base64
import json
import socket
import subprocess
import tempfile
import threading
import time
import urllib.request
from pathlib import Path
import uvicorn
from websockets.sync.client import connect
from fastapi.responses import HTMLResponse
from fastapi.staticfiles import StaticFiles
from backend.agni_api import app
from backend.data.schemas import ROOT
from .browser_smoke import SCRIPT

dist = ROOT/"frontend/dist"
folder = ROOT/"reports/final-demo"


def check(browser):
    sequence = 0

    def call(method, **params):
        nonlocal sequence
        sequence += 1
        browser.send(json.dumps(dict(id=sequence,method=method,params=params)))
        while True:
            msg=json.loads(browser.recv(timeout=15))
            if msg.get("id")==sequence:
                return msg["result"]

    def js(expression):
        response=call("Runtime.evaluate",expression=expression,awaitPromise=True,returnByValue=True)
        assert "exceptionDetails" not in response, response
        return response["result"].get("value")

    def shot(name):
        time.sleep(.55)
        image=call("Page.captureScreenshot",format="png",captureBeyondViewport=False)
        (folder/(name+".png")).write_bytes(base64.b64decode(image["data"]))
        print(name,js("[innerWidth,innerHeight,document.body.scrollHeight,document.querySelector('canvas')?.getBoundingClientRect().height]"))

    def size(w,h):
        call("Emulation.setDeviceMetricsOverride",width=w,height=h,deviceScaleFactor=1,mobile=False)
        time.sleep(.5)

    def click(text):
        js("click("+json.dumps(text)+")")

    for _ in range(120):
        if js("typeof until==='function'"):
            break
        time.sleep(.1)
    size(1536,864)
    js("until(()=>document.querySelector('canvas')!==null,'Mission')")
    shot("mission-control")
    click("Predictive Intelligence")
    click("Full screen")
    shot("dashboard")
    click("Run forecast")
    click("Cancel forecast")
    assert js("document.body.innerText.includes('Forecast cancelled')")
    click("Run forecast")
    js("until(()=>document.querySelector('[data-forecast]')!==null,'Ensemble')")
    for minutes in [10,30,60]:
        click(f"+{minutes} min")
        assert js("document.querySelector('[data-forecast]').dataset.forecast")==str(minutes)
        shot(f"forecast-{minutes}")
    def layer(value):
        js("""(()=>{const s=document.querySelector('select[aria-label="Forecast layer"]');
        s.value="""+json.dumps(value)+""";s.dispatchEvent(new Event('change',{bubbles:true}))})()""")
    js("document.querySelector('.fc-zone summary').click()")
    click("Inspect peak cell")
    shot("region")
    layer("Arrival time")
    shot("arrival")
    layer("Uncertainty")
    shot("uncertainty")
    layer("Environmental ignition susceptibility \u2014 heuristic")
    assert js("document.body.innerText.includes('Index diamonds')")
    shot("susceptibility")
    layer("ML next step")
    js("until(()=>!!document.querySelector('.fc-zone'),'Immediate model regions')")
    shot("model-layer")
    click("Exit full screen")
    click("Live Simulation")
    for w,h in [(1920,1080),(1536,864),(1366,768)]:
        size(w,h)
        shot(f"live-{w}")
        assert js("document.querySelector('.live-foot').getBoundingClientRect().bottom<=innerHeight+1")
        assert js("document.querySelector('.live-board canvas').getBoundingClientRect().height>300")
    click("Next step")
    click("Focus fire")
    shot("active-fire")
    click("Heuristic risk")
    assert js("document.querySelector('.layer-picker [aria-pressed=true]').innerText==='Heuristic risk'")
    click("ML probability")
    assert js("document.querySelectorAll('.layer-picker [aria-pressed=true]').length===1")
    js("until(()=>!!document.querySelector('.prediction'),'Batch')")
    shot("ml-probability")
    click("Reset map view")
    click("Present")
    size(1920,1080)
    shot("presentation")
    click("Exit presentation")
    size(1536,864)
    click("Trigger Wind Shift")
    js("document.querySelector('[role=dialog] .layer-picker button:last-child').click()")
    js("until(()=>document.querySelectorAll('.paired .prediction').length===2,'Comparison')")
    click("Compare shift risk")
    js("until(()=>document.querySelector('[data-shift-outlook]').innerText.includes('Combined shift'),'Matched shift outlook')")
    print(js("document.querySelector('[data-shift-outlook]').innerText"))
    shot("wind-shift")
    click("Run both")
    js("until(()=>!!document.querySelector('.verdict'),'Outcome')")
    size(1366,768)
    shot("containment")
    assert js("document.querySelector('.paired').scrollHeight<=innerHeight+1")
    assert js("document.querySelector('.paired').innerText.split('Fire contained').length===3")
    click("Keep adapted run")
    click("Reports & History")
    click("Save current report")
    js("until(()=>document.querySelectorAll('.chart-box svg').length>=5,'Charts')")
    shot("reports")
    click("Live Simulation")
    click("Reset")
    js("""(()=>{const s=document.querySelector('select[aria-label="Intervention strategy"]');
      s.value='agni_predictive';s.dispatchEvent(new Event('change',{bubbles:true}))})()""")
    click("Next step")
    js("until(()=>document.querySelector('.dispatch-details')?.innerText.includes('ML used'),'Dispatch')")
    js("document.querySelector('.dispatch-details summary').click()")
    assert js("document.querySelector('.dispatch-details').innerText.includes('Peak neighbour')")
    shot("predictive")
    js("document.querySelector('.dispatch-details summary').click()")
    click("Trigger Wind Shift")
    js("until(()=>document.querySelector('.paired .dispatch-details')?.innerText.includes('ML used'),'ML pair')")
    click("Step both")
    js("until(()=>document.querySelector('.paired header').innerText.includes('+10 min'),'ML step')")
    shot("predictive-pair")
    click("Keep predictive run")
    click("Strategy Comparison")
    click("2-way")
    js("""(()=>{const s=document.querySelector('select[aria-label="Compare strategy B"]');
      s.value='agni_predictive';s.dispatchEvent(new Event('change',{bubbles:true}))})()""")
    click("Step +10 min")
    js("until(()=>document.querySelector('.dispatch-details')?.innerText.includes('ML used'),'ML arena')")
    shot("predictive-arena")
    click("Resource Management")
    shot("resources")
    click("AI Research Lab")
    shot("lab")
    click("4. Evaluation")
    js("until(()=>!!document.querySelector('select[aria-label^=Saved]'),'Registry')")
    shot("model-results")


def run():
    folder.mkdir(parents=True,exist_ok=True)
    edge=Path("C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe")
    with tempfile.TemporaryDirectory(ignore_cleanup_errors=True) as tmp, socket.socket() as sock:
        @app.get("/")
        def index():
            script=SCRIPT.split("async function verify")[0]+"</script>"
            return HTMLResponse((dist/"index.html").read_text(encoding="utf8").replace("</body>",script+"</body>"))
        app.mount("/assets",StaticFiles(directory=dist/"assets"))
        sock.bind(("127.0.0.1",0))
        server=uvicorn.Server(uvicorn.Config(app,log_level="warning"))
        thread=threading.Thread(target=server.run,kwargs={"sockets":[sock]},daemon=True)
        thread.start()
        while not server.started:
            time.sleep(.05)
        url=f"http://127.0.0.1:{sock.getsockname()[1]}/"
        browser=subprocess.Popen([str(edge),"--headless","--no-first-run","--disable-background-networking",
            "--disable-gpu","--user-data-dir="+tmp,"--remote-debugging-port=0",url],stderr=subprocess.DEVNULL)
        try:
            portfile=Path(tmp)/"DevToolsActivePort"
            for _ in range(150):
                time.sleep(.1)
                if not portfile.exists():
                    continue
                port=int(portfile.read_text().splitlines()[0])
                pages=json.load(urllib.request.urlopen(f"http://127.0.0.1:{port}/json"))
                page=next((p for p in pages if p["url"]==url),None)
                if page:
                    break
            with connect(page["webSocketDebuggerUrl"],max_size=16000000,proxy=None) as client:
                check(client)
                client.send(json.dumps({"id":999999,"method":"Browser.close"}))
        finally:
            server.should_exit=True
            thread.join(timeout=10)
            try:
                browser.wait(timeout=8)
            except subprocess.TimeoutExpired:
                browser.terminate()
                browser.wait(timeout=30)


if __name__=="__main__":
    run()
