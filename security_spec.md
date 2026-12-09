# Watchlist Wheel Firestore Security Specification (Phase 0 TDD)

## 1. Data Invariants
1. **Default Deny**: All unmatched paths deny read and write (`match /{document=**} { allow read, write: if false; }`).
2. **Verified Identity**: Every write requires `request.auth != null && request.auth.token.email_verified == true`.
3. **PII Isolation**: Email addresses exist ONLY in `/user_private/{uid}`, readable and writable strictly by the owning UID or an authenticated admin. `/club_members` contains zero PII.
4. **Role & Privilege Integrity**: Users cannot self-assign `role: 'admin'` or `role: 'premium'` on create or update; only a verified admin (bootstrapped owner email `briancrafter255@gmail.com` or `/admins/{uid}`) may promote/demote roles or grant coins.
5. **Relational Integrity**:
   - Every `/watched_entries/{entryId}`, `/catalog_items/{itemId}`, and `/title_requests/{requestId}` MUST reference an existing `/titles/{titleDocId}` (via `exists()` or `existsAfter()` during atomic batch creation).
   - Every `/auctions/{auctionId}/lots/{lotId}` subcollection document MUST verify parent `/auctions/{auctionId}` exists and is NOT in terminal `'completed'` status (Master Gate).
6. **Terminal State Locking**: Once an `/auctions/{auctionId}` reaches `status == 'completed'`, non-admin updates are permanently blocked. `/spins/{spinId}` and `/coin_transactions/{txId}` are strictly immutable.
7. **Temporal Integrity**: Every create validates `incoming().createdAt == request.time`; every update validates `incoming().updatedAt == request.time` and `incoming().createdAt == existing().createdAt`.
8. **Strict Key & Size Enforcement**: Every create enforces `hasAll` + `hasOnly`; every update enforces `affectedKeys().hasOnly(...)`; every string checks `.size()` bounds; every array checks `.size()` bounds and first-element type; every single-doc ID checks `isValidId()`.
9. **Query Enforcer**: Every `allow list` explicitly evaluates `resource.data` (`resource.data.visibility == 'club'` for shared club collections, `resource.data.ownerUid == request.auth.uid || isAdmin()` for private ledger `coin_transactions`).

## 2. The "Dirty Dozen" Attack Payloads (All Must Fail with PERMISSION_DENIED)
1. **Unverified Admin Email Spoof**: Auth email equals admin email, but `email_verified: false`.
2. **Self-Privilege Escalation on Create**: Regular user creates `/club_members/{id}` with `role: 'admin'`.
3. **Self-Privilege Escalation on Update**: Regular user updates own `/club_members/{id}` changing `role` to `'premium'`.
4. **Shadow / Ghost Field Injection**: User creates `/watched_entries/{id}` with extra undocumented field `isVerified: true`.
5. **PII Cross-User Read**: User B reads `/user_private/{userA_uid}` containing User A's email.
6. **Identity Spoofing on Watched Entry**: User B creates `/watched_entries/{id}` with `ownerUid: userA_uid`.
7. **Orphaned Watched Entry**: User creates `/watched_entries/{id}` pointing to nonexistent `titleDocId`.
8. **ID Poisoning**: User creates `/titles/{id}` with a 200-character or invalid-character document ID (`../bad!id`).
9. **Terminal State Mutation**: Premium user modifies `/auctions/{auctionId}` after `status == 'completed'`.
10. **Immutable Ledger Tampering**: User updates or deletes `/coin_transactions/{txId}` or `/spins/{spinId}`.
11. **Client Timestamp Forgery**: User creates `/titles/{id}` with a forged `createdAt` not equal to `request.time`.
12. **Arbitrary Coin Minting**: Regular user updates own `club_members` `coins_balance` by `+1000` (exceeding daily bonus `+10`).
