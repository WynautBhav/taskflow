// Run with: node --test src/lib/voiceToQuick.test.js
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { voiceToQuick } from './voiceToQuick.js';

const members = [{ name: 'Kabir Shah' }, { name: 'Anaya Rao' }];

test('assignee, weekday and priority', () => {
  assert.equal(voiceToQuick('Fix login for Kabir by Friday high priority', members), 'Fix login @kabir fri !high');
});
test('assign to, tomorrow, tag', () => {
  assert.equal(voiceToQuick('Write docs assign to Anaya due tomorrow tag backend', members), 'Write docs @anaya tomorrow #backend');
});
test('unknown name stays in the title', () => {
  assert.equal(voiceToQuick('Buy cake for Zed', members), 'Buy cake for Zed');
});
test('medium maps to !med, next week kept', () => {
  assert.equal(voiceToQuick('Plan sprint on next week medium priority', members), 'Plan sprint next week !med');
});
test('plain title, punctuation trimmed, empty input', () => {
  assert.equal(voiceToQuick('Call the vendor.', members), 'Call the vendor');
  assert.equal(voiceToQuick('', members), '');
});
