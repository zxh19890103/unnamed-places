import type { PhotoviewViewer } from '../viewer/_viewer';

export function waitForTransition(duration: number, signal: AbortSignal): Promise<boolean> {
  if (signal.aborted) return Promise.resolve(false);
  return new Promise((resolve) => {
    const finish = (completed: boolean) => {
      window.clearTimeout(timer);
      signal.removeEventListener('abort', abort);
      resolve(completed);
    };
    const abort = () => finish(false);
    const timer = window.setTimeout(() => finish(true), duration);
    signal.addEventListener('abort', abort, { once: true });
  });
}

export class WorldTransition {
  private canvas: HTMLCanvasElement | null = null;
  private opacity = 1;

  get active() {
    return this.canvas !== null;
  }

  capture(viewer: PhotoviewViewer) {
    const source = viewer.renderer.domElement;
    if (viewer.renderer.getContext().isContextLost() || !source.width || !source.height) {
      throw new Error('The current scene could not be captured for the location transition.');
    }
    const canvas = document.createElement('canvas');
    canvas.width = source.width;
    canvas.height = source.height;
    const context = canvas.getContext('2d');
    if (!context) throw new Error('The location transition image could not be created.');
    viewer.renderer.render(viewer.scene, viewer.camera);
    context.drawImage(source, 0, 0);
    if (this.canvas) {
      context.globalAlpha = this.opacity;
      context.drawImage(this.canvas, 0, 0, canvas.width, canvas.height);
    }
    canvas.className = 'pointer-events-none fixed inset-0 z-[1] h-full w-full';
    canvas.setAttribute('aria-hidden', 'true');
    document.body.appendChild(canvas);
    this.clear();
    this.canvas = canvas;
    this.opacity = 1;
  }

  fade(duration: number, signal: AbortSignal): Promise<boolean> {
    if (signal.aborted) return Promise.resolve(false);
    if (!this.canvas) return Promise.resolve(true);
    if (duration <= 0) {
      this.clear();
      return Promise.resolve(true);
    }
    const canvas = this.canvas;
    const initialOpacity = this.opacity;
    const start = performance.now();
    return new Promise((resolve) => {
      let frame = 0;
      const finish = (completed: boolean) => {
        cancelAnimationFrame(frame);
        signal.removeEventListener('abort', abort);
        if (completed && this.canvas === canvas) this.clear();
        resolve(completed);
      };
      const abort = () => finish(false);
      const update = (now: number) => {
        const progress = Math.min((now - start) / duration, 1);
        const eased = progress * progress * (3 - 2 * progress);
        this.opacity = initialOpacity * (1 - eased);
        canvas.style.opacity = String(this.opacity);
        if (progress === 1) finish(true);
        else frame = requestAnimationFrame(update);
      };
      signal.addEventListener('abort', abort, { once: true });
      frame = requestAnimationFrame(update);
    });
  }

  clear() {
    this.canvas?.remove();
    this.canvas = null;
    this.opacity = 1;
  }
}
