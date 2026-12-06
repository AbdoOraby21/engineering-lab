import { describe, expect, it } from 'vitest';
import request from 'supertest';
import { createApp } from '../src/app.js';

const app = createApp();

describe('admin endpoints reject anonymous requests', () => {
  it.each([
    '/api/v1/admin/newsletter/subscribers',
    '/api/v1/admin/newsletter/subscribers/export',
    '/api/v1/admin/products',
    '/api/v1/admin/settings/store',
    '/api/v1/admin/orders',
    '/api/v1/admin/blog',
  ])('GET %s', async (path) => {
    const response = await request(app).get(path);
    expect(response.status).toBe(401);
  });
});
