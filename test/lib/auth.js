'use strict';

const crypto = require('crypto');
const { promisify } = require('util');

const scrypt = promisify(crypto.scrypt);
const COOKIE_NAME = 'setlist_session';
const SESSION_SECONDS = 60 * 60 * 24 * 30;

function secret() {
  const value = process.env.SESSION_SECRET;
  if (!value || value.length < 16) {
    const error = new Error('SESSION_SECRET is missing or too short. Set it to a random string of 32+ characters.');
    error.status = 500;
    throw error;
  }
  return value;
}

async function hashPassword(password) {
  const salt = crypto.randomBytes(16);
  const hash = await scrypt(password, salt, 64);
  return salt.toString('hex') + ':' + hash.toString('hex');
}

async function verifyPassword(password, stored) {
  const parts = String(stored || '').split(':');
  if (parts.length !== 2) return false;
  const expected = Buffer.from(parts[1], 'hex');
  const actual = await scrypt(password, Buffer.from(parts[0], 'hex'), expected.length);
  return crypto.timingSafeEqual(actual, expected);
}

function sign(payload) {
  const body = Buffer.from(JSON.stringify(payload)).toString('base64url');
  const mac = crypto.createHmac('sha256', secret()).update(body).digest('base64url');
  return body + '.' + mac;
}

function verify(token) {
  const parts = String(token || '').split('.');
  if (parts.length !== 2) return null;
  const expected = crypto.createHmac('sha256', secret()).update(parts[0]).digest('base64url');
  const a = Buffer.from(parts[1]);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
  try {
    const payload = JSON.parse(Buffer.from(parts[0], 'base64url').toString('utf8'));
    return payload && payload.exp > Date.now() ? payload : null;
  } catch (error) {
    return null;
  }
}

function readCookie(req, name) {
  const header = String(req.headers.cookie || '');
  for (const part of header.split(';')) {
    const index = part.indexOf('=');
    if (index > -1 && part.slice(0, index).trim() === name) return part.slice(index + 1).trim();
  }
  return '';
}

function buildCookie(req, value, maxAge) {
  const parts = [COOKIE_NAME + '=' + value, 'Path=/', 'HttpOnly', 'SameSite=Lax', 'Max-Age=' + maxAge];
  if (String(req.headers['x-forwarded-proto'] || '').split(',')[0].trim() === 'https') parts.push('Secure');
  return parts.join('; ');
}

function sessionCookie(req, userId) {
  return buildCookie(req, sign({ uid: String(userId), exp: Date.now() + SESSION_SECONDS * 1000 }), SESSION_SECONDS);
}

function clearCookie(req) {
  return buildCookie(req, '', 0);
}

// Returns the signed-in user's id as a string, or null. Never touches the database.
function getUserId(req) {
  const token = readCookie(req, COOKIE_NAME);
  if (!token) return null;
  const payload = verify(token);
  return payload ? payload.uid : null;
}

module.exports = { hashPassword, verifyPassword, sessionCookie, clearCookie, getUserId };
