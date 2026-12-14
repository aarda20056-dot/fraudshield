// @fraudshield/db-models/pipelines: stats ve kanıt pipeline üreticileri (K4-06). Ayrıntı: docs/nosql/aggregation.md
//
//   const { STATS } = require('@fraudshield/db-models/pipelines');
//   const { collection, build } = STATS['top-reported-numbers'];
//   const [body] = await db.collection(collection).aggregate(build({ weeks: 8, limit: 10 })).toArray();
//
// mongoose'a bağımlı değildir; mongosh betikleri de require ile alır.
'use strict';

const window = require('./window.js');
const stats = require('./stats.js');
const evidence = require('./evidence.js');

module.exports = { ...window, ...stats, ...evidence };
