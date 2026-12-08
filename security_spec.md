# Security Specification — VerveNote Firestore Rules

## 1. Data Invariants
1. **Strict Ownership Isolation**: Every `/users/{userId}` document is readable and writable exclusively by the authenticated, email-verified user whose `request.auth.uid == userId`. No user can list `/users`.
2. **Transcript Ownership**: Every `/transcripts/{transcriptId}` document must have `ownerId == request.auth.uid` on creation, and `ownerId` and `createdAt` are immutable across updates. Reads (`get` and `list`) are strictly restricted to `resource.data.ownerId == request.auth.uid`.
3. **Strict Key & Size Enforcement**: All writes use `isValidUserProfile()` or `isValidTranscript()` enforcing exact key allowlists (`hasAll` + `hasOnly`), type safety, string length bounds matching `firebase-blueprint.json`, numeric bounds, and `^[a-zA-Z0-9_\\-]+$` ID regex.
4. **Temporal Integrity**: `createdAt` must equal `request.time` on creation and remain unchanged on updates. `updatedAt` must equal `request.time` on creation and every update.

## 2. The "Dirty Dozen" Attack Payloads
1. **Unauthenticated Read**: `GET /transcripts/doc1` with `auth = null` -> `PERMISSION_DENIED`.
2. **Unauthenticated Write**: `CREATE /transcripts/doc1` with `auth = null` -> `PERMISSION_DENIED`.
3. **Cross-User Read (`get`)**: User B (`uid: "userB"`) attempts `GET /transcripts/docOwnedByA` -> `PERMISSION_DENIED`.
4. **Cross-User Query (`list`)**: User B queries `collection("transcripts")` without `where("ownerId", "==", "userB")` -> `PERMISSION_DENIED`.
5. **Cross-User PII Leak**: User B attempts `GET /users/userA` or `LIST /users` -> `PERMISSION_DENIED`.
6. **Identity Spoofing on Create**: User A creates `/transcripts/doc1` with `ownerId: "userB"` -> `PERMISSION_DENIED`.
7. **Shadow / Ghost Field Injection**: User A creates `/transcripts/doc1` with extra field `isAdmin: true` -> `PERMISSION_DENIED`.
8. **Unverified Email Write**: User A with `email_verified: false` attempts `CREATE /transcripts/doc1` -> `PERMISSION_DENIED`.
9. **ID Poisoning**: User A attempts `CREATE /transcripts/bad$id!with*chars` -> `PERMISSION_DENIED`.
10. **Denial-of-Wallet Oversized String**: User A sends `title` of 500 chars (> 200) or `content` > 200,000 chars -> `PERMISSION_DENIED`.
11. **Immutable Field Tampering (`ownerId` / `createdAt`)**: User A updates `/transcripts/doc1` changing `ownerId` or `createdAt` -> `PERMISSION_DENIED`.
12. **Client Timestamp Forgery**: User A creates `/transcripts/doc1` with a hardcoded past `createdAt` instead of `request.time` -> `PERMISSION_DENIED`.
