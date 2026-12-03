import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { fileURLToPath, URL } from 'node:url';
import {
  GIT_SCENARIO_TIMEOUT_MS,
  testWithTimeout as test,
} from '../experiments/real-git-test-utils.mjs';

const fixture = fileURLToPath(
  new URL('../experiments/issue-69-bounded-record.mjs', import.meta.url)
);

for (const mode of ['repository', 'file']) {
  test(`issue #69 - an oversized record is verified under a small heap (${mode})`, () => {
    const result = spawnSync(
      'node',
      ['--max-old-space-size=48', fixture, mode],
      {
        encoding: 'utf8',
        timeout: GIT_SCENARIO_TIMEOUT_MS,
      }
    );
    assert.ifError(result.error);
    assert.equal(result.status, 0, result.stdout + result.stderr);
  });
}
