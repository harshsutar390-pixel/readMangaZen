# MangaZen Firestore Security Specification

## 1. Data Invariants
1. Public users (guests) may read `/mangas/{mangaId}` and `/mangas/{mangaId}/chapters/{chapterId}` only when `published == true` (and for chapters, the parent manga is also `published == true`).
2. Only verified admins (verified email bootstrap or `/admins/{uid}` record) can create, update, or delete `/mangas` and `/chapters`.
3. `/admins/{adminUid}` is strictly immutable from client SDKs; no user may elevate their own role.
4. User profiles (`/users/{userId}`) and all private subcollections (`progress`, `list`, `bookmarks`) are strictly isolated to `request.auth.uid == userId` or `isAdmin()`.
5. No raw image blobs or base64 data URLs are allowed in Firestore documents; all images belong in Firebase Storage or bundled static assets.
6. Every timestamp (`createdAt`, `updatedAt`) is verified against `request.time`.

## 2. Dirty Dozen Payloads (Must Return PERMISSION_DENIED)
1. Guest creates a manga document in `/mangas/fake-series`.
2. Non-admin authenticated user sets `published: true` on `/mangas/draft-1`.
3. User writes `/admins/{ownUid}` to self-assign admin privileges.
4. User A reads User B's `/users/userB` profile document (PII leak).
5. User A writes to `/users/userB/progress/starlit-ronin`.
6. Unverified email matching admin address attempts to delete `/mangas/starlit-ronin`.
7. Shadow update injecting `isAdmin: true` into `/users/userA`.
8. Oversized document ID (`> 128` chars) or invalid characters in `/mangas/bad$id!`.
9. Oversized `synopsis` (`> 2000` chars) on manga create/update.
10. Client spoofing `createdAt` with a past timestamp instead of `request.time`.
11. Orphaned chapter created under a non-existent `mangaId`.
12. Value poisoning: updating `page` to a negative number or string in `/users/userA/progress/starlit-ronin`.
