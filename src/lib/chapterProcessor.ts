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

const MAX_FILE_BYTES = 20 * 1024 * 1024; // 20 MB per image/archive
const MAX_PDF_BYTES = 100 * 1024 * 1024; // 100 MB per PDF (rasterized locally in browser)
const MAX_PDF_PAGES = 250;
const MAX_DIMENSION = 1280;
const MAX_RENDER_HEIGHT = 2400;
const WEBP_QUALITY = 0.78;
const IMAGE_EXT_REGEX = /\.(png|jpe?g|webp|gif|bmp)$/i;

type PdfJsModule = typeof import('pdfjs-dist');
let pdfJsPromise: Promise<PdfJsModule> | null = null;

async function loadPdfJs(): Promise<PdfJsModule> {
  if (!pdfJsPromise) {
    pdfJsPromise = (async () => {
      const [pdfjsLib, workerMod] = await Promise.all([
        import('pdfjs-dist'),
        import('pdfjs-dist/build/pdf.worker.min.mjs?url'),
      ]);
      pdfjsLib.GlobalWorkerOptions.workerSrc = workerMod.default;
      return pdfjsLib;
    })();
  }
  return pdfJsPromise;
}

function naturalCompare(a: string, b: string): number {
  return a.localeCompare(b, undefined, { numeric: true, sensitivity: 'base' });
}

function makePageId(): string {
  return `pg-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

async function canvasToWebPBlob(canvas: HTMLCanvasElement, label: string): Promise<Blob> {
  return new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(
      (result) => {
        if (result) resolve(result);
        else reject(new Error(`Failed to encode WebP for ${label}`));
      },
      'image/webp',
      WEBP_QUALITY
    );
  });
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

    const webpBlob = await canvasToWebPBlob(canvas, originalName);
    canvas.width = 0;
    canvas.height = 0;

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

async function renderPdfToWebPPages(
  file: File,
  warnings: string[],
  onProgress?: (status: string) => void
): Promise<ProcessedWebPPage[]> {
  onProgress?.(`Loading PDF worker for ${file.name}…`);
  const pdfjsLib = await loadPdfJs();
  const data = new Uint8Array(await file.arrayBuffer());
  const loadingTask = pdfjsLib.getDocument({ data });

  const extracted: ProcessedWebPPage[] = [];
  const baseName = file.name.replace(/\.pdf$/i, '').replace(/[^\w.-]+/g, '_') || 'chapter';

  try {
    const pdf = await loadingTask.promise;
    if (pdf.numPages === 0) {
      warnings.push(`${file.name} contains no pages.`);
      return [];
    }

    const totalPages = Math.min(pdf.numPages, MAX_PDF_PAGES);
    if (pdf.numPages > MAX_PDF_PAGES) {
      warnings.push(
        `${file.name} has ${pdf.numPages} pages; only the first ${MAX_PDF_PAGES} pages were imported.`
      );
    }

    const padLen = Math.max(3, String(totalPages).length);
    const estimatedOrigPerPage = Math.max(1, Math.round(file.size / pdf.numPages));

    for (let pageNum = 1; pageNum <= totalPages; pageNum++) {
      onProgress?.(`Rendering ${file.name} — page ${pageNum} of ${totalPages}…`);
      const page = await pdf.getPage(pageNum);
      const canvas = document.createElement('canvas');
      try {
        const baseViewport = page.getViewport({ scale: 1 });
        const widthScale = baseViewport.width > 0 ? MAX_DIMENSION / baseViewport.width : 1.5;
        const clampedScale = Math.min(2.5, Math.max(0.5, widthScale));
        const heightScale =
          baseViewport.height > 0 ? MAX_RENDER_HEIGHT / baseViewport.height : clampedScale;
        const finalScale = Math.max(0.25, Math.min(clampedScale, heightScale));

        const viewport = page.getViewport({ scale: finalScale });
        const width = Math.max(1, Math.round(viewport.width));
        const height = Math.max(1, Math.round(viewport.height));

        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d', { alpha: false });
        if (!ctx) {
          throw new Error('Canvas 2D context is unavailable in this browser.');
        }

        // Fill white background so transparent PDF pages don't turn black in WebP
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, width, height);

        await page.render({ canvas, canvasContext: ctx, viewport }).promise;

        const label = `${baseName}_p${String(pageNum).padStart(padLen, '0')}.webp`;
        const webpBlob = await canvasToWebPBlob(canvas, label);

        extracted.push({
          id: makePageId(),
          originalName: label,
          originalSize: estimatedOrigPerPage,
          webpSize: webpBlob.size,
          width,
          height,
          blob: webpBlob,
          previewUrl: URL.createObjectURL(webpBlob),
        });
      } finally {
        canvas.width = 0;
        canvas.height = 0;
        page.cleanup();
      }
    }

    return extracted;
  } finally {
    await loadingTask.destroy().catch(() => undefined);
  }
}

export interface ProcessResult {
  pages: ProcessedWebPPage[];
  warnings: string[];
}

/**
 * Accepts image files, CBZ/ZIP comic archives, or PDF files.
 * Extracts archive images in natural filename order or rasterizes PDF pages
 * via the local pdf.js worker into compressed WebP blobs ready for reordering and upload.
 */
export async function processChapterFiles(
  files: FileList | File[],
  onProgress?: (status: string) => void
): Promise<ProcessResult> {
  const list = Array.from(files).sort((a, b) => naturalCompare(a.name, b.name));
  const pages: ProcessedWebPPage[] = [];
  const warnings: string[] = [];

  for (const file of list) {
    const lower = file.name.toLowerCase();
    const isPdf = lower.endsWith('.pdf') || file.type === 'application/pdf';
    const maxBytes = isPdf ? MAX_PDF_BYTES : MAX_FILE_BYTES;
    const maxLabel = isPdf ? '100 MB' : '20 MB';

    if (file.size > maxBytes) {
      warnings.push(`${file.name} skipped (exceeds ${maxLabel} limit).`);
      continue;
    }

    if (lower.endsWith('.cbz') || lower.endsWith('.zip')) {
      try {
        onProgress?.(`Extracting archive ${file.name}…`);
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

        for (let i = 0; i < entryNames.length; i++) {
          const name = entryNames[i];
          onProgress?.(`Converting ${file.name} — page ${i + 1} of ${entryNames.length}…`);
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

    if (isPdf) {
      try {
        const pdfPages = await renderPdfToWebPPages(file, warnings, onProgress);
        pages.push(...pdfPages);
      } catch (err) {
        const isPasswordErr =
          typeof err === 'object' &&
          err !== null &&
          'name' in err &&
          String((err as { name?: unknown }).name) === 'PasswordException';
        warnings.push(
          isPasswordErr
            ? `${file.name} is password-protected and cannot be rasterized in the browser.`
            : `Could not rasterize PDF ${file.name}. Please verify the file is not corrupted.`
        );
      }
      continue;
    }

    if (file.type.startsWith('image/') || IMAGE_EXT_REGEX.test(lower)) {
      try {
        onProgress?.(`Converting ${file.name} to WebP…`);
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
