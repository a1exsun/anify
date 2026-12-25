"""Compare two loopback Shipping stages in Chrome. This measures linear memory, not iOS RSS."""

import argparse
from playwright.sync_api import sync_playwright


def measure(browser, phone, port):
    context = browser.new_context(**phone)
    page = context.new_page()
    errors = []
    page.on("pageerror", lambda error: errors.append(str(error)))
    # The Shipping glue imports memory through a minified field. Capture the
    # actual shared memory without changing its initial size or growth policy.
    page.add_init_script("""
        Object.defineProperty(navigator, 'standalone', {value: true});
        const Memory = WebAssembly.Memory;
        let heap;
        WebAssembly.Memory = new Proxy(Memory, {
            construct(target, args) {
                const memory = Reflect.construct(target, args);
                if (args[0].shared && (!heap || heap.buffer.byteLength < memory.buffer.byteLength)) {
                    heap = memory;
                }
                return memory;
            }
        });
        window.bootMiB = {};
        const log = console.log;
        console.log = (...args) => {
            const match = /^UE_RUN BOOT (engine_init|map_loaded|first_frame|settled) /.exec(args.join(' '));
            if (match && heap) bootMiB[match[1]] = heap.buffer.byteLength / 1048576;
            log(...args);
        };
    """)
    results = []
    for visit in ("cold", "warm"):
        page.goto(f"http://127.0.0.1:{port}/")
        page.wait_for_function("!!bootMiB.settled", timeout=90000)
        page.wait_for_selector("#cover", state="hidden")
        assert not errors, errors
        assert page.evaluate("!!navigator.serviceWorker.controller")
        assert page.evaluate("[canvas.width, canvas.height]") == [860, 1864]
        sample = page.evaluate("bootMiB")
        print(port, visit, sample, flush=True)
        results.append(sample)
    context.close()
    return results


parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument("baseline_port", type=int)
parser.add_argument("candidate_port", type=int)
args = parser.parse_args()
with sync_playwright() as pw:
    settings = dict(pw.devices["iPhone 16"])
    settings.pop("default_browser_type")
    settings.update(viewport=dict(width=430, height=932), screen=dict(width=430, height=932))
    settings["user_agent"] = (
        "Mozilla/5.0 (iPhone; CPU iPhone OS 26_2 like Mac OS X) AppleWebKit/605.1.15 "
        "(KHTML, like Gecko) Version/26.2 Mobile/15E148 Safari/604.1"
    )
    chrome = pw.chromium.launch(channel="chrome", args=["--no-proxy-server"])
    baseline = measure(chrome, settings, args.baseline_port)
    candidate = measure(chrome, settings, args.candidate_port)
    chrome.close()
    for before, after in zip(baseline, candidate, strict=True):
        assert before["engine_init"] == after["engine_init"]
        for phase in ("map_loaded", "first_frame", "settled"):
            assert after[phase] < before[phase], (phase, before, after)
