import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { getDownloadURL, ref, uploadBytes } from 'firebase/storage';
import { db, handleFirestoreError, OperationType, storage } from '../firebase';

export interface CloudReview {
  id: string;
  ownerId: string;
  mangaId: string;
  authorName: string;
  rating: number;
  body: string;
  spoiler: boolean;
  helpfulCount: number;
  dateLabel: string;
  createdAtMs: number;
  votedByMe?: boolean;
}

export interface MangaRatingsSummary {
  userStars: number | null;
  cloudCount: number;
  cloudSum: number;
  cloudBuckets: [number, number, number, number, number]; // 5★ down to 1★ counts
}

export interface UserMangaRequestRecord {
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
  createdAtMs: number;
}

const REQUEST_COOLDOWN_KEY = 'mangazen_last_request_at_v1';
export const REQUEST_COOLDOWN_MS = 5 * 60 * 1000; // 5 minutes between submissions
export const MAX_PENDING_REQUESTS = 3;

function toMs(val: unknown): number {
  if (val instanceof Timestamp) return val.toMillis();
  if (typeof val === 'number') return val;
  return Date.now();
}

function formatShortDate(ms: number): string {
  return new Date(ms).toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
}

function makeDocId(prefix: string): string {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`.slice(0, 128);
}

// ---------- RATINGS ----------

export async function fetchMangaRatings(
  mangaId: string,
  currentUid?: string
): Promise<MangaRatingsSummary> {
  const path = `mangas/${mangaId}/ratings`;
  const buckets: [number, number, number, number, number] = [0, 0, 0, 0, 0];
  let cloudCount = 0;
  let cloudSum = 0;
  let userStars: number | null = null;

  try {
    const snap = await getDocs(
      query(collection(db, path), where('mangaId', '==', mangaId), limit(200))
    );
    snap.forEach((docSnap) => {
      const data = docSnap.data();
      const stars = typeof data.stars === 'number' ? Math.round(data.stars) : 0;
      if (stars >= 1 && stars <= 5) {
        cloudCount += 1;
        cloudSum += stars;
        buckets[5 - stars] += 1;
        if (currentUid && docSnap.id === currentUid) {
          userStars = stars;
        }
      }
    });
  } catch (error) {
    try {
      handleFirestoreError(error, OperationType.LIST, path);
    } catch {
      // Return empty cloud summary cleanly on read denial
    }
  }

  return { userStars, cloudCount, cloudSum, cloudBuckets: buckets };
}

export async function submitMangaRating(
  mangaId: string,
  userId: string,
  stars: number
): Promise<void> {
  const safeStars = Math.max(1, Math.min(5, Math.round(stars)));
  const path = `mangas/${mangaId}/ratings/${userId}`;
  try {
    await setDoc(doc(db, 'mangas', mangaId, 'ratings', userId), {
      userId,
      mangaId,
      stars: safeStars,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

// ---------- REVIEWS & HELPFUL VOTES ----------

export async function fetchMangaReviews(
  mangaId: string,
  currentUid?: string
): Promise<CloudReview[]> {
  const path = `mangas/${mangaId}/reviews`;
  try {
    const snap = await getDocs(
      query(collection(db, path), where('mangaId', '==', mangaId), limit(60))
    );
    const items: CloudReview[] = [];
    for (const docSnap of snap.docs) {
      const d = docSnap.data();
      const createdAtMs = toMs(d.createdAt);
      let votedByMe = false;
      if (currentUid) {
        try {
          const voteSnap = await getDoc(
            doc(db, 'mangas', mangaId, 'reviews', docSnap.id, 'votes', currentUid)
          );
          votedByMe = voteSnap.exists();
        } catch {
          votedByMe = false;
        }
      }
      items.push({
        id: docSnap.id,
        ownerId: String(d.ownerId || ''),
        mangaId: String(d.mangaId || mangaId),
        authorName: String(d.authorName || 'Reader'),
        rating: typeof d.rating === 'number' ? d.rating : 5,
        body: String(d.body || ''),
        spoiler: Boolean(d.spoiler),
        helpfulCount: typeof d.helpfulCount === 'number' ? d.helpfulCount : 0,
        dateLabel: formatShortDate(createdAtMs),
        createdAtMs,
        votedByMe,
      });
    }
    return items.sort((a, b) => b.createdAtMs - a.createdAtMs);
  } catch (error) {
    try {
      handleFirestoreError(error, OperationType.LIST, path);
    } catch {
      return [];
    }
    return [];
  }
}

export async function submitMangaReview(input: {
  mangaId: string;
  ownerId: string;
  authorName: string;
  rating: number;
  body: string;
  spoiler: boolean;
}): Promise<CloudReview> {
  const id = makeDocId('rev');
  const path = `mangas/${input.mangaId}/reviews/${id}`;
  const cleanBody = input.body.trim().slice(0, 2000);
  const cleanAuthor = input.authorName.trim().slice(0, 80) || 'Reader';
  const safeRating = Math.max(1, Math.min(5, Math.round(input.rating)));

  try {
    await setDoc(doc(db, 'mangas', input.mangaId, 'reviews', id), {
      id,
      ownerId: input.ownerId,
      mangaId: input.mangaId,
      authorName: cleanAuthor,
      rating: safeRating,
      body: cleanBody,
      spoiler: input.spoiler,
      helpfulCount: 0,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    const now = Date.now();
    return {
      id,
      ownerId: input.ownerId,
      mangaId: input.mangaId,
      authorName: cleanAuthor,
      rating: safeRating,
      body: cleanBody,
      spoiler: input.spoiler,
      helpfulCount: 0,
      dateLabel: formatShortDate(now),
      createdAtMs: now,
      votedByMe: false,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateMangaReview(
  mangaId: string,
  reviewId: string,
  updates: { rating: number; body: string; spoiler: boolean }
): Promise<void> {
  const path = `mangas/${mangaId}/reviews/${reviewId}`;
  try {
    await updateDoc(doc(db, 'mangas', mangaId, 'reviews', reviewId), {
      rating: Math.max(1, Math.min(5, Math.round(updates.rating))),
      body: updates.body.trim().slice(0, 2000),
      spoiler: updates.spoiler,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteMangaReview(mangaId: string, reviewId: string): Promise<void> {
  const path = `mangas/${mangaId}/reviews/${reviewId}`;
  try {
    await deleteDoc(doc(db, 'mangas', mangaId, 'reviews', reviewId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

/**
 * Atomic writeBatch updating helpfulCount and creating/removing the voter's
 * tracking document in lockstep to satisfy the exists/existsAfter security rule.
 */
export async function toggleReviewHelpfulVote(
  mangaId: string,
  review: CloudReview,
  userId: string
): Promise<{ voted: boolean; helpfulCount: number }> {
  const voteRef = doc(db, 'mangas', mangaId, 'reviews', review.id, 'votes', userId);
  const reviewRef = doc(db, 'mangas', mangaId, 'reviews', review.id);
  const adding = !review.votedByMe;
  const nextCount = Math.max(0, review.helpfulCount + (adding ? 1 : -1));

  const batch = writeBatch(db);
  if (adding) {
    batch.set(voteRef, {
      userId,
      reviewId: review.id,
      createdAt: serverTimestamp(),
    });
  } else {
    batch.delete(voteRef);
  }
  batch.update(reviewRef, { helpfulCount: nextCount });

  try {
    await batch.commit();
    return { voted: adding, helpfulCount: nextCount };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `mangas/${mangaId}/reviews/${review.id}`);
  }
}

// ---------- REPORTS ----------

export async function submitReportTicket(input: {
  ownerId: string;
  kind: 'review_report' | 'takedown';
  targetId: string;
  reason: string;
}): Promise<void> {
  const id = makeDocId('rep');
  const path = `reports/${id}`;
  try {
    await setDoc(doc(db, 'reports', id), {
      id,
      ownerId: input.ownerId,
      kind: input.kind,
      targetId: input.targetId.slice(0, 128),
      reason: input.reason.trim().slice(0, 1000),
      status: 'open',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

// ---------- MANGA REQUESTS ----------

export function getRemainingCooldownSeconds(): number {
  try {
    const last = Number(window.localStorage.getItem(REQUEST_COOLDOWN_KEY) || '0');
    const diff = REQUEST_COOLDOWN_MS - (Date.now() - last);
    return diff > 0 ? Math.ceil(diff / 1000) : 0;
  } catch {
    return 0;
  }
}

export async function fetchMyMangaRequests(uid: string): Promise<UserMangaRequestRecord[]> {
  const path = 'requests';
  try {
    const snap = await getDocs(
      query(collection(db, path), where('ownerId', '==', uid), limit(30))
    );
    const rows: UserMangaRequestRecord[] = [];
    snap.forEach((d) => {
      const data = d.data();
      rows.push({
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
        createdAtMs: toMs(data.createdAt),
      });
    });
    return rows.sort((a, b) => b.createdAtMs - a.createdAtMs);
  } catch (error) {
    try {
      handleFirestoreError(error, OperationType.LIST, path);
    } catch {
      return [];
    }
    return [];
  }
}

export async function submitMangaRequest(input: {
  ownerId: string;
  title: string;
  author: string;
  synopsis: string;
  language: string;
  contactEmail: string;
  ownershipConfirmed: boolean;
  proofNotes: string;
  coverFile?: File | null;
  sampleFile?: File | null;
}): Promise<UserMangaRequestRecord> {
  if (!input.ownershipConfirmed) {
    throw new Error('You must confirm ownership or publishing permission.');
  }

  const id = makeDocId('req');
  const noteParts = [input.proofNotes.trim()];

  // Upload optional cover & sample files to Firebase Storage (size/type validated)
  if (input.coverFile) {
    if (input.coverFile.size > 5 * 1024 * 1024) {
      throw new Error('Cover image must be under 5 MB.');
    }
    if (!['image/png', 'image/jpeg', 'image/webp'].includes(input.coverFile.type)) {
      throw new Error('Cover must be a PNG, JPG, or WebP image.');
    }
    try {
      const storageRef = ref(storage, `requests/${input.ownerId}/${id}_cover_${input.coverFile.name}`);
      await uploadBytes(storageRef, input.coverFile, { contentType: input.coverFile.type });
      const url = await getDownloadURL(storageRef);
      noteParts.push(`Cover: ${url}`);
    } catch {
      noteParts.push(`Cover file attached: ${input.coverFile.name}`);
    }
  }

  if (input.sampleFile) {
    if (input.sampleFile.size > 15 * 1024 * 1024) {
      throw new Error('Sample/manuscript file must be under 15 MB.');
    }
    const allowedSampleTypes = [
      'image/png',
      'image/jpeg',
      'image/webp',
      'application/pdf',
      'application/zip',
      'application/x-zip-compressed',
      'application/x-cbz',
    ];
    const hasAllowedExt = /\.(cbz|zip|pdf|png|jpe?g|webp)$/i.test(input.sampleFile.name);
    if (!allowedSampleTypes.includes(input.sampleFile.type) && !hasAllowedExt) {
      throw new Error('Sample file must be PNG, JPG, WebP, PDF, ZIP, or CBZ.');
    }
    try {
      const storageRef = ref(storage, `requests/${input.ownerId}/${id}_sample_${input.sampleFile.name}`);
      await uploadBytes(storageRef, input.sampleFile, {
        contentType: input.sampleFile.type || 'application/octet-stream',
      });
      const url = await getDownloadURL(storageRef);
      noteParts.push(`Sample: ${url}`);
    } catch {
      noteParts.push(`Sample file attached: ${input.sampleFile.name}`);
    }
  }

  const combinedNotes = noteParts.filter(Boolean).join('\n').slice(0, 1000);
  const path = `requests/${id}`;
  try {
    const payload: Record<string, unknown> = {
      id,
      ownerId: input.ownerId,
      title: input.title.trim().slice(0, 160),
      author: input.author.trim().slice(0, 120),
      synopsis: input.synopsis.trim().slice(0, 2000),
      language: input.language.trim().slice(0, 32),
      contactEmail: input.contactEmail.trim().slice(0, 254),
      ownershipConfirmed: true,
      status: 'pending',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    if (combinedNotes) payload.proofNotes = combinedNotes;
    await setDoc(doc(db, 'requests', id), payload);
    try {
      window.localStorage.setItem(REQUEST_COOLDOWN_KEY, String(Date.now()));
    } catch {
      // Ignore storage failures
    }
    return {
      id,
      ownerId: input.ownerId,
      title: input.title.trim(),
      author: input.author.trim(),
      synopsis: input.synopsis.trim(),
      language: input.language.trim(),
      contactEmail: input.contactEmail.trim(),
      proofNotes: combinedNotes || undefined,
      status: 'pending',
      createdAtMs: Date.now(),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}
