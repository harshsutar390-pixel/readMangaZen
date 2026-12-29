import {
  collection,
  deleteDoc,
  doc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  where,
  writeBatch,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../firebase';
import { MangaTitle, PageBookmark, ReadingProgress } from '../types/manga';

function toMillis(val: unknown): number {
  if (val instanceof Timestamp) return val.toMillis();
  if (typeof val === 'number') return val;
  return Date.now();
}

function parseChapterNumberFromId(chapterId: string): number | null {
  const match = chapterId.match(/-ch-(\d+(?:\.\d+)?)$/);
  if (!match) return null;
  const num = Number(match[1]);
  return Number.isFinite(num) ? num : null;
}

function hydrateProgressRecord(
  raw: Record<string, unknown>,
  catalog: MangaTitle[]
): ReadingProgress | null {
  const mangaId = typeof raw.mangaId === 'string' ? raw.mangaId : null;
  const chapterId = typeof raw.chapterId === 'string' ? raw.chapterId : null;
  const page = typeof raw.page === 'number' ? raw.page : 0;
  const totalPages = typeof raw.totalPages === 'number' ? raw.totalPages : 1;
  if (!mangaId || !chapterId) return null;

  const manga = catalog.find((m) => m.id === mangaId);
  const chapter = manga?.chapters.find((c) => c.id === chapterId);
  const fallbackNum = parseChapterNumberFromId(chapterId) ?? 1;

  return {
    mangaId,
    chapterId,
    chapterNumber: chapter?.number ?? fallbackNum,
    chapterTitle: chapter?.title ?? `Chapter ${chapter?.number ?? fallbackNum}`,
    page,
    totalPages,
    updatedAt: toMillis(raw.updatedAt),
  };
}

export interface CloudUserState {
  progressMap: Record<string, ReadingProgress>;
  myList: string[];
  bookmarks: PageBookmark[];
  readChaptersMap: Record<string, string[]>;
}

export async function fetchUserCloudState(
  uid: string,
  catalog: MangaTitle[]
): Promise<CloudUserState> {
  const progressPath = `users/${uid}/progress`;
  const listPath = `users/${uid}/list`;
  const bookmarksPath = `users/${uid}/bookmarks`;
  const readChaptersPath = `users/${uid}/read_chapters`;

  const [progressSnap, listSnap, bookmarksSnap, readChaptersSnap] = await Promise.all([
    getDocs(query(collection(db, progressPath), where('ownerId', '==', uid), limit(100))).catch(
      (err) => handleFirestoreError(err, OperationType.LIST, progressPath)
    ),
    getDocs(query(collection(db, listPath), where('ownerId', '==', uid), limit(100))).catch(
      (err) => handleFirestoreError(err, OperationType.LIST, listPath)
    ),
    getDocs(query(collection(db, bookmarksPath), where('ownerId', '==', uid), limit(100))).catch(
      (err) => handleFirestoreError(err, OperationType.LIST, bookmarksPath)
    ),
    getDocs(query(collection(db, readChaptersPath), where('ownerId', '==', uid), limit(500))).catch(
      () => null
    ),
  ]);

  const progressMap: Record<string, ReadingProgress> = {};
  progressSnap.forEach((docSnap) => {
    const entry = hydrateProgressRecord(docSnap.data(), catalog);
    if (entry) progressMap[entry.mangaId] = entry;
  });

  const myList: string[] = [];
  listSnap.forEach((docSnap) => {
    const mangaId = docSnap.data().mangaId;
    if (typeof mangaId === 'string') myList.push(mangaId);
  });

  const bookmarks: PageBookmark[] = [];
  bookmarksSnap.forEach((docSnap) => {
    const data = docSnap.data();
    if (
      typeof data.id === 'string' &&
      typeof data.mangaId === 'string' &&
      typeof data.chapterId === 'string' &&
      typeof data.page === 'number'
    ) {
      const manga = catalog.find((m) => m.id === data.mangaId);
      const chapter = manga?.chapters.find((c) => c.id === data.chapterId);
      const fallbackNum = parseChapterNumberFromId(data.chapterId) ?? 1;
      bookmarks.push({
        id: data.id,
        mangaId: data.mangaId,
        chapterId: data.chapterId,
        chapterNumber: chapter?.number ?? fallbackNum,
        page: data.page,
        label:
          typeof data.label === 'string'
            ? data.label
            : `Ch. ${chapter?.number ?? fallbackNum} · Page ${data.page + 1}`,
        createdAt: toMillis(data.createdAt),
      });
    }
  });

  const readChaptersMap: Record<string, string[]> = {};
  readChaptersSnap?.forEach((docSnap) => {
    const data = docSnap.data();
    if (typeof data.mangaId === 'string' && typeof data.chapterId === 'string') {
      const existing = readChaptersMap[data.mangaId] ?? [];
      if (!existing.includes(data.chapterId)) {
        readChaptersMap[data.mangaId] = [...existing, data.chapterId];
      }
    }
  });

  return { progressMap, myList, bookmarks, readChaptersMap };
}

/**
 * Merges browser-saved guest progress, My List items, bookmarks, and read chapters into the
 * authenticated verified user's Cloud Firestore collections (keeping the newest reading
 * progress per series).
 */
export async function mergeGuestDataToCloud(
  uid: string,
  catalog: MangaTitle[],
  localProgress: Record<string, ReadingProgress>,
  localList: string[],
  localBookmarks: PageBookmark[],
  localReadChapters: Record<string, string[]> = {}
): Promise<{ merged: CloudUserState; mergedCount: number }> {
  const cloud = await fetchUserCloudState(uid, catalog);
  const batch = writeBatch(db);
  let mergedCount = 0;

  const finalProgress: Record<string, ReadingProgress> = { ...cloud.progressMap };
  for (const [mangaId, localEntry] of Object.entries(localProgress)) {
    if (!/^[a-zA-Z0-9_\-]+$/.test(mangaId) || !/^[a-zA-Z0-9_\-]+$/.test(localEntry.chapterId)) {
      continue;
    }
    const cloudEntry = cloud.progressMap[mangaId];
    if (!cloudEntry || localEntry.updatedAt > cloudEntry.updatedAt) {
      const safeTotal = Math.max(1, Math.min(2000, Math.round(localEntry.totalPages)));
      const safePage = Math.max(0, Math.min(safeTotal, Math.round(localEntry.page)));
      batch.set(doc(db, 'users', uid, 'progress', mangaId), {
        ownerId: uid,
        mangaId,
        chapterId: localEntry.chapterId,
        page: safePage,
        totalPages: safeTotal,
        updatedAt: serverTimestamp(),
      });
      finalProgress[mangaId] = { ...localEntry, page: safePage, totalPages: safeTotal };
      mergedCount += 1;
    }
  }

  const listSet = new Set(cloud.myList);
  for (const mangaId of localList) {
    if (!/^[a-zA-Z0-9_\-]+$/.test(mangaId)) continue;
    if (!listSet.has(mangaId)) {
      batch.set(doc(db, 'users', uid, 'list', mangaId), {
        ownerId: uid,
        mangaId,
        createdAt: serverTimestamp(),
      });
      listSet.add(mangaId);
      mergedCount += 1;
    }
  }

  const bookmarkIds = new Set(cloud.bookmarks.map((b) => b.id));
  const finalBookmarks = [...cloud.bookmarks];
  for (const bm of localBookmarks) {
    if (
      !/^[a-zA-Z0-9_\-]+$/.test(bm.id) ||
      !/^[a-zA-Z0-9_\-]+$/.test(bm.mangaId) ||
      !/^[a-zA-Z0-9_\-]+$/.test(bm.chapterId)
    ) {
      continue;
    }
    if (!bookmarkIds.has(bm.id)) {
      batch.set(doc(db, 'users', uid, 'bookmarks', bm.id), {
        id: bm.id,
        ownerId: uid,
        mangaId: bm.mangaId,
        chapterId: bm.chapterId,
        page: Math.max(0, Math.min(2000, Math.round(bm.page))),
        label: bm.label.slice(0, 120),
        createdAt: serverTimestamp(),
      });
      finalBookmarks.push(bm);
      bookmarkIds.add(bm.id);
      mergedCount += 1;
    }
  }

  const finalReadChapters: Record<string, string[]> = {};
  Object.entries(cloud.readChaptersMap).forEach(([mangaId, ids]) => {
    finalReadChapters[mangaId] = [...ids];
  });
  for (const [mangaId, chapterIds] of Object.entries(localReadChapters)) {
    if (!/^[a-zA-Z0-9_\-]+$/.test(mangaId) || !Array.isArray(chapterIds)) continue;
    const existingSet = new Set(finalReadChapters[mangaId] ?? []);
    for (const chapterId of chapterIds) {
      if (typeof chapterId !== 'string' || !/^[a-zA-Z0-9_\-]+$/.test(chapterId)) continue;
      if (!existingSet.has(chapterId)) {
        batch.set(doc(db, 'users', uid, 'read_chapters', chapterId), {
          ownerId: uid,
          mangaId,
          chapterId,
          readAt: serverTimestamp(),
        });
        existingSet.add(chapterId);
        mergedCount += 1;
      }
    }
    finalReadChapters[mangaId] = Array.from(existingSet);
  }

  if (mergedCount > 0) {
    try {
      await batch.commit();
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, `users/${uid}`);
    }
  }

  return {
    merged: {
      progressMap: finalProgress,
      myList: Array.from(listSet),
      bookmarks: finalBookmarks,
      readChaptersMap: finalReadChapters,
    },
    mergedCount,
  };
}

