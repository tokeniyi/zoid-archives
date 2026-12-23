import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { spawn } from 'node:child_process';
import { createClient } from '@supabase/supabase-js';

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

async function request(path, { method = 'GET', body, token, extraHeaders = {}, expectedStatus = method === 'POST' ? 201 : 200, expectNoStore = false } = {}) {
  const response = await fetch(`${apiUrl}${path}`, {
    method,
    headers: {
      apikey: anonKey,
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(body ? { 'Content-Type': 'application/json' } : {}),
      ...extraHeaders,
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
      TRUST_RAILWAY_PROXY: process.env.TRUST_RAILWAY_PROXY ?? 'false',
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

  // The public contact route must rate-limit by the effective client address.
  // X-Forwarded-For changes on every request and must never change the rate-limit key.
  const submitContactForIp = (realIp, sequence, expectedStatus = 201) =>
    request('/contact/messages', {
      method: 'POST',
      body: {
        name: 'Rate Limit Test',
        email: `rate-limit-${sequence}-${randomUUID()}@example.test`,
        topic: 'Rate limit integration',
        message: 'Testing the contact endpoint IP rate limit behaviour.',
      },
      expectedStatus,
      extraHeaders: {
        'X-Real-IP': realIp,
        'X-Forwarded-For': `198.51.100.${sequence}`,
      },
    });

  for (let sequence = 1; sequence <= 5; sequence += 1) {
    await submitContactForIp('203.0.113.10', sequence);
  }
  await submitContactForIp('203.0.113.10', 6, 429);
  await submitContactForIp('203.0.113.11', 7);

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
  const postCommentId = createdComment.data.id;

  const firstReply = await request(`/posts/${postId}/comments`, {
    method: 'POST',
    token: session.access_token,
    body: { content: 'First HTTP integration reply', parentId: postCommentId },
  });
  const secondReply = await request(`/posts/${postId}/comments`, {
    method: 'POST',
    token: session.access_token,
    body: { content: 'Second HTTP integration reply', parentId: postCommentId },
  });
  assert.ok(firstReply?.data?.id && secondReply?.data?.id, 'A top-level comment should accept replies.');

  await request(`/posts/${postId}/comments`, {
    token: 'invalid-access-token',
    expectedStatus: 401,
  });
  const anonymousReplies = await request(`/posts/${postId}/comments/${postCommentId}/replies?limit=20`);
  assert.equal(anonymousReplies.data.length, 2, 'Anonymous visitors can read published replies.');
  assert.equal(anonymousReplies.data[0].likedByMe, false, 'Anonymous viewers are not marked as comment likers.');

  const commentReport = await request('/reports', {
    method: 'POST',
    token: session.access_token,
    body: {
      targetType: 'post_comment',
      targetId: secondReply.data.id,
      reason: 'spam',
      details: 'Integration test report for a reply.',
    },
  });
  assert.ok(commentReport?.data?.id, 'Members should be able to report a published reply.');

  await request(`/posts/${postId}/comments`, {
    method: 'POST',
    token: session.access_token,
    body: { content: 'Nested replies are not allowed', parentId: firstReply.data.id },
    expectedStatus: 400,
  });

  const otherPost = await request('/posts', {
    method: 'POST',
    token: session.access_token,
    body: { content: 'Second HTTP integration post', category: 'football' },
  });
  await request(`/posts/${otherPost.data.id}/comments`, {
    method: 'POST',
    token: session.access_token,
    body: { content: 'Cross-post reply must fail', parentId: postCommentId },
    expectedStatus: 400,
  });

  const firstRepliesPage = await request(`/posts/${postId}/comments/${postCommentId}/replies?limit=1`, {
    token: session.access_token,
    expectNoStore: true,
  });
  assert.equal(firstRepliesPage.data.length, 1, 'Reply pagination should return the requested page size.');
  assert.ok(firstRepliesPage.pagination.nextCursor, 'Two replies should produce a next cursor.');
  const secondRepliesPage = await request(
    `/posts/${postId}/comments/${postCommentId}/replies?limit=1&cursor=${encodeURIComponent(firstRepliesPage.pagination.nextCursor)}`,
    { token: session.access_token, expectNoStore: true },
  );
  assert.equal(secondRepliesPage.data.length, 1, 'The second page should return the remaining reply.');
  assert.notEqual(firstRepliesPage.data[0].id, secondRepliesPage.data[0].id, 'Reply pages must not duplicate a reply.');
  assert.deepEqual(
    [firstRepliesPage.data[0].id, secondRepliesPage.data[0].id].sort(),
    [firstReply.data.id, secondReply.data.id].sort(),
    'Reply pagination should return every expected reply exactly once.',
  );

  await request(`/posts/${postId}/comments/${firstReply.data.id}/like`, { method: 'PUT', token: session.access_token });
  await request(`/posts/${postId}/comments/${firstReply.data.id}/like`, { method: 'PUT', token: session.access_token });
  let likedReplyPage = await request(`/posts/${postId}/comments/${postCommentId}/replies?limit=20`, {
    token: session.access_token,
    expectNoStore: true,
  });
  const likedReply = likedReplyPage.data.find((reply) => reply.id === firstReply.data.id);
  assert.equal(likedReply.likeCount, 1, 'Repeated comment likes should count once.');
  assert.equal(likedReply.likedByMe, true, 'The verified viewer should see their comment like.');

  await request(`/posts/${postId}/comments/${firstReply.data.id}/like`, { method: 'DELETE', token: session.access_token });
  await request(`/posts/${postId}/comments/${firstReply.data.id}/like`, { method: 'DELETE', token: session.access_token });
  likedReplyPage = await request(`/posts/${postId}/comments/${postCommentId}/replies?limit=20`, {
    token: session.access_token,
    expectNoStore: true,
  });
  assert.equal(likedReplyPage.data.find((reply) => reply.id === firstReply.data.id).likeCount, 0,
    'Repeated unlikes should leave the comment like count at zero.');

  await request(`/posts/${postId}/comments/${postCommentId}`, { method: 'DELETE', token: session.access_token });
  const visibleCommentPage = await request(`/posts/${postId}/comments?limit=20`, {
    token: session.access_token,
    expectNoStore: true,
  });
  const deletedParent = visibleCommentPage.data.find((comment) => comment.id === postCommentId);
  assert.equal(deletedParent.isDeleted, true, 'A deleted parent with live replies should remain as a placeholder.');
  assert.equal(deletedParent.content, null, 'A deleted placeholder must not expose the original body.');
  assert.equal(deletedParent.authorId, null, 'A deleted placeholder must not expose the original author ID.');
  assert.equal(deletedParent.author, null, 'A deleted placeholder must not expose author details.');
  assert.equal(deletedParent.replyCount, 2, 'The placeholder should retain the count of live replies.');
  await request(`/posts/${postId}/comments`, {
    method: 'POST',
    token: session.access_token,
    body: { content: 'Reply to deleted parent must fail', parentId: postCommentId },
    expectedStatus: 400,
  });

  const standaloneComment = await request(`/posts/${postId}/comments`, {
    method: 'POST',
    token: session.access_token,
    body: { content: 'This comment will be deleted without replies.' },
  });
  await request(`/posts/${postId}/comments/${standaloneComment.data.id}`, {
    method: 'DELETE',
    token: session.access_token,
  });
  const commentsAfterStandaloneDelete = await request(`/posts/${postId}/comments?limit=20`, {
    token: session.access_token,
    expectNoStore: true,
  });
  assert.equal(
    commentsAfterStandaloneDelete.data.some((comment) => comment.id === standaloneComment.data.id),
    false,
    'A deleted comment without live replies should be hidden from the list.',
  );

  await request(`/posts/${postId}/like`, { method: 'PUT', token: session.access_token });
  const authenticatedPost = await request(`/posts/${postId}`, { token: session.access_token, expectNoStore: true });
  assert.equal(authenticatedPost.data.likeCount, 1);
  assert.equal(authenticatedPost.data.commentCount, 2);
  assert.equal(authenticatedPost.data.likedByMe, true);
  const anonymousPost = await request(`/posts/${postId}`, { expectNoStore: true });
  assert.equal(anonymousPost.data.likeCount, 1);
  assert.equal(anonymousPost.data.commentCount, 2);
  assert.equal(anonymousPost.data.likedByMe, false);
  const authenticatedPostList = await request('/posts?limit=20', { token: session.access_token, expectNoStore: true });
  const authenticatedListedPost = authenticatedPostList.data.find((post) => post.id === postId);
  assert.equal(authenticatedListedPost.likeCount, 1);
  assert.equal(authenticatedListedPost.commentCount, 2);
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

  // Create several stories by one author and a second author so the public filter
  // is tested with real tokens and records, not only a mocked Supabase query.
  const authorFilterStories = [];
  for (const suffix of ['A', 'B', 'C']) {
    const filteredStory = await request('/archives/submissions', {
      method: 'POST',
      token: session.access_token,
      body: {
        title: `HTTP Integration Author Filter Story ${suffix}`,
        location: 'Local test environment',
        storyYear: 2024,
        category: 'football',
        content: 'A published story used to verify the Archive author filter and cursor pagination.',
      },
    });
    authorFilterStories.push(filteredStory.data.id);
  }

  const otherEmail = `integration-other-${randomUUID()}@example.test`;
  const otherPassword = randomUUID() + randomUUID();
  const otherAdminResponse = await fetch(`${process.env.SUPABASE_URL}/auth/v1/admin/users`, {
    method: 'POST',
    headers: { apikey: serviceKey, Authorization: `Bearer ${serviceKey}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      email: otherEmail,
      password: otherPassword,
      email_confirm: true,
      user_metadata: { username: `it_${randomUUID().replaceAll('-', '').slice(0, 12)}`, display_name: 'Other Integration Member' },
    }),
  });
  const otherAdminText = await otherAdminResponse.text();
  assert.equal(otherAdminResponse.status, 200, `Could not provision second local test user: ${otherAdminText}`);
  const otherCreatedUser = JSON.parse(otherAdminText);
  const otherLoginResponse = await fetch(`${process.env.SUPABASE_URL}/auth/v1/token?grant_type=password`, {
    method: 'POST',
    headers: { apikey: anonKey, 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: otherEmail, password: otherPassword }),
  });
  const otherLoginText = await otherLoginResponse.text();
  assert.equal(otherLoginResponse.status, 200, `Could not authenticate second local test user: ${otherLoginText}`);
  const otherSession = JSON.parse(otherLoginText);
  assert.ok(otherSession.access_token && otherCreatedUser.id, 'Second local Auth user should have an access token and id.');

  // Avatar upload uses a path generated by the API. The profile endpoint then
  // validates the stored bytes rather than trusting the request's MIME or size.
  const storageOptions = {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  };
  const anonymousStorage = createClient(process.env.SUPABASE_URL, anonKey, storageOptions);
  const authenticatedStorage = createClient(process.env.SUPABASE_URL, anonKey, {
    ...storageOptions,
    global: { headers: { Authorization: `Bearer ${session.access_token}` } },
  });
  const avatarBucket = 'zoid-media';
  const pngSignature = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  const validPng = Buffer.concat([pngSignature, Buffer.from([0x00, 0x00, 0x00, 0x00])]);
  const validJpeg = Buffer.from([0xff, 0xd8, 0xff, 0x00, 0x01]);
  const avatarPublicUrl = (path) => anonymousStorage.storage.from(avatarBucket).getPublicUrl(path).data.publicUrl;
  const fetchAvatarObject = (path) => fetch(avatarPublicUrl(path), { cache: 'no-store' });
  const createAvatarUpload = async (token, contentType = 'image/png', expectedUserId = createdUser.id) => {
    const signed = await request('/uploads/sign', {
      method: 'POST',
      token,
      body: { purpose: 'avatars', contentType },
    });
    assert.equal(signed.data.bucket, avatarBucket);
    assert.equal(signed.data.maxFileSizeBytes, 2 * 1024 * 1024);
    assert.match(
      signed.data.path,
      /^avatars\/[0-9a-f-]{36}\/[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}\.(?:jpg|png|webp)$/i,
      'The API must generate an avatar path under the verified user folder.',
    );
    assert.ok(
      signed.data.path.startsWith(`avatars/${expectedUserId}/`),
      'The server must scope the signed path to the verified bearer-token user.',
    );
    return signed.data;
  };
  const uploadAvatar = async (signed, bytes, contentType) => {
    const { data, error } = await anonymousStorage.storage.from(avatarBucket)
      .uploadToSignedUrl(signed.path, signed.token, bytes, { contentType });
    assert.ifError(error);
    assert.equal(data.path, signed.path);
  };

  await request('/uploads/sign', {
    method: 'POST',
    body: { purpose: 'avatars', contentType: 'image/png' },
    expectedStatus: 401,
  });
  await request('/profiles/me', {
    method: 'PATCH',
    body: { bio: 'Unauthenticated profile updates must be rejected.' },
    expectedStatus: 401,
  });
  await request('/uploads/sign', {
    method: 'POST',
    token: session.access_token,
    body: { purpose: 'avatars', contentType: 'image/svg+xml' },
    expectedStatus: 400,
  });

  // Existing workaround URLs remain usable when left unchanged.
  const legacyAvatarUrl = `https://legacy.example.test/avatars/${randomUUID()}.png`;
  const legacySeed = await fetch(`${process.env.SUPABASE_URL}/rest/v1/profiles?id=eq.${createdUser.id}`, {
    method: 'PATCH',
    headers: {
      apikey: serviceKey,
      Authorization: `Bearer ${serviceKey}`,
      'Content-Type': 'application/json',
      Prefer: 'return=minimal',
    },
    body: JSON.stringify({ avatar_url: legacyAvatarUrl }),
  });
  assert.ok([200, 204].includes(legacySeed.status), `Could not seed the legacy avatar URL: ${await legacySeed.text()}`);
  const legacyPreserved = await request('/profiles/me', {
    method: 'PATCH',
    token: session.access_token,
    body: { avatarUrl: legacyAvatarUrl, bio: 'Keep my existing workaround avatar.' },
  });
  assert.equal(legacyPreserved.data.avatarUrl, legacyAvatarUrl);
  const legacyProfile = await request('/profiles/me', { token: session.access_token });
  assert.equal(legacyProfile.data.avatarUrl, legacyAvatarUrl);

  // Full flow: request a signed upload, upload an image, update the profile,
  // then fetch the public image URL stored on the profile.
  const firstAvatar = await createAvatarUpload(session.access_token);
  await uploadAvatar(firstAvatar, validPng, 'image/png');
  const firstAvatarUrl = avatarPublicUrl(firstAvatar.path);
  const firstAvatarUpdate = await request('/profiles/me', {
    method: 'PATCH',
    token: session.access_token,
    body: { avatarUrl: firstAvatarUrl },
  });
  assert.equal(firstAvatarUpdate.data.avatarUrl, firstAvatarUrl);
  const fetchedOwnProfile = await request('/profiles/me', { token: session.access_token });
  assert.equal(fetchedOwnProfile.data.avatarUrl, firstAvatarUrl);
  const publicImage = await fetch(fetchedOwnProfile.data.avatarUrl, { cache: 'no-store' });
  assert.equal(publicImage.status, 200, 'The uploaded avatar must be available from its public URL.');
  assert.deepEqual(Buffer.from(await publicImage.arrayBuffer()), validPng);

  // A .png path cannot be made valid by declaring JPEG bytes as image/png.
  const fakePng = await createAvatarUpload(session.access_token, 'image/png');
  await uploadAvatar(fakePng, validJpeg, 'image/png');
  await request('/profiles/me', {
    method: 'PATCH',
    token: session.access_token,
    body: { avatarUrl: avatarPublicUrl(fakePng.path) },
    expectedStatus: 400,
  });
  const deletedFakePng = await fetchAvatarObject(fakePng.path);
  assert.notEqual(deletedFakePng.status, 200, 'A fake-extension avatar must be deleted after rejection.');

  // Oversized objects are rejected based on stored bytes, not upload metadata.
  const oversizedAvatar = await createAvatarUpload(session.access_token, 'image/png');
  const oversizedBytes = Buffer.alloc(2 * 1024 * 1024 + 1);
  pngSignature.copy(oversizedBytes, 0);
  await uploadAvatar(oversizedAvatar, oversizedBytes, 'image/png');
  await request('/profiles/me', {
    method: 'PATCH',
    token: session.access_token,
    body: { avatarUrl: avatarPublicUrl(oversizedAvatar.path) },
    expectedStatus: 400,
  });
  const deletedOversized = await fetchAvatarObject(oversizedAvatar.path);
  assert.notEqual(deletedOversized.status, 200, 'An oversized avatar must be deleted after rejection.');

  // A signed path that was not uploaded does not identify an existing object.
  const missingAvatar = await createAvatarUpload(session.access_token);
  await request('/profiles/me', {
    method: 'PATCH',
    token: session.access_token,
    body: { avatarUrl: avatarPublicUrl(missingAvatar.path) },
    expectedStatus: 400,
  });

  // Another member's object must not be attachable or deletable by this member.
  const otherAvatar = await createAvatarUpload(otherSession.access_token, 'image/png', otherCreatedUser.id);
  await uploadAvatar(otherAvatar, validPng, 'image/png');
  await request('/profiles/me', {
    method: 'PATCH',
    token: session.access_token,
    body: { avatarUrl: avatarPublicUrl(otherAvatar.path) },
    expectedStatus: 400,
  });
  const otherAvatarStillExists = await fetchAvatarObject(otherAvatar.path);
  assert.equal(otherAvatarStillExists.status, 200, "Rejecting another user's path must not delete their object.");

  // Browser roles cannot bypass the signed flow, and anonymous listing remains denied.
  const directWritePath = `avatars/${createdUser.id}/direct-${randomUUID()}.png`;
  const directWrite = await authenticatedStorage.storage.from(avatarBucket)
    .upload(directWritePath, validPng, { contentType: 'image/png', upsert: false });
  assert.ok(directWrite.error, 'Authenticated browser clients must not write directly to Storage.');
  const anonymousAvatarList = await anonymousStorage.storage.from(avatarBucket)
    .list(`avatars/${createdUser.id}`);
  assert.ok(
    anonymousAvatarList.error || !anonymousAvatarList.data?.some((item) => item.name === firstAvatar.path.split('/').at(-1)),
    'Anonymous visitors must not list avatar objects.',
  );

  // The old caller-owned avatar is removed only after the replacement is saved.
  const replacementAvatar = await createAvatarUpload(session.access_token, 'image/webp');
  const validWebp = Buffer.from('RIFF0000WEBP');
  await uploadAvatar(replacementAvatar, validWebp, 'image/webp');
  const replacementUrl = avatarPublicUrl(replacementAvatar.path);
  const replacement = await request('/profiles/me', {
    method: 'PATCH',
    token: session.access_token,
    body: { avatarUrl: replacementUrl },
  });
  assert.equal(replacement.data.avatarUrl, replacementUrl);
  const oldAvatarAfterReplacement = await fetchAvatarObject(firstAvatar.path);
  assert.notEqual(oldAvatarAfterReplacement.status, 200, 'Replacing an avatar must remove the previous caller-owned object.');
  const replacementImage = await fetch(replacementUrl, { cache: 'no-store' });
  assert.equal(replacementImage.status, 200);
  const otherAvatarAfterReplacement = await fetchAvatarObject(otherAvatar.path);
  assert.equal(otherAvatarAfterReplacement.status, 200, "Replacing an avatar must not delete another user's object.");

  const otherAuthorStory = await request('/archives/submissions', {
    method: 'POST',
    token: otherSession.access_token,
    body: {
      title: 'HTTP Integration Author Filter Story by Other Author',
      location: 'Local test environment',
      storyYear: 2024,
      category: 'football',
      content: 'A separately authored published story used to verify author filtering.',
    },
  });

  // Insert both states supported by the current Archive schema but hidden from
  // the public feed. These titles deliberately match the filter search below.
  const hiddenIds = [randomUUID(), randomUUID()];
  const hiddenStories = [
    {
      id: hiddenIds[0], author_id: createdUser.id,
      title: 'HTTP Integration Author Filter Hidden Deleted Story',
      location: 'Local test environment', story_year: 2024, category: 'football',
      content: 'A deleted Archive story must not be included in public author results.',
      status: 'deleted', deleted_at: new Date().toISOString(),
    },
    {
      id: hiddenIds[1], author_id: createdUser.id,
      title: 'HTTP Integration Author Filter Hidden Removed Story',
      location: 'Local test environment', story_year: 2024, category: 'football',
      content: 'A removed Archive story must not be included in public author results.',
      status: 'removed', deleted_at: new Date().toISOString(),
    },
  ];
  const hiddenInsert = await fetch(`${process.env.SUPABASE_URL}/rest/v1/archive_stories`, {
    method: 'POST',
    headers: {
      apikey: serviceKey,
      Authorization: `Bearer ${serviceKey}`,
      'Content-Type': 'application/json',
      Prefer: 'return=representation',
    },
    body: JSON.stringify(hiddenStories),
  });
  const hiddenInsertText = await hiddenInsert.text();
  assert.equal(hiddenInsert.status, 201, `Could not create hidden story fixtures: ${hiddenInsertText}`);

  // The current database CHECK constraint supports published/deleted/removed.
  // Verify unsupported workflow labels cannot be inserted instead of claiming
  // that draft, pending or rejected rows already exist in this schema.
  for (const unsupportedStatus of ['draft', 'pending', 'rejected']) {
    const invalidStatusInsert = await fetch(`${process.env.SUPABASE_URL}/rest/v1/archive_stories`, {
      method: 'POST',
      headers: {
        apikey: serviceKey,
        Authorization: `Bearer ${serviceKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        author_id: createdUser.id,
        title: `Invalid ${unsupportedStatus} Archive status fixture`,
        location: 'Local test environment',
        story_year: 2024,
        category: 'football',
        content: 'The current schema must reject this unsupported workflow status.',
        status: unsupportedStatus,
      }),
    });
    assert.equal(
      invalidStatusInsert.status,
      400,
      `The current Archive schema must reject unsupported status ${unsupportedStatus}.`,
    );
  }

  await request('/archives?authorId=not-a-uuid', { expectedStatus: 400 });
  const unknownAuthorPage = await request('/archives?authorId=99999999-9999-4999-8999-999999999999', {
    expectNoStore: true,
  });
  assert.deepEqual(unknownAuthorPage.data, [], 'An unknown valid author UUID should return an empty page.');
  assert.equal(unknownAuthorPage.pagination.nextCursor, null);

  const authorFilterPath = `/archives?authorId=${createdUser.id}&category=football&q=${encodeURIComponent('HTTP Integration Author Filter')}&sort=oldest&limit=2`;
  const firstAuthorPage = await request(authorFilterPath, { expectNoStore: true });
  assert.equal(firstAuthorPage.data.length, 2, 'Author-filtered pagination should return the requested first-page size.');
  assert.ok(firstAuthorPage.pagination.nextCursor, 'Three published stories should produce a next cursor.');
  assert.ok(
    firstAuthorPage.data.every((story) => story.authorId === createdUser.id),
    'The author filter should return only the selected author.',
  );
  assert.ok(
    firstAuthorPage.data.every((story) => story.status === 'published'),
    'The public author feed should return published stories only.',
  );
  assert.ok(
    firstAuthorPage.data.every((story) => !hiddenIds.includes(story.id)),
    'Deleted and removed stories must not appear on the public first page.',
  );

  const secondAuthorPage = await request(
    `/archives?authorId=${createdUser.id}&category=football&q=${encodeURIComponent('HTTP Integration Author Filter')}&sort=oldest&limit=2&cursor=${encodeURIComponent(firstAuthorPage.pagination.nextCursor)}`,
    { expectNoStore: true },
  );
  assert.equal(secondAuthorPage.data.length, 1, 'The second page should contain only the remaining published story.');
  assert.equal(secondAuthorPage.pagination.nextCursor, null);
  const pagedAuthorStories = [...firstAuthorPage.data, ...secondAuthorPage.data];
  assert.equal(new Set(pagedAuthorStories.map((story) => story.id)).size, 3, 'Author-filtered pages must not duplicate stories.');
  assert.deepEqual(
    pagedAuthorStories.map((story) => story.id).sort(),
    authorFilterStories.sort(),
    'Author-filtered pagination should return every matching published story and no hidden or other-author stories.',
  );

  // A different authenticated member gets the same public author-filtered page,
  // but cannot see the selected author's non-published records either.
  const otherCallerAuthorPage = await request(authorFilterPath, {
    token: otherSession.access_token,
    expectNoStore: true,
  });
  assert.deepEqual(
    otherCallerAuthorPage.data.map((story) => story.id),
    firstAuthorPage.data.map((story) => story.id),
    'The selected author filter is public and independent of the requesting member.',
  );
  assert.ok(
    otherCallerAuthorPage.data.every((story) => !hiddenIds.includes(story.id)),
    'Another authenticated member must not see the selected author deleted or removed stories.',
  );

  const otherAuthorPage = await request(
    `/archives?authorId=${otherCreatedUser.id}&q=${encodeURIComponent('HTTP Integration Author Filter')}`,
    { token: session.access_token, expectNoStore: true },
  );
  assert.deepEqual(
    otherAuthorPage.data.map((story) => story.id),
    [otherAuthorStory.data.id],
    'The author filter should return the other author published story and exclude the caller stories.',
  );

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
  const archiveCommentId = createdArchiveComment.data.id;
  const archiveReply = await request(`/archives/${storyId}/comments`, {
    method: 'POST',
    token: session.access_token,
    body: { content: 'HTTP integration Archive reply', parentId: archiveCommentId },
  });
  assert.ok(archiveReply?.data?.id, 'Archive comments should accept one-level replies.');
  const archiveComments = await request(`/archives/${storyId}/comments?limit=20`, {
    token: session.access_token,
    expectNoStore: true,
  });
  assert.equal(archiveComments.data.find((comment) => comment.id === archiveCommentId).replyCount, 1);
  await request(`/archives/${storyId}/comments/${archiveReply.data.id}/like`, { method: 'PUT', token: session.access_token });
  await request(`/archives/${storyId}/comments/${archiveReply.data.id}/like`, { method: 'PUT', token: session.access_token });
  const archiveReplies = await request(`/archives/${storyId}/comments/${archiveCommentId}/replies?limit=20`, {
    token: session.access_token,
    expectNoStore: true,
  });
  assert.equal(archiveReplies.data[0].likeCount, 1, 'Archive comment likes should also be idempotent.');
  await request(`/archives/${storyId}/comments/${archiveReply.data.id}/like`, { method: 'DELETE', token: session.access_token });
  await request(`/archives/${storyId}/comments/${archiveCommentId}`, { method: 'DELETE', token: session.access_token });
  const archivePlaceholderPage = await request(`/archives/${storyId}/comments?limit=20`, {
    token: session.access_token,
    expectNoStore: true,
  });
  const archivePlaceholder = archivePlaceholderPage.data.find((comment) => comment.id === archiveCommentId);
  assert.equal(archivePlaceholder.isDeleted, true);
  assert.equal(archivePlaceholder.content, null);
  assert.equal(archivePlaceholder.authorId, null);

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
