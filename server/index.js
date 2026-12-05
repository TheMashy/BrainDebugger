import { PLATFORM } from './preflight.js';     // en premier : contrôle de version de Node
import { createServer } from 'node:http';
import { randomBytes, createHash } from 'node:crypto';
import { gzip, brotliCompress, constants as ZLIB } from 'node:zlib';
import { promisify } from 'node:util';
import { readFile, stat, readdir } from 'node:fs/promises';
import { join, extname, normalize, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { routes, streamMessage, retisser, ambiance, recalerSurBornes,
         reprendreLesNuits, reparerLesNotesDites, jourVecu, noterJournee,
         prechaufferMemoires } from './api.js';
import { attente, cleDeLaRequete, proprietaireDeLaCle, proprietaireDeLaCleBulle,
         synchroHonoree, aNoterPour } from './passerelle.js';
import * as BULLE from './bulle-claude.js';
import * as connecteur from './connecteur.js';
import { analyser, apercuDe } from './mesures.js';
import { oublierRythme } from './nuits.js';
import { dansLaZone, zoneDeRequete, ZONE_SERVEUR } from './temps.js';
import { DB_PATH, db, upsertUser, countUsers, OWNER, poserMesure, noterEnvoi, getSettings,
         poserActiviteJour, activiteJours, effacerMesures, apercu } from './db.js';
import { claimOwnerData } from './migrate.js';
import * as auth from './auth.js';
import * as discord from './discord.js';
import { commitDeploye, versionDuPaquet, DEMARRE_LE } from './version.js';
import { repondreJarvis, maintenantDans, raisonErreurApi } from './jarvis.js';
import * as memoireJarvis from './jarvis-memoire.js';
import { creerRegistre } from './taches.js';

import { poserRendezVous, lireAgenda, agendaEnTexte, jourDans, bilanDesJours, retirerRendezVous,
         modifierRendezVous } from './agenda.js';
import { clientDe } from './lecture.js';
import { record as noterDepense } from './usage.js';
import { zoneCourante } from './temps.js';

// Les tâches de fond de Jarvis, en mémoire : voir server/taches.js.
const TACHES = creerRegistre();

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');

// Ce qui tourne : commit déployé, version, heure de démarrage. Voir version.js,
// qui vit à part pour être vérifiable sans ouvrir de serveur.
const COMMIT = commitDeploye();
const VERSION_APP = await versionDuPaquet(ROOT);
const WEB = join(ROOT, 'web');

const PORT = Number(process.env.PORT ?? 4173);

// Sur un poste de travail on écoute sur 127.0.0.1 : rien ne sort de la machine.
// Dans un conteneur d'hébergeur, 127.0.0.1 est injoignable même par la sonde de
// santé de la plateforme — le service échoue au déploiement sans rien dire
// d'utile. On détecte donc la plateforme et on ouvre l'écoute par défaut ; c'est
// alors le mot de passe qui protège, et il devient obligatoire.
const HOST = process.env.HOST ?? (PLATFORM ? '0.0.0.0' : '127.0.0.1');

const LOCKED = auth.enabled() || discord.enabled();
if (!auth.isLoopback(HOST) && !LOCKED) {
  // Mot de passe prêt à coller : sans ça, on renvoie quelqu'un vers un
  // générateur, et il choisit « braindebugger » parce qu'il est pressé.
  const suggestion = randomBytes(12).toString('base64url');
  // Un seul write : l'hébergeur entrelace stdout et stderr, et un bloc écrit
  // ligne par ligne ressort illisible dans les logs.
  process.stderr.write([
    '',
    '  ════════════════════════════════════════════════════════════',
    '  REFUS DE DÉMARRER — AUCUN VERROU',
    '',
    PLATFORM
      ? `  Détecté : ${PLATFORM}. L'écoute est ouverte sur ${HOST}, donc ce`
      : `  HOST=${HOST}, donc ce`,
    '  serveur est joignable depuis internet. Aucun mot de passe n\'est défini.',
    '',
    '  Ce serveur expose un journal intime. Sans verrou, n\'importe qui',
    '  connaissant l\'URL peut le lire — il refuse donc de démarrer plutôt',
    '  que de se lancer en clair. Ce n\'est pas une panne.',
    '',
    '  À FAIRE : au choix, puis redéploie.',
    '',
    '      BD_PASSWORD=' + suggestion + '        (un seul journal, une personne)',
    '',
    '    ou, pour plusieurs personnes :',
    '',
    '      BD_DISCORD_CLIENT_ID=…',
    '      BD_DISCORD_CLIENT_SECRET=…',
    '',
    '  (mot de passe généré à l\'instant, à copier tel quel ou à remplacer)',
    '  ════════════════════════════════════════════════════════════',
    '', ''
  ].join('\n'));
  process.exit(1);
}

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.webmanifest': 'application/manifest+json'
};

/*
 * LES FICHIERS DU SITE, PRÉPARÉS UNE FOIS PAR VERSION.
 *
 * Chaque ouverture relisait les vingt-trois fichiers sur le disque et les
 * renvoyait bruts — 1,2 Mo, dont 551 Ko pour `app.js` seul — sans rien qui
 * permette au navigateur de dire « j'ai déjà celui-là ». Il les retéléchargeait
 * donc tous, à chaque ouverture, et c'était l'essentiel de la lenteur.
 *
 * Ici chaque fichier est lu, haché et compressé UNE fois, puis gardé tant que
 * sa taille et sa date ne bougent pas. Une modification sur le disque — un
 * déploiement, un fichier édité en local — change l'une ou l'autre, et la
 * version suivante est reconstruite à la première demande : rien ne peut
 * rester périmé en mémoire.
 *
 * L'ETag vient du CONTENU et non de la date : sur Railway chaque déploiement
 * réécrit les dates de tous les fichiers, et une étiquette tirée de la date
 * ferait retélécharger tout le site pour un seul fichier changé.
 *
 * On ne compresse que le texte : une image PNG l'est déjà, et la recompresser
 * coûterait du calcul pour un gain nul.
 */
const SERVIS = new Map();
const TEXTE = new Set(['.html', '.js', '.css', '.json', '.svg', '.webmanifest']);
const gzipA = promisify(gzip), brotliA = promisify(brotliCompress);
/* Une préparation en cours est partagée : vingt requêtes qui arrivent ensemble
   pour le même fichier n'en lancent qu'une. */
const EN_COURS = new Map();

/*
 * ET LA COMPRESSION NE BLOQUE PLUS LE SERVEUR.
 *
 * Elle était synchrone : au premier passage après un déploiement, les
 * vingt-trois fichiers se compressaient l'un après l'autre SUR LE FIL du
 * serveur — un tiers de seconde où plus rien ne répondait, ni les fichiers
 * suivants ni l'API. Mesuré : des modules à 900 ms et les deux premières
 * routes de « Ma carte » à une seconde. En asynchrone, zlib travaille sur ses
 * propres fils et le serveur continue de répondre ; et `prechauffer()` fait
 * tout ce travail au démarrage, avant que quiconque ouvre la page.
 */
async function fichierServi(file, s) {
  const vu = SERVIS.get(file);
  if (vu && vu.taille === s.size && vu.date === s.mtimeMs) return vu;
  const cle = `${file}|${s.size}|${s.mtimeMs}`;
  if (!EN_COURS.has(cle)) {
    EN_COURS.set(cle, (async () => {
      const brut = await readFile(file);
      const etag = `"${createHash('sha1').update(brut).digest('base64url').slice(0, 22)}"`;
      const texte = TEXTE.has(extname(file)) && brut.length > 1024;
      const [gz, br] = texte ? await Promise.all([
        gzipA(brut, { level: 9 }),
        // Brotli à 9 et pas à 11 : 11 coûte des secondes sur `app.js` pour
        // quelques pour cent de plus, payés à chaque déploiement.
        brotliA(brut, { params: { [ZLIB.BROTLI_PARAM_QUALITY]: 9 } })
      ]) : [null, null];
      const f = { taille: s.size, date: s.mtimeMs, etag, brut, gz, br };
      SERVIS.set(file, f);
      return f;
    })().finally(() => EN_COURS.delete(cle)));
  }
  return EN_COURS.get(cle);
}

