import assert from 'node:assert/strict';

const compatibilityProver = 'http://127.0.0.1:16320';
const sharedReleaseProver = 'http://127.0.0.1:6300';

/**
 * @param {string} profile
 * @param {string} [configured]
 * @param {boolean} [candidateBinding]
 * @param {boolean} [dedicatedRelease]
 */
export function selectedProver(
  profile,
  configured,
  candidateBinding = false,
  dedicatedRelease = false,
) {
  if (profile === 'standalone-0.35') {
    if (candidateBinding) {
      const expected = dedicatedRelease ? compatibilityProver : sharedReleaseProver;
      assert.equal(configured, expected);
      return expected;
    }
    assert.ok(!configured || configured === compatibilityProver);
    return compatibilityProver;
  }
  assert.equal(profile, 'standalone-0.36.1');
  assert.ok(configured);
  const url = new URL(configured);
  assert.equal(url.protocol, 'http:');
  assert.equal(url.hostname, '127.0.0.1');
  assert.match(url.port, /^[1-9][0-9]{0,4}$/);
  assert.equal(url.pathname, '/');
  assert.ok(!url.username && !url.password && !url.search && !url.hash);
  return url.origin;
}
