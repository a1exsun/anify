"""Run against a local Development stage. Chrome emulation cannot certify iOS."""

import argparse
import re
from pathlib import Path

from PIL import Image, ImageChops, ImageStat
from playwright.sync_api import sync_playwright

parser = argparse.ArgumentParser()
parser.add_argument("mode", choices=["desktop", "deferred", "forward", "phone", "install"])
parser.add_argument("--url", default="http://127.0.0.1:9125/")
parser.add_argument("--output", type=Path, default=Path("Saved/Suite/acceptance"))
parser.add_argument("--phone-size", type=int, nargs=2, default=(393, 852), metavar=("WIDTH", "HEIGHT"))
parser.add_argument("--safe-top", type=int, default=59)
args = parser.parse_args()
args.output.mkdir(parents=True, exist_ok=True)
mobile = args.mode in ("install", "phone")


def run(browser, settings):
    page = browser.new_page(**settings)
    messages, errors, assets = [], [], []
    page.on("console", lambda m: messages.append(m.text))
    page.on("pageerror", lambda exc: errors.append(str(exc)))
    page.on("request", lambda r: assets.append(r.url))
    if args.mode == "phone":
        session = page.context.new_cdp_session(page)
        session.send("Emulation.setSafeAreaInsetsOverride", {"insets": {"top": args.safe_top, "bottom": 34}})
        page.add_init_script("Object.defineProperty(navigator,'standalone',{value:true})")
        # Chrome can draw a resident even when WebKit rejects its depth
        # stream. Inspect the actual binding alongside the normal screenshots.
        page.add_init_script("""
        window.morphQA = new Set();
        const positions = new WeakMap();
        const pass = GPURenderPassEncoder.prototype;
        const bind = pass.setVertexBuffer;
        pass.setVertexBuffer = function(slot, buffer, offset = 0, size) {
            const bytes = size ?? (buffer?.size - offset);
            if (slot === 0) positions.set(this, buffer?.label === 'FPositionVertexBuffer' ? bytes / 12 : 0);
            const count = positions.get(this);
            if (count > 65535 && ['FNullMorphVertexBuffer', 'AnifyNullMorph'].includes(buffer?.label)) {
                morphQA.add(JSON.stringify([count, bytes / 24]));
            }
            return bind.apply(this, arguments);
        };
        """)
    # Count distinct acquired swapchain textures, excluding repeated submits.
    page.add_init_script("""
    if (window.GPUCanvasContext) {
        const proto = GPUCanvasContext.prototype;
        const acquire = proto.getCurrentTexture;
        let last;
        window.framesQA = [];
        proto.getCurrentTexture = function() {
            const texture = acquire.call(this);
            if (this.canvas.width >= 600 && last !== texture) {
                last = texture;
                framesQA.push(performance.now());
            }
            return texture;
        };
    }
    """)
    prefix = args.output / args.mode

    def shot(label):
        path = f"{prefix}-{label}.png"
        page.screenshot(path=path)
        with Image.open(path) as frame:
            if mobile and label in ("uncovered", "warm"):
                strip = frame.crop((0, frame.height - 4, frame.width, frame.height)).convert("L")
                bottom = ImageStat.Stat(strip)
                messages.append(f"QA bottom mean={bottom.mean[0]:.2f} sd={bottom.stddev[0]:.2f}")
                assert bottom.mean[0] > 30 and bottom.stddev[0] > 1, "Uniform or dark bottom edge"
            return frame.convert("L").resize((96, 96))

    def check_view():
        bounds = page.evaluate("""() => {
            const canvas = document.querySelector('canvas'), rect = canvas.getBoundingClientRect()
            return [innerWidth, innerHeight, visualViewport.height, rect.x, rect.y,
                    rect.width, rect.height, canvas.width, canvas.height,
                    canvas.dataset.safeTop, canvas.dataset.safeBottom]
        }""")
        messages.append(f"QA view {bounds}")
        w, h, visible, x, y, cw, ch, pw, ph, top, bottom = bounds
        assert (x, y, cw, ch) == (0, 0, w, h) and visible == h
        if mobile:
            assert (top, bottom) == (str(args.safe_top), "34")
        view = next(m for m in reversed(messages) if "Solace view rect=" in m)
        assert f"Min=(X=0 Y=0) Max=(X={pw} Y={ph})" in view
        match = re.search(
            r"HFOV=([.\d]+) VFOV=([.\d]+).*resident=\S+ NDC=\(([-.\d]+),([-.\d]+)\) depth=([.\d]+)", view
        )
        assert match, view
        hfov, vfov, nx, ny, depth = map(float, match.groups())
        assert abs(nx) < .3 and abs(ny) < .45 and depth > 0
        if mobile:
            assert 42 < hfov < 55 and 80 < vfov < 90
        else:
            assert abs(hfov - 78) < .1 and abs(vfov - 49) < .1

    def changed(a, b):
        delta = ImageStat.Stat(ImageChops.difference(a, b)).mean[0]
        messages.append(f"QA mean absolute luma change {delta:.2f}")
        assert delta > 5, "View unchanged after input"

    try:
        query = "?tier=" + args.mode if args.mode in ("forward", "deferred") else ""
        page.goto(args.url + query)
        if args.mode == "install":
            page.get_by_text("添加到主屏幕", exact=False).wait_for()
            page.wait_for_timeout(2000)
            shot("prompt")
            assert not any(".wasm" in url or "wasm-manifest.json" in url for url in assets)
            assert not errors, errors
            return
        page.wait_for_selector("#cover", state="hidden", timeout=90000)
        shot("uncovered")
        page.wait_for_timeout(1200)
        check_view()
        initial = shot("first")
        assert any("settled in Lvl_Solace" in text for text in messages)
        assert any("UE_RUN BOOT first_frame" in text for text in messages)
        if mobile:
            bindings = page.evaluate("Array.from(morphQA, value => JSON.parse(value))")
            messages.append(f"QA inline skin vertices and morph capacity {bindings}")
            assert bindings and all(vertices <= capacity for vertices, capacity in bindings), bindings
            w, h = args.phone_size
            sx, sy = round(w * 88 / 400), h - 34 - round(w * 82 / 400)

            def touch(event, points):
                session.send(
                    "Input.dispatchTouchEvent",
                    {
                        "type": "touch" + event,
                        "touchPoints": [{"x": x, "y": y, "id": i} for i, (x, y) in enumerate(points)],
                    },
                )

            touch("Start", [(sx, sy)])
            touch("Move", [(sx, sy - 42)])
            page.wait_for_timeout(630)
            touch("End", [])
            page.wait_for_timeout(250)
            walked = shot("walk")
            changed(initial, walked)
            rx = w - sx
            touch("Start", [(sx, sy), (rx, sy)])
            touch("Move", [(sx, sy + 28), (rx + 31, sy - 10)])
            page.wait_for_timeout(450)
            moving = shot("move")
            changed(walked, moving)
            page.wait_for_timeout(430)
            changed(moving, shot("held"))
            touch("Cancel", [])
        else:
            page.keyboard.down("w")
            page.wait_for_timeout(650)
            page.keyboard.up("w")
            page.wait_for_timeout(220)
            walked = shot("walk")
            changed(initial, walked)
            page.mouse.click(620, 360)
            page.mouse.move(630, 360)
            page.mouse.move(785, 332, steps=12)
            page.wait_for_timeout(300)
            changed(walked, shot("mouse"))
        page.wait_for_timeout(650)
        released = shot("released")
        changed(initial, released)
        page.evaluate("framesQA.length=0")
        page.wait_for_timeout(6000)
        times = page.evaluate("framesQA")
        assert len(times) > 1
        messages.append(
            f"QA distinct canvas textures {len(times)} mean {(len(times) - 1) * 1000 / (times[-1] - times[0]):.2f} fps"
        )
        if mobile:
            stable = shot("idle")
            drift = ImageStat.Stat(ImageChops.difference(released, stable)).mean[0]
            messages.append(f"QA released drift {drift:.2f}")
            assert drift < 5, "Input continued after release"
        page.reload()
        page.wait_for_selector("#cover", state="hidden", timeout=90000)
        page.wait_for_timeout(900)
        check_view()
        shot("warm")
        assert sum("UE_RUN BOOT first_frame" in text for text in messages) >= 2
    finally:
        prefix.with_suffix(".log").write_text("\n".join(messages + errors))
        page.close()
    assert not errors, errors


with sync_playwright() as pw:
    browser = pw.chromium.launch(channel="chrome", headless=True)
    settings = {"viewport": {"width": 1280, "height": 720}}
    if mobile:
        size = dict(zip(("width", "height"), args.phone_size))
        settings = dict(pw.devices["iPhone 16"], viewport=size, screen=size)
    run(browser, settings)
    browser.close()
