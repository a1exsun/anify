import path from "node:path";
import { test as base, expect } from "@playwright/test";
import type { Frame, FrameLocator, Page, TestInfo } from "@playwright/test";
import { serve } from "./server.ts";

const EVIDENCE = path.join(import.meta.dirname, "../evidence");

type Servers = Awaited<ReturnType<typeof serve>>;
type Root = Page | FrameLocator;
/** What host.html leaves on its window. */
type Host = Window & { log: unknown[]; port: MessagePort; readyCount: number; readyMessage: unknown; readyOrigin: string };

const test = base.extend<object, { servers: Servers }>({
  servers: [async ({}, use) => { const s = await serve(); await use(s); await s.close(); }, { scope: "worker" }],
  // Any page error, console error or request outside the packaged files fails the test.
  page: async ({ page, servers }, use) => {
    const problems: string[] = [];
    page.on("pageerror", (e) => problems.push(e.message));
    page.on("console", (m) => { if (["error", "warning"].includes(m.type())) problems.push(m.text()); });
    page.on("request", (r) => {
      const url = new URL(r.url());
      const origins = [servers.gameUrl, servers.hostUrl].map((u) => new URL(u).origin);
      if (!origins.includes(url.origin) || !["/", "/index.html", "/game.js", "/game.css", "/favicon.ico"].includes(url.pathname)) problems.push(r.url());
    });
    // Fully manual time: nothing advances unless a test says so.
    await page.clock.install({ time: 0 });
    await page.clock.pauseAt(1000);
    await use(page);
    expect(problems.filter((p) => !/favicon|404/.test(p))).toEqual([]);
  },
});

const button = (root: Root, name: string) => root.getByRole("button", { name, exact: true });
const hand = (root: Root) => root.getByRole("group", { name: "手牌", exact: true }).getByRole("button", { name: /^手牌 \d+：/ });
const log = (root: Root) => root.getByRole("log");
const shot = (page: Page, info: TestInfo, name: string) => page.screenshot({ path: path.join(EVIDENCE, `${info.project.name}-${name}.png`) });

/** Advance fake time until it is the player's turn to discard, declining every call. */
async function untilMyTurn(page: Page, root: Root) {
  for (let i = 0; i < 200; i++) {
    await page.clock.runFor(400);
    if (await button(root, "过").isVisible()) await button(root, "过").click();
    if (/^轮到你/.test(await root.locator("#status").innerText())) return;
    if (await root.locator("#result").isVisible()) throw new Error("hand ended early");
  }
  throw new Error("no turn");
}

async function discard(page: Page, root: Root) {
  const tile = hand(root).and(root.locator(":enabled")).last();
  const name = (await tile.getAttribute("aria-label"))!.replace(/^手牌 \d+：|（.*$/g, "");
  await tile.click();
  await expect(tile).toHaveAttribute("aria-pressed", "true");
  await button(root, "出牌").click();
  await page.clock.runFor(5);
  await expect(log(root).locator("li[data-event=dapai][data-seat='0']").last()).toContainText(`你 打出 ${name}`);
  return name;
}

/** Play in the page itself, so a whole match takes seconds. */
const autoplay = (page: Page | Frame) => page.evaluate(() => {
  const q = <T extends HTMLElement>(s: string) => document.querySelector<T>(s)!;
  if (!q("#result").hidden || !q("#final").hidden) return "stop";
  const win = [...document.querySelectorAll<HTMLButtonElement>("#actions button")].find((b) => /^(自摸|荣和)/.test(b.textContent!));
  const pass = [...document.querySelectorAll<HTMLButtonElement>("#actions button")].find((b) => b.textContent === "过");
  if (win) win.click();
  else if (pass) pass.click();
  else if (q("#status").textContent!.startsWith("轮到你")) {
    [...document.querySelectorAll<HTMLButtonElement>("#hand button")].filter((b) => !b.hidden && !b.disabled).pop()!.click();
    q("#discard").click();
  }
  return "play";
});

