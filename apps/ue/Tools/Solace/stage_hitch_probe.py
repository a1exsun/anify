"""Build a separate, instrumented Shipping copy. Never modify a running site."""

import argparse
from pathlib import Path
import shutil
import subprocess


def stage(source, dest):
    tools = Path(__file__).resolve().parent
    worker = (tools / "hitch_io.js").read_text()
    frames = (tools / "hitches.js").read_text()
    html = (source / "index.html").read_text()
    tag = '<script src="wasm-profile.js"></script>'
    if html.count(tag) != 1 or "startSolaceCapture" in html:
        raise ValueError("Expected an uninstrumented Wasm Shipping index")
    if dest.resolve().is_relative_to(source.resolve()):
        raise ValueError("Use a separate directory outside the source")
    script = (
        "<script>\n" + worker + "\nwindow.startSolaceCapture = function(){\n"
        + frames + "\nstartSolaceIO();\n};\n</script>\n"
    )
    shutil.copytree(source, dest)
    index = dest / "index.html"
    index.write_text(html.replace(tag, script + tag))
    subprocess.run(["brotli", "-f", index], check=True)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("source", type=Path)
    parser.add_argument("dest", type=Path)
    args = parser.parse_args()
    stage(args.source, args.dest)
