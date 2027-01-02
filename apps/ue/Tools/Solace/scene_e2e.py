"""Play a staged build inside a local test host: its messages, real touches and keys, no calls into UE.

Start scene_server.py with --host-origin http://localhost:<host-port> first. Scenarios are independent and may run
side by side with different --host-port values, all of which the server has to allow.
"""

import argparse
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
import json
from math import atan2, degrees, hypot
from pathlib import Path
import threading
import time

from PIL import Image, ImageChops, ImageStat
from playwright.sync_api import sync_playwright

SEA = "game:0123456789abcdef0123456789abcdef"
HILL = "game:fedcba9876543210fedcba9876543210"
ADVENTURE = dict(pointId="adventure:worlds", kind="adventure", title="绘画冒险")
ROOM = dict(pointId="room:pink-room", kind="room", title="粉色房间")
CREATE = dict(pointId="room:new", kind="create", title="做一间自己的房间")
GAMES = [dict(pointId=SEA, kind="game", title="星海拾贝"), dict(pointId=HILL, kind="game", title="山径小跑")]

HOST = """<!doctype html><meta charset=utf-8><meta name=viewport content="width=device-width,initial-scale=1">
<style>html,body{margin:0;height:100%;background:#000}iframe{position:fixed;inset:0;width:min(100%,var(--w));height:min(100%,var(--h));border:0}
#cover{position:fixed;inset:0;width:min(100%,var(--w));height:min(100%,var(--h));z-index:2;background:#123c;color:#fff;font:24px system-ui;display:grid;place-items:center}
#cover[hidden]{display:none}#site{position:fixed;left:8px;top:8px;z-index:3}</style><button id=site hidden onclick="hits++">网站按钮</button><div id=cover hidden><button id=close>返回探索</button></div><script>
const log = [];
let port, frame, broken = false, hits = 0;
function enter(scene, points, anchorId) {
  frame = document.createElement('iframe');
  frame.allow = 'cross-origin-isolated; autoplay; gamepad';
  frame.sandbox = 'allow-scripts allow-same-origin';
  frame.referrerPolicy = 'origin';
  frame.src = scene + '/index.html';
  onmessage = event => {
    if (event.source !== frame.contentWindow || event.origin !== scene) return;
    log.push({...event.data, ports: event.ports.length});
    port = event.ports[0];
    port.onmessage = ({data}) => {
      log.push(data);
      if (data.type === 'anify.scene.activate' && data.pointId.startsWith('room:') && data.pointId !== 'room:new') openRoom(data.pointId);
      else if (data.type === 'anify.scene.activate') { say('pause'); cover.hidden = false; close.focus(); }
    };
    say('start', {points, anchorId});
    say('sound', {on: true});
  };
  document.body.append(frame);
}
function say(type, body) { port.postMessage({type: 'anify.scene.' + type, v: 1, ...body}); }
async function openRoom(pointId) {
  const {spawn, noCollision = []} = await (await fetch('/room.json')).json();
  const model = broken ? null : await (await fetch('/room.glb')).arrayBuffer();
  port.postMessage({type: 'anify.scene.room', v: 1, pointId, spawn, noCollision, model}, model ? [model] : []);
}
async function openTable() {
  const [model, {seats}, show] = await Promise.all([fetch('/stage.glb').then(r => r.arrayBuffer()),
    fetch('/stage.json').then(r => r.json()), fetch('/show.json').then(r => r.json())]);
  port.postMessage({type: 'anify.scene.stage', v: 1, pointId: log.findLast(m => m.type === 'anify.scene.activate').pointId, model, seats}, [model]);
  say('show', show);
}
function leave() { port?.close(); port = undefined; frame.remove(); log.length = 0; cover.hidden = true; }
const close = document.getElementById('close');
close.onclick = () => { cover.hidden = true; say('resume'); frame.focus(); };
</script>"""


# In every frame. A stand-in for pointer lock, because a real one takes the mouse from whoever works on this computer, even from a
# browser without a window. It follows Chrome: a lock needs a gesture unless the page itself ended the last one, and for 1.3 seconds after
# the player's Escape there is none. Then a gamepad for the test to hold, and a list of each time the layer that asks for the mouse came.
WATCH = """{
  let element = null, freed = false, refusedUntil = 0;
  const set = next => { element = next; document.dispatchEvent(new Event('pointerlockchange')); };
  const soon = () => new Promise(resolve => setTimeout(resolve, 10));
  window.standIn = {log: [],
    async request() {
      const why = performance.now() < refusedUntil ? 'SecurityError' : !freed && !navigator.userActivation.isActive ? 'NotAllowedError' : '';
      standIn.log.push(why || 'given');
      await soon();
      if (!why) return set(this);
      document.dispatchEvent(new Event('pointerlockerror'));
      throw new DOMException('The stand-in refuses.', why);
    },
    async exit() { if (element) { freed = true; await soon(); set(null); } },
    escape() { freed = false; refusedUntil = performance.now() + 1300; set(null); },
    isIn: () => Element.prototype.requestPointerLock === standIn.request && Document.prototype.exitPointerLock === standIn.exit &&
      Object.getOwnPropertyDescriptor(Document.prototype, 'pointerLockElement').get === standIn.element,
    element: () => element};
  Element.prototype.requestPointerLock = standIn.request;
  Document.prototype.exitPointerLock = standIn.exit;
  Object.defineProperty(Document.prototype, 'pointerLockElement', {configurable: true, get: standIn.element});
}
window.pad = null; window.layers = [];
navigator.getGamepads = () => [window.pad];
addEventListener('DOMContentLoaded', () => new MutationObserver(() => {
  const text = document.getElementById('ask-mouse')?.textContent ?? '';
  if (text && text !== layers.at(-1)?.text) layers.push({text, cover: document.body.dataset.cover, wanted: Module.ueWebPageWanted});
}).observe(document.body, {childList: true, subtree: true}));"""