/** `root` is the page or frame holding the game; `page` owns the clock. */
async function finishHand(root: Page | Frame, page: Page) {
  for (let i = 0; i < 400; i++) {
    if (await autoplay(root) === "stop") return;
    await page.clock.runFor(1500);
  }
  throw new Error("hand did not finish");
}

test("standalone: opens on the start page, plays a discard, hides every other hand", async ({ page, servers }, info) => {
  await page.goto(`${servers.gameUrl}?seed=standalone`);
  await expect(button(page, "开始对局")).toBeVisible();
  await expect(page.getByText("刷新、返回或退出后会丢失")).toBeVisible();
  await expect(button(page, "返回探索")).toBeHidden();
  await shot(page, info, "start");
  await button(page, "开始对局").click();
  await untilMyTurn(page, page);
  await expect(hand(page)).toHaveCount(14);
  await expect(button(page, "出牌")).toBeDisabled();
  await discard(page, page);
  await expect(page.locator("#felt .reveal")).toHaveCount(0);
  await expect(page.locator("#felt [aria-label=暗牌]")).toHaveCount(0);
  expect(await page.evaluate(() => {
    const clean = document.body.appendChild(document.createElement("iframe"));
    const names = Object.getOwnPropertyNames(window).filter((k) => !(k in clean.contentWindow!) && !/^(__|\d)/.test(k));
    clean.remove();
    return names;
  })).toEqual([]);
  await shot(page, info, "table");
});

test("standalone: whole match, result, step and autoplay replay, restart", async ({ page, servers }, info) => {
  await page.goto(`${servers.gameUrl}?seed=e2e-match`);
  await button(page, "开始对局").click();
  let hands = 0;
  for (; hands < 30; hands++) {
    await finishHand(page, page);
    if (await page.locator("#final").isVisible()) break;
    if (hands === 0) {
      await shot(page, info, "result");
      await button(page, "回放本局").click();
      const status = page.locator("#replay-status");
      await expect(status).toContainText(/^第 1 \/ \d+ 步：东一局开始/);
      await expect(page.locator("#replay-felt .reveal")).toHaveCount(4);
      await button(page, "下一步").click();
      await button(page, "下一步").click();
      const third = await status.innerText();
      await button(page, "上一步").click();
      await expect(status).toContainText(/^第 2 /);
      await button(page, "下一步").click();
      await expect(status).toHaveText(third);
      await button(page, "播放").click();
      await page.clock.runFor(700 * 5);
      await expect(status).toContainText(/^第 8 /);
      await button(page, "暂停").click();
      await page.clock.runFor(10_000);
      await expect(status).toContainText(/^第 8 /);
      await page.getByRole("slider").fill("30");
      await expect(status).toContainText(/^第 30 /);
      await shot(page, info, "replay");
      await button(page, "结尾").click();
      await expect(status).toContainText(/和|流局/);
      await expect(button(page, "下一步")).toBeDisabled();
      await button(page, "关闭回放").click();
    }
    await button(page, "继续").click();
    await page.clock.runFor(50);
  }
  await expect(page.getByRole("heading", { name: /终局：你是第 [1-4] 名/ })).toBeVisible();
  await shot(page, info, "final");
  await button(page, "查看牌谱").click();
  await expect(page.locator("#replay-round option")).toHaveCount(hands);
  await page.locator("#replay-round").selectOption({ index: hands - 1 });
  await button(page, "结尾").click();
  await expect(page.locator("#replay-status")).not.toContainText("失败");
  await button(page, "关闭回放").click();
  await button(page, "再来一场").click();
  await untilMyTurn(page, page);
  await discard(page, page);
});

