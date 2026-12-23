import { describe, it, expect, vi, afterEach } from 'vitest';
import { createServer } from 'http';
import request from 'supertest';
import { getAllowedOrigins } from '../src/config/cors';

vi.mock('../src/models/moduleStatus.model', () => ({ ModuleStatus: { find: vi.fn(async () => []) } }));

describe('allowed origins (Express and Socket.IO)', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('only allows the portfolio in production', () => {
    vi.stubEnv('NODE_ENV', 'production');
    expect(getAllowedOrigins()).toEqual(['https://andr3s-o7alvaro-portafolio.vercel.app']);
  });

  it('also allows localhost in development', () => {
    vi.stubEnv('NODE_ENV', 'development');
    expect(getAllowedOrigins()).toContain('http://localhost:3000');
  });

  it('applies the list to the socket instead of the PORT variable', async () => {
    const { initSocket, getIO } = await import('../src/sockets');
    const server = createServer();
    initSocket(server);

    const allowed = await request(server).get('/socket.io/?EIO=4&transport=polling').set('Origin', 'http://localhost:3000');
    const denied = await request(server).get('/socket.io/?EIO=4&transport=polling').set('Origin', 'https://evil.example.com');

    expect(allowed.headers['access-control-allow-origin']).toBe('http://localhost:3000');
    expect(denied.headers['access-control-allow-origin']).toBeUndefined();
    getIO().close();
  });
});
