import { freemem } from 'node:os';
import { setTimeout as sleep } from 'node:timers/promises';

// A sample window also leaves time to ask a second question.
export async function availableRam(signal, {windowMs=3500, timeoutMs=5000, read=freemem}={}) {
  const deadline = AbortSignal.any([signal, AbortSignal.timeout(timeoutMs)]);
  const samples = [];
  for (let i=0; i<6; i++) {
    deadline.throwIfAborted();
    samples.push(read());
    if (i<5) await sleep(windowMs/5, null, {signal:deadline});
  }
  deadline.throwIfAborted();
  const gib = bytes => (bytes/2**30).toFixed(2).replace('.',',');
  return { free:gib(samples.at(-1)), min:gib(Math.min(...samples)), unit:'GiB', samples:samples.length };
}

export class Diagnostics {
  controller = new AbortController();
  running = false;
  constructor(emit, sample=availableRam) {
    this.emit = emit;
    this.sample = sample;
  }
  async measure(source) {
    const {signal} = this.controller;
    if (signal.aborted || this.running) return;
    this.running = true;
    const job = crypto.randomUUID();
    this.emit({type:'measuring', job, source});
    try {
      const reading = await this.sample(signal);
      if (signal.aborted) return;
      this.emit({type:'ram', job, source, ...reading});
      return reading;
    } catch {
      if (!signal.aborted) this.emit({type:'ramFailed',job,source});
    } finally { this.running = false; }
  }
  close() { this.controller.abort(); }
}
