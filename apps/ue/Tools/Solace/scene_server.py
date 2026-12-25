"""Serve a staged Wasm build to explicitly named hosts on this computer. The stage itself stays unchanged.

The engine's serve.py does the serving. This adds the frame policy and answers scene-hosts.json, which ships with no
hosts, so embedding works only while this process runs.
"""

import argparse
import json
import os
import re
import sys

LOOPBACK = re.compile(r"http://(localhost|127\.0\.0\.1):\d{1,5}")


def loopback(origin):
    if not LOOPBACK.fullmatch(origin):
        raise argparse.ArgumentTypeError("a test host must be http://localhost:<port> or http://127.0.0.1:<port>")
    return origin


parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument("root")
parser.add_argument("--port", type=int, default=19178)
parser.add_argument("--host-origin", type=loopback, action="append", default=[])
args = parser.parse_args()

sys.dont_write_bytecode = True  # never write into the shared engine
sys.path.insert(0, os.path.join(os.environ["UE_ROOT"], "Engine/Platforms/Wasm/Build/Tools/web"))
import serve  # noqa: E402

HOSTS = json.dumps({"origins": args.host_origin}).encode()


class SceneHandler(serve.Handler):
    def end_headers(self):
        self.send_header("Content-Security-Policy", "frame-ancestors " + (" ".join(args.host_origin) or "'none'"))
        super().end_headers()

    def _serve(self, head):
        if self.path.split("?")[0] != "/scene-hosts.json":
            return super()._serve(head)
        self.send_response(200)
        self._common_headers(serve.Path("scene-hosts.json"))
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(HOSTS)))
        self.end_headers()
        if not head:
            self.wfile.write(HOSTS)


serve.Handler = SceneHandler
serve.StageServer.request_queue_size = 128  # several browsers load at once
sys.exit(serve.main(["--root", args.root, "--port", str(args.port), "--bind", "127.0.0.1"]))
