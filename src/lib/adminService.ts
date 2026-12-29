import {
  collection,
  deleteDoc,
  doc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
} from 'firebase/firestore';
import { getDownloadURL, ref, uploadBytesResumable } from 'firebase/storage';
import firebaseConfig from '../../firebase-applet-config.json';
import { auth, db, handleFirestoreError, OperationType, storage } from '../firebase';
import { AgeRating, MangaStatus, MangaTitle, ReadingDirection } from '../types/manga';
import { ProcessedWebPPage } from './chapterProcessor';

export interface AdminGenreRecord {
  id: string;
  name: string;
}

export interface AdminRequestRecord {
  id: string;
  ownerId: string;
  title: string;
  author: string;
  synopsis: string;
  language: string;
  contactEmail: string;
  proofNotes?: string;
  status: 'pending' | 'approved' | 'rejected';
  rejectionReason?: string;
}

export interface AdminReportRecord {
  id: string;
  ownerId: string;
  kind: 'review_report' | 'takedown';
  targetId: string;
  reason: string;
  status: 'open' | 'resolved' | 'dismissed';
}

export interface AdminBanRecord {
  userId: string;
  reason: string;
  bannedBy: string;
}

export function slugifyId(input: string): string {
  const cleaned = input
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 64);
  return cleaned || `item-${Date.now()}`;
}

function formatStorageError(error: unknown): Error {
  const err = error as {
    code?: string;
    message?: string;
    customData?: { serverResponse?: string };
  };
  const code = err?.code || '';
  const serverResp = err?.customData?.serverResponse || '';

  if (code === 'storage/unauthorized' || code === 'storage/unauthenticated') {
    return new Error(
      'Upload denied by Firebase Storage rules. Sign in with a verified admin account and paste storage.rules into Firebase Console → Storage → Rules.'
    );
  }
  if (code === 'storage/bucket-not-found' || serverResp.includes('404')) {
    return new Error(
      'Firebase Storage bucket not found (404). Open Firebase Console → Storage and click "Get started" to activate Storage for project turing-router-r3zd3, then paste storage.rules into the Rules tab.'
    );
  }
  if (code === 'storage/unknown') {
    const detail = serverResp ? ` Server response: ${serverResp.slice(0, 180)}` : '';
    return new Error(
      `Firebase Storage is not responding (storage/unknown). Most commonly this means Storage has not been activated yet in Firebase Console → Storage ("Get started"), or the rules tab hasn't been configured.${detail}`
    );
  }
  if (code === 'storage/quota-exceeded') {
    return new Error('Firebase Storage quota exceeded. Check your plan in Firebase Console → Storage.');
  }
  return error instanceof Error ? error : new Error('Upload failed — verify Firebase Storage setup and rules.');
}

let cachedStorageAvailable: boolean | null = null;
let cachedImgbbConfigured: boolean | null = null;

async function isImgbbConfigured(): Promise<boolean> {
  if (cachedImgbbConfigured === true) return true;
  try {
    const resp = await fetch('/api/upload/status', { method: 'GET', cache: 'no-store' });
    if (!resp.ok) {
      return false;
    }
    const json = (await resp.json()) as { imgbbConfigured?: boolean };
    if (json.imgbbConfigured) {
      cachedImgbbConfigured = true;
      return true;
    }
    return false;
  } catch {
    return false;
  }
}

async function isFirebaseStorageAvailable(): Promise<boolean> {
  if (cachedStorageAvailable !== null) return cachedStorageAvailable;
  const bucket = firebaseConfig.storageBucket;
  if (!bucket) {
    cachedStorageAvailable = false;
    return false;
  }
  try {
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), 3500);
    const resp = await fetch(
      `https://firebasestorage.googleapis.com/v0/b/${encodeURIComponent(bucket)}/o`,
      { method: 'GET', signal: controller.signal }
    );
    window.clearTimeout(timer);
    // 404 means the Storage bucket has not been created yet in Firebase Console.
    cachedStorageAvailable = resp.status !== 404;
    return cachedStorageAvailable;
  } catch {
    return false;
  }
}

