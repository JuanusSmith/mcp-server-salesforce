import { test } from 'node:test';
import assert from 'node:assert/strict';
import { getSalesforceOrgInfo, isUsableAccessToken, sfOrgDisplayArgs } from '../dist/utils/connection.js';

// Fake values only: shaped like a real session ID, never a real one.
const REAL_TOKEN = '00D000000000001!AQEAQFakeSessionPartForTests.abc123';
const HIDDEN_TOKEN = '[REDACTED] Run sf org auth show-access-token instead';

function display(accessToken, extra = {}) {
  const result = {
    id: '00D000000000001AAA',
    apiVersion: '62.0',
    instanceUrl: 'https://example.my.salesforce.com',
    username: 'admin@example.com',
    alias: 'example',
    ...extra,
  };
  if (accessToken !== undefined) result.accessToken = accessToken;
  return async () => ({ stdout: JSON.stringify({ status: 0, result }), stderr: '' });
}

const mustNotRun = async () => { throw new Error('show-access-token should not be called'); };

test('isUsableAccessToken tells a session ID from a placeholder', () => {
  assert.equal(isUsableAccessToken(REAL_TOKEN), true);
  assert.equal(isUsableAccessToken(HIDDEN_TOKEN), false);
  assert.equal(isUsableAccessToken(''), false);
  assert.equal(isUsableAccessToken(undefined), false);
});

test('older sf: uses the token from sf org display without a second call', async () => {
  const info = await getSalesforceOrgInfo(display(REAL_TOKEN), mustNotRun);
  assert.equal(info.result.accessToken, REAL_TOKEN);
});

test('newer sf: hidden token is fetched with show-access-token for the same org', async () => {
  let askedFor;
  const info = await getSalesforceOrgInfo(display(HIDDEN_TOKEN), async (org) => {
    askedFor = org;
    return { stdout: JSON.stringify({ status: 0, result: { accessToken: REAL_TOKEN } }), stderr: '' };
  });
  assert.equal(askedFor, 'admin@example.com');
  assert.equal(info.result.accessToken, REAL_TOKEN);
  assert.equal(info.result.instanceUrl, 'https://example.my.salesforce.com');
});

test('newer sf: a missing token is fetched too, and warning text before the JSON is skipped', async () => {
  const info = await getSalesforceOrgInfo(display(undefined), async () => ({
    stdout: 'Warning: something\n' + JSON.stringify({ status: 0, result: { accessToken: REAL_TOKEN } }),
    stderr: '',
  }));
  assert.equal(info.result.accessToken, REAL_TOKEN);
});

test('fails clearly when show-access-token fails', async () => {
  await assert.rejects(
    getSalesforceOrgInfo(display(HIDDEN_TOKEN), async () => {
      const err = new Error('exit 1');
      err.stdout = JSON.stringify({ status: 1, name: 'NoAuthInfoFound', message: 'No auth' });
      throw err;
    }),
    /show-access-token --target-org admin@example.com" did not return one/
  );
});

test('fails clearly when show-access-token also returns a placeholder', async () => {
  await assert.rejects(
    getSalesforceOrgInfo(display(HIDDEN_TOKEN), async () => ({
      stdout: JSON.stringify({ status: 0, result: { accessToken: HIDDEN_TOKEN } }), stderr: '',
    })),
    /did not return one/
  );
});

test('refuses a username with shell characters before running anything', async () => {
  await assert.rejects(
    getSalesforceOrgInfo(display(HIDDEN_TOKEN, { username: 'a@b.com & calc' }), mustNotRun),
    /Unexpected org username/
  );
});

test('SALESFORCE_TARGET_ORG adds --target-org to sf org display; unset leaves the choice to sf', () => {
  assert.deepEqual(sfOrgDisplayArgs({}), ['org', 'display', '--json']);
  assert.deepEqual(sfOrgDisplayArgs({ SALESFORCE_TARGET_ORG: '  ' }), ['org', 'display', '--json']);
  assert.deepEqual(sfOrgDisplayArgs({ SALESFORCE_TARGET_ORG: 'ATOM' }), ['org', 'display', '--target-org', 'ATOM', '--json']);
  assert.deepEqual(sfOrgDisplayArgs({ SALESFORCE_TARGET_ORG: 'admin@example.com.uat' }),
    ['org', 'display', '--target-org', 'admin@example.com.uat', '--json']);
});

test('an unsafe SALESFORCE_TARGET_ORG is refused with a clear message, before sf runs', async () => {
  assert.throws(() => sfOrgDisplayArgs({ SALESFORCE_TARGET_ORG: 'ATOM & calc' }), /Invalid SALESFORCE_TARGET_ORG/);
  const saved = process.env.SALESFORCE_TARGET_ORG;
  process.env.SALESFORCE_TARGET_ORG = 'ATOM"; calc';
  try {
    await assert.rejects(getSalesforceOrgInfo(undefined, mustNotRun), /Invalid SALESFORCE_TARGET_ORG/);
  } finally {
    if (saved === undefined) delete process.env.SALESFORCE_TARGET_ORG; else process.env.SALESFORCE_TARGET_ORG = saved;
  }
});
