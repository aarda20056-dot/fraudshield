import assert from 'node:assert/strict';
import { test } from 'node:test';
import { inspectUrl, undisguise } from '../src/modules/messages/linkRules.js';

const level = (url, options) => inspectUrl(url, options)?.level ?? null;
const check = (expected, urls) => {
  for (const url of urls) assert.equal(level(url), expected, url);
};

test('official and ordinary addresses pass', () => {
  check(null, [
    'https://www.turkiye.gov.tr', 'https://giris.turkiye.gov.tr/Giris/gir', 'https://www.ziraatbank.com.tr/tr',
    'https://sube.garantibbva.com.tr/giris', 'https://www.isbank.com.tr', 'https://www.ptt.gov.tr', 'https://gonderitakip.ptt.gov.tr/Track',
    'https://www.trendyol.com/sepet', 'https://ty.gl/abc', 'https://www.sahibinden.com/ilan/1', 'https://www.papara.com',
    'https://www.google.com', 'https://github.com/a/b', 'https://www.hurriyet.com.tr/ziraatbank-haberi', 'https://www.ziraat.example/bugday',
    'https://sahibindenarabalar.example', 'https://paparazzi.example', 'https://oakbank.example', 'https://vodafone.de',
    'https://www.işbank.com.tr', 'https://xn--80akhbyknj4f.xn--p1ai', 'https://user@a.example', 'https://ornek.example/a@b.com',
    'https://nesine.com', 'https://www.bilyoner.com',
  ]);
});

test('ordinary words that contain "bet" are not betting sites', () => {
  check(null, [
    'https://sohbet.example', 'https://muhabbet.example', 'https://www.rekabet.gov.tr', 'https://diyabet.example', 'https://nobet.example',
    'https://alphabet.example', 'https://alphabet2.example', 'https://tibet.example', 'https://abet.org', 'https://betul.example',
    'https://beton.example', 'https://elizabeth.example', 'https://ebebek.com', 'https://nobetci-eczane.example',
  ]);
});

test('imitations of known institutions are high risk', () => {
  check('high', [
    'http://ziraatbank-guvenlik.example/giris', 'http://ziraat-giris.example', 'http://ziraatbank.xyz', 'http://ptt-kargo.xyz/ode',
    'http://turkiye.gov.tr.odeme-iade.example/giris', 'http://www.garantibbva.com.tr.a.example', 'http://e-devlet-iade.example',
    'http://garant1bbva.example/giris', 'http://trendy0l.example', 'http://akbank.giris-onay.example', 'http://sahibinden-odeme.example',
  ]);
  assert.match(inspectUrl('http://ziraatbank-guvenlik.example').warning, /Ziraat Bankası adresini taklit ediyor/);
});

test('an institution name without a bait word is only medium', () => {
  check('medium', ['http://ziraatbankhaber.example', 'http://trendyol.co', 'http://akbank.blog.example']);
});

test('foreign letters that look Latin are high risk', () => {
  check('high', ['http://gаrantibbva.example/giris', 'http://xn--grantibbva-zqi.example', 'http://ornеk.example']);
});

test('betting sites are never presented as fine', () => {
  check('high', ['https://guidebook.mostbet.com/tr/', 'https://mostbet123.example', 'https://mostbet-giris.example', 'https://1xbet.example', 'https://mostbet.a.example']);
  check('medium', ['https://yenibet.example', 'https://yenibet77.example', 'https://super-casino.example', 'https://canlibahis.example']);
  assert.match(inspectUrl('https://guidebook.mostbet.com/tr/').warning, /Bahis veya kumar sitesi/);
});

test('hidden destinations', () => {
  assert.match(inspectUrl('http://garantibbva.com.tr@giris-onay.example/').warning, /giris-onay\.example/);
  check('high', ['http://garantibbva.com.tr@giris-onay.example/']);
  check('medium', ['http://192.0.2.10/banka/giris', 'http://3221225994/', 'http://[2001:db8::1]/', 'https://bit.ly/3abcXYZ', 'https://www.tinyurl.com/a']);
  assert.equal(level('https://a.example', { disguised: true }), 'medium');
  assert.equal(level('http://ziraatbank-giris.example', { disguised: true }), 'high');
  assert.equal(level('not a url'), null);
});

test('undisguise restores a broken address and leaves ordinary text alone', () => {
  assert.equal(undisguise('hxxps://a[.]example/x ve b(dot)example'), 'https://a.example/x ve b.example');
  for (const text of ['Tamam (.) dedi', 'Madde [1] ve (a)', 'liste[0].ad']) assert.equal(undisguise(text), text);
});