test("a match is silent until the player turns the sound on", async ({ page, servers }) => {
  await page.addInitScript(() => {
    const made: AudioContext[] = [];
    Object.assign(window, { made });
    window.AudioContext = class extends AudioContext { constructor() { super(); made.push(this); } };
  });
  const states = () => page.evaluate(() => (window as unknown as { made: AudioContext[] }).made.map(({ state }) => state));
  await page.goto(`${servers.gameUrl}?seed=e2e-match`);
  const sound = button(page, "声音");
  await expect(sound).toHaveAttribute("aria-pressed", "false");
  await button(page, "开始对局").click();
  await untilMyTurn(page, page);
  await discard(page, page);
  expect(await states()).toEqual([]);
  await sound.click();
  await expect(sound).toHaveAttribute("aria-pressed", "true");
  await expect.poll(states).toEqual(["running"]);
  await sound.click();
  await expect.poll(states).toEqual(["suspended"]);
});

async function openHost(page: Page, servers: Servers, seed = "embedded") {
  await page.goto(`${servers.hostUrl}&seed=${seed}`);
  await expect.poll(() => page.evaluate(() => (window as unknown as Host).readyCount)).toBe(1);
  return page.frameLocator("iframe");
}
const send = (page: Page, data: unknown) => page.evaluate((d) => (window as unknown as Host).port.postMessage(d), data);
const start = { type: "anify.game.start", v: 1 };
const pause = { type: "anify.game.pause", v: 1 };
const resume = { type: "anify.game.resume", v: 1 };
const exit = { type: "anify.game.exit", v: 1 };
/** Let posted messages reach the frame. */
const settle = async (page: Page) => { for (let i = 0; i < 3; i++) await page.evaluate(() => new Promise((r) => { const c = new MessageChannel(); c.port1.onmessage = r; c.port2.postMessage(0); })); await page.clock.runFor(1); };

test("embedded: waits for a valid start, ignores bad and repeated messages, exit can be cancelled", async ({ page, servers }, info) => {
  const game = await openHost(page, servers);
  expect(await page.evaluate(() => { const { readyMessage, readyOrigin } = window as unknown as Host; return [readyMessage, readyOrigin]; })).toEqual([{ type: "anify.game.ready", v: 1 }, "null"]);
  for (const bad of [null, "anify.game.start", {}, { type: "anify.game.start" }, { type: "anify.game.start", v: 2 }, { type: "other", v: 1 }]) await send(page, bad);
  // A start sent on the window instead of the port must not count.
  await page.evaluate((m) => document.querySelector("iframe")!.contentWindow!.postMessage(m, "*"), start);
  await settle(page);
  await expect(game.getByRole("status")).toHaveText("正在等待探索页开始游戏…");
  await expect(button(game, "开始对局")).toBeHidden();
  await send(page, start);
  await button(game, "开始对局").click();
  await untilMyTurn(page, game);
  await discard(page, game);
  await untilMyTurn(page, game);
  const before = await log(game).innerText();
  await send(page, start);
  await send(page, start);
  await settle(page);
  expect(await log(game).innerText()).toBe(before);
  await shot(page, info, "embedded");
  const normal = page.viewportSize()!;
  await page.setViewportSize({ width: 320, height: 568 });
  for (const name of ["不鸣牌", "规则", "声音", "返回探索"]) {
    const box = (await button(game, name).boundingBox())!;
    expect(box.x >= 0 && box.x + box.width <= 320 && box.height >= 44, name).toBe(true);
  }
  await expect(game.locator("#round-info")).toBeInViewport({ ratio: 1 });
  expect(await page.frames()[1]!.evaluate(() => { const p = document.querySelector("#round-info")!; return p.scrollWidth - p.clientWidth; })).toBeLessThanOrEqual(0);
  await page.setViewportSize(normal);

  for (let round = 1; round <= 2; round++) {
    await button(game, "返回探索").click();
    await expect.poll(() => page.evaluate(() => (window as unknown as Host).log)).toEqual(Array(round).fill(exit));
    await send(page, pause);
    await settle(page);
    await page.clock.runFor(60_000);
    expect(await log(game).innerText()).toBe(before);
    await send(page, resume);
    await settle(page);
    expect(await log(game).innerText()).toBe(before);
  }
  await discard(page, game);
  await untilMyTurn(page, game);
  expect(await page.evaluate(() => { const { readyCount, log } = window as unknown as Host; return [readyCount, log.length]; })).toEqual([1, 2]);
});

