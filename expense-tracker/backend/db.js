const { MongoClient, ObjectId } = require('mongodb');

let client = null;
let db = null;

async function ensureCollection(database, name) {
  const existing = await database.listCollections({ name }).toArray();
  if (existing.length === 0) {
    await database.createCollection(name);
  }
}

async function connectDb() {
  if (db) return db;

  const uri = process.env.MONGODB_URI;
  if (!uri || uri.includes('<username>') || uri.includes('<cluster-url>')) {
    throw new Error(
      'MONGODB_URI is not configured in .env. Please add your MongoDB Atlas connection string.'
    );
  }

  client = new MongoClient(uri);
  await client.connect();
  db = client.db();

  await ensureCollection(db, 'users');
  await ensureCollection(db, 'transactions');
  await ensureCollection(db, 'budgets');

  await db.collection('users').createIndex({ email: 1 }, { unique: true });
  await db.collection('transactions').createIndex({ user_id: 1, date: -1 });
  await db.collection('transactions').createIndex({ user_id: 1, type: 1 });
  await db.collection('budgets').createIndex({ user_id: 1, category: 1 }, { unique: true });

  console.log(`Connected to MongoDB Atlas database: ${db.databaseName}`);
  return db;
}

function getDb() {
  if (!db) throw new Error('Database not initialized. Call connectDb() first.');
  return db;
}

function toObjectId(id) {
  if (!ObjectId.isValid(id)) return null;
  return new ObjectId(id);
}

module.exports = { connectDb, getDb, toObjectId };
