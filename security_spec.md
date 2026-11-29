# Security Specification — Glow-Up Cloud Sync

## Data Invariants
1. Every document under `/users/{userId}` belongs strictly to the verified authenticated user (`request.auth != null`, `request.auth.token.email_verified == true`, `request.auth.uid == userId`).
2. Every document enforces `ownerId == request.auth.uid` on create and `incoming().ownerId == existing().ownerId` on update (immutable owner).
3. All `createdAt` fields must equal `request.time` on create and remain strictly immutable on update; `updatedAt` must equal `request.time` on create and update.
4. All document IDs (`userId`, `stateId`, `slotId`, `sessionId`, `photoId`) must pass `isValidId()` (`^[a-zA-Z0-9_\\-]+$`, `<= 128` chars), and `/appState/{stateId}` is restricted to `stateId == 'main'`.
5. No ghost/shadow keys are permitted (`hasAll` + `hasOnly` on create; `affectedKeys().hasOnly(...)` on update), and every string and list enforces explicit `.size()` boundaries.
6. No `list` queries on `/users` (PII isolation); subcollection `list` rules enforce `resource.data.ownerId == request.auth.uid` with zero `get()`/`exists()` calls.

## Dirty Dozen Adversarial Payloads
1. **Unauthenticated read/write** on `/users/uid1/appState/main` -> `PERMISSION_DENIED`.
2. **Cross-user access**: Authenticated `uid2` reading/writing `/users/uid1/appState/main` -> `PERMISSION_DENIED`.
3. **Unverified email**: Authenticated user with `email_verified: false` writing `/users/uid1/appState/main` -> `PERMISSION_DENIED`.
4. **Identity spoofing on create**: `uid1` creates `/users/uid1/appState/main` with `ownerId: "uid2"` -> `PERMISSION_DENIED`.
5. **Owner tampering on update**: `uid1` updates `ownerId` to `"uid2"` -> `PERMISSION_DENIED`.
6. **Ghost / shadow key injection**: `uid1` creates or updates `/users/uid1/appState/main` with extra field `isAdmin: true` -> `PERMISSION_DENIED`.
7. **Timestamp forgery**: `uid1` sends client-forged `createdAt` or `updatedAt` != `request.time` -> `PERMISSION_DENIED`.
8. **Immutable createdAt mutation**: `uid1` modifies `createdAt` during update -> `PERMISSION_DENIED`.
9. **ID poisoning**: `uid1` targets `/users/uid1/shavingSessions/bad$id..1500chars` -> `PERMISSION_DENIED`.
10. **Invalid appState ID**: `uid1` creates `/users/uid1/appState/other_doc` (only `'main'` allowed) -> `PERMISSION_DENIED`.
11. **Oversized string / Denial of Wallet**: `uid1` writes `dataUrl` > `850000` bytes or `notes` > `10000` chars -> `PERMISSION_DENIED`.
12. **Blanket `/users` list scraping**: `uid1` lists `/users` collection -> `PERMISSION_DENIED`.
