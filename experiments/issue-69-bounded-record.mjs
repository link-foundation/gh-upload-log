// Run with node --max-old-space-size=48 to exercise the uploader under a heap cap.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { sanitizeStream } from '@link-foundation/sensitive-data-sanitizer';
import { uploadLog } from '../src/index.js';
import { withSanitizedUpload } from '../src/sanitization.js';
import { createLocalRepositoryStream } from './issue-45-local-git.mjs';

const root = fs.mkdtempSync(path.join(os.tmpdir(), 'issue-69-'));
const filePath = path.join(root, 'long.log');
const chunkSize = 4;
const mode = process.argv[2];
const credential = ['synthetic', 'private', 'value', 'A1234'].join('-');
const block = Buffer.from('🌲'.repeat(16 * 1024));
process.env.GH_CONFIG_DIR = root;
process.env.GH_UPLOAD_TEST_TOKEN = credential;

try {
  const fd = fs.openSync(filePath, 'w');
  try {
    for (let i = 0; i < 384; i += 1) {
      // Straddle the 1 MiB record bound with a credential.
      if (i === 15) {
        fs.writeSync(fd, block.subarray(0, -8));
        fs.writeSync(fd, credential);
      } else {
        fs.writeSync(fd, block);
      }
    }
  } finally {
    fs.closeSync(fd);
  }

  let published;
  const inputBytes = fs.statSync(filePath).size;
  if (mode === 'file') {
    const result = await withSanitizedUpload({ filePath }, (safe) => {
      published = fs.readFileSync(safe.filePath, 'utf8');
      return {};
    });
    assert.equal(result.sanitization.inputBytes, inputBytes);
  } else {
    const { remote, runGit, stream } = createLocalRepositoryStream(root);
    const result = await uploadLog({
      filePath,
      onlyRepository: true,
      chunkSize,
      logger: { log() {}, warn() {}, error() {} },
      commandStreamFactory: () => stream(),
    });
    assert.equal(result.sanitization.inputBytes, inputBytes);
    assert.ok(result.fileCount > 1);
    const read = (name) =>
      runGit([
        '--git-dir',
        remote,
        'show',
        `main:${result.repositoryPath}/${name}`,
      ]);
    const { prefix, suffix, digits, count } = JSON.parse(
      read('.long.log.txt.index.json')
    ).parts;
    published = Array.from({ length: count }, (_, i) => {
      const part = read(`${prefix}${String(i).padStart(digits, '0')}${suffix}`);
      assert.ok(Buffer.byteLength(part) <= chunkSize);
      return part;
    }).join('');
  }

  let expected = '';
  for await (const text of sanitizeStream(fs.createReadStream(filePath), {
    maxRecordBytes: 1024 * 1024,
    oversizedRecords: 'redact',
    sanitizerOptions: { credentialsOnly: true, knownSecrets: [credential] },
  })) {
    expected += text;
  }
  assert.equal(expected, '[REDACTED]');
  assert.equal(published, expected);
} finally {
  fs.rmSync(root, { recursive: true, force: true });
}
