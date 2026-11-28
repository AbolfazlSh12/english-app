#!/usr/bin/env python3
"""
Cross-platform launcher for AirEnglish (Linux, Windows, macOS).
Starts the local server silently in the background (if not already running)
and opens AirEnglish as a standalone frameless desktop window.
"""

import os
import shutil
import signal
import subprocess
import sys
import time
import urllib.request
import webbrowser
from pathlib import Path

APP_DIR = Path(__file__).resolve().parent
DATA_DIR = APP_DIR / "data"
PID_FILE = DATA_DIR / "server.pid"
LOG_FILE = DATA_DIR / "server.log"
PORT = int(os.environ.get("AIR_ENGLISH_PORT", "47831"))
URL = f"http://127.0.0.1:{PORT}"


def is_server_running() -> bool:
    try:
        with urllib.request.urlopen(f"{URL}/api/health", timeout=0.6) as resp:
            return resp.status == 200
    except Exception:
        return False


def stop_server() -> None:
    if PID_FILE.exists():
        try:
            pid = int(PID_FILE.read_text().strip())
            if os.name == "nt":
                subprocess.run(
                    ["taskkill", "/F", "/PID", str(pid)],
                    stdout=subprocess.DEVNULL,
                    stderr=subprocess.DEVNULL,
                )
            else:
                os.kill(pid, signal.SIGTERM)
        except Exception:
            pass
        PID_FILE.unlink(missing_ok=True)
    print("AirEnglish server stopped.")


def start_server_background() -> None:
    DATA_DIR.mkdir(parents=True, exist_ok=True)
    server_script = str(APP_DIR / "backend" / "server.py")
    log_fh = open(LOG_FILE, "a", encoding="utf-8")

    if os.name == "nt":
        py_exe = Path(sys.executable)
        pythonw = py_exe.with_name("pythonw.exe")
        exe = str(pythonw if pythonw.exists() else py_exe)
        flags = 0x08000000 | 0x00000008  # CREATE_NO_WINDOW | DETACHED_PROCESS
        proc = subprocess.Popen(
            [exe, server_script, str(PORT)],
            cwd=str(APP_DIR),
            stdout=log_fh,
            stderr=log_fh,
            creationflags=flags,
        )
    else:
        proc = subprocess.Popen(
            [sys.executable, server_script, str(PORT)],
            cwd=str(APP_DIR),
            stdout=log_fh,
            stderr=log_fh,
            start_new_session=True,
        )

    PID_FILE.write_text(str(proc.pid), encoding="utf-8")

    for _ in range(35):
        if is_server_running():
            return
        time.sleep(0.1)


def open_app_window() -> None:
    if sys.platform.startswith("linux"):
        for browser in (
            "google-chrome",
            "google-chrome-stable",
            "chromium",
            "chromium-browser",
            "brave-browser",
            "microsoft-edge",
        ):
            path = shutil.which(browser)
            if path:
                subprocess.Popen(
                    [path, f"--app={URL}", "--class=AirEnglish"],
                    stdout=subprocess.DEVNULL,
                    stderr=subprocess.DEVNULL,
                    start_new_session=True,
                )
                return
        webbrowser.open(URL)
        return

    if os.name == "nt":
        candidates = [
            shutil.which("chrome"),
            os.path.expandvars(r"%ProgramFiles%\Google\Chrome\Application\chrome.exe"),
            os.path.expandvars(r"%ProgramFiles(x86)%\Google\Chrome\Application\chrome.exe"),
            os.path.expandvars(r"%LocalAppData%\Google\Chrome\Application\chrome.exe"),
            shutil.which("msedge"),
            os.path.expandvars(r"%ProgramFiles(x86)%\Microsoft\Edge\Application\msedge.exe"),
            os.path.expandvars(r"%ProgramFiles%\Microsoft\Edge\Application\msedge.exe"),
        ]
        for c in candidates:
            if c and os.path.isfile(c):
                subprocess.Popen(
                    [c, f"--app={URL}"],
                    stdout=subprocess.DEVNULL,
                    stderr=subprocess.DEVNULL,
                )
                return
        webbrowser.open(URL)
        return

    if sys.platform == "darwin":
        for app_name in ("Google Chrome", "Brave Browser", "Microsoft Edge"):
            if Path(f"/Applications/{app_name}.app").exists():
                subprocess.Popen(
                    ["open", "-na", app_name, "--args", f"--app={URL}"],
                    stdout=subprocess.DEVNULL,
                    stderr=subprocess.DEVNULL,
                )
                return
        webbrowser.open(URL)
        return

    webbrowser.open(URL)


def main() -> None:
    if "--stop" in sys.argv:
        stop_server()
        return

    if not is_server_running():
        start_server_background()

    if "--no-window" not in sys.argv:
        open_app_window()


if __name__ == "__main__":
    main()
