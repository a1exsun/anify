import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const rootSource = readFileSync(new URL('../src/routes/__root.tsx', import.meta.url), 'utf8');
const mobileViewportSource = readFileSync(new URL('../src/lib/mobileViewport.ts', import.meta.url), 'utf8');
const cssSource = readFileSync(new URL('../src/index.css', import.meta.url), 'utf8');

test('__root installs mobile viewport metrics once and cleans them up', () => {
  assert.match(rootSource, /import\s+\{\s*installMobileViewportMetrics\s*\}\s+from\s+["']@\/lib\/mobileViewport["'];/);
  assert.match(rootSource, /React\.useEffect\(\(\)\s*=>\s*installMobileViewportMetrics\(\),\s*\[\]\);/);
});

test('mobile viewport helper owns visualViewport keyboard and iPhone Safari variables', () => {
  assert.match(mobileViewportSource, /visualViewport\.addEventListener\(["']resize["'],\s*syncViewportMetrics\)/);
  assert.match(mobileViewportSource, /visualViewport\.addEventListener\(["']scroll["'],\s*syncViewportMetrics\)/);
  assert.match(mobileViewportSource, /--keyboard-inset-bottom/);
  assert.match(mobileViewportSource, /--mobile-viewport-height/);
  assert.match(mobileViewportSource, /--ios-scroll-target/);
  assert.match(mobileViewportSource, /classList\.add\(["']is-iphone-safari["']\)/);
});

test('mobile viewport helper preserves iPhone Safari scroll before scroll lock and owns cleanup', () => {
  const scrollCallIndex = mobileViewportSource.indexOf('window.scrollTo(0, scrollTarget)');
  const scrollLockIndex = mobileViewportSource.indexOf('classList.add("scroll-locked")');

  assert.notEqual(scrollCallIndex, -1);
  assert.notEqual(scrollLockIndex, -1);
  assert.ok(scrollCallIndex < scrollLockIndex);
  assert.match(mobileViewportSource, /removeEventListener/);
  assert.match(mobileViewportSource, /clearTimeout/);
  assert.match(mobileViewportSource, /cancelAnimationFrame/);
  assert.match(mobileViewportSource, /classList\.remove/);
  assert.match(mobileViewportSource, /removeProperty\(["']--keyboard-inset-bottom["']\)/);
  assert.match(mobileViewportSource, /removeProperty\(["']--mobile-viewport-height["']\)/);
});

test('global css exposes shared mobile safe-area and control variables', () => {
  assert.match(cssSource, /--mobile-safe-bottom/);
  assert.match(cssSource, /--mobile-control-bottom/);
  assert.match(cssSource, /--mobile-dock-bottom/);
  assert.match(cssSource, /--keyboard-inset-bottom/);
  assert.match(cssSource, /\.mobile-bottom-bar/);
  assert.match(cssSource, /\.mobile-overlay-frame/);
});

test('iOS keeps fixed layers off the top and bottom edge, where it takes the status bar and toolbar color', () => {
  const ios = cssSource.split('@supports (-webkit-touch-callout: none)')[1];
  assert.match(ios, /\.app-content \{\s*top: 6px;/);
  assert.match(ios, /body > \.fixed\.inset-0 \{\s*top: 6px;/);
  assert.match(ios, /\.top-nav \{\s*left: 50%;\s*right: auto;/);
  assert.match(ios, /\.bottom-nav \{\s*position: absolute;/);
});