class HostPage(BaseHTTPRequestHandler):
    def do_GET(self):
        folder = self.server.table if self.path in ("/stage.glb", "/stage.json", "/show.json", "/next.json") else \
            self.server.room if self.path in ("/room.json", "/room.glb") else None
        file = folder and folder / self.path[1:]
        body = file.read_bytes() if file else HOST.encode()
        self.send_response(200)
        for name, value in (("Content-Type", "application/octet-stream" if file else "text/html"), ("Content-Length", str(len(body))),
                            ("Cross-Origin-Opener-Policy", "same-origin"), ("Cross-Origin-Embedder-Policy", "require-corp")):
            self.send_header(name, value)
        self.end_headers()
        self.wfile.write(body)

    def log_message(self, *_):
        pass


class Play:
    def __init__(self, page, args):
        self.page, self.args = page, args
        self.session = page.context.new_cdp_session(page)
        self.width, self.height = args.size
        page.evaluate("([w, h]) => { const s = document.documentElement.style;"
                      "s.setProperty('--w', w + 'px'); s.setProperty('--h', h + 'px'); }", args.size)

    def check_stand_in(self, frame):
        assert frame.evaluate("window.standIn?.isIn() ?? false"), "no stand-in for pointer lock: a click could take the real mouse"

    def say(self, kind, **body):
        self.page.evaluate("([kind, body]) => say(kind, body)", [kind, body])

    def page_text(self, frame):
        """The engine page's own text that would show: start-up steps, title and bar, sound prompt and notes."""
        return frame.evaluate("['steps', 'art', 'corner'].filter(id => getComputedStyle(document.getElementById(id)).visibility !== 'hidden')")

    def enter(self, points, anchor=None):
        self.page.evaluate("([s, p, a]) => enter(s, p, a)", [self.args.scene, points, anchor])
        self.wait("ready", timeout=20)
        loading = next(f for f in self.page.frames if f.url.startswith(self.args.scene))
        self.check_stand_in(loading)
        assert self.page_text(loading) == [], "the page shows its own text under the host's"
        self.shot("loading")
        self.wait("playable", timeout=90)
        self.scene = next(f for f in self.page.frames if f.url.startswith(self.args.scene))
        self.page.wait_for_timeout(900)  # the cover fades for 0.6 s

    def locked(self):
        return self.scene.evaluate("!!document.pointerLockElement")

    def layer(self):
        return self.scene.evaluate("document.getElementById('ask-mouse').innerText")

    def paint(self):
        self.scene.evaluate("new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done)))")

    def until(self, check, what, timeout=5):
        end = time.time() + timeout
        while not check():
            assert time.time() < end, what
            self.page.wait_for_timeout(30)

    def log(self, kind):
        return [m for m in self.page.evaluate("log") if m["type"] == "anify.scene." + kind]

    def wait(self, kind, count=1, timeout=10):
        end = time.time() + timeout
        while len(self.log(kind)) < count:
            assert time.time() < end, f"no {kind} x{count}: {self.page.evaluate('log')}"
            self.page.wait_for_timeout(50)
        return self.log(kind)[-1]

    def shot(self, name):
        path = self.args.output / f"{self.args.scenario}-{name}.png"
        self.page.screenshot(path=path)
        with Image.open(path) as image:
            # Leave out the frame counter above and the controls below, which come and go with a pause.
            w, h = (n * self.args.density for n in self.args.size)
            return image.convert("L").crop((0, h // 12, w, h * 3 // 5)).resize((96, 96))

    def touch(self, event, points=()):
        self.session.send("Input.dispatchTouchEvent", {"type": "touch" + event, "touchPoints": [
            dict(x=x, y=y, id=i) for i, (x, y) in enumerate(points)]})

    def turn(self, right, up=0):
        """Degrees, in steps as a finger makes them."""
        steps = max(1, round(max(abs(right), abs(up)) / 5))
        for _ in range(steps):
            self.say("look", x=right / steps, y=up / steps)
            self.page.wait_for_timeout(16)
        self.page.wait_for_timeout(350)

    def walk(self, x, y, seconds):
        self.say("move", x=x, y=y)
        self.page.wait_for_timeout(seconds * 1000)
        self.say("move", x=0, y=0)
        self.page.wait_for_timeout(350)

    def route(self, yaw, *places):
        """Walk through places in cm of the level, whose y grows to the south, and look at the last one. Nothing reports where the player is."""
        for (x, y), (to_x, to_y) in zip(places, places[1:]):
            way = degrees(atan2(to_y - y, to_x - x))
            self.turn((way - yaw + 180) % 360 - 180)
            yaw = way
            if (to_x, to_y) != places[-1]:
                self.walk(0, 1, hypot(to_x - x, to_y - y) / 165 + .1)

    def tap(self, x, y):
        self.touch("Start", [(x, y)])
        self.page.wait_for_timeout(60)
        self.touch("End")

    def use(self):
        """A tap on the prompt that the host draws."""
        self.say("press", key="interact", down=True)
        self.say("press", key="interact", down=False)
        self.page.wait_for_timeout(200)

    def prompt(self):
        """What the host would show now: text and place."""
        return (self.log("prompt") or [dict(text=None, x=0, y=0)])[-1]

    def audio(self):
        return self.scene.evaluate("window.Module?.ueAudioContext?.state")


def difference(a, b):
    return ImageStat.Stat(ImageChops.difference(a, b)).mean[0]


def painting(play):
    """From the normal start, turn to the painting, follow its prompt and open the adventure."""
    play.enter([ADVENTURE, *GAMES])
    ready = play.log("ready")
    assert ready == [{"type": "anify.scene.ready", "v": 1, "ports": 1}], ready
    assert play.wait("device")["device"] == "touch"
    play.tap(play.width / 2, play.height / 2)  # the first touch starts the sound
    play.use()  # facing the kitchen, there is nothing to open
    play.turn(90)
    assert "绘画冒险" in play.prompt()["text"], play.prompt()
    here = play.prompt()
    play.turn(8, -8)
    there = play.prompt()
    assert there["x"] < here["x"] - .1 and there["y"] < here["y"] - .05, f"the prompt does not follow the painting: {here} {there}"
    play.turn(-8, 8)
    again = play.prompt()
    assert abs(again["x"] - here["x"]) < .01 and abs(again["y"] - here["y"]) < .01, f"{here} {again}"
    before = play.shot("prompt")
    assert not play.log("activate")
    assert play.audio() == "running", play.audio()

    look = dict(yaw=1, pitch=1, fov=78, invertX=False, invertY=False, walk=False, quality=0, fps=120, vsync=True)
    play.say("settings", settings={**look, "fov": 105})
    play.page.wait_for_timeout(500)
    wide = difference(before, play.shot("wide"))
    assert wide > 5, f"the field of view stayed: {wide}"
    play.say("settings", settings=look)
    play.page.wait_for_timeout(500)
    play.use()
    assert play.wait("activate") == {"type": "anify.scene.activate", "v": 1, "pointId": "adventure:worlds"}
    play.page.wait_for_timeout(200)
    assert play.prompt()["text"] is None, "the prompt stayed during the pause"

    # Uncover the paused scene without resuming it: nothing the player does may reach it.
    play.page.wait_for_timeout(700)
    play.page.evaluate("cover.hidden = true")
    frozen = play.shot("paused")
    assert play.audio() == "suspended"
    play.walk(0, 1, .5)
    play.turn(30)
    play.use()
    play.tap(play.width / 2, play.height / 2)
    assert play.audio() == "suspended", "a touch resumed the sound"
    moved = difference(frozen, play.shot("paused-after-input"))
    # Temporal antialiasing alone stays near .1. The last check shows what the same push does in play.
    assert moved < .5, f"the paused picture changed by {moved}"
    assert len(play.log("activate")) == 1

    play.page.evaluate("cover.hidden = false")
    play.page.click("#close")
    play.page.wait_for_timeout(500)
    assert play.audio() == "running"
    same = difference(before, play.shot("resumed"))
    assert same < 1.5, f"the view did not return: {same}"
    play.use()
    play.wait("activate", 2)
    play.page.click("#close")
    play.page.wait_for_timeout(1100)

    # A stick held into the pause must not keep walking afterwards.
    play.say("move", x=0, y=-1)
    play.page.wait_for_timeout(200)
    play.say("pause")
    play.page.wait_for_timeout(400)
    held = play.shot("held")
    play.say("resume")
    play.page.wait_for_timeout(600)
    drift = difference(held, play.shot("held-resumed"))
    assert drift < 1.5, f"a stale stick kept walking: {drift}"

    play.say("points", points=[])
    play.page.wait_for_timeout(1100)
    empty = play.shot("withdrawn")
    play.use()
    assert len(play.log("activate")) == 2 and play.prompt()["text"] is None
    play.turn(30)
    moved = difference(empty, play.shot("turned"))
    assert moved > 5, f"the drag did nothing after the pauses: {moved}"

    # The page's own recovery is a reload. Inside a host it has to report and stay.
    assert play.scene.evaluate("restartPage('pipeline-deferred', {why: 'pipeline', from: 'deferred'}, '')") is False
    assert play.wait("failed") == {"type": "anify.scene.failed", "v": 1, "code": "load"}
    play.page.wait_for_timeout(1800)
    assert len(play.log("ready")) == 1, "the scene reloaded itself"
    play.page.evaluate("leave()")
    play.enter([ADVENTURE])
    tier = play.scene.evaluate("window.ueCompat.runningTier(Module.arguments)")
    assert tier == "forward", f"the retry runs {tier}"


def cabinet(play):
    """Walk to the game shelves, hand several games to the host as a list, then leave and come back to a single one."""
    play.enter([ADVENTURE, *GAMES])
    play.turn(-85)
    play.walk(0, 1, .8)
    play.shot("prompt")
    play.use()
    assert play.wait("list") == {"type": "anify.scene.list", "v": 1, "kind": "game"}
    assert not play.log("activate")
    anchor = play.log("anchor")[-1]["anchorId"]
    assert anchor == "solace:cabinet", anchor

    play.page.evaluate("leave()")
    play.enter(GAMES[:1], anchor)
    play.shot("return")
    play.use()
    assert play.wait("activate")["pointId"] == SEA


def room(play):
    """Return to the door, fail once, enter, push against a wall, and leave by the door and by the host's button."""
    play.enter([ROOM], "room:pink-room")
    door = play.shot("door")
    play.page.evaluate("broken = true")
    play.use()
    play.wait("activate")
    play.page.wait_for_timeout(1100)
    assert difference(door, play.shot("failed")) < 2, "a failed download moved the player"
    play.page.evaluate("broken = false")
    play.use()
    assert play.wait("anchor", 2)["anchorId"] == ROOM["pointId"]
    play.page.wait_for_timeout(800)
    inside = play.shot("inside")
    assert difference(door, inside) > 5
    play.turn(90)  # past the resident, who stands before the player and sways
    play.walk(0, 1, 3)
    wall = play.shot("wall")
    assert difference(inside, wall) > 2, "the player did not walk"
    play.walk(0, 1, 1.5)
    stopped = difference(wall, play.shot("wall-pushed"))
    assert stopped < 1.5, f"the wall let the player through: {stopped}"

    # The host asks from its settings, which hold the scene.
    play.say("pause")
    play.say("exit")
    play.page.wait_for_timeout(300)
    assert len(play.log("anchor")) == 2, "the player left during the pause"
    play.say("resume")
    assert play.wait("anchor", 3)["anchorId"] == "solace:rooms"
    play.page.wait_for_timeout(1100)
    play.say("points", points=[ROOM, CREATE, dict(pointId="room:draft:pink-room", kind="room", title="粉色房间（草稿）")])
    play.page.wait_for_timeout(300)
    play.use()
    assert play.wait("list")["kind"] == "room"
    play.say("open", pointId=ROOM["pointId"])
    assert play.wait("anchor", 4)["anchorId"] == ROOM["pointId"]
    play.page.wait_for_timeout(500)
    play.turn(180)  # to the door behind the spawn
    assert play.prompt()["text"] == "回公寓", play.prompt()
    play.shot("way-back")
    play.use()
    assert play.wait("anchor", 5)["anchorId"] == "solace:rooms"
    play.page.wait_for_timeout(500)
    play.shot("home")


def create(play):
    """Find the table for creating a scene from the start, hand it to the host, and come back to it."""
    play.enter([ADVENTURE, ROOM, CREATE, *GAMES])
    play.route(-105, (134, 120), (100, 180), (100, 335), (30, 400), (-75, 262))
    play.shot("sign-and-table")
    place = play.prompt()
    assert place["text"] == CREATE["title"] and .1 < place["x"] < .9 and .1 < place["y"] < .9, place
    play.use()
    assert play.wait("activate") == {"type": "anify.scene.activate", "v": 1, "pointId": "room:new"}
    play.page.click("#close")
    play.page.wait_for_timeout(600)
    anchor = play.log("anchor")[-1]["anchorId"]
    assert anchor == "solace:bench", anchor
    play.say("points", points=[ADVENTURE, ROOM, *GAMES])
    play.page.wait_for_timeout(300)
    assert play.prompt()["text"] is None, "the table offers something without its point"

    play.page.evaluate("leave()")
    play.enter([CREATE], anchor)
    assert play.prompt()["text"] == CREATE["title"]
    play.shot("return")


def chair(play):
    """Walk to the study, sit down at the computer until its display fills the frame, and stand up again."""
    play.enter(GAMES[:1], "solace:gallery")
    play.route(0, (650, 500), (240, 500), (214, 780), (214, 900), (150, 1060), (150, 1230), (60, 1275), (-40, 1160))
    place = play.prompt()
    assert place["text"] == "坐下来玩", "the player did not find the chair"
    size = f"{play.width}x{play.height}"
    start = play.shot(f"{size}-1-start")
    play.use()
    # Screenshots take longer than the movement allows, so each one holds the scene for a moment.
    for name, wait in (("2-seat", 600), ("3-push", 550)):
        play.page.wait_for_timeout(wait)
        play.say("pause")
        play.page.wait_for_timeout(250)
        play.shot(f"{size}-{name}")
        play.say("resume")
    assert not play.log("seated")
    assert play.wait("seated") == {"type": "anify.scene.seated", "v": 1}
    play.page.wait_for_timeout(300)
    full = play.shot(f"{size}-4-full")
    play.walk(0, 1, .5)
    play.turn(30)
    play.use()
    still = difference(full, play.shot(f"{size}-4-after-input"))
    assert still < 1.5, f"the seated player moved: {still}"
    assert play.prompt()["text"] is None
    play.say("pause")
    play.say("stand")
    play.say("resume")
    play.page.wait_for_timeout(1300)
    back = difference(start, play.shot(f"{size}-5-stood-up"))
    assert back < 2, f"the player does not look as before: {back}"
    again = play.prompt()
    assert again["text"] == place["text"] and abs(again["x"] - place["x"]) < .01 and abs(again["y"] - place["y"]) < .01, f"{place} {again}"
    assert len(play.log("seated")) == 1

    # A table opened at the computer gives way to the display again.
    play.use()
    play.wait("seated", 2, timeout=5)
    play.page.evaluate("log.push({type: 'anify.scene.activate', v: 1, pointId: '" + SEA + "'}); openTable()")
    assert play.wait("staged")["ok"]
    play.page.wait_for_timeout(1200)
    assert difference(full, play.shot(f"{size}-6-table")) > 5
    play.say("leave")
    play.page.wait_for_timeout(1200)
    shown = difference(full, play.shot(f"{size}-7-display-again"))
    assert shown < 2, f"the display did not come back: {shown}"


def table(play):
    """Open a game at the shelves, choose by touch, turn the view, move pieces, and leave the table."""
    show = json.loads((play.args.table / "show.json").read_text())
    held = [o["id"] for o in show["objects"] if "hand" in o]
    play.enter(GAMES[:1], "solace:cabinet")
    shelves = play.shot("shelves")
    play.use()
    play.wait("activate")
    play.page.evaluate("openTable()")  # the scene is paused and covered, as while the game loads
    assert play.wait("staged") == {"type": "anify.scene.staged", "v": 1, "ok": True}
    play.page.click("#close")
    play.page.wait_for_timeout(1500)
    front = play.shot("front")
    assert difference(shelves, front) > 5

    def hand(n):
        return play.width * (.5 + (n % 7 - 3) * .97 / 7), play.height * (.86 if n < 7 else .95)
    for count, n in enumerate((0, 6, 7, 13), 1):
        play.tap(*hand(n))
        assert play.wait("pick", count)["id"] == held[n]
    counter = play.width * .53, play.height * .474
    play.tap(*counter)
    assert play.wait("pick", 5)["id"].startswith("c")
    play.tap(play.width / 2, play.height * .2)  # the opposite player is no piece
    x, y = play.width * .8, play.height * .5
    play.touch("Start", [(x, y)])
    for step in range(1, 11):
        play.touch("Move", [(x - play.width * .05 * step, y)])
        play.page.wait_for_timeout(16)
    play.touch("End")
    play.page.wait_for_timeout(500)
    turned = difference(front, play.shot("turned"))
    assert turned > 5, f"the drag did not turn the view: {turned}"
    play.tap(play.width * .92, play.height * .115)
    play.page.wait_for_timeout(1200)
    back = difference(front, play.shot("front-again"))
    assert back < 1.5, f"the button did not bring the front back: {back}"
    assert len(play.log("pick")) == 5, "a drag or a tap beside the pieces chose something"

    play.page.evaluate("fetch('/next.json').then(r => r.json()).then(next => say('show', next))")
    play.page.wait_for_timeout(300)
    play.shot("moving")
    play.page.wait_for_timeout(900)
    play.shot("moved")
    play.tap(*hand(13))  # that piece is on the table now
    play.page.wait_for_timeout(300)
    assert len(play.log("pick")) == 5
    play.page.evaluate("say('leave')")
    play.page.wait_for_timeout(1500)
    left = difference(shelves, play.shot("left"))
    assert left < 2, f"the player is not at the shelves: {left}"
    play.use()
    play.wait("activate", 2)
    play.page.evaluate("openTable()")
    assert play.wait("staged", 2)["ok"], "a second game does not open"


def desktop(play):
    """Keyboard and mouse: pointer lock, menu keys, and a lift that waits for the pause."""
    keys = play.page.keyboard
    play.enter([ADVENTURE, *GAMES], "solace:painting")
    play.page.mouse.click(640, 400)
    play.page.wait_for_timeout(500)
    assert play.locked()
    facing = play.shot("entered")
    play.page.mouse.move(641, 400)
    play.page.wait_for_timeout(300)
    turned = difference(facing, play.shot("painting"))
    assert turned < 2, f"the first mouse move threw the view: {turned}"
    keys.press("f")
    assert play.wait("activate")["pointId"] == "adventure:worlds"
    play.page.wait_for_timeout(300)
    assert not play.locked(), "the mouse is still captured"
    play.page.click("#close")
    play.page.wait_for_timeout(600)
    resumed = play.shot("resumed")
    play.page.mouse.move(900, 300)
    play.page.wait_for_timeout(300)
    turned = difference(resumed, play.shot("resumed-mouse"))
    assert turned < 2, f"the first mouse move after a pause threw the view: {turned}"
    keys.down("s")
    play.page.wait_for_timeout(500)
    keys.up("s")
    assert difference(resumed, play.shot("walked")) > 2, "no keyboard after resume"

    play.page.evaluate("leave()")
    play.enter(GAMES, "solace:cabinet")
    play.page.mouse.click(640, 400)
    play.page.wait_for_timeout(400)
    keys.press("f")
    assert play.wait("list")["kind"] == "game"
    assert not play.log("activate")
    keys.press("Tab")
    assert play.wait("menu") == {"type": "anify.scene.menu", "v": 1}

    play.page.evaluate("leave()")
    play.enter([ADVENTURE], "solace:lobby")
    play.page.mouse.click(20, 400)
    play.page.wait_for_timeout(400)
    play.page.mouse.move(1049, 400, steps=10)  # half a turn, from the street to the lift
    play.page.wait_for_timeout(400)
    shut = play.shot("lift-shut")
    keys.press("f")  # the lift needs eight seconds to come down
    play.page.wait_for_timeout(1500)
    play.page.evaluate("say('pause')")
    play.page.wait_for_timeout(9000)
    assert difference(shut, play.shot("lift-paused")) < 2, "the lift moved during the pause"
    play.page.evaluate("say('resume')")
    play.page.wait_for_timeout(8500)
    opened = difference(shut, play.shot("lift-open"))
    assert opened > 4, f"the lift never came after the pause: {opened}"


def capture(play):
    """A key takes the mouse, the layer that asks for it, and the lock that comes back by itself without a flash of the layer."""
    keys, page = play.page.keyboard, play.page
    play.enter([ADVENTURE, *GAMES], "solace:painting")
    play.until(play.layer, "no layer over a scene without the mouse")
    first = play.scene.evaluate("layers[0]")
    assert first["cover"] == "lifted" and first["wanted"], f"the layer came too early: {first}"
    page.evaluate("frame.focus()")
    play.until(lambda: play.layer().split("\n")[0] == "点击画面或按 WASD 继续", "the layer does not name the keys")
    assert play.layer().endswith("之后按住 Left Alt 显示鼠标，按 Esc 打开菜单"), play.layer()
    play.paint()
    asked = play.shot("zh")
    for key in ("f", "h", "Tab", "Escape", "Control"):
        keys.press(key)
    page.mouse.move(200, 200)
    page.mouse.move(1000, 600, steps=5)
    page.mouse.wheel(0, 200)
    page.wait_for_timeout(500)
    through = difference(asked, play.shot("zh-after-input"))
    assert through < .5 and not play.locked() and not play.log("activate") and not play.log("menu"), f"the layer let something through: {through}"
    page.evaluate("say('language', {language: 'en'})")
    play.until(lambda: play.layer().startswith("Click the scene or press WASD"), "no English")
    play.paint()
    play.shot("en")
    for width, language in ((320, "en"), (320, "zh")):
        page.evaluate("([w, l]) => { document.documentElement.style.setProperty('--w', w + 'px'); say('language', {language: l}); }", [width, language])
        page.wait_for_timeout(700)
        wide = play.scene.evaluate("Array.from(document.querySelectorAll('#ask-mouse p'), p => { const {left, right} = p.getBoundingClientRect(); return [left, right, innerWidth]; })")
        assert all(left >= 0 and right <= inner == width for left, right, inner in wide), wide
        play.shot(f"narrow-{language}")
    page.evaluate("document.documentElement.style.setProperty('--w', '1280px')")
    page.wait_for_timeout(700)

    # Walk back from the painting with the key that took the mouse, and stand still when it is up.
    keys.down("s")
    play.until(play.locked, "a walking key did not take the mouse")
    page.wait_for_timeout(100)
    assert not play.layer()
    start = play.shot("captured")
    page.wait_for_timeout(500)
    keys.up("s")
    page.wait_for_timeout(500)
    walked = play.shot("walked")
    assert difference(start, walked) > 2, "the key that took the mouse did not walk"
    page.wait_for_timeout(500)
    stuck = difference(walked, play.shot("stopped"))
    assert stuck < .5, f"the key stayed down: {stuck}"

    # The browser ends the lock on Escape, and the host opens its settings. Closed at once, the browser still refuses the mouse.
    play.scene.evaluate("layers.length = 0; standIn.escape()")
    play.wait("menu")
    play.say("pause")
    page.wait_for_timeout(600)
    assert not play.scene.evaluate("layers.length"), "the layer lies under the settings of the host"
    play.say("resume")
    page.evaluate("frame.focus()")
    play.until(play.layer, "no layer after the settings")
    assert not play.locked()
    # A button of the host takes the focus. That is no lost lock, so the scene asks for no settings and the host keeps its button.
    page.evaluate("site.hidden = false")
    page.click("#site")
    page.wait_for_timeout(600)
    assert page.evaluate("hits") == 1 and len(play.log("menu")) == 1, "the scene asked for the settings when the player used the host"
    page.evaluate("frame.focus()")
    page.wait_for_timeout(1300)
    keys.press("ArrowUp")
    play.until(play.locked, "the next key did not take the mouse")
    page.wait_for_timeout(300)
    assert not play.layer() and len(play.log("menu")) == 1

    # The lock comes back by itself after a panel of the host.
    play.scene.evaluate("layers.length = 0")
    page.evaluate("say('pause'); cover.hidden = false")
    page.wait_for_timeout(700)
    assert not play.locked()
    page.click("#close")
    play.until(play.locked, "the lock did not come back after a panel of the host")
    page.wait_for_timeout(500)
    assert not play.scene.evaluate("layers.length"), "the layer flashed around a panel of the host"


def pointer(play):
    """Left Alt frees the mouse for the scene and for the host, and a gamepad or a table needs none."""
    keys, page = play.page.keyboard, play.page
    play.enter(GAMES[:1], "solace:cabinet")
    page.mouse.click(640, 400)
    play.until(play.locked, "a click did not take the mouse")
    page.wait_for_timeout(500)
    play.scene.evaluate("layers.length = 0")
    keys.down("Alt")
    play.until(lambda: not play.locked(), "Left Alt did not free the mouse", 1)
    page.wait_for_timeout(200)
    still = play.shot("alt")
    assert play.scene.evaluate("canvas.style.cursor") != "none", "no pointer while Left Alt is held"
    page.mouse.move(200, 300)
    page.mouse.move(1000, 600, steps=8)
    page.mouse.click(1000, 600)
    page.wait_for_timeout(500)
    turned = difference(still, play.shot("alt-after-mouse"))
    assert turned < 1 and not play.locked(), f"the view turned while Left Alt was held: {turned}"
    keys.up("Alt")
    play.until(play.locked, "the mouse was not captured again")
    page.wait_for_timeout(500)
    assert not play.scene.evaluate("layers.length"), "the layer flashed around Left Alt"

    # A click in the host takes the focus along, and the frame never sees the key come up.
    page.evaluate("site.hidden = false")
    keys.down("Alt")
    play.until(lambda: not play.locked(), "Left Alt did not free the mouse", 1)
    page.click("#site")
    play.until(play.layer, "no layer after the focus went to the host")
    assert page.evaluate("hits") == 1 and not play.locked(), "the scene took the mouse away from the host"
    keys.up("Alt")
    play.until(lambda: play.layer().split("\n")[0] == "点击画面继续", "the layer names keys that go to the host")
    play.paint()
    play.shot("alt-host")
    page.evaluate("frame.focus()")
    play.until(lambda: play.layer().split("\n")[0] == "点击画面或按 WASD 继续", "the layer does not name the keys again")
    page.mouse.click(640, 400)
    play.until(play.locked, "a click did not take the mouse back")
    page.wait_for_timeout(400)
    before = play.shot("alt-over")
    page.mouse.move(900, 400, steps=5)
    page.wait_for_timeout(500)
    turned = difference(before, play.shot("alt-over-mouse"))
    assert turned > 2, f"the scene stayed in pointer mode: {turned}"
    page.mouse.move(640, 400, steps=5)

    # Whoever plays with a gamepad has no use for the layer, until they take the mouse or the keyboard again.
    keys.down("Alt")
    play.until(lambda: not play.locked(), "Left Alt did not free the mouse", 1)
    page.click("#site")
    keys.up("Alt")
    play.until(play.layer, "no layer before the gamepad")
    push = """([axis, button]) => { window.pad = {id: 'test', index: 0, connected: true, mapping: 'standard', axes: [0, axis, 0, 0],
        buttons: Array.from({length: 17}, (_, i) => ({pressed: i === button, value: +(i === button)}))}; }"""
    play.scene.evaluate(push, [1, -1])
    play.until(lambda: not play.layer(), "the layer stays for a gamepad")
    here = play.shot("gamepad")
    page.wait_for_timeout(700)
    assert difference(here, play.shot("gamepad-walked")) > 2, "the gamepad did not walk"
    assert play.log("device")[-1]["device"] == "gamepad"
    play.scene.evaluate(push, [0, -1])
    page.wait_for_timeout(700)
    assert not play.layer()
    page.evaluate("frame.focus()")
    keys.press("Shift")
    play.until(play.layer, "no layer after the gamepad was put down")
    keys.press("w")
    play.until(play.locked, "no lock after the gamepad was put down")

    # While the host holds the scene, it hears the gamepad from here.
    play.say("pause")
    for button, key in ((13, "next"), (12, "previous"), (0, "press"), (1, "back")):
        page.wait_for_timeout(100)
        count = len(play.log("button"))
        play.scene.evaluate(push, [0, button])
        assert play.wait("button", count + 1)["key"] == key
        play.scene.evaluate(push, [0, -1])
    play.say("resume")

    page.evaluate("leave()")
    play.enter(GAMES[:1], "solace:cabinet")
    page.evaluate("frame.focus()")
    keys.press("ArrowUp")
    play.until(play.locked, "a walking key did not take the mouse")
    play.scene.evaluate("layers.length = 0")
    keys.press("f")
    play.wait("activate")
    page.evaluate("openTable()")
    assert play.wait("staged")["ok"]
    page.click("#close")
    page.wait_for_timeout(1500)
    play.shot("table")
    assert not play.locked() and not play.scene.evaluate("layers.length"), "the layer lies over the table"


def guard(play):
    """Without a listed host nothing changes: no bridge, no entrances, the normal game."""
    page, scene = play.page, play.args.scene
    page.evaluate("s => { frame = document.createElement('iframe'); frame.src = s; document.body.append(frame); }", scene)
    page.wait_for_timeout(1500)
    assert not any(f.url.startswith(scene) and f.evaluate("!!document.getElementById('canvas')") for f in page.frames), \
        "an unlisted host could frame the scene"
    page.goto(scene + "/index.html?host=" + scene)
    page.wait_for_function("document.body.dataset.cover === 'lifted'", timeout=90000)
    page.wait_for_timeout(900)
    assert page.evaluate("canvas.solaceScene === undefined && window.parent === window")
    assert play.page_text(page) == ["steps", "art", "corner"], "the page on its own lost its text"
    play.check_stand_in(page)
    start = play.shot("standalone")
    play.page.mouse.click(640, 400)
    play.page.keyboard.down("w")
    page.wait_for_timeout(600)
    play.page.keyboard.up("w")
    assert difference(start, play.shot("standalone-walk")) > 2


SCENARIOS = dict(painting=painting, cabinet=cabinet, room=room, create=create, chair=chair, table=table, desktop=desktop, capture=capture, pointer=pointer, guard=guard)

if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("scenario", choices=SCENARIOS)
    parser.add_argument("output", type=Path)
    parser.add_argument("--scene", default="http://127.0.0.1:19178")
    parser.add_argument("--host-port", type=int, default=19179)
    parser.add_argument("--room", type=Path, default=Path(__file__).resolve().parents[4] / "rooms/pink-room")
    parser.add_argument("--table", type=Path, help="folder from stage_sample.py, for the chair, table and pointer scenarios")
    parser.add_argument("--size", default="390x844", help="of the frame in the chair scenario")
    args = parser.parse_args()
    args.output.mkdir(parents=True, exist_ok=True)
    host = ThreadingHTTPServer(("127.0.0.1", args.host_port), HostPage)
    host.room, host.table = args.room, args.table
    threading.Thread(target=host.serve_forever, daemon=True).start()
    with sync_playwright() as pw:
        # Emulated density breaks the size of a cross-process frame, so the browser itself runs at double density.
        size = tuple(int(n) for n in args.size.split("x")) if args.scenario == "chair" else None
        phone = args.scenario in ("painting", "cabinet", "room", "create", "table") or bool(size and size[0] < size[1])
        args.size, args.density = (size or (430, 932), 2) if phone else (size or (1280, 800), 1)
        chrome = pw.chromium.launch(channel="chrome", args=["--no-proxy-server", "--mute-audio"] + (
            ["--force-device-scale-factor=2", "--window-size=520,1100", "--touch-events=enabled"] if phone else []))
        context = chrome.new_context(no_viewport=True, has_touch=True) if phone else \
            chrome.new_context(viewport=dict(width=args.size[0], height=args.size[1]))
        context.add_init_script(WATCH)
        page = context.new_page()
        messages = []
        page.on("console", lambda m: messages.append(m.text))
        page.on("pageerror", lambda e: messages.append("PAGEERROR " + str(e)))
        page.goto(f"http://localhost:{args.host_port}/")
        started = time.time()
        try:
            play = Play(page, args)
            SCENARIOS[args.scenario](play)
            assert not phone or not play.scene.evaluate("layers.length"), "the layer that asks for a mouse came on a phone"
            assert not [m for m in messages if m.startswith("PAGEERROR")], messages
            print(f"PASS {args.scenario} {time.time() - started:.0f}s")
        except BaseException:
            page.screenshot(path=args.output / f"{args.scenario}-failure.png")
            raise
        finally:
            for frame in page.frames:
                messages.append(f"STANDIN {frame.url} {frame.evaluate('window.standIn?.log')}")
            (args.output / f"{args.scenario}.log").write_text("\n".join(messages))
            chrome.close()
