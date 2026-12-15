// K4-09: audit_logs'u admin DB kullanıcısıyla okur (koleksiyonun REST ucu yoktur).
//   mongosh <admin URI> --file db/evidence/audit-logs.mongosh.js
/* global db, print, printjson */
'use strict';

const target = db.getSiblingDB('fraudshield');
print(`# audit_logs · bağlantı kullanıcısı: ${JSON.stringify(db.runCommand({ connectionStatus: 1 }).authInfo.authenticatedUsers)}`);
print('\n## admin yazma işlemlerinin son 5 kaydı');
print("db.audit_logs.find({action: /^admin\\./}, {_id: 0, ip: 0}).sort({at: -1}).limit(5)");
printjson(target.audit_logs.find({ action: /^admin\./ }, { _id: 0, ip: 0 }).sort({ at: -1, _id: -1 }).limit(5).toArray());
print('\n## eylem başına sayı');
printjson(target.audit_logs.aggregate([{ $group: { _id: '$action', count: { $sum: 1 } } }, { $sort: { _id: 1 } }]).toArray());
