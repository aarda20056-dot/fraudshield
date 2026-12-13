// @fraudshield/db-models: ortak Mongoose modelleri (K4-04). Ayrıntı: README.md
//
//   const { connect, models, recordAnalysisStats, enums } = require('@fraudshield/db-models');
//   import { connect, models, recordAnalysisStats, enums } from '@fraudshield/db-models'; // ESM
'use strict';

const enums = require('./enums.js');
const { connect, disconnect, mongoose } = require('./src/connect.js');
const { schemas, messageDiscriminators, registerModels } = require('./src/models.js');
const subschemas = require('./src/subschemas.js');
const { recordAnalysisStats, createStatsRecorder, istanbulDay } = require('./src/stats.js');
const { deriveSenderFields } = require('./src/sender.js');

/** Varsayılan mongoose bağlantısına kayıtlı 24 model + 3 Message discriminator'ı. */
const models = registerModels();

module.exports = {
  connect,
  disconnect,
  mongoose,
  models,
  registerModels,
  schemas,
  messageDiscriminators,
  subschemas,
  enums,
  recordAnalysisStats,
  createStatsRecorder,
  istanbulDay,
  deriveSenderFields,
};
