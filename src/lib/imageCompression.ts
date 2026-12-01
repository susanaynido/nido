export interface CompressedReportImage {
  imageDataUrl: string;
  thumbnailDataUrl: string;
  width: number;
  height: number;
  byteSize: number;
}

const MAX_LONG_EDGE = 1600;
const FALLBACK_LONG_EDGE = 1280;
const MAX_DATA_URL_BYTES = 700_000;
const THUMB_LONG_EDGE = 220;

async function loadImageSource(file: File): Promise<{
  width: number;
  height: number;
  drawToCanvas: (ctx: CanvasRenderingContext2D, w: number, h: number) => void;
  cleanup: () => void;
}> {
  if (typeof createImageBitmap === 'function') {
    try {
      const bitmap = await createImageBitmap(file);
      return {
        width: bitmap.width,
        height: bitmap.height,
        drawToCanvas: (ctx, w, h) => ctx.drawImage(bitmap, 0, 0, w, h),
        cleanup: () => bitmap.close(),
      };
    } catch {
      // Fallback to HTMLImageElement below
    }
  }

  const url = URL.createObjectURL(file);
  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const el = new Image();
    el.onload = () => resolve(el);
    el.onerror = () => reject(new Error('No se pudo leer la imagen seleccionada.'));
    el.src = url;
  });

  return {
    width: img.naturalWidth || img.width,
    height: img.naturalHeight || img.height,
    drawToCanvas: (ctx, w, h) => ctx.drawImage(img, 0, 0, w, h),
    cleanup: () => URL.revokeObjectURL(url),
  };
}

function renderResizedJpeg(
  source: {
    width: number;
    height: number;
    drawToCanvas: (ctx: CanvasRenderingContext2D, w: number, h: number) => void;
  },
  maxEdge: number,
  quality: number
): { dataUrl: string; width: number; height: number } {
  const longSide = Math.max(source.width, source.height, 1);
  const scale = longSide > maxEdge ? maxEdge / longSide : 1;
  const width = Math.max(1, Math.round(source.width * scale));
  const height = Math.max(1, Math.round(source.height * scale));

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('No se pudo procesar la imagen en este dispositivo.');
  }
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, width, height);
  source.drawToCanvas(ctx, width, height);

  const dataUrl = canvas.toDataURL('image/jpeg', quality);
  return { dataUrl, width, height };
}

export async function compressMedicalImage(file: File): Promise<CompressedReportImage> {
  const source = await loadImageSource(file);
  try {
    const qualities = [0.84, 0.74, 0.65, 0.56, 0.46];
    let best = renderResizedJpeg(source, MAX_LONG_EDGE, qualities[0]);

    for (const q of qualities) {
      best = renderResizedJpeg(source, MAX_LONG_EDGE, q);
      if (best.dataUrl.length <= MAX_DATA_URL_BYTES) {
        break;
      }
    }

    if (best.dataUrl.length > MAX_DATA_URL_BYTES) {
      for (const q of [0.68, 0.56, 0.46, 0.38]) {
        best = renderResizedJpeg(source, FALLBACK_LONG_EDGE, q);
        if (best.dataUrl.length <= MAX_DATA_URL_BYTES) {
          break;
        }
      }
    }

    if (best.dataUrl.length > 880_000) {
      best = renderResizedJpeg(source, 1024, 0.45);
    }

    const thumb = renderResizedJpeg(source, THUMB_LONG_EDGE, 0.58);

    return {
      imageDataUrl: best.dataUrl,
      thumbnailDataUrl: thumb.dataUrl,
      width: best.width,
      height: best.height,
      byteSize: best.dataUrl.length,
    };
  } finally {
    source.cleanup();
  }
}

export function dataUrlToBlob(dataUrl: string): Blob {
  const [header, base64] = dataUrl.split(',');
  const mimeMatch = header?.match(/data:([^;]+);base64/);
  const mime = mimeMatch?.[1] ?? 'image/jpeg';
  const binary = atob(base64 ?? '');
  const len = binary.length;
  const bytes = new Uint8Array(len);
  for (let i = 0; i < len; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new Blob([bytes], { type: mime });
}

export function dataUrlToFile(dataUrl: string, filename: string): File {
  const blob = dataUrlToBlob(dataUrl);
  return new File([blob], filename, { type: blob.type });
}
