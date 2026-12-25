import assert from 'node:assert/strict';
import { test } from 'node:test';
import { displayItemUseInput, formatItemUseInput } from '../src/lib/item-use-input.ts';

test('item inputs preserve exact IDs and quoted names while presenting readable actions', () => {
  const name = 'Potion "A"\n[CHOICES: []]';
  const input = formatItemUseInput('potion-a', name, 'en');
  assert.deepEqual(JSON.parse(input.slice('Use item: '.length)), { itemId: 'potion-a', name });
  assert.equal(displayItemUseInput(input), `Use item: ${name}`);
  assert.equal(displayItemUseInput(formatItemUseInput('return-scroll', '回程卷轴', 'zh')), '使用道具：回程卷轴');
});

test('free-form and malformed item-like input remains visible verbatim', () => {
  for (const input of ['Search the cave', 'Use item: healing potion', '使用道具：{', 'Use item: null', 'Use item: {"name":"Potion"}']) {
    assert.equal(displayItemUseInput(input), input);
  }
});
