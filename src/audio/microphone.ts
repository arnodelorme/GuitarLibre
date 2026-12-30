import workletUrl from './capture.worklet.js?url&no-inline';
import type { Report, WorkerOrder } from './detector.worker';

export interface InputDevice {
  id: string;
  name: string;
}

/** The input could not be opened, with a message meant for the user. */
export class MicrophoneError extends Error {}

function explain(error: unknown): MicrophoneError {
  const name = error instanceof DOMException ? error.name : '';
  if (name === 'NotAllowedError' || name === 'SecurityError') {
    return new MicrophoneError(
      'The browser did not allow the microphone, so GuitarLibre cannot hear you. Allow it from the icon next to the web address, then try again. Everything else works without it.',
    );
  }
  if (name === 'NotFoundError' || name === 'OverconstrainedError') {
    return new MicrophoneError('No microphone was found. Connect one, or an audio interface, and try again.');
  }
  if (name === 'NotReadableError' || name === 'AbortError') {
    return new MicrophoneError('The microphone could not be opened. Another program may be using it.');
  }
  return new MicrophoneError('The microphone could not be started in this browser.');
}

/** Raw sound: the clean-up made for calls would eat the notes of a guitar. */
const RAW = { echoCancellation: false, noiseSuppression: false, autoGainControl: false } as const;

async function openStream(deviceId: string): Promise<MediaStream> {
  if (!navigator.mediaDevices?.getUserMedia) throw new MicrophoneError('This browser gives no access to a microphone on this page.');
  const ask = (device: MediaTrackConstraints) => navigator.mediaDevices.getUserMedia({ audio: { ...RAW, ...device } });
  try {
    return await ask(deviceId ? { deviceId: { exact: deviceId } } : {});
  } catch (error) {
    // The chosen input may be unplugged today. The usual one is better than nothing.
    if (deviceId && error instanceof DOMException && ['OverconstrainedError', 'NotFoundError'].includes(error.name)) return ask({});
    throw error;
  }
}

/** The sound of an input, as raw as the browser gives it. Throws a MicrophoneError. */
export async function openInput(deviceId: string): Promise<MediaStream> {
  try {
    return await openStream(deviceId);
  } catch (error) {
    if (error instanceof MicrophoneError) throw error;
    console.error(error);
    throw explain(error);
  }
}

export interface MicrophoneEvents {
  onReport(report: Report): void;
  /** The input was unplugged, or the browser took it back. */
  onLost(): void;
}

/** An open input. The sound goes from the audio thread to a worker, which analyzes it and forgets it. */
export class Microphone {
  readonly context: AudioContext;
  private readonly stream: MediaStream;
  private readonly node: AudioWorkletNode;
  private readonly source: MediaStreamAudioSourceNode;
  private readonly worker: Worker;

  private constructor(context: AudioContext, stream: MediaStream, lowestHertz: number, events: MicrophoneEvents) {
    this.context = context;
    this.stream = stream;
    this.source = context.createMediaStreamSource(stream);
    this.node = new AudioWorkletNode(context, 'capture', { numberOfInputs: 1, numberOfOutputs: 0 });
    this.worker = new Worker(new URL('./detector.worker.ts', import.meta.url), { type: 'module' });
    this.worker.onmessage = ({ data }: MessageEvent<Report>) => events.onReport(data);
    const { port1, port2 } = new MessageChannel();
    this.worker.postMessage({ port: port1, sampleRate: context.sampleRate, lowestHertz } satisfies WorkerOrder, [port1]);
    this.node.port.postMessage(port2, [port2]);
    this.source.connect(this.node);
    this.track.addEventListener('ended', () => events.onLost());
  }

  static async open(deviceId: string, lowestHertz: number, events: MicrophoneEvents): Promise<Microphone> {
    let stream: MediaStream | null = null;
    let context: AudioContext | null = null;
    try {
      stream = await openStream(deviceId);
      context = new AudioContext({ latencyHint: 'interactive' });
      await context.audioWorklet.addModule(workletUrl);
      await context.resume();
      return new Microphone(context, stream, lowestHertz, events);
    } catch (error) {
      stream?.getTracks().forEach((track) => track.stop());
      void context?.close();
      if (error instanceof MicrophoneError) throw error;
      console.error(error);
      throw explain(error);
    }
  }

  private get track(): MediaStreamTrack {
    return this.stream.getAudioTracks()[0];
  }

  get deviceId(): string {
    return this.track.getSettings().deviceId ?? '';
  }

  /** False when the browser goes on cleaning the sound although it was asked not to. */
  get raw(): boolean {
    const { echoCancellation, noiseSuppression, autoGainControl } = this.track.getSettings();
    return !echoCancellation && !noiseSuppression && !autoGainControl;
  }

  /** Sets the lowest note to look for, which decides the length of the analysis. */
  tune(lowestHertz: number) {
    this.worker.postMessage({ sampleRate: this.context.sampleRate, lowestHertz } satisfies WorkerOrder);
  }

  close() {
    this.worker.terminate();
    this.source.disconnect();
    this.stream.getTracks().forEach((track) => track.stop());
    void this.context.close();
  }
}

/** The inputs of this computer. Their names are known only once the microphone was allowed. */
export async function listInputs(): Promise<InputDevice[]> {
  const devices = (await navigator.mediaDevices?.enumerateDevices()) ?? [];
  return devices
    .filter((device) => device.kind === 'audioinput' && device.deviceId)
    .map((device, index) => ({ id: device.deviceId, name: device.label || `Input ${index + 1}` }));
}
