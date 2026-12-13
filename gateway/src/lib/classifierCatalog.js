export function computeRiskLevel(score, { medium, high }) {
  if (score >= high) return 'high';
  if (score >= medium) return 'medium';
  return 'low';
}

export function createClassifierCatalog({ db, logger, now = Date.now }) {
  let patterns = new Map();
  let cached;
  let expires = 0;
  let loading;

  async function refreshPatterns() {
    if (!db) return;
    try {
      const rows = await db.collection('scam_patterns').find({ isActive: true }, { projection: { code: 1 } }).toArray();
      patterns = new Map(rows.map(({ code, _id }) => [code, _id]));
    } catch {
      logger.warn('could not refresh classifier patterns');
    }
  }

  async function loadThresholds() {
    const mediumKey = 'risk.mediumThreshold';
    const highKey = 'risk.highThreshold';
    const rows = await db?.collection('settings').find({ _id: { $in: [mediumKey, highKey] } }).toArray() ?? [];
    const values = new Map(rows.map(({ _id, value }) => [_id, value]));
    if (!values.has(mediumKey) || !values.has(highKey)) logger.warn('using default risk thresholds for missing settings');
    cached = { medium: values.get(mediumKey) ?? 40, high: values.get(highKey) ?? 70 };
    expires = now() + 60_000;
    return cached;
  }

  const ready = refreshPatterns();
  const timer = setInterval(refreshPatterns, 60_000);
  timer.unref();
  return {
    ready,
    patternId: (code) => patterns.get(code),
    thresholds() {
      if (now() < expires) return Promise.resolve(cached);
      loading ??= loadThresholds().finally(() => { loading = undefined; });
      return loading;
    },
    async activeVersion() {
      const row = await db?.collection('model_versions').findOne({ isActive: true }, { projection: { version: 1 }, timeoutMS: 1000 });
      return row?.version ?? null;
    },
    close: () => clearInterval(timer),
  };
}
