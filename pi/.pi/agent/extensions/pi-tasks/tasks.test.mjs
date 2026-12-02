import assert from 'node:assert/strict';
import { tmpdir } from 'node:os';
import { test } from 'node:test';
import { setTimeout as delay } from 'node:timers/promises';
import { Tasks } from './tasks.ts';

async function until(predicate) {
  for (let i = 0; i < 200; i++) {
    if (predicate()) return;
    await delay(10);
  }
  assert.fail('Timed out waiting for task state');
}

test('returns a running task immediately, captures both streams and reports success once', async t => {
  const finished = [];
  const tasks = new Tasks(task => finished.push(task.id));
  t.after(() => tasks.dispose());
  const task = tasks.start('sleep .05; echo progress; echo diagnostic >&2', tmpdir());
  assert.equal(task.state, 'running');
  await until(() => task.state !== 'running');
  assert.equal(task.state, 'succeeded');
  assert.match(task.output, /progress/);
  assert.match(task.output, /diagnostic/);
  assert.deepEqual(finished, [task.id]);
});

test('retains a bounded output tail and reports a failing exit code', async t => {
  const tasks = new Tasks();
  t.after(() => tasks.dispose());
  const task = tasks.start(`head -c 100000 /dev/zero | tr '\\000' x; printf '\\033[31mEND\\033[0m'; exit 7`, tmpdir());
  await until(() => task.state !== 'running');
  assert.equal(task.state, 'failed');
  assert.equal(task.exitCode, 7);
  assert.ok(task.output.length <= 16384);
  assert.ok(task.output.endsWith('END'));
});

test('stops a process group, including children holding output pipes open', async t => {
  const tasks = new Tasks();
  t.after(() => tasks.dispose());
  const task = tasks.start('sleep 60 & echo ready; wait', tmpdir());
  await until(() => task.output.includes('ready'));
  assert.equal(tasks.stop(task.id), true);
  await until(() => task.state === 'stopped');
});

test('shutdown stops jobs without sending completion callbacks', async () => {
  const finished = [];
  const tasks = new Tasks(task => finished.push(task.id));
  const task = tasks.start('sleep 60', tmpdir());
  tasks.dispose();
  await until(() => task.state === 'stopped');
  assert.deepEqual(finished, []);
  assert.throws(() => tasks.start('true', tmpdir()), /closed/);
});
