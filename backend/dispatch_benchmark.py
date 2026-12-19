"""Serve the actual prediction API on an ephemeral local port."""
import socket
import subprocess
import sys
import threading
import time
from pathlib import Path
import uvicorn
from backend.agni_api import app

ROOT = Path(__file__).resolve().parents[1]


def main():
    out = ROOT / "reports" / (sys.argv[1] if len(sys.argv)>1 else "dispatch-v1")
    out.mkdir()
    with socket.socket() as sock:
        sock.bind(("127.0.0.1", 0))
        server = uvicorn.Server(uvicorn.Config(app, log_level="warning"))
        thread = threading.Thread(target=server.run, kwargs={"sockets":[sock]}, daemon=True)
        thread.start()
        try:
            while not server.started:
                if not thread.is_alive():
                    raise RuntimeError("API failed")
                time.sleep(.05)
            subprocess.run(["node","--import","tsx","dispatch-benchmark.mjs",
                            f"http://127.0.0.1:{sock.getsockname()[1]}",str(out)],
                           cwd=ROOT/"frontend", check=True)
        finally:
            server.should_exit = True
            thread.join()
    from backend.dispatch_stats import summarize
    summarize(out)


if __name__ == "__main__":
    main()
