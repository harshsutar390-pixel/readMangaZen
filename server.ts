import dotenv from 'dotenv';
import express from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Load localhost env files (.env.local takes precedence over .env; neither overrides platform secrets)
dotenv.config({ path: path.resolve(__dirname, '.env.local') });
dotenv.config({ path: path.resolve(__dirname, '.env') });

const PORT = Number(process.env.PORT || 3000);
const isVercel = Boolean(process.env.VERCEL);
const isProd = process.env.NODE_ENV === 'production' || isVercel;

const UPLOADS_ROOT = isVercel
  ? path.join('/tmp', 'uploads')
  : path.resolve(__dirname, 'uploads');
const FIREBASE_CONFIG_PATH = path.resolve(__dirname, 'firebase-applet-config.json');

interface FirebaseClientConfig {
  apiKey?: string;
  projectId?: string;
  firestoreDatabaseId?: string;
}

function loadFirebaseConfig(): {
  apiKey: string;
  projectId: string;
  firestoreDatabaseId: string;
} {
  try {
    const raw = fs.readFileSync(FIREBASE_CONFIG_PATH, 'utf8');
    const parsed = JSON.parse(raw) as FirebaseClientConfig;
    return {
      apiKey: typeof parsed.apiKey === 'string' ? parsed.apiKey : '',
      projectId: typeof parsed.projectId === 'string' ? parsed.projectId : '',
      firestoreDatabaseId:
        typeof parsed.firestoreDatabaseId === 'string' && parsed.firestoreDatabaseId.trim()
          ? parsed.firestoreDatabaseId.trim()
          : '(default)',
    };
  } catch {
    return { apiKey: '', projectId: '', firestoreDatabaseId: '(default)' };
  }
}

const FIREBASE_CONFIG = loadFirebaseConfig();
const FIREBASE_API_KEY = FIREBASE_CONFIG.apiKey;
const FIREBASE_PROJECT_ID = FIREBASE_CONFIG.projectId;
const FIRESTORE_DATABASE_ID = FIREBASE_CONFIG.firestoreDatabaseId;
const ADMIN_EMAIL = 'clipheramedia@gmail.com';
const SAFE_SEGMENT = /^[a-zA-Z0-9_-]{1,128}$/;

const MIME_TO_EXT = new Map<string, string>([
  ['image/webp', 'webp'],
  ['image/png', 'png'],
  ['image/jpeg', 'jpg'],
]);

async function isRegisteredFirestoreAdmin(uid: string, idToken: string): Promise<boolean> {
  if (!FIREBASE_PROJECT_ID || !SAFE_SEGMENT.test(uid)) {
    return false;
  }
  const dbIdValid =
    FIRESTORE_DATABASE_ID === '(default)' || SAFE_SEGMENT.test(FIRESTORE_DATABASE_ID);
  if (!dbIdValid || !SAFE_SEGMENT.test(FIREBASE_PROJECT_ID)) {
    return false;
  }

  const docUrl = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(
    FIREBASE_PROJECT_ID
  )}/databases/${encodeURIComponent(
    FIRESTORE_DATABASE_ID
  )}/documents/admins/${encodeURIComponent(uid)}`;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 8000);
  try {
    const resp = await fetch(docUrl, {
      method: 'GET',
      headers: { Authorization: `Bearer ${idToken}` },
      signal: controller.signal,
    });
    if (!resp.ok) return false;
    const docData = (await resp.json().catch(() => null)) as { name?: string } | null;
    return (
      typeof docData?.name === 'string' &&
      docData.name.endsWith(`/documents/admins/${uid}`)
    );
  } catch {
    return false;
  } finally {
    clearTimeout(timer);
  }
}

async function verifyAdminIdToken(
  authHeader: string | undefined
): Promise<{ uid: string; email: string } | null> {
  if (!authHeader || !authHeader.startsWith('Bearer ') || !FIREBASE_API_KEY) {
    return null;
  }
  const idToken = authHeader.slice('Bearer '.length).trim();
  if (!idToken || idToken.length > 4096) return null;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 8000);
  try {
    const resp = await fetch(
      `https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${encodeURIComponent(FIREBASE_API_KEY)}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ idToken }),
        signal: controller.signal,
      }
    );
    if (!resp.ok) return null;
    const data = (await resp.json()) as {
      users?: Array<{ localId?: string; email?: string; emailVerified?: boolean }>;
    };
    const user = data.users?.[0];
    if (!user?.localId || !user.email || user.emailVerified !== true) {
      return null;
    }
    if (user.email.toLowerCase() === ADMIN_EMAIL) {
      return { uid: user.localId, email: user.email };
    }
    const isSecondaryAdmin = await isRegisteredFirestoreAdmin(user.localId, idToken);
    if (!isSecondaryAdmin) {
      return null;
    }
    return { uid: user.localId, email: user.email };
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