async function uploadToServerFallback(
  blob: Blob,
  contentType: string,
  params: Record<string, string>
): Promise<string> {
  const user = auth.currentUser;
  if (!user) {
    throw new Error('Sign in as a verified administrator to upload images.');
  }
  const idToken = await user.getIdToken();
  const qs = new URLSearchParams(params).toString();
  const resp = await fetch(`/api/upload?${qs}`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${idToken}`,
      'Content-Type': contentType,
    },
    body: blob,
  });
  if (!resp.ok) {
    let msg = `Server upload failed (${resp.status}).`;
    try {
      const json = (await resp.json()) as { error?: string };
      if (json.error) msg = json.error;
    } catch {
      // keep default message
    }
    throw new Error(msg);
  }
  const data = (await resp.json()) as { url: string };
  return data.url;
}

export async function uploadWebPPage(
  mangaId: string,
  chapterId: string,
  pageIndex: number,
  blob: Blob,
  onProgress?: (pct: number) => void
): Promise<string> {
  const contentType = blob.type && ['image/webp', 'image/png', 'image/jpeg'].includes(blob.type)
    ? blob.type
    : 'image/webp';
  const ext = contentType === 'image/png' ? 'png' : contentType === 'image/jpeg' ? 'jpg' : 'webp';
  const padded = String(pageIndex + 1).padStart(3, '0');

  const preferImgbb = await isImgbbConfigured();
  const canUseFirebase = preferImgbb ? false : await isFirebaseStorageAvailable();
  if (preferImgbb || !canUseFirebase) {
    onProgress?.(40);
    const url = await uploadToServerFallback(blob, contentType, {
      kind: 'page',
      mangaId,
      chapterId,
      pageIndex: String(pageIndex),
    });
    onProgress?.(100);
    return url;
  }

  const storageRef = ref(storage, `mangas/${mangaId}/chapters/${chapterId}/page_${padded}.${ext}`);
  const task = uploadBytesResumable(storageRef, blob, { contentType });

  try {
    return await new Promise<string>((resolve, reject) => {
      task.on(
        'state_changed',
        (snap) => {
          if (onProgress && snap.totalBytes > 0) {
            onProgress(Math.round((snap.bytesTransferred / snap.totalBytes) * 100));
          }
        },
        (error) => reject(error),
        async () => {
          try {
            const url = await getDownloadURL(task.snapshot.ref);
            resolve(url);
          } catch (err) {
            reject(err);
          }
        }
      );
    });
  } catch (err) {
    const code = (err as { code?: string })?.code || '';
    if (code === 'storage/unknown' || code === 'storage/bucket-not-found') {
      cachedStorageAvailable = false;
      return uploadToServerFallback(blob, contentType, {
        kind: 'page',
        mangaId,
        chapterId,
        pageIndex: String(pageIndex),
      });
    }
    throw formatStorageError(err);
  }
}

async function optimizeImageToWebP(
  file: File,
  maxWidth: number,
  quality: number
): Promise<{ blob: Blob; contentType: string }> {
  const fallbackType =
    file.type && ['image/webp', 'image/png', 'image/jpeg'].includes(file.type)
      ? file.type
      : 'image/webp';
  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('decode failed'));
      el.src = objectUrl;
    });
    const scale = img.naturalWidth > maxWidth ? maxWidth / img.naturalWidth : 1;
    const width = Math.max(1, Math.round(img.naturalWidth * scale));
    const height = Math.max(1, Math.round(img.naturalHeight * scale));
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) return { blob: file, contentType: fallbackType };
    ctx.drawImage(img, 0, 0, width, height);
    const webpBlob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob(resolve, 'image/webp', quality)
    );
    canvas.width = 0;
    canvas.height = 0;
    if (webpBlob && (webpBlob.size < file.size || scale < 1)) {
      return { blob: webpBlob, contentType: 'image/webp' };
    }
    return { blob: file, contentType: fallbackType };
  } catch {
    return { blob: file, contentType: fallbackType };
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

export async function uploadCoverImage(mangaId: string, file: File): Promise<string> {
  const { blob, contentType } = await optimizeImageToWebP(file, 720, 0.8);

  const preferImgbb = await isImgbbConfigured();
  const canUseFirebase = preferImgbb ? false : await isFirebaseStorageAvailable();
  if (preferImgbb || !canUseFirebase) {
    return uploadToServerFallback(blob, contentType, {
      kind: 'cover',
      mangaId,
    });
  }

  const storageRef = ref(storage, `mangas/${mangaId}/cover_${Date.now()}.webp`);
  const task = uploadBytesResumable(storageRef, blob, { contentType });
  try {
    return await new Promise<string>((resolve, reject) => {
      task.on(
        'state_changed',
        () => {},
        (error) => reject(error),
        async () => {
          try {
            resolve(await getDownloadURL(task.snapshot.ref));
          } catch (err) {
            reject(err);
          }
        }
      );
    });
  } catch (err) {
    const code = (err as { code?: string })?.code || '';
    if (code === 'storage/unknown' || code === 'storage/bucket-not-found') {
      cachedStorageAvailable = false;
      return uploadToServerFallback(blob, contentType, {
        kind: 'cover',
        mangaId,
      });
    }
    throw formatStorageError(err);
  }
}

export async function uploadBannerImage(mangaId: string, file: File): Promise<string> {
  const { blob, contentType } = await optimizeImageToWebP(file, 1600, 0.82);

  const preferImgbb = await isImgbbConfigured();
  const canUseFirebase = preferImgbb ? false : await isFirebaseStorageAvailable();
  if (preferImgbb || !canUseFirebase) {
    return uploadToServerFallback(blob, contentType, {
      kind: 'banner',
      mangaId,
    });
  }

  const storageRef = ref(storage, `mangas/${mangaId}/banner_${Date.now()}.webp`);
  const task = uploadBytesResumable(storageRef, blob, { contentType });
  try {
    return await new Promise<string>((resolve, reject) => {
      task.on(
        'state_changed',
        () => {},
        (error) => reject(error),
        async () => {
          try {
            resolve(await getDownloadURL(task.snapshot.ref));
          } catch (err) {
            reject(err);
          }
        }
      );
    });
  } catch (err) {
    const code = (err as { code?: string })?.code || '';
    if (code === 'storage/unknown' || code === 'storage/bucket-not-found') {
      cachedStorageAvailable = false;
      return uploadToServerFallback(file, contentType, {
        kind: 'banner',
        mangaId,
      });
    }
    throw formatStorageError(err);
  }
}

export interface MangaUpsertInput {
  id: string;
  title: string;
  author: string;
  synopsis: string;
  coverUrl?: string;
  bannerUrl?: string;
  status: MangaStatus;
  ageRating: AgeRating;
  language: string;
  readingDirection: ReadingDirection;
  genres: string[];
  year: number;
  published: boolean;
  featured: boolean;
  featuredOrder?: number;
  rating?: number;
  chapterCount?: number;
  views?: number;
}

export async function createOrUpdateManga(
  input: MangaUpsertInput,
  isNew: boolean
): Promise<string> {
  const title = input.title.trim().slice(0, 160);
  const author = input.author.trim().slice(0, 120);
  const synopsis = input.synopsis.trim().slice(0, 2000);
  const language = (input.language.trim() || 'EN').slice(0, 32);

  if (!title) throw new Error('Title is required.');
  if (!author) throw new Error('Author is required.');
  if (!synopsis) throw new Error('Synopsis is required.');
  if (language.length < 2) throw new Error('Language must be at least 2 characters.');

  const rawCover = input.coverUrl?.trim();
  const rawBanner = input.bannerUrl?.trim();
  if (rawCover && rawCover.startsWith('data:')) {
    throw new Error('Cover image cannot be a base64 data URI. Upload a file or paste an https:// URL.');
  }
  if (rawBanner && rawBanner.startsWith('data:')) {
    throw new Error('Banner image cannot be a base64 data URI. Upload a file or paste an https:// URL.');
  }
  const safeCover = rawCover ? rawCover.slice(0, 1000) : undefined;
  const safeBanner = rawBanner ? rawBanner.slice(0, 1000) : undefined;

  const yearNum = Number.isFinite(input.year) ? Math.round(input.year) : new Date().getFullYear();
  const ratingNum =
    typeof input.rating === 'number' && Number.isFinite(input.rating) ? input.rating : 0;
  const chapterCountNum =
    typeof input.chapterCount === 'number' && Number.isFinite(input.chapterCount)
      ? Math.round(input.chapterCount)
      : 0;
  const viewsNum =
    typeof input.views === 'number' && Number.isFinite(input.views) ? Math.round(input.views) : 0;

  let targetId = slugifyId(input.id || title);
  let docRef = doc(db, 'mangas', targetId);

  // Avoid failing allow update (createdAt immutability) if a new manga slug already exists
  if (isNew) {
    try {
      const { getDoc } = await import('firebase/firestore');
      const existingSnap = await getDoc(docRef);
      if (existingSnap.exists()) {
        targetId = `${targetId.slice(0, 56)}-${Date.now().toString(36).slice(-5)}`;
        docRef = doc(db, 'mangas', targetId);
      }
    } catch {
      // If pre-check fails, proceed directly to setDoc and let real error surface
    }
  }

  const path = `mangas/${targetId}`;
  const base: Record<string, unknown> = {
    id: targetId,
    title,
    author,
    synopsis,
    status: input.status,
    ageRating: input.ageRating,
    language,
    readingDirection: input.readingDirection,
    published: Boolean(input.published),
    featured: Boolean(input.featured),
    year: Math.max(1900, Math.min(2100, yearNum)),
    genres: input.genres.filter((g) => typeof g === 'string' && g.trim().length > 0).slice(0, 10),
    rating: Math.max(0, Math.min(5, ratingNum)),
    chapterCount: Math.max(0, Math.min(10000, chapterCountNum)),
    views: Math.max(0, viewsNum),
    updatedAt: serverTimestamp(),
  };
  if (safeCover) base.coverUrl = safeCover;
  if (safeBanner) {
    base.bannerUrl = safeBanner;
  } else if (!isNew && input.bannerUrl !== undefined) {
    base.bannerUrl = '';
  }
  if (typeof input.featuredOrder === 'number' && Number.isFinite(input.featuredOrder)) {
    base.featuredOrder = Math.max(0, Math.min(999, Math.round(input.featuredOrder)));
  }

  try {
    if (isNew) {
      await setDoc(docRef, { ...base, createdAt: serverTimestamp() });
    } else {
      const { id: _ignored, ...updateFields } = base;
      void _ignored;
      await updateDoc(docRef, updateFields);
    }
    return targetId;
  } catch (error) {
    handleFirestoreError(error, isNew ? OperationType.CREATE : OperationType.UPDATE, path);
  }
}

export async function syncMangaRatingAggregate(
  mangaId: string,
  avgRating: number
): Promise<void> {
  const safe = Number.isFinite(avgRating)
    ? Math.max(0, Math.min(5, Number(avgRating.toFixed(2))))
    : 0;
  try {
    await updateDoc(doc(db, 'mangas', mangaId), {
      rating: safe,
      updatedAt: serverTimestamp(),
    });
  } catch {
    // Ignore silently — UI always displays the live subcollection aggregate
  }
}

export async function updateMangaBanner(
  manga: MangaTitle,
  bannerUrl: string
): Promise<void> {
  const cleanUrl = bannerUrl.trim();
  if (cleanUrl.startsWith('data:')) {
    throw new Error('Banner cannot be a base64 data URI. Upload an image or paste an https:// URL.');
  }
  const safeUrl = cleanUrl.slice(0, 1000);
  const path = `mangas/${manga.id}`;
  try {
    await updateDoc(doc(db, 'mangas', manga.id), {
      bannerUrl: safeUrl,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    try {
      await createOrUpdateManga(
        {
          id: manga.id,
          title: manga.title,
          author: manga.author,
          synopsis: manga.synopsis,
          coverUrl: manga.coverUrl,
          bannerUrl: safeUrl || undefined,
          status: manga.status,
          ageRating: manga.ageRating,
          language: manga.language,
          readingDirection: manga.readingDirection,
          genres: manga.genres,
          year: manga.year,
          published: manga.published,
          featured: manga.featured,
          featuredOrder: manga.featuredOrder,
          rating: manga.rating,
          chapterCount: manga.chapterCount,
          views: manga.views,
        },
        true
      );
    } catch {
      handleFirestoreError(error, OperationType.UPDATE, path);
    }
  }
}

export async function saveHeroOrder(orderedMangas: MangaTitle[]): Promise<void> {
  for (let i = 0; i < orderedMangas.length; i++) {
    const m = orderedMangas[i];
    try {
      await updateDoc(doc(db, 'mangas', m.id), {
        featured: true,
        featuredOrder: i,
        updatedAt: serverTimestamp(),
      });
    } catch {
      await createOrUpdateManga(
        {
          id: m.id,
          title: m.title,
          author: m.author,
          synopsis: m.synopsis,
          coverUrl: m.coverUrl,
          bannerUrl: m.bannerUrl,
          status: m.status,
          ageRating: m.ageRating,
          language: m.language,
          readingDirection: m.readingDirection,
          genres: m.genres,
          year: m.year,
          published: m.published,
          featured: true,
          featuredOrder: i,
          rating: m.rating,
          chapterCount: m.chapterCount,
          views: m.views,
        },
        true
      );
    }
  }
}

export async function toggleMangaFlag(
  manga: MangaTitle,
  field: 'published' | 'featured',
  value: boolean,
  featuredOrder?: number
): Promise<void> {
  const path = `mangas/${manga.id}`;
  const patch: Record<string, unknown> = {
    [field]: value,
    updatedAt: serverTimestamp(),
  };
  if (field === 'featured' && typeof featuredOrder === 'number' && Number.isFinite(featuredOrder)) {
    patch.featuredOrder = Math.max(0, Math.min(999, Math.round(featuredOrder)));
  }
  try {
    await updateDoc(doc(db, 'mangas', manga.id), patch);
  } catch (error) {
    // If the demo title has not been persisted into Firestore yet, upsert it cleanly
    try {
      await createOrUpdateManga(
        {
          id: manga.id,
          title: manga.title,
          author: manga.author,
          synopsis: manga.synopsis,
          coverUrl: manga.coverUrl,
          bannerUrl: manga.bannerUrl,
          status: manga.status,
          ageRating: manga.ageRating,
          language: manga.language,
          readingDirection: manga.readingDirection,
          genres: manga.genres,
          year: manga.year,
          published: field === 'published' ? value : manga.published,
          featured: field === 'featured' ? value : manga.featured,
          featuredOrder:
            field === 'featured' && typeof featuredOrder === 'number'
              ? featuredOrder
              : manga.featuredOrder,
          rating: manga.rating,
          chapterCount: manga.chapterCount,
          views: manga.views,
        },
        true
      );
    } catch {
      handleFirestoreError(error, OperationType.UPDATE, path);
    }
  }
}

export async function deleteMangaRecord(mangaId: string): Promise<void> {
  const path = `mangas/${mangaId}`;
  try {
    // Clean up nested subcollections (chapters, ratings, reviews & votes) before removing parent doc
    const [chSnap, ratingSnap, reviewSnap] = await Promise.all([
      getDocs(query(collection(db, 'mangas', mangaId, 'chapters'), limit(100))).catch(() => null),
      getDocs(query(collection(db, 'mangas', mangaId, 'ratings'), limit(100))).catch(() => null),
      getDocs(query(collection(db, 'mangas', mangaId, 'reviews'), limit(100))).catch(() => null),
    ]);

    const deletes: Promise<void>[] = [];
    chSnap?.docs.forEach((chDoc) => deletes.push(deleteDoc(chDoc.ref).catch(() => {})));
    ratingSnap?.docs.forEach((rDoc) => deletes.push(deleteDoc(rDoc.ref).catch(() => {})));
    reviewSnap?.docs.forEach((revDoc) => deletes.push(deleteDoc(revDoc.ref).catch(() => {})));
    await Promise.all(deletes);

    await deleteDoc(doc(db, 'mangas', mangaId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function deleteAllMangasFromDatabase(): Promise<number> {
  const path = 'mangas';
  try {
    const snap = await getDocs(query(collection(db, path), limit(200)));
    for (const docSnap of snap.docs) {
      await deleteMangaRecord(docSnap.id);
    }

    // Remove any obsolete starter-manga tombstone records as well
    const tombstoneSnap = await getDocs(query(collection(db, 'deleted_mangas'), limit(100))).catch(
      () => null
    );
    if (tombstoneSnap && !tombstoneSnap.empty) {
      await Promise.all(tombstoneSnap.docs.map((d) => deleteDoc(d.ref).catch(() => {})));
    }

    return snap.size;
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function publishChapterWithPages(
  manga: MangaTitle,
  chapterNumber: number,
  chapterTitle: string,
  pages: ProcessedWebPPage[],
  publishImmediately: boolean,
  onProgress: (pct: number, statusText: string) => void
): Promise<{ chapterId: string; uploadedUrls: string[] }> {
  const chapterId = `${manga.id}-ch-${chapterNumber}`.replace(/[^a-zA-Z0-9_\-]/g, '-').slice(0, 128);
  const uploadedUrls: string[] = [];

  for (let i = 0; i < pages.length; i++) {
    onProgress(
      Math.round((i / Math.max(1, pages.length)) * 85),
      `Uploading WebP page ${i + 1} of ${pages.length}…`
    );
    const url = await uploadWebPPage(manga.id, chapterId, i, pages[i].blob);
    uploadedUrls.push(url);
  }

  onProgress(92, 'Saving chapter metadata to Firestore…');
  // Ensure parent manga document exists before creating chapter subcollection record
  const { getDoc } = await import('firebase/firestore');
  let resolvedMangaId = manga.id;
  const parentSnap = await getDoc(doc(db, 'mangas', resolvedMangaId));
  if (!parentSnap.exists()) {
    resolvedMangaId = await createOrUpdateManga(
      {
        id: manga.id,
        title: manga.title,
        author: manga.author,
        synopsis: manga.synopsis,
        coverUrl: manga.coverUrl,
        bannerUrl: manga.bannerUrl,
        status: manga.status,
        ageRating: manga.ageRating,
        language: manga.language,
        readingDirection: manga.readingDirection,
        genres: manga.genres,
        year: manga.year,
        published: manga.published,
        featured: manga.featured,
        featuredOrder: manga.featuredOrder,
        rating: manga.rating,
        chapterCount: Math.max(manga.chapterCount, chapterNumber),
        views: manga.views,
      },
      true
    );
  }

  const finalChapterId = `${resolvedMangaId}-ch-${chapterNumber}`
    .replace(/[^a-zA-Z0-9_\-]/g, '-')
    .slice(0, 128);

  const safePageUrls = uploadedUrls
    .filter((u) => typeof u === 'string' && !u.startsWith('data:') && u.length <= 1000)
    .slice(0, 200);

  const safePageCount = Math.max(1, Math.min(500, pages.length));
  const safeTitle = chapterTitle.trim().slice(0, 180) || `Chapter ${chapterNumber}`;
  const path = `mangas/${resolvedMangaId}/chapters/${finalChapterId}`;
  const chapterRef = doc(db, 'mangas', resolvedMangaId, 'chapters', finalChapterId);

  let chapterExists = false;
  try {
    const existingChapterSnap = await getDoc(chapterRef);
    chapterExists = existingChapterSnap.exists();
  } catch {
    chapterExists = false;
  }

  try {
    if (chapterExists) {
      // Preserve immutable id, mangaId, and createdAt when re-uploading/replacing a chapter
      await updateDoc(chapterRef, {
        number: chapterNumber,
        title: safeTitle,
        pageCount: safePageCount,
        pageUrls: safePageUrls,
        published: publishImmediately,
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(chapterRef, {
        id: finalChapterId,
        mangaId: resolvedMangaId,
        number: chapterNumber,
        title: safeTitle,
        pageCount: safePageCount,
        pageUrls: safePageUrls,
        published: publishImmediately,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    // Keep parent chapterCount synced in Firestore
    await updateDoc(doc(db, 'mangas', resolvedMangaId), {
      chapterCount: Math.max(manga.chapterCount, chapterNumber),
      updatedAt: serverTimestamp(),
    }).catch(() => {});
  } catch (error) {
    handleFirestoreError(
      error,
      chapterExists ? OperationType.UPDATE : OperationType.CREATE,
      path
    );
  }

  onProgress(100, chapterExists ? 'Chapter updated and saved.' : 'Chapter uploaded and saved.');
  return { chapterId: finalChapterId, uploadedUrls };
}

export async function fetchAdminCollections(): Promise<{
  genres: AdminGenreRecord[];
  requests: AdminRequestRecord[];
  reports: AdminReportRecord[];
  bans: AdminBanRecord[];
}> {
  const [genreSnap, reqSnap, repSnap, banSnap] = await Promise.all([
    getDocs(query(collection(db, 'genres'), limit(50))).catch(() => null),
    getDocs(query(collection(db, 'requests'), limit(50))).catch(() => null),
    getDocs(query(collection(db, 'reports'), limit(50))).catch(() => null),
    getDocs(query(collection(db, 'bans'), limit(50))).catch(() => null),
  ]);

  const genres: AdminGenreRecord[] = [];
  genreSnap?.forEach((d) => {
    const data = d.data();
    if (typeof data.name === 'string') genres.push({ id: d.id, name: data.name });
  });

  const requests: AdminRequestRecord[] = [];
  reqSnap?.forEach((d) => {
    const data = d.data();
    requests.push({
      id: d.id,
      ownerId: String(data.ownerId || ''),
      title: String(data.title || ''),
      author: String(data.author || ''),
      synopsis: String(data.synopsis || ''),
      language: String(data.language || 'EN'),
      contactEmail: String(data.contactEmail || ''),
      proofNotes: typeof data.proofNotes === 'string' ? data.proofNotes : undefined,
      status: data.status === 'approved' || data.status === 'rejected' ? data.status : 'pending',
      rejectionReason: typeof data.rejectionReason === 'string' ? data.rejectionReason : undefined,
    });
  });

  const reports: AdminReportRecord[] = [];
  repSnap?.forEach((d) => {
    const data = d.data();
    reports.push({
      id: d.id,
      ownerId: String(data.ownerId || ''),
      kind: data.kind === 'takedown' ? 'takedown' : 'review_report',
      targetId: String(data.targetId || ''),
      reason: String(data.reason || ''),
      status: data.status === 'resolved' || data.status === 'dismissed' ? data.status : 'open',
    });
  });

  const bans: AdminBanRecord[] = [];
  banSnap?.forEach((d) => {
    const data = d.data();
    bans.push({
      userId: d.id,
      reason: String(data.reason || ''),
      bannedBy: String(data.bannedBy || ''),
    });
  });

  return { genres, requests, reports, bans };
}

export async function addGenreRecord(name: string): Promise<AdminGenreRecord> {
  const id = slugifyId(name);
  const cleanName = name.trim().slice(0, 40);
  const path = `genres/${id}`;
  try {
    await setDoc(doc(db, 'genres', id), {
      id,
      name: cleanName,
      createdAt: serverTimestamp(),
    });
    return { id, name: cleanName };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function deleteGenreRecord(id: string): Promise<void> {
  const path = `genres/${id}`;
  try {
    await deleteDoc(doc(db, 'genres', id));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function approveRequestAsDraft(req: AdminRequestRecord): Promise<string> {
  const draftId = slugifyId(req.title);
  await createOrUpdateManga(
    {
      id: draftId,
      title: req.title,
      author: req.author,
      synopsis: req.synopsis,
      status: 'ongoing',
      ageRating: 'teen',
      language: req.language,
      readingDirection: 'ltr',
      genres: [],
      year: new Date().getFullYear(),
      published: false,
      featured: false,
      chapterCount: 0,
      views: 0,
    },
    true
  );

  const path = `requests/${req.id}`;
  try {
    await updateDoc(doc(db, 'requests', req.id), {
      status: 'approved',
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }

  return draftId;
}

export async function rejectRequestRecord(requestId: string, reason: string): Promise<void> {
  const path = `requests/${requestId}`;
  try {
    await updateDoc(doc(db, 'requests', requestId), {
      status: 'rejected',
      rejectionReason: reason.trim().slice(0, 500),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function resolveReportRecord(
  reportId: string,
  status: 'resolved' | 'dismissed'
): Promise<void> {
  const path = `reports/${reportId}`;
  try {
    await updateDoc(doc(db, 'reports', reportId), {
      status,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function createBanRecord(
  userId: string,
  reason: string,
  bannedBy: string
): Promise<void> {
  const path = `bans/${userId}`;
  try {
    await setDoc(doc(db, 'bans', userId), {
      userId,
      reason: reason.trim().slice(0, 500),
      bannedBy,
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function removeBanRecord(userId: string): Promise<void> {
  const path = `bans/${userId}`;
  try {
    await deleteDoc(doc(db, 'bans', userId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}
