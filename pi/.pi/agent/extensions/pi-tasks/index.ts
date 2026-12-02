import type { ExtensionAPI, ExtensionContext } from '@earendil-works/pi-coding-agent';
import { isKeyRelease, matchesKey, Text } from '@earendil-works/pi-tui';
import { Type } from 'typebox';
import { Tasks, type Task } from './tasks.ts';

const widget = 'pi-tasks';
const guide = '/tasks [id | run <command> | stop <id> | hide]';

function summary(task: Task): string {
  const result = task.exitCode !== null ? ` (exit ${task.exitCode})` : task.signal ? ` (${task.signal})` : '';
  return `#${task.id} ${task.state}${result} — ${task.label}`;
}

export default function backgroundTasks(pi: ExtensionAPI) {
  let view: 'list' | string | undefined;
  let context: ExtensionContext | undefined;
  let refresh: ReturnType<typeof setInterval> | undefined;
  let stopListening: (() => void) | undefined;
  let displayed: string | undefined;

  const isActive = (task: Task) => task.state === 'running' || task.state === 'stopping';
  const tasks = new Tasks(task => {
    updateStatus();
    if (context?.hasUI) context.ui.notify(summary(task), task.state === 'failed' ? 'warning' : 'info');
    render();
  });

  function updateStatus() {
    if (!context?.hasUI) return;
    const count = tasks.list().filter(isActive).length;
    context.ui.setStatus(widget, count ? `${count} ${count === 1 ? 'task' : 'tasks'}` : undefined);
  }

  function render() {
    if (!context?.hasUI || view === undefined) return;
    const all = tasks.list();
    const active = all.filter(isActive);
    const recent = [...active, ...all.filter(task => !active.includes(task))].slice(0, 8);
    const task = tasks.get(view);
    const body = view === 'list'
      ? [`Background tasks (${active.length} active, ${all.length} retained)`, ...recent.map(summary), ...(!all.length ? ['No background tasks yet.'] : [])]
      : task ? [summary(task), ...task.output.trimEnd().split('\n').slice(-8).map(line => line.replace(/\t/g, '  ').slice(-160))]
        : [`No retained task #${view}`];
    const text = [...body, `${guide} · Esc to hide`].join('\n');
    if (text === displayed) return;
    displayed = text;
    context.ui.setWidget(widget, () => new Text(text, 0, 0));
  }

  function show(selection: string) {
    if (!context?.hasUI) return;
    view = selection;
    render();
    refresh ??= setInterval(render, 500);
    refresh.unref();
    stopListening ??= context.ui.onTerminalInput(data => {
      if (!matchesKey(data, 'escape') || isKeyRelease(data)) return;
      hide();
      return { consume: true };
    });
  }

  function hide() {
    stopListening?.();
    stopListening = undefined;
    clearInterval(refresh);
    refresh = undefined;
    view = displayed = undefined;
    if (context?.hasUI) context.ui.setWidget(widget, undefined);
  }

  pi.on('session_shutdown', async () => {
    hide();
    if (context?.hasUI) context.ui.setStatus(widget, undefined);
    context = undefined;
    await tasks.dispose();
  });

  pi.registerCommand('tasks', {
    description: 'List, start, inspect, or stop session background tasks',
    async handler(args, ctx) {
      context = ctx;
      const input = args.trim();
      if (input === 'hide') return hide();
      if (!input) return show('list');
      if (/^\d+$/.test(input)) return show(input);
      try {
        const stop = /^stop\s+(\d+)$/.exec(input);
        if (stop) {
          if (!tasks.stop(stop[1])) throw new Error(`No running task #${stop[1]}`);
          return show(stop[1]);
        }
        const command = /^run\s+([\s\S]+)$/.exec(input);
        if (command) {
          tasks.start(command[1], ctx.cwd);
          updateStatus();
          return render();
        }
        throw new Error(`Usage: ${guide}`);
      } catch (error) {
        ctx.ui.notify(error instanceof Error ? error.message : String(error), 'warning');
      }
    },
  });

  const result = (text: string) => ({ content: [{ type: 'text' as const, text }], details: {} });
  pi.registerTool({
    name: 'background_bash',
    label: 'Background Bash',
    description: 'Start an explicitly requested non-interactive shell command in the background for this Pi session. Returns immediately with a task ID. Use background_task to inspect it later.',
    promptGuidelines: ['Use background_bash when the user asks to run a shell command in the background. Do not poll in a tight loop or assume the job succeeded because it started.'],
    parameters: Type.Object({ command: Type.String({ minLength: 1 }), label: Type.Optional(Type.String({ maxLength: 100 })) }),
    async execute(_id, args, signal, _update, ctx) {
      if (signal?.aborted) throw new Error('Cancelled before starting');
      context = ctx;
      const task = tasks.start(args.command, ctx.cwd, args.label);
      updateStatus();
      render();
      return result(`Started ${summary(task)}. Inspect with background_task or /tasks ${task.id}.`);
    },
  });

  pi.registerTool({
    name: 'background_task',
    label: 'Background Tasks',
    description: 'List session background tasks, or check an individual task and read its recent output. Does not wait for completion.',
    parameters: Type.Object({ id: Type.Optional(Type.String({ pattern: '^\\d+$' })) }),
    async execute(_id, args) {
      if (!args.id) return result(tasks.list().map(summary).join('\n') || 'No background tasks.');
      const task = tasks.get(args.id);
      if (!task) throw new Error(`No retained task #${args.id}`);
      return result(`${summary(task)}\nRecent command output:\n${task.output || '(no output)'}`);
    },
  });
}
