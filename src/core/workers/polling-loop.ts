export class PollingLoop {
  private active: Promise<void> | null = null;
  private pendingWake = false;
  private running = false;
  private timer?: ReturnType<typeof setTimeout>;

  constructor(
    private readonly poll: () => Promise<number>,
    private readonly onError: (error: unknown) => void,
  ) {}

  start() {
    if (this.running) return;
    this.running = true;
    this.schedule(0);
  }

  isRunning() { return this.running; }

  wake() {
    if (!this.running) return;
    if (this.active) {
      this.pendingWake = true;
      return;
    }
    if (this.timer) clearTimeout(this.timer);
    this.schedule(0);
  }

  async stop() {
    this.running = false;
    this.pendingWake = false;
    if (this.timer) clearTimeout(this.timer);
    await this.active;
  }

  private schedule(delay: number) {
    this.timer = setTimeout(() => {
      this.active = this.run().finally(() => { this.active = null; });
    }, Math.max(0, delay));
  }

  private async run() {
    if (!this.running) return;
    let delay = 1_000;
    try { delay = await this.poll(); }
    catch (error) { this.onError(error); }
    if (!this.running) return;
    const nextDelay = this.pendingWake ? 0 : delay;
    this.pendingWake = false;
    this.schedule(nextDelay);
  }
}
