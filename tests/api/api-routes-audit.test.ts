import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';
import { POST as roomsPost, GET as roomsGet } from '../../src/app/api/rooms/route';
import { GET as cronGet, POST as cronPost } from '../../src/app/api/cron/room-sweeper/route';
import { GET as sessionGet } from '../../src/app/api/auth/teacher-session/route';
import { GET as livekitTokenGet } from '../../src/app/api/livekit/token/route';
import { POST as docsConvertPost } from '../../src/app/api/documents/convert/route';

describe('Task 16: Full API Route Verification & Error Status Coverage', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  describe('/api/rooms', () => {
    it('returns 400 for malformed JSON body', async () => {
      const req = new NextRequest('http://localhost/api/rooms', {
        method: 'POST',
        body: '{invalid-json',
        headers: { 'Content-Type': 'application/json' },
      });
      const res = await roomsPost(req);
      expect(res.status).toBe(400);
      const data = await res.json();
      expect(data.success).toBe(false);
    });

    it('returns 400 when Zod validation fails on missing fields', async () => {
      const req = new NextRequest('http://localhost/api/rooms', {
        method: 'POST',
        body: JSON.stringify({ title: '' }),
        headers: { 'Content-Type': 'application/json' },
      });
      const res = await roomsPost(req);
      expect(res.status).toBe(400);
    });

    it('creates a room (201) and lists active rooms (200)', async () => {
      const postReq = new NextRequest('http://localhost/api/rooms', {
        method: 'POST',
        body: JSON.stringify({
          title: 'Audit Math Class',
          teacherId: 'teacher-1',
          teacherName: 'Inderjit Kaur',
          type: 'instant',
          ttlMinutes: 15,
        }),
        headers: { 'Content-Type': 'application/json' },
      });
      const postRes = await roomsPost(postReq);
      expect(postRes.status).toBe(201);
      const postData = await postRes.json();
      expect(postData.success).toBe(true);

      const getRes = await roomsGet();
      expect(getRes.status).toBe(200);
      const getData = await getRes.json();
      expect(getData.success).toBe(true);
      expect(Array.isArray(getData.data.rooms)).toBe(true);
    });
  });

  describe('/api/cron/room-sweeper', () => {
    it('returns 401 when authorization header is missing or invalid', async () => {
      const req = new NextRequest('http://localhost/api/cron/room-sweeper', {
        method: 'GET',
      });
      const res = await cronGet(req);
      expect(res.status).toBe(401);
    });

    it('returns 200 when invoked with valid CRON_SECRET bearer token', async () => {
      const secret = process.env.CRON_SECRET || 'dev_cron_secret_injasraj';
      const req = new NextRequest('http://localhost/api/cron/room-sweeper', {
        method: 'POST',
        headers: { Authorization: `Bearer ${secret}` },
      });
      const res = await cronPost(req);
      expect(res.status).toBe(200);
      const data = await res.json();
      expect(data.success).toBe(true);
    });
  });

  describe('/api/auth/teacher-session', () => {
    it('returns isAuthenticated: false when no teacher cookie is present', async () => {
      const req = new NextRequest('http://localhost/api/auth/teacher-session');
      const res = await sessionGet(req);
      expect(res.status).toBe(200);
      const data = await res.json();
      expect(data.isAuthenticated).toBe(false);
    });
  });

  describe('/api/livekit/token', () => {
    it('returns 400 when room or username is missing', async () => {
      const req = new NextRequest('http://localhost/api/livekit/token?room=test-room');
      const res = await livekitTokenGet(req);
      expect(res.status).toBe(400);
    });
  });

  describe('/api/documents/convert', () => {
    it('returns 400 when file/payload is missing', async () => {
      const req = new NextRequest('http://localhost/api/documents/convert', {
        method: 'POST',
        body: JSON.stringify({}),
        headers: { 'Content-Type': 'application/json' },
      });
      const res = await docsConvertPost(req);
      expect(res.status).toBe(400);
    });
  });
});
