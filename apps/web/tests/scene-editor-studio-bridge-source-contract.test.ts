import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const rootSource = readFileSync("src/routes/__root.tsx", "utf8");
const routeSource = readFileSync("src/routes/scene-editor.tsx", "utf8");
const storeSource = readFileSync(
  "src/components/SceneEditor/useSceneEditorStore.ts",
  "utf8",
);
const exploreSource = readFileSync(
  "src/routes/_game/_trpg/explore.tsx",
  "utf8",
);

test("scene editor is a lightweight iframe surface controlled by Studio", () => {
  assert.match(rootSource, /LIGHTWEIGHT_PUBLIC_PATHS = \["\/authorize", "\/scene-editor"\]/);
  assert.match(routeSource, /SCENE_EDITOR_READY/);
  assert.match(routeSource, /LOAD_SCENE/);
  assert.match(routeSource, /event\.origin !== parentOrigin/);
  assert.match(routeSource, /event\.source !== window\.parent/);
});

test("scene saves round-trip through the Studio parent without direct Engine writes", () => {
  assert.match(storeSource, /SCENE_SAVE_REQUEST/);
  assert.match(storeSource, /SCENE_SAVE_RESULT/);
  assert.doesNotMatch(storeSource, /saveSceneConfig/);
  assert.doesNotMatch(exploreSource, /SceneEditorPanel/);
  assert.doesNotMatch(exploreSource, /sceneEditorTitle/);
});
