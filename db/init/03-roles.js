/* global db, print */
// K4-11 (#47): servis kullanıcılarını en az yetkiye indirir (NoSQL 9: Yetkilendirme).
//
// Kaynak docs/nosql/data-model.md §4 sahiplik matrisi ve servislerin koddaki gerçek erişimleridir
// (docs/nosql/authz.md §2). Her servis kullanıcısı yalnız kendi özel rolüne sahiptir; yerleşik
// readWrite/read rolü kalmaz. Yedinci kullanıcı `admin` (kök, admin veritabanında) bu betiğin dışındadır;
// audit_logs'u yalnız o okur.
//
// Çalışma yolları:
//  - mongo imajının entrypoint'i, volume boşken 00-users.js → 01-collections.js → 02-indexes.js'ten
//    sonra bir kez çalıştırır (kök kullanıcıyla).
//  - Eski volume'da veriyi silmeden: bash db/apply-users.sh (00-users.js'ten sonra bunu da yükler).
//  - Node'dan require edilince (`db` yokken) yalnız tanımları dışa verir; packages/db-models'in
//    yetki testi (test/authz.mongo.test.js) aynı tanımları geçici bir veritabanında sınar.
// Betik tekrar çalıştırılabilir: rol varsa updateRole, görünüm varsa collMod, kullanıcıda fazla rol
// varsa revokeRolesFromUser, eksikse grantRolesToUser.
// Tüm tanımlar bir blok içindedir: apply-users.sh bu dosyayı 00-users.js ile aynı mongosh oturumunda
// load() eder; üst düzey const'lar (DB_NAME gibi) iki dosyada çakışmasın.

