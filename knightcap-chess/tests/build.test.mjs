import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { buildStandalone, output } from '../scripts/build.mjs';

const html = buildStandalone();

test('the published HTML matches the chess sources', () => {
  assert.equal(readFileSync(output, 'utf8'), html);
  assert.match(html, /^<!doctype html>/);
  assert.match(html, /<title>Knightcap Chess<\/title>/);
  assert.ok(!html.includes('/*ENGINE*/') && !html.includes('/*APP*/'));
});

test('the inline game compiles and loads Three.js locally', () => {
  const scripts = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map(match => match[1]);
  assert.equal(scripts.length, 1);
  assert.doesNotThrow(() => new vm.Script(scripts[0]));
  const sources = [...html.matchAll(/<script src="([^"]+)"/g)].map(match => match[1]);
  assert.deepEqual(sources, ['./vendor/three.min.js']);
  assert.ok(readFileSync(new URL(sources[0], output)).length > 0);
});

test('the setup exposes computer and same-device play', () => {
  assert.deepEqual([...html.matchAll(/name="mode"[^>]*value="([^"]+)"/g)].map(match => match[1]), ['ai', '2p']);
  assert.match(html, /<button class="btn" type="button" id="playMoveBtn">Play<\/button>/);
  assert.match(html, /<button type="button" class="btn primary" id="startBtn">Start game<\/button>/);
  assert.match(html, /'playMoveBtn'\)\.addEventListener\('click'/);
  assert.match(html, /'startBtn'\)\.addEventListener\('click'/);
  assert.match(html, /'newForm'\)\.addEventListener\('keydown'/);
});