test("embedded: hidden page and host pause are independent and freeze play, input and replay", async ({ page, servers }) => {
  const game = await openHost(page, servers, "pausing");
  await send(page, start);
  await button(game, "开始对局").click();
  await untilMyTurn(page, game);
  const frame = page.frames()[1]!;
  // Headless pages never become hidden for real, so the property is simulated here.
  const setHidden = (hidden: boolean) => frame.evaluate((h) => {
    Object.defineProperty(document, "hidden", { configurable: true, get: () => h });
    document.dispatchEvent(new Event("visibilitychange"));
  }, hidden);
  const state = () => frame.evaluate(() => document.querySelector("main")!.innerText + document.querySelectorAll("#log li").length + document.querySelector("#hand [aria-pressed=true]"));
  const poke = () => frame.evaluate(() => document.querySelectorAll<HTMLElement>("button:not([hidden])").forEach((b) => { if (b.offsetParent) b.click(); }));
  const frozen = async () => {
    const before = await state();
    await poke();
    await page.clock.runFor(60_000);
    expect(await state()).toBe(before);
    expect(await page.evaluate(() => (window as unknown as Host).log)).toEqual([]);
  };

  // Computers are about to act: pause in every order, with duplicates.
  await discard(page, game);
  await page.clock.runFor(100);
  await send(page, pause); await send(page, pause); await settle(page);
  await frozen();
  await setHidden(true); await frozen();
  await send(page, resume); await send(page, resume); await settle(page);
  await frozen();
  await send(page, pause); await settle(page);
  await setHidden(false); await setHidden(false);
  await frozen();
  const held = await game.locator("#log li").count();
  await send(page, resume); await settle(page);
  expect(await game.locator("#log li").count()).toBe(held);
  await page.clock.runFor(200);
  expect(await game.locator("#log li").count() - held, "no catch-up burst").toBeLessThanOrEqual(1);
  await untilMyTurn(page, game);

  // My own turn: the prompt survives a pause and still works.
  await setHidden(true); await frozen(); await setHidden(false);
  await discard(page, game);

  // Replay obeys the same rule.
  await finishHand(frame, page);
  await button(game, "回放本局").click();
  await button(game, "播放").click();
  await page.clock.runFor(1500);
  const status = game.locator("#replay-status");
  await expect(status).toContainText(/^第 3 /);
  await send(page, pause); await settle(page);
  await frozen();
  await setHidden(true); await send(page, resume); await settle(page);
  await frozen();
  await setHidden(false);
  await page.clock.runFor(699);
  await expect(status).toContainText(/^第 3 /);
  await page.clock.runFor(1);
  await expect(status).toContainText(/^第 4 /);
});

test("keyboard alone can start, pick a tile and discard; rules pause the table", async ({ page, servers }, info) => {
  await page.goto(`${servers.gameUrl}?seed=keys`);
  await button(page, "开始对局").focus();
  await page.keyboard.press("Enter");
  await untilMyTurn(page, page);
  const tile = hand(page).and(page.locator(":enabled")).first();
  await tile.focus();
  await page.keyboard.press("Space");
  await expect(tile).toHaveAttribute("aria-pressed", "true");
  await button(page, "出牌").focus();
  await page.keyboard.press("Enter");
  await page.clock.runFor(5);
  const count = await page.locator("#log li").count();
  await button(page, "规则").click();
  await page.clock.runFor(30_000);
  await shot(page, info, "rules");
  await button(page, "关闭规则").click();
  expect(await page.locator("#log li").count()).toBe(count);
});

