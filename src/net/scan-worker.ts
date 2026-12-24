import { read } from './reader';

/** As a canvas gives it: red, green, blue and alpha of each pixel. */
export interface Picture {
  data: Uint8ClampedArray;
  width: number;
  height: number;
}

const port = self as unknown as { postMessage(text: string | null): void; onmessage: (e: { data: Picture }) => void };

port.onmessage = ({ data: { data, width, height } }) => {
  // All colours count. A screen has a dot for each of them, and only together they are an even white.
  const grey = new Uint8Array(width * height);
  for (let i = 0; i < grey.length; i++) grey[i] = (data[4 * i] + 2 * data[4 * i + 1] + data[4 * i + 2]) >> 2;
  port.postMessage(read(grey, width, height));
};
