import { handheld } from '../device';
import type { Text } from '../i18n';
import { findCode } from './code';
import type { Picture } from './scan-worker';
import ScanWorker from './scan-worker?worker&inline';

/** What can keep the camera from showing anything, and what to do about it. */
export const BLIND = {
  missing: {
    zh: '这搭没有相机。把帖子粘上来，或者选照片。',
    en: 'There is no camera here. Paste the code or choose a photo.',
  },
  refused: {
    zh: '相机权限没开。设置里打开再扫，或者选照片。',
    en: 'The camera is not allowed here. Allow it in the settings and scan again, or choose a photo.',
  },
  busy: {
    zh: '相机打不开，可能是别的应用占着。关了它再扫。',
    en: 'The camera does not start. Another app may be using it. Close that one and scan again.',
  },
} satisfies Record<string, Text>;

export type Blind = keyof typeof BLIND;

/** Why `scan` failed. */
export function whyBlind(error: unknown): Blind {
  const { name } = error as Error;
  if (name === 'NotAllowedError' || name === 'SecurityError') return 'refused';
  return name === 'NotFoundError' || name === 'OverconstrainedError' ? 'missing' : 'busy';
}

/** Whether there is a camera that this page may ask for. */
export async function canScan(): Promise<boolean> {
  const { mediaDevices } = navigator;
  // To a file that a chat handed over, Chrome on Android never gives the camera, and it does not even ask.
  if (!mediaDevices?.getUserMedia || location.protocol === 'content:') return false;
  // Where there is no list, trying will tell.
  const all = await mediaDevices.enumerateDevices().catch(() => null);
  return !all || all.some((d) => d.kind === 'videoinput');
}

/** Finds our codes in pictures, in a thread of its own, so that the picture on the page does not stop. */
function openReader() {
  const worker = new ScanWorker({ name: 'scan' });
  const pen = document.createElement('canvas').getContext('2d', { willReadFrequently: true })!;
  /** Looks at the middle `w` by `h` pixels of a picture, made smaller if they are more than `most` across. */
  const find = (picture: CanvasImageSource, width: number, height: number, w: number, h: number, most: number) =>
    new Promise<string | null>((resolve, reject) => {
      const scale = Math.min(1, most / Math.max(w, h));
      const size = [Math.round(w * scale), Math.round(h * scale)] as const;
      [pen.canvas.width, pen.canvas.height] = size;
      pen.drawImage(picture, (width - w) / 2, (height - h) / 2, w, h, 0, 0, ...size);
      const { data } = pen.getImageData(0, 0, ...size);
      worker.onmessage = (e: MessageEvent<string | null>) => resolve(e.data && findCode(e.data));
      worker.onerror = reject;
      worker.postMessage({ data, width: size[0], height: size[1] } satisfies Picture, [data.buffer]);
    });
  return { find, close: () => worker.terminate() };
}

const pause = (ms: number) => new Promise((r) => setTimeout(r, ms));

/**
 * Shows the camera in `video` until one of our codes is in sight, and returns it. The camera is on
 * only while the page can be seen, and it is off again when this ends, however it ends. Throws if
 * the camera cannot be had (`whyBlind` tells why), or when `signal` is aborted.
 */
export async function scan(video: HTMLVideoElement, signal: AbortSignal): Promise<string> {
  const { find, close } = openReader();
  let stream: MediaStream | null = null;
  const stop = () => {
    stream?.getTracks().forEach((t) => t.stop());
    stream = null;
  };
  const hide = () => void (document.hidden && stop());
  signal.addEventListener('abort', stop);
  document.addEventListener('visibilitychange', hide);
  try {
    for (let n = 0; ; n++) {
      if (signal.aborted) throw new DOMException('No longer wanted', 'AbortError');
      if (!stream && !document.hidden) {
        stream = await start(video);
        // The answer to the question about the camera may have come too late.
        if (signal.aborted || document.hidden) stop();
      }
      if (stream && !stream.active) throw new DOMException('The camera was taken away', 'NotReadableError');
      if (stream && video.videoWidth && video.readyState > 1) {
        const { videoWidth: w, videoHeight: h } = video;
        // The middle is what the player sees and aims with. Every third time the whole has its turn.
        const side = Math.min(w, h);
        const code = await (n % 3 < 2 ? find(video, w, h, side, side, 960) : find(video, w, h, w, h, 960));
        if (code) return code;
      }
      await pause(60);
    }
  } finally {
    stop();
    close();
    video.srcObject = null;
    signal.removeEventListener('abort', stop);
    document.removeEventListener('visibilitychange', hide);
  }
}

async function start(video: HTMLVideoElement): Promise<MediaStream> {
  const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment', width: { ideal: 1280 }, height: { ideal: 720 } } });
  const [track] = stream.getVideoTracks();
  // TypeScript does not know about the focus.
  const { facingMode, focusMode } = track.getSettings() as MediaTrackSettings & { focusMode?: string };
  const can = (track.getCapabilities?.() ?? {}) as { focusMode?: string[] };
  // Some phones focus once and leave it at that.
  if (focusMode !== 'continuous' && can.focusMode?.includes('continuous')) track.applyConstraints({ advanced: [{ focusMode: 'continuous' } as MediaTrackConstraintSet] }).catch(() => {});
  // Whoever holds a phone up to the camera of a computer looks at the screen as into a mirror.
  video.style.transform = (facingMode ? facingMode === 'user' : !handheld()) ? 'scaleX(-1)' : '';
  video.srcObject = stream;
  video.muted = video.playsInline = true;
  video.play().catch(() => {});
  return stream;
}

/** The code on a photo or a screenshot, or null. */
export async function readPhoto(file: Blob): Promise<string | null> {
  const { find, close } = openReader();
  const image = new Image();
  image.src = URL.createObjectURL(file);
  try {
    await image.decode();
    const { naturalWidth: w, naturalHeight: h } = image;
    // The whole first, then the middle at its full size, in case the code is small.
    return (await find(image, w, h, w, h, 2048)) ?? (await find(image, w, h, Math.min(w, 2048), Math.min(h, 2048), 2048));
  } catch {
    return null;
  } finally {
    close();
    URL.revokeObjectURL(image.src);
  }
}
