import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { spawn } from 'node:child_process';

const required = ['SUPABASE_URL', 'SUPABASE_ANON_KEY', 'SUPABASE_SERVICE_ROLE_KEY'];
for (const key of required) {
  if (!process.env[key]) throw new Error(`Missing required integration-test environment variable: ${key}`);
}

const baseUrl = `http://127.0.0.1:${process.env.PORT ?? '3100'}`;
const apiUrl = `${baseUrl}/${process.env.API_PREFIX ?? 'api/v1'}`;
const email = `integration-${randomUUID()}@example.test`;
const password = `Zoid-Integration-${randomUUID()}-Aa9!`;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
const anonKey = process.env.SUPABASE_ANON_KEY;
let server;

async function request(path, { method = 'GET', body, token, expectedStatus = method === 'POST' ? 201 : 200, expectNoStore = false } = {}) {
  const response = await fetch(`${apiUrl}${path}`, {
    method,
    headers: {
      apikey: anonKey,
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(body ? { 'Content-Type': 'application/json' } : {}),
    },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  const text = await response.text();
  let payload;
  try { payload = text ? JSON.parse(text) : null; } catch { payload = text; }
  assert.equal(response.status, expectedStatus,
    `${method} ${path}: expected HTTP ${expectedStatus}, received ${response.status}: ${text}`);
  if (expectNoStore) assert.match(response.headers.get('cache-control') ?? '', /private.*no-store|no-store.*private/i);
  return payload;
}

async function waitForApi(child) {
  const deadline = Date.now() + 30_000;
  while (Date.now() < deadline) {
    if (child.exitCode !== null) throw new Error(`NestJS exited before becoming ready (code ${child.exitCode}).`);
    try {
      const response = await fetch(`${apiUrl}/health`);
      if (response.ok) return;
    } catch {}
    await new Promise((resolve) => setTimeout(resolve, 500));
  }
  throw new Error('NestJS did not become ready within 30 seconds.');
}

async function main() {
  server = spawn(process.execPath, ['dist/main.js'], {
    stdio: 'inherit',
    env: {
      ...process.env,
      SUPABASE_TARGET: 'local',
      NODE_ENV: 'test',
      PORT: process.env.PORT ?? '3100',
      API_PREFIX: process.env.API_PREFIX ?? 'api/v1',
      CORS_ORIGIN: process.env.CORS_ORIGIN ?? 'http://localhost:5173',
    },
  });

  await waitForApi(server);

  const adminResponse = await fetch(`${process.env.SUPABASE_URL}/auth/v1/admin/users`, {
    method: 'POST',
    headers: { apikey: serviceKey, Authorization: `Bearer ${serviceKey}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      email,
      password,
      email_confirm: true,
      user_metadata: { username: `it_${randomUUID().replaceAll('-', '').slice(0, 12)}`, display_name: 'Integration Test Member' },
    }),
  });
  const adminText = await adminResponse.text();
  assert.equal(adminResponse.status, 200, `Could not provision local test user: ${adminText}`);
  const createdUser = JSON.parse(adminText);
  assert.ok(createdUser.id, 'Local Auth user should have an id.');

  const loginResponse = await fetch(`${process.env.SUPABASE_URL}/auth/v1/token?grant_type=password`, {
    method: 'POST',
    headers: { apikey: anonKey, 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password }),
  });
  const loginText = await loginResponse.text();
  assert.equal(loginResponse.status, 200, `Could not authenticate local test user: ${loginText}`);
  const session = JSON.parse(loginText);
  assert.ok(session.access_token, 'Password grant should return an access token.');

  await request('/posts', { method: 'POST', body: { content: 'HTTP integration post', category: 'football' }, expectedStatus: 401 });
  await request('/posts', { token: 'invalid-access-token', expectedStatus: 401 });
  await request('/archives', { token: 'invalid-access-token', expectedStatus: 401 });
  await request('/posts', { method: 'POST', token: 'invalid-access-token', body: { content: 'Must be rejected', category: 'football' }, expectedStatus: 401 });

  const createdPost = await request('/posts', {
    method: 'POST',
    token: session.access_token,
    body: { content: 'HTTP integration post', category: 'football', hashtags: ['#integration'] },
  });
  assert.ok(createdPost?.data?.id, 'POST /posts should create a Community post.');
  const postId = createdPost.data.id;

  const listedPosts = await request('/posts?limit=20', { expectNoStore: true });
  assert.ok(Array.isArray(listedPosts?.data), 'GET /posts should return a data array.');
  assert.ok(listedPosts.data.some((post) => post.id === postId), 'GET /posts should include the newly created post.');
  const listedPost = listedPosts.data.find((post) => post.id === postId);
  assert.equal(listedPost.likeCount, 0);
  assert.equal(listedPost.commentCount, 0);
  assert.equal(listedPost.likedByMe, false);

  const fetchedPost = await request(`/posts/${postId}`, { expectNoStore: true });
  assert.equal(fetchedPost?.data?.id, postId, 'GET /posts/:postId should return the created post.');
  assert.equal(fetchedPost.data.likeCount, 0);
  assert.equal(fetchedPost.data.commentCount, 0);
  assert.equal(fetchedPost.data.likedByMe, false);

  const createdComment = await request(`/posts/${postId}/comments`, {
    method: 'POST',
    token: session.access_token,
    body: { content: 'HTTP integration comment' },
  });
  assert.ok(createdComment?.data?.id, 'POST /posts/:postId/comments should create a comment.');
  await request(`/posts/${postId}/like`, { method: 'PUT', token: session.access_token });
  const authenticatedPost = await request(`/posts/${postId}`, { token: session.access_token, expectNoStore: true });
  assert.equal(authenticatedPost.data.likeCount, 1);
  assert.equal(authenticatedPost.data.commentCount, 1);
  assert.equal(authenticatedPost.data.likedByMe, true);
  const anonymousPost = await request(`/posts/${postId}`, { expectNoStore: true });
  assert.equal(anonymousPost.data.likeCount, 1);
  assert.equal(anonymousPost.data.commentCount, 1);
  assert.equal(anonymousPost.data.likedByMe, false);
  const authenticatedPostList = await request('/posts?limit=20', { token: session.access_token, expectNoStore: true });
  const authenticatedListedPost = authenticatedPostList.data.find((post) => post.id === postId);
  assert.equal(authenticatedListedPost.likeCount, 1);
  assert.equal(authenticatedListedPost.commentCount, 1);
  assert.equal(authenticatedListedPost.likedByMe, true);

  const createdStory = await request('/archives/submissions', {
    method: 'POST',
    token: session.access_token,
    body: {
      title: 'HTTP Integration Archive Story',
      location: 'Local test environment',
      storyYear: 2020,
      category: 'football',
      content: 'This Archive story exists only to exercise the local HTTP integration test.',
    },
  });
  assert.ok(createdStory?.data?.id, 'POST /archives/submissions should create an Archive story.');
  const storyId = createdStory.data.id;

  const listedStories = await request('/archives?limit=20', { expectNoStore: true });
  assert.ok(Array.isArray(listedStories?.data), 'GET /archives should return a data array.');
  assert.ok(listedStories.data.some((story) => story.id === storyId), 'GET /archives should include the newly created story.');
  const listedStory = listedStories.data.find((story) => story.id === storyId);
  assert.equal(listedStory.likeCount, 0);
  assert.equal(listedStory.commentCount, 0);
  assert.equal(listedStory.likedByMe, false);

  const fetchedStory = await request(`/archives/${storyId}`, { expectNoStore: true });
  assert.equal(fetchedStory?.data?.id, storyId, 'GET /archives/:id should return the created story.');
  assert.equal(fetchedStory.data.likeCount, 0);
  assert.equal(fetchedStory.data.commentCount, 0);
  assert.equal(fetchedStory.data.likedByMe, false);

  const createdArchiveComment = await request(`/archives/${storyId}/comments`, {
    method: 'POST',
    token: session.access_token,
    body: { content: 'HTTP integration Archive comment' },
  });
  assert.ok(createdArchiveComment?.data?.id, 'POST /archives/:id/comments should create a comment.');
  await request(`/archives/${storyId}/like`, { method: 'PUT', token: session.access_token });
  const authenticatedStory = await request(`/archives/${storyId}`, { token: session.access_token, expectNoStore: true });
  assert.equal(authenticatedStory.data.likeCount, 1);
  assert.equal(authenticatedStory.data.commentCount, 1);
  assert.equal(authenticatedStory.data.likedByMe, true);
  const anonymousStory = await request(`/archives/${storyId}`, { expectNoStore: true });
  assert.equal(anonymousStory.data.likeCount, 1);
  assert.equal(anonymousStory.data.commentCount, 1);
  assert.equal(anonymousStory.data.likedByMe, false);
  const authenticatedArchiveList = await request('/archives?limit=20', { token: session.access_token, expectNoStore: true });
  const authenticatedListedStory = authenticatedArchiveList.data.find((story) => story.id === storyId);
  assert.equal(authenticatedListedStory.likeCount, 1);
  assert.equal(authenticatedListedStory.commentCount, 1);
  assert.equal(authenticatedListedStory.likedByMe, true);
  const directRpc = await fetch(`${process.env.SUPABASE_URL}/rest/v1/rpc/get_content_engagement`, {
    method: 'POST',
    headers: { apikey: anonKey, Authorization: `Bearer ${anonKey}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ p_post_ids: [postId], p_archive_ids: [storyId], p_viewer_id: createdUser.id }),
  });
  assert.ok([401, 403, 404].includes(directRpc.status), `Browser roles must not execute the engagement RPC directly (received ${directRpc.status}).`);

  console.log('NestJS HTTP integration checks passed against local Supabase.');
}

try {
  await main();
} finally {
  if (server && server.exitCode === null) {
    server.kill('SIGTERM');
    await new Promise((resolve) => server.once('exit', resolve));
  }
}
