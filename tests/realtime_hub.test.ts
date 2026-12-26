import { EventEmitter } from 'node:events';
import type { Request, Response } from 'express';
import { describe, expect, it } from 'vitest';
import { RealtimeHub } from '../server/services/realtimeHub.ts';

function createMockSsePair() {
  const req = new EventEmitter() as unknown as Request;
  const writes: string[] = [];
  const mockRes = {
    writableEnded: false,
    destroyed: false,
    status() {
      return mockRes;
    },
    setHeader() {
      return mockRes;
    },
    flushHeaders() {},
    write(chunk: string) {
      writes.push(String(chunk));
      return true;
    },
    end() {
      mockRes.writableEnded = true;
    },
  };
  const res = mockRes as unknown as Response;
  return { req, res, writes };
}

describe('RealtimeHub SSE version broadcast', () => {
  it('broadcasts updated version to existing and newly attached clients when version changes before timer tick', () => {
    let current = { version: 'v1', built_at: '2026-01-01T00:00:00Z' };
    const hub = new RealtimeHub(() => current);

    const tab1 = createMockSsePair();
    hub.attachClient(tab1.req, tab1.res, 1);

    expect(tab1.writes.join('')).toContain('"version":"v1"');

    // Another client connects while version is unchanged -> tab1 should NOT receive duplicate version
    const tab1CountBeforeSameVersion = tab1.writes.length;
    const tab2 = createMockSsePair();
    hub.attachClient(tab2.req, tab2.res, 2);

    expect(tab1.writes.length).toBe(tab1CountBeforeSameVersion);
    expect(tab2.writes.join('')).toContain('"version":"v1"');

    // Deploy updates version; a new client attaches BEFORE the 5s watcher ticks
    current = { version: 'v2', built_at: '2026-01-02T00:00:00Z' };
    const tab3 = createMockSsePair();
    hub.attachClient(tab3.req, tab3.res, 3);

    expect(tab1.writes.join('')).toContain('"version":"v2"');
    expect(tab2.writes.join('')).toContain('"version":"v2"');
    expect(tab3.writes.join('')).toContain('"version":"v2"');

    hub.closeAll();
  });
});
