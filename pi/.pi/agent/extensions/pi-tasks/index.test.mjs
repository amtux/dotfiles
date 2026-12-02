import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { homedir, tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { test } from 'node:test';

const install = join(homedir(), '.pi', 'agent', 'install');
const packageDir = process.env.PI_TEST_PACKAGE_DIR ?? join(install, 'releases',
  readFileSync(join(install, 'current-version'), 'utf8').trim(),
  'node_modules', '@earendil-works', 'pi-coding-agent');
const requirePi = createRequire(join(packageDir, 'package.json'));
const { createJiti } = requirePi('jiti');
const jiti = createJiti(import.meta.url, {
  alias: Object.fromEntries(['@earendil-works/pi-tui', 'typebox'].map(name => [name, requirePi.resolve(name)])),
});
const { default: extension } = await jiti.import('./index.ts');

test('slash commands and assistant tools share jobs and update the panel and notifications', async t => {
  const commands = new Map();
  const tools = new Map();
  const events = new Map();
  const notices = [];
  const statuses = new Map();
  let widget;
  const listeners = new Set();
  const key = data => [...listeners].some(listener => listener(data)?.consume);
  const ctx = { cwd: tmpdir(), hasUI: true, ui: {
    notify: message => notices.push(message),
    setStatus: (key, text) => text === undefined ? statuses.delete(key) : statuses.set(key, text),
    setWidget: (_, factory) => { widget = factory?.(); },
    onTerminalInput: listener => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  } };
  extension({
    registerCommand: (name, command) => commands.set(name, command),
    registerTool: tool => tools.set(tool.name, tool),
    on: (event, handler) => events.set(event, handler),
  });
  t.after(() => events.get('session_shutdown')());
  const command = input => commands.get('tasks').handler(input, ctx);
  const inspect = args => tools.get('background_task').execute('inspect', args);

  await command('run printf hello');
  for (let i = 0; i < 100 && !notices.length; i++) await delay(10);
  assert.match(notices[0] ?? '', /#1 succeeded/);
  assert.equal(widget, undefined);
  assert.equal(statuses.has('pi-tasks'), false);
  await command('1');
  assert.match(widget.render(100).join('\n'), /hello/);
  await command('hide');
  assert.match((await inspect({ id: '1' })).content[0].text, /hello/);

  const started = await tools.get('background_bash').execute('start', { command: 'sleep 60', label: 'long job' }, undefined, undefined, ctx);
  assert.match(started.content[0].text, /#2 running.*long job/);
  assert.equal(widget, undefined);
  assert.equal(statuses.get('pi-tasks'), '1 task');
  await command('');
  assert.match(widget.render(100).join('\n'), /#2 running/);
  assert.equal(key('\x1b'), true);
  assert.equal(widget, undefined);
  assert.equal(key('\x1b'), false);
  assert.match((await inspect({ id: '2' })).content[0].text, /#2 running/);
  await command('stop 2');
  assert.match(widget.render(100).join('\n'), /#2 stop/);
  await command('hide');
  assert.equal(widget, undefined);
  for (let i = 0; i < 100 && statuses.has('pi-tasks'); i++) await delay(10);
  assert.equal(statuses.has('pi-tasks'), false);
});
