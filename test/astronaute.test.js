/**
 * L'astronaute. Le rendu est pur (des pixels dans un tableau, sans canvas) :
 * on peut donc vérifier ici qu'il y a bien quelqu'un dans l'image, qu'il
 * bouge, qu'il tient dans le cadre, et que son humeur suit le décor.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { rendreImage, planche, humeurDe, HUMEURS, DEFAUT, TAILLE, IMAGES, astronauteMarkup } from '../web/astronaute.js';

const opaques = px => { let n = 0; for (let i = 3; i < px.length; i += 4) if (px[i] === 255) n++; return n; };

test('il y a un astronaute dans l’image, et il tient dans le cadre', () => {
  const px = rendreImage();
  const n = opaques(px);
  assert.ok(n > TAILLE * TAILLE * 0.25, `silhouette trop petite : ${n} pixels`);
  assert.ok(n < TAILLE * TAILLE * 0.7, `silhouette qui remplit tout : ${n} pixels`);
  // Rien de plein sur les bords : ni l'antenne coupée en haut, ni les bottes en bas.
  for (let x = 0; x < TAILLE; x++) {
    for (const y of [0, TAILLE - 1]) assert.notEqual(px[(y * TAILLE + x) * 4 + 3], 255, `bord touché en ${x},${y}`);
  }
});

test('c’est de la 3D : de face et de trois quarts, ce n’est pas la même image', () => {
  const face = rendreImage({ rotY: 0 }), tq = rendreImage({ rotY: 0.42 });
  let diff = 0;
  for (let i = 0; i < face.length; i += 4) if (face[i] !== tq[i] || face[i + 3] !== tq[i + 3]) diff++;
  assert.ok(diff > 200, `${diff} pixels changent seulement`);
});

test('la palette est celle d’une console : 32 niveaux par couleur', () => {
  const px = rendreImage({ rotY: 0.3 });
  for (let i = 0; i < px.length; i += 4) {
    if (px[i + 3] !== 255) continue;
    for (let q = 0; q < 3; q++) assert.equal(px[i + q] % 8, 0, `valeur hors palette : ${px[i + q]}`);
  }
});

test('la planche : douze images, et elles bougent', () => {
  const p = planche(DEFAUT);
  assert.equal(p.length, TAILLE * IMAGES * TAILLE * 4);
  const image = f => { const out = []; for (let y = 0; y < TAILLE; y++) for (let x = 0; x < TAILLE; x++) out.push(p[((y * TAILLE * IMAGES) + f * TAILLE + x) * 4]); return out.join(','); };
  const vues = new Set(Array.from({ length: IMAGES }, (_, f) => image(f)));
  assert.ok(vues.size >= IMAGES - 2, `seulement ${vues.size} images différentes`);
});

test('un signe d’humeur se voit, et la plupart des humeurs n’en portent pas', () => {
  const neutre = planche('neutre'), endormi = planche('endormi');
  let diff = 0;
  for (let i = 0; i < neutre.length; i += 4) if (neutre[i] !== endormi[i]) diff++;
  assert.ok(diff > 0, 'endormi ressemble au neutre');
  const avec = Object.values(HUMEURS).filter(h => h.signe).length;
  assert.ok(avec <= Object.keys(HUMEURS).length / 2, 'un compagnon couvert de pictogrammes devient un voyant');
});

test('le balisage est une seule balise sûre, même hors navigateur', () => {
  const m = astronauteMarkup('nimportequoi');
  assert.match(m, /^<span class="astro" role="img"/);
  assert.match(m, /data-humeur="neutre"/, 'une humeur inconnue retombe sur le neutre');
  assert.doesNotMatch(m, /<script/i);
});

test('l’humeur vient du décor, et le sans-note ne bascule pas en fatigué', () => {
  // readEnergy() rend 0.35 quand il n'y a pas de note du jour. Un seuil posé
  // au-dessus ferait bâiller le compagnon tous les matins avant qu'on ait noté.
  assert.equal(humeurDe('drift', 0.35), 'neutre');
  assert.equal(humeurDe('grain', 0.35), 'curieux');
  assert.equal(humeurDe('drift', 0.1), 'pensif');
  assert.equal(humeurDe('voidwell', 0.1), 'endormi');
  assert.equal(humeurDe('nimportequoi'), 'neutre');
});

test('toute humeur nommée par une scène existe vraiment', async () => {
  const { SCENE_IDS } = await import('../web/scenes.js');
  for (const s of SCENE_IDS) for (const e of [0.9, 0.05])
    assert.ok(HUMEURS[humeurDe(s, e)], `${s} @ ${e} → ${humeurDe(s, e)}`);
});

test('qui avait un chat retrouve l’astronaute', async () => {
  const { mkdtempSync } = await import('node:fs');
  const { tmpdir } = await import('node:os');
  const { join } = await import('node:path');
  process.env.BD_DB = join(mkdtempSync(join(tmpdir(), 'bd-astro-')), 'test.db');
  const { getSettings, setSettings, DEFAULT_SETTINGS, OWNER } = await import('../server/db.js');
  assert.equal(DEFAULT_SETTINGS.petSprite, 'astronaute');
  for (const ancien of ['chaton', 'cat']) {
    setSettings({ petSprite: ancien }, OWNER);
    assert.equal(getSettings(OWNER).petSprite, 'astronaute', ancien);
  }
  const { petMarkup } = await import('../web/pets.js');
  const { PETS } = await import('../web/pets.js');
  assert.ok(!PETS.cat && !PETS.chaton, 'plus aucun chat au sélecteur');
  assert.match(petMarkup({ petSprite: 'chaton' }), /class="astro"/);
  assert.match(petMarkup({ petSprite: 'cat' }), /class="astro"/);
});
