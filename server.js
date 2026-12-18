const express = require('express');
const { MongoClient } = require('mongodb');
const { createClient } = require('redis');

const app = express();
const mongo = new MongoClient(process.env.MONGO_URL || 'mongodb://127.0.0.1:27017/tp_redis');
const products = mongo.db().collection('products');
const redis = createClient({ url: process.env.REDIS_URL || 'redis://127.0.0.1:6379' });
redis.on('error', err => console.error('Redis', err.message));

async function seed(req, res) {
  let data;
  try {
    const response = await fetch('https://dummyjson.com/products?limit=0', {
      signal: AbortSignal.timeout(20000)
    });
    if (!response.ok) throw new Error();
    data = await response.json();
    if (!Array.isArray(data.products) || data.products.length !== data.total ||
        !data.products.every(p => Number.isInteger(p.id))) throw new Error();
  } catch {
    return res.status(502).json({ error: 'Catalogue DummyJSON indisponible ou incomplet.' });
  }

  // Seuls les nouveaux identifiants entraînent une insertion.
  const operations = data.products.map(product => ({
    updateOne: {
      filter: { id: product.id },
      update: { $setOnInsert: product },
      upsert: true
    }
  }));
  const result = operations.length ? await products.bulkWrite(operations) : { upsertedCount: 0 };
  // Les anciennes pages expirent sans toucher aux autres clés Redis.
  if (result.upsertedCount) await redis.incr('tp:products:version');
  res.json({ inserted: result.upsertedCount, total: await products.countDocuments() });
}

app.post('/seed/products', seed);
app.get('/seed/products', seed);

function integer(value) {
  return typeof value === 'string' && /^\d+$/.test(value) ? Number(value) : NaN;
}

app.get('/products', async (req, res) => {
  const start = performance.now();
  const duration = () => Number((performance.now() - start).toFixed(3));
  res.set('Cache-Control', 'no-store');
  const limit = integer(req.query.limit ?? '10');
  const skip = integer(req.query.skip ?? '0');
  if (!(limit >= 1 && limit <= 2147483647 && skip >= 0 && skip <= 2147483647)) {
    return res.status(400).json({ error: 'Entiers attendus : limit > 0 et skip >= 0.', duration: duration() });
  }

  const version = await redis.get('tp:products:version') || '0';
  const key = 'tp:' + version + ':' + req.originalUrl;
  const cached = await redis.get(key);
  if (cached !== null) {
    return res.json({ ...JSON.parse(cached), cache: 'HIT', duration: duration() });
  }

  const page = await products.find({}, { projection: { _id: 0 } })
    .sort({ id: 1 }).skip(skip).limit(limit).toArray();
  const body = { products: page, limit, skip };
  await redis.set(key, JSON.stringify(body), { EX: 60 });
  res.json({ ...body, cache: 'MISS', duration: duration() });
});

app.use((err, req, res, next) => {
  console.error(err.message);
  res.status(500).json({ error: 'Erreur interne du serveur.' });
});

async function start() {
  await mongo.connect();
  await products.createIndex({ id: 1 }, { unique: true });
  await redis.connect();
  const port = Number(process.env.PORT || 3000);
  app.listen(port, () => console.log('API sur http://localhost:' + port));
}

start().catch(err => {
  console.error(err.message);
  process.exit(1);
});
