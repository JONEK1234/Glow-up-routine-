# Security Specification — Glow-Up Cross-Device Sync

## Data Invariants
1. Every document under `/users/{userId}` belongs strictly to the verified authenticated user (`request.auth != null`, `request.auth.token.email_verified == true`, `request.auth.uid == userId`).
2. Personal accountless workspace documents under `/workspaces/{workspaceId}` contain **zero PII** (no email, phone, address, or user credentials) and are locked to the dedicated high-entropy capability workspace ID (`glowup_vault_9f4k2m8p5q7w3x6z1c9v4b7n2m5r8t3y`) with `allow list: if false` on `/workspaces` and `appState`.
3. Every subcollection document under `/workspaces/{workspaceId}` enforces the Master Gate (`exists(/databases/$(database)/documents/workspaces/$(workspaceId))`), immutable `workspaceId`, immutable `createdAt == request.time` on create, and server-verified `updatedAt == request.time`.
4. All document IDs (`userId`, `workspaceId`, `stateId`, `slotId`, `sessionId`, `photoId`) must pass `isValidId()` (`^[a-zA-Z0-9_\\-]+$`, `<= 128` chars), and `/appState/{stateId}` is restricted to `stateId == 'main'`.
5. No ghost/shadow keys are permitted (`hasAll` + `hasOnly` on create; `affectedKeys().hasOnly(...)` on update), and every string and list enforces explicit `.size()` boundaries.
6. All `allow list` rules explicitly enforce `resource.data.ownerId == request.auth.uid` (under `/users`) or `resource.data.workspaceId == workspaceId` (under `/workspaces`) without `get()`/`exists()` calls.

## Dirty Dozen Adversarial Payloads
1. **Unauthenticated read/write** on `/users/uid1/appState/main` -> `PERMISSION_DENIED`.
2. **Cross-user access**: Authenticated `uid2` reading/writing `/users/uid1/appState/main` -> `PERMISSION_DENIED`.
3. **Unverified email**: Authenticated user with `email_verified: false` writing `/users/uid1/appState/main` -> `PERMISSION_DENIED`.
4. **Workspace ID guessing / injection**: Writing `/workspaces/other_id/appState/main` -> `PERMISSION_DENIED`.
5. **Workspace enumeration**: `list` query on `/workspaces` or `/workspaces/{id}/appState` -> `PERMISSION_DENIED`.
6. **WorkspaceId spoofing / mutation**: Creating or updating `/workspaces/.../appState/main` with mismatched `workspaceId` -> `PERMISSION_DENIED`.
7. **Ghost / shadow key injection**: Creating or updating `appState/main` with extra field `isAdmin: true` -> `PERMISSION_DENIED`.
8. **Timestamp forgery**: Sending client-forged `createdAt` or `updatedAt` != `request.time` -> `PERMISSION_DENIED`.
9. **Immutable createdAt mutation**: Modifying `createdAt` during update -> `PERMISSION_DENIED`.
10. **ID poisoning**: Targeting `/workspaces/.../shavingSessions/bad$id..1500chars` -> `PERMISSION_DENIED`.
11. **Invalid appState ID**: Creating `/workspaces/.../appState/other_doc` (only `'main'` allowed) -> `PERMISSION_DENIED`.
12. **Oversized string / Denial of Wallet**: Writing `dataUrl` > `850000` bytes or `notes` > `10000` chars -> `PERMISSION_DENIED`.