export async function syncProgressToCloud(uid: string, entry: ReadingProgress): Promise<void> {
  const path = `users/${uid}/progress/${entry.mangaId}`;
  const safeTotal = Math.max(1, Math.min(2000, Math.round(entry.totalPages)));
  const safePage = Math.max(0, Math.min(safeTotal, Math.round(entry.page)));
  try {
    await setDoc(doc(db, 'users', uid, 'progress', entry.mangaId), {
      ownerId: uid,
      mangaId: entry.mangaId,
      chapterId: entry.chapterId,
      page: safePage,
      totalPages: safeTotal,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function syncReadChapterToCloud(
  uid: string,
  mangaId: string,
  chapterId: string
): Promise<void> {
  if (!/^[a-zA-Z0-9_\-]+$/.test(mangaId) || !/^[a-zA-Z0-9_\-]+$/.test(chapterId)) return;
  const path = `users/${uid}/read_chapters/${chapterId}`;
  try {
    await setDoc(doc(db, 'users', uid, 'read_chapters', chapterId), {
      ownerId: uid,
      mangaId,
      chapterId,
      readAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function syncMyListItemToCloud(
  uid: string,
  mangaId: string,
  added: boolean
): Promise<void> {
  const path = `users/${uid}/list/${mangaId}`;
  try {
    const ref = doc(db, 'users', uid, 'list', mangaId);
    if (added) {
      await setDoc(ref, {
        ownerId: uid,
        mangaId,
        createdAt: serverTimestamp(),
      });
    } else {
      await deleteDoc(ref);
    }
  } catch (error) {
    handleFirestoreError(error, added ? OperationType.CREATE : OperationType.DELETE, path);
  }
}

export async function syncBookmarkToCloud(
  uid: string,
  entry: PageBookmark,
  added: boolean
): Promise<void> {
  const path = `users/${uid}/bookmarks/${entry.id}`;
  try {
    const ref = doc(db, 'users', uid, 'bookmarks', entry.id);
    if (added) {
      await setDoc(ref, {
        id: entry.id,
        ownerId: uid,
        mangaId: entry.mangaId,
        chapterId: entry.chapterId,
        page: Math.max(0, Math.min(2000, Math.round(entry.page))),
        label: entry.label.slice(0, 120),
        createdAt: serverTimestamp(),
      });
    } else {
      await deleteDoc(ref);
    }
  } catch (error) {
    handleFirestoreError(error, added ? OperationType.CREATE : OperationType.DELETE, path);
  }
}
