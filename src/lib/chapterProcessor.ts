import JSZip from 'jszip';

export interface ProcessedWebPPage {
  id: string;
  originalName: string;
  originalSize: number;
  webpSize: number;
  width: number;
  height: number;
  blob: Blob;
  previewUrl: string;
}

const MAX_FILE_BYTES = 20 * 1024 * 1024; // 20 MB per archive/file
const MAX_DIMENSION = 1400;
const WEBP_QUALITY = 0.82;
const IMAGE_EXT_REGEX = /\.(png|jpe?g|webp|gif|bmp)$/i;

function naturalCompare(a: string, b: string): number {
  return a.localeCompare(b, undefined, { numeric: true, sensitivity: 'base' });
}

function makePageId(): string {
  return `pg-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

async function convertBlobToWebP(
  blob: Blob,
  originalName: string
): Promise<ProcessedWebPPage> {
  const objectUrl = URL.createObjectURL(blob);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error(`Could not decode image: ${originalName}`));
      el.src = objectUrl;
    });

    const scale = img.naturalWidth > MAX_DIMENSION ? MAX_DIMENSION / img.naturalWidth : 1;
    const width = Math.max(1, Math.round(img.naturalWidth * scale));
    const height = Math.max(1, Math.round(img.naturalHeight * scale));

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('Canvas 2D context is unavailable in this browser.');
    }
    ctx.drawImage(img, 0, 0, width, height);

    const webpBlob = await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob(
        (result) => {
          if (result) resolve(result);
          else reject(new Error(`Failed to encode WebP for ${originalName}`));
        },
        'image/webp',
        WEBP_QUALITY
      );
    });

    return {
      id: makePageId(),
      originalName,
      originalSize: blob.size,
      webpSize: webpBlob.size,
      width,
      height,
      blob: webpBlob,
      previewUrl: URL.createObjectURL(webpBlob),
    };
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

export interface ProcessResult {
  pages: ProcessedWebPPage[];
  warnings: string[];
}

/**
 * Accepts image files, CBZ/ZIP comic archives, or PDF files.
 * Extracts archive images in natural filename order and converts them
 * to compressed WebP blobs ready for preview, reordering, and Storage upload.
 */
export async function processChapterFiles(
  files: FileList | File[],
  onProgress?: (status: string) => void
): Promise<ProcessResult> {
  const list = Array.from(files).sort((a, b) => naturalCompare(a.name, b.name));
  const pages: ProcessedWebPPage[] = [];
  const warnings: string[] = [];

  for (let i = 0; i < list.length; i++) {
    const file = list[i];
    onProgress?.(`Processing ${file.name} (${i + 1} of ${list.length})…`);

    if (file.size > MAX_FILE_BYTES) {
      warnings.push(`${file.name} skipped (exceeds 20 MB limit).`);
      continue;
    }

    const lower = file.name.toLowerCase();

    if (lower.endsWith('.cbz') || lower.endsWith('.zip')) {
      try {
        const zip = await JSZip.loadAsync(file);
        const entryNames = Object.keys(zip.files)
          .filter((name) => {
            const entry = zip.files[name];
            return !entry.dir && !name.includes('__MACOSX') && IMAGE_EXT_REGEX.test(name);
          })
          .sort(naturalCompare);

        if (entryNames.length === 0) {
          warnings.push(`${file.name} contained no supported image pages.`);
          continue;
        }

        for (let j = 0; j < entryNames.length; j++) {
          const name = entryNames[j];
          onProgress?.(`Extracting ${name} from ${file.name} (${j + 1} of ${entryNames.length})…`);
          const entryBlob = await zip.files[name].async('blob');
          const cleanName = name.split('/').pop() || name;
          const converted = await convertBlobToWebP(entryBlob, cleanName);
          pages.push(converted);
        }
      } catch {
        warnings.push(`Could not extract archive ${file.name}.`);
      }
      continue;
    }

    if (lower.endsWith('.pdf') || file.type === 'application/pdf') {
      warnings.push(
        `${file.name}: PDF direct rasterization requires a PDF worker. Export pages as PNG/JPG/CBZ or upload image files directly for instant WebP conversion.`
      );
      continue;
    }

    if (file.type.startsWith('image/') || IMAGE_EXT_REGEX.test(lower)) {
      try {
        const converted = await convertBlobToWebP(file, file.name);
        pages.push(converted);
      } catch {
        warnings.push(`Skipped unreadable image ${file.name}.`);
      }
      continue;
    }

    warnings.push(`${file.name} skipped (unsupported file type).`);
  }

  return { pages, warnings };
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function revokeProcessedPage(page: ProcessedWebPPage): void {
  try {
    URL.revokeObjectURL(page.previewUrl);
  } catch {
    // Ignore revoke errors
  }
}
