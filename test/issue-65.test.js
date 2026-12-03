import { test } from 'bun:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { withSanitizedUpload } from '../src/sanitization.js';

const line = (i) =>
  `2026-11-12T00:00:00.000Z INFO ordinary log line ${i} some text here and more text to pad the line\n`;
const lines = (from, count) =>
  Array.from({ length: count }, (_, i) => line(from + i)).join('');
const token = `ghp_${'A1b2C3d4E5f6G7h8I9j0'.repeat(2).slice(0, 36)}`;

async function withDir(run) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'issue-65-'));
  try {
    return await run(dir);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

test('a default = ["macro"] line no longer makes sanitization quadratic', async () => {
  await withDir(async (dir) => {
    // Before the fix, 32000 lines took about 28 s and 64000 about four times
    // that; bounded upstream framing processes these lines in a few seconds.
    const filePath = path.join(dir, 'issue-65.log');
    const body = `default = ["macro"]\n${lines(0, 64000)}machine learning is fun\n${lines(64000, 2000)}secret ${token}\n`;
    fs.writeFileSync(filePath, body);
    const started = Date.now();
    const result = await withSanitizedUpload({ filePath }, (safe) => {
      const text = fs.readFileSync(safe.filePath, 'utf8');
      assert.ok(!text.includes(token));
      const kept = body.slice(0, body.lastIndexOf('secret '));
      assert.ok(
        text === `${kept}secret [REDACTED]\n`,
        'only the token changes'
      );
      return {};
    });
    assert.equal(result.sanitization.inputBytes, Buffer.byteLength(body));
    assert.equal(result.sanitization.redactions, 1);
    assert.ok(Date.now() - started < 25000, `${Date.now() - started} ms`);
  });
}, 30000);
