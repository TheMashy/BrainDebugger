/**
 * « Rajoute une interface de note sur Machi Tool directement, à partir de la
 * soirée (23 h) [...] une petite fenêtre avec un slider de note d'aujourd'hui
 * [...] si des journées manquent, il les propose dans la foulée de jour en jour
 * en remontant dans le temps. » La route que la fenêtre appelle.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const DB = join(mkdtempSync(join(tmpdir(), 'bd-machitool-noter-')), 'test.db');
process.env.BD_DB = DB;

const { OWNER, getEntry } = await import('../server/db.js');
const { jourVecu } = await import('../server/api.js');
const P = await import('../server/passerelle.js');

async function serveur() {
  const port = 20000 + Math.floor(Math.random() * 20000);
  const p = spawn(process.execPath, ['server/index.js'], {
    cwd: fileURLToPath(new URL('..', import.meta.url)),
    env: { ...process.env, BD_DB: DB, PORT: String(port), HOST: '127.0.0.1', BD_PASSWORD: '', ANTHROPIC_API_KEY: '' },
    stdio: ['ignore', 'pipe', 'pipe']
  });
  let sortie = '';
  p.stdout.on('data', d => { sortie += d; });
  p.stderr.on('data', d => { sortie += d; });
  const base = `http://127.0.0.1:${port}`;
  for (let i = 0; i < 100; i++) {
    try { await fetch(base + '/healthz'); return { p, base }; } catch { /* pas encore */ }
    await new Promise(r => setTimeout(r, 100));
  }
  p.kill();
  throw new Error('serveur muet : ' + sortie.slice(-400));
}

const veille = (iso, n) => {
  const d = new Date(`${iso}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() - n);
  return d.toISOString().slice(0, 10);
};

test('POST /api/machitool/noter : la clé, une note de 0 à 10, et la liste à jour en retour', async () => {
  const cle = P.poserCle(OWNER);
  const { p, base } = await serveur();
  try {
    const poster = (corps, entetes = {}) => fetch(base + '/api/machitool/noter', {
      method: 'POST', headers: { 'content-type': 'application/json', ...entetes }, body: JSON.stringify(corps)
    });
    const auth = { authorization: 'Bearer ' + cle };
    assert.equal((await poster({ note: 7 })).status, 401, 'sans la clé, rien');
    assert.equal((await poster({ note: null }, auth)).status, 400, 'pas de zéro inventé');
    assert.equal((await poster({ note: '7' }, auth)).status, 400, 'un nombre, pas un texte');
    assert.equal((await poster({ note: 11 }, auth)).status, 400);
    assert.equal((await poster({ note: 5, jour: '2999-01-01' }, auth)).status, 400, 'jamais une journée à venir');

    // aujourd'hui (la journée vécue), puis hier : chacune écrite, et la liste suit
    const auj = jourVecu(OWNER);
    let r = await poster({ note: 7 }, auth);
    assert.equal(r.status, 200);
    let d = await r.json();
    assert.equal(d.ok, true);
    assert.match(d.texte, /notée 7\/10/);
    assert.equal(getEntry(auj, OWNER).note, 7);
    assert.equal(d.a_noter.aujourdhui, auj);
    assert.equal(d.a_noter.aujourdhui_notee, true);
    assert.ok(d.a_noter.jours.includes(veille(auj, 1)), 'hier attend encore');

    r = await poster({ note: 4, jour: veille(auj, 1) }, auth);
    d = await r.json();
    assert.equal(getEntry(veille(auj, 1), OWNER).note, 4);
    assert.ok(!d.a_noter.jours.includes(veille(auj, 1)), 'hier ne l’attend plus');
    assert.ok(d.a_noter.jours.includes(veille(auj, 2)), 'avant-hier, si');

    // le chemin « passerelle », le même
    r = await poster({ note: 6.5 }, auth);
    assert.equal(getEntry(auj, OWNER).note, 6.5);
    r = await fetch(base + '/api/passerelle/noter', {
      method: 'POST', headers: { 'content-type': 'application/json', ...auth }, body: JSON.stringify({ note: 8 })
    });
    assert.equal(r.status, 200);
    assert.equal(getEntry(auj, OWNER).note, 8);
  } finally {
    p.kill();
  }
});
