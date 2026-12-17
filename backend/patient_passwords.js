'use strict';

const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');

const unlockLifetimeMs = 15 * 60 * 1000;
const maxAttempts = 5;
const cookieName = 'neurosol_profile_unlock';

function createPatientPasswordStore({ dataDir, secret, now = Date.now }) {
  const file = path.join(dataDir, 'patient_profile_passwords.json');
  const attempts = new Map();

  function read() {
    let records;
    try {
      records = JSON.parse(fs.readFileSync(file, 'utf8'));
    } catch (error) {
      if (error.code === 'ENOENT') return new Map();
      throw error;
    }
    if (!records || typeof records !== 'object' || Array.isArray(records)) {
      throw new Error('Invalid patient password store.');
    }
    const entries = Object.entries(records);
    for (const [, record] of entries) {
      if (!record || !/^[a-f0-9]{32}$/.test(record.salt) ||
          !/^[a-f0-9]{128}$/.test(record.hash)) {
        throw new Error('Invalid patient password record.');
      }
    }
    return new Map(entries);
  }

  function write(records) {
    fs.mkdirSync(dataDir, { recursive: true });
    const temp = file + '.' + crypto.randomBytes(8).toString('hex') + '.tmp';
    try {
      fs.writeFileSync(temp, JSON.stringify(Object.fromEntries(records)), {
        encoding: 'utf8', mode: 0o600, flag: 'wx',
      });
      fs.renameSync(temp, file);
    } finally {
      if (fs.existsSync(temp)) fs.unlinkSync(temp);
    }
  }

  function set(patientId, password) {
    if (typeof password !== 'string' || password.length < 8 ||
        password.length > 128 || !password.trim()) {
      throw new Error('Use a password of 8–128 characters.');
    }
    const records = read();
    const salt = crypto.randomBytes(16).toString('hex');
    const hash = crypto.scryptSync(password, salt, 64).toString('hex');
    records.set(patientId, { salt, hash });
    write(records);
    attempts.delete(patientId);
  }

  function remove(patientId) {
    const records = read();
    if (records.delete(patientId)) write(records);
    attempts.delete(patientId);
  }

  function protectedIds() { return new Set(read().keys()); }

  function equal(a, b) {
    const x = Buffer.from(a), y = Buffer.from(b);
    return x.length === y.length && crypto.timingSafeEqual(x, y);
  }

  function signature(patientId, auth, record, expiry) {
    return crypto.createHmac('sha256', secret)
      .update(JSON.stringify(['profile-unlock-v1', patientId, auth, record.salt, record.hash, expiry]))
      .digest('hex');
  }

  function unlocked(patientId, auth, token) {
    const record = read().get(patientId);
    if (!record) return true;
    if (typeof token !== 'string' || !/^\d{1,16}\.[a-f0-9]{64}$/.test(token)) return false;
    const [expiry, mac] = token.split('.');
    const time = Number(expiry);
    return time > now() && time <= now() + unlockLifetimeMs &&
      equal(mac, signature(patientId, auth, record, expiry));
  }

  function unlock(patientId, auth, password) {
    const record = read().get(patientId);
    if (!record) return { status: 'unprotected' };
    const time = now();
    for (const [id, attempt] of attempts) {
      if (attempt.until <= time) attempts.delete(id);
    }
    const attempt = attempts.get(patientId) || { count: 0, until: time + unlockLifetimeMs };
    if (attempt.count >= maxAttempts) return { status: 'rate_limited' };
    if (typeof password !== 'string' || password.length > 128 ||
        !equal(crypto.scryptSync(password, record.salt, 64).toString('hex'), record.hash)) {
      attempt.count++;
      attempts.set(patientId, attempt);
      return { status: 'incorrect' };
    }
    attempts.delete(patientId);
    const expiry = String(time + unlockLifetimeMs);
    return { status: 'ok', token: expiry + '.' + signature(patientId, auth, record, expiry) };
  }

  return { file, set, remove, protectedIds, unlocked, unlock };
}

module.exports = { createPatientPasswordStore, cookieName, unlockLifetimeMs };
