"""Photograph the development reflection path in the packaged Forward renderer."""

import argparse
from pathlib import Path
from playwright.sync_api import sync_playwright

parser = argparse.ArgumentParser()
parser.add_argument("directory", type=Path)
parser.add_argument("--url", default="http://127.0.0.1:9125/")
args = parser.parse_args()
args.directory.mkdir(exist_ok=True, parents=True)
logs, errors = [], []

with sync_playwright() as pw:
    browser = pw.chromium.launch(channel="chrome", headless=True)
    page = browser.new_page(viewport={"width": 1600, "height": 900})
    page.on("console", lambda m: logs.append(m.text))
    page.on("pageerror", lambda e: errors.append(str(e)))
    try:
        page.goto(args.url + '?args=-SuiteGlass%20-SuiteStill%20-ExecCmds%3D%22t.MaxFPS%2030%22&tier=forward')
        page.wait_for_selector("#cover", state="hidden", timeout=90000)
        for station in ("Window", "Oven", "Mirror"):
            for phase in range(30, 360, 30):
                key = f"Solace glass {station} {phase} "
                if not any(key in line for line in logs):
                    page.wait_for_event("console", predicate=lambda m: key in m.text)
                page.screenshot(path=args.directory / f"{station}-{phase}.png")
                # The first two marks hold the same pose while the cover fades.
                marks = [line for line in logs if "Solace glass " in line]
                expected = next(line for line in marks if key in line)
                assert expected.split("eye=")[1] == marks[-1].split("eye=")[1]
        assert not errors, errors
    finally:
        (args.directory / "glass.log").write_text("\n".join(logs + errors))
        browser.close()
