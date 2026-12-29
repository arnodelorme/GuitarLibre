import workletUrl from './capture.worklet.js?url&no-inline';
import type { ChromaOrder, ChromaReport } from './chroma.worker';
import { MicrophoneError, openInput } from './microphone';

/** Where the sound of a video is heard: in the browser itself, or in the room. */
export type SoundSource = 'tab' | 'microphone';

/** The sound could not be heard, with a message meant for the user. */
export class SoundError extends Error {}

/** Options that TypeScript does not know yet. */
interface TabOptions extends DisplayMediaStreamOptions {
  preferCurrentTab: boolean;
  selfBrowserSurface: 'include';
  systemAudio: 'exclude';
  surfaceSwitching: 'exclude';
}

/** Only Chromium on a computer shares the sound of a tab. Only Chromium has `userAgentData`. */
export function canShareTab(): boolean {
  const { userAgentData, mediaDevices } = navigator as Navigator & { userAgentData?: { mobile: boolean } };
  return userAgentData?.mobile === false && typeof mediaDevices?.getDisplayMedia === 'function';
}

async function openTab(): Promise<MediaStream> {
  let stream: MediaStream;
  try {
    stream = await navigator.mediaDevices.getDisplayMedia({
      // The browser wants a picture to be asked for. It is dropped below.
      video: { frameRate: { max: 1 } },
      audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false },
      preferCurrentTab: true,
      selfBrowserSurface: 'include',
      systemAudio: 'exclude',
      surfaceSwitching: 'exclude',
    } as TabOptions);
  } catch (error) {
    if (error instanceof DOMException && error.name === 'NotAllowedError') {
      throw new SoundError('The sound of this tab was not shared, so the video could not be heard. Try again and allow it, or use the microphone.');
    }
    console.error(error);
    throw new SoundError('This browser could not share the sound of this tab. Use the microphone instead.');
  }
  for (const track of stream.getVideoTracks()) {
    track.stop();
    stream.removeTrack(track);
  }
  if (stream.getAudioTracks().length === 0) {
    throw new SoundError('The tab was shared without its sound. Try again, choose this tab, and switch on the sharing of its sound (“Also share tab audio”).');
  }
  return stream;
}

export interface TapEvents {
  onReport(report: ChromaReport): void;
  /** The visitor stopped the sharing, or the input was unplugged. */
  onLost(): void;
}

/** Listens to a video. Only the strength of each note name leaves the worker: the sound is forgotten at once. */
export class SoundTap {
  readonly source: SoundSource;
  private readonly stream: MediaStream;
  private readonly context: AudioContext;
  private readonly worker: Worker;

  private constructor(source: SoundSource, stream: MediaStream, context: AudioContext, events: TapEvents) {
    this.source = source;
    this.stream = stream;
    this.context = context;
    const node = new AudioWorkletNode(context, 'capture', { numberOfInputs: 1, numberOfOutputs: 0 });
    this.worker = new Worker(new URL('./chroma.worker.ts', import.meta.url), { type: 'module' });
    this.worker.onmessage = ({ data }: MessageEvent<ChromaReport>) => events.onReport(data);
    const { port1, port2 } = new MessageChannel();
    this.worker.postMessage({ port: port1, sampleRate: context.sampleRate } satisfies ChromaOrder, [port1]);
    node.port.postMessage(port2, [port2]);
    context.createMediaStreamSource(stream).connect(node);
    stream.getAudioTracks()[0].addEventListener('ended', () => events.onLost());
  }

  static async open(source: SoundSource, deviceId: string, events: TapEvents): Promise<SoundTap> {
    let stream: MediaStream | null = null;
    let context: AudioContext | null = null;
    try {
      stream = source === 'tab' ? await openTab() : await openInput(deviceId);
      context = new AudioContext();
      await context.audioWorklet.addModule(workletUrl);
      await context.resume();
      return new SoundTap(source, stream, context, events);
    } catch (error) {
      stream?.getTracks().forEach((track) => track.stop());
      void context?.close();
      if (error instanceof SoundError) throw error;
      if (error instanceof MicrophoneError) throw new SoundError(error.message);
      console.error(error);
      throw new SoundError('The sound could not be analyzed in this browser.');
    }
  }

  close() {
    this.worker.terminate();
    this.stream.getTracks().forEach((track) => track.stop());
    void this.context.close();
  }
}
