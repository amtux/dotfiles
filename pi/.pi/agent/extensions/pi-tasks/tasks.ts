import { spawn, type ChildProcess } from 'node:child_process';
import { stripVTControlCharacters } from 'node:util';

export function plain(text: string): string {
  return stripVTControlCharacters(text).replace(/\r\n?/g, '\n').replace(/[\x00-\x08\x0b-\x1f\x7f-\x9f]/g, '');
}

type State = 'running' | 'stopping' | 'succeeded' | 'failed' | 'stopped';

export class Task {
  state: State = 'running';
  exitCode: number | null = null;
  signal: NodeJS.Signals | null = null;
  raw = '';
  readonly id: string;
  readonly label: string;
  constructor(id: string, label: string) {
    this.id = id;
    this.label = label;
  }
  get output(): string { return plain(this.raw); }
}

export class Tasks {
  private serial = 0;
  private closed = false;
  private history = new Map<string, Task>();
  private active = new Map<string, { child: ChildProcess; done: Promise<void> }>();

  private readonly finished: (task: Task) => void;
  constructor(finished: (task: Task) => void = () => {}) {
    this.finished = finished;
  }

  list(): Task[] { return [...this.history.values()].reverse(); }
  get(id: string): Task | undefined { return this.history.get(id); }

  start(command: string, cwd: string, label = command): Task {
    if (this.closed) throw new Error('Task session is closed');
    if (!command.trim()) throw new Error('Supply a shell command');
    if (this.active.size >= 8) throw new Error('At most 8 jobs can run at once');
    if (this.history.size >= 32) {
      const oldest = [...this.history.keys()].find(id => !this.active.has(id));
      if (oldest) this.history.delete(oldest);
    }
    const id = String(++this.serial);
    const task = new Task(id, plain(label).replace(/\s+/g, ' ').trim().slice(0, 100) || 'Shell command');
    const child = spawn('/bin/bash', ['-c', command], { cwd, detached: true, stdio: ['ignore', 'pipe', 'pipe'] });
    this.history.set(id, task);
    const append = (text: string) => { task.raw = (task.raw + text).slice(-16384); };
    for (const stream of [child.stdout, child.stderr]) stream.setEncoding('utf8').on('data', append);
    child.once('error', error => append(`\n${error.message}\n`));
    const done = new Promise<void>(resolve => {
      child.once('close', (code, signal) => {
        task.exitCode = code;
        task.signal = signal;
        task.state = task.state === 'stopping' ? 'stopped' : code === 0 ? 'succeeded' : 'failed';
        this.active.delete(id);
        resolve();
        if (!this.closed) this.finished(task);
      });
    });
    this.active.set(id, { child, done });
    return task;
  }

  private signalGroup(child: ChildProcess, signal: NodeJS.Signals): void {
    if (!child.pid) return;
    try { process.kill(-child.pid, signal); }
    catch (error) { if ((error as NodeJS.ErrnoException).code !== 'ESRCH') throw error; }
  }

  stop(id: string): boolean {
    const job = this.active.get(id);
    const task = this.history.get(id);
    if (!job || task?.state !== 'running') return false;
    this.signalGroup(job.child, 'SIGTERM');
    task.state = 'stopping';
    const timer = setTimeout(() => this.signalGroup(job.child, 'SIGKILL'), 750);
    timer.unref();
    void job.done.then(() => clearTimeout(timer));
    return true;
  }

  async dispose(): Promise<void> {
    this.closed = true;
    const jobs = [...this.active];
    for (const [id] of jobs) this.stop(id);
    // Don't hold shutdown open if a separately detached descendant has our pipes.
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      await Promise.race([
        Promise.all(jobs.map(([, job]) => job.done)),
        new Promise(resolve => { timer = setTimeout(resolve, 1500); }),
      ]);
    } finally {
      clearTimeout(timer);
      for (const [id, { child }] of jobs) {
        if (!this.active.has(id)) continue;
        child.stdout?.destroy();
        child.stderr?.destroy();
        child.unref();
      }
    }
  }
}
