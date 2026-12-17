'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');

test('profile protection is enforced on portal routes and excludes protected bulk data', async t => {
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'neurosol-portal-lock-'));
  const secret = 'synthetic-test-secret-at-least-32-characters';
  Object.assign(process.env, {
    DATA_DIR: dataDir, IDENTITY_SECRET: secret, ADMIN_USER: 'test-admin',
    ADMIN_PASSWORD: 'synthetic-admin-password', NODE_ENV: 'test',
  });
  const { app, identityStore, csvPath } = require('../server');
  const protectedPatient = identityStore.issueEnrolmentCode({ displayName: 'Synthetic Locked Patient' });
  const otherPatient = identityStore.issueEnrolmentCode({ displayName: 'Synthetic Open Patient' });
  const date = new Date().toISOString().slice(0,10);
  for (const patient of [protectedPatient, otherPatient]) {
    fs.appendFileSync(csvPath, [
      date + 'T08:00:00.000Z', date, '08:00', patient.displayName,
      'Primary', 'Migraine', 'Headache', '4', '60',
      crypto.randomUUID(), patient.patientId,
    ].join(',') + '\n');
  }
  const server = app.listen(0, '127.0.0.1');
  t.after(async () => {
    server.closeAllConnections?.();
    await new Promise(resolve => server.close(resolve));
    fs.rmSync(dataDir, { recursive: true, force: true });
  });
  if (!server.listening) await new Promise(resolve => server.once('listening', resolve));
  const root = 'http://127.0.0.1:' + server.address().port;
  const auth = 'Basic ' + Buffer.from('test-admin:synthetic-admin-password').toString('base64');
  const csrfToken = crypto.createHmac('sha256', secret).update('neurosol-clinician-portal-forms').digest('hex');
  const patientId = protectedPatient.patientId;
  const review = '/admin?patientId=' + encodeURIComponent(patientId);
  const pdf = '/admin/report.pdf?patientId=' + encodeURIComponent(patientId);
  const enrol = '/admin/enrolments?editPatientId=' + encodeURIComponent(patientId);
  const get = (url, cookie = '') => fetch(root + url, { headers: { authorization: auth, cookie }, redirect: 'manual' });
  const post = (url, data, cookie = '') => fetch(root + url, {
    method: 'POST', headers: { authorization: auth, cookie, 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ csrfToken, patientId, ...data }), redirect: 'manual',
  });

  assert.equal((await get(review)).status, 200);
  assert.equal((await get(enrol)).status, 200);
  assert.equal((await post('/admin/profile-password', { action: 'set', password: 'synthetic-password', confirmation: 'synthetic-password' })).status, 303);
  for (const url of [review, pdf, enrol, '/admin?patient=Synthetic%20Locked%20Patient', '/admin? q=Synthetic%20Locked%20Patient'.replace(' ', '')]) {
    const response = await get(url);
    assert.equal(response.status, 403, url);
    assert.match(await response.text(), /Password-protected patient profile/);
  }
  assert.equal((await get('/admin?patientId=' + encodeURIComponent(otherPatient.patientId))).status, 200);
  assert.equal((await post('/admin/profile-password', { action: 'remove' })).status, 403);
  const csv = await (await get('/admin/export.csv')).text();
  assert.ok(!csv.includes(protectedPatient.displayName));
  assert.ok(csv.includes(otherPatient.displayName));
  const population = await (await get('/admin/population')).text();
  assert.ok(!population.includes(protectedPatient.displayName));
  assert.equal((await post('/admin/profile-unlock', { password: 'incorrect' })).status, 403);
  const unlocked = await post('/admin/profile-unlock', { password: 'synthetic-password' });
  assert.equal(unlocked.status, 303);
  const cookie = unlocked.headers.get('set-cookie').split(';')[0];
  assert.equal((await get(review, cookie)).status, 200);
  assert.equal((await get(pdf, cookie)).status, 200);
  assert.equal((await get(enrol, cookie)).status, 200);
  assert.equal((await post('/admin/profile-password', { action: 'remove' }, cookie)).status, 303);
  assert.equal((await get(review)).status, 200);
});
