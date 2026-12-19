"""Optional Windows smoke check for a production build including a real training job."""
import socket
import subprocess
import tempfile
import threading
import time
from pathlib import Path

import uvicorn
from fastapi.responses import HTMLResponse
from fastapi.staticfiles import StaticFiles
from backend.agni_api import app
from backend.ml import model_registry, benchmark
from backend.data.schemas import ROOT

SCRIPT = """
<script>
localStorage.setItem('agni.settings.v1', JSON.stringify({backendUrl:location.origin,demoMode:true,
 tempUnit:'C',windUnit:'km/h',reducedMotion:true,showGridByDefault:false,
 defaultStrategy:'predictive_optimised',defaultSeed:202601,defaultPlaybackSpeed:1}));
const wait=ms=>new Promise(r=>setTimeout(r,ms));
async function until(fn,description){
  for(let i=0;i<900;i++){const found=fn();if(found)return found;await wait(100)}
  throw Error(description+' / '+document.body.innerText.slice(-750));
}
async function click(text){
  const el=await until(()=>Array.from(document.querySelectorAll('button,label')).find(
    e=>!e.disabled && (e.getAttribute('aria-label')===text||e.innerText.includes(text))),text);
  el.click();await wait(200);
}
async function verify(){
  await click('AI Research Lab');
  await click('3. Model Training');
  await click('Start training');
  await until(()=>document.body.innerText.includes('Saved model '),'Training');
  await click('4. Evaluation');
  await click('Activate for map');
  await until(()=>document.body.innerText.includes('Active / agni_fusion'),'Activation');
  await click('Predict saved example');
  await until(()=>document.body.innerText.includes('Example propagation probability'),'Example');
  await click('Live Simulation');
  await click('ML probability');
  await until(()=>document.body.innerText.includes('exposed / Synthetic advisory'),'Heatmap');
  await click('Next step');
  await click('Trigger Wind Shift');
  document.querySelector('[role=dialog] .layer-picker button:last-child').click();
  await until(()=>document.querySelector('[role=dialog]')?.innerText.split('exposed / Synthetic advisory').length===3,'Shift forecasts');
  await click('Run both');
  await until(()=>document.querySelector('.verdict'),'Containment summary');
  await until(()=>document.querySelector('[role=dialog]')?.innerText.split('Fire contained').length===3,'Empty prediction state');
  return 'PASS';
}
verify().catch(String).then(result=>fetch('/result',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({result})}));
</script>"""


def run():
    dist = ROOT/"frontend/dist"
    edge = Path("C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe")
    done = threading.Event()
    outcome = []
    with tempfile.TemporaryDirectory(ignore_cleanup_errors=True) as directory, socket.socket() as sock:
        root = Path(directory)
        model_registry.RUNS = root/"models"
        benchmark.ROOT = root

        @app.get("/")
        def index():
            return HTMLResponse((dist/"index.html").read_text(encoding="utf8").replace("</body>",SCRIPT+"</body>"))

        @app.post("/result")
        def result(body:dict):
            outcome.append(body["result"])
            done.set()

        app.mount("/assets",StaticFiles(directory=dist/"assets"))
        sock.bind(("127.0.0.1",0))
        server = uvicorn.Server(uvicorn.Config(app,log_level="warning"))
        thread = threading.Thread(target=server.run,kwargs={"sockets":[sock]},daemon=True)
        thread.start()
        for _ in range(100):
            if server.started:
                break
            time.sleep(.05)
        browser = subprocess.Popen([str(edge),"--headless","--no-first-run","--disable-background-networking",
                                    "--disable-gpu","--window-size=1600,1000","--user-data-dir="+str(root/"edge"),
                                    f"http://127.0.0.1:{sock.getsockname()[1]}"],stderr=subprocess.DEVNULL)
        try:
            assert done.wait(120), "Browser timed out"
            assert outcome==["PASS"],outcome
            print("PASS: training, polling, activation, batch prediction, live heatmap and both Wind Shift forecasts")
        finally:
            browser.terminate()
            browser.wait(timeout=10)
            server.should_exit=True
            thread.join(timeout=5)


if __name__=="__main__":
    run()
