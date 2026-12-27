// export-samples.sh yardımcısı: stdin'deki mongoexport --jsonArray çıktısında gizli alanları "[gizli]" yapar.
//   node export-samples-mask.mjs <koleksiyon>  < export.json  > maskeli.json
const HIDDEN = '[gizli]';
const RULES = {
  users: (doc) => { if ('passwordHash' in doc) doc.passwordHash = HIDDEN; },
  // Gerçek SMS metni içerir, veri setinin lisansı belirsiz: metin, kaynağı ve özeti dosyaya yazılmaz.
  training_samples: (doc) => {
    for (const field of ['text', 'sourceUrl', 'textHash']) if (doc[field] != null) doc[field] = HIDDEN;
  },
  sessions: (doc) => { if ('refreshTokenHash' in doc) doc.refreshTokenHash = HIDDEN; },
  family_groups: (doc) => {
    for (const invite of doc.invites ?? []) if ('token' in invite) invite.token = HIDDEN;
  },
};

const name = process.argv[2];
let input = '';
for await (const chunk of process.stdin) input += chunk;
const docs = input.trim() ? JSON.parse(input) : [];
for (const doc of docs) RULES[name]?.(doc);
process.stdout.write(`${JSON.stringify(docs, null, 2)}\n`);