function ensureInsideUploads(targetPath: string): boolean {
  const resolved = path.resolve(targetPath);
  return resolved.startsWith(UPLOADS_ROOT + path.sep);
}

async function uploadBufferToImgbb(
  buffer: Buffer,
  name: string,
  apiKey: string
): Promise<string> {
  const form = new URLSearchParams();
  form.set('key', apiKey);
  form.set('image', buffer.toString('base64'));
  form.set('name', name.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 80));

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 25000);
  try {
    const resp = await fetch('https://api.imgbb.com/1/upload', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: form.toString(),
      signal: controller.signal,
    });
    const json = (await resp.json().catch(() => null)) as {
      success?: boolean;
      data?: { url?: string; display_url?: string };
      error?: { message?: string };
    } | null;

    if (!resp.ok || !json?.success) {
      const reason = json?.error?.message || `HTTP ${resp.status}`;
      throw new Error(`ImgBB upload rejected: ${reason}`);
    }
    const url = json.data?.url || json.data?.display_url || '';
    if (!url || !url.startsWith('https://')) {
      throw new Error('ImgBB did not return a valid HTTPS image URL.');
    }
    return url;
  } finally {
    clearTimeout(timer);
  }
}

function ensureUploadsRoot(): void {
  try {
    fs.mkdirSync(UPLOADS_ROOT, { recursive: true });
  } catch {
    // Ignore on read-only serverless filesystems (production uses ImgBB)
  }
}

const app = express();
ensureUploadsRoot();

