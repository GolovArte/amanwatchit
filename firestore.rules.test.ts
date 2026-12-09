import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const rulesPath = path.resolve(process.cwd(), 'firestore.rules');
const rulesText = fs.readFileSync(rulesPath, 'utf8');

describe('Firestore Security Rules — Dirty Dozen & 8-Pillar Verification', () => {
  it('1. Enforces default-deny global catch-all', () => {
    expect(rulesText).toMatch(/match \/\{document=\*\*\}\s*\{\s*allow read, write: if false;/);
  });

  it('2. Protects bootstrapped admin identity and blocks unverified Google admin spoof', () => {
    expect(rulesText).toContain("request.auth.token.email == 'admin@club.watchlistwheel.local'");
    expect(rulesText).toContain(
      "request.auth.token.email == 'briancrafter255@gmail.com' && request.auth.token.email_verified == true"
    );
  });

  it('3. Blocks admin self-privilege escalation on create and role tampering on update of club_members', () => {
    const block = rulesText.slice(
      rulesText.indexOf('match /club_members/{memberId}'),
      rulesText.indexOf('match /titles/{titleId}')
    );
    expect(block).toContain("(incoming().role == 'user' && incoming().premium_active == false)");
    expect(block).toContain("(incoming().role == 'premium' && incoming().premium_active == true)");
    expect(block).not.toContain("incoming().role == 'admin'");
    expect(block).toContain("affectedKeys().hasOnly(['coins_balance', 'last_daily_bonus_date', 'updatedAt'])");
    expect(block).toContain("affectedKeys().hasOnly(['coins_balance', 'updatedAt'])");
    expect(block).toContain("existing().ownerUid.matches('^legacy_[0-9]+$')");
    expect(block).toContain("existing().role != 'admin'");
    expect(block).toContain("affectedKeys().hasOnly(['ownerUid', 'updatedAt'])");
  });

  it('4. Blocks shadow/ghost field injection via strict hasAll + hasOnly on all entities', () => {
    const validators = [
      'isValidAdminRecord',
      'isValidUserPrivate',
      'isValidClubMember',
      'isValidTitle',
      'isValidTitleRequest',
      'isValidCatalogItem',
      'isValidAuction',
      'isValidAuctionLot',
      'isValidLotBet',
      'isValidCoinTransaction',
      'isValidSpinResult',
      'isValidWatchedEntry',
      'isValidCalendarEvent',
      'isValidClubMeta',
    ];
    for (const fn of validators) {
      const idx = rulesText.indexOf(`function ${fn}(`);
      expect(idx).toBeGreaterThan(-1);
      const snippet = rulesText.slice(idx, idx + 1200);
      expect(snippet).toContain('data.keys().hasAll(');
      expect(snippet).toContain('data.keys().hasOnly(');
    }
  });

  it('5. Isolates PII strictly in /user_private/{uid} with no list access', () => {
    const block = rulesText.slice(
      rulesText.indexOf('match /user_private/{uid}'),
      rulesText.indexOf('match /club_members/{memberId}')
    );
    expect(block).toContain('allow get: if isValidId(uid) && (isOwner(uid) || isAdmin());');
    expect(block).toContain('allow list: if false;');
  });

  it('6. Blocks identity spoofing on watched_entries and requires existing title', () => {
    const block = rulesText.slice(
      rulesText.indexOf('match /watched_entries/{entryId}'),
      rulesText.indexOf('match /calendar_events/{eventId}')
    );
    expect(block).toContain('(incoming().ownerUid == request.auth.uid || isAdmin())');
    expect(block).toContain('exists(/databases/$(database)/documents/titles/$(incoming().titleDocId))');
    expect(block).toContain('existsAfter(/databases/$(database)/documents/titles/$(incoming().titleDocId))');
  });

  it('7. Enforces ID validation (isValidId) against ID poisoning across collections', () => {
    expect(rulesText).toContain("id.size() >= 1 && id.size() <= 128 && id.matches('^[a-zA-Z0-9_\\\\-]+$')");
    expect(rulesText).toContain('isValidId(titleId)');
    expect(rulesText).toContain('isValidId(entryId)');
    expect(rulesText).toContain('isValidId(auctionId)');
    expect(rulesText).toContain('isValidId(lotId)');
  });

  it('8. Locks completed auctions (Terminal State Lock) and guards subcollection lots (Master Gate)', () => {
    const block = rulesText.slice(
      rulesText.indexOf('match /auctions/{auctionId}'),
      rulesText.indexOf('match /lot_bets/{betId}')
    );
    expect(block).toContain("existing().status != 'completed'");
    expect(block).toContain('exists(/databases/$(database)/documents/auctions/$(auctionId))');
    expect(block).toContain("get(/databases/$(database)/documents/auctions/$(auctionId)).data.status == 'draft'");
  });

  it('9. Enforces immutability on /coin_transactions and /spins ledgers', () => {
    const txBlock = rulesText.slice(
      rulesText.indexOf('match /coin_transactions/{txId}'),
      rulesText.indexOf('match /spins/{spinId}')
    );
    const spinBlock = rulesText.slice(
      rulesText.indexOf('match /spins/{spinId}'),
      rulesText.indexOf('match /watched_entries/{entryId}')
    );
    expect(txBlock).toContain('allow update, delete: if false;');
    expect(spinBlock).toContain('allow update, delete: if false;');
  });

  it('10. Prevents timestamp forgery via request.time checks', () => {
    expect(rulesText).toContain('incoming().createdAt == request.time');
    expect(rulesText).toContain('incoming().updatedAt == request.time');
    expect(rulesText).toContain('incoming().createdAt == existing().createdAt');
  });

  it('11. Prevents arbitrary coin minting on club_members and coin_transactions', () => {
    const memberBlock = rulesText.slice(
      rulesText.indexOf('match /club_members/{memberId}'),
      rulesText.indexOf('match /titles/{titleId}')
    );
    const txBlock = rulesText.slice(
      rulesText.indexOf('match /coin_transactions/{txId}'),
      rulesText.indexOf('match /spins/{spinId}')
    );
    expect(memberBlock).toContain('incoming().coins_balance == existing().coins_balance + 10');
    expect(memberBlock).toContain('incoming().coins_balance < existing().coins_balance');
    expect(txBlock).toContain("(incoming().reason == 'daily_bonus' && incoming().amount == 10)");
    expect(txBlock).toContain("(incoming().reason == 'bet' && incoming().amount < 0)");
  });

  it('12. Evaluates resource.data on every non-denied list rule (Query Enforcer)', () => {
    const listLines = rulesText
      .split('\n')
      .map((l) => l.trim())
      .filter((l) => l.startsWith('allow list:'));
    expect(listLines.length).toBeGreaterThanOrEqual(10);
    for (const line of listLines) {
      if (line === 'allow list: if false;') continue;
      expect(line).toContain('existing().');
    }
  });

  it('13. Restricts auction calendar_events to premium/admin while allowing personal calendar events for members', () => {
    const block = rulesText.slice(
      rulesText.indexOf('match /calendar_events/{eventId}'),
      rulesText.indexOf('match /club_meta/{docId}')
    );
    expect(rulesText).toContain("data.calendar_scope in ['personal', 'auction']");
    expect(block).toContain("(incoming().calendar_scope == 'personal' || isPremiumOrAdmin())");
    expect(block).toContain('exists(/databases/$(database)/documents/titles/$(incoming().titleDocId))');
  });

  it('14. Blocks daily-bonus date replay and unfunded lot coin inflation', () => {
    const memberBlock = rulesText.slice(
      rulesText.indexOf('match /club_members/{memberId}'),
      rulesText.indexOf('match /titles/{titleId}')
    );
    const catalogBlock = rulesText.slice(
      rulesText.indexOf('match /catalog_items/{itemId}'),
      rulesText.indexOf('match /auctions/{auctionId}')
    );
    const auctionBlock = rulesText.slice(
      rulesText.indexOf('match /auctions/{auctionId}'),
      rulesText.indexOf('match /lot_bets/{betId}')
    );
    expect(memberBlock).toContain('incoming().last_daily_bonus_date != existing().last_daily_bonus_date');
    expect(memberBlock).toContain('incoming().last_daily_bonus_date == utcDateString(request.time)');
    expect(catalogBlock).toContain(
      'spentExactCoinsFromOwnBalance(incoming().coins_total - existing().coins_total)'
    );
    expect(auctionBlock).toContain(
      'incoming().coins_total == getAfter(/databases/$(database)/documents/catalog_items/$(existing().catalogItemDocId)).data.coins_total'
    );
  });
});