for (const [width, height] of [[320, 568], [375, 667], [430, 932], [568, 320], [667, 375], [844, 390], [768, 1024], [1280, 720], [1920, 1080]] as const) {
  test(`layout ${width}x${height}: nothing is cut off and targets stay large`, async ({ page, servers }, info) => {
    test.skip(info.project.name !== "desktop", "viewport is set here");
    await page.setViewportSize({ width, height });
    await page.goto(`${servers.gameUrl}?seed=layout`);
    await button(page, "开始对局").click();
    let worst = 0;
    for (let i = 0; i < 60; i++) {
      await page.clock.runFor(1500);
      if (await autoplay(page) === "stop") break;
      worst = Math.max(worst, await page.evaluate(() => Math.max(...[...document.querySelectorAll("#felt .laid")].map((z) => z.scrollHeight - z.clientHeight))));
      expect(await page.evaluate(() => [...document.querySelectorAll("#felt .zone")].every((z) => {
        const last = z.querySelector(".river li:last-child");
        return !last || last.getBoundingClientRect().bottom <= z.getBoundingClientRect().bottom + 1;
      })), "the newest discard is always visible").toBe(true);
    }
    // The smallest phones scroll a seat that has both melds and a long river.
    if (Math.min(width, height) > 320) expect(worst, "discards fit their area").toBeLessThanOrEqual(2);
    const boxes = await page.evaluate(() => [document.documentElement.scrollWidth - innerWidth, document.documentElement.scrollHeight - innerHeight]);
    expect(Math.max(...boxes)).toBeLessThanOrEqual(0);
    await page.goto(`${servers.gameUrl}?seed=layout`);
    await button(page, "开始对局").click();
    await untilMyTurn(page, page);
    await page.screenshot({ path: path.join(EVIDENCE, `layout-${width}x${height}.png`) });
    for (const target of [...await hand(page).all(), button(page, "出牌")]) {
      const box = (await target.boundingBox())!;
      expect(box.x >= 0 && box.y >= 0 && box.x + box.width <= width && box.y + box.height <= height).toBe(true);
      expect(Math.min(box.width, box.height)).toBeGreaterThanOrEqual(width === 568 ? 29 : 34);
    }
  });
}

test("320x500, the smallest phone below the bar of the host: every seat keeps its wind, name, points and riichi mark", async ({ page, servers }, info) => {
  test.skip(info.project.name !== "desktop", "viewport is set here");
  await page.setViewportSize({ width: 320, height: 500 });
  await page.goto(`${servers.gameUrl}?seed=layout`);
  await button(page, "开始对局").click();
  let scrolled = 0, riichi = 0;
  for (let hands = 0; hands < 4;) {
    await page.clock.runFor(400);
    const seats = await page.evaluate(() => [...document.querySelectorAll("#table:not([hidden]) .zone")].map((zone) => {
      const area = zone.getBoundingClientRect();
      const parts = [...zone.querySelectorAll("header > .wind, header > .name, header > em, header > output")];
      return {
        riichi: !!zone.querySelector("header > em"),
        scrolled: zone.querySelector(".laid")!.scrollTop > 0,
        hidden: parts.filter((part) => {
          const box = part.getBoundingClientRect();
          return box.top < area.top || box.bottom > area.bottom || box.left < area.left || box.right > area.right || part.scrollWidth > part.clientWidth + 1;
        }).map((part) => part.textContent),
      };
    }));
    for (const seat of seats) {
      expect(seat.hidden).toEqual([]);
      scrolled += Number(seat.scrolled);
      riichi += Number(seat.riichi);
    }
    if (await autoplay(page) === "stop") { hands++; await button(page, "继续").click(); }
  }
  expect([scrolled > 0, riichi > 0], "the match had long rivers and a riichi").toEqual([true, true]);
  await shot(page, info, "smallest");
});

