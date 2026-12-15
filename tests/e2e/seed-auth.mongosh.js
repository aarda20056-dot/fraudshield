// The auth scenario needs one permission in its disposable CI database.
db.roles.updateOne(
  { name: 'user' },
  { $setOnInsert: { permissions: ['auth:read-profile'], createdAt: new Date() } },
  { upsert: true },
);
