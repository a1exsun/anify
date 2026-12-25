import assert from "node:assert/strict";
import test from "node:test";

import { detectInstallTarget, type InstallTarget } from "../src/lib/installGuide.ts";

const IPHONE = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko)";
const MAC = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)";
const MAC_SAFARI = `${MAC} AppleWebKit/605.1.15 (KHTML, like Gecko) Version/27.2 Safari/605.1.15`;
const ANDROID = "Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko)";
const DESKTOP_CHROME = `${MAC} AppleWebKit/537.36 (KHTML, like Gecko) Chrome/147.0.0.0 Safari/537.36`;

const cases: [string, string, number, InstallTarget][] = [
  ["iPhone Safari", `${IPHONE} Version/27.2 Mobile/15E148 Safari/604.1`, 5, "iphoneSafari"],
  ["iPad Safari", MAC_SAFARI, 5, "ipadSafari"],
  ["iPhone Safari 26", `${IPHONE} Version/26.2 Mobile/15E148 Safari/604.1`, 5, "iphoneSafari26"],
  ["iPad Safari 26", MAC_SAFARI.replace("27.2", "26.2"), 5, "ipadSafari26"],
  ["iPhone Chrome", `${IPHONE} CriOS/147.0.0.0 Mobile/15E148 Safari/604.1`, 5, "iosChrome"],
  ["iPhone WeChat", `${IPHONE} Mobile/15E148 MicroMessenger/8.0.60(0x18003c2f) NetType/WIFI Language/zh_CN`, 5, "openInSafari"],
  ["iPhone Firefox", `${IPHONE} FxiOS/147.0 Mobile/15E148 Safari/605.1.15`, 5, "openInSafari"],
  ["Android Chrome", `${ANDROID} Chrome/147.0.0.0 Mobile Safari/537.36`, 5, "androidChrome"],
  ["Android WeChat", `${ANDROID.replace("K)", "K; wv)")} Version/4.0 Chrome/130.0.0.0 Mobile Safari/537.36 MMWEBID/1 MicroMessenger/8.0.60`, 5, "openInChrome"],
  ["Android WebView", `${ANDROID.replace("K)", "K; wv)")} Version/4.0 Chrome/147.0.0.0 Mobile Safari/537.36`, 5, "openInChrome"],
  ["desktop Chrome", DESKTOP_CHROME, 0, "desktopChrome"],
  ["Mac Safari", MAC_SAFARI, 0, "macSafari"],
  ["Mac Safari without Add to Dock", MAC_SAFARI.replace("27.2", "16.6"), 0, "unsupported"],
  ["desktop Firefox", `${MAC.replace(")", "; rv:147.0)")} Gecko/20100101 Firefox/147.0`, 0, "unsupported"],
];

test("the install guide picks its instructions from the browser, and none inside the installed app", () => {
  for (const [name, userAgent, touchPoints, expected] of cases) {
    assert.equal(detectInstallTarget(userAgent, touchPoints, false), expected, name);
  }
  assert.equal(detectInstallTarget(cases[0][1], 5, true), "installed");
});