app.disable('x-powered-by');

  // Serve uploaded manga covers & chapter WebP pages safely
  app.use(
    '/uploads',
    express.static(UPLOADS_ROOT, {
      fallthrough: true,
      maxAge: '7d',
      setHeaders: (res) => {
        res.setHeader('X-Content-Type-Options', 'nosniff');
      },
    })
  );
  app.use('/uploads', (_req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.status(404).type('text/plain').send('Upload not found');
  });

  // Non-sensitive status check so client knows whether imgbb proxy is active
  app.get('/api/upload/status', (_req, res) => {
    const imgbbConfigured = Boolean(process.env.IMGBB_API_KEY?.trim());
    res.json({
      provider: imgbbConfigured ? 'imgbb' : 'server',
      imgbbConfigured,
    });
  });

  // Authenticated admin image upload endpoint (uploads to imgbb.com when IMGBB_API_KEY is set)
  app.post(
    '/api/upload',
    express.raw({
      type: ['image/webp', 'image/png', 'image/jpeg'],
      limit: '10mb',
    }),
    async (req, res) => {
      const admin = await verifyAdminIdToken(req.headers.authorization);
      if (!admin) {
        res.status(403).json({ error: 'Verified administrator token required.' });
        return;
      }

      const contentTypeHeader = String(req.headers['content-type'] || '')
        .split(';')[0]
        .trim()
        .toLowerCase();
      const ext = MIME_TO_EXT.get(contentTypeHeader);
      if (!ext) {
        res.status(400).json({ error: 'Unsupported image type. Use WebP, PNG, or JPEG.' });
        return;
      }

      const mangaId = String(req.query.mangaId || '');
      const kind = String(req.query.kind || 'page');
      const chapterId = String(req.query.chapterId || '');
      const pageIndexRaw = Number(req.query.pageIndex);

      if (!SAFE_SEGMENT.test(mangaId)) {
        res.status(400).json({ error: 'Invalid mangaId.' });
        return;
      }

      if (!Buffer.isBuffer(req.body) || req.body.length === 0) {
        res.status(400).json({ error: 'Empty image payload.' });
        return;
      }

      let relPath = '';
      let uploadLabel = '';
      if (kind === 'cover') {
        uploadLabel = `${mangaId}_cover_${Date.now()}`;
        relPath = path.join('mangas', mangaId, `cover_${Date.now()}.${ext}`);
      } else if (kind === 'banner') {
        uploadLabel = `${mangaId}_banner_${Date.now()}`;
        relPath = path.join('mangas', mangaId, `banner_${Date.now()}.${ext}`);
      } else {
        if (!SAFE_SEGMENT.test(chapterId)) {
          res.status(400).json({ error: 'Invalid chapterId.' });
          return;
        }
        const safeIdx = Number.isFinite(pageIndexRaw) && pageIndexRaw >= 0 ? Math.floor(pageIndexRaw) : 0;
        const padded = String(safeIdx + 1).padStart(3, '0');
        uploadLabel = `${chapterId}_p${padded}`;
        relPath = path.join('mangas', mangaId, 'chapters', chapterId, `page_${padded}.${ext}`);
      }

      const imgbbKey = process.env.IMGBB_API_KEY?.trim();
      if (imgbbKey) {
        try {
          const url = await uploadBufferToImgbb(req.body, uploadLabel, imgbbKey);
          res.status(201).json({ url, storage: 'imgbb' });
          return;
        } catch (err) {
          const message = err instanceof Error ? err.message : 'ImgBB upload failed.';
          res.status(502).json({ error: message });
          return;
        }
      }

      const destPath = path.join(UPLOADS_ROOT, relPath);
      if (!ensureInsideUploads(destPath)) {
        res.status(400).json({ error: 'Invalid destination path.' });
        return;
      }

      try {
        fs.mkdirSync(path.dirname(destPath), { recursive: true });
        fs.writeFileSync(destPath, req.body);
        const publicUrl = `/uploads/${relPath.split(path.sep).join('/')}`;
        res.status(201).json({ url: publicUrl, storage: 'server' });
      } catch {
        res.status(500).json({ error: 'Failed to store uploaded file on server.' });
      }
    }
  );

  // Health check
  app.get('/api/health', (_req, res) => {
    res.json({ ok: true });
  });

if (isProd && !isVercel) {
  const distDir = path.resolve(__dirname, 'dist');
  if (fs.existsSync(distDir)) {
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }
}

async function startServer(): Promise<void> {
  if (!isProd) {
    // Dynamic import keeps vite/rolldown out of production & serverless runtimes
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true, hmr: false, ws: false },
      appType: 'spa',
    });
    // Prevent @vite/client from opening a failing HMR WebSocket to port 24678
    // while keeping updateStyle, removeStyle, and ErrorOverlay intact.
    app.get('/@vite/client', async (_req, res, next) => {
      try {
        const result = await vite.transformRequest('/@vite/client');
        if (!result) {
          next();
          return;
        }
        const patched = result.code
          .replace(
            'transport.connect(createHMRHandler(handleMessage));',
            '/* HMR WebSocket disabled in preview */'
          )
          .replace(
            'else throw new SendBeforeConnectError("send was called before connect");',
            'else return;'
          );
        res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
        res.setHeader('Cache-Control', 'no-store');
        res.send(patched);
      } catch (err) {
        next(err);
      }
    });
    app.use(vite.middlewares);
  }

  app.listen(PORT, '0.0.0.0', () => {
    const provider = process.env.IMGBB_API_KEY?.trim() ? 'imgbb' : 'local /uploads';
    console.log(`MangaZen server listening on http://localhost:${PORT} (image storage: ${provider})`);
  });
}

if (!isVercel) {
  void startServer();
}

export default app;