/** Text that leaves its box or the screen, and in English any Chinese that a player can read or hear. */
const wrongText = (game: Frame, language: string) => game.evaluate((language) => {
  const wrong: string[] = [];
  for (const node of document.querySelectorAll<HTMLElement>("body *:not(svg, svg *, .shout)")) {
    if (!node.checkVisibility()) continue;
    const own = [...node.childNodes].filter((child) => child.nodeType === Node.TEXT_NODE).map((child) => child.nodeValue!.trim()).join("");
    const words = `${own} ${node.getAttribute("aria-label") ?? ""} ${node.title}`;
    if (language === "en" && /[\u3001-\u30ff\u4e00-\u9fff\uff00-\uffef]/.test(words)) wrong.push(`Chinese: ${words}`);
    if (!own) continue;
    const range = document.createRange();
    range.selectNodeContents(node);
    const { left, right } = range.getBoundingClientRect();
    if (left < -1 || right > innerWidth + 1 || node.scrollWidth > node.clientWidth + 1 && getComputedStyle(node).display !== "inline") wrong.push(`cut off: ${own}`);
    if (node.localName === "button" && range.getClientRects().length > node.childNodes.length * 2) wrong.push(`broken line: ${own}`);
  }
  return wrong;
}, language);

for (const [language, width, height] of [["zh", 390, 844], ["en", 390, 844], ["en", 375, 667], ["en", 360, 640], ["en", 844, 390]] as const) {
  test(`${language} at ${width}x${height}: every page of a match is in that language and no text is cut off`, async ({ page, servers }, info) => {
    test.skip(info.project.name !== "phone", "viewport is set here");
    await page.setViewportSize({ width, height });
    await page.emulateMedia({ reducedMotion: "reduce" });
    await openHost(page, servers, "en-140");
    await send(page, { ...start, language });
    await settle(page);
    const game = page.frames()[1]!;
    const seen = new Set<string>();
    let othersInRiichi = 0;
    const look = async (name: string) => {
      expect(await wrongText(game, language), name).toEqual([]);
      othersInRiichi += await game.locator("#felt .zone:not(.self) em").count();
      if (seen.has(name)) return;
      seen.add(name);
      await page.screenshot({ path: path.join(EVIDENCE, `${language}-${width}-${name}.png`) });
    };
    const press = (id: string) => game.locator(`#${id}`).click();
    await look("start");
    await press("open-rules");
    await look("rules");
    await press("close-rules");
    await press("begin");
    for (const pressed of ["true", "false"]) {
      await press("skip-calls");
      await press("sound");
      await expect(game.locator("#skip-calls")).toHaveAttribute("aria-pressed", pressed);
      await look("switches");
    }
    for (let steps = 0; !await game.locator("#final").isVisible(); steps++) {
      expect(steps).toBeLessThan(2000);
      await page.clock.runFor(1500);
      if (await game.locator("#result").isVisible()) {
        await look(await game.locator(".win .yaku").count() ? "result-win" : "result-draw");
        if (!seen.has("replay")) {
          await press("review");
          await press("replay-play");
          await page.clock.runFor(700 * 20);
          await look("replay");
          await press("replay-close");
        }
        await press("continue");
        continue;
      }
      // Wins and riichi are taken, calls are passed, and otherwise the drawn tile goes.
      const state = await game.evaluate(() => {
        const buttons = [...document.querySelectorAll<HTMLButtonElement>("#actions button")];
        const discard = [...document.querySelectorAll<HTMLButtonElement>("#hand button")].filter((b) => !b.hidden && !b.disabled).pop();
        const strong = buttons.find((b) => b.className === "strong" && b.ariaPressed !== "true");
        const mine = document.querySelector("#hand.my-turn");
        const next = strong ?? (mine ? discard : buttons.at(-1));
        next?.setAttribute("data-next", "");
        const waits = /听 |Waits:/.test(document.querySelector("#status")!.textContent!);
        return next ? strong ? "strong" : mine ? waits ? "waiting" : "turn" : "calls" : waits ? "waiting-others" : "others";
      });
      await look(state);
      await game.evaluate(() => {
        const next = document.querySelector<HTMLButtonElement>("[data-next]");
        next?.removeAttribute("data-next");
        next?.click();
        if (next?.closest("#hand")) document.querySelector<HTMLButtonElement>("#discard")!.click();
      });
    }
    await look("final");
    expect([...seen]).toEqual(expect.arrayContaining(["turn", "calls", "strong", "waiting-others", "result-win", "replay", "final"]));
    expect(othersInRiichi, "a name stood beside the riichi mark").toBeGreaterThan(0);
  });
}
