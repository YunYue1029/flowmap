import { flushSync } from 'react-dom';
import { createRoot } from 'react-dom/client';
import type { FlowView } from '../../server/flows.ts';
import { Picture, pictureSize } from './Picture.tsx';

const MARGIN = 24;
const SHARPNESS = 2;
const MAX_PIXELS = 16_000_000; // browsers return an empty image somewhere above this
const MAX_SIDE = 16_000;

export async function saveImage(view: FlowView, type: 'png' | 'svg'): Promise<void> {
  const svg = new Blob([toSvg(view)], { type: 'image/svg+xml' });
  download(type === 'svg' ? svg : await toPng(svg, view), `${fileName(view)}.${type}`);
}

export const fileName = ({ project, flow }: FlowView) => `${project} - ${flow.title}`.replace(/[\\/:*?"<>|]/g, '-');

function toSvg({ flow }: FlowView): string {
  const holder = document.createElement('div');
  const root = createRoot(holder);
  flushSync(() => root.render(<Picture flow={flow} margin={MARGIN} />));
  const text = new XMLSerializer().serializeToString(holder.firstElementChild!);
  root.unmount();
  return text;
}

async function toPng(svg: Blob, { flow }: FlowView): Promise<Blob> {
  const { w, h } = pictureSize(flow, MARGIN);
  const scale = Math.min(SHARPNESS, MAX_SIDE / Math.max(w, h), Math.sqrt(MAX_PIXELS / (w * h)));
  const url = URL.createObjectURL(svg);
  try {
    const image = new Image();
    image.src = url;
    await image.decode();
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(w * scale);
    canvas.height = Math.round(h * scale);
    canvas.getContext('2d')!.drawImage(image, 0, 0, canvas.width, canvas.height);
    return await new Promise((resolve, reject) => {
      canvas.toBlob((png) => (png ? resolve(png) : reject(new Error('empty image'))), 'image/png');
    });
  } finally {
    URL.revokeObjectURL(url);
  }
}

function download(file: Blob, name: string): void {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(file);
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 10_000);
}