{
  const DB_NAME = 'fraudshield';

  const F = ['find'];
  const FI = ['find', 'insert'];
  const FIU = ['find', 'insert', 'update'];
  const FIUR = ['find', 'insert', 'update', 'remove'];

  // Analist kullanıcısının users yerine okuduğu görünüm: e-posta maskeli; ad, parola özeti ve
  // cihaz/oturum bilgisi yok (KVKK, data-model.md §7).
  const MASKED_USERS_VIEW = {
    name: 'v_users_masked',
    viewOn: 'users',
    pipeline: [
      {
        $project: {
          _id: 1,
          role: 1,
          createdAt: 1,
          lastLoginAt: 1,
          preferences: 1,
          emailMasked: {
            $concat: [
              { $substrCP: ['$email', 0, 1] },
              '***@',
              { $arrayElemAt: [{ $split: ['$email', '@'] }, 1] },
            ],
          },
        },
      },
    ],
  };

  // Rol adı → { koleksiyon: eylemler }. Eylemler: find (aggregate, count, distinct, $lookup dahil),
  // insert, update, remove; createIndex yalnız açılışta createIndexes çağıran iki serviste.
  const ROLE_PRIVILEGES = {
    // gateway modülleri (auth, messages, complaints, family, notifications, stats, education, admin).
    fs_gateway: {
      users: FIU,
      roles: F,
      family_groups: FIU,
      devices: FIU,
      sessions: FIUR, // POST /auth/logout ve yenileme: deleteOne
      messages: ['find', 'insert', 'remove'], // analiz kaydı geri alınırken deleteOne (analysis.js)
      analysis_results: FIU,
      scam_categories: F,
      scam_patterns: F,
      reported_numbers: FIU, // ihbarda upsert
      blacklisted_domains: F, // stats $lookup
      complaints: FIU,
      notifications: F, // readAt dahil yazma notification servisinde; gateway dahili uca iletir
      user_feedback: FIU,
      model_versions: F,
      daily_stats: FIU, // recordAnalysisStats(): $inc upsert
      risk_events: FI, // time-series: yalnız insert ve okuma
      audit_logs: ['insert'], // yalnız ekleme; okuma admin'de
      education_contents: F,
      settings: FIU, // PUT /admin/settings ve eşik kilidi (upsert)
    },
    fs_link_check: {
      link_checks: FIU, // bulkWrite upsert; süresi geçen kaydı TTL siler (sunucu)
      blacklisted_domains: FIU, // Safe Browsing eşleşmesinde upsert
    },
    fs_notification: {
      notifications: ['find', 'insert', 'update', 'createIndex'], // readAt ve yeniden deneme dahil
      notification_templates: F,
      family_groups: F,
      users: F,
    },
    fs_complaint_soap: {
      institution_complaints: ['find', 'insert', 'update', 'createIndex'],
    },
    fs_ml_service: {
      training_samples: FIUR, // aktarım yeniden koşunca eski örnekler silinebilir (K1-09)
      model_versions: FIU,
      user_feedback: ['find', 'update'], // yalnız usedInModelVersion
      scam_patterns: F,
    },
    fs_analyst: {
      daily_stats: F,
      risk_events: F,
      analysis_results: F,
      scam_categories: F,
      reported_numbers: F,
      blacklisted_domains: F,
      model_versions: F,
      [MASKED_USERS_VIEW.name]: F,
    },
  };

  // DB kullanıcısı → tek özel rolü (00-users.js kullanıcıları açar, rolü bu betik verir).
  const USER_ROLES = {
    gateway_rw: 'fs_gateway',
    link_check_rw: 'fs_link_check',
    notification_rw: 'fs_notification',
    complaint_soap_rw: 'fs_complaint_soap',
    ml_service: 'fs_ml_service',
    analyst_ro: 'fs_analyst',
  };

  /** createRole/updateRole için ayrıcalık listesi (dbName: testlerde geçici veritabanı). */
  const buildRoles = (dbName) => Object.entries(ROLE_PRIVILEGES).map(([role, collections]) => ({
    role,
    privileges: Object.entries(collections).map(([collection, actions]) => ({
      resource: { db: dbName, collection },
      actions,
    })),
    roles: [],
  }));

  const apply = (target) => {
    const report = [];

    for (const r of buildRoles(DB_NAME)) {
      if (target.getRole(r.role)) {
        target.updateRole(r.role, { privileges: r.privileges, roles: r.roles });
        report.push(`rol güncellendi   ${r.role}`);
      } else {
        target.createRole(r);
        report.push(`rol oluşturuldu   ${r.role}`);
      }
    }

    const view = MASKED_USERS_VIEW;
    if (target.getCollectionInfos({ name: view.name }).length > 0) {
      target.runCommand({ collMod: view.name, viewOn: view.viewOn, pipeline: view.pipeline });
      report.push(`görünüm güncellendi ${view.name}`);
    } else {
      target.createView(view.name, view.viewOn, view.pipeline);
      report.push(`görünüm oluşturuldu ${view.name}`);
    }

    for (const [user, role] of Object.entries(USER_ROLES)) {
      const existing = target.getUser(user);
      if (!existing) throw new Error(`kullanıcı yok: ${user} (önce 00-users.js)`);
      const extra = existing.roles.filter((r) => !(r.role === role && r.db === DB_NAME));
      if (extra.length > 0) target.revokeRolesFromUser(user, extra.map((r) => ({ role: r.role, db: r.db })));
      if (extra.length === existing.roles.length) target.grantRolesToUser(user, [{ role, db: DB_NAME }]);
      const removed = extra.map((r) => `${r.role}@${r.db}`).join(', ') || '-';
      report.push(`${user.padEnd(18)} → ${role}@${DB_NAME} (kaldırılan: ${removed})`);
    }

    print(`# 03-roles.js → ${DB_NAME}`);
    print(report.join('\n'));
  };

  // mongosh'ta (entrypoint, --file, load) `db` vardır: roller uygulanır. Node'dan require edilince yalnız
  // tanımlar dışa verilir (01-collections.js ile aynı kalıp; tek kaynak bu dosyadır).
  if (typeof db === 'undefined') {
    module.exports = { DB_NAME, ROLE_PRIVILEGES, USER_ROLES, MASKED_USERS_VIEW, buildRoles };
  } else {
    apply(db.getSiblingDB(DB_NAME));
  }
}
