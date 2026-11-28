'use strict';

const { MongoClient, GridFSBucket } = require('mongodb');

// Reuse one connection across requests (and across warm serverless invocations).
const cache = global.__setlistStudioMongo || (global.__setlistStudioMongo = { promise: null });

function getDb() {
  if (!process.env.MONGODB_URI) {
    const error = new Error('MONGODB_URI is not set. Add your MongoDB connection string to .env.local (or your Vercel environment variables).');
    error.status = 500;
    return Promise.reject(error);
  }
  if (!cache.promise) {
    const client = new MongoClient(process.env.MONGODB_URI, { serverSelectionTimeoutMS: 8000 });
    cache.promise = client.connect().then(async (connected) => {
      const db = connected.db(process.env.MONGODB_DB || 'setlist-studio');
      await db.collection('users').createIndex({ email: 1 }, { unique: true });
      await db.collection('setlists').createIndex({ userId: 1 }, { unique: true });
      return db;
    }).catch((error) => {
      cache.promise = null;
      throw error;
    });
  }
  return cache.promise;
}

function getBucket(db) {
  return new GridFSBucket(db, { bucketName: 'audio' });
}

module.exports = { getDb, getBucket };
