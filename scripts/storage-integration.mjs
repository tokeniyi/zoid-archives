import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { createClient } from '@supabase/supabase-js';

const required = ['SUPABASE_URL', 'SUPABASE_ANON_KEY', 'SUPABASE_SERVICE_ROLE_KEY'];
for (const key of required) {
  if (!process.env[key]) throw new Error(`Missing required environment variable: ${key}`);
}

const url = process.env.SUPABASE_URL;
const bucket = 'zoid-media';
const suffix = randomUUID();
const objectPath = `avatars/ci-integration/${suffix}.webp`;
const unsignedPath = `avatars/ci-integration/direct-${suffix}.webp`;
const payload = Buffer.from('zoid-storage-integration');
const options = { auth: { persistSession: false, autoRefreshToken: false } };

const admin = createClient(url, process.env.SUPABASE_SERVICE_ROLE_KEY, options);
const anon = createClient(url, process.env.SUPABASE_ANON_KEY, options);

try {
  const { data: signed, error: signError } = await admin.storage
    .from(bucket)
    .createSignedUploadUrl(objectPath, { upsert: false });
  assert.ifError(signError);
  assert.ok(signed?.token, 'Storage must issue a signed upload token');
  assert.ok(signed?.signedUrl, 'Storage must issue a signed upload URL');

  const { error: directUploadError } = await anon.storage
    .from(bucket)
    .upload(unsignedPath, payload, { contentType: 'image/webp', upsert: false });
  assert.ok(directUploadError, 'Anonymous direct uploads must be denied');

  const { data: uploaded, error: uploadError } = await anon.storage
    .from(bucket)
    .uploadToSignedUrl(objectPath, signed.token, payload, { contentType: 'image/webp' });
  assert.ifError(uploadError);
  assert.ok(uploaded?.path === objectPath, 'Signed upload must write only to its signed object path');

  const { data: downloaded, error: downloadError } = await anon.storage
    .from(bucket)
    .download(objectPath);
  assert.ifError(downloadError);
  assert.ok(downloaded, 'Public known-path download must return the uploaded object');
  assert.deepEqual(
    Buffer.from(await downloaded.arrayBuffer()),
    payload,
    'Public known-path download must return the uploaded bytes',
  );

  const { data: listed, error: listError } = await anon.storage
    .from(bucket)
    .list('avatars/ci-integration', { search: suffix });
  if (listError) {
    assert.ok(listError, 'Anonymous object listing must be denied');
  } else {
    assert.ok(
      !listed?.some((entry) => entry.name === `${suffix}.webp`),
      'Anonymous listing must not reveal the uploaded object',
    );
  }

  process.stdout.write('Storage HTTP integration checks passed.\n');
} finally {
  const { error: cleanupError } = await admin.storage.from(bucket).remove([objectPath, unsignedPath]);
  if (cleanupError) {
    throw new Error(`Unable to clean up Storage integration fixtures: ${cleanupError.message}`);
  }
}
