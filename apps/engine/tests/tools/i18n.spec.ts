import test from 'node:test';
import assert from 'node:assert/strict';

import { resolveEngineLanguage } from '../../src/i18n.ts';

test('resolveEngineLanguage treats uppercase zh locales as zh', () => {
  assert.equal(resolveEngineLanguage('ZH-CN'), 'zh');
});
