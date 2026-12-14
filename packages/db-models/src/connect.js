// Bağlantı yardımcısı (K4-04). İndeks ve koleksiyonların tek kaynağı db/init betikleridir;
// bu yüzden Mongoose'a hiçbir şey yaratmaması söylenir.
'use strict';

const mongoose = require('mongoose');

// Şema seçeneklerine ek olarak genel ayar: sonradan eklenen bir model de bir şey açmasın.
mongoose.set('autoIndex', false);
mongoose.set('autoCreate', false);
// Sorguda şemada olmayan alanla süzme hatası sessizce yutulmasın (Mongoose 9 varsayılanı da budur).
mongoose.set('strictQuery', true);

let listenersAttached = false;

/**
 * MongoDB'ye bağlanır. Bağlantı, kopma ve yeniden bağlanma olayları loglanır.
 * @param {string} uri ör. mongodb://gateway_rw:<parola>@mongo:27017/fraudshield?authSource=fraudshield
 * @param {object} [options]
 * @param {{info: Function, warn: Function, error: Function}} [options.logger] pino uyumlu; yoksa console
 * @param {string} [options.appName] Mongo loglarında görünen istemci adı
 * @param {object} [options.mongooseOptions] mongoose.connect'e ek seçenekler
 * @returns {Promise<mongoose.Connection>}
 */
async function connect(uri, { logger = console, appName = 'fraudshield', mongooseOptions = {} } = {}) {
  if (!uri) throw new TypeError('connect(uri): MongoDB bağlantı adresi gerekli');
  const conn = mongoose.connection;
  if (!listenersAttached) {
    listenersAttached = true;
    const where = () => `${conn.host ?? '?'}:${conn.port ?? '?'}/${conn.name ?? '?'}`;
    conn.on('connected', () => logger.info(`[db-models] MongoDB bağlandı: ${where()}`));
    conn.on('disconnected', () => logger.warn(`[db-models] MongoDB bağlantısı koptu: ${where()}`));
    conn.on('reconnected', () => logger.info(`[db-models] MongoDB yeniden bağlandı: ${where()}`));
    conn.on('error', (err) => logger.error(`[db-models] MongoDB hatası: ${err.message}`));
  }
  await mongoose.connect(uri, {
    appName,
    autoIndex: false,
    autoCreate: false,
    serverSelectionTimeoutMS: 5_000,
    ...mongooseOptions,
  });
  return conn;
}

/** Bağlantıyı kapatır (testler ve kapanış sinyali için). */
async function disconnect() {
  await mongoose.disconnect();
}

module.exports = { connect, disconnect, mongoose };