/** Tout le site préparé d'avance, en arrière-plan, dès que le serveur écoute. */
async function prechaufferFichiers() {
  const t0 = Date.now();
  const noms = (await readdir(WEB, { recursive: true, withFileTypes: true }))
    .filter(d => d.isFile() && TEXTE.has(extname(d.name)))
    .map(d => join(d.parentPath ?? d.path, d.name));
  await Promise.all(noms.map(async f => { try { await fichierServi(f, await stat(f)); } catch { /* fichier parti */ } }));
  return { n: noms.length, ms: Date.now() - t0 };
}

function json(res, code, payload) {
  const body = JSON.stringify(payload);
  res.writeHead(code, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(body),
    'Cache-Control': 'no-store'
  });
  res.end(body);
}

function html(res, code, body, headers = {}) {
  res.writeHead(code, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store', ...headers });
  res.end(body);
}

async function readRaw(req, limit = 12 * 1024 * 1024) {
  const chunks = [];
  let size = 0;
  for await (const c of req) {
    size += c.length;
    if (size > limit) throw new Error('corps trop volumineux');   // PNG de compagnon en data URL
    chunks.push(c);
  }
  return Buffer.concat(chunks).toString('utf8');
}

async function readBody(req) {
  const raw = await readRaw(req);
  if (!raw) return {};
  try { return JSON.parse(raw); }
  catch { throw new Error('JSON invalide'); }
}

/** Qui écrit. Sans verrou, tout appartient au propriétaire de la machine. */
const currentUser = req => auth.sessionUser(req) ?? OWNER;

const clientIp = req =>
  (req.headers['x-forwarded-for'] ?? '').split(',')[0].trim() || req.socket.remoteAddress || 'unknown';
const isSecure = req => (req.headers['x-forwarded-proto'] ?? '').split(',')[0] === 'https';

const LOGIN_DISCORD = `<!doctype html>
<html lang="fr"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>BrainDebugger</title>
<style>
  :root { color-scheme: dark; }
  body { margin:0; min-height:100vh; display:grid; place-items:center; background:#0a0c0b; color:#e9efeb;
         font:15px/1.55 -apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif; }
  .box { width:min(360px,88vw); background:#121614; border:1px solid #19211c; border-radius:11px; padding:28px 26px; text-align:center; }
  h1 { margin:0 0 6px; font-size:16px; letter-spacing:-.01em; }
  p { margin:0 0 20px; font-size:13px; color:#93a099; }
  a.btn { display:flex; align-items:center; justify-content:center; gap:9px; text-decoration:none;
          padding:11px; border-radius:9px; background:#5865F2; color:#fff; font-weight:600; font-size:14px; }
  a.btn:hover { background:#4752c4; }
  svg { width:20px; height:20px; fill:currentColor; }
  .err { margin:14px 0 0; font-size:13px; color:#e0564a; min-height:1.2em; }
  .fine { margin:18px 0 0; font-size:11.5px; color:#5d6a63; line-height:1.5; }
</style></head><body>
<div class="box">
  <h1>BrainDebugger</h1>
  <p>Ton journal, derrière ton compte.</p>
  <a class="btn" href="/auth/discord">
    <svg viewBox="0 0 127 96"><path d="M107 8A105 105 0 0 0 81 0a73 73 0 0 0-3 7 97 97 0 0 0-29 0 72 72 0 0 0-4-7 105 105 0 0 0-26 8C2 34-1 58 1 82a106 106 0 0 0 32 16l7-11a69 69 0 0 1-11-5l3-2a75 75 0 0 0 64 0l3 2a68 68 0 0 1-11 5l7 11a106 106 0 0 0 32-16c3-28-2-52-20-74ZM42 67c-6 0-12-6-12-13s5-13 12-13 12 6 12 13-5 13-12 13Zm43 0c-6 0-12-6-12-13s5-13 12-13 12 6 12 13-5 13-12 13Z"/></svg>
    Se connecter avec Discord
  </a>
  <p class="err">__ERROR__</p>
  <p class="fine">On récupère ton identifiant, ton pseudo et ton avatar. Rien d'autre —
    ni ton adresse mail, ni tes serveurs. Ce que tu écris n'est visible que par toi.</p>
</div>
</body></html>`;

// Une seule fois par URI : la boucle de connexion passe ici a chaque essai, et
// une ligne par tentative noierait le reste des logs.
const announced = new Set();
function announceRedirect(uri) {
  if (announced.has(uri)) return;
  announced.add(uri);
  console.log(`  redirection OAuth envoyée à Discord : ${uri}\n` +
              '  Elle doit figurer AU CARACTÈRE PRÈS dans Developer Portal ›\n' +
              '  ton application › OAuth2 › Redirects.');
}

async function traiter(req, res) {
  const url = new URL(req.url, `http://${req.headers.host ?? 'localhost'}`);
  const key = `${req.method} ${url.pathname}`;

  /*
   * SONDE DE L'HÉBERGEUR : jamais derrière le verrou.
   *
   * ELLE DIT AUSSI CE QUI TOURNE, et c'est la seule façon de répondre à « est-ce
   * que le site est à jour ? » sans deviner. Un déploiement qui n'est pas parti,
   * un déploiement en échec, un cache de navigateur : les trois se ressemblent
   * depuis un écran, et aucune n'était vérifiable de l'extérieur.
   *
   * Le commit court et la date de démarrage suffisent — sept caractères se
   * comparent à l'œil avec la dernière ligne de `git log`. Rien d'autre ne sort
   * ici : la route est ouverte, et une sonde de santé n'a pas à décrire son
   * environnement.
   */
  if (url.pathname === '/healthz') {
    return json(res, 200, {
      ok: true,
      version: VERSION_APP,
      commit: COMMIT,
      // Depuis quand ce processus tourne : un redéploiement remet la pendule à
      // zéro, donc une date ancienne veut dire « rien n'est reparti ».
      demarre_le: DEMARRE_LE,
    });
  }

  /* ---------- le connecteur MCP : ce qu'un autre modele depose ici ----------
   *
   * DEVANT LE VERROU, POUR LA MEME RAISON QUE LA PASSERELLE : c'est un service
   * qui appelle, pas un navigateur. Il porte une cle creee dans Reglages, qui
   * n'ouvre que cette route, en ECRITURE SEULE, et qui n'est pas celle de la
   * passerelle -- la passerelle lit, le connecteur ecrit, et on doit pouvoir
   * fermer l'un sans eteindre l'autre.
   *
   * Le SDK MCP est une dependance OPTIONNELLE, comme celui d'Anthropic : sans
   * lui, la route dit quoi installer. Un site qui ne demarre plus parce qu'une
   * porte annexe manque serait une panne majeure pour une fonction accessoire.
   */
  if (connecteur.CHEMIN.test(url.pathname)) {
    const userId = connecteur.proprietaireDeLaCle(connecteur.cleDeLaRequete(req, url));
    if (!userId) {
      /*
       * SURTOUT PAS 401 — C'EST LE MOT QUI DÉCLENCHE L'OAUTH.
       *
       * Dans le contrat MCP, un 401 ne veut pas dire « ta clé est fausse », il
       * veut dire « va chercher de quoi t'authentifier ». Claude.ai l'a pris au
       * mot : il est parti en découverte OAuth, a tenté de s'inscrire tout seul
       * auprès d'un service qui n'existe pas, et a rendu « Impossible de
       * s'inscrire auprès du service de connexion ». Le message parlait
       * d'OAuth ; le vrai défaut était une clé qui n'était pas arrivée.
       *
       * 404 est à la fois plus juste et plus sûr : sans la bonne clé, cette
       * adresse n'existe pas. Aucun client n'en fait une invitation à
       * s'inscrire, et on ne dit pas non plus à un inconnu qu'il a trouvé une
       * porte — seulement qu'il n'y en a pas.
       */
      return json(res, 404, {
        jsonrpc: '2.0', id: null,
        error: { code: -32601, message: 'aucun connecteur à cette adresse',
                 data: { indice: 'L’adresse finit par ta clé : /mcp/TA-CLÉ. '
                               + 'Crée-la dans Réglages › Le connecteur.' } }
      });
    }
    try {
      const corps = req.method === 'POST' ? await readBody(req) : undefined;
      const fait = await connecteur.repondre(req, res, corps, userId, () => jourVecu(userId));
      if (fait) return;
      return json(res, 503, {
        jsonrpc: '2.0', id: null,
        error: { code: -32603, message: 'le connecteur n’est pas installé sur ce serveur',
                 data: { indice: 'npm install @modelcontextprotocol/sdk' } }
      });
    } catch (err) {
      console.error('[connecteur]', err);
      if (res.headersSent) return res.end();
      return json(res, 500, {
        jsonrpc: '2.0', id: null,
        error: { code: -32603, message: String(err.message ?? err).slice(0, 200) }
      });
    }
  }

  /* ---------- la passerelle vers une application locale ----------
   *
   * DEVANT LE VERROU, PARCE QU'ELLE N'A PAS DE NAVIGATEUR DERRIERE ELLE.
   *
   * Une application qui tourne sur la machine de quelqu'un vient demander ce
   * que le site a en attente : elle n'a pas de session, elle n'en aura jamais,
   * et lui en donner une reviendrait a lui confier une identite complete pour
   * allumer une lampe. Elle porte une CLE creee expres dans Reglages, qui
   * n'ouvre que cette route, en lecture, et qu'on peut retirer sans se
   * deconnecter de nulle part.
   *
   * Deux chemins pour une seule reponse : `machitool` est celui qu'appelle
   * l'application telle qu'elle est ecrite, `passerelle` est le nom du produit.
   * Refuser le premier ferait chercher longtemps pour rien.
   */
  if (req.method === 'GET'
      && (url.pathname === '/api/machitool/attente' || url.pathname === '/api/passerelle/attente')) {
    const userId = proprietaireDeLaCle(cleDeLaRequete(req, url));
    // Le message dit CE QU'IL FAUT FAIRE, pas juste que c'est refuse : sans la
    // phrase, un 401 sur une route qui existe ressemble a une route qui
    // n'existe pas, et on cherche du cote du chemin.
    if (!userId) return json(res, 401, {
      error: 'clé absente ou inconnue',
      indice: 'Crée-la dans Réglages › La passerelle, puis colle-la dans l’application.'
    });
    try {
      // la journée VÉCUE : à 1 h du matin, aujourd'hui est encore la veille
      return json(res, 200, attente(userId, { ambiance: ambiance(userId), aujourdhui: jourVecu(userId) }));
    } catch (err) {
      console.error('[passerelle]', err);
      return json(res, 500, { error: String(err.message ?? err).slice(0, 200) });
    }
  }

  /* ---------- ce qu'une application de suivi POUSSE ----------
   *
   * L'autre sens de la passerelle, et la meme cle : une application de suivi
   * (montre, telephone, balance) envoie ce qu'elle mesure, le site le range.
   * Elle non plus n'a pas de navigateur derriere elle, donc elle non plus ne
   * passe pas le verrou -- elle presente sa cle, exactement comme en lecture.
   *
   * TOUT ENVOI EST JOURNALISE, y compris ceux qu'on refuse. C'est la seule
   * facon de deboguer une integration sans terminal : sans le journal, une
   * application qui envoie et un site qui repond 200 ne disent nulle part ce
   * que le site a COMPRIS de ce qui est arrive.
   *
   * Un envoi refuse faute de cle n'est journalise nulle part : on ne sait pas
   * a QUI l'ecrire, et l'ecrire chez tout le monde donnerait a n'importe qui
   * le pouvoir de remplir le journal des autres.
   */
  if (req.method === 'POST'
      && (url.pathname === '/api/qs' || url.pathname === '/api/mesures'
          || url.pathname === '/api/machitool/mesures' || url.pathname === '/api/passerelle/mesures')) {
    const userId = proprietaireDeLaCle(cleDeLaRequete(req, url));
    if (!userId) return json(res, 401, {
      error: 'clé absente ou inconnue',
      indice: 'Crée-la dans Réglages › La passerelle, puis colle-la dans l’application.'
    });
    // La zone de la personne, pas celle du serveur : une mesure sans date
    // appartient a SA journee. Une montre qui synchronise a 00h30 rangerait
    // sinon sa nuit dans la journee d'avant ou d'apres selon l'hebergeur.
    const zone = zoneDeRequete(req);
    try {
      const charge = await readBody(req);
      const { gardees, laissees, vues } = dansLaZone(zone, () => analyser(charge, { zone }));
      for (const m of gardees) poserMesure({ ...m, userId });
      /*
       * UNE HEURE DE COUCHER QUI ARRIVE ICI RANGE SA NUIT, COMME AILLEURS.
       *
       * Elle etait enregistree, elle s'affichait, elle servait meme a calculer
       * la coupure -- et elle ne deplacait rien, parce que le recalage n'etait
       * branche que sur les deux chemins qui passent par le compagnon. La
       * regle du produit vaut quelle que soit la porte : `recalerSurBornes` est
       * la meme fonction que celle qu'appelle la phrase « je vais me coucher ».
       */
      dansLaZone(zone, () => recalerSurBornes(gardees, userId));
      const refus = laissees.length ? laissees.slice(0, 4).map(l => l.cle ? `${l.cle} : ${l.pourquoi}` : l.pourquoi).join(' · ') : null;
      noterEnvoi({ userId, source: gardees[0]?.source ?? null, statut: 200,
                   recues: gardees.length + laissees.length, gardees: gardees.length,
                   refus, apercu: apercuDe(vues) });
      // On rend le detail de ce qui a ete laisse : l'application qui envoie est
      // la seule qui puisse corriger, et elle ne lira jamais notre onglet.
      return json(res, 200, { gardees: gardees.length, laissees: laissees.length, detail: laissees.slice(0, 20) });
    } catch (err) {
      const pourquoi = String(err.message ?? err).slice(0, 200);
      noterEnvoi({ userId, statut: 400, refus: pourquoi });
      return json(res, 400, { error: pourquoi });
    }
  }

  /* ---------- le journal d'activité que Machi Tool POUSSE ----------
   *
   * Même passerelle, même clé, mais un contenu à la forme propre : le digest
   * d'une journée de travail — temps par application, bascules, plage de
   * réveil à coucher, trous. Ce n'est pas une série de mesures numériques, ça
   * ne passe donc pas par le tuyau `mesures` ; on le range tel quel, une ligne
   * par jour, réécrite à chaque envoi puisque la journée grossit.
   *
   * L'ENVELOPPE, JAMAIS LE CONTENU. Pas une phrase tapée n'arrive ici : Machi
   * Tool ne mesure que la fenêtre au premier plan, comme ActivityWatch.
   */
  if (req.method === 'POST'
      && (url.pathname === '/api/machitool/activite' || url.pathname === '/api/passerelle/activite')) {
    const userId = proprietaireDeLaCle(cleDeLaRequete(req, url));
    if (!userId) return json(res, 401, {
      error: 'clé absente ou inconnue',
      indice: 'Crée-la dans Réglages › La passerelle, puis colle-la dans l’application.'
    });
    try {
      const corps = await readBody(req);
      const zone = zoneDeRequete(req);
      const dateDefaut = dansLaZone(zone, () => new Date().toISOString().slice(0, 10));

      /*
       * UN JOUR OU TOUS. L'application peut pousser le digest du jour seul
       * (l'ancien envoi), ou l'historique entier d'un coup sous `{jours:[...]}`.
       * Le second remet a jour TOUT le quantified self en un appel : chaque
       * journee retrouve son lever, son coucher, son temps d'ecran, sans qu'il
       * faille ouvrir chaque jour un par un. Un seul chemin de traitement pour
       * les deux — ce qui vaut pour un digest vaut pour chacun de la liste.
       */
      const enVrac = Array.isArray(corps?.jours);
      const digests = enVrac ? corps.jours : [corps];

      // La date vient du digest ; à défaut, la journée de la personne, pas
      // celle du serveur — un envoi passé minuit appartient à SON jour.
      const rangerUnJour = (digest) => {
        const date = String(digest?.date ?? dateDefaut).slice(0, 10);
        if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return null;
        poserActiviteJour(userId, date, digest);

        /*
         * ET SES NOMBRES DEVIENNENT DES MESURES.
         *
         * Le digest etait range tel quel, et rien d'autre. Or il est plein de
         * chiffres QUOTIDIENS -- bascules, temps par contexte, nombre de pauses,
         * la plus longue -- qui ont exactement la forme d'une mesure : un nombre,
         * une cle, un jour. Les laisser dans une colonne de JSON, c'est les
         * rendre invisibles a tout le reste : pas de courbe, pas de mediane, pas
         * de lien avec la note du soir, rien dans le compte rendu.
         *
         * Ils passent donc par le MEME tuyau que la montre et la balance. Ce
         * n'est pas une exception pour Machi Tool : c'est le tuyau qui accepte
         * enfin ce qu'il savait deja lire.
         *
         * Le digest brut reste range a cote, entier : c'est lui que la console
         * relit, et c'est lui qu'on affiche quand on veut voir ce qui est
         * VRAIMENT arrive plutot que ce qu'on en a compris.
         */
        const { gardees: chiffres } = dansLaZone(zone,
          () => analyser({ ...digest, date }, { source: 'machitool', zone }));
        // Les mesures de ce digest sont un tout : celles de la version précédente
        // s'effacent d'abord, sinon un `poste_reveil` que le nouveau digest ne
        // porte plus resterait en base comme un lever fantôme.
        effacerMesures(userId, 'machitool', date);
        for (const m of chiffres) poserMesure({ ...m, userId });

        /*
         * ET LE COUCHER QU'IL PORTE RANGE LA NUIT.
         *
         * Le digest porte l'heure de coucher mesurée (poste). Comme n'importe
         * quelle borne, elle doit faire rejoindre à la soirée la journée qu'elle
         * terminait — sinon « couché 06:10 » s'affiche et les messages de 01:56
         * restent sur le lendemain. Le chemin des mesures (montre) recalait déjà ;
         * celui-ci l'oubliait. `recalerSurBornes` ne bouge que ce qui est borné.
         */
        recalerSurBornes(chiffres, userId);
        return { date, mesures: chiffres.length };
      };

      const rangés = [];
      for (const d of digests) {
        const r = rangerUnJour(d);
        if (r) rangés.push(r);
      }
      // Le digest est arrivé : si quelqu'un l'avait demandé depuis le site, la
      // demande est honorée et s'efface — sinon Machi Tool renverrait à chaque
      // relevé, indéfiniment. Et le rythme mémorisé de la personne s'oublie,
      // pour que la nuit qui vient d'arriver compte tout de suite.
      if (rangés.length) { synchroHonoree(userId); oublierRythme(userId); }
      if (!rangés.length) {
        noterEnvoi({ userId, source: 'machitool', statut: 400, refus: 'aucune date de digest lisible' });
        return json(res, 400, { error: 'aucune date de digest lisible' });
      }

      const mesures = rangés.reduce((s, r) => s + r.mesures, 0);
      noterEnvoi({ userId, source: 'machitool:activite', statut: 200,
                   recues: rangés.length, gardees: rangés.length,
                   apercu: rangés.map(r => r.date).slice(0, 8).join(', ') });
      return json(res, 200, { ok: true,
        // Rétro-compatible : le champ `date` reste celui du dernier jour rangé.
        date: rangés[rangés.length - 1].date,
        jours_recus: rangés.length, mesures,
        jours: activiteJours(userId).length });
    } catch (err) {
      const pourquoi = String(err.message ?? err).slice(0, 200);
      noterEnvoi({ userId, source: 'machitool:activite', statut: 400, refus: pourquoi });
      return json(res, 400, { error: pourquoi });
    }
  }

  /* ---------- ce que la console Quantified Self RELIT ----------
   *
   * L'autre sens : la même clé rend les digests déjà rangés, du plus récent au
   * plus ancien, pour que la console les consolide sans reparcourir un fichier.
   */
  if (req.method === 'GET'
      && (url.pathname === '/api/machitool/activite' || url.pathname === '/api/passerelle/activite')) {
    const userId = proprietaireDeLaCle(cleDeLaRequete(req, url));
    if (!userId) return json(res, 401, {
      error: 'clé absente ou inconnue',
      indice: 'Crée-la dans Réglages › La passerelle, puis colle-la dans l’application.'
    });
    return json(res, 200, { jours: activiteJours(userId) });
  }

  /* ---------- JARVIS, LE MAJORDOME DU PC ----------
   *
   * Le mode par défaut du mot d'éveil (orange) : un assistant de poste de
   * travail à la manière du JARVIS d'Iron Man — Sonnet, effort bas, sans
   * réflexion, pour répondre vite. Cette route ne range rien dans le journal :
   * c'est Machi Tool qui y verse chaque échange, s'il est coché, par
   * /api/machitool/journal juste en dessous. Sauf un message GRAVE,
   * qui ne reste jamais chez le majordome : il part au compagnon, avec tout ce
   * qui le protège, et la réponse dit `mode: 'psy'` pour que Machi Tool passe
   * en bleu. Voir server/jarvis.js.
   */
  if (req.method === 'POST'
      && (url.pathname === '/api/machitool/jarvis' || url.pathname === '/api/passerelle/jarvis')) {
    const userId = proprietaireDeLaCle(cleDeLaRequete(req, url));
    if (!userId) return json(res, 401, {
      error: 'clé absente ou inconnue',
      indice: 'Crée-la dans Réglages › La passerelle, puis colle-la dans l’application.'
    });
    /*
     * EN FLUX (`flux: true`, un Machi Tool récent) : une ligne JSON par
     * nouvelle -- `{"debut": …}`, sa première phrase dès qu'elle est écrite,
     * puis `{"fin": …}`, la réponse entière, telle qu'elle partait avant (ou
     * `{"erreur": …, "statut": …}`). Sans `flux`, rien ne change.
     */
    let flux = false;
    const ligne = o => {
      if (!flux) {
        flux = true;
        res.writeHead(200, { 'Content-Type': 'application/x-ndjson; charset=utf-8',
                             'Cache-Control': 'no-cache', 'X-Accel-Buffering': 'no' });
      }
      res.write(JSON.stringify(o) + '\n');
    };
    try {
      const corps = await readBody(req);
      const langue = corps?.langue === 'en' ? 'en' : 'fr';
      const enAvance = corps?.flux === true ? t => ligne({ debut: t }) : null;
      const r = await repondreJarvis({
        texte: corps?.texte, historique: corps?.historique, appellation: corps?.appellation,
        maintenant: maintenantDans(zoneCourante(), new Date(), langue), langue,
        transition: ['fin_psy', 'resume'].includes(corps?.transition) ? corps.transition : '', psy: corps?.psy,
        // SES MAINS SUR LE PC : Machi Tool dit ce qu'il sait faire (et si
        // l'écran est permis) ; il exécute, et renvoie la `suite` avec les
        // `resultats`. Rien n'est gardé ici entre deux tours — voir jarvis-outils.js.
        outils: corps?.outils === true, ecran: corps?.ecran === true,
        navigation: corps?.navigation === true, memoire: corps?.memoire === true,
        spotify: corps?.spotify === true, onglets: corps?.onglets === true,
        fenetreAgenda: corps?.fenetre_agenda === true,
        // Machi Tool lui-même : la guirlande, ses routines, ses réglages
        application: corps?.application === true,
        routines: typeof corps?.routines === 'string' ? corps.routines.slice(0, 3000) : '',
        // ses tâches de fond, et ce que Machi Tool sait des projets
        taches: corps?.taches === true,
        // ses nouveaux pouvoirs, cochés dans Machi Tool : les fichiers, Windows,
        // et les petites initiatives (que Machi Tool prend lui-même)
        fichiers: corps?.fichiers === true, windows: corps?.windows === true,
        initiatives: corps?.initiatives === true,
        // ses mises a jour : les annoncer, les lancer (Machi Tool demande « oui ? »)
        mise_a_jour: corps?.mise_a_jour === true,
        // Ctrl+Maj+Espace : la phrase est déjà au carnet, il y répond
        notee: corps?.notee === true,
        projets: typeof corps?.projets === 'string' ? corps.projets.slice(0, 4000) : '',
        souvenirs: Array.isArray(corps?.souvenirs) ? corps.souvenirs : [],
        onglets_ouverts: typeof corps?.onglets_ouverts === 'string' ? corps.onglets_ouverts : '',
        preferences: Array.isArray(corps?.preferences) ? corps.preferences : [],
        suite: Array.isArray(corps?.suite) ? corps.suite : null,
        resultats: Array.isArray(corps?.resultats) ? corps.resultats : null
      }, {
        client: () => clientDe(getSettings(userId)),
        versLeCompagnon: async texte => (await routes['POST /api/message'](
          { body: { text: texte, source: 'voix' }, userId, req })).reponse ?? '',
        noter: (u, model) => noterDepense(userId, model, u.input, u.output, u.cacheLu, u.cacheEcrit, 'jarvis'),
        carnet: texte => connecteur.poserNote({ texte, source: 'jarvis' }, userId, () => jourVecu(userId)),
        // L'AGENDA : les repères « agenda » de BrainDebugger, jamais les « psy ».
        agenda: {
          poser: e => poserRendezVous({ titre: e.titre, date: e.date, heure: e.heure, fin: e.fin }, userId).texte,
          // corriger, retirer : un repère « agenda » seulement (rendezVousDe), jamais un « psy »
          modifier: e => modifierRendezVous(e.id, Object.fromEntries(['titre', 'date', 'heure', 'fin']
            .filter(k => e[k] !== undefined).map(k => [k, e[k]])), userId).texte,
          supprimer: e => retirerRendezVous(e.id, userId).texte,
          lire: e => agendaEnTexte(lireAgenda({ depuis: e.depuis, jours: e.jours }, userId, jourDans(zoneCourante())))
        },
        // SES CONVERSATIONS PASSÉES : le fil récent avec chaque question, et
        // l'outil pour relire un jour (« on parlait de quoi ce matin ? »)
        // « note la journée 7 » : la note du jour (ou d'un jour passé), tout de suite
        journee: { noter: e => noterJournee({ note: e.note, jour: e.jour }, userId) },
        conversations: {
          lire: e => memoireJarvis.lireConversations(e, { userId, zone: zoneCourante(), langue,
                                                          jourDefaut: () => jourVecu(userId) }),
          recent: () => memoireJarvis.filRecent({ userId, zone: zoneCourante(), langue })
        },
        enAvance
      });
      if (flux) return res.end(JSON.stringify({ fin: r }) + '\n');
      return json(res, 200, r);
    } catch (err) {
      if (err.statut === 400 && !flux) return json(res, 400, { error: err.message });
      console.error('[jarvis]', String(err.message ?? err).slice(0, 200));
      const e = { error: String(err.message ?? err).slice(0, 200), raison: raisonErreurApi(err) };
      if (flux) return res.end(JSON.stringify({ erreur: e, statut: err.statut === 400 ? 400 : 502 }) + '\n');
      return json(res, 502, e);
    }
  }

  /* ---------- LES DISCUSSIONS DE JARVIS, DANS LE JOURNAL ----------
   *
   * « Fait en sorte que les discussions de Jarvis aillent aussi dans le
   * journal ! » Machi Tool verse ici chaque échange avec le majordome, une
   * fois dit (`{ dit, repondu }`), s'il est coché dans ses réglages. Par la
   * même porte que le connecteur (verserEchange) : les deux bulles portent
   * « Jarvis », et la journée compte comme écrite. Une route à part, et pas
   * une `transition` de /jarvis : un BrainDebugger plus ancien répond 404, et
   * rien ne part au modèle. Ce qui est parti au compagnon (le grave, le mode
   * psychologue) est déjà au journal : Machi Tool ne le reverse pas.
   */
  if (req.method === 'POST'
      && (url.pathname === '/api/machitool/journal' || url.pathname === '/api/passerelle/journal')) {
    const userId = proprietaireDeLaCle(cleDeLaRequete(req, url));
    if (!userId) return json(res, 401, {
      error: 'clé absente ou inconnue',
      indice: 'Crée-la dans Réglages › La passerelle, puis colle-la dans l’application.'
    });
    try {
      const corps = await readBody(req);
      const r = connecteur.verserEchange({ dit: corps?.dit, repondu: corps?.repondu, via: 'Jarvis' },
                                         userId, () => jourVecu(userId));
      if (r.erreur) return json(res, 400, { error: r.erreur });
      return json(res, 200, { ok: true, jour: r.jour });
    } catch (err) {
      return json(res, err.statut ?? 400, { error: String(err.message ?? err).slice(0, 200) });
    }
  }

  /* ---------- LA BULLE DE CLAUDE CODE ----------
   *
   * Les crochets d'une session Claude Code dans le cloud posent ici l'étape où
   * elle en est (POST, clé de la bulle : en-tête X-Machitool-Bulle) ; Machi
   * Tool vient la lire (GET, clé de la passerelle) pour la bulle du panneau
   * LED. Voir server/bulle-claude.js. Un BrainDebugger d'avant répond 404.
   */
  if ((req.method === 'GET' || req.method === 'POST') && url.pathname === '/api/machitool/claude') {
    if (req.method === 'POST') {
      const userId = proprietaireDeLaCleBulle(String(req.headers['x-machitool-bulle'] ?? '').trim());
      if (!userId) return json(res, 401, {
        error: 'clé de la bulle absente ou inconnue',
        indice: 'La page Panneau LED de Machi Tool la donne, pour la variable MACHITOOL_BULLE_CLE.'
      });
      try {
        const r = BULLE.poserEtape(userId, await readBody(req));
        if (r.erreur) return json(res, 400, { error: r.erreur });
        res.writeHead(204, { 'Cache-Control': 'no-store' });
        return res.end();
      } catch (err) {
        return json(res, 400, { error: String(err.message ?? err).slice(0, 200) });
      }
    }
    const userId = proprietaireDeLaCle(cleDeLaRequete(req, url));
    if (!userId) return json(res, 401, {
      error: 'clé absente ou inconnue',
      indice: 'Crée-la dans Réglages › La passerelle, puis colle-la dans l’application.'
    });
    return json(res, 200, { sessions: BULLE.lireEtapes(userId) });
  }

  /* ---------- UNE NOTE DICTÉE À JARVIS ----------
   *
   * « Il faut que Ctrl+Maj+Espace remplisse un système de notes, pour inscrire
   * on the fly des infos sur BrainDebugger. » Ce qui est dit après ce
   * raccourci n'est pas une demande à Jarvis : c'est une note, qui va AU
   * CARNET par la même porte que le connecteur (`poserNote`, source
   * « Jarvis »). Rien ne part au modèle. Un BrainDebugger d'avant répond 404.
   */
  if (req.method === 'POST'
      && (url.pathname === '/api/machitool/note' || url.pathname === '/api/passerelle/note')) {
    const userId = proprietaireDeLaCle(cleDeLaRequete(req, url));
    if (!userId) return json(res, 401, {
      error: 'clé absente ou inconnue',
      indice: 'Crée-la dans Réglages › La passerelle, puis colle-la dans l’application.'
    });
    try {
      const corps = await readBody(req);
      const r = connecteur.poserNote({ texte: corps?.texte, source: 'Jarvis' },
                                     userId, () => jourVecu(userId));
      if (r.erreur) return json(res, 400, { error: r.erreur });
      return json(res, 200, { ok: true, jour: r.note?.jour ?? null });
    } catch (err) {
      return json(res, err.statut ?? 400, { error: String(err.message ?? err).slice(0, 200) });
    }
  }

  /* ---------- NOTER UNE JOURNÉE DEPUIS MACHI TOOL ----------
   *
   * « Rajoute une interface de note sur Machi Tool directement, à partir de la
   * soirée (23 h) [...] une petite fenêtre avec un slider de note d'aujourd'hui
   * [...] si des journées manquent, il les propose dans la foulée de jour en
   * jour en remontant dans le temps. » La même écriture que l'échelle de
   * l'écran et que Jarvis (`noterJournee`) : de 0 à 10, un demi-point au plus
   * fin, jamais une journée à venir. Rien ne part au modèle. La réponse rend la
   * liste à jour (`a_noter`, celle du relevé) : la fenêtre enchaîne sur la
   * journée suivante sans attendre trois minutes. Un BrainDebugger d'avant
   * répond 404 : Machi Tool passe alors par Jarvis.
   */
  if (req.method === 'POST'
      && (url.pathname === '/api/machitool/noter' || url.pathname === '/api/passerelle/noter')) {
    const userId = proprietaireDeLaCle(cleDeLaRequete(req, url));
    if (!userId) return json(res, 401, {
      error: 'clé absente ou inconnue',
      indice: 'Crée-la dans Réglages › La passerelle, puis colle-la dans l’application.'
    });
    try {
      const corps = await readBody(req);
      // un nombre, et rien d'autre : `Number(null)` vaut 0, et un corps abîmé
      // poserait un zéro que personne n'a donné
      if (typeof corps?.note !== 'number') return json(res, 400, { error: 'Il faut une note de 0 à 10.' });
      const texte = noterJournee({ note: corps.note, jour: corps.jour }, userId);
      return json(res, 200, { ok: true, texte, a_noter: aNoterPour(userId, jourVecu(userId)) });
    } catch (err) {
      return json(res, err.statut ?? 400, { error: String(err.message ?? err).slice(0, 200) });
    }
  }

  /* ---------- LES TÂCHES DE FOND DE JARVIS ----------
   *
   * « Rechercher des choses sur le côté. » Machi Tool lance (POST) et vient
   * voir (GET ?id=…, ou la liste sans id) : la tâche tourne ici sans lui, en
   * mémoire, et rien n'entre dans le journal. Voir server/taches.js.
   */
  if ((req.method === 'GET' || req.method === 'POST')
      && (url.pathname === '/api/machitool/tache' || url.pathname === '/api/passerelle/tache')) {
    const userId = proprietaireDeLaCle(cleDeLaRequete(req, url));
    if (!userId) return json(res, 401, {
      error: 'clé absente ou inconnue',
      indice: 'Crée-la dans Réglages › La passerelle, puis colle-la dans l’application.'
    });
    try {
      if (req.method === 'POST') {
        const corps = await readBody(req);
        const langue = corps?.langue === 'en' ? 'en' : 'fr';
        const t = TACHES.lancer(userId, corps, {
          client: () => clientDe(getSettings(userId)),
          noter: (u, model) => noterDepense(userId, model, u.input, u.output, u.cacheLu, u.cacheEcrit, 'jarvis'),
          maintenant: maintenantDans(zoneCourante(), new Date(), langue)
        });
        return json(res, 202, t);
      }
      const id = url.searchParams.get('id');
      if (!id) return json(res, 200, { taches: TACHES.lister(userId) });
      const t = TACHES.lire(userId, id);
      return t ? json(res, 200, t) : json(res, 404, { error: 'tâche inconnue (le serveur a peut-être redémarré)' });
    } catch (err) {
      return json(res, err.statut ?? 400, { error: String(err.message ?? err).slice(0, 200) });
    }
  }

  /* ---------- L'AGENDA, POUR MACHI TOOL ----------
   *
   * Les repères « agenda » (jamais les « psy ») : la fenêtre Agenda de Machi
   * Tool les lit, avec la clé de la passerelle. `depuis` : son jour à lui ;
   * `jours` : combien. Poser passe aussi par ici (POST).
   */
  if ((req.method === 'GET' || req.method === 'POST')
      && (url.pathname === '/api/machitool/agenda' || url.pathname === '/api/passerelle/agenda')) {
    const userId = proprietaireDeLaCle(cleDeLaRequete(req, url));
    if (!userId) return json(res, 401, {
      error: 'clé absente ou inconnue',
      indice: 'Crée-la dans Réglages › La passerelle, puis colle-la dans l’application.'
    });
    try {
      if (req.method === 'POST') {
        const corps = await readBody(req);
        // retirer, corriger (un repère « agenda » seulement), ou poser
        if (corps?.supprimer) return json(res, 200, { ok: true, ...retirerRendezVous(corps.supprimer, userId) });
        if (corps?.id) {
          const champs = Object.fromEntries(['titre', 'date', 'heure', 'fin']
            .filter(k => k in corps).map(k => [k, corps[k]]));
          return json(res, 200, { ok: true, ...modifierRendezVous(corps.id, champs, userId) });
        }
        const r = poserRendezVous({ titre: corps?.titre, date: corps?.date, heure: corps?.heure, fin: corps?.fin }, userId);
        return json(res, 200, { ok: true, evenement: r.evenement, texte: r.texte });
      }
      const aujourdhui = jourDans(zoneCourante());
      const a = lireAgenda({ depuis: url.searchParams.get('depuis'), jours: url.searchParams.get('jours') || 14 },
                           userId, aujourdhui);
      // La fenêtre Agenda demande aussi le bilan des derniers jours : des chiffres
      // (nuits, note de la journée), jamais le texte du journal.
      if (url.searchParams.get('bilan')) {
        a.bilan = bilanDesJours(userId, aujourdhui, url.searchParams.get('bilan_jours') || 7);
      }
      return json(res, 200, a);
    } catch (err) {
      return json(res, 400, { error: String(err.message ?? err).slice(0, 200) });
    }
  }

  /* ---------- ce qu'on dit à JARVIS, et que Machi Tool apporte ----------
   *
   * « Jarvis, … » : Machi Tool a entendu le mot d'éveil, transcrit la phrase
   * SUR LE POSTE, et vu que ce n'était pas une commande locale (la lumière, un
   * minuteur, l'heure). Elle est donc pour le compagnon — le même, par le même
   * chemin que le chat écrit (`POST /api/message`) : même fil, même mémoire,
   * même veille, même section crise. Machi Tool lit ensuite la réponse à voix
   * haute.
   *
   * LA CLÉ ÉCRIT ET REÇOIT LA RÉPONSE, ET RIEN D'AUTRE. Elle ne lit pas le
   * journal : la seule chose qui revient, c'est ce que le compagnon vient de
   * répondre à la phrase qu'on lui a apportée.
   */
  if (req.method === 'POST'
      && (url.pathname === '/api/machitool/parler' || url.pathname === '/api/passerelle/parler')) {
    const userId = proprietaireDeLaCle(cleDeLaRequete(req, url));
    if (!userId) return json(res, 401, {
      error: 'clé absente ou inconnue',
      indice: 'Crée-la dans Réglages › La passerelle, puis colle-la dans l’application.'
    });
    try {
      const corps = await readBody(req);
      const texte = String(corps?.texte ?? corps?.text ?? '').trim().slice(0, 4000);
      if (!texte) return json(res, 400, { error: 'texte vide' });
      const out = await routes['POST /api/message']({ body: { text: texte, source: 'voix' }, userId, req });
      if (out?.error) return json(res, 400, { error: out.error });
      return json(res, 200, { texte: out.reponse ?? '', degrade: out.degraded ?? null,
                              refuse: out.refused ?? false });
    } catch (err) {
      console.error('[jarvis]', err);
      return json(res, 500, { error: String(err.message ?? err).slice(0, 200) });
    }
  }

  /* ---------- verrou ---------- */

  /* ---------- connexion Discord ---------- */

  if (discord.enabled()) {
    if (key === 'GET /login' || key === 'GET /auth/discord') {
      if (auth.sessionUser(req)) { res.writeHead(302, { Location: '/' }); return res.end(); }
      const { state, cookie } = discord.makeState(isSecure(req));
      // Discord refuse une redirection non déclarée par un mur muet
      // (« redirect_uri non valide ») affiché sur SON domaine : le serveur
      // n'apprend rien, et on cherche une différence entre deux chaînes dont
      // une seule est visible. On journalise donc celle qu'on envoie.
      announceRedirect(discord.redirectUri(req));
      res.writeHead(302, { Location: discord.authorizeUrl(req, state), 'Set-Cookie': cookie });
      return res.end();
    }

    if (key === 'GET /auth/discord/callback') {
      const code = url.searchParams.get('code');
      const state = url.searchParams.get('state');
      const fail = msg => html(res, 400,
        discord.enabled()
          ? LOGIN_DISCORD.replace('__ERROR__', msg)
          : auth.LOGIN_PAGE.replace('__ERROR__', msg),
        { 'Set-Cookie': discord.clearState() });

      if (url.searchParams.get('error')) return fail('Connexion annulée.');
      if (!code || !discord.checkState(req, state)) return fail('Lien de connexion expiré. Réessaie.');

      try {
        const profile = await discord.completeLogin(code, req);
        const isFirst = countUsers() === 0;
        upsertUser(profile);
        // Premiere connexion sur une instance qui contenait deja un journal :
        // ce journal est celui de la personne qui deploie.
        if (isFirst) {
          const n = claimOwnerData(db, profile.id);
          if (n) console.log(`  journal existant rattaché à ${profile.username} (${n} lignes)`);
        }
        res.writeHead(302, {
          Location: '/',
          'Set-Cookie': [auth.issueCookie(isSecure(req), profile.id), discord.clearState()]
        });
        return res.end();
      } catch (err) {
        console.error('[discord]', err);
        return fail(String(err.message ?? err).slice(0, 140));
      }
    }

    if (key === 'POST /logout' || key === 'GET /logout') {
      res.writeHead(302, { Location: '/login', 'Set-Cookie': auth.clearCookie() });
      return res.end();
    }

    if (!auth.sessionUser(req)) {
      if (url.pathname.startsWith('/api/')) return json(res, 401, { error: 'non authentifié' });
      return html(res, 200, LOGIN_DISCORD.replace('__ERROR__', ''));
    }
  } else if (auth.enabled()) {
    if (key === 'GET /login') {
      if (auth.isAuthed(req)) { res.writeHead(302, { Location: '/' }); return res.end(); }
      return html(res, 200, auth.LOGIN_PAGE.replace('__ERROR__', ''));
    }
    if (key === 'POST /login') {
      const raw = await readRaw(req, 4096);
      const password = new URLSearchParams(raw).get('password') ?? '';
      const r = auth.checkPassword(password, clientIp(req));
      if (r.ok) {
        res.writeHead(302, { Location: '/', 'Set-Cookie': auth.issueCookie(isSecure(req), OWNER) });
        return res.end();
      }
      const msg = r.waitMs
        ? `Trop de tentatives. Réessaie dans ${Math.ceil(r.waitMs / 60000)} min.`
        : 'Mot de passe incorrect.';
      return html(res, 401, auth.LOGIN_PAGE.replace('__ERROR__', msg));
    }
    if (key === 'POST /logout') {
      res.writeHead(302, { Location: '/login', 'Set-Cookie': auth.clearCookie() });
      return res.end();
    }
    if (!auth.isAuthed(req)) {
      if (url.pathname.startsWith('/api/')) return json(res, 401, { error: 'non authentifié' });
      res.writeHead(302, { Location: '/login' });
      return res.end();
    }
  }

  /* ---------- flux SSE ---------- */
  // Traite avant `routes` : ecrit lui-meme dans la reponse au lieu de rendre du JSON.
  /*
   * DEUX FLUX, LE MEME TUYAU. Le compagnon qui parle et la toile qui se tisse
   * sont deux choses qu'on REGARDE se faire : dans les deux cas, attendre en
   * silence la fin d'un appel de deux minutes serait perdre ce qui se passe
   * pendant.
   */
  if (key === 'POST /api/message/stream' || key === 'POST /api/lecture/retisser') {
    try {
      const body = await readBody(req);
      res.writeHead(200, {
        'Content-Type': 'text/event-stream; charset=utf-8',
        'Cache-Control': 'no-cache, no-transform',
        'Connection': 'keep-alive',
        'X-Accel-Buffering': 'no'
      });
      const send = (event, data) => res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
      if (key === 'POST /api/lecture/retisser') await retisser(body, send, currentUser(req));
      else await streamMessage(body, send, currentUser(req));
      res.end();
    } catch (err) {
      console.error('[stream]', err);
      if (!res.headersSent) json(res, 500, { error: String(err.message ?? err) });
      else { res.write(`event: error\ndata: ${JSON.stringify({ error: String(err.message ?? err) })}\n\n`); res.end(); }
    }
    return;
  }

  /* ---------- les miniatures du fil ----------
     Des octets, pas du JSON : traitées avant `routes`, comme le flux. Après
     la garde d'authentification, et lues au nom de la session -- une image
     d'un autre compte rend 404, pas 403, pour ne rien dire de son existence. */
  if (key === 'GET /api/apercu') {
    const a = apercu(url.searchParams.get('id'), currentUser(req));
    if (!a) return json(res, 404, { error: 'image introuvable' });
    res.writeHead(200, {
      'Content-Type': a.media,
      'X-Content-Type-Options': 'nosniff',
      // Une miniature ne change jamais : son identifiant suffit à la mettre en cache.
      'Cache-Control': 'private, max-age=31536000, immutable'
    });
    return res.end(Buffer.from(a.octets));
  }

  /* ---------- API ---------- */

  if (routes[key]) {
    try {
      const query = Object.fromEntries(url.searchParams);
      /* Le corps se lit sur tout ce qui n'est pas un GET. Il ne se lisait que
         sur POST : une route DELETE recevait donc un corps vide en silence, et
         son `body.cle` valait `undefined` — elle répondait « il faut dire
         lequel » à un appel qui le disait. */
      const body = req.method === 'GET' ? {} : await readBody(req);
      const out = await routes[key]({ query, body, req, userId: currentUser(req) });
      // Une route peut rendre du son (la voix Kokoro) : un Buffer et son type.
      if (out?.audio instanceof Buffer) {
        res.writeHead(200, { 'Content-Type': out.type ?? 'audio/wav', 'Content-Length': out.audio.length,
                             'Cache-Control': 'no-store' });
        return res.end(out.audio);
      }
      return json(res, out && out.error ? 400 : 200, out);
    } catch (err) {
      console.error(`[${key}]`, err);
      return json(res, 500, { error: String(err.message ?? err) });
    }
  }

  if (url.pathname.startsWith('/api/')) return json(res, 404, { error: 'route inconnue' });

  /* ---------- fichiers statiques ---------- */

  let rel = url.pathname === '/' ? '/index.html' : url.pathname;
  rel = normalize(rel).replace(/^(\.\.[/\\])+/, '');
  const file = join(WEB, rel);
  if (!file.startsWith(WEB)) { res.writeHead(403); return res.end('forbidden'); }

  try {
    const s = await stat(file);
    if (!s.isFile()) throw new Error('not a file');
    const f = await fichierServi(file, s);
    /*
     * `no-cache` RESTE, ET C'EST VOULU : il ne veut pas dire « ne garde rien »
     * mais « redemande avant de t'en resservir ». C'est ce qui fait qu'un
     * déploiement est vu à la seconde — voir le cache CSS cassé à la main
     * avant (#86). Ce qui manquait, c'était de quoi REDEMANDER : sans ETag, le
     * navigateur n'a rien à présenter, et revalider veut dire retélécharger.
     * Avec, la réponse est un 304 de quelques octets.
     */
    const entetes = {
      'Content-Type': MIME[extname(file)] ?? 'application/octet-stream',
      'Cache-Control': 'no-cache',
      'ETag': f.etag,
      'Vary': 'Accept-Encoding'
    };
    // Un navigateur peut présenter plusieurs étiquettes, séparées par des virgules.
    const presentees = String(req.headers['if-none-match'] ?? '').split(',').map(x => x.trim());
    if (presentees.includes(f.etag)) {
      res.writeHead(304, entetes);
      return res.end();
    }
    const accepte = String(req.headers['accept-encoding'] ?? '');
    const [corps, codage] = f.br && /\bbr\b/.test(accepte) ? [f.br, 'br']
      : f.gz && /\bgzip\b/.test(accepte) ? [f.gz, 'gzip'] : [f.brut, null];
    if (codage) entetes['Content-Encoding'] = codage;
    entetes['Content-Length'] = corps.length;
    res.writeHead(200, entetes);
    res.end(corps);
  } catch {
    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('404');
  }
}

/*
 * TOUTE la requete est traitee dans la zone annoncee par le navigateur.
 *
 * Une seule enveloppe, ici, plutot qu'un parametre `zone` a trainer dans la
 * trentaine d'endroits qui demandent « quel jour sommes-nous ? ». Un seul
 * oubli, la-bas, redonnerait silencieusement la veille a quelqu'un qui note a
 * minuit et demi -- et c'est le genre de bogue qu'on ne voit qu'en relisant sa
 * grille six mois plus tard.
 */
const server = createServer((req, res) => dansLaZone(zoneDeRequete(req), () => traiter(req, res)));

server.on('error', err => {
  // Sans ça, un port occupé ou interdit sort une stack Node brute, et sur un
  // hébergeur on ne voit qu'un conteneur mort sans raison.
  const why = {
    EADDRINUSE: `Le port ${PORT} est déjà utilisé.`,
    EACCES: `Interdiction d'écouter sur le port ${PORT} (ports < 1024 réservés).`,
    EADDRNOTAVAIL: `L'adresse ${HOST} n'existe pas sur cette machine.`
  }[err.code] ?? `${err.code ?? ''} ${err.message}`.trim();
  process.stderr.write([
    '',
    '  ════════════════════════════════════════════════════════════',
    '  IMPOSSIBLE D\'OUVRIR L\'ÉCOUTE',
    '',
    `  ${why}`,
    '',
    `  tentative : ${HOST}:${PORT}`,
    `  PORT      : ${process.env.PORT ? `fourni par l'environnement (${process.env.PORT})` : 'non défini, valeur par défaut 4173'}`,
    `  HOST      : ${process.env.HOST ? `défini à ${process.env.HOST}` : (PLATFORM ? `déduit de ${PLATFORM}` : 'non défini, valeur par défaut 127.0.0.1')}`,
    '  ════════════════════════════════════════════════════════════',
    '', ''
  ].join('\n'));
  process.exit(1);
});

/*
 * Les nuits que le recalage n'avait pas rangées à l'époque, rattrapées une
 * fois. Bornée, idempotente, annoncée — voir `reprendreLesNuits`.
 */
try {
  const bouges = reprendreLesNuits();
  if (bouges) console.log(`  ${bouges} message(s) de nuit rangés sur la journée qu'ils terminaient`);
} catch (e) {
  // Une reprise qui échoue ne doit pas empêcher le site de démarrer : elle
  // rattrape un retard, elle ne conditionne rien.
  console.log(`  reprise des nuits ignorée : ${e.message}`);
}

/*
 * Les notes dites relues à l'heure de la relecture, rendues à celle de leur
 * message. Idempotent, annoncé — voir `reparerLesNotesDites`.
 */
try {
  const remises = reparerLesNotesDites();
  if (remises) console.log(`  ${remises} note(s) dite(s) remise(s) à l'heure de leur message`);
} catch (e) {
  console.log(`  réparation des notes dites ignorée : ${e.message}`);
}

server.listen(PORT, HOST, () => {
  const local = auth.isLoopback(HOST);
  // Bannière volontairement bavarde : sur un hébergeur, c'est la seule fenêtre
  // qu'on a sur la configuration réellement appliquée.
  console.log(`
  BrainDebugger
  ─────────────────────────────────────────
  écoute      ${HOST}:${PORT}${local ? '  (local uniquement)' : ''}
  plateforme  ${PLATFORM ?? 'aucune détectée'}
  node        ${process.versions.node}
  version     ${VERSION_APP} · commit ${COMMIT}
  base        ${DB_PATH}
  verrou      ${discord.enabled() ? `Discord${discord.GUILD ? ` (serveur ${discord.GUILD})` : ''}` : auth.enabled() ? 'mot de passe' : 'aucun'}${discord.enabled() ? `
  redirection ${process.env.BD_PUBLIC_URL
      ? discord.redirectUri({ headers: {} })
      : 'déduite de la requête — définis BD_PUBLIC_URL pour la figer'}` : ''}
  clé Claude  ${process.env.ANTHROPIC_API_KEY ? 'fournie par l\'environnement' : 'aucune (mode hors-ligne)'}
  santé       /healthz
  ─────────────────────────────────────────
`);
  /*
   * LE PREMIER QUI OUVRE LA PAGE APRÈS UN DÉPLOIEMENT NE PAIE RIEN.
   *
   * Les fichiers se compressent, et les calculs mémoïsés des personnes vues
   * récemment (la série, les prises — un quart de seconde sur un gros
   * journal) se font maintenant, pendant que personne n'attend. Sans ça, la
   * première ouverture les payait tous, d'un coup, en file derrière les autres.
   */
  prechaufferFichiers()
    .then(r => console.log(`  préchauffé  ${r.n} fichiers en ${r.ms} ms`))
    .catch(e => console.log(`  préchauffage des fichiers ignoré : ${e.message}`));
  const t0 = Date.now();
  prechaufferMemoires()
    .then(n => console.log(`  préchauffé  ${n} journal${n > 1 ? 'aux' : ''} en ${Date.now() - t0} ms`))
    .catch(e => console.log(`  préchauffage des journaux ignoré : ${e.message}`));
  if (!local && !process.env.BD_DB) {
    console.warn('  ATTENTION : BD_DB non défini. La base vit dans le conteneur\n' +
                 '  et sera PERDUE au prochain déploiement. Monte un volume et\n' +
                 '  pointe BD_DB dessus (ex. /data/braindebugger.db).\n');
  }
});

/*
 * =====================================================================
 *  L'HÉBERGEUR DEMANDE L'ARRÊT, ET ON L'HONORE.
 *
 * Railway arrête un conteneur pour trois raisons parfaitement normales : un
 * nouveau déploiement prend la relève, la mise en veille se déclenche faute de
 * trafic, ou la machine est déplacée. Il envoie SIGTERM, attend, puis tue.
 *
 * Rien n'écoutait ce signal. Deux conséquences.
 *
 *   1. LES LOGS NE DISAIENT RIEN. « Stopping Container » puis « npm error
 *      signal SIGTERM » : c'est npm qui rapporte que son enfant a été
 *      terminé, pas une erreur du site — mais ça se lit comme un plantage, et
 *      ça a été rapporté comme tel. Une ligne à nous lève le doute.
 *
 *   2. LA BASE ÉTAIT COUPÉE EN PLEIN VOL. SQLite en mode WAL sur un volume
 *      monté : un processus tué au milieu d'une écriture laisse un journal à
 *      rejouer. Ça se répare au démarrage suivant dans le cas courant, mais
 *      c'est un risque qu'on prend pour rien alors qu'il suffit de fermer.
 *
 * On cesse d'accepter, on laisse les requêtes en cours finir, on ferme la base,
 * on sort en 0 — un arrêt demandé n'est pas un échec. Avec une limite de temps :
 * une requête qui traîne ne doit pas transformer un arrêt propre en SIGKILL,
 * qui nous ramènerait exactement au problème qu'on répare.
 * =====================================================================
 */
const DELAI_ARRET = 8000;
let arretEnCours = false;

function arreter(signal) {
  if (arretEnCours) return;
  arretEnCours = true;
  console.log(`\n  arrêt demandé (${signal}) — ce n'est pas une erreur.` +
              ` version ${VERSION_APP}, commit ${COMMIT}`);

  const finir = (comment) => {
    try { db.close(); } catch (e) { console.log(`  base non fermée : ${e.message}`); }
    console.log(`  arrêté proprement (${comment}).\n`);
    process.exit(0);
  };

  // La minuterie ne retient pas le processus en vie : si tout se ferme avant,
  // on sort tout de suite.
  const minuterie = setTimeout(() => finir('délai dépassé, requêtes en cours abandonnées'),
                               DELAI_ARRET);
  minuterie.unref?.();
  server.close(() => { clearTimeout(minuterie); finir('plus aucune requête en vol'); });
  // Les connexions gardées ouvertes (keep-alive) empêcheraient `close` de
  // rendre la main : Node sait les fermer depuis la 18.2.
  server.closeIdleConnections?.();
}

for (const sig of ['SIGTERM', 'SIGINT']) process.on(sig, () => arreter(sig));
