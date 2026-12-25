"""Capture the first-person review route in the packaged Development WebGPU app."""

from pathlib import Path
import argparse
import re
from playwright.sync_api import sync_playwright

parser = argparse.ArgumentParser()
parser.add_argument("directory", type=Path)
parser.add_argument("--url", default="http://127.0.0.1:9125/")
parser.add_argument("--forward", action="store_true")
args = parser.parse_args()
args.directory.mkdir(parents=True, exist_ok=True)
stops = "Dining Study Music Entry Laundry Gallery Bedroom Dressing Bath Shower Return".split()
messages = []
errors = []
with sync_playwright() as pw:
    browser = pw.chromium.launch(channel="chrome", headless=True)
    page = browser.new_page(viewport={"width": 1600, "height": 900})
    page.on("console", lambda message: messages.append(message.text))
    page.on("pageerror", lambda e: errors.append(str(e)))
    try:
        page.goto(args.url + "?args=-SuiteTour" + ("&tier=forward" if args.forward else ""))
        page.wait_for_selector("#cover", state="hidden", timeout=90000)
        for name in stops:
            # Capture midway through the 100 frame stop, not after UE switches to the next room.
            if not any("Solace tour " + name + " " in m for m in messages):
                page.wait_for_event("console", predicate=lambda m: "Solace tour " + name + " " in m.text)
            page.wait_for_timeout(120 if name == "Dining" else 490)
            page.screenshot(path=args.directory / f"Home_{name}.png")
            assert name == re.findall(r"Solace tour (\w+) clear=1", "\n".join(messages))[-1]
        page.wait_for_timeout(1700)
        assert not errors, errors
        assert re.findall(r"Solace shot (\w+) fps=", "\n".join(messages)) == stops
    finally:
        (args.directory / "tour.log").write_text("\n".join(messages + errors))
        browser.close()
