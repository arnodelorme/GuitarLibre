import type { Page } from '@playwright/test';

/**
 * Makes the page hear itself: what it sends to the speakers comes back as its microphone, and as
 * the sound of its tab. Call before opening the page.
 */
export async function hearItself(page: Page) {
  await page.addInitScript(() => {
    const hub = new AudioContext();
    const back = hub.createMediaStreamDestination();
    const connect = AudioNode.prototype.connect as (this: AudioNode, ...args: unknown[]) => AudioNode;
    const outputs = new Map<BaseAudioContext, MediaStreamAudioDestinationNode>();
    AudioNode.prototype.connect = function (this: AudioNode, ...args: unknown[]) {
      if (args[0] instanceof AudioDestinationNode && this.context !== hub) {
        let output = outputs.get(this.context);
        if (!output) {
          output = (this.context as AudioContext).createMediaStreamDestination();
          outputs.set(this.context, output);
          connect.call(hub.createMediaStreamSource(output.stream), back);
        }
        connect.call(this, output);
      }
      return connect.apply(this, args);
    } as typeof AudioNode.prototype.connect;
    navigator.mediaDevices.getUserMedia = async (constraints) => {
      Object.assign(window, { __asked: constraints });
      await hub.resume();
      return back.stream.clone();
    };
    navigator.mediaDevices.getDisplayMedia = async () => {
      const count = window as unknown as { __shared?: number };
      count.__shared = (count.__shared ?? 0) + 1;
      await hub.resume();
      const picture = document.createElement('canvas');
      picture.getContext('2d');
      return new MediaStream([...back.stream.clone().getAudioTracks(), ...picture.captureStream(1).getVideoTracks()]);
    };
  });
}
