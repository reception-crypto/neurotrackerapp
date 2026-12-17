'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createPatientPasswordStore, unlockLifetimeMs } = require('../patient_passwords');

function fixture(t) {
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'neurosol-profile-lock-'));
  t.after(() => fs.rmSync(dataDir, { recursive: true, force: true }));
  let time = 1000000000000;
  const options = { dataDir, secret: 'test-only-secret', now: () => time };
  return {
    store: createPatientPasswordStore(options),
    reopen: () => createPatientPasswordStore(options),
    advance: ms => { time += ms; },
  };
}

test('patient passwords are optional and persisted as salted hashes only', t => {
  const { store, reopen } = fixture(t);
  assert.equal(store.unlocked('patient-a', 'clinician-a', ''), true);
  assert.equal(store.unlock('patient-a', 'clinician-a', 'anything').status, 'unprotected');
  assert.throws(() => store.set('patient-a', 'short'));
  store.set('patient-a', 'sample-password');
  store.set('patient-b', 'sample-password');
  const data = fs.readFileSync(store.file, 'utf8');
  assert.ok(!data.includes('sample-password'));
  const records = JSON.parse(data);
  assert.notEqual(records['patient-a'].salt, records['patient-b'].salt);
  assert.notEqual(records['patient-a'].hash, records['patient-b'].hash);
  assert.deepEqual([...reopen().protectedIds()], ['patient-a', 'patient-b']);
  assert.equal(reopen().unlocked('patient-a', 'clinician-a', ''), false);
  assert.equal(reopen().unlocked('patient-c', 'clinician-a', ''), true);
});

test('unlock is bound to the individual profile and clinician credential, and expires', t => {
  const { store, advance } = fixture(t);
  store.set('a', 'sample-password');
  store.set('b', 'sample-password');
  assert.equal(store.unlock('a', 'clinician-a', 'wrong').status, 'incorrect');
  const { status, token } = store.unlock('a', 'clinician-a', 'sample-password');
  assert.equal(status, 'ok');
  assert.equal(store.unlocked('a', 'clinician-a', token), true);
  assert.equal(store.unlocked('b', 'clinician-a', token), false);
  assert.equal(store.unlocked('a', 'clinician-b', token), false);
  assert.equal(store.unlocked('a', 'clinician-a', token + '0'), false);
  advance(unlockLifetimeMs);
  assert.equal(store.unlocked('a', 'clinician-a', token), false);
});

test('password rotation invalidates existing unlocks; removing the password restores default access', t => {
  const { store, reopen } = fixture(t);
  store.set('a', 'sample-password');
  const { token } = store.unlock('a', 'clinician-a', 'sample-password');
  store.set('a', 'new-password');
  assert.equal(store.unlocked('a', 'clinician-a', token), false);
  assert.equal(store.unlock('a', 'clinician-a', 'sample-password').status, 'incorrect');
  store.remove('a');
  assert.equal(reopen().unlocked('a', 'clinician-a', ''), true);
});

test('incorrect password attempts are limited per patient across clinicians', t => {
  const { store, advance } = fixture(t);
  store.set('a', 'sample-password');
  for (let i = 0; i < 5; i++) {
    assert.equal(store.unlock('a', 'clinician-' + i, 'incorrect').status, 'incorrect');
  }
  assert.equal(store.unlock('a', 'clinician-a', 'sample-password').status, 'rate_limited');
  advance(unlockLifetimeMs);
  assert.equal(store.unlock('a', 'clinician-a', 'sample-password').status, 'ok');
});

test('a corrupt password store fails closed rather than allowing access', t => {
  const { store } = fixture(t);
  store.set('a', 'sample-password');
  fs.writeFileSync(store.file, '{} broken');
  assert.throws(() => store.unlocked('a', 'clinician-a', ''));
  assert.throws(() => store.protectedIds());
});
