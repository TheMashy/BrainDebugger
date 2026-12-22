import { PETS, petMarkup } from './pets.js';
import { Ambiance } from './ambiance.js';
import { disposer } from './carte.js';
import { versGraphe, dessinerRelations, noeudAu, journeeAu, cadrer, recadrer,
         vueNeutre, zoomer, poidsDuNoeud, ilotDesNoeuds, siensDe, contour,
         NOM_GENRE, TEINTE_GENRE, echelle } from './relations.js';
import { toPNG, PetTalk } from './pet.js';
import { VOICES, Blip } from './blips.js';
import { deltaColor, noteColor, noteScaleRGB, noteScaleColor, lineChart, dailyChart, bandMarkup, SATURATION, CADRE } from './charts.js';
import { poserLesNuits, graduations, enHeures, enHHMM, medianeHoraire, mediane, dureeDeLaNuit } from './nuits-axe.js';
import { bandeLiee, bandeCouches, COUCHES, symbole, joursDe } from './bande.js';
import { Parole, classerVoix, voixParDefaut } from './parole.js';
import { icone, iconeDe, themeDe, teinteDe, NOMS, ICONES, TEINTES_DECLAREES } from './reperes.js';
import { proposerLechelle, DU_COMPAGNON } from './ressenti.js';
import { FREQ, MAX_S, wavDe, reechantillonner, recoller, inserer } from './dictee.js';
/* Les nombres s'écrivent pareil partout — voir `web/formats.js`, qui dit
   pourquoi c'est un fichier et pas quatre lignes ici. */
import { virgule, fmtNb, dollars, fmtTok } from './formats.js';
import { ico, ICO_VUE, ICO_ARCHETYPE, ICO_FAMILLE } from './icones.js';
import { friseMarkup as friseSVG } from './frise.js';
import { calMarkup, calClic, moisDe } from './calendrier.js';

/* ============================= socle ============================= */

const $ = s => document.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

const MONTHS_FR = ['Jan','Fév','Mar','Avr','Mai','Juin','Juil','Août','Sep','Oct','Nov','Déc'];
const fmtDay = d => {
  const [y, m, dd] = d.split('-');
  return `${Number(dd)} ${MONTHS_FR[Number(m) - 1].toLowerCase()} ${y}`;
};
const fmtTime = ts => new Date(ts).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
const joursEntre = (a, b) => Math.round(
  (Date.parse(b + 'T00:00:00Z') - Date.parse(a + 'T00:00:00Z')) / 86400000) + 1;
const dayShift = (d, n) => {
  const [y, m, dd] = d.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, dd) + n * 86400000).toISOString().slice(0, 10);
};

/*
 * LE FUSEAU DE CETTE MACHINE, SUR CHAQUE REQUETE.
 *
 * Le serveur ne peut pas le deviner : heberge, il tourne en UTC, et « quel
 * jour sommes-nous ? » y repond faux de deux heures pour quelqu'un a Paris --
 * donc faux d'une JOURNEE entiere pour qui note apres minuit. Le navigateur,
 * lui, le sait de source sure. Il le dit a chaque fois plutot qu'une fois pour
 * toutes : on voyage, on change d'heure deux fois par an, et un fuseau
 * enregistre une fois est un fuseau qui finit par mentir.
 */
const FUSEAU = (() => {
  try { return Intl.DateTimeFormat().resolvedOptions().timeZone || ''; } catch { return ''; }
})();

const enTetes = (json = false) => ({
  ...(json ? { 'Content-Type': 'application/json' } : {}),
  ...(FUSEAU ? { 'X-Fuseau': FUSEAU } : {})
});

/** @param {string} [methode] pour les rares routes qui ne sont pas un POST —
    retirer un suivi en est une, et c'est la seule suppression franche du
    produit (voir `retirerSuivi` côté serveur). */
async function api(path, body, methode = 'POST') {
  if (body !== undefined) FONCT = FONCT_AN = NUITS = PRISES = null;   // une note, une mesure, une synchro : la carte des fonctionnements est à refaire
  const res = await fetch(path, body
    ? { method: methode, headers: enTetes(true), body: JSON.stringify(body) }
    : { headers: enTetes() });
  // session expirée ou déconnexion : on repasse par le verrou au lieu
  // d'empiler des erreurs dans la console
  if (res.status === 401) { location.href = '/login'; throw new Error('session expirée'); }
  /*
   * UNE PAGE D'ERREUR N'EST PAS DU JSON, ET « Unexpected token '<' » NE DIT PAS
   * LAQUELLE.
   *
   * Un 502 de l'hébergeur pendant un redéploiement, un 500, une passerelle qui
   * coupe : la réponse est du HTML. `res.json()` lève alors une erreur de
   * SYNTAXE, et l'appelant reçoit ça à la place de la seule chose utile — le
   * code HTTP. On lit donc le texte, et on dit ce qui s'est passé.
   */
  const texte = await res.text();
  let j;
  try { j = JSON.parse(texte); }
  catch {
    throw new Error(res.ok
      ? `réponse illisible de ${path}`
      : `le serveur a répondu ${res.status} sur ${path}`);
  }
  if (j.error) throw new Error(j.error);
  return j;
}

let S = null;              // /api/state
let view = 'tonight';

/**
 * @param {string} msg
 * @param {{duree?: number}} [opts]  combien de temps il reste. Voir ci-dessous.
 *
 * DEUX SECONDES SUFFISENT POUR « Clé copiée », PAS POUR UNE PANNE.
 *
 * Un message d'erreur doit se lire ET se retenir : il nomme un réglage à
 * changer. À 2,2 s, on voit qu'il s'est passé quelque chose et on a déjà perdu
 * ce que c'était — il ne reste qu'à refaire le geste pour le relire.
 */
function toast(msg, { duree = 2200 } = {}) {
  const el = $('#toast');
  el.textContent = msg;
  el.classList.add('on');
  clearTimeout(el._t);
  el._t = setTimeout(() => el.classList.remove('on'), duree);
}

/* --------- infobulle globale (data-tip) --------- */
document.addEventListener('mouseover', e => {
  const t = e.target.closest('[data-tip]');
  const tip = $('#tip');
  if (!t) return;
  tip.textContent = t.dataset.tip;
  tip.classList.add('on');
  const move = ev => {
    const r = tip.getBoundingClientRect();
    tip.style.left = Math.min(ev.clientX + 13, innerWidth - r.width - 8) + 'px';
    tip.style.top = Math.max(ev.clientY - r.height - 11, 8) + 'px';
  };
  move(e);
  t._m = move;
  t.addEventListener('mousemove', move);
  t.addEventListener('mouseleave', () => {
    tip.classList.remove('on');
    t.removeEventListener('mousemove', move);
  }, { once: true });
});

/** La voix du compagnon : un blip par syllabe (web/blips.js), pas de synthèse vocale. */
// Les blips suivent la frappe lettre par lettre ; en voix parlée, c'est
// `Parole` qui lit le flux, et les blips se taisent.
const voixParlee = () => S.settings?.blipEnabled && (
  S.settings?.voixMode === 'kokoro' || (S.settings?.voixMode === 'parole' && Parole.disponible()));
const speakChar = c => { if (!voixParlee()) Blip.tick(c, S.settings); };

/**
 * La jauge de jetons. Un point coloré, rien de plus tant qu'on ne clique pas :
 * un compteur permanent transformerait chaque phrase en dépense, ce qui est la
 * dernière chose à avoir en tête quand on vient écrire un mauvais soir.
 */
function syncGauge() {
  const btn = $('#gauge');
  if (!btn) return;
  const u = S.usage;
  if (!u) { btn.hidden = true; return; }
  btn.hidden = false;
  btn.dataset.level = u.level;
  btn.innerHTML = `<span class="dot"></span>${
    S.user?.avatar ? `<img src="${esc(S.user.avatar)}" alt="">`
                   : `<span class="who">${esc(S.user?.username ?? 'toi')}</span>`}`;
  btn.setAttribute('aria-label', `Jetons : ${u.level}`);
}


function drawGaugePanel() {
  const el = $('#gaugePanel'), u = S.usage;
  if (!el || !u) return;
  const pct = u.illimitee ? 100 : Math.min(100, Math.round(u.used / u.allowance * 100));
  el.innerHTML = `
    <div class="head">
      ${S.user?.avatar ? `<img src="${esc(S.user.avatar)}" alt="">` : ''}
      <div>
        <b>${esc(S.user?.username ?? 'Toi')}</b>
        <span>connecté${S.user?.id && S.user.id !== 'local' ? ' avec Discord' : ''}</span>
      </div>
      <form method="post" action="/logout" style="margin-left:auto"><button class="btn" type="submit">${ico('partir')}Déconnexion</button></form>
    </div>

    ${/* Sans enveloppe, la barre n'a plus rien à mesurer : elle deviendrait un
          décor qui bouge sans rien vouloir dire. Reste ce qui se compte encore
          — ce qui a été consommé — parce que le comptage, lui, ne s'arrête pas. */''}
    ${u.illimitee ? `
      <p class="nums"><b>${fmtTok(u.used)}</b> jetons ce mois-ci · <span class="sansenv">sans enveloppe</span></p>
      <p class="sub" style="margin:0 0 12px">
        ${u.calls} échange${u.calls > 1 ? 's' : ''} depuis le début du mois. Le plafond est retiré
        dans Réglages ; le compte, lui, continue.
      </p>` : `
      <div class="bar" data-level="${u.level}"><i style="width:${pct}%"></i></div>
      <p class="nums">
        <b>${fmtTok(u.remaining)}</b> jetons restants sur ${fmtTok(u.allowance)} ce mois-ci
      </p>
      <p class="sub" style="margin:0 0 12px">
        Remise à zéro le ${fmtDay(u.resetsOn)}. ${u.calls} échange${u.calls > 1 ? 's' : ''} depuis le début du mois.
      </p>`}
    ${/* Le gros du chiffre, ce sont des relectures du cache à un dixième du
          prix : le dire évite de lire « 14 M » comme une dépense. */''}
    ${u.cacheLu ? `<p class="sub cachepart" style="margin:-6px 0 12px">
      dont ${fmtTok(u.cacheLu)} relus du cache, à un dixième du prix.
      Au tarif plein, ça vaut <b>${fmtTok(u.equivalent)}</b> jetons.</p>` : ''}
    ${/* Cette phrase suppose que c'est la clé de l'hébergeur qui règle. Sans
          enveloppe, elle ne le suppose plus : c'est la clé de celui qui lit. */''}
    ${u.illimitee ? '' : `<p class="paid">Tu n'as rien à payer. C'est BrainDebugger qui règle.</p>`}
    ${u.exhausted ? `<p class="sub" style="color:var(--warn);margin:12px 0 0">
      Enveloppe épuisée pour ce mois. Le compagnon continue de répondre, mais hors-ligne —
      il ne se souvient plus de la conversation.
      <br>Tu peux la retirer dans Réglages, section « Modèle ».</p>` : ''}
    ${/* La consommation dans le temps : une courbe rapide, par heure ou par jour.
          Pliée dans le panneau des jetons, là où on vient déjà voir l'enveloppe. */''}
    ${/* CE QU'UN ÉCHANGE COÛTE. Le total du mois monte avec l'usage : il ne
          répond pas à « est-ce que ça s'améliore ? ». Le prix d'UN échange,
          comparé à la semaine d'avant, y répond. */''}
    <div id="usageProfil" class="uprofil"></div>

    ${/*
        DEUX RÉGLAGES, ET LE PREMIER EST LE PLUS IMPORTANT.
        La MESURE choisit la question ; la FENÊTRE choisit sur combien de temps.
        Le volume seul ne répondait qu'à « combien ça a tourné » — un chiffre
        qui monte avec l'usage, et où une optimisation ne se voit pas. */''}
    <div class="usagebloc">
      <div class="usagetete">
        <span class="k faint" id="usageTitre">Consommation de jetons</span>
      </div>
      <div class="usagetog usagemes">
        <button type="button" data-mes="volume" class="usagesel on">volume</button>
        <button type="button" data-mes="jetons" class="usagesel">jetons / échange</button>
        <button type="button" data-mes="cout" class="usagesel">$ / échange</button>
        <button type="button" data-mes="cache" class="usagesel">cache</button>
      </div>
      <div class="usagetog usagefen">
        <button type="button" data-grain="heure" class="usagesel">48 h</button>
        <button type="button" data-grain="jour" class="usagesel on">30 j</button>
        <button type="button" data-grain="semaine" class="usagesel">3 mois</button>
        <button type="button" data-grain="mois" class="usagesel">1 an</button>
      </div>
      <div id="usageGraph" class="usagegraph"><p class="sub" style="margin:0">…</p></div>
    </div>

    ${/* Le mode pudique se declenche ici, et pas seulement dans Reglages : on
          l'allume dans la seconde qui precede un partage d'ecran, et traverser
          trois vues pour le trouver, c'est trois vues de journal a l'ecran. */''}
    ${pudMarkup()}`;
  el.querySelector('form')?.addEventListener('submit', () => { /* laisse le POST partir */ });
  el.querySelectorAll('[data-grain]').forEach(b => b.onclick = () => {
    el.querySelectorAll('[data-grain]').forEach(x => x.classList.toggle('on', x === b));
    USAGE_GRAIN = b.dataset.grain;
    chargerGrapheUsage();
  });
  // Changer de MESURE ne redemande rien : les quatre arrivent ensemble.
  el.querySelectorAll('[data-mes]').forEach(b => b.onclick = () => {
    el.querySelectorAll('[data-mes]').forEach(x => x.classList.toggle('on', x === b));
    USAGE_MESURE = b.dataset.mes;
    dessinerUsage();
  });
  USAGE_GRAIN = 'jour'; USAGE_MESURE = 'volume';
  chargerGrapheUsage();
  chargerProfilUsage();
}

/**
 * TROIS CHIFFRES, ET LEUR FLÈCHE.
 *
 * « 14,8 M ce mois-ci » ne dit pas si le site s'optimise : ce total monte avec
 * l'usage. Ce qui le dit, c'est le prix d'UN échange, comparé à la semaine
 * d'avant — et la part du prompt relue du cache, qui est la cause quand ce
 * prix bouge.
 *
 * Pas de solde de crédits : l'API d'Anthropic n'en expose aucun. Ce qui reste,
 * c'est l'enveloppe du mois — déjà en haut du panneau — et ces trois-là, qui
 * sont mesurés ici, sur les appels réellement partis.
 */
const fmtEuroTok = n => n == null ? '—' : fmtTok(Math.round(n));

/** La flèche d'évolution : ce qui BAISSE est bon pour un coût, mauvais pour le cache. */
function evolution(avant, apres, { baisserEstBon = true } = {}) {
  if (avant == null || apres == null || !avant) return '';
  const p = Math.round(100 * (apres - avant) / avant);
  if (Math.abs(p) < 5) return `<span class="uev plat" title="stable depuis la semaine d’avant">=</span>`;
  const bon = baisserEstBon ? p < 0 : p > 0;
  return `<span class="uev ${bon ? 'bon' : 'moins'}" title="${
    Math.abs(p)} % ${p < 0 ? 'de moins' : 'de plus'} que la semaine d’avant">${
    p < 0 ? '↓' : '↑'}${Math.abs(p)} %</span>`;
}

async function chargerProfilUsage() {
  const hote = $('#usageProfil');
  if (!hote) return;
  let d;
  try { d = await api('/api/usage/profil'); } catch { hote.innerHTML = ''; return; }
  const c = d?.chat?.semaine, av = d?.chat?.avant;
  if (!c?.echanges) { hote.innerHTML = ''; return; }

  const carte = d?.carte?.semaine;
  const chiffre = (val, unite, libelle, ev, titre) => `<div class="uchif" title="${esc(titre)}">
    <b class="mono">${val}<span class="uunit">${unite}</span></b>${ev}
    <span class="ulib">${libelle}</span></div>`;

  hote.innerHTML = `
    <div class="k faint">Par échange, ces 7 jours</div>
    <div class="uchifs">
      ${chiffre(fmtEuroTok(c.par_echange), '', 'jetons', evolution(av?.par_echange, c.par_echange),
        'Jetons au tarif plein pour un échange, médiane. Un jeton relu du cache y compte pour un dixième — c’est ce qu’il coûte vraiment.')}
      ${chiffre(dollars(c.cout_par_echange) ?? '—', '', 'l’échange',
        evolution(av?.cout_par_echange, c.cout_par_echange),
        'Ce que coûte un échange, médiane sur les sept derniers jours.')}
      ${chiffre(fmtNb(c.part_cache), ' %', 'relu du cache',
        evolution(av?.part_cache, c.part_cache, { baisserEstBon: false }),
        'La part du prompt relue du cache, à un dixième du prix. C’est ce chiffre qui dit si la mise en cache prend : plus il est haut, moins un échange coûte.')}
      ${chiffre(fmtNb(c.appels_par_echange), '', 'appels', evolution(av?.appels_par_echange, c.appels_par_echange),
        'Combien d’appels à l’API pour une réponse. Chacun renvoie tout le prompt : le compagnon qui pose un repère puis marque un motif en fait trois.')}
    </div>
    <p class="sub usub">${c.echanges} échange${c.echanges > 1 ? 's' : ''} au compagnon${
      carte?.echanges ? ` · ${carte.echanges} relecture${carte.echanges > 1 ? 's' : ''} de la carte` : ''
    } · médianes, comparées aux 7 jours d’avant</p>`;
}

/*
 * =====================================================================
 *  LA CONSOMMATION DANS LE TEMPS — QUATRE MESURES, QUATRE FENÊTRES.
 *
 * Le graphe ne montrait que les jetons TRAVERSÉS. Ce chiffre-là monte avec
 * l'usage : cinquante échanges à moitié prix font une barre plus haute que
 * vingt échanges au prix fort, et une optimisation qui a divisé le coût par
 * trois se lit comme une hausse. Il ne répond donc pas à la seule question
 * qu'on se pose en optimisant.
 *
 *   volume  — des BARRES, empilées par source. « Combien ça a tourné. »
 *   jetons  — une COURBE : les jetons d'un échange, au tarif plein.
 *   cout    — une COURBE : les dollars d'un échange.
 *   cache   — une COURBE : la part du prompt relue du cache, la CAUSE des deux
 *             précédentes.
 *
 * DES BARRES POUR UN VOLUME, UNE COURBE POUR UN PRIX, et ce n'est pas un goût :
 * une barre se lit comme une quantité qu'on additionne, une courbe comme un
 * niveau qui évolue. Empiler des médianes ferait croire qu'on peut les
 * additionner, ce qui est faux.
 *
 * ET LA COURBE SE ROMPT SUR LES TROUS. Une période sans échange n'a pas de prix
 * par échange : la relier au point suivant inventerait une valeur, la ramener à
 * zéro raconterait une optimisation qui n'a pas eu lieu. Le trait s'arrête, et
 * c'est la réponse honnête.
 * ===================================================================== */

let USAGE_GRAIN = 'jour', USAGE_MESURE = 'volume', USAGE_DATA = null;

const USAGE_MES = {
  volume: {
    titre: 'Consommation de jetons',
    champ: 'tokens',
    fmt: v => fmtTok(v) + ' jetons',
    aide: 'Ce qui a traversé le modèle, cache compris. Monte avec l’usage : ce n’est pas ici qu’une optimisation se voit.',
  },
  jetons: {
    titre: 'Jetons par échange',
    champ: 'par_echange',
    fmt: v => fmtTok(v) + ' jetons',
    baisserEstBon: true,
    aide: 'Ce que coûte UN échange, en jetons au tarif plein — un jeton relu du cache y compte pour un dixième. Médiane de la période.',
  },
  cout: {
    titre: 'Dollars par échange',
    champ: 'cout_par_echange',
    fmt: v => dollars(v) ?? '—',
    baisserEstBon: true,
    aide: 'La même chose, en argent. Médiane de la période, aux tarifs publics.',
  },
  cache: {
    titre: 'Part relue du cache',
    champ: 'part_cache',
    fmt: v => fmtNb(v) + ' %',
    baisserEstBon: false,
    aide: 'La part du prompt relue du cache, à un dixième du prix. C’est la cause quand les deux mesures d’au-dessus bougent — et le premier endroit où regarder.',
  },
};

/** L'étiquette d'un seau, selon la largeur du pas. */
function usageQuand(k, unite) {
  if (unite === 'heure') return `${k.slice(11)} h`;
  if (unite === 'mois') {
    const [a, m] = k.split('-');
    return new Date(Date.UTC(+a, +m - 1, 1)).toLocaleDateString('fr-FR', { month: 'short', year: 'numeric', timeZone: 'UTC' });
  }
  if (unite === 'semaine') return `semaine du ${fmtDay(k)}`;
  return fmtDay(k);
}

/* La même chose, mais pour les deux bouts de l'axe : l'année et le mot
   « semaine » y font une deuxième ligne dans une colonne de trois cents
   pixels, et deux bornes sur deux lignes ne se lisent plus comme un axe. */
const usageBorne = (k, unite) =>
  usageQuand(k, unite).replace(/^semaine du /, 'sem. ').replace(/ \d{4}$/, '');

/**
 * LA TENDANCE : la seconde moitié de la fenêtre comparée à la première.
 *
 * C'est la lecture qu'on vient chercher — « est-ce que le travail d'il y a
 * trois semaines a servi ? » — et l'œil la fait mal sur une courbe bruitée. On
 * compare deux MÉDIANES, pas les deux bouts : un seul point aberrant à chaque
 * extrémité suffirait sinon à inverser le verdict.
 *
 * Rien n'est rendu s'il n'y a pas au moins trois périodes mesurées de chaque
 * côté : en dessous, ce serait une pente tirée de deux points.
 */
function usageTendance(points, champ, baisserEstBon) {
  const v = points.map(p => p[champ]).filter(x => x != null);
  if (v.length < 6) return '';
  const med = a => { const x = a.slice().sort((m, n) => m - n);
    return x.length % 2 ? x[(x.length - 1) / 2] : (x[x.length / 2 - 1] + x[x.length / 2]) / 2; };
  const moitie = Math.floor(v.length / 2);
  const a = med(v.slice(0, moitie)), b = med(v.slice(-moitie));
  if (!a) return '';
  const p = Math.round(100 * (b - a) / a);
  if (Math.abs(p) < 5) return `<span class="uev plat" title="stable sur la période">= stable</span>`;
  const bon = baisserEstBon ? p < 0 : p > 0;
  return `<span class="uev ${bon ? 'bon' : 'moins'}" title="${
    'seconde moitié de la période comparée à la première, médianes'}">${
    p < 0 ? '↓' : '↑'}${Math.abs(p)} % sur la période</span>`;
}

/**
 * LA COURBE D'UNE MESURE PAR ÉCHANGE.
 *
 * Sur un axe de temps réel, un point par période mesurée, le trait rompu sur
 * les trous. Un point tiré de moins de trois échanges est dessiné plus petit et
 * plus pâle : la médiane d'un seul échange n'est pas une médiane, et le dire
 * par la taille évite de l'écrire quarante fois.
 */
function usageCourbe(d, mes) {
  const H = 64, W = 100, PT = 6, PB = 6;
  const pts = d.points.map((p, i) => ({ ...p, i, v: p[mes.champ] }));
  const vus = pts.filter(p => p.v != null);
  if (!vus.length) return null;
  const pic = Math.max(...vus.map(p => p.v), mes.champ === 'part_cache' ? 100 : 0);
  const bas = 0;
  const X = i => (d.points.length === 1 ? W / 2 : (i / (d.points.length - 1)) * W);
  const Y = v => PT + (H - PT - PB) * (1 - (v - bas) / (pic - bas || 1));

  // Le trait, en morceaux : on repart d'un « M » après chaque trou.
  let chemin = '', ouvert = false;
  for (const p of pts) {
    if (p.v == null) { ouvert = false; continue; }
    chemin += `${ouvert ? 'L' : 'M'}${X(p.i).toFixed(2)} ${Y(p.v).toFixed(2)}`;
    ouvert = true;
  }
  const ronds = vus.map(p => {
    const sur = p.echanges >= 3;
    return `<circle cx="${X(p.i).toFixed(2)}" cy="${Y(p.v).toFixed(2)}"
      r="${sur ? 1.7 : 1.1}" class="upt${sur ? '' : ' maigre'}"
      data-tip="${esc(`${usageQuand(p.k, d.unite)} — ${mes.fmt(p.v)}${
        p.echanges ? ` · ${p.echanges} échange${p.echanges > 1 ? 's' : ''}` : ''}${
        sur ? '' : ' · trop peu pour une médiane'}`)}"></circle>`;
  }).join('');
  return `<svg class="ucourbe" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none"
      role="img" aria-label="${esc(`${mes.titre}, ${d.nom}`)}">
    <path d="${chemin}" class="utrait" vector-effect="non-scaling-stroke"/>
    ${ronds}
  </svg>
  <div class="uaxe"><span>${esc(usageBorne(d.points[0].k, d.unite))}</span>
    <span class="umax mono">max ${esc(mes.fmt(pic))}</span>
    <span>${esc(usageBorne(d.points.at(-1).k, d.unite))}</span></div>`;
}

/** Les barres empilées du volume : c'est la vue d'origine, inchangée. */
function usageBarres(d) {
  // Échelle en RACINE : un seul appel énorme (souvent un retissage de « ma
  // carte ») écrase sinon toutes les petites barres à 1 px. La racine garde les
  // pics lisibles sans effacer le reste. Toute barre non nulle a un plancher
  // visible.
  const pic = d.pics?.volume ?? d.pic;
  const ech = t => t <= 0 ? 0 : Math.max(8, Math.round(100 * Math.sqrt(t) / Math.sqrt(pic)));
  const seg = (v, cls) => v > 0 ? `<i class="${cls}" style="flex:${v}"></i>` : '';
  const barres = d.points.map(p => {
    const quand = usageQuand(p.k, d.unite);
    const bouts = [];
    if (p.chat)  bouts.push(`chat ${fmtTok(p.chat)}`);
    if (p.carte) bouts.push(`ma carte ${fmtTok(p.carte)}`);
    if (p.autre) bouts.push(`autre ${fmtTok(p.autre)}`);
    const tip = p.tokens
      ? `${quand} — ${fmtTok(p.tokens)} jetons${bouts.length ? ` (${bouts.join(' · ')})` : ''}`
      : `${quand} : rien`;
    const pile = p.tokens
      ? `<span class="upile" style="height:${ech(p.tokens)}%">${
          seg(p.chat, 'uchat')}${seg(p.carte, 'ucarte')}${seg(p.autre, 'uautre')}</span>`
      : '';
    return `<span class="ubar${p.tokens ? '' : ' vide'}" data-tip="${esc(tip)}">${pile}</span>`;
  }).join('');
  const t = d.totaux || { chat: 0, carte: 0, autre: 0 };
  const leg = [];
  if (t.chat)  leg.push(`<span class="uleg"><i class="uchat"></i>chat ${fmtTok(t.chat)}</span>`);
  if (t.carte) leg.push(`<span class="uleg"><i class="ucarte"></i>ma carte ${fmtTok(t.carte)}</span>`);
  if (t.autre) leg.push(`<span class="uleg"><i class="uautre"></i>avant le suivi ${fmtTok(t.autre)}</span>`);
  // Répond directement à « est-ce que ça consomme en fond ? » : « ma carte »
  // (relecture, retissage) est le travail de fond, le chat est au premier plan.
  const fond = t.carte ? `dont ${fmtTok(t.carte)} en fond (ma carte)` : 'rien en fond';
  return `<div class="ubars">${barres}</div>
    <div class="uleglist">${leg.join('')}</div>
    <p class="sub" style="margin:4px 0 0">${fmtTok(d.total)} jetons sur ${
      esc(d.nom)} · ${fond} · UTC</p>`;
}

/** Dessine la mesure courante à partir des données déjà chargées. */
function dessinerUsage() {
  const hote = $('#usageGraph');
  if (!hote) return;
  const d = USAGE_DATA, mes = USAGE_MES[USAGE_MESURE] ?? USAGE_MES.volume;
  const titre = $('#usageTitre');
  if (titre) { titre.textContent = mes.titre; titre.title = mes.aide; }
  if (!d) { hote.innerHTML = '<p class="sub" style="margin:0">…</p>'; return; }

  if (USAGE_MESURE === 'volume') {
    hote.innerHTML = d.total ? usageBarres(d)
      : `<p class="sub" style="margin:0">Rien de consommé sur ${esc(d.nom)}.</p>`;
    return;
  }
  const courbe = usageCourbe(d, mes);
  if (!courbe) {
    /* Un mot sur POURQUOI c'est vide, pas seulement que ça l'est : sans
       échange, il n'y a pas de prix par échange, et c'est différent d'un
       branchement qui ne marche pas. */
    hote.innerHTML = `<p class="sub" style="margin:0">Aucun échange sur ${
      esc(d.nom)} — pas de prix à en tirer.</p>`;
    return;
  }
  const tend = usageTendance(d.points, mes.champ, mes.baisserEstBon);
  hote.innerHTML = `${courbe}
    <p class="sub utend" style="margin:6px 0 0">${tend}
      <span class="faint">${d.echanges} échange${d.echanges > 1 ? 's' : ''} sur ${
        esc(d.nom)}${USAGE_MESURE === 'cout' ? ` · ${
        dollars(d.coutTotal) ?? '—'} en tout` : ''} · UTC</span></p>
    <p class="sub uaide">${esc(mes.aide)}</p>`;
}

/**
 * LA SÉRIE, chargée à la demande dans le panneau des jetons.
 *
 * Un seul aller-retour par FENÊTRE : les quatre mesures arrivent ensemble, et
 * changer d'axe ne coûte donc rien. Une période vide se dit en toutes lettres —
 * un graphe plat se lirait « rien mesuré », ce qui est faux quand rien n'a été
 * consommé.
 */
async function chargerGrapheUsage(grain = USAGE_GRAIN) {
  const hote = $('#usageGraph');
  if (!hote) return;
  USAGE_DATA = null;
  dessinerUsage();
  try { USAGE_DATA = await api(`/api/usage/serie?grain=${grain}`); }
  catch { hote.innerHTML = '<p class="sub" style="margin:0">Lecture impossible.</p>'; return; }
  dessinerUsage();
}

function toggleGauge(force) {
  const el = $('#gaugePanel'), btn = $('#gauge');
  const open = force ?? el.hidden;
  if (open) drawGaugePanel();
  el.hidden = !open;
  btn?.setAttribute('aria-expanded', String(open));
}

function syncHeader() {
  // Le compte seul. L'étendue tenait sur deux lignes dans le rail, pour une
  // information qu'on lit une fois : elle passe en infobulle.
  const d = $('#dayline');
  d.textContent = S.stats.days ? `${S.stats.days} jours` : 'aucune journée';
  d.title = S.stats.days ? `${S.stats.firstDate} → ${S.stats.lastDate}` : '';
}

async function saveSettings(patch) {
  const { settings } = await api('/api/settings', patch);
  S.settings = settings;
  appliquerPudique();
  return settings;
}

/* --------------------------- le mode prive ---------------------------

   « pudique » est le nom de la cle en base et des selecteurs ; « mode prive »
   est ce qui s'affiche. Renommer la cle demanderait une migration pour un mot,
   et une migration qui rate coute un reglage ; le nom visible, lui, se change
   en une ligne.


   Un seul attribut sur la racine ; tout le reste est du CSS. La toile de la
   carte, elle, ne sait pas lire une feuille de style : elle relit le reglage
   au moment de peindre, donc il faut la repeindre nous-memes.              */

function appliquerPudique() {
  const on = !!S.settings?.pudique;
  if (on) document.documentElement.dataset.pudique = '';
  else document.documentElement.removeAttribute('data-pudique');
  for (const b of document.querySelectorAll('[data-bascule-pudique]')) {
    b.setAttribute('aria-pressed', String(on));
    // Le libelle suit l'etat sans re-rendre la vue : le panneau de la jauge
    // n'est redessine qu'a l'ouverture, et un bouton qui dit encore « actif »
    // apres l'avoir coupe est exactement le doute qu'on ne veut pas avoir.
    const l = b.querySelector('.pudlib');
    if (l) l.textContent = on ? 'Mode privé — actif' : 'Mode privé';
  }
  // Les noms des noeuds sont peints, pas ecrits : seule une nouvelle image les
  // remplace. Le bouton de recentrage porte le redessin de la carte.
  RELA_PEINDRE?.();
}

/**
 * Basculer.
 *
 * On bascule d'abord a l'ecran, on enregistre ensuite : ce bouton sert dans la
 * seconde qui precede un partage d'ecran, et attendre un aller-retour serveur
 * pour effacer son journal est exactement le moment ou on ne veut pas attendre.
 */
async function basculerPudique(v = !S.settings?.pudique) {
  S.settings = { ...S.settings, pudique: v };
  appliquerPudique();
  toast(v ? 'Mode privé — les mots sont masqués' : 'Mode privé désactivé');
  try { await saveSettings({ pudique: v }); } catch { /* l'écran a déjà obéi */ }
}

/** Le bouton, identique dans la jauge et dans les réglages. */
const pudMarkup = () => `<button class="pudbtn" data-bascule-pudique aria-pressed="${!!S.settings?.pudique}">
  <span class="pudpuce" aria-hidden="true"></span>
  <span class="pudlib">Mode privé${S.settings?.pudique ? ' — actif' : ''}</span>
  <kbd>Ctrl+Maj+P</kbd>
</button>`;

/* ============================= vue : parler =============================

   Une seule page pour le rituel du soir : tu parles, le compagnon relance,
   tes propres mots d'avant remontent tout seuls, et tu notes.
   La recherche n'est pas un onglet : chercher est une corvee, se voir rappeler
   ses mots ne l'est pas. -- SPEC 2.2
                                                                            */


/*
 * LE JOUR QUE LA CARTE DE NOTE VISE.
 *
 * Aujourd'hui, presque toujours. Mais on note le soir, et un soir on oublie :
 * une semaine sautee restait sautee pour toujours -- la grille gardait ses
 * trous, et la reference glissante comptait avec un mois de moins. Ce n'est pas
 * une lacune d'interface, c'est la seule perte de donnees que ce produit ne
 * savait pas reparer.
 *
 * Le curseur revient a aujourd'hui des qu'on quitte la vue : rattraper est un
 * geste ponctuel, pas un mode dans lequel on reste.
 */
let NOTE_JOUR = null;

/*
 * PARLER NE MONTRE QUE CE QU'IL FAUT MONTRER MAINTENANT.
 *
 * L'ecran portait en permanence : le fil, le composeur, « note avant de te
 * coucher », la reference, la rangee des journees non notees, le bouton
 * « nouveau fil », et une echelle de onze pastilles colorees en bas. Plus, dans
 * le rail, le nom du produit, le compte de jours, la derniere phrase du
 * compagnon recopiee sous son portrait, et le nom du decor.
 *
 * C'est un ecran ou l'on vient PARLER. Tout le reste est du mobilier : chaque
 * element se justifiait seul, et ensemble ils formaient un tableau de bord
 * autour d'une conversation. L'echelle de notes surtout -- onze pavés de
 * couleur, la chose la plus lumineuse de la page, sous une conversation
 * eventuellement difficile.
 *
 * La regle appliquee ici : rien ne reste a l'ecran pour le cas ou l'on en
 * aurait besoin. Ce qui a quelque chose a dire APPARAIT, puis s'en va.
 */

/** L'heure a laquelle « avant de te coucher » commence a vouloir dire quelque chose. */
const HEURE_DU_SOIR = 20;

/*
 * Combien de temps « c'est note » reste a l'ecran.
 *
 * Assez pour lire une phrase ET decider d'aller changer sa note : le lien
 * qu'elle porte doit pouvoir etre clique, sinon autant ne pas le mettre. Six
 * secondes suffisaient a la lire et pas a s'en servir.
 */
const DUREE_NOTEDITE = 11000;

/*
 * OU VA LA NOTE QUAND ELLE QUITTE CET ECRAN.
 *
 * Retirer l'echelle de Parler n'a de sens que si l'on dit ou elle se retrouve.
 * Sans ca on ne l'a pas simplifie, on l'a cache -- et quelqu'un qui voudrait
 * corriger sa note chercherait sans savoir ou.
 *
 * La grille est le dessin d'Annee : des journees en cases, chacune de la
 * couleur de sa note. C'est litteralement ce qu'on va y voir, donc l'icone n'a
 * rien a apprendre a personne.
 */
const GLYPHE_ANNEE = ico('annee', 12);

const lienAnnee = () =>
  `<button class="versannee" data-vers-annee>${GLYPHE_ANNEE}Année</button>`;

/**
 * La note se demande quand elle est EN RETARD, pas en permanence.
 *
 * Trois cas, et un seul d'entre eux est frequent :
 *   - on vise expressement une journee passee (on est venu pour ca) ;
 *   - des journees passees n'ont pas ete notees -- c'est le vrai retard ;
 *   - c'est le soir et aujourd'hui n'est pas notee.
 *
 * En dehors de ca, l'ecran ne demande rien. Une echelle de notes affichee tout
 * l'apres-midi n'est pas un rappel, c'est un meuble.
 */
function noteEnRetard({ hier, manques, note, heure }) {
  if (hier) return true;
  if (manques.length) return true;
  return note === null && heure >= HEURE_DU_SOIR;
}

/* Ce qui vient d'etre note : de quoi remplacer la carte par une phrase, le
   temps qu'on la lise. Remis a zero a chaque rendu complet de la vue. */
let NOTE_DITE = null;

async function renderTonight() {
  const t = NOTE_JOUR ?? S.today;
  const hier = t !== S.today;
  // Un jour visé sort de `aNoter` : il est sans note par construction, et
  // aller le demander au serveur serait un aller-retour pour apprendre `null`.
  const note = hier ? null : (S.entry?.note ?? null);
  const s = S.settings;
  const manques = S.stats.aNoter ?? [];
  const demande = noteEnRetard({ hier, manques, note, heure: new Date().getHours() });
  $('#view').innerHTML = `
    <div class="tonight">
      <div class="thread" id="thread"></div>

      ${/* Ce qu'on s'apprete a joindre, au-dessus du champ : une piece qu'on
             ne voit pas est une piece qu'on envoie sans le savoir. */''}
      <div class="jointes" id="jointes" hidden></div>

      <div class="ress ressnow" id="ressnow" role="group" aria-label="Où tu en es, maintenant" hidden>
        <span class="rdit faint">où tu en es, là&nbsp;:</span>
        <span class="rcrans">${Array.from({ length: 11 }, (_, v) =>
          `<button class="rcran" data-ressenti-now="${v}"
             style="--c:${noteScaleColor(v)}" aria-label="${v} sur 10"></button>`).join('')}</span>
      </div>

      <div class="composer">
        ${/* LE TROMBONE JOINT UN FICHIER. Il indiquait « ce que tu tiens » --
              les objectifs -- et n'ouvrait rien : un bouton qui ne fait rien
              occupait la seule place ou l'on cherche a joindre quelque chose. */''}
        <button class="clip" id="clip" aria-label="Joindre un fichier"
                data-tip="Une image, un PDF, un texte — lu pour cette réponse">
          <svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor"
               stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
            <path d="M20.4 11.6 12.3 19.7a5 5 0 0 1-7.1-7.1l8.1-8.1a3.3 3.3 0 0 1 4.7 4.7l-8.1 8.1a1.7 1.7 0 0 1-2.4-2.4l7.5-7.5"/>
          </svg>
        </button>
        <input type="file" id="fichiers" multiple hidden
               accept="image/png,image/jpeg,image/gif,image/webp,application/pdf,text/plain,text/markdown,text/csv,application/json,.md,.txt,.csv,.json">
        ${/* OÙ TU EN ES, SANS ATTENDRE QU'ON TE LE DEMANDE.
              L'échelle n'existait que sous la question du compagnon — et,
              mesuré sur quatre ans de journal, il ne la formulait de façon
              reconnaissable que sur 1,6 % de ses messages. Autant dire jamais.
              Le geste ne doit pas dépendre de la façon dont quelqu'un d'autre
              tourne sa phrase. */''}
        <button class="clip" id="ressentiNow" aria-label="Où tu en es, maintenant"
                aria-expanded="false"
                data-tip="Où tu en es, là — un relevé de l'instant, pas la note de ta journée">
          <svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor"
               stroke-width="1.6" stroke-linecap="round" aria-hidden="true">
            <circle cx="12" cy="12" r="8.2"/><path d="M12 12V7.6"/><path d="M12 12l3.1 2.4"/>
          </svg>
        </button>
        ${/* LE MICRO. La voix devient du texte dans Machi Tool, sur ce PC, avec
              le moteur de Handy — elle ne va jamais au serveur. Le texte se pose
              dans le champ ; c'est toi qui envoies. */''}
        <button class="clip micro" id="micro" aria-label="Dicter" aria-pressed="false"
                data-tip="Dicter — la voix reste sur ton PC (Machi Tool)">
          <svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor"
               stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
            <rect x="9" y="3.2" width="6" height="11" rx="3"/><path d="M5.8 11.2a6.2 6.2 0 0 0 12.4 0"/><path d="M12 17.4v3.4"/>
          </svg>
        </button>
        <textarea id="input" rows="1" placeholder="Écris ici…" aria-label="Ton message"></textarea>
        <button class="sendarrow" id="send" aria-label="Envoyer" title="Envoyer">
          <svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor"
               stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
            <path d="M4 12h15"/><path d="M13 6l6 6-6 6"/>
          </svg>
        </button>
      </div>

      ${/* LE PIED : trois etats, et deux d'entre eux sont vides ou presque.
             Il ne porte JAMAIS les trois en meme temps. */''}
      <div class="pied">
        ${NOTE_DITE ? `<p class="notedite">
          <b>${esc(NOTE_DITE)}</b> — c'est noté. Pour la changer : ${lienAnnee()}
        </p>` : demande ? `<div class="notecard${hier ? ' rattrape' : ''}">
          ${/*
             * TROIS CAS, ET L'ECHELLE N'APPARAIT QUE DANS DEUX.
             *
             * Elle s'affichait toujours, et sur une journee deja notee au
             * milieu d'un rattrapage elle disait la note d'AUJOURD'HUI sous un
             * titre qui parlait d'hier : onze pastilles pour un jour dont il
             * n'etait pas question. Le retard se dit donc d'abord en journees,
             * et l'echelle n'arrive qu'une fois qu'on a designe laquelle.
             */''}
          ${hier || !manques.length ? `<div class="noteline">
            <span class="k">${hier ? `Tu notes le ${fmtDay(t)}` : 'Note avant de te coucher'}</span>
            ${hier ? `<button class="retourjour" data-notejour="">${ico('point', 12)}revenir à aujourd'hui</button>` : ''}
          </div>

          <div class="notestrip" id="notestrip">
            ${Array.from({ length: 11 }, (_, n) => {
              const c = noteScaleRGB(n);
              const on = note === n;
              return `<button data-n="${n}" aria-pressed="${on}" style="background:rgb(${c})"
                data-tip="${esc(S.anchors.find(a => a.note === n)?.descr ?? `${n}/10`)}">${n}</button>`;
            }).join('')}
          </div>` : `<div class="manques">
            ${/* Le retard, en une ligne de jours. On en designe un, l'echelle
                  arrive dessous, et elle repart avec lui. Ce produit ne relance
                  pas les jours de silence : la ligne dit ce qui manque, elle ne
                  demande rien. */''}
            <span class="k faint">non notés</span>
            ${manques.map(m => `<button data-notejour="${m.date}"
              title="${m.ecrit ? 'Tu as écrit ce jour-là, sans le noter.' : 'Rien pour ce jour-là.'}"
              >${fmtJourCourt(m.date)}${m.ecrit ? '<i></i>' : ''}</button>`).join('')}
          </div>`}
        </div>` : ''}

        ${/* « Nouveau fil » n'est plus une ligne de tableau de bord : c'est un
              mot, en retrait, qui n'existe que s'il y a un fil a quitter. */''}
        <button class="newchat" id="newChat"${S.messages?.length ? '' : ' hidden'}
                title="Repartir sur un fil vide. Rien n'est effacé : tes journées restent dans le journal."
        >${ico('plus', 12)}nouveau fil</button>
      </div>
    </div>`;

  drawThread();

  $('#newChat')?.addEventListener('click', async e => {
    const b = e.currentTarget;
    const th = $('#thread');
    if (!S.messages.length) { toast('Le fil est déjà vide.'); return; }
    b.disabled = true;
    // Le fil s'efface avant que le serveur réponde : c'est le geste qu'on veut
    // sentir, pas l'aller-retour réseau.
    th?.classList.add('wiping');
    await new Promise(r => setTimeout(r, 380));
    try {
      const r = await api('/api/chat/new', {});
      S.messages = r.messages;
      S.settings.chatSince = r.chatSince;
      drawThread();
      toast('Nouveau fil. Tes journées sont intactes.');
    } catch (err) {
      toast(err.message);
    } finally {
      th?.classList.remove('wiping');
      b.disabled = false;
    }
  });

  const strip = $('#notestrip');
  if (strip) strip.onclick = async e => {
    const b = e.target.closest('button[data-n]');
    if (!b) return;
    const n = Number(b.dataset.n);
    await api('/api/note', { date: t, note: n });
    S = await api('/api/state');
    syncHeader();
    // Une journée rattrapée sort de la liste des manques : on repart sur celle
    // d'après tant qu'il en reste, et sinon on revient à aujourd'hui. Rattraper
    // une semaine devient six clics au lieu de six allers-retours.
    if (hier) {
      const reste = (S.stats.aNoter ?? []).filter(m => m.date !== t);
      NOTE_JOUR = reste.length ? reste[0].date : null;
    }
    /*
     * LA NOTE POSEE, LA CARTE S'EN VA.
     *
     * Elle est remplacee par une phrase, le temps qu'on la lise, qui dit ou la
     * note est allee et par ou la changer. Sans cette phrase on n'aurait pas
     * simplifie l'ecran, on aurait cache une commande -- et il n'y a pas de
     * pire simplification que celle qui laisse quelqu'un chercher.
     *
     * Elle ne s'affiche pas s'il reste des journees a rattraper : ce serait
     * annoncer la fin d'un geste qu'on est en train de faire.
     */
    const reste = (S.stats.aNoter ?? []).length || (NOTE_JOUR !== null);
    NOTE_DITE = reste ? null : `${hier ? fmtDay(t) : "Aujourd'hui"} · ${n}/10`;
    renderTonight();
    if (!reste) {
      // Puis elle part aussi. L'ecran redevient une conversation et rien d'autre.
      setTimeout(() => {
        if (NOTE_DITE === null || view !== 'tonight') return;
        // On relit l'element au moment ou l'on s'en sert : celui capture avant
        // le rendu appartient au DOM d'avant, et poser une classe dessus ne
        // ferait rien du tout.
        $('.notedite')?.classList.add('sen-va');
        setTimeout(() => { NOTE_DITE = null; if (view === 'tonight') renderTonight(); }, 700);
      }, DUREE_NOTEDITE);
    } else {
      toast(`${hier ? fmtDay(t) : 'Journée'} notée ${n}/10`);
    }
  };

  /*
   * Choisir le jour que la carte vise.
   *
   * `.onclick` sur la CARTE, pas `addEventListener` sur `#view` : la carte est
   * reconstruite a chaque rendu, `#view` non. Un `addEventListener` posé à
   * chaque rendu empile les écouteurs, et au troisième clic la carte se
   * redessine trois fois — le bouton qu'on venait de viser est détaché du DOM
   * avant que son propre clic soit traité.
   */
  const pied = $('.pied');
  if (pied) pied.onclick = e => {
    if (e.target.closest('[data-vers-annee]')) { NOTE_DITE = null; return go('year'); }
    const j = e.target.closest('[data-notejour]');
    if (!j) return;
    NOTE_JOUR = j.dataset.notejour || null;
    renderTonight();
  };

  $('#voiceBtn')?.addEventListener('click', async e => {
    // capture AVANT le await : le DOM vide currentTarget des que le handler rend
    // la main, ce qui arrive au premier await d'une fonction async.
    const b = e.currentTarget;
    const on = !S.settings.blipEnabled;
    await saveSettings({ blipEnabled: on });
    b.setAttribute('aria-pressed', String(on));
    const v = VOICES.find(x => x.id === S.settings.blipVoice);
    b.innerHTML = `<span class="ico"></span>${on ? esc(v?.name ?? 'il parle') : 'muet'}`;
    if (on) Blip.preview(S.settings.blipVoice, S.settings);   // le clic autorise l'audio
  });

  const input = $('#input');
  // Le brouillon gardé en local revient tant qu'il n'a pas été envoyé. On ne
  // l'impose que si le champ est vide : on n'écrase jamais une saisie en cours.
  const brouillon = Brouillon.lire();
  if (brouillon && !input.value) { input.value = brouillon; autoSize(input); }
  input.oninput = () => { autoSize(input); Brouillon.ecrire(input.value); prechauffer(); };
  input.onkeydown = e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); send(); } };
  $('#send').onclick = send;

  $('#clip').onclick = () => $('#fichiers').click();
  $('#micro').onclick = () => basculerDictee();
  if (DICTEE_EN_COURS) marquerMicro('ecoute');
  /* Le bouton et son échelle vivent dans le COMPOSEUR, pas dans le fil : les
     brancher avec les gestes du fil (`bindGestes`) laissait le clic sans
     écouteur — un bouton qui s'affiche normalement et ne fait rien. */
  $('#ressentiNow').onclick = () => basculerRessentiNow();
  $('#ressnow').onclick = e => {
    const cran = e.target.closest('[data-ressenti-now]');
    if (cran) poserRessentiMaintenant(cran.dataset.ressentiNow);
  };
  $('#fichiers').onchange = async e => {
    await joindre(e.target.files);
    e.target.value = '';     // rejoindre deux fois le meme fichier reste possible
  };
  // Coller une capture d'ecran est le geste le plus courant, et il ne passe
  // par aucun bouton : Ctrl+V dans le champ suffit.
  input.onpaste = e => {
    const fs = [...(e.clipboardData?.files ?? [])];
    if (fs.length) { e.preventDefault(); joindre(fs); }
  };
  $('#jointes').onclick = e => {
    const d = e.target.closest('[data-dejoindre]');
    if (d) { JOINTES.splice(Number(d.dataset.dejoindre), 1); dessinerJointes(); }
  };

  input.focus();
  prechauffer();
  if (S.settings?.blipEnabled && S.settings?.voixMode === 'kokoro') {
    fetch('/api/voix/kokoro/charger', { method: 'POST', headers: enTetes(true), body: '{}' }).catch(() => {});
  }
}

/**
 * Le compagnon vit dans le rail, pas dans la vue.
 *
 * Il y était rendu à chaque `renderTonight()`, donc remplacé à chaque note
 * posée et à chaque changement de vue : l'animation de respiration repartait de
 * zéro et la bestiole tressautait. Monté une fois, il respire en continu, et
 * il reste là quand on va regarder l'Année -- ce qui est aussi ce que dit la
 * maquette : le rail ne change pas, c'est le panneau qui change.
 */
function monterPet() {
  const art = $('#art');
  if (!art) return;
  art.innerHTML = petMarkup(S.settings, S.ambiance);
  if (art.dataset.lie) return;
  art.dataset.lie = '1';
  art.onclick = () => $('#petPick').click();
  art.onkeydown = e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); $('#petPick').click(); } };
  $('#petPick').onchange = async e => {
    const f = e.target.files?.[0];
    if (!f) return;
    if (f.size > 12 * 1024 * 1024) return toast('Fichier trop lourd (max 12 Mo)');
    try {
      const png = await toPNG(f, 256);
      await saveSettings({ petImage: png, petSprite: 'custom' });
      monterPet();
      toast('Nouveau compagnon');
    } catch (err) { toast(err.message); }
  };
}

/**
 * La dernière phrase du compagnon, sous son portrait.
 *
 * Elle est déjà dans le fil ; elle est ici parce que le regard va d'abord à la
 * bestiole, et qu'une bestiole muette à côté d'une conversation est une image
 * décorative. C'est la seule chose du rail qui bouge.
 */
function syncPetSay() {
  const el = $('#petSay');
  if (!el) return;
  const dernier = [...(S.messages ?? [])].reverse().find(m => m.role === 'pet');
  el.textContent = dernier ? dernier.text : '';
  el.hidden = !dernier;
}

/* Le chiffre porte la couleur, plus le pavé derrière lui. Un bloc vert de
   quatre-vingt-dix pixels était la chose la plus lumineuse de la page, pour
   afficher un nombre à un chiffre. */
const noteFaceStyle = n => n === null || n === undefined
  ? 'color:var(--ink-faint)'
  : `color:rgb(${noteScaleRGB(n)})`;

function noteSay(n) {
  if (n === null || n === undefined) return '';
  const a = S.anchors.find(x => x.note === n);
  if (a) return `<b>${esc(a.label)}</b> — ${esc(a.descr)}`;
  const near = S.anchors.filter(x => x.note < n).sort((x, y) => y.note - x.note)[0];
  return near ? `Au-dessus de <b>${esc(near.label)}</b> (${near.note}).` : `Noté ${n} sur 10.`;
}

/**
 * Le fil est continu : le changement de jour n'est qu'un repère, pas une
 * coupure. On revient vers quelqu'un qu'on connaît, on ne remplit pas un
 * formulaire quotidien.
 */
/** Au-delà, on a quitté la conversation et on y est revenu : l'heure compte. */
const PAUSE_MS = 12 * 60 * 1000;

/** « lun. 24 » : de quoi reconnaître un jour de la semaine passée, sans plus. */
const fmtJourCourt = d => new Date(d + 'T00:00:00')
  .toLocaleDateString('fr-FR', { weekday: 'short', day: 'numeric' });

/** « 7 h », « 2 j » : une durée qu'on lit d'un coup d'œil, jamais à la minute. */
function dureeCourte(ms) {
  const h = Math.round(ms / 3600000);
  if (h < 48) return `${h} h`;
  const j = Math.round(h / 24);
  return j < 14 ? `${j} jours` : `${Math.round(j / 7)} semaines`;
}

/*
 * « [sam. 29/08 07:07] » en tete d'une reponse du compagnon.
 *
 * Le marqueur est pose par l'application sur ce que la PERSONNE ecrit, pour
 * que le modele sache l'heure qu'il est. Il n'a jamais eu a le recopier -- et
 * il le faisait, parce qu'il voyait le sien dans tout son historique. Le
 * defaut est repare a la source, mais les tours ou il l'a recopie sont dans la
 * base : sans ce nettoyage a l'affichage, ils gardent leur crochet pour
 * toujours, en double avec l'horodatage que la bulle porte deja.
 */
const MARQUEUR = /^\s*\[\p{L}{2,4}\.?\s+\d{2}\/\d{2}\s+\d{2}:\d{2}\]\s*/u;
const sansMarqueur = t => String(t ?? '').replace(MARQUEUR, '');

/*
 * Les motifs reconnus PENDANT ce tour-ci. Ce sont les seuls dont la puce
 * s'anime : une apparition qui rejoue a chaque rendu du fil n'annonce plus
 * rien, elle scintille. L'ensemble se vide au message suivant, comme les
 * gestes.
 */
let FRAIS = new Set();
/* Les messages du compagnon auxquels tu as déjà répondu par l'échelle. Rempli
   par le rendu du fil, pour ne pas redemander deux fois la même chose. */
/*
 * CE QU'ON A POSÉ SOI-MÊME, PAR MESSAGE : `{ valeur, ts }`.
 *
 * La valeur seule ne suffisait pas. Un relevé n'est pas une note de journée,
 * c'est un point posé À UN INSTANT — et c'est l'heure qui fait la différence
 * entre « ma soirée valait 6 » et « à 21:06 j'étais à 6, à 00:40 à 3 ». Le
 * second se lit sur la courbe de volatilité ; le premier ne se lit nulle part.
 */
let RESSENTIS = new Map();
const releve = r => ({ valeur: Number(r.valeur), ts: r.ts ?? null });
/*
 * CE QUE CHAQUE RÉPONSE DU COMPAGNON A COÛTÉ, par identifiant de message.
 *
 * ON FUSIONNE, ON NE REMPLACE PAS. Le fil complet arrive avec le détail de
 * tous ses messages ; le flux d'une réponse n'apporte que celui de CETTE
 * réponse. Remplacer la carte à chaque fin de message effacerait le détail de
 * toute la soirée — les pastilles disparaîtraient une à une à mesure qu'on
 * parle, ce qui est exactement le contraire de ce qu'on veut montrer.
 */
let COUTS = new Map();
const majCouts = (obj) => {
  for (const [id, c] of Object.entries(obj ?? {})) COUTS.set(Number(id), c);
};

function drawThread() {
  const th = $('#thread');
  if (!th) return;
  if (!S.messages.length) {
    th.innerHTML = `<div class="empty">Ce que tu dis reste.</div>`;
    syncPetSay();
    return;
  }
  let last = null;
  let dernierTs = 0;
  const parMsg = S.motifs?.parMessage ?? {};
  /* La dernière prise de parole du compagnon : c'est la seule sous laquelle
     l'échelle a un sens, puisque c'est l'instant présent qu'elle relève. */
  const dernierDuCompagnon = [...S.messages].reverse().find(x => x.role === DU_COMPAGNON);
  th.innerHTML = S.messages.map((m, i) => {
    const day = m.date ?? m.ts.slice(0, 10);
    const sep = day !== last
      ? `<div class="daysep"><span>${day === S.today ? "aujourd'hui" : fmtDay(day)}</span></div>`
      : '';
    last = day;
    // Ce qui n'est pas d'aujourd'hui est du passé : présent, mais en retrait.
    const passe = day !== S.today ? ' past' : '';

    // L'heure ne s'affiche qu'après une vraie pause. Une horloge sous chaque
    // phrase ne dit rien -- deux messages à la même minute portaient deux fois
    // le même chiffre -- alors qu'un trou de vingt minutes en dit long, et c'est
    // exactement ce qu'on veut voir en relisant une soirée six mois plus tard.
    const ts = Date.parse(m.ts) || 0;
    const creux = i > 0 ? ts - dernierTs : 0;
    const pause = i === 0 || sep || creux >= PAUSE_MS;
    dernierTs = ts;

    /*
     * LE SILENCE SE VOIT.
     *
     * Une heure de plus dans un horodatage ne se remarque pas ; « 7 h plus
     * tard », si. Et c'est l'information qu'on cherche en relisant une soirée
     * six mois après : est-ce que ces deux phrases se suivaient, ou est-ce
     * qu'il y a eu une nuit entre les deux.
     *
     * Le seuil est de trois heures et le marqueur ne double jamais le
     * séparateur de journée, qui dit déjà « on a changé de jour ».
     */
    const silence = !sep && creux >= 3 * 3600 * 1000
      ? `<div class="creux"><span>${dureeCourte(creux)} plus tard</span></div>` : '';

    // Les motifs reconnus dans CE message le teintent, lui et pas la
    // conversation : c'est la phrase qui porte le mécanisme, pas la soirée.
    const mots = parMsg[m.id] ?? [];
    const teinte = mots.length ? ` style="--motif:${mots[0].teinte}"` : '';
    /*
     * LA RECONNAISSANCE SE DIT UNE FOIS, ET LA OU ELLE A LIEU.
     *
     * Elle se disait deux fois : une puce sous la phrase, et un bandeau
     * « MOTIF RECONNU · 2 fois » au-dessus du composeur. Le bandeau etait le
     * plus visible des deux et le moins utile -- il annoncait, detache de la
     * phrase, un mecanisme qu'on ne pouvait pas relier a ce qui venait d'etre
     * ecrit. Il est parti ; la puce reste, et c'est elle qui s'anime.
     *
     * Ce qui vient d'etre reconnu apparait : le nom d'abord, le compte juste
     * apres. Les deux d'un coup feraient une etiquette qui tombe ; en deux
     * temps, on lit ce qui a ete reconnu, puis depuis combien de fois. Les
     * anciennes puces, elles, sont deja la et ne bougent pas -- une animation
     * qui rejoue a chaque rendu du fil devient un tic.
     */
    const marque = mots.length
      ? `<span class="motifs">${mots.map(x => {
          const frais = FRAIS.has(x.id) ? ' frais' : '';
          return `<button class="motifchip${frais}" data-motif="${x.id}" style="--motif:${x.teinte}"
            title="${esc(x.mecanisme ?? 'Motif suivi par le compagnon')}${
              x.vues > 1 ? ` — reconnu ${x.vues} fois` : ''}"
            >${esc(x.nom)}${x.vues > 1
              ? `<span class="mvues">${x.vues}<small>×</small></span>` : ''}</button>`;
        }).join('')}</span>`
      : '';
    /*
     * D'OÙ VIENT CET ÉCHANGE, QUAND IL NE VIENT PAS D'ICI.
     *
     * Une conversation tenue ailleurs peut être versée dans ce fil. Ses mots y
     * ont leur place — elle les a écrits, juste dans une autre fenêtre — mais
     * sans marque, on relit six mois plus tard une réponse du compagnon qu'il
     * n'a jamais écrite, et une carte bâtie là-dessus attribue à ce produit des
     * phrases qui ne sont pas les siennes.
     *
     * La marque est SUR LES DEUX bulles, la sienne comprise : ce qui s'est
     * passé ailleurs, c'est l'échange, pas seulement la réponse.
     */
    const dehors = m.via
      ? `<span class="venu" title="Échange tenu hors de l’application, versé ici par ${esc(m.via)}"
           >${ico('parler', 11)}${esc(m.via)}</span>`
      : '';
    /* DIT À VOIX HAUTE, À JARVIS. Même fil, même compagnon ; la marque dit
       seulement que la phrase a été parlée (et transcrite sur le poste), et
       que la réponse a été lue par la voix de Machi Tool. */
    const voix = m.source === 'voix'
      ? `<span class="venu voix" title="${m.role === 'user' ? 'Dit à voix haute à Jarvis, transcrit sur ton PC'
                                                            : 'Réponse lue à voix haute par Jarvis'}"
           ><svg viewBox="0 0 24 24" width="11" height="11" fill="none" stroke="currentColor"
             stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><rect x="9" y="3.2" width="6" height="11" rx="3"/><path d="M5.8 11.2a6.2 6.2 0 0 0 12.4 0"/><path d="M12 17.4v3.4"/></svg>Jarvis</span>`
      : '';
    return sep + silence + `<div class="msg ${m.role}${passe}${mots.length ? ' teinte' : ''}${
      m.via ? ' dehors' : ''}"${teinte} data-id="${m.id ?? ''}"
      >${pause ? `<span class="t">${fmtTime(m.ts)}</span>` : ''
      }${reflexionMarkup(m)}${imagesMarkup(m)}${seulementLesNoms(m) ? '' : `<span class="tx">${esc(
        m.role === 'pet' ? sansMarqueur(m.text) : m.text
      )}</span>`}${repliMarkup(m)}${marque}${dehors}${voix}${coutMarkup(m)}${echelleMarkup(m, dernierDuCompagnon)}${rembobMarkup(m)}</div>`;
  }).join('') + gestesMarkup();
  // On revient toujours en bas et replié : un rendu du fil est un retour à la
  // conversation, pas une reprise de lecture.
  th.classList.remove('ouvert', 'reading');
  th.scrollTop = th.scrollHeight;
  bindThreadReveal(th);
  majFil(th);
  bindGestes(th);
  syncPetSay();
}

/* =====================================================================
 * LES IMAGES QU'ON AVAIT MONTRÉES.
 *
 * Ce sont les miniatures gardées au fil (voir `poserApercus`), servies par
 * `/api/apercu` au nom de la session. Hauteur fixe : le fil se cale en bas
 * AVANT que les images arrivent, et une image qui pousserait la bulle en
 * chargeant ferait remonter la conversation sous les yeux.
 *
 * Un clic l'ouvre en grand dans un nouvel onglet.
 * ===================================================================== */
function imagesMarkup(m) {
  if (!m.pieces?.length) return '';
  return `<span class="images">${m.pieces.map(p => {
    const src = p.url ?? `/api/apercu?id=${encodeURIComponent(p.id)}`;
    return `<a class="image" href="${esc(src)}" target="_blank" rel="noopener"
      ><img src="${esc(src)}" alt="${esc(p.nom ?? 'image envoyée')}" loading="lazy" decoding="async"></a>`;
  }).join('')}</span>`;
}

/* Une relance de secours ne se fait pas passer pour le compagnon : la raison
   reste sous la bulle, là où le toast, lui, ne restait pas. */
function repliMarkup(m) {
  if (m.role !== 'pet' || !m.repli) return '';
  return `<span class="replibulle">${ico('parler', 10)}réponse hors-ligne — ${esc(m.repli)}</span>`;
}

/* Un message fait QUE d'images porte leurs noms comme texte (« [capture.png] »),
   pour ne jamais s'enregistrer vide. Sous l'image elle-même, ce nom n'apprend
   rien : on ne l'affiche pas. */
function seulementLesNoms(m) {
  if (!m.pieces?.length) return false;
  return String(m.text ?? '').trim() === m.pieces.map(p => `[${p.nom}]`).join(' ');
}

/* =====================================================================
 * L'ÉCHELLE SOUS LA QUESTION.
 *
 * Il demande « comment tu te sens, là ? » — et la seule réponse possible était
 * une phrase. Une phrase ne se compare pas à celle d'hier, et surtout pas à
 * celle d'il y a deux heures : ce qui se mesure ici, c'est l'ÉCART d'un moment
 * à l'autre, ce qu'aucune note de fin de journée ne dit.
 *
 * AUCUN CHIFFRE N'EST PROPOSÉ. Onze cases numérotées feraient exactement ce
 * qu'on veut éviter : voir « 7 » avant de répondre déplace la réponse vers 7.
 * Ce sont donc onze crans de couleur, la même rampe que partout ailleurs dans
 * le produit, et le nombre n'apparaît qu'APRÈS avoir choisi — pour qu'on
 * puisse se relire, pas pour qu'on se cale dessus.
 *
 * Elle se referme dès qu'on a répondu : une échelle qui reste ouverte devient
 * un formulaire, et un formulaire dans une conversation, on cesse de l'ouvrir.
 * ===================================================================== */
/* =====================================================================
 * CE QUE CETTE RÉPONSE-LÀ A COÛTÉ.
 *
 * Le compteur disait ce que le MOIS coûte. C'est le chiffre sur lequel on ne
 * peut rien : on ne change pas « 0,44 $ ce mois-ci », on change une façon
 * d'écrire ou un réglage — et pour voir l'effet il faut le voir là où il se
 * produit, à côté de la phrase qui l'a produit.
 *
 * REPLIÉ EN UN POINT, ET C'EST DÉLIBÉRÉ. Un prix affiché en clair sous chaque
 * réponse transforme chaque phrase en dépense, ce qui est la dernière chose à
 * avoir en tête quand on vient écrire un mauvais soir — c'est déjà la raison
 * pour laquelle la jauge du rail est un point et pas un compteur. On l'ouvre
 * quand on cherche, il ne se met pas devant.
 *
 * LES ANCIENNES RÉPONSES N'EN ONT PAS, et n'en auront jamais : le lien entre
 * une dépense et une réponse n'existait pas avant cette version. Pas de
 * pastille plutôt qu'une pastille à zéro — zéro voudrait dire « gratuit ».
 * ===================================================================== */
/*
 * DE QUOI ÉTAIT FAIT CE PROMPT-LÀ, ET CE QUI A CHANGÉ DEPUIS LE PRÉCÉDENT.
 *
 * Une réponse coûtait 0,14 $ dont 98 % en ÉCRITURE de cache. Le total ne dit
 * pas QUEL bloc est réécrit, et les gros blocs viennent du journal de la
 * personne : ils ne se reproduisent sur aucune autre machine. La mesure devait
 * donc venir d'ici.
 *
 * `tete` est l'empreinte du système + de la mémoire, c'est-à-dire de tout ce
 * qui porte un point de reprise. Deux réponses de suite avec la même tête, et
 * le cache DOIT être relu. Si elle change, on sait sans discuter pourquoi on a
 * payé une écriture — et la pastille le dit au lieu de le laisser deviner.
 */
function compositionDite(id, c) {
  const k = c.composition;
  if (!k) return null;
  // En SIGNES, pas en jetons : c'est ce que le serveur peut compter sans
  // rappeler l'API. L'ordre de grandeur suffit pour voir lequel écrase les
  // autres, et c'est la seule chose qu'on cherche ici.
  const parts = [
    `système ${fmtTok(k.systeme)}`,
    `mémoire ${fmtTok(k.memoire)}`,
    `fil ${fmtTok(k.fil)}`,
    k.echos ? `échos ${fmtTok(k.echos)}` : null
  ].filter(Boolean).join(' + ');
  const appels = k.appels > 1 ? `, ${k.appels} appels` : '';
  /*
   * ET LE DÉTAIL DE LA MÉMOIRE, DU PLUS GROS AU PLUS PETIT.
   *
   * « mémoire 125 k » ne dit pas lequel de ses huit morceaux est la baleine —
   * le carnet, les journées transmises, la lecture de fond, les prises. Ils
   * viennent du journal de la personne : aucune autre machine ne les
   * reproduit, et c'est la seule mesure qui permette de tailler au bon
   * endroit plutôt qu'au hasard.
   */
  const dedans = Object.entries(k.blocs ?? {}).sort((a, b) => b[1] - a[1])
    .map(([nom, n]) => `${nom} ${fmtTok(n)}`).join(', ');
  return `prompt ≈ ${parts} signes${appels}${
    dedans ? ` — dans la mémoire : ${dedans}` : ''}${
    teteChangee(id) ? ' — TÊTE RÉÉCRITE depuis la réponse précédente' : ''}`;
}

/* La réponse du compagnon d'avant, dans l'ordre des identifiants. */
function teteChangee(id) {
  const n = Number(id);
  const avant = [...COUTS.keys()].filter(k => k < n).sort((a, b) => b - a)[0];
  const a = COUTS.get(avant)?.composition?.tete;
  const b = COUTS.get(n)?.composition?.tete;
  return a != null && b != null && a !== b;
}

function coutMarkup(m) {
  if (m.role !== 'pet') return '';
  const c = COUTS.get(Number(m.id));
  if (!c) return '';
  const prix = dollars(c.dollars);
  const detail = [
    `${c.output} jetons écrits`,
    `${c.input} lus`,
    c.cacheLu ? `${c.cacheLu} relus du cache` : null,
    c.cacheEcrit ? `${c.cacheEcrit} mis en cache` : null
  ].filter(Boolean).join(', ');
  // Le modèle après un tiret et pas dans l'énumération : ce n'est pas un
  // quatrième compte, c'est ce qui explique le prix des trois autres.
  const dit = [prix, detail, c.model, compositionDite(m.id, c)].filter(Boolean).join(' · ');
  /*
   * LES DEUX CHIFFRES, PAS UN SEUL. Le prix dit ce que ça a coûté, les jetons
   * disent POURQUOI : une réponse de deux lignes à 0,14 $ n'a rien d'étonnant
   * quand on voit les 66 k qu'elle a traversés — et c'est ce rapprochement-là,
   * fait d'un coup d'œil, qui a fait trouver que 98 % de la note était de
   * l'écriture de cache. Le prix seul ne pose pas la question.
   */
  return `<button class="cout${teteChangee(m.id) ? ' reecrit' : ''}" data-cout="${m.id}"
    aria-label="Ce que cette réponse a coûté"
    data-tip="${esc(dit)}"
    ><span class="cdot"></span><span class="cval">${
      [prix, `${fmtTok(c.jetons)} jetons`].filter(Boolean).join(' · ')}</span></button>`;
}

/**
 * LE MARQUAGE D'HUMEUR, POSÉ DANS LE MESSAGE, À L'INSTANT OÙ IL A ÉTÉ POSÉ.
 *
 * Ce qui s'affichait : un chiffre nu, « 6/10 », collé après la bulle. Il se
 * lisait comme une note de journée — la seule chose que ce relevé n'est pas.
 *
 * CE QU'UN RELEVÉ EST. Un point à UN INSTANT. Deux points dans la même soirée
 * disent ce qu'aucune note de fin de journée ne dira jamais : à quelle vitesse
 * ça bouge. C'est déjà ce que la courbe de volatilité dessine en haut de la
 * journée — le même geste, la même couleur, la même règle. Elle le montre à
 * l'échelle de la journée ; ici on le montre là où il a été posé.
 *
 * D'OÙ CETTE FORME : une pastille pleine dans la couleur de la note, le
 * chiffre, et l'HEURE. Pleine, parce que la volatilité tient cette règle
 * depuis le début — ce qui est PLEIN a été posé par la personne, ce qui est
 * CONTOURÉ a été lu dans ses mots. Un relevé « toi » est plein, toujours.
 *
 * L'heure n'est pas une décoration : c'est ce qui empêche de lire le chiffre
 * comme un bilan. « 21:06 · 6 » est un instant ; « 6 » est un verdict.
 */
function marqueRessenti(r) {
  const v = Number(r?.valeur);
  if (!Number.isFinite(v)) return '';
  const h = r?.ts ? fmtTime(r.ts) : null;
  return `<span class="ress fait" style="--c:${noteScaleColor(v)}"
    title="tu as posé ${virgule(v)}/10${h ? ` à ${h}` : ''}"
    ><span class="rpt"></span><b>${v}</b>${
      h ? `<span class="rh">${h}</span>` : ''}</span>`;
}

function echelleMarkup(m, dernier) {
  const deja = RESSENTIS.get(Number(m.id));
  if (deja != null) return marqueRessenti(deja);
  if (!proposerLechelle(m, { dernier: Number(dernier?.id) === Number(m.id),
                             repondus: new Set(RESSENTIS.keys()) })) return '';
  const crans = Array.from({ length: 11 }, (_, v) =>
    `<button class="rcran" data-ressenti="${m.id}" data-valeur="${v}"
       style="--c:${noteScaleColor(v)}" aria-label="${v} sur 10"></button>`).join('');
  return `<div class="ress" role="group" aria-label="Où tu en es, maintenant">
    <span class="rdit faint">si tu veux, pose-le&nbsp;:</span>
    <span class="rcrans">${crans}</span>
  </div>`;
}

/*
 * L'ÉCHELLE QU'ON OUVRE SOI-MÊME.
 *
 * On la CACHE, on ne la re-rend pas : re-peindre la vue viderait le champ de
 * saisie à moitié écrit, et personne ne fait ça à quelqu'un au milieu d'une
 * phrase. C'est aussi pour ça qu'elle est posée dès le rendu plutôt que créée
 * au clic.
 */
function basculerRessentiNow(ouvrir = null) {
  const el = $('#ressnow'), b = $('#ressentiNow');
  if (!el) return;
  const on = ouvrir == null ? el.hidden : ouvrir;
  el.hidden = !on;
  b?.setAttribute('aria-expanded', String(on));
}

async function poserRessentiMaintenant(valeur) {
  basculerRessentiNow(false);
  try {
    const r = await api('/api/releve', { valeur: Number(valeur) });
    if (r?.erreur) throw new Error(r.erreur);
    /*
     * Il s'accroche au dernier message du fil, et c'est le SERVEUR qui dit
     * auquel : la page ne rejoue pas ce calcul. Sans ça, le chiffre
     * s'afficherait sous une bulle et serait enregistré sous une autre le jour
     * où le fil a bougé entre-temps.
     */
    if (r?.messageId != null) {
      // L'heure vient du SERVEUR quand il la donne : c'est lui qui date le relevé.
      RESSENTIS.set(Number(r.messageId), releve({ valeur, ts: r.ts ?? new Date().toISOString() }));
      drawThread();
    }
  } catch (e) {
    toast?.(`Ce ressenti n'a pas été enregistré — ${e.message}`);
  }
}

/*
 * RÉPONDRE À LA QUESTION D'UN GESTE — ET IL ENCHAÎNE.
 *
 * Toucher l'échelle enregistrait le chiffre et s'arrêtait là. Le compagnon
 * venait de demander « comment tu te sens ? », la réponse était en base, et il
 * n'en savait rien : il fallait la lui RÉÉCRIRE au clavier pour qu'il
 * réponde. On répondait donc deux fois à la même question, une fois du doigt
 * et une fois à la main — le geste n'était pas une réponse, c'était une case à
 * cocher avant de répondre.
 *
 * Le chiffre part maintenant par le même tuyau qu'un message, avec le relevé
 * accroché : le serveur le pose sur la question, écrit « 3/10 » comme tour de
 * parole, et le compagnon continue. Un seul geste, une seule réponse.
 */
async function poserRessenti(id, valeur) {
  // On l'affiche AVANT la réponse du serveur : le geste doit se voir tout de
  // suite. Si ça échoue, on retire — mieux vaut une échelle qui revient qu'un
  // chiffre affiché que personne n'a enregistré.
  RESSENTIS.set(Number(id), releve({ valeur, ts: new Date().toISOString() }));
  drawThread();
  const ok = await send({ text: `${Number(valeur)}/10`,
                          ressenti: { messageId: Number(id), valeur: Number(valeur) } });
  if (!ok) {
    RESSENTIS.delete(Number(id));
    drawThread();
  }
}

/*
 * CE QU'IL S'EST DIT AVANT DE REPONDRE.
 *
 * Replie par defaut, et ce n'est pas de la timidite d'interface : une
 * reflexion est un BROUILLON. Elle hesite, elle se reprend, elle formule
 * parfois de travers ce que la reponse dira correctement. Depliee d'office,
 * elle se lirait comme un deuxieme avis -- souvent plus cru que le premier, et
 * sur cette application-la, lu par quelqu'un qui vient de raconter sa soiree.
 *
 * Elle reste montrable, et c'est tout l'interet : quand une reponse tombe a
 * cote, la premiere question est « qu'est-ce qu'il a compris ? », et la
 * reponse est ici.
 */
const PENSEES_OUVERTES = new Set();

function reflexionMarkup(m) {
  if (m.role !== 'pet' || !m.reflexion) return '';
  const ouvert = PENSEES_OUVERTES.has(m.id);
  return `<div class="pensee${ouvert ? ' ouverte' : ''}">
    <button class="penseetete" data-pensee="${m.id}" aria-expanded="${ouvert}">
      <span class="lueur" aria-hidden="true"></span>
      <span>${ouvert ? 'ce qu\'il s\'est dit' : 'il a réfléchi avant de répondre'}</span>
    </button>
    ${ouvert ? `<p class="penseetx">${esc(m.reflexion)}</p>` : ''}
  </div>`;
}

/*
 * REVENIR ICI.
 *
 * Le geste manquait, et il manquait exactement aux moments ou l'on tient le
 * moins a se battre avec une interface : le compagnon vient de retomber
 * hors-ligne et repond a cote, ou l'on se relit une faute une seconde trop
 * tard. Sans lui, il ne restait qu'a ecrire un deuxieme message pour corriger
 * le premier -- et les deux entraient dans la journee.
 *
 * Il n'est propose que sur ses propres messages : rembobiner depuis une reponse
 * du compagnon laisserait la question sans reponse, ce qui n'est pas un etat
 * dans lequel on veut se retrouver.
 */
function rembobMarkup(m) {
  if (m.role !== 'user' || !m.id) return '';
  return `<button class="rembob" data-rembob="${m.id}"
    title="Revenir à ce message : ce qui suit est effacé, et cette phrase revient dans le champ.">revenir ici</button>`;
}

/* ---------- ce que le compagnon a posé pendant qu'il parlait ---------- */

/*
 * Les gestes du tour en cours.
 *
 * Ils ne vivent pas dans le fil : un repère n'est pas une phrase, et l'écrire
 * comme un message ferait croire que le compagnon commente. C'est une carte
 * posée au pied de la conversation, qui dit ce qui a changé dans
 * l'application et donne le moyen d'aller le voir. Elle disparaît au prochain
 * message -- l'endroit où un repère vit pour de bon, c'est la frise.
 */
/*
 * LES OBJECTIFS ONT ETE RETIRES.
 *
 * Le trombone « ce que tu tiens » n'ouvrait rien qu'on remplisse : il listait
 * des resolutions posees dans la conversation, sans case a cocher ni rappel.
 * L'idee etait juste -- et elle reste : ce dont on a du mal a se passer est
 * maintenant un NOEUD de la carte, avec son genre « dependance », relie au
 * reste. Un suivi separe disait « voila ce que tu as decide » ; la carte dit
 * « voila a quoi ca tient », ce qui est la question qu'on se pose vraiment.
 *
 * Rien n'est efface en base : la table `objectifs` et sa route restent, et ce
 * qui y a ete ecrit s'exporte toujours. On retire l'interface et l'outil, pas
 * les donnees -- supprimer est irreversible, cacher ne l'est pas.
 */

let GESTES = [];

/**
 * Ce qu'une correction remplace -- et RIEN D'AUTRE.
 *
 * Une correction de date seule affichait « au lieu de arrêt du traitement · 21
 * août », en recopiant un label identique de part et d'autre du « au lieu de ».
 * L'oeil doit alors comparer deux chaines pour trouver le seul mot qui a bouge.
 * On ne montre donc que le champ qui a change : la date, le label, ou les deux
 * quand les deux ont bouge.
 */
function avantDe(g) {
  const a = g?.avant;
  if (!a) return '';
  const dateAutre = a.date && a.date !== g.date;
  const labelAutre = a.label && a.label !== g.label;
  if (dateAutre && labelAutre) return `au lieu de ${esc(a.label)} · ${fmtDay(a.date)}`;
  if (dateAutre) return `au lieu du ${fmtDay(a.date)}`;
  if (labelAutre) return `au lieu de « ${esc(a.label)} »`;
  return '';
}

function gestesMarkup() {
  if (!GESTES.length) return '';
  /*
   * PAS DE BANDEAU POUR UN MOTIF : il se dit sur la phrase, pas au-dessus du
   * composeur. Detache de ce qui vient d'etre ecrit, « MOTIF RECONNU · 2 fois »
   * annoncait un mecanisme sans dire lequel de ses mots l'avait declenche --
   * alors que la puce, elle, est posee exactement dessous. Deux annonces pour
   * un seul fait, et la plus voyante etait la moins situee.
   */
  return `<div class="gestes">${GESTES.filter(g => g.type !== 'objectif' && g.type !== 'motif').map(g => g.type === 'note'
    ? `<div class="geste note">
         <span class="gicone">${icone('pensee', 20)}</span>
         <div class="gtxt">
           <b>Rangé dans tes notes</b>
           ${/* Le compte de signes, parce que c'est la seule chose qui dit
                 ce qui vient d'etre range sans le recopier dans le fil. */''}
           <span>${g.taille} signes${g.jour ? ` · ${fmtDay(g.jour)}` : g.quand ? ` · ${esc(g.quand)}` : ' · sans date'}
             — ne compte pas comme une journée écrite</span>
         </div>
         ${g.jour ? `<button class="gbtn" data-voir="${g.jour}">${ico('oeil', 12)}voir</button>` : ''}
       </div>`
    : `<div class="geste repere">
         <span class="gicone">${icone(g.theme, 20)}</span>
         <div class="gtxt">
           ${/* UNE CORRECTION DIT CE QU'ELLE CORRIGE. Sans l'état d'avant, elle
                 est indistinguable d'une pose — et on ne peut pas savoir si le
                 compagnon a compris la rectification ou posé un deuxième
                 repère à côté du premier. */''}
           <b>${g.corrige ? 'Repère corrigé' : 'Repère posé'}</b>
           <span>${esc(g.label)} · ${fmtDay(g.date)}${g.corrige && avantDe(g)
             ? ` <span class="gavant">${avantDe(g)}</span>` : ''}</span>
         </div>
         <button class="gbtn" data-voir="${g.date}">${ico('oeil', 12)}voir</button>
       </div>`).join('')}</div>`;
}

/**
 * Aller voir le repère qu'on vient de poser.
 *
 * La date passe par sessionStorage et pas par une variable : le Miroir se rend
 * de façon asynchrone, et surtout la demande doit survivre à un rechargement.
 * Elle est consommée à la lecture -- le halo ne se déclenche qu'une fois, sinon
 * ce n'est plus un signal, c'est une décoration permanente.
 */
/**
 * Poser les gestes sans redessiner le fil.
 *
 * drawThread() reconstruit tout le fil et remet le défilement en bas ; l'appeler
 * pendant que le compagnon écrit couperait sa phrase en cours de frappe.
 */
function dessinerGestes() {
  const th = $('#thread');
  if (!th) return;
  th.querySelector('.gestes')?.remove();
  th.insertAdjacentHTML('beforeend', gestesMarkup());
  th.scrollTop = th.scrollHeight;
  majFil(th);
}

const AURA_CLE = 'bd.aura';
function demanderAura(date) { try { sessionStorage.setItem(AURA_CLE, date); } catch { /* mode privé */ } }

/**
 * La demande n'est consommée QUE si c'est la bonne journée qui s'affiche.
 *
 * Consommer à chaque rendu paraissait plus simple et perdait le halo : le
 * Miroir se rend d'abord sur aujourd'hui, puis sur la date demandée, et le
 * premier rendu mangeait la clé du second. Le halo ne se déclenchait donc
 * jamais — sans erreur, sans trace, juste rien.
 */
function prendreAura(date) {
  try {
    if (sessionStorage.getItem(AURA_CLE) !== date) return false;
    sessionStorage.removeItem(AURA_CLE);
    return true;
  } catch { return false; }
}

/**
 * LE BROUILLON DU COMPOSEUR, GARDÉ EN LOCAL.
 *
 * Ce que tu tapes dans le champ est écrit au fil de la frappe dans le
 * `localStorage` du navigateur — c'est-à-dire sur CE PC, dans CE navigateur, et
 * nulle part ailleurs : aucune requête, aucun serveur, aucune synchro. Si la
 * page est rechargée ou que l'onglet meurt avant l'envoi, la phrase est encore
 * là au retour. À l'envoi (ou sur un champ vidé à la main), on efface.
 *
 * `localStorage` et non `sessionStorage` : le brouillon doit survivre à la
 * fermeture de l'onglet, c'est tout l'intérêt. Chaque accès est sous try/catch
 * car le mode privé peut refuser l'écriture — on perd alors le filet, pas l'app.
 */
/*
 * CHAUFFER LE COMPAGNON AVANT QU'ON LUI PARLE.
 *
 * Le premier message d'une soiree partait a froid : le serveur faisait relire
 * au modele tout son prompt avant la premiere lettre. On le previent donc des
 * qu'on ouvre « Parler » ou qu'on commence a taper. Le serveur decide s'il y a
 * vraiment quelque chose a chauffer (cache encore tiede, pas de modele
 * distant…) ; ici on se contente de ne pas le lui demander a chaque lettre.
 */
let DERNIER_PRECHAUFFAGE = 0;
function prechauffer() {
  if (S?.settings?.chatBackend !== 'anthropic' || Date.now() - DERNIER_PRECHAUFFAGE < 60_000) return;
  DERNIER_PRECHAUFFAGE = Date.now();
  fetch('/api/compagnon/prechauffer', { method: 'POST', headers: enTetes(true), body: '{}' }).catch(() => {});
}

const BROUILLON_CLE = 'bd.brouillon';
const Brouillon = {
  lire() { try { return localStorage.getItem(BROUILLON_CLE) ?? ''; } catch { return ''; } },
  ecrire(v) {
    try {
      if (v) localStorage.setItem(BROUILLON_CLE, v);
      else localStorage.removeItem(BROUILLON_CLE);
    } catch { /* mode privé : pas de filet, tant pis */ }
  },
  effacer() { try { localStorage.removeItem(BROUILLON_CLE); } catch { /* mode privé */ } },
};

/**
 * L'historique est atténué à l'ouverture, et redevient net dès qu'on remonte.
 *
 * C'est ce que fait l'œil de toute façon : en arrivant on regarde le bas, pas
 * le mois dernier. Garder le passé lisible à pleine intensité met la journée en
 * concurrence avec elle-même. Il est là, on le voit, il n'appelle pas.
 *
 * Le seuil est bas — quelques pixels suffisent : le geste de remonter est
 * l'intention, il n'y a pas à la mériter.
 */
/**
 * Les boutons des gestes. Un seul écouteur sur le fil, posé une fois : les
 * cartes vont et viennent à chaque tour, un écouteur par carte fuirait.
 */
function bindGestes(th) {
  if (th.dataset.gestes) return;
  th.dataset.gestes = '1';
  th.addEventListener('click', async e => {
    // Déplier ou replier une réflexion. Sur la bulle en cours, la boîte n'a pas
    // encore d'identifiant : on bascule la classe sur place.
    const pv = e.target.closest('[data-pensee-live]');
    if (pv) {
      pv.closest('.pensee').classList.toggle('ouverte');
      pv.setAttribute('aria-expanded', String(pv.closest('.pensee').classList.contains('ouverte')));
      return;
    }
    const pe = e.target.closest('[data-pensee]');
    if (pe) {
      const id = Number(pe.dataset.pensee);
      if (PENSEES_OUVERTES.has(id)) PENSEES_OUVERTES.delete(id); else PENSEES_OUVERTES.add(id);
      return drawThread();
    }
    const rb = e.target.closest('[data-rembob]');
    if (rb) return rembobiner(Number(rb.dataset.rembob));

    const v = e.target.closest('[data-voir]');
    if (v) {
      demanderAura(v.dataset.voir);
      return ouvrirJour(v.dataset.voir);
    }
    /*
     * UN MECANISME MENE A « MA CARTE », PLUS AUX REGLAGES.
     *
     * Il y menait parce que les motifs y vivaient. Ils ont demenage -- ils sont
     * maintenant a cote de la carte et de la synthese, avec les themes, dans la
     * seule liste de mecanismes -- et ce lien-la etait reste en arriere. Cliquer
     * « urgence a eteindre » sous une phrase qu'on vient d'ecrire ouvrait donc
     * l'onglet des preferences : la reponse a « qu'est-ce qu'il entend par la ? »
     * arrivait entre le timbre des bips et la cle d'API.
     *
     * Et il ne mene pas seulement a la vue : il OUVRE le mecanisme en question.
     * Atterrir sur une liste de huit lignes en ayant clique sur l'une d'elles
     * fait recommencer le geste.
     */
    // L'échelle sous la question : le cran touché pose le relevé.
    const cran = e.target.closest('[data-ressenti]');
    if (cran) return poserRessenti(cran.dataset.ressenti, cran.dataset.valeur);

    const m = e.target.closest('[data-motif]');
    if (m) {
      MIR_THEME = m.dataset.motif ? `motif:${m.dataset.motif}` : null;
      MIRROR_DATE = null;
      view = 'mirror'; syncNav();
      await renderLecture();
      // Après le rendu : la liste peut être sous le pli sur un écran court, et
      // un mécanisme déplié qu'on ne voit pas est un clic sans réponse.
      $('#view').querySelector('.meca.ouvert')
        ?.scrollIntoView({ block: 'center', behavior: 'smooth' });
      return;
    }
  });
}

/**
 * Le fil : replié sur sa fin, ouvert quand on remonte.
 *
 * DEUX SEUILS, PAS UN. Ouvrir demande d'avoir remonté de quarante pixels ;
 * refermer demande d'être revenu au bas exact. Avec un seuil unique, ouvrir
 * fait grandir la boîte, ce qui rapproche mécaniquement du bas, ce qui referme,
 * ce qui rétrécit — le fil clignote sous le curseur.
 *
 * Et on garde l'ancrage : `scrollHeight − scrollTop` avant, restauré après.
 * Sans ça, la boîte grandit sous le texte qu'on était en train de lire et il
 * saute de trois cents pixels au moment précis où on le lisait.
 */
function majFil(th) {
  const deborde = th.scrollHeight > th.clientHeight + 4;
  const duBas = th.scrollHeight - th.scrollTop - th.clientHeight;
  const ouvert = th.classList.contains('ouvert');

  if (!ouvert && duBas > 40) {
    const ancre = th.scrollHeight - th.scrollTop;
    th.classList.add('ouvert');
    th.scrollTop = th.scrollHeight - ancre;
  } else if (ouvert && duBas < 4) {
    th.classList.remove('ouvert');
    th.scrollTop = th.scrollHeight;
  }
  th.classList.toggle('fondu', deborde && !th.classList.contains('ouvert'));
  th.classList.toggle('reading', duBas >= 24);
}

function bindThreadReveal(th) {
  if (th.dataset.reveal) return;      // un seul écouteur, pas un par rendu
  th.dataset.reveal = '1';
  th.addEventListener('scroll', () => majFil(th), { passive: true });
}

/*
 * La bulle en cours d'ecriture. Elle vit hors de `S.messages` : ce message
 * n'existe pas encore en base, et le mettre dans l'etat obligerait chaque
 * redessin du fil a savoir qu'un de ses elements est en train d'etre tape.
 */
let EN_COURS = null;

/** Le point qui pulse s'arrete des la premiere lettre : il a dit ce qu'il avait a dire. */
function finAttente(el) {
  const a = el?.querySelector('.attente');
  if (a) a.remove();
  el?.querySelector('.penseeetat')?.replaceChildren(document.createTextNode('ce qu\'il s\'est dit'));
  el?.querySelector('.pensee')?.classList.remove('vivante');
}

/** Le composeur grandit avec le texte, jusqu'à 160 px. */
function autoSize(el) {
  el.style.height = 'auto';
  el.style.height = Math.min(el.scrollHeight, 160) + 'px';
}

/** Lit un flux SSE renvoyé par fetch et appelle `on(event, data)` par trame. */
async function readSSE(res, on) {
  const reader = res.body.getReader();
  const dec = new TextDecoder();
  let buf = '';
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    buf += dec.decode(value, { stream: true });
    const frames = buf.split('\n\n');
    buf = frames.pop() ?? '';
    for (const f of frames) {
      const ev = f.match(/^event: (.+)$/m)?.[1];
      const raw = f.match(/^data: (.+)$/m)?.[1];
      if (ev && raw) { try { on(ev, JSON.parse(raw)); } catch { /* trame partielle */ } }
    }
  }
}

/* ---------------------------- les pièces jointes ----------------------------

   Une image ou un PDF ne se résume pas en texte sans perdre ce qui compte : une
   ordonnance, un compte rendu, une capture. Ils partent tels quels et le
   compagnon les lit.

   L'original n'est PAS enregistré. Le journal est un fichier SQLite qu'on
   exporte et qu'on emporte ; y coller des mégaoctets de binaire le rendrait
   intransportable pour rien -- ce qui compte dans un compte rendu, le compagnon
   peut le RANGER dans le carnet avec l'outil qu'il a déjà.

   Une image laisse en revanche sa MINIATURE au fil, faite ici avant l'envoi :
   on revoit ce qu'on avait montré, pour quelques dizaines de Ko.

   Les fichiers TEXTE, eux, sont lus ici et collés dans le message : ils sont
   donc gardés comme tout ce qu'on écrit.                                     */

let JOINTES = [];
const PIECE_MAX = 8 * 1024 * 1024;
const BINAIRES = new Set(['image/png', 'image/jpeg', 'image/gif', 'image/webp', 'application/pdf']);
const estTexte = f => /^text\//.test(f.type) || f.type === 'application/json'
  || /\.(md|txt|csv|json|log)$/i.test(f.name);

const lireBase64 = f => new Promise((ok, ko) => {
  const r = new FileReader();
  r.onload = () => ok(String(r.result).split(',')[1] ?? '');
  r.onerror = () => ko(new Error(`« ${f.name} » n'a pas pu être lu.`));
  r.readAsDataURL(f);
});

/*
 * LA MINIATURE D'UNE IMAGE — 640 px sur le grand côté, en WebP.
 *
 * Faite ici parce que le serveur n'a aucune bibliothèque d'image, et qu'il n'en
 * a pas besoin : le navigateur sait déjà décoder et réduire. Si le WebP n'est
 * pas disponible (vieux Safari), on retombe sur du JPEG, sur fond blanc — un
 * PNG transparent en JPEG sortirait sur du noir. Rien ne bloque l'envoi si ça
 * échoue : l'image part au compagnon, elle ne restera juste pas au fil.
 */
const APERCU_COTE = 640;
const APERCU_MAX = 380 * 1024;

async function miniature(f) {
  try {
    const img = await createImageBitmap(f);
    const k = Math.min(1, APERCU_COTE / Math.max(img.width, img.height));
    const w = Math.max(1, Math.round(img.width * k)), h = Math.max(1, Math.round(img.height * k));
    for (const [type, q] of [['image/webp', 0.8], ['image/jpeg', 0.82]]) {
      const c = document.createElement('canvas');
      c.width = w; c.height = h;
      const g = c.getContext('2d');
      if (type === 'image/jpeg') { g.fillStyle = '#fff'; g.fillRect(0, 0, w, h); }
      g.drawImage(img, 0, 0, w, h);
      const b = await new Promise(ok => c.toBlob(ok, type, q));
      if (b && b.type === type && b.size <= APERCU_MAX) {
        img.close?.();
        return { media: type, donnees: await lireBase64(b), url: URL.createObjectURL(b) };
      }
    }
    img.close?.();
  } catch { /* pas de miniature : l'image part quand même */ }
  return null;
}

async function joindre(liste) {
  for (const f of [...(liste ?? [])]) {
    if (JOINTES.length >= 5) { toast('Cinq pièces au maximum.'); break; }
    if (f.size > PIECE_MAX) { toast(`« ${f.name} » dépasse 8 Mo.`); continue; }
    try {
      if (estTexte(f)) {
        JOINTES.push({ nom: f.name, media: 'texte', texte: (await f.text()).slice(0, 40000) });
      } else if (BINAIRES.has(f.type)) {
        const ap = f.type.startsWith('image/') ? await miniature(f) : null;
        JOINTES.push({ nom: f.name, media: f.type, donnees: await lireBase64(f),
                       ...(ap ? { apercu: { media: ap.media, donnees: ap.donnees }, url: ap.url } : {}) });
      } else {
        toast(`« ${f.name} » : format non lu (images, PDF, texte).`);
      }
    } catch (err) { toast(err.message); }
  }
  dessinerJointes();
}

function dessinerJointes() {
  const el = $('#jointes');
  if (!el) return;
  el.hidden = !JOINTES.length;
  el.innerHTML = JOINTES.map((p, i) => `<span class="jointe" data-t="${p.media === 'texte' ? 'texte' : p.media === 'application/pdf' ? 'pdf' : 'image'}">
    ${p.url ? `<img src="${esc(p.url)}" alt="">` : ''}<b>${esc(p.nom)}</b>
    <button data-dejoindre="${i}" aria-label="Retirer ${esc(p.nom)}">×</button>
  </span>`).join('');
}

/* =====================================================================
 * LA DICTÉE, CÔTÉ PAGE.
 *
 * Un clic : on écoute. Un second : on s'arrête, le son part à Machi Tool
 * (127.0.0.1, avec la clé de la passerelle), le texte revient et se pose au
 * curseur. Échap annule sans rien envoyer. Rien ne part tout seul au
 * compagnon : on relit, on corrige, on envoie.
 *
 * Le modèle n'est pas là la première fois : Machi Tool le reprend à Handy s'il
 * l'a, sinon il le télécharge — ce qu'on demande AVANT, avec sa taille.
 * ===================================================================== */
let DICTEE_EN_COURS = null;

function marquerMicro(etat, titre) {
  const b = $('#micro');
  if (!b) return;
  if (etat) b.dataset.etat = etat; else delete b.dataset.etat;
  b.setAttribute('aria-pressed', String(etat === 'ecoute'));
  b.dataset.tip = titre ?? (etat === 'ecoute' ? 'Je t’écoute — clique pour arrêter, Échap pour annuler'
    : etat === 'transcrit' ? 'Machi Tool écrit ce que tu as dit…'
    : 'Dicter — la voix reste sur ton PC (Machi Tool)');
  // L'infobulle est lue au survol : si elle est ouverte sur le micro, elle suit
  // l'état — sinon « Machi Tool écrit… » resterait affiché une fois le texte arrivé.
  const tip = $('#tip');
  if (tip?.classList.contains('on') && b.matches(':hover')) tip.textContent = b.dataset.tip;
}

const versMachiTool = (u, opts = {}, ms = 4000) => {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), ms);
  return fetch(u, { ...opts, signal: ctrl.signal }).finally(() => clearTimeout(t));
};

async function basculerDictee() {
  if (DICTEE_EN_COURS) return finirDictee();
  const etatBouton = $('#micro')?.dataset.etat;
  if (etatBouton === 'transcrit' || etatBouton === 'prepare') return;

  let mt;
  try { mt = await api('/api/passerelle/local'); } catch { mt = null; }
  if (!mt?.cle) {
    return toast('La dictée passe par Machi Tool : crée d’abord la clé dans Réglages › La passerelle.', { duree: 4500 });
  }
  const h = { 'X-Machitool-Cle': mt.cle };
  let etat;
  try {
    // Dix secondes et pas quatre : une première réponse de Machi Tool peut
    // tomber pendant qu'il fait autre chose (un relevé, une synchro).
    const r = await versMachiTool(mt.url + '/dictee', { headers: h }, 10000);
    if (r.status === 404) return toast('Mets Machi Tool à jour (1.26 ou plus) pour dicter.', { duree: 4500 });
    if (r.status === 401) return toast('Machi Tool refuse la clé de la passerelle.', { duree: 4000 });
    if (r.status === 403) return toast('Machi Tool ne reconnaît pas ce site — vérifie ses origines autorisées.', { duree: 5000 });
    etat = await r.json();
  } catch (err) {
    /* DEUX PANNES QUI NE SE RÉPARENT PAS PAREIL. Trop lent : il est là,
       réessayer suffit. Injoignable : sans doute pas lancé — on le relance
       par son lien, comme le fait déjà la synchro. */
    if (err?.name === 'AbortError') {
      return toast('Machi Tool met du temps à répondre — réessaie dans un instant.', { duree: 4500 });
    }
    lancerApp();
    return toast('Machi Tool ne répond pas : je tente de le lancer. Réessaie dans quelques secondes. '
               + 'Si Chrome demande l’accès aux applis de cet appareil, accepte.', { duree: 7000 });
  }
  if (!etat.moteur) return toast('Cette version de Machi Tool n’a pas le moteur de dictée — mets-la à jour.', { duree: 4500 });

  if (etat.etat !== 'pret') {
    if (etat.etat !== 'preparation') {
      const question = etat.handy
        ? 'Machi Tool va reprendre le modèle de dictée de Handy, déjà sur ton PC — rien à télécharger. On y va ?'
        : `Pour dicter, Machi Tool doit télécharger une fois le modèle de reconnaissance vocale (${etat.taille_mo ?? 456} Mo). `
          + 'Il reste sur ton PC, et ta voix n’en sort jamais. Lancer le téléchargement ?';
      if (!confirm(question)) return;
      try { await versMachiTool(mt.url + '/dictee/preparer', { method: 'POST', headers: h }); }
      catch { return toast('Machi Tool n’a pas pu lancer la préparation.'); }
    }
    return suivrePreparation(mt);
  }
  return commencerDictee(mt);
}

async function suivrePreparation(mt) {
  marquerMicro('prepare', 'Préparation du modèle de dictée…');
  for (;;) {
    await new Promise(r => setTimeout(r, 1500));
    const b = $('#micro');
    if (!b) return;                                   // on a changé de vue
    let e;
    try { e = await (await versMachiTool(mt.url + '/dictee', { headers: { 'X-Machitool-Cle': mt.cle } })).json(); }
    catch { marquerMicro(null); return toast('Machi Tool ne répond plus.'); }
    b.style.setProperty('--progres', String(e.progres ?? 0));
    if (e.etat === 'pret') { marquerMicro(null); return toast('La dictée est prête — clique sur le micro et parle.', { duree: 3500 }); }
    if (e.etat === 'erreur') { marquerMicro(null); return toast(`Le modèle n’a pas pu s’installer : ${e.message || 'erreur inconnue'}`, { duree: 5000 }); }
    marquerMicro('prepare', `Modèle de dictée : ${Math.round((e.progres ?? 0) * 100)} %`);
  }
}

/* Le processeur qui recopie le son du micro, morceau par morceau. Chargé par
   une URL locale : un fichier de plus à servir pour quinze lignes n'apporte rien. */
const PRISE_DE_SON = `registerProcessor('prise-de-son', class extends AudioWorkletProcessor {
  process(entrees) { const c = entrees[0] && entrees[0][0]; if (c) this.port.postMessage(c.slice(0)); return true; }
});`;

async function commencerDictee(mt) {
  let flux;
  try {
    flux = await navigator.mediaDevices.getUserMedia({
      audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true, autoGainControl: true } });
  } catch {
    return toast('Le navigateur n’a pas donné accès au micro.', { duree: 4000 });
  }
  let ctx, source;
  try {
    ctx = new AudioContext({ sampleRate: FREQ });
    source = ctx.createMediaStreamSource(flux);
  } catch {
    // Firefox refuse de relier un micro à 48 kHz à un contexte à 16 kHz : on
    // capte à la fréquence native et on ramène à 16 kHz à la fin.
    try { await ctx?.close(); } catch { /* déjà fermé */ }
    ctx = new AudioContext();
    source = ctx.createMediaStreamSource(flux);
  }
  const url = URL.createObjectURL(new Blob([PRISE_DE_SON], { type: 'application/javascript' }));
  try { await ctx.audioWorklet.addModule(url); } finally { URL.revokeObjectURL(url); }
  const noeud = new AudioWorkletNode(ctx, 'prise-de-son');
  const morceaux = [];
  noeud.port.onmessage = e => morceaux.push(e.data);
  // Relié à une sortie muette : un nœud que rien ne tire n'est jamais appelé.
  const muet = ctx.createGain();
  muet.gain.value = 0;
  source.connect(noeud).connect(muet).connect(ctx.destination);

  DICTEE_EN_COURS = { mt, flux, ctx, noeud, morceaux, freq: ctx.sampleRate,
                      minuteur: setTimeout(() => finirDictee(), MAX_S * 1000) };
  marquerMicro('ecoute');
}

async function finirDictee({ annuler = false } = {}) {
  const d = DICTEE_EN_COURS;
  if (!d) return;
  DICTEE_EN_COURS = null;
  clearTimeout(d.minuteur);
  d.flux.getTracks().forEach(t => t.stop());        // le voyant du micro s'éteint tout de suite
  try { d.noeud.disconnect(); await d.ctx.close(); } catch { /* déjà fermé */ }
  if (annuler) { marquerMicro(null); return toast('Dictée annulée.'); }

  const son = reechantillonner(recoller(d.morceaux), d.freq);
  d.morceaux.length = 0;
  if (son.length < FREQ * 0.3) { marquerMicro(null); return; }   // un clic, pas une phrase
  marquerMicro('transcrit');
  try {
    const r = await versMachiTool(d.mt.url + '/dictee', {
      method: 'POST',
      headers: { 'X-Machitool-Cle': d.mt.cle, 'Content-Type': 'audio/wav' },
      body: wavDe([son])
    }, 120000);
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(j.erreur ?? `Machi Tool a répondu ${r.status}`);
    if (!j.texte) return toast('Je n’ai rien entendu.');
    const input = $('#input');
    if (!input) return;
    const { valeur, curseur } = inserer(input.value, input.selectionStart, input.selectionEnd, j.texte);
    input.value = valeur;
    input.focus();
    input.setSelectionRange(curseur, curseur);
    autoSize(input);
  } catch (err) {
    /* « Failed to fetch » brut, c'est la connexion coupée en pleine requête :
       jusqu'à Machi Tool 1.26.1, le moteur tournait DANS l'application et
       l'emportait en tombant. Depuis 1.26.2 il tourne à part, et une panne
       revient ici en phrase claire (503) au lieu de couper la connexion. */
    const coupe = err instanceof TypeError;
    toast(err?.name === 'AbortError' ? 'Machi Tool a mis trop longtemps à répondre.'
      : coupe ? 'La connexion à Machi Tool s’est coupée pendant la transcription. S’il s’est fermé, '
              + 'relance-le : la version 1.26.2 isole le moteur de dictée pour que ça n’arrive plus.'
      : String(err?.message ?? err), { duree: 7000 });
  } finally {
    marquerMicro(null);
  }
}

document.addEventListener('keydown', e => {
  if (e.key === 'Escape' && DICTEE_EN_COURS) { e.preventDefault(); finirDictee({ annuler: true }); }
});

/**
 * ENVOYER — au clavier, ou d'un geste sur l'échelle.
 *
 * `force` est le second chemin : `{ text, ressenti }`. Il ne lit pas le champ
 * de saisie et ne le vide pas — quelqu'un peut être en train d'écrire une
 * phrase pendant qu'il touche l'échelle, et lui effacer sous les doigts serait
 * la punir d'avoir répondu.
 *
 * Rend `true` si le tour est allé au bout : l'appelant peut alors défaire son
 * affichage optimiste si le serveur a refusé.
 */
async function send(force = null) {
  const input = $('#input');
  let text = force ? String(force.text ?? '') : input.value.trim();
  if (!force && !text && !JOINTES.length) return false;
  let echoue = false;

  /*
   * Le texte des fichiers texte est COLLE au message.
   *
   * C'est ce qui fait qu'un compte rendu reste lisible dans le fil six mois
   * plus tard, alors qu'une image du meme compte rendu n'aurait laisse qu'un
   * nom de fichier. Les fichiers texte n'ont aucune raison d'etre traites comme
   * des pieces : ce sont des mots, et ce produit garde les mots.
   */
  const textes = force ? [] : JOINTES.filter(p => p.media === 'texte');
  if (textes.length) {
    text = [text, ...textes.map(p => `\n\n— ${p.nom} —\n${p.texte}`)].join('').trim();
  }
  const pieces = force ? [] : JOINTES.filter(p => p.media !== 'texte')
    .map(p => ({ nom: p.nom, media: p.media, donnees: p.donnees,
                 ...(p.apercu ? { apercu: p.apercu } : {}) }));
  const noms = pieces.map(p => p.nom);
  // Pour la bulle optimiste : l'image s'affiche tout de suite, depuis la mémoire
  // du navigateur, avant que le serveur ait rendu la sienne.
  const locales = force ? [] : JOINTES.filter(p => p.url).map(p => ({ nom: p.nom, url: p.url }));
  if (!force) {
    JOINTES = [];
    dessinerJointes();
    input.value = '';
    input.style.height = 'auto';
    Brouillon.effacer();   // la phrase est partie : le brouillon n'a plus lieu d'être
  }
  $('#send').disabled = true;
  PetTalk.stop();
  Parole.stop();

  GESTES = [];                        // les gestes du tour précédent ont fait leur temps
  FRAIS = new Set();                  // et les motifs qu'il avait reconnus aussi
  // affichage optimiste : ce que tu écris apparaît tout de suite
  S.messages.push({ ts: new Date().toISOString(), date: S.today, role: 'user',
                    text: text || noms.map(n => `[${n}]`).join(' '),
                    ...(locales.length ? { pieces: locales } : {}) });
  drawThread();

  let typing = null;

  try {
    const res = await fetch('/api/message/stream', {
      method: 'POST',
      headers: enTetes(true),
      /*
       * PAS DE DATE : C'EST LE SERVEUR QUI SAIT QUELLE JOURNEE ON EST.
       *
       * Elle commence au lever, pas a minuit, et l'onglet peut etre reste
       * ouvert toute la nuit. La date envoyee d'ici serait celle du chargement
       * de la page — et un message ecrit a 9 h se rangerait dans la soiree de
       * la veille. Le serveur renvoie celle qu'il a retenue, dans `done`.
       */
      body: JSON.stringify({ text, pieces, ressenti: force?.ressenti ?? null })
    });
    if (!res.ok || !res.body) throw new Error(`HTTP ${res.status}`);

    await readSSE(res, (ev, data) => {
      if (ev === 'error') { echoue = true; toast(data.error); return; }

      if (ev === 'user') {
        S.messages = data.messages;
        RESSENTIS = new Map((data.ressentis ?? []).map(r => [Number(r.message_id), releve(r)]));
        majCouts(data.couts);
        drawThread();
        /*
         * LA BULLE EXISTE AVANT LA PREMIERE LETTRE.
         *
         * Elle s'ouvre sur un point qui pulse. Entre l'envoi et le premier mot
         * il peut s'ecouler plusieurs secondes -- davantage quand le compagnon
         * pose un repere en chemin -- et ce blanc-la, sur une application ou
         * l'on vient de raconter quelque chose de difficile, se lit comme
         * « il n'a rien reçu ». Un signe qui bouge dit « il est là », ce qui
         * est le minimum qu'on doive a quelqu'un qui attend.
         */
        const th = $('#thread');
        const el = document.createElement('div');
        el.className = 'msg pet encours';
        el.innerHTML = `<div class="pensee vivante" hidden>
            <button class="penseetete" data-pensee-live aria-expanded="false">
              <span class="lueur" aria-hidden="true"></span><span class="penseeetat">il réfléchit</span>
            </button>
            <p class="penseetx"></p>
          </div>
          <span class="attente" aria-label="Il réfléchit"><i></i><i></i><i></i></span>
          <span class="tx"></span>`;
        th.appendChild(el);
        EN_COURS = el;
        th.scrollTop = th.scrollHeight;
        majFil(th);
        Blip.reset();
        if (voixParlee()) Parole.debut(S.settings);
        typing = PetTalk.startStream($('#art'), el.querySelector('.tx'),
                                     { onChar: speakChar, onPremier: () => finAttente(el) });
        return;
      }

      /*
       * La reflexion arrive AVANT la reponse, et se pousse toute seule vers le
       * bas : on suit la derniere ligne comme on suit un curseur, sans avoir a
       * la lire -- c'est le fait qu'elle bouge qui informe, pas son contenu.
       */
      if (ev === 'pense') {
        if (!EN_COURS) return;
        const box = EN_COURS.querySelector('.pensee');
        const tx = EN_COURS.querySelector('.penseetx');
        box.hidden = false;
        tx.textContent += data.text;
        if (!box.classList.contains('ouverte')) tx.scrollTop = tx.scrollHeight;
        $('#thread').scrollTop = $('#thread').scrollHeight;
        return;
      }

      // Un geste arrive pendant que le compagnon parle : la marque apparaît
      // en même temps que la phrase qui la mentionne, pas plusieurs secondes
      // après, où elle aurait l'air d'être tombée toute seule.
      if (ev === 'geste') {
        // Un motif reconnu ne pose plus de bandeau : il marque sa puce, qui
        // apparaitra sur la phrase au rendu du fil, en fin de tour.
        if (data.type === 'motif') { if (data.id) FRAIS.add(data.id); return; }
        GESTES.push(data);
        dessinerGestes();
        return;
      }

      if (ev === 'delta') {
        PetTalk.feed(data.text);
        Parole.nourrir(data.text);       // sans effet hors voix parlée
        $('#thread').scrollTop = $('#thread').scrollHeight;
        return;
      }

      if (ev === 'done') {
        PetTalk.endStream();
        Parole.fin();
        finAttente(EN_COURS);
        if (data.usage) { S.usage = data.usage; syncGauge(); }
        if (data.exhausted) toast("Enveloppe de jetons épuisée — le compagnon répond hors-ligne.");
        S.messages = data.messages;
        RESSENTIS = new Map((data.ressentis ?? []).map(r => [Number(r.message_id), releve(r)]));
        majCouts(data.couts);
        if (data.motifs) S.motifs = data.motifs;
        // La journée que le serveur a retenue pour ce message. Elle peut avoir
        // changé depuis l'ouverture de la page : « aujourd'hui » commence au
        // lever, et on a pu se lever pendant que l'onglet était ouvert.
        if (data.jour) S.today = data.jour;
        // Le décor suit la conversation. Il ne changeait qu'au rechargement de
        // la page : on pouvait parler d'un deuil pendant une heure devant le
        // même fond neutre, et découvrir la pyramide le lendemain, sur une
        // conversation qui n'avait plus rien à voir.
        if (data.ambiance) { S.ambiance = data.ambiance; syncAmbiance(); }

        if (data.refused) {
          toast('Le modèle a décliné — le compagnon hors-ligne a pris la main.');
          showHelpline();
        } else if (data.degraded) {
          /*
           * PAS DE TRONCATURE. Elle coupait à soixante signes, c'est-à-dire
           * pile avant la phrase utile : on lisait
           * « (400 {"type":"error","error":{"type":"invalid_request_error", »
           * et pas un mot de ce que l'API reprochait. Le serveur envoie
           * maintenant une phrase française déjà lisible — la couper serait
           * refaire la même chose sur un texte plus court.
           */
          toast(`Modèle injoignable — repli hors-ligne. ${data.degraded}`, { duree: 9000 });
        }
      }
    });

    await typing;
    EN_COURS = null;
    drawThread();                       // repose les horodatages définitifs
  } catch (err) {
    PetTalk.stop();
  Parole.stop();
    EN_COURS = null;
    echoue = true;
    toast(String(err.message));
  } finally {
    const b = $('#send');
    if (b) b.disabled = false;
    // On ne reprend pas le curseur quand la réponse est partie d'un geste : la
    // personne n'était pas dans le champ, l'y projeter ferait sauter la vue.
    if (!force) $('#input')?.focus();
  }
  return !echoue;
}

/*
 * REMBOBINER.
 *
 * Deux choses la rendent sure sans qu'elle ait besoin d'une boite de dialogue :
 * on dit combien de messages partent, et le message vise revient dans le
 * composeur. Ce qui disparait de la base reapparait donc dans le champ ou l'on
 * ecrit -- il n'y a pas d'instant ou la phrase n'existe nulle part.
 *
 * L'etat entier est relu apres coup. Le rembobinage change le texte d'une
 * journee, donc le compte des journees ecrites, donc la reference, donc le
 * decor : recoller ces morceaux un par un cote client, c'est se garantir qu'un
 * d'entre eux finira par mentir.
 */
async function rembobiner(id) {
  const msg = S.messages.find(m => m.id === id);
  if (!msg) return;
  const apres = S.messages.filter(m => (Date.parse(m.ts) || 0) > (Date.parse(msg.ts) || 0)).length;
  if (apres && !confirm(
      `Revenir à ce message ?\n\n${apres} message${apres > 1 ? 's' : ''} qui ${apres > 1 ? 'suivent' : 'suit'} `
      + `${apres > 1 ? 'seront effacés' : 'sera effacé'}. Ta phrase revient dans le champ pour que tu la réécrives.`)) {
    return;
  }
  PetTalk.stop();
  Parole.stop();
  try {
    const r = await api('/api/message/rembobiner', { id });
    S = await api('/api/state');
    GESTES = [];
    FRAIS = new Set();
    drawThread();
    syncHeader();
    syncGauge();
    syncAmbiance();
    const input = $('#input');
    if (input && r.texte) {
      input.value = r.texte;
      autoSize(input);
      input.focus();
      // Le curseur au bout : on revient corriger la fin d'une phrase bien plus
      // souvent qu'on ne revient la reecrire depuis le debut.
      input.setSelectionRange(r.texte.length, r.texte.length);
    }
    toast(r.supprimes > 1 ? `${r.supprimes} messages retirés.` : 'Message retiré.');
  } catch (err) {
    toast(err.message);
  }
}

/**
 * Si le modèle décline, on ne laisse pas un blanc. Le numéro d'aide devient
 * visible sur la page où la personne est déjà en train d'écrire.
 */
function showHelpline() {
  if ($('#helpline')) return;
  const el = document.createElement('div');
  el.className = 'helpline';
  el.id = 'helpline';
  el.innerHTML = "Si tu as besoin de parler à quelqu'un maintenant : <b>3114</b>, gratuit, 24h/24, partout en France.";
  $('#thread')?.after(el);
}

/* ---------------------------------------------------------------------
 * IL N'Y A PLUS DE PANNEAU « TU AS DEJA ECRIT CA » DANS « PARLER ».
 *
 * Il cherchait dans le corpus pendant la frappe et posait sous le composeur les
 * journees qui ressemblaient a ce qu'on etait en train d'ecrire. C'etait juste,
 * et c'etait au mauvais endroit : on raconte sa soiree a quelqu'un, et
 * l'application affiche par-dessous « tu as deja ecrit ca » avec les dates. La
 * remarque est vraie et personne ne l'a demandee — c'est le ton d'une machine
 * qui coche, pas de quelqu'un en face.
 *
 * La recherche existe toujours, a l'identique. Elle part maintenant vers le
 * COMPAGNON, dans son contexte, et c'est lui qui decide s'il la rend — quand
 * quelqu'un dit que ca n'arrive jamais, quand il croit que c'est la premiere
 * fois, quand il cherche ce qui avait marche. Voir echoBlock() dans chat.js.
 *
 * Le Miroir garde son « tu as deja ecrit ca » : c'est une surface de
 * restitution, on y va pour ca.
 * ------------------------------------------------------------------- */

/**
 * Premier lancement : aucune donnée. On ne montre pas une page vide avec des
 * tirets — on dit ce qui manque et par où commencer.
 */
function renderNoData(why) {
  $('#view').innerHTML = `<div class="card" style="display:flex;align-items:center;gap:20px;flex-wrap:wrap">
    <div style="width:84px;height:84px;flex:none">${petMarkup(S.settings, S.ambiance)}</div>
    <div style="flex:1;min-width:240px">
      <h2 style="margin:0 0 5px">Rien à afficher</h2>
      <p class="sub" style="margin:0 0 13px">${esc(why)}</p>
      <div style="display:flex;gap:9px;flex-wrap:wrap">
        <button class="btn primary" data-goview="tonight">${ico('crayon')}Noter aujourd'hui</button>
      </div>
      <p class="faint" style="font-size:12px;margin:13px 0 0">
        Si tu as déjà un historique dans un tableur :
        <span class="mono">node server/import-csv.js ton-export.csv</span>
      </p>
    </div>
  </div>`;
  $('#view').onclick = e => {
    const v = e.target.closest('[data-goview]');
    if (v) go(v.dataset.goview);
  };
}

/* ============================= vue : année =============================

   Trois lectures des memes notes, chacune avec son metier :
     - la grille  : ou etaient les journees
     - l'ecart quotidien : signe(x)·x²/2,5, l'expansion qui fait ressortir les extremes
     - le cumul   : somme des ecarts LINEAIRES a l'etalon, dont la pente est lisible
   Le carre sert au quotidien, le lineaire au cumul. Cumuler le carre ecrase la forme.
                                                                          */

let SERIES = null;
let CARNET = { notes: [], compte: { total: 0, datees: 0, libres: 0 } };
let FRISE = null;
// « journal » par defaut : c'est le cadre qui partage l'axe de la courbe, donc
// celui ou un repere tombe sur l'inflexion qu'il explique. « vie » reste a un
// clic pour aller voir l'avant-journal.
let FRISE_CADRE = 'journal';
/*
 * LE CUMUL SE COMPTE CONTRE LA REFERENCE GLISSANTE, ET RIEN D'AUTRE.
 *
 * Il y avait le choix : etalon fixe, ou mediane glissante des 365 jours
 * precedents. L'etalon fixe compare quatre ans de journees a une meme
 * constante -- c'est la formule du tableur d'origine, avec le defaut de son
 * epoque : quelqu'un dont la vie a change en 2024 lit encore ses journees de
 * 2026 a l'aune de 2022. Personne ne choisissait jamais ce mode-la, et le
 * proposer demandait deux boutons et un champ de nombre au-dessus de la courbe.
 *
 * Le choix est retire. La glissante repond a la question qu'on se pose --
 * « ou j'en suis par rapport a la periode qui m'entoure » -- et une commande
 * qu'on n'utilise pas n'est pas une liberte, c'est trois objets de plus a
 * comprendre avant d'atteindre le dessin.
 */
const CUM_KEY = 'cumDeltaRef';

/*
 * LA FENETRE DU CUMUL.
 *
 * Le cumul est une somme depuis le premier jour. Sur quatre ans, sa pente dit
 * une chose vraie mais lointaine, et la derniere saison y est invisible : elle
 * fait trois pixels au bout d'une courbe qui en fait mille.
 *
 * Une fenetre repart de zero a son debut. « Sur les trente derniers jours, ou
 * est-ce que je suis par rapport a mon etalon » est une question differente de
 * « sur quatre ans », et c'est celle qu'on se pose le plus souvent.
 *
 * La soustraction est exacte : cumul[i] - cumul[i0-1] EST la somme sur la
 * fenetre, parce que c'est la meme somme. On ne recalcule rien cote navigateur
 * -- deux arithmetiques pour le meme chiffre finissent toujours par diverger.
 *
 * Les bornes sont en JOURS CALENDAIRES, pas en indices : « 30 j » doit vouloir
 * dire trente jours, pas trente journees ecrites, sinon la fenetre s'etire
 * silencieusement sur six mois quand on a peu ecrit.
 */
const FENETRES = [['7j', 7, '7 j'], ['30j', 30, '30 j'], ['365j', 365, '1 an'], ['tout', null, 'tout']];
let CUMWIN = 'tout';
/*
 * QUELLE COURBE ON REGARDE.
 *
 * L'onglet empilait quatre graphes : la grille, les nuits, l'écart quotidien,
 * le cumul. Or trois d'entre eux lisent la MÊME fenêtre — et deux lisent
 * carrément la même série, à deux intégrations près : l'écart d'un jour, et
 * la somme de ces écarts. Empilés, on descend devant trois courbes pour
 * arriver à celle qu'on venait voir, et on n'en compare aucune : elles ne
 * sont jamais toutes les deux sous les yeux.
 *
 * Ce sont des ALTERNATIVES, pas une suite. Un sélecteur le dit, et rend à
 * chacune toute la largeur. La grille reste au-dessus : elle est l'année
 * elle-même, pas une lecture de l'année.
 */
let COURBE = 'jour';       // jour | cumul | nuits

/** Le libellé humain de la fenêtre courante. */
function libFenetre() {
  const f = FENETRES.find(x => x[0] === CUMWIN) ?? FENETRES.at(-1);
  return f[1] === null ? 'tout le journal' : `les ${f[1]} derniers jours`;
}

/**
 * LA FENÊTRE, EN INDICE ET EN DATES.
 *
 * L'indice sert à couper les séries ; les DATES servent à cadrer les dessins.
 * Les deux ne disent pas la même chose et c'est tout le sujet : sur « 30 j »
 * avec douze journées écrites, l'indice donne douze points et les bornes
 * donnent trente jours. Cadrer sur les points faisait mentir le libellé — on
 * lisait « les 30 derniers jours » au-dessus d'un dessin qui en couvrait douze,
 * étalés sur toute la largeur — et surtout, la frise en dessous cadrait, elle,
 * sur de vraies dates : les deux ne pouvaient pas s'aligner.
 *
 * Les bornes gagnent. Trente jours font trente jours, les trous se voient, et
 * les trois dessins reçoivent le même domaine.
 */
function fenetreCumul() {
  const f = FENETRES.find(x => x[0] === CUMWIN) ?? FENETRES.at(-1);
  /*
   * LA FENÊTRE FINIT AUJOURD'HUI, PAS À LA DERNIÈRE NOTE.
   *
   * « Les 30 derniers jours » veut dire les trente derniers jours. Finir à la
   * dernière journée notée décalait la fenêtre en arrière dès qu'on avait deux
   * jours de retard — et un repère posé aujourd'hui tombait hors du cadre, donc
   * disparaissait d'Année sans rien dire. La queue vide, elle, se voit : c'est
   * exactement l'information « tu n'as pas noté depuis deux jours ».
   */
  const dernier = SERIES.date.at(-1);
  const fin = S?.today && S.today > dernier ? S.today : dernier;
  if (f[1] === null) {
    return { i0: 0, jours: null, debut: SERIES.date[0], fin };
  }
  const depuis = dayShift(fin, -(f[1] - 1));
  const i0 = SERIES.date.findIndex(d => d >= depuis);
  return { i0: i0 < 0 ? SERIES.date.length - 1 : i0, jours: f[1], debut: depuis, fin };
}

async function renderYear(year) {
  if (!S.stats.days) return renderNoData('Les courbes ont besoin de journées notées.');
  year = year ?? Number(S.stats.lastDate.slice(0, 4));
  /*
   * LES SIX DEMANDES PARTENT ENSEMBLE.
   *
   * Elles partaient l'une après l'autre : chacune attendait la réponse de la
   * précédente sans en avoir besoin. Le serveur répond en quelques
   * millisecondes, mais chaque attente coûte un aller-retour réseau — six en
   * file, plus d'une seconde depuis la France vers l'hébergeur, à chaque
   * ouverture de l'onglet. Ensemble, elles en coûtent un.
   */
  const [ser, carnet, frise, grid, fonct, nuits] = await Promise.all([
    SERIES ?? api('/api/series'),
    api('/api/carnet'),
    api('/api/frise'),
    api(`/api/year?year=${year}`),
    FONCT_AN ?? api('/api/fonctionnements?jours=400').catch(() => null),
    NUITS ?? api('/api/nuits?jours=730').catch(() => null)
  ]);
  SERIES = ser; CARNET = carnet; FRISE = frise; FONCT_AN = fonct; NUITS = nuits;
  /* Les bascules de « comment ça marche chez toi », posées sur leurs jours : une
     date où le sommeil ou la note a changé de niveau se voit sur la grille. Pas
     les autres fonctionnements — un rythme ou un lien n'ont pas de jour. */
  const bascules = new Map();
  for (const it of FONCT_AN?.items ?? []) if (it.type === 'bascule') bascules.set(it.date, [...(bascules.get(it.date) ?? []), it]);

  const FEN = fenetreCumul();
  const CUM0 = FEN.i0;
  const base = CUM0 > 0 ? SERIES[CUM_KEY][CUM0 - 1] : 0;
  const cumX = SERIES.date.slice(CUM0);
  const cumY = SERIES[CUM_KEY].slice(CUM0).map(v => Math.round((v - base) * 1000) / 1000);
  const drift = cumY.length ? cumY.at(-1) / cumY.length : 0;
  /*
   * LE DOMAINE PARTAGÉ. Un seul objet, passé aux trois dessins : le quotidien,
   * le cumul, la frise. C'est lui qui fait que le 1er juin est au même endroit
   * dans les trois — pas la chance, pas trois réglages à garder d'accord.
   */
  const DOM = { debut: FEN.debut, fin: FEN.fin };

  /*
   * Les annees que la fenetre couvre, et rien d'autre. C'est ce qui empeche la
   * grille de contredire les deux courbes en dessous : sur « 30 j », proposer
   * 2022 laisserait regarder une grille de 2022 au-dessus d'un cumul du mois
   * dernier, en croyant lire la meme periode.
   */
  const anneesFenetre = [...new Set(cumX.map(d => d.slice(0, 4)))];
  if (!anneesFenetre.includes(String(year))) year = Number(anneesFenetre.at(-1) ?? year);

  $('#view').innerHTML = `
    <div class="stack">
      ${/*
         * UNE SEULE FENETRE POUR LES TROIS.
         *
         * Il y en avait trois : les annees au-dessus de la grille, « annee /
         * tout » au-dessus du quotidien, et « 7 j / 30 j / 1 an / tout »
         * au-dessus du cumul. Trois reglages du meme parametre, a trois
         * endroits, avec trois vocabulaires -- et rien n'empechait de regarder
         * un quotidien de 2026 au-dessus d'un cumul sur quatre ans en croyant
         * lire la meme periode.
         *
         * Les annees restent, mais elles ont change de metier : ce ne sont plus
         * des fenetres concurrentes, c'est la page de la grille A L'INTERIEUR de
         * la fenetre, et elles disparaissent quand la fenetre n'en couvre qu'une.
         */''}
      <div class="fenetrebar">
        <span class="k faint">Fenêtre</span>
        <div class="centerpick">
          ${FENETRES.map(([id, , lib]) => `<button data-win="${id}"
            aria-pressed="${CUMWIN === id}">${lib}</button>`).join('')}
        </div>
        <span class="faint mono fenmeta">${cumX.length} journée${cumX.length > 1 ? 's' : ''} · ${libFenetre()}</span>
      </div>

      <div class="card">
        <div class="cardhead" style="margin-bottom:15px">
          <h2>Grille</h2>
          ${anneesFenetre.length > 1 ? `<div class="centerpick" style="margin-left:auto">
            ${anneesFenetre.map(y => `<button data-year="${y}" aria-pressed="${Number(y) === year}">${y}</button>`).join('')}
          </div>` : ''}
        </div>
        <div class="gridwrap">${gridMarkup(grid, bascules)}</div>
        ${/* La légende disait quatre fois la même chose : « pire », la rampe,
              « meilleur », puis « écart à la référence, ±4 ». La rampe montre
              déjà le sens ; la phrase qui la nomme suffit, et passe au survol. */''}
        <div class="legend" title="Écart à la référence, ±${SATURATION} : le rouge est en dessous, le bleu au-dessus.">
          ${Array.from({ length: 17 }, (_, i) => `<i style="background:${deltaColor(-SATURATION + (i / 16) * 2 * SATURATION)}"></i>`).join('')}
          <span>écart à la référence</span>
          ${bascules.size ? `<span style="margin-left:12px" class="legbascule"><i class="cellbascule"></i> ${bascules.size} changement${bascules.size > 1 ? 's' : ''} de niveau</span>` : ''}
          <span style="margin-left:auto" class="mono">${grid.count} jours · moyenne ${grid.avg ?? '—'}</span>
        </div>
      </div>

      ${/*
         * UNE SEULE COURBE À LA FOIS, ET UN SÉLECTEUR QUI DIT QUE CE SONT DES
         * ALTERNATIVES. Voir « Ce qu'on regarde » plus haut.
         */''}
      <div class="card">
        <div class="cardhead cumhead" style="margin-bottom:6px">
          <div class="centerpick">
            <button data-courbe="jour" aria-pressed="${COURBE === 'jour'}">jour à jour</button>
            <button data-courbe="cumul" aria-pressed="${COURBE === 'cumul'}">cumulé</button>
            ${NUITS?.nuits?.length ? `<button data-courbe="nuits" aria-pressed="${COURBE === 'nuits'}">nuits</button>` : ''}
          </div>
          <span class="faint mono" style="font-size:11.5px;margin-left:auto">${libFenetre()}</span>
        </div>
        ${COURBE === 'jour' ? dailyChart(cumX, cumX.map((_, i) => SERIES.contrastFixed[CUM0 + i]),
                     { height: 240, events: SERIES.events.filter(e => e.genre !== 'agenda'), domaine: DOM }) : ''}

        ${COURBE === 'nuits' ? nuitsCorps(NUITS?.nuits ?? [], DOM) : ''}

        ${COURBE !== 'cumul' ? '' : `
        <div class="cardhead cumhead">
          ${/* « vie » n'a de sens que sur tout : une fenetre de sept jours n'a
                pas d'avant-journal a montrer. */''}
          ${CUMWIN === 'tout' && FRISE?.etendue?.journal && FRISE.etendue.debut < FRISE.etendue.journal.debut
            ? `<div class="centerpick">
                 <button data-cadre="journal" aria-pressed="${FRISE_CADRE === 'journal'}">journal</button>
                 <button data-cadre="vie" aria-pressed="${FRISE_CADRE === 'vie'}">vie</button>
               </div>` : ''}
          ${/* Ce qui reste du bandeau : ce que la courbe DIT, pas comment on
                la calcule. La dérive était cachée dans l'infobulle d'un champ de
                nombre qu'on retirait ; c'est pourtant le seul chiffre que cette
                courbe produise. */''}
          <span class="faint mono cumderive" style="margin-left:auto"
                title="Écart à la médiane glissante des 365 jours précédents, cumulé sur la fenêtre. Ta moyenne réelle : ${SERIES.mean}. Médiane : ${SERIES.globalMedian}.">
            ${drift > 0 ? '+' : ''}${drift.toFixed(2)} <span class="faint">par jour</span>
          </span>
        </div>`}
        ${lineChart(cumX, cumY, { height: 250, events: SERIES.events.filter(e => e.genre !== 'agenda'), colore: true, domaine: DOM })}

        ${/* La frise se pose sous la courbe et partage EXACTEMENT son axe : les
              marges de lineChart, à l'unité près. Un repère tombe alors sur
              l'inflexion qu'il explique, ce qu'aucune légende n'aurait obtenu. */''}
        ${/* Le cadre ne s'ouvre que si la frise a quelque chose a dessiner :
              sous une fenetre de sept jours, elle peut etre vide. */''}
        ${(() => {
          const svg = FRISE ? friseSVG(FRISE, icone, {
            // Les marges viennent du cadre des graphes, pas d'un nombre recopié :
            // douze pixels d'écart sur mille font trois jours de décalage sur un an.
            mg: CADRE.PL, md: CADRE.PR,
            domaine: (CUMWIN === 'tout' && FRISE_CADRE === 'vie') ? FRISE.etendue : DOM
          }) : '';
          return svg && COURBE === 'cumul' ? `<div class="frisewrap" id="frisewrap">${svg}
            <div class="frisetip" id="frisetip" hidden></div></div>` : '';
        })()}

        ${/*
           * LE DOCUMENT QU'ON EMPORTE À UN RENDEZ-VOUS.
           *
           * Il se fabrique dans le navigateur, à partir de ce que la route
           * rend : le journal de quelqu'un n'a pas à traverser une machine de
           * plus pour devenir un PDF. Le bouton s'ouvre dans un onglet, où la
           * page se relit AVANT d'être imprimée — on ne tend pas à quelqu'un
           * un document qu'on n'a pas lu.
           */''}
        <div class="rdvligne">
          <button class="btn ghost" id="rdvdoc">${ico('sortir', 14)}Préparer un document pour un rendez-vous</button>
          <span class="faint">le parcours depuis la naissance, puis les 30 derniers jours</span>
        </div>
        <div class="rdvligne">
          <button class="btn ghost" id="rapportSeance" aria-expanded="false">${ico('sortir', 14)}Rapport depuis ma dernière séance</button>
          <span class="faint">tes phrases exactes, jour par jour — à relire, puis en PDF</span>
        </div>
        <div class="rapport" id="rapportPanneau" hidden></div>
        ${/*
           * LA RELECTURE DES SIGNES EST POSÉE JUSTE SOUS LE DOCUMENT, ET PAS
           * DANS LES RÉGLAGES.
           *
           * C'est le document qui souffre du faux positif — « une ligne
           * ‹ blessure le 12 › lue par une praticienne pour quelqu'un qui
           * parlait du lycée ». Ranger le remède trois écrans plus loin que le
           * symptôme obligerait à savoir qu'il existe pour aller le chercher.
           */''}
        <div class="rdvligne">
          <button class="btn ghost" id="jugerveille">${ico('refaire', 14)}Relire les signes</button>
          <span class="faint" id="jugetat">un modèle relit chaque passage signalé avec son contexte</span>
        </div>
      </div>

      ${/*
         * LES NOTES RANGEES, DANS ANNEE.
         *
         * Elles vivaient dans Reglages, ou personne ne va chercher ce qu'il a
         * ecrit. Leur place est ici, avec le reste du journal -- et surtout a
         * cote de la frise et de la grille, puisque la plupart portent une date
         * et renvoient a une journee.
         *
         * L'INVARIANT TIENT ENCORE : elles sont dans Annee, elles ne sont
         * toujours pas des journees. Aucun compte de cette page ne les inclut,
         * et le bloc le dit en toutes lettres plutot que de compter sur le fait
         * que personne ne se posera la question.
         */''}
      ${/* LES DEUX LISTES SONT REPLIEES PAR DEFAUT.
             On vient ici pour REGARDER son annee ; ecrire une note ou poser un
             repere est un geste rare, et il occupait le tiers de la page avec
             un formulaire toujours deplie. Ce qui se fait souvent reste a
             l'ecran, ce qui se fait une fois par mois passe derriere un
             bouton. */''}
      ${/*
         * LES DEUX LISTES SE REPLIENT, ET DISENT LEUR COMPTE.
         *
         * On vient dans Année pour REGARDER son année. Les notes rangées et les
         * repères sont un carnet : on y écrit une fois par mois, on les relit
         * rarement, et dépliés ils occupaient la moitié de la page sous les
         * graphes. Le compte reste sur la ligne du repli — c'est ce qu'on vient
         * vérifier neuf fois sur dix (« il y en a combien ? »), et ça ne coûte
         * plus un écran de défilement.
         *
         * Ouverts, ils sont EXACTEMENT ce qu'ils étaient : mêmes formulaires,
         * mêmes identifiants, mêmes gestes.
         */''}
      <details class="rgroupe" data-pli="carnet" ${CARNET_PLI || NOTE_OUVERT ? 'open' : ''}>
        <summary>
          <span class="rgico">${ico('crayon', 15)}</span>
          <span class="rgtitre" title="Des notes prises ailleurs, rangées depuis la conversation. Elles ne comptent jamais comme des journées écrites.">Notes rangées</span>
          <span class="rgetat faint">${CARNET?.compte?.total ?? 0}</span>
        </summary>
        <div class="rgcorps">
          <button class="ajoutbtn" data-ajout="note" aria-expanded="${NOTE_OUVERT}">${NOTE_OUVERT ? 'fermer' : '+ une note'}</button>
          ${NOTE_OUVERT ? noteFormMarkup() : ''}
          ${CARNET?.notes?.length
            ? `<div class="cnliste">${CARNET.notes.slice().reverse().map(carnetItemMarkup).join('')}</div>`
            : `<p class="sub" style="margin:8px 0 0">Rien de rangé. Colle-les au compagnon dans <b>Parler</b>, ou écris-en une ici.</p>`}
        </div>
      </details>

      <details class="rgroupe" id="reperescard" data-pli="reperes" ${REPERES_PLI || REP_OUVERT || EV ? 'open' : ''}>
        <summary>
          <span class="rgico">${ico('epingle', 15)}</span>
          <span class="rgtitre">Repères</span>
          <span class="rgetat faint">${SERIES.events.length}${S.settings.naissance ? ` · naissance ${fmtDay(S.settings.naissance)}` : ''}</span>
        </summary>
        <div class="rgcorps">
          <div class="cardhead" style="margin-bottom:8px">
            <button class="ajoutbtn" data-ajout="repere" aria-expanded="${REP_OUVERT}">${REP_OUVERT ? 'fermer' : '+ un repère'}</button>
            <button class="repdatebtn" id="naissbtn" aria-expanded="false"
                    title="Donne une origine à la frise. Aucun âge n'est calculé."
                    style="font-size:12.5px;padding:7px 11px;margin-left:auto">
              <span class="fl">naissance</span>${S.settings.naissance ? fmtDay(S.settings.naissance) : '—'}
            </button>
          </div>
          ${REP_OUVERT || EV ? composeurMarkup() : ''}
          ${SERIES.events.length
            ? `<div class="frise">${friseMarkup(SERIES.events)}</div>`
            : `<p class="sub" style="margin:0">Aucun repère. Le compagnon en pose aussi de lui-même.</p>`}
        </div>
      </details>
    </div>`;

  $('#view').onclick = async e => {
    const y = e.target.closest('[data-year]');
    if (y) return renderYear(Number(y.dataset.year));
    const w = e.target.closest('[data-win]');
    if (w) { CUMWIN = w.dataset.win; return renderYear(year); }
    // Une case notée OU marquée d'un signe de veille s'ouvre : un jour de crise
    // sans note chiffrée doit rester cliquable, sinon le signe montre un jour
    // qu'on ne peut pas aller lire.
    const cell = e.target.closest('td.cell.has, td.cell.aveille');
    if (cell) return ouvrirJour(cell.dataset.date);
    const cad = e.target.closest('[data-cadre]');
    if (cad) { FRISE_CADRE = cad.dataset.cadre; return renderYear(year); }
    const cb = e.target.closest('[data-courbe]');
    if (cb) { COURBE = cb.dataset.courbe; return renderYear(year); }
    // Une note s'ouvre sur place : le repli est l'état par défaut, et ouvrir
    // une note ne doit pas coûter un changement de page.
    // Les deux boutons d'ajout. Ouvrir l'un ferme l'autre : deux formulaires
    // dépliés en même temps, c'est ce qu'on venait de retirer.
    const aj = e.target.closest('[data-ajout]');
    if (aj) {
      if (aj.dataset.ajout === 'note') { NOTE_OUVERT = !NOTE_OUVERT; REP_OUVERT = false; CARNET_PLI = true; }
      else { REP_OUVERT = !REP_OUVERT; NOTE_OUVERT = false; REPERES_PLI = true; if (!REP_OUVERT) EV = null; }
      await renderYear(year);
      ($('#cntxt') ?? $('#evlabel'))?.focus();
      return;
    }
    const cno = e.target.closest('[data-cnouvre]');
    if (cno) {
      const id = Number(cno.dataset.cnouvre);
      if (CN_OUVERTES.has(id)) CN_OUVERTES.delete(id); else CN_OUVERTES.add(id);
      return renderYear(year);
    }
    const dcn = e.target.closest('[data-delcn]');
    if (dcn) {
      CARNET = await api('/api/carnet', { delete: Number(dcn.dataset.delcn) });
      CN_OUVERTES.delete(Number(dcn.dataset.delcn));
      toast('Note retirée');
      return renderYear(year);
    }
    // Une note datée ouvre sa journée dans le Miroir.
    const gto = e.target.closest('.cndate[data-goto]');
    if (gto) return ouvrirJour(gto.dataset.goto);
  };

  wireFrise();
  wireDocRdv();
  wireRapportSeance();
  wireJugerVeille();
  wireReperes(year);

  // Une note rangée, écrite ici plutôt que collée au compagnon. La date est
  // facultative — et même datée, elle ne comptera jamais comme une journée
  // écrite : c'est l'invariant du carnet, et il tient côté serveur.
  const nf = $('#cnnew');
  if (nf) nf.onsubmit = async e => {
    e.preventDefault();
    const texte = $('#cntxt').value.trim();
    if (!texte) return;
    const jour = $('#cnjour').value || null;
    try {
      CARNET = await api('/api/carnet', { texte, jour });
      NOTE_OUVERT = false;
      await renderYear(year);
      toast(jour ? `Note rangée sur le ${fmtDay(jour)}` : 'Note rangée');
    } catch (err) { toast(err.message); }
  };

}

/**
 * Le composeur, câblé.
 *
 * Il se redessine à chaque changement d'état plutôt que de muter le DOM :
 * l'icône, la couleur, les dates et le libellé des boutons dépendent tous du
 * même objet, et six mutations coordonnées finissent toujours par se
 * désynchroniser sur un chemin qu'on n'a pas prévu.
 *
 * Le libellé, lui, est préservé à la main avant chaque redessin : il vit dans
 * un champ non contrôlé, et le perdre en ouvrant le calendrier serait la pire
 * des surprises.
 */
function wireReperes(year) {
  /*
   * LA CARTE, PAS LE FORMULAIRE.
   *
   * Le cablage partait de `#evform` : depuis que le composeur est replie par
   * defaut, il n'existe plus la plupart du temps -- et avec lui partaient la
   * LISTE des reperes (ouvrir, supprimer) et le bouton « naissance », qui
   * n'ont rien a voir avec le fait d'en poser un nouveau. Tout ce qui touche
   * au formulaire est donc garde, le reste marche sans lui.
   */
  const carte = $('#reperescard');
  if (!carte) return;
  const ouvert = !!$('#evform');

  const saisi = () => {
    const c = $('#evlabel'); if (c && EV) EV.label = c.value;
    const h = $('#evheure'); if (h && EV) EV.heure = h.value;
  };
  /*
   * `lire` = faut-il reprendre le libelle du champ avant de redessiner ?
   *
   * Presque toujours oui : le champ n'est pas controle, et le perdre en
   * ouvrant le calendrier serait la pire des surprises. Mais quand on vient de
   * remplacer EV en entier -- ouvrir un repere existant -- le champ contient
   * encore l'ancien etat, et le relire ecrasait le libelle qu'on venait de
   * charger. Le champ s'ouvrait vide sur le repere qu'on voulait corriger.
   */
  const redessiner = (lire = true) => {
    // Composeur ferme : il n'y a rien a redessiner sur place. On repasse par la
    // vue entiere -- et SANS forcer l'ouverture : le calendrier de naissance
    // vit hors du composeur, et le faire apparaitre au passage refermait
    // ensuite le composeur au clic suivant sur « + un repere ».
    if (!$('#evform')) return renderYear(year);
    if (lire) saisi();
    $('#evform').outerHTML = composeurMarkup();
    wireReperes(year);
    const c = $('#evlabel');
    if (c && !POP) { c.focus(); c.setSelectionRange(c.value.length, c.value.length); }
  };

  if (ouvert) EV ??= evVide();

  // L'icône se décide pendant la frappe, tant qu'on ne l'a pas choisie à la
  // main. C'est la raison d'être du module partagé : le classement tourne dans
  // le navigateur, et c'est exactement celui que le serveur appliquera.
  const champ = $('#evlabel');
  if (champ) champ.oninput = () => {
    EV.label = champ.value;
    if (EV.theme != null) return;                 // choisi à la main : on n'y touche plus
    const t = themeDe(champ.value);
    const ic = $('#evicone');
    ic.innerHTML = icone(t, 22);
    ic.dataset.theme = t;
  };

  const ico = $('#evicone');
  if (ico) ico.onclick = () => { POP = POP === 'app' ? null : 'app'; redessiner(); };

  const bdate = $('#evdate');
  if (bdate) bdate.onclick = () => {
    if (POP === 'date') { POP = null; return redessiner(); }
    // « Fais en sorte qu'il soit possible d'ajouter des repères pour le futur » :
    // le calendrier va jusqu'en 2100 quel que soit le genre. Un jour à venir
    // choisi sur un repère « psy » le fait passer en agenda (voir plus bas) :
    // un fait de sa vie ne peut pas être dans l'avenir, un rendez-vous si.
    ouvrirCal('date', { debut: EV.debut, fin: EV.fin, plage: !!EV.fin,
                        min: '1900-01-01', max: '2100-12-31' });
    redessiner();
  };

  $('#naissbtn').onclick = () => {
    if (POP === 'naiss') { POP = null; return redessiner(); }
    ouvrirCal('naiss', { debut: S.settings.naissance ?? '1990-01-01', fin: null,
                         plage: false, min: '1900-01-01', max: jourCivil() });
    redessiner();
  };
  // Le panneau de naissance vit hors du formulaire : on le pose à côté du bouton.
  if (POP === 'naiss') {
    const anc = $('#naissbtn');
    anc.parentElement.style.position ||= 'relative';
    anc.insertAdjacentHTML('afterend', calPopMarkup(false).replace('class="pop"', 'class="pop droite"'));
  }

  carte.onclick = async e => {
    const t = e.target;

    // --- le calendrier ---
    const c = t.closest('[data-cal]');
    if (c) {
      CAL = calClic(CAL, c.dataset);
      if (POP === 'naiss') {
        if (c.dataset.cal === 'jour') {
          POP = null;
          try {
            await saveSettings({ naissance: CAL.debut });
            FRISE = null;
            toast('Naissance enregistrée');
            return renderYear(year);
          } catch (err) { toast(err.message); }
        }
      } else if (POP === 'date') {
        EV.debut = CAL.debut; EV.fin = CAL.plage ? CAL.fin : null;
        if (EV.debut > jourCivil() && EV.genre !== 'agenda') {
          EV.genre = 'agenda';
          toast('Dans l’avenir : rangé dans l’agenda');
        }
        // Une plage se ferme quand elle est complète ; un jour, tout de suite.
        if (c.dataset.cal === 'jour' && (!CAL.plage || CAL.fin)) POP = null;
      }
      return redessiner();
    }
    const dur = t.closest('[data-plage]');
    if (dur) {
      CAL.plage = !CAL.plage;
      if (!CAL.plage) { CAL.fin = null; EV.fin = null; }
      return redessiner();
    }

    // --- psy ou agenda ---
    const ge = t.closest('[data-genre]');
    if (ge && EV) {
      saisi();
      EV.genre = ge.dataset.genre === 'agenda' ? 'agenda' : 'psy';
      // Un fait de sa vie ne peut pas être dans l'avenir : on le ramène à aujourd'hui.
      if (EV.genre === 'psy' && EV.debut > jourCivil()) { EV.debut = jourCivil(); EV.fin = null; }
      POP = null;
      return redessiner(false);
    }

    // --- l'apparence ---
    const ic = t.closest('[data-ico]');
    if (ic) { EV.theme = ic.dataset.ico || null; return redessiner(); }
    const te = t.closest('.evt[data-teinte]');
    if (te) { EV.teinte = te.dataset.teinte ? Number(te.dataset.teinte) : null; return redessiner(); }

    // --- la liste ---
    const del = t.closest('[data-delev]');
    if (del) {
      const id = Number(del.dataset.delev);
      const { events } = await api('/api/events', { delete: id });
      SERIES.events = events;
      if (EV?.id === id) EV = null;
      FRISE = null;
      return renderYear(year);
    }
    const ed = t.closest('[data-edev]');
    if (ed) {
      const ev = SERIES.events.find(x => x.id === Number(ed.dataset.edev));
      if (!ev) return;
      // Une période ouverte n'a pas de fin en base : on ne s'en invente pas une.
      EV = { id: ev.id, label: ev.label, theme: ev.theme ?? null, teinte: ev.teinte ?? null,
             debut: ev.date, fin: ev.fin ?? null, genre: ev.genre ?? 'psy', heure: ev.heure ?? '' };
      POP = null;
      // Modifier, c'est le seul chemin qui DOIT ouvrir le composeur.
      REP_OUVERT = true;
      return redessiner(false);
    }
  };

  // Annuler ferme le composeur pour de bon : on l'avait ouvert pour modifier un
  // repere, et sortir de la modification sans sortir du formulaire laisserait
  // un champ vide ouvert sous la liste, sans qu'on l'ait demande.
  $('#evannul')?.addEventListener('click', () => {
    EV = null; POP = null; REP_OUVERT = false; renderYear(year);
  });

  const form = $('#evform');
  if (form) form.onsubmit = async e => {
    e.preventDefault();
    saisi();
    const label = (EV.label ?? '').trim();
    if (!label || !EV.debut) return;
    try {
      const { events } = await api('/api/events', {
        id: EV.id ?? undefined, date: EV.debut, fin: EV.fin ?? null, label,
        // `theme` reste NULL tant qu'on ne l'a pas choisi : la colonne dit
        // « NULL = deduit du libelle ». Y ecrire le theme deduit fige l'icone,
        // et renommer le repere ne la ferait plus suivre.
        theme: EV.theme, teinte: EV.teinte,
        genre: EV.genre ?? 'psy', heure: EV.genre === 'agenda' ? (EV.heure || null) : null
      });
      SERIES.events = events;
      const quoi = EV.id ? 'Repère modifié' : EV.genre === 'agenda' ? 'Ajouté à l’agenda'
                 : EV.fin ? 'Période posée' : 'Repère posé';
      EV = null; POP = null; FRISE = null; REP_OUVERT = false;
      await renderYear(year);
      toast(quoi);
    } catch (err) { toast(err.message); }
  };
}

/* ===================== le composeur de repères =====================
 *
 * UN SEUL COMPOSEUR, QUI POSE ET QUI MODIFIE.
 *
 * Il y en avait un pour poser, et rien pour modifier : une date fausse se
 * corrigeait en supprimant le repère et en le reposant. Un repère mal daté
 * déplace toute une lecture, et c'est précisément celui qu'on veut corriger.
 *
 * Le formulaire tenait sur sept éléments en ligne — icône, libellé, date, case
 * « ça a duré », seconde date, six pastilles, bouton. Il en reste quatre :
 * l'apparence est passée sous l'icône, la durée sous la date, là où on les
 * cherche. Ce n'est pas du rangement : une commande visible en permanence dit
 * qu'on aura à s'en servir à chaque fois, et neuf fois sur dix on n'a rien à
 * changer ni à l'icône ni à la couleur.
 */

/** null = on pose ; un objet = on modifie ce repère-là. */
let EV = null;

/*
 * Les deux formulaires d'ajout, replies par defaut.
 *
 * Ils etaient deplies en permanence, et prenaient a eux deux le tiers de la
 * page pour des gestes qu'on fait une fois par mois. On vient dans « Annee »
 * pour REGARDER son annee ; ecrire une note ou poser un repere est un
 * detour, et un detour se range derriere un bouton.
 */
let NOTE_OUVERT = false, REP_OUVERT = false;
/*
 * LE REPLI A SON PROPRE ÉTAT, SÉPARÉ DU FORMULAIRE.
 *
 * `NOTE_OUVERT` dit « le formulaire d'ajout est déplié », pas « la liste est
 * ouverte ». Piloter l'attribut `open` avec lui aurait refermé la liste au
 * premier re-rendu venu — retirer une note, par exemple, la faisait disparaître
 * sous les yeux de celui qui venait de la retirer. Deux états, deux variables.
 */
let CARNET_PLI = false, REPERES_PLI = false;

/** Le formulaire d'une note rangee : le texte, et une date facultative. */
function noteFormMarkup() {
  return `<form id="cnnew" class="noteform">
    <textarea id="cntxt" rows="3" maxlength="4000" required
              placeholder="Ce que tu as écrit ailleurs, ou ce qu'on t'a écrit…"></textarea>
    <div class="noteform-pied">
      ${/* La date est facultative, et c'est le point : une note peut parler
             d'un jour precis, ou de nulle part. Elle ne compte JAMAIS comme
             une journee ecrite -- ni datee, ni libre. */''}
      <label class="fl">de quel jour ?
        <input type="date" id="cnjour" max="${jourCivil()}">
      </label>
      <span class="sub" style="margin:0;flex:1;min-width:180px">Sans date, elle est rangée à part. Elle ne comptera jamais comme une journée écrite.</span>
      <button class="btn primary" type="submit">${ico('ranger')}Ranger</button>
    </div>
  </form>`;
}
/** 'date' | 'app' | 'naiss' | null — un seul panneau ouvert à la fois. */
let POP = null;
let CAL = null;

const evVide = () => ({ id: null, label: '', theme: null, teinte: null,
                        debut: S.today, fin: null, plage: false, genre: 'psy', heure: '' });

/** Le thème effectif : celui qu'on a choisi, sinon celui que le libellé dicte. */
const evTheme = e => e.theme ?? themeDe(e.label);

function ouvrirCal(cle, { debut, fin, plage, min, max }) {
  POP = cle;
  CAL = { vue: 'jour', curseur: moisDe(debut, S.today.slice(0, 7)),
          debut, fin, plage, min, max };
}

/** « 10 mai 2020 → 20 nov 2022 », ou « 27 août 2026 ». */
const quandLisible = e => e.fin ? `${fmtDay(e.debut)} <span class="fl">→</span> ${fmtDay(e.fin)}`
                                : fmtDay(e.debut);

function calPopMarkup(avecDuree) {
  return `<div class="pop" id="calpop">
    ${calMarkup({ ...CAL, aujourdhui: S.today })}
    ${avecDuree ? `<div class="calpied">
      ${/* Le pied dit l'etat, pas la fonction : « du debut a la fin » ne
            distingue pas une plage commencee d'une plage finie, et c'est
            exactement ce qu'on a besoin de savoir a ce moment-la. */''}
      <span>${!CAL.plage ? 'un jour'
              : !CAL.fin ? "clique l'autre borne"
              : `${joursEntre(CAL.debut, CAL.fin)} jours`}</span>
      <button type="button" class="caltog" data-plage aria-pressed="${CAL.plage}"
              title="Une addiction, un contrat, une relation : deux bornes au lieu d'une.">ça a duré</button>
    </div>` : ''}
  </div>`;
}

function composeurMarkup() {
  const e = EV ?? evVide();
  const th = evTheme(e);
  return `<form id="evform" class="repform">
    <span class="anc">
      <button type="button" class="repapercu" id="evicone" data-theme="${th}"
              ${e.teinte != null ? `data-teinte style="--t:${e.teinte}"` : ''}
              aria-expanded="${POP === 'app'}" title="Icône et couleur">${icone(th, 22)}</button>
      ${POP === 'app' ? `<div class="pop apparence" id="apppop">
        <div class="appgrid">
          ${Object.keys(ICONES).map(t => `<button type="button" data-ico="${t}"
            aria-pressed="${t === th}" title="${NOMS[t] ?? t}">${icone(t, 18)}</button>`).join('')}
        </div>
        <div class="evteintes" style="margin-top:9px;justify-content:center"
             title="La teinte ne touche que le contour : le remplissage vient de tes journées.">
          <button type="button" class="evt" data-teinte="" aria-pressed="${e.teinte == null}" title="sans couleur"></button>
          ${TEINTES_DECLAREES.map(t => `<button type="button" class="evt" data-teinte="${t}"
            aria-pressed="${e.teinte === t}" style="--t:${t}" title="teinte ${t}°"></button>`).join('')}
        </div>
        <button type="button" class="appauto" data-ico="">${ico('loupe', 12)}choisir d'après le libellé</button>
      </div>` : ''}
    </span>

    <input type="text" id="evlabel" required maxlength="60" autocomplete="off"
           value="${esc(e.label)}" placeholder="${e.genre === 'agenda' ? 'dentiste, rendez-vous, anniversaire…'
                                                                     : 'changement de boulot, déménagement…'}">

    ${/* PSY OU AGENDA. Un fait de sa vie nourrit la carte et le compagnon ; un
          rendez-vous va sur la frise et dans l'agenda de Machi Tool, nulle part
          ailleurs. */''}
    <span class="repgenre" role="group" aria-label="Genre du repère">
      <button type="button" data-genre="psy" aria-pressed="${e.genre !== 'agenda'}"
        title="Un fait de ta vie : il compte dans ta carte et pour le compagnon">Psy</button>
      <button type="button" data-genre="agenda" aria-pressed="${e.genre === 'agenda'}"
        title="Un rendez-vous : sur la frise et dans l'agenda de Machi Tool (Jarvis le voit), nulle part ailleurs">Agenda</button>
    </span>

    <span class="anc">
      <button type="button" class="repdatebtn" id="evdate" aria-expanded="${POP === 'date'}"
        >${quandLisible(e)}</button>
      ${POP === 'date' ? calPopMarkup(true) : ''}
    </span>
    ${e.genre === 'agenda' ? `<input type="time" id="evheure" class="repheure" value="${esc(e.heure ?? '')}"
      title="L'heure, si c'en est une" aria-label="Heure">` : ''}

    <button class="btn primary" type="submit">${e.id ? ico('valider') + 'Enregistrer' : ico('epingle') + 'Poser'}</button>
    ${e.id ? `<button type="button" class="btn" id="evannul">${ico('fermer')}Annuler</button>` : ''}
  </form>`;
}

/**
 * La frise, groupée par année.
 *
 * Une liste plate de quarante repères sur quatre ans ne se lit pas : on n'y
 * trouve rien et on n'y voit aucun rythme. Groupée, elle montre d'un coup
 * d'œil l'année où tout a bougé et celle où rien n'a bougé — ce qui est
 * précisément l'information qu'une frise doit porter.
 */
function friseMarkup(events) {
  const parAn = new Map();
  for (const ev of events.slice().sort((a, b) => b.date.localeCompare(a.date))) {
    const an = ev.date.slice(0, 4);
    if (!parAn.has(an)) parAn.set(an, []);
    parAn.get(an).push(ev);
  }
  return [...parAn].map(([an, liste]) => `
    <div class="frisean">
      <div class="frisetitre"><span class="mono">${an}</span><i></i><span class="faint">${liste.length}</span></div>
      ${liste.map(ev => {
        const t = ev.theme ?? themeDe(ev.label);
        const jm = d => `${Number(d.slice(8))} ${MONTHS_FR[Number(d.slice(5, 7)) - 1].toLowerCase()}`;
        // Une période affiche ses DEUX bornes : la liste en montrait une seule,
        // et rien ne distinguait un instant d'une addiction de trois ans.
        const quand = (ev.fin ? `${jm(ev.date)} → ${jm(ev.fin)}` : jm(ev.date)) + (ev.heure ? ` · ${ev.heure}` : '');
        return `<div class="repligne${EV?.id === ev.id ? ' ouvert' : ''}" data-theme="${t}"
                     data-edev="${ev.id}" role="button" tabindex="0"
                     title="Modifier ce repère">
          ${/* La même règle que sur la frise : la teinte choisie d'abord, celle
                du thème ensuite. Une liste grise sous une frise colorée obligeait
                à reconnaître deux fois le même repère. */''}
          <span class="ricone-box"${teinteDe({ ...ev, theme: t }) != null
            ? ` style="color:hsl(${teinteDe({ ...ev, theme: t })} 62% 62%)"` : ''}>${icone(t, 18)}</span>
          <span class="repdate mono faint">${quand}</span>
          <span class="replabel">${esc(ev.label)}${ev.genre === 'agenda'
            ? ' <span class="repgenre-tag" title="Dans l’agenda de Machi Tool">agenda</span>' : ''}${
            (ev.fin ?? ev.date) >= S.today && ev.date > S.today
              ? ' <span class="repgenre-tag" title="Pas encore arrivé">à venir</span>' : ''}</span>
          <button class="repdel" data-delev="${ev.id}" title="Retirer ce repère" aria-label="Retirer ${esc(ev.label)}">${ico('fermer', 11)}</button>
        </div>`;
      }).join('')}
    </div>`).join('');
}

/**
 * Le survol de la frise, et le clic.
 *
 * L'infobulle native met une seconde et demie a apparaitre, se pose ou le
 * navigateur veut et disparait au moindre mouvement : sur une bande ou les
 * marques font deux pixels de haut, elle est inutilisable. Celle-ci suit le
 * curseur, apparait immediatement, et donne ce qu'on cherche a ce moment-la --
 * quoi, quand, et ce que valait la journee.
 *
 * Le clic ouvre le jour dans le Miroir. Pour une periode, son premier jour :
 * c'est celui qu'on cherche quand on clique sur une barre, pas son milieu.
 */
/**
 * LE BOUTON DU DOCUMENT.
 *
 * `window.open` AVANT le `await`, et pas après : un onglet ouvert au retour
 * d'une promesse n'est plus rattaché au clic, et Safari comme Firefox le
 * bloquent. On ouvre donc l'onglet tout de suite, on y écrit ensuite.
 */
/* =====================================================================
 * LE RAPPORT DEPUIS LA DERNIÈRE SÉANCE.
 *
 * Trois temps, et le deuxième est obligatoire : on choisit d'où il part, on
 * RELIT ce qui a été retenu (et on retire ce qu'on ne veut pas tendre), puis
 * le PDF se fabrique ici, dans le navigateur. Voir server/rapport-seance.js
 * pour ce que la machine a le droit d'y écrire — des dates, rien d'autre.
 * ===================================================================== */
let RAPPORT = null;
let RAPPORT_RETIREES = new Set();

function wireRapportSeance() {
  const b = document.getElementById('rapportSeance');
  const el = document.getElementById('rapportPanneau');
  if (!b || !el) return;
  b.onclick = async () => {
    const ouvert = el.hidden;
    el.hidden = !ouvert;
    b.setAttribute('aria-expanded', String(ouvert));
    if (!ouvert) return;
    el.innerHTML = '<p class="faint">Je cherche ta dernière séance…</p>';
    let d;
    try { d = await api('/api/rapport-seance/debut'); }
    catch (err) { el.innerHTML = `<p class="faint">${esc(err.message)}</p>`; return; }
    const source = d.source === 'seance' ? 'ta dernière séance enregistrée'
      : d.source === 'journal' ? `le dernier rendez-vous raconté dans ton journal : « ${esc(d.indice)} »`
      : 'aucun rendez-vous trouvé — deux semaines par défaut';
    el.innerHTML = `
      <div class="rapdepuis">
        <label for="rapportDepuis">Depuis le</label>
        <input type="date" id="rapportDepuis" value="${esc(d.debut)}">
        <span class="faint">${source}</span>
      </div>
      ${d.trouves?.length > 1 ? `<div class="rapchips"><span class="faint">rendez-vous trouvés :</span>
        ${d.trouves.map(t => `<button class="chip" data-depuis="${esc(t.date)}" title="${esc(t.phrase)}"
          >${esc(fmtDay(t.date))} · ${esc(t.praticien)}</button>`).join('')}</div>` : ''}
      <button class="btn" id="rapportPreparer">Préparer le relevé</button>
      <div id="rapportApercu"></div>`;
    el.querySelector('.rapchips')?.addEventListener('click', e => {
      const c = e.target.closest('[data-depuis]');
      if (c) $('#rapportDepuis').value = c.dataset.depuis;
    });
    $('#rapportPreparer').onclick = () => preparerRapport();
  };
}

async function preparerRapport() {
  const zone = $('#rapportApercu');
  const bouton = $('#rapportPreparer');
  zone.innerHTML = '<p class="faint">Je relis ton journal depuis cette date…</p>';
  bouton.disabled = true;
  try {
    RAPPORT = await api(`/api/rapport-seance?depuis=${encodeURIComponent($('#rapportDepuis').value)}`);
    RAPPORT_RETIREES = new Set();
    dessinerRapport();
  } catch (err) {
    zone.innerHTML = `<p class="faint">${esc(err.message)}</p>`;
  } finally {
    bouton.disabled = false;
  }
}

function dessinerRapport() {
  const r = RAPPORT;
  const zone = $('#rapportApercu');
  if (!r || !zone) return;
  const nb = r.jours.reduce((s, j) => s + j.moments.reduce((t, m) => t + m.citations.length, 0), 0);
  zone.innerHTML = `
    <p class="faint rapinfo">${nb} phrase${nb > 1 ? 's' : ''} retenue${nb > 1 ? 's' : ''} sur ${r.lues} —
      ${r.choix === 'modele' ? 'choisies par le modèle, sans rien réécrire' : 'sélection automatique'}${
      r.pourquoi ? ` (le modèle n’a pas pu choisir : ${esc(r.pourquoi)})` : ''}.
      Tout ce qui parle de mourir, de te faire du mal ou de prendre quelque chose est gardé d’office.
      Retire ce que tu ne veux pas tendre.</p>
    <div class="rapjours">${r.jours.map(j => `
      <div class="rapjour">
        <b>${esc(j.date === r.fin ? "Aujourd'hui" : fmtDay(j.date))}</b>${j.note != null ? ` <span class="faint">${j.note}/10</span>` : ''}
        ${j.reperes.map(x => `<div class="raprepere">Repère : ${esc(x)}</div>`).join('')}
        ${j.moments.map(m => `<div class="rapmoment">${m.periode && j.moments.length > 1 ? `<span class="faint">${esc(m.periode)}</span>` : ''}
          ${m.citations.map(c => `<span class="rapcit${RAPPORT_RETIREES.has(c.id) ? ' retiree' : ''}${c.grave ? ' grave' : ''}">« ${esc(c.texte)} »
            <button data-retirer="${c.id}" aria-label="${RAPPORT_RETIREES.has(c.id) ? 'Remettre' : 'Retirer'} cette phrase"
              title="${RAPPORT_RETIREES.has(c.id) ? 'remettre' : 'retirer'}">${RAPPORT_RETIREES.has(c.id) ? '↺' : '×'}</button></span>`).join('')}
        </div>`).join('')}
      </div>`).join('') || '<p class="faint">Rien d’écrit sur cette période.</p>'}</div>
    <div class="rapfin">
      <label><input type="checkbox" id="rapportRetenir" checked> retenir aujourd’hui comme ma dernière séance</label>
      <button class="btn" id="rapportPdf">${ico('sortir', 14)}Télécharger le PDF</button>
    </div>`;
  zone.querySelector('.rapjours').onclick = e => {
    const b = e.target.closest('[data-retirer]');
    if (!b) return;
    const id = Number(b.dataset.retirer);
    if (RAPPORT_RETIREES.has(id)) RAPPORT_RETIREES.delete(id); else RAPPORT_RETIREES.add(id);
    dessinerRapport();
  };
  $('#rapportPdf').onclick = () => telechargerRapport();
}

async function telechargerRapport() {
  const r = RAPPORT;
  const [{ documentPdf }, { paragraphesDuRapport, nomDuFichier }] =
    await Promise.all([import('./pdf.js'), import('./rapport-seance.js')]);
  const octets = documentPdf({ titre: 'Depuis ma dernière séance', pied: `Relevé du ${fmtDay(r.fin)}`,
                               paragraphes: paragraphesDuRapport(r, RAPPORT_RETIREES) });
  const url = URL.createObjectURL(new Blob([octets], { type: 'application/pdf' }));
  const a = document.createElement('a');
  a.href = url; a.download = nomDuFichier(r);
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
  if ($('#rapportRetenir')?.checked) {
    try { await api('/api/seances', { date: r.fin, praticien: 'psy' }); toast('PDF prêt. La prochaine fois, le relevé partira d’aujourd’hui.'); }
    catch { toast('PDF prêt.'); }
  } else toast('PDF prêt.');
}

function wireDocRdv() {
  const b = document.getElementById('rdvdoc');
  if (!b) return;
  b.addEventListener('click', async () => {
    const onglet = window.open('', '_blank');
    b.disabled = true;
    try {
      const d = await api('/api/rendez-vous?jours=30');
      const { documentRendezVous } = await import('./document-rdv.js');
      const html = documentRendezVous(d);
      if (!onglet) {                     // bloqueur de fenêtres : on retombe sur un fichier
        const url = URL.createObjectURL(new Blob([html], { type: 'text/html' }));
        const a = document.createElement('a');
        a.href = url; a.download = `document-${d.fait_le}.html`; a.click();
        URL.revokeObjectURL(url);
        toast('Le document a été enregistré : ouvre-le puis imprime-le.');
        return;
      }
      onglet.document.write(html);
      onglet.document.close();
    } catch (err) {
      onglet?.close();
      toast(`Le document n’a pas pu être préparé : ${err.message}`);
    } finally { b.disabled = false; }
  });
}

/**
 * LA RELECTURE DES PASSAGES SIGNALÉS.
 *
 * Elle part en LOT : on ne fait donc rien attendre à personne, et l'état se
 * relit en passant plutôt que dans une boucle. Un `setInterval` qui
 * interrogerait l'API toute la nuit coûterait plus d'appels que la relecture
 * elle-même.
 */
async function peindreJugement({ relancer = true } = {}) {
  const el = document.getElementById('jugetat');
  if (!el) return;
  try {
    const r = await api('/api/veille/jugement');
    if (r.erreur) { el.textContent = r.erreur; el.classList.add('warn'); return; }
    el.classList.remove('warn');
    if (r.enCours) {
      el.textContent = `${r.n ?? ''} passage${(r.n ?? 0) > 1 ? 's' : ''} en cours de relecture — `
        + 'ça se fait en fond, tu peux fermer la page.';
      // Un lot met de quelques minutes à quelques heures : on repasse une fois,
      // pas en boucle.
      if (relancer) setTimeout(() => peindreJugement({ relancer: false }), 60000);
      return;
    }
    const c = r.comptes ?? [];
    if (!c.length) {
      el.textContent = 'un modèle relit chaque passage signalé avec son contexte';
      return;
    }
    const par = {};
    for (const x of c) par[x.verdict] = (par[x.verdict] ?? 0) + x.n;
    const total = Object.values(par).reduce((a, b) => a + b, 0);
    /* On dit ce qui a été relu ET comment ça s'est réparti : un compteur seul
       ne permettrait pas de voir que la consigne penche d'un côté. */
    el.textContent = `${total} passage${total > 1 ? 's' : ''} relu${total > 1 ? 's' : ''} · `
      + Object.entries(par).map(([v, n]) => `${n} ${(r.sens?.[v] ?? v)}`).join(' · ');
  } catch { /* pas de clé, pas de réseau : la ligne garde son texte d'origine */ }
}

function wireJugerVeille() {
  const b = document.getElementById('jugerveille');
  if (!b) return;
  peindreJugement();
  b.addEventListener('click', async () => {
    b.disabled = true;
    try {
      const r = await api('/api/veille/juger', {});
      if (r.deja) toast('Une relecture est déjà partie.');
      else if (!r.n) toast(r.message ?? 'Tous les passages signalés ont déjà été relus.');
      else toast(`${r.n} passages partent en relecture. Ça se fait en fond.`);
      peindreJugement();
    } catch (err) {
      toast(`La relecture n’a pas pu partir : ${err.message}`);
    } finally { b.disabled = false; }
  });
}

function wireFrise() {
  const wrap = $('#frisewrap');
  const tip = $('#frisetip');
  if (!wrap || !tip) return;

  const montrer = (g, ev) => {
    const d = g.dataset;
    const th = d.theme || 'jalon';
    const periode = d.fin && d.fin !== 'null';
    const quand = periode
      ? `${fmtDay(d.date)} → ${fmtDay(d.fin)}`
      : fmtDay(d.date);
    const dessous = periode
      ? `${d.duree} journée${Number(d.duree) > 1 ? 's' : ''} écrite${Number(d.duree) > 1 ? 's' : ''}`
      : (d.note ? `${d.note}/10` : 'pas de journée écrite');

    tip.innerHTML = `<span class="ft-ico">${icone(th, 16)}</span>
      <span class="ft-txt"><b>${esc(d.label)}</b><span>${quand} · ${dessous}</span></span>`;
    tip.hidden = false;

    const r = wrap.getBoundingClientRect();
    const w = tip.offsetWidth;
    // Bornée à l'intérieur du cadre : une bulle qui déborde à droite force un
    // défilement horizontal sur la page entière.
    const x = Math.max(4, Math.min(r.width - w - 4, ev.clientX - r.left - w / 2));
    tip.style.left = `${x}px`;
    tip.style.top = `${Math.max(2, ev.clientY - r.top - tip.offsetHeight - 12)}px`;
  };

  wrap.addEventListener('mousemove', e => {
    const g = e.target.closest('[data-ev]');
    if (g) montrer(g, e); else tip.hidden = true;
  }, { passive: true });
  wrap.addEventListener('mouseleave', () => { tip.hidden = true; }, { passive: true });

  wrap.addEventListener('click', e => {
    const g = e.target.closest('[data-ev]');
    if (!g) return;
    ouvrirJour(g.dataset.date);
  });
}

/* ====================================================================
 * LES NUITS, DESSINÉES.
 *
 * Une barre par nuit, du coucher au lever, sur un axe qui va de 20 h à 14 h :
 * on lit d'un coup d'œil si les couchers glissent, si les nuits raccourcissent,
 * et où ça manque. La couleur dit la durée. Une nuit qui ne colle pas — le
 * poste et le clavier en désaccord, un lever à 3 h — porte un point, et sa
 * phrase en infobulle : les nuits se regardent pour savoir si elles sont
 * justes, alors on montre ce qui ne l'est peut-être pas.
 * ================================================================== */
const dureeTxt = h => h == null ? '—' : `${Math.floor(h)} h ${String(Math.round((h - Math.floor(h)) * 60)).padStart(2, '0')}`;
/**
 * LES NUITS, SANS LEUR CARTE.
 *
 * Le graphe vit maintenant dans le panneau commun de l'onglet Année, aux
 * côtés des deux lectures de la note : elles regardent toutes la même
 * fenêtre, elles se choisissent au lieu de s'empiler. La fonction rend donc
 * le CORPS ; le cadre est celui du panneau.
 */
function nuitsCorps(nuits, dom) {
  const dans = nuits.filter(n => n.date >= dom.debut && n.date <= dom.fin);
  if (!dans.length) return `<p class="faint" style="margin:0;max-width:62ch">Aucune nuit connue sur cette fenêtre : elles viennent de Machi Tool (la dernière touche du soir, la première du matin) ou de ce que tu dis au compagnon (« je me couche », « je me lève »).</p>`;
  const W = 980, H = 240, L = 44, T = 14, B = 26, R = 12;
  const debut = Date.parse(dom.debut + 'T00:00:00Z'), fin = Date.parse(dom.fin + 'T00:00:00Z'), nj = Math.max(1, Math.round((fin - debut) / 864e5) + 1);
  const X = d => L + ((Date.parse(d + 'T00:00:00Z') - debut) / 864e5 + 0.5) / nj * (W - L - R);
  /*
   * L'AXE VIENT DES NUITS (voir nuits-axe.js). Il allait de 20 h à 14 h, en
   * dur : un coucher à 6 h et un lever à 15 h 30 n'y étaient pas
   * représentables — le lever se repliait AVANT le coucher, et la barre
   * tombait à un trait de neuf minutes. C'est ce qu'on voyait à l'écran.
   */
  const { origine, haut, posees } = poserLesNuits(dans);
  const Y = t => T + Math.min(haut, Math.max(0, t)) / haut * (H - T - B);
  const bw = Math.max(1.5, Math.min(10, (W - L - R) / nj * 0.7));
  const teinte = h => h == null ? 'var(--ink-faint)' : h < 5 ? 'var(--danger)' : h < 6.5 ? 'var(--warn)' : h <= 9.5 ? 'var(--accent)' : 'var(--warn)';
  const barres = posees.map(({ nuit: n, de, a }) => {
    const tip = `${fmtDay(n.date)} · couché ${n.coucher ?? '—'} · levé ${n.lever ?? '—'} · ${dureeTxt(dureeDeLaNuit(n))}${n.source === 'dit' ? ' · dit' : n.source === 'poste' ? ' · poste' : ''}${n.souci ? `\n⚠ ${n.souci}` : ''}`;
    if (de == null) return '';
    if (a == null) {
      return `<circle cx="${X(n.date).toFixed(1)}" cy="${Y(de).toFixed(1)}" r="${(bw / 2).toFixed(1)}" fill="${teinte(null)}" data-date="${n.date}" data-tip="${esc(tip)}"/>`;
    }
    const yc = Y(de), yl = Y(a);
    return `<rect x="${(X(n.date) - bw / 2).toFixed(1)}" y="${yc.toFixed(1)}" width="${bw.toFixed(1)}" height="${Math.max(1.5, yl - yc).toFixed(1)}" rx="${Math.min(3, bw / 2).toFixed(1)}" fill="${teinte(dureeDeLaNuit(n))}" opacity="${n.source === 'dit' ? '.55' : '.9'}" data-date="${n.date}" data-tip="${esc(tip)}"/>${
      n.souci ? `<circle cx="${X(n.date).toFixed(1)}" cy="${(yl + 6).toFixed(1)}" r="2.6" class="nsouci"><title>${esc(n.souci)}</title></circle>` : ''}`;
  }).join('');
  const axe = graduations(origine, haut).map(({ t, texte }) => `<line x1="${L}" x2="${W - R}" y1="${Y(t).toFixed(1)}" y2="${Y(t).toFixed(1)}" class="ngrid"/><text x="${L - 6}" y="${(Y(t) + 3.5).toFixed(1)}" text-anchor="end" class="naxe">${texte}</text>`).join('');
  // Les mois, en bas.
  const mois = []; for (let t = debut; t <= fin; t += 864e5) { const d = new Date(t); if (d.getUTCDate() === 1 || t === debut) mois.push(d.toISOString().slice(0, 10)); }
  const axeX = mois.filter((d, i, a) => nj <= 60 || i % Math.ceil(a.length / 12) === 0).map(d => `<text x="${X(d).toFixed(1)}" y="${H - 8}" text-anchor="middle" class="naxe">${['jan', 'fév', 'mar', 'avr', 'mai', 'juin', 'juil', 'aoû', 'sep', 'oct', 'nov', 'déc'][new Date(d + 'T00:00:00Z').getUTCMonth()]}${nj > 400 ? ' ' + d.slice(2, 4) : ''}</text>`).join('');
  /*
   * LES MÉDIANES SONT CIRCULAIRES POUR LES HEURES, PLATES POUR LES DURÉES.
   * Une médiane à plat de 23:30 et 00:30 vaut midi — l'heure exactement
   * opposée à celle où la personne dort.
   */
  const mC = medianeHoraire(dans.map(n => enHeures(n.coucher))),
        mL = medianeHoraire(dans.map(n => enHeures(n.lever))),
        mS = mediane(dans.map(dureeDeLaNuit));
  const soucis = dans.filter(n => n.souci);
  const resume = `<span class="mono">${dans.length} nuit${dans.length > 1 ? 's' : ''}</span>${mC != null ? ` · couché vers <span class="mono">${enHHMM(mC)}</span>` : ''}${mL != null ? ` · levé vers <span class="mono">${enHHMM(mL)}</span>` : ''}${mS != null ? ` · <span class="mono">${dureeTxt(mS)}</span> de sommeil (médianes)` : ''}`;
  return `<div class="nuitscard">
    <p class="faint" style="font-size:11.5px;margin:0 0 4px">${resume}</p>
    <svg viewBox="0 0 ${W} ${H}" class="nuitsvg" role="img" aria-label="Les nuits : du coucher au lever, une barre par nuit">
      ${axe}${barres}${axeX}
    </svg>
    <div class="legend">
      <i style="background:var(--danger)"></i><span>moins de 5 h</span>
      <i style="background:var(--warn);margin-left:8px"></i><span>5 à 6 h 30, ou plus de 9 h 30</span>
      <i style="background:var(--accent);margin-left:8px"></i><span>6 h 30 à 9 h 30</span>
      <span style="margin-left:12px">une barre pâle = dit au compagnon · un point = à vérifier</span>
    </div>
    ${soucis.length ? `<details class="nuitsoucis"><summary>${soucis.length} nuit${soucis.length > 1 ? 's' : ''} à vérifier</summary><ul>${soucis.slice(-12).reverse().map(n => `<li><button class="fjour" data-date="${n.date}">${esc(fmtDay(n.date))}</button> ${esc(n.souci)}</li>`).join('')}</ul></details>` : ''}
  </div>`;
}

function gridMarkup(grid, bascules = new Map()) {
  const today = S.today;
  return `<table class="grid">
    <tr><th></th>${Array.from({ length: 31 }, (_, i) => `<th>${i + 1}</th>`).join('')}<th></th></tr>
    ${grid.months.map(mo => `<tr>
      <th class="mo">${MONTHS_FR[mo.month - 1]}</th>
      ${mo.days.map(d => {
        if (!d) return '<td></td>';
        const has = d.note !== null && d.note !== undefined;
        // Le signe de veille passe AVANT la note : une année se feuillette pour
        // voir les périodes, et trois alertes en une semaine ne doivent pas se
        // perdre parce que ces jours-là n'ont pas de note chiffrée.
        const al = d.veille ? ` aveille ${d.veille}` : '';
        const bs = bascules.get(d.date) ?? [];
        // L'écart à la référence LISSÉE : celui de la couleur (stats.js).
        const ec = d.ecart ?? d.delta;
        const tip = `${fmtDay(d.date)}${has ? `\n${d.note}/10 · écart ${ec > 0 ? '+' : ''}${Math.round(ec * 10) / 10}` : ''}${d.veille ? `\n${veilleTitre(d.veille).replace(' · ⚠ ', '⚠ ')}` : ''}${bs.map(b => `\n↕ ${b.phrase}`).join('')}`;
        return `<td class="cell${has ? ' has' : ''}${d.date === today ? ' today' : ''}${al}${bs.length ? ' abascule' : ''}"
          ${(has || d.veille || bs.length) ? `data-date="${d.date}" data-tip="${esc(tip)}"` : ''}
          ${has ? `style="background:${deltaColor(ec)}"` : ''}>${
          d.veille ? `<span class="cellveille">${alerteGlyph(13)}</span>` : ''}${
          bs.length ? '<i class="cellbascule"></i>' : ''}</td>`;
      }).join('')}
      <td class="avg">${mo.avg ?? ''}</td>
    </tr>`).join('')}
  </table>`;
}

/* ==================== les notes, en lecture ====================
 *
 * IL N'Y A PLUS DE FORMULAIRE.
 *
 * Il y en avait un, replie, dans trois vues : « + une note apportee », une
 * zone de texte, trois boutons radio pour dire de quand ca parle. Personne
 * n'ouvre un formulaire pour deposer un souvenir. On le raconte.
 *
 * Les notes arrivent donc par la conversation : on colle son texte, le
 * compagnon reconnait que ce n'est pas la journee du jour et le range avec
 * ranger_notes. Ce qui est stocke reste le texte de la personne, mot pour mot
 * -- le compagnon declenche le rangement, il ne dicte jamais ce qui est range.
 *
 * Ce qui reste ici : de quoi RELIRE ce qu'il a rangé, et le retirer.
 */

/**
 * Les notes rattachées à la journée ouverte, en lecture.
 *
 * Rien si elle n'en porte aucune — une carte vide qui dit « rien ici » sur
 * quatre vues sur cinq apprend seulement qu'il existe un endroit où il ne se
 * passe rien.
 */
function notesDuJourMarkup(notes) {
  if (!notes?.length) return '';
  return `<div class="card carnetcard">
    <div class="cardhead">
      <h2 title="Des notes prises ailleurs, rangées depuis la conversation. Elles ne comptent jamais comme des journées écrites.">Notes rangées ici</h2>
    </div>
    <div class="cnliste">${notes.map(carnetItemMarkup).join('')}</div>
  </div>`;
}

/*
 * UNE NOTE EST REPLIEE JUSQU'A CE QU'ON L'OUVRE.
 *
 * Une note collee fait souvent trois mille signes. Deroulees, dix d'entre elles
 * remplissent quinze ecrans, et l'on ne peut plus retrouver celle qu'on
 * cherche : une liste ou rien ne se distingue n'est pas une liste, c'est un mur.
 *
 * Repliee, elle tient sur une pastille : l'icone de ce dont elle parle, sa
 * date, et sa taille. Ce n'est pas un resume -- un resume serait une
 * reformulation, et ses mots lui appartiennent. C'est de quoi savoir laquelle
 * ouvrir.
 *
 * Une note ne doit jamais pouvoir se lire comme une journee : lisere a gauche,
 * fond en retrait, et la date d'apport affichee quand elle differe du jour dont
 * la note parle. Une note ecrite quatre ans apres le jour qu'elle raconte n'a
 * pas le meme statut qu'une note du soir meme, et le cacher serait un
 * deplacement silencieux.
 */
const CN_OUVERTES = new Set();

/** « 3 200 signes » plutôt qu'un extrait : un extrait promet un résumé. */
const tailleNote = n => n >= 1000 ? `${Math.round(n / 100) / 10} k signes` : `${n} signes`;

function carnetItemMarkup(n) {
  const ouvert = CN_OUVERTES.has(n.id);
  const apporte = n.cree_le?.slice(0, 10);
  const decale = n.jour && apporte && apporte !== n.jour;
  const situe = n.jour ? fmtDay(n.jour)
              : n.quand ? `sans date · ${n.quand}`
              : 'sans date';
  return `<div class="cnitem${ouvert ? ' ouverte' : ''}">
    <button class="cnpuce" data-cnouvre="${n.id}" aria-expanded="${ouvert}">
      <span class="cnicone">${icone(n.theme ?? 'jalon', 15)}</span>
      <span class="cnquand">${esc(situe)}</span>
      <span class="cntaille mono">${tailleNote(n.texte.length)}</span>
    </button>
    ${ouvert ? `<div class="cncorps">
      <div class="cnmeta">
        ${n.jour ? `<button class="cndate" data-goto="${n.jour}">${ico('fleche', 12)}ouvrir le ${fmtDay(n.jour)}</button>` : ''}
        ${apporte ? `<span class="faint">${decale ? 'apportée le' : 'donnée le'} ${fmtDay(apporte)}</span>` : ''}
        <button class="repdel" data-delcn="${n.id}" title="Retirer cette note"
                aria-label="Retirer cette note">retirer</button>
      </div>
      ${n.termes?.length ? `<div class="cntermes">${n.termes.map(t =>
        `<span>${esc(motLisible(t))}</span>`).join('')}</div>` : ''}
      <p class="cntexte">${esc(n.texte)}</p>
    </div>` : ''}
  </div>`;
}

/* ============================== vue : moi ==============================

   Le tableau de bord. Il repond a « ou j'en suis », pas a « qu'est-ce que je
   comprends de moi » -- cette question-la est celle de Ma carte, et elle
   demande de lire. Ici on regarde.

   Trois etages, du plus large au plus proche :
     1. LES PISTES : les deux ou trois grandes directions que dessinent les
        themes ensemble. Peu nombreuses par construction, et jamais un verdict.
     2. LE MOIS : un calendrier ou l'on se balade de jour en jour, avec la
        journee ouverte juste dessous. Annee montre quatre ans d'un coup ;
        ici on voit UN mois, en grand, et on clique.
     3. LES ECARTS : ce qui distingue une journee de sa propre moyenne. Mesures
        par le serveur, phrase comprise -- aucun de ces nombres n'a traverse un
        modele.
                                                                            */

let MOI = null;                 // la reponse de /api/moi

/*
 * OU S'AFFICHE LA JOURNEE OUVERTE.
 *
 * Le meme rendu sert dans « Ma carte » (on ouvre une journee depuis une preuve)
 * et dans « Moi » (on la choisit dans le calendrier). Ce qui change est ce
 * qu'il y a AUTOUR et ou ramene le retour -- pas la journee elle-meme. Deux
 * copies du meme ecran finiraient par diverger sur la note, et la note est ce
 * qu'on ne peut pas se permettre de rendre deux fois differemment.
 */
let JOUR_DANS = 'mirror';

/** La porte unique vers une journee, depuis n'importe ou dans l'application. */
async function ouvrirJour(date) {
  view = 'moi'; syncNav();
  return renderMoi(date);
}


/**
 * UNE PISTE. Le seul endroit de l'application ou un mot lourd peut s'ecrire.
 *
 * Ce qui l'empeche de devenir une etiquette n'est pas le ton, c'est la forme :
 * le cadre dit « une piste, du cote de » AVANT le mot, chaque piste porte ce
 * qui va CONTRE elle, et les themes qu'elle regroupe sont la, cliquables, avec
 * leurs journees datees derriere. On peut donc toujours aller verifier.
 *
 * Le cadre est dans l'interface et pas dans la phrase du modele : une consigne
 * de formulation s'oublie, une structure non.
 */
/**
 * « MOI » NE MONTRE PLUS QU'UN MOIS, ET LA JOURNEE QU'ON Y CHOISIT.
 *
 * Il portait quatre choses avant d'arriver au calendrier : un compte de
 * journées, un compte de textes, une référence, une série — puis trois cartes
 * de pistes, puis une phrase d'avertissement. Cinq écrans de haut pour un onglet
 * dont le geste est « ouvrir un jour ». Les pistes n'ont pas disparu du
 * produit : elles vivent dans « Ma carte », sous la carte qui les porte, où
 * elles sont à leur place.
 *
 * Le mois se lit de gauche à droite, une case par jour. Une grille de sept
 * colonnes range les journées par jour de semaine — utile pour voir « tous mes
 * lundis », inutile ici : ce qu'on suit dans un journal, c'est une SUITE, et
 * une suite se lit sur une ligne.
 */
/*
 * CE QUE DIT LE SIGNE D'ALERTE SUR LE CALENDRIER.
 *
 * Il ne se substitue pas au détail — la phrase qui l'a déclenché s'ouvre en
 * cliquant le jour. Sur la case, il dit juste QUOI surveiller, et assez pour
 * qu'une crise ne passe pas inaperçue en feuilletant : c'est le seul rôle d'un
 * signe sur un ruban de trente jours.
 */
/*
 * LE GLYPHE D'ALERTE, PLEIN — pour qu'il se voie d'un coup d'œil.
 *
 * Le triangle en simple trait se perdait dans une case de 15 px sur fond
 * coloré. Ici il est REMPLI de la couleur du niveau, avec un point
 * d'exclamation sombre au centre et un liseré sombre : il tranche sur une case
 * verte comme sur une rouge. `currentColor` porte la couleur du niveau (--vc).
 */
const alerteGlyph = (t = 12) => `<svg viewBox="0 0 18 18" width="${t}" height="${t}"
  class="ico ialerte" aria-hidden="true" focusable="false">
  <path d="M9 2.1 16.75 15.6a1 1 0 0 1-.87 1.5H2.12a1 1 0 0 1-.87-1.5z"
    fill="currentColor" stroke="#141109" stroke-width="1" stroke-linejoin="round"/>
  <path d="M9 6.7v3.5" stroke="#141109" stroke-width="1.7" stroke-linecap="round"/>
  <circle cx="9" cy="13" r="1.05" fill="#141109"/></svg>`;

const veilleTitre = n => n === 'rouge'
  ? ' · ⚠ à surveiller — une blessure ou une surdose est écrite ce jour-là'
  : n === 'jaune'
  ? ' · ⚠ à surveiller — le suicide, un moyen de se faire mal ou un excès a été évoqué'
  : '';

/* Ce que dit chaque GENRE de signe — par genre, pas par couleur : « le suicide
   a été évoqué » et « un objet dangereux était à portée » sont deux jaunes, et
   ce ne sont pas la même journée. Reflète server/veille.js (DIT). */
const VEILLE_DIT = {
  suicide:  'le suicide a été évoqué',
  envie_mal: 'l’envie de se faire du mal est écrite ce jour-là',
  moyen:    'quelque chose pour se faire mal était à portée',
  en_main:  'quelque chose pour se faire mal était dans ta main, en écrivant',
  dereel:   'un moment où le réel s’est décollé',
  blessure: 'une blessure est écrite ce jour-là',
  evoque_passe: 'une blessure ou une surdose passée a été évoquée',
  substance: 'un excès d’alcool ou une prise de substance est écrite ce jour-là',
  surdose:  'une surdose est écrite ce jour-là'
};

/**
 * LE SIGNE DE VEILLE, SUR LA JOURNÉE OUVERTE, AVEC SA PREUVE.
 *
 * Le calendrier ne porte que le niveau ; ici on montre POURQUOI — la phrase que
 * la personne a écrite, celle qui a déclenché le signe. Un signe sans sa preuve
 * serait un verdict de machine ; avec elle, c'est un rappel de ce qu'on a
 * écrit, et si le signe est faux ça se voit tout de suite. Le 3114 n'apparaît
 * que sur un rouge — le serveur ne remplit `aide` que là.
 */
function veilleBanner(v) {
  if (!v?.niveau) return '';
  const phrases = [...new Set((v.motifs ?? []).map(mo => VEILLE_DIT[mo.genre]).filter(Boolean))];
  const quoi = phrases.length ? phrases.join(' · ')
             : v.niveau === 'rouge' ? VEILLE_DIT.blessure : VEILLE_DIT.suicide;
  return `<div class="veillecard ${esc(v.niveau)}">
    <div class="vtete">${ico('alerte', 15)}<b>À surveiller</b><span class="vquoi">${esc(quoi)}</span></div>
    ${v.extrait ? `<blockquote class="vextrait">« ${esc(v.extrait)} »</blockquote>` : ''}
    ${v.aide ? `<p class="vaide">${esc(v.aide)}</p>` : ''}
  </div>`;
}

function moisRuban(m, date) {
  const cases = m.calendrier ?? [];
  if (!cases.length) return '';
  const mois = (MIR_CAL.curseur ?? date.slice(0, 7));
  const [an, mo] = mois.split('-').map(Number);
  const precedent = mo === 1 ? `${an - 1}-12` : `${an}-${String(mo - 1).padStart(2, '0')}`;
  const suivant = mo === 12 ? `${an + 1}-01` : `${an}-${String(mo + 1).padStart(2, '0')}`;
  const apresAujourdhui = suivant > jourCivil().slice(0, 7);

  return `<div class="moisbar">
    <button class="moisfl" data-mois="${precedent}" aria-label="Mois précédent">‹</button>
    <span class="moisnom">${MOIS_LONG[mo - 1]} <span class="faint mono">${an}</span></span>
    <button class="moisfl" data-mois="${suivant}" ${apresAujourdhui ? 'disabled' : ''} aria-label="Mois suivant">›</button>
  </div>
  <div class="moisruban" style="--n:${cases.length}">
    ${cases.map(c => {
      const note = c.note !== null && c.note !== undefined;
      const futur = c.date > jourCivil();
      return `<button class="mjour${c.date === date ? ' ouvert' : ''}${futur ? ' futur' : ''}${c.veille ? ` aveille ${c.veille}` : ''}"
        data-cal="jour" data-d="${c.date}" ${futur ? 'disabled' : ''}
        ${note ? `style="background:${deltaColor(c.ecart ?? c.delta ?? 0)}"` : ''}
        title="${esc(fmtDay(c.date))}${note ? ` · ${c.note}/10` : ''}${c.texte ? ' · écrit' : ''}${veilleTitre(c.veille)}">
        <span class="mjn">${Number(c.date.slice(8))}</span>
        ${c.texte ? '<span class="mjpt"></span>' : ''}
        ${c.veille ? `<span class="mjveille">${alerteGlyph(15)}</span>` : ''}
      </button>`;
    }).join('')}
  </div>`;
}

const MOIS_LONG = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin',
                   'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre'];

async function renderMoi(date, { garderCal = false, rafraichir = false } = {}) {
  JOUR_DANS = 'moi';
  /* Chargé EN FOND : rien dans la vue ne le lit, et l'attendre retardait le
     jour d'un aller-retour réseau à chaque ouverture de l'onglet. */
  if (!MOI || rafraichir) api('/api/moi').then(m => { MOI = m; }, () => { MOI = null; });
  const vue = renderMirror(date ?? MIRROR_DATE ?? S.today, { garderCal });
  /*
   * LA SYNCHRONISATION CONTINUE EN FOND, SANS PANNEAU.
   *
   * Le grand panneau Quantified Self a été retiré : il redisait en bas ce que
   * « Ce qui a été mesuré » porte déjà en haut. Mais son travail utile reste —
   * ouvrir aujourd'hui va chercher le digest à jour sur la machine, pour que
   * lever, coucher, sommeil et écran soient frais. `chargerQS` ne peint donc
   * plus rien (son hôte a disparu), il ne fait que le tirage ; la journée se
   * repeint toute seule quand la synchro rentre.
   *
   * La date est calculée ici et passée en clair plutôt que lue depuis l'état
   * qu'une autre fonction vient de poser : deux vues du même jour ne peuvent
   * plus se désynchroniser.
   */
  chargerQS(date ?? MIRROR_DATE ?? S.today);
  return vue;
}

/* ============================= vue : miroir ============================= */

let MIRROR_DATE = null;
/* L'échelle de la journée ouverte, repliée par défaut : on relit une journée
   cent fois pour une fois qu'on la renote. */
let DAY_NOTE_OUVERT = false;
let MIRROR_CARNET = null;   // les notes du jour ouvert, pour le message de suppression
/*
 * Le curseur du calendrier, distinct du jour ouvert.
 *
 * L'ancien calendrier naviguait avec des liens vers le 1er du mois voisin : on
 * ne pouvait pas regarder mars sans ouvrir le 1er mars. Feuilleter et choisir
 * sont deux gestes differents, et les confondre fait perdre la journee qu'on
 * etait en train de lire.
 */
let MIR_CAL = { vue: 'jour', curseur: null };

/**
 * Surligne les termes qui ont fait matcher. Montrer POURQUOI ca ressort.
 *
 * Deux pieges, tous deux visibles a l'oeil sur un journal francais :
 *
 *  - Les termes arrivent normalises (sans accent) et le texte, lui, en a. Une
 *    recherche litterale de « fatigue » ne trouve jamais « fatigué » -- et
 *    « fatigué » est precisement le genre de mot qu'on veut voir surligne. On
 *    cherche donc sur une copie aplatie de meme longueur, et on decoupe le
 *    texte d'origine aux positions trouvees.
 *  - Certains termes sont des expressions (« me_faire_du_mal »). On les
 *    surligne entieres : dans « envie de me faire du mal », designer « envie »
 *    designe la mauvaise moitie de la phrase.
 *
 * `forts` sont les termes qui nomment un etat ou un mecanisme plutot qu'une
 * circonstance ; ils recoivent un surlignage plus appuye.
 */
function aplat(s) {
  // Longueur preservee : une unite entre, une unite sort. Les index restent
  // valides sur le texte d'origine.
  let out = '';
  for (let i = 0; i < s.length; i++) {
    const d = s[i].normalize('NFD').replace(/[̀-ͯ]/g, '');
    out += d.length === 1 ? d : s[i];
  }
  return out;
}

const echapRe = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

function highlight(text, terms = [], forts = []) {
  if (!terms.length) return esc(text);
  const fort = new Set(forts);
  const plat = aplat(text);
  const spans = [];

  // Les plus longs d'abord : une expression doit gagner contre ses morceaux.
  const ordre = [...new Set(terms)].sort((a, b) => b.length - a.length);
  for (const t of ordre) {
    const parts = t.split('_').map(w => echapRe(w) + '[a-z0-9]*');
    const re = new RegExp(`(?<![a-z0-9])(${parts.join('[^a-z0-9]+')})`, 'gi');
    let m;
    while ((m = re.exec(plat)) !== null) {
      const a = m.index, b = a + m[1].length;
      if (spans.some(s => a < s.b && b > s.a)) continue;   // pas de chevauchement
      spans.push({ a, b, fort: fort.has(t) });
    }
  }
  if (!spans.length) return esc(text);

  spans.sort((x, y) => x.a - y.a);
  let out = '', cur = 0;
  for (const s of spans) {
    out += esc(text.slice(cur, s.a));
    out += `<mark${s.fort ? ' class="fort"' : ''}>${esc(text.slice(s.a, s.b))}</mark>`;
    cur = s.b;
  }
  return out + esc(text.slice(cur));
}

/** « me_faire_du_mal » se lit « me faire du mal ». */
const motLisible = t => String(t).replace(/_/g, ' ');

/** L'etiquette « voici pourquoi ca ressort », les mots qui pesent en tete. */
function termesMarkup(it) {
  const fort = new Set(it.forts ?? []);
  return (it.terms ?? [])
    .map(t => `<span class="${fort.has(t) ? 'tfort' : ''}">${esc(motLisible(t))}</span>`)
    .join(' · ');
}

/* ===================== la lecture =====================
 *
 * CE QUE LE MIROIR MONTRE MAINTENANT.
 *
 * Il montrait une journee : son texte, sa note, celles qui lui ressemblaient.
 * C'etait utile et ca reste la -- mais ce n'etait pas une vue d'ensemble, et
 * une vue d'ensemble est exactement ce qu'un journal de quatre ans ne donne
 * jamais tout seul.
 *
 * La lecture est faite par le compagnon, sur tout le corpus, et elle n'est PAS
 * une carte de mots. La carte compte des co-occurrences : elle sait dire que
 * « fatigue » et « boulot » tombent la meme semaine, et elle s'arrete la. Un
 * fonctionnement comme « les remontees ne tiennent pas trois jours » n'a aucun
 * mot en commun d'une occurrence a l'autre.
 *
 * TROIS FENETRES, UN CURSEUR. Court, moyen, long : la meme question posee a
 * trois distances. Ce qui domine le mois n'est pas ce qui structure quatre ans,
 * et lire l'un pour l'autre est l'erreur qu'une seule fenetre garantit.
 */

let MIR_THEME = null;          // le theme deplie
let LECTURE = null;
/* Les fonctionnements : calculés sans modèle, invalidés dès qu'on écrit ou qu'une mesure arrive. */
let FONCT = null;
let PRISES = null;
/* La même carte, sur un peu plus d'un an, pour la grille de l'Année : les bascules
   n'ont de sens que posées sur les jours qu'elles datent. */
let FONCT_AN = null;
/* Les nuits (coucher, lever, durée), sur deux ans : la vue Année les dessine dans sa fenêtre. */
let NUITS = null;
/*
 * LA BANDE, SOUS LA CARTE.
 *
 * `BANDE_VISE` : la chose survolée, par son indice de nœud — c'est le fil qui
 * relie les deux moitiés, et il vaut dans les deux sens (un rond de la carte
 * allume ses jours, ses jours rallument son rond).
 * `BANDE_MODE` : null = la bande liée ; sinon la couche isolée du mode lecture.
 */
let BANDE_VISE = null, BANDE_MODE = null, BANDE_LECTURE = false;
let LECTURE_EN_COURS = false;
/*
 * LA DERNIERE ERREUR DE LECTURE, GARDEE A L'ECRAN.
 *
 * Elle partait en `toast()` : deux secondes, puis la page retombait sur
 * « Lancer la lecture » -- exactement l'ecran qu'on voit quand on n'a jamais
 * rien lance. Quelqu'un dont la lecture echoue a chaque fois voit donc un
 * bouton qui ne fait rien, sans jamais savoir pourquoi, et finit par conclure
 * qu'il n'a pas acces a la fonctionnalite. C'est ce qui s'est passe.
 *
 * Une panne qui ne se dit pas est pire qu'une panne : elle se lit comme une
 * absence.
 */
let LECTURE_ERR = null;


/** Une barre par période. Petite, sans axe : c'est une forme, pas un graphe. */
/**
 * QUAND EST-CE ARRIVÉ — une marque par JOUR, sur un axe de temps réel.
 *
 * La frise groupait par mois : vingt occurrences étalées sur six mois faisaient
 * six barres, et la forme qu'on lisait était celle du calendrier, pas celle du
 * mécanisme. Un mois aplatit dans les deux sens — une salve de cinq jours
 * d'affilée et cinq occurrences réparties sur trente jours sortaient
 * identiques, alors que c'est précisément ce qu'on vient distinguer.
 *
 * L'AXE EST LE TEMPS, PAS LE RANG. Poser une marque par occurrence, également
 * espacées, redonnerait le même mensonge en plus fin : deux jours de suite et
 * deux mois d'écart se dessineraient pareil. Ici un vide est un vide, à
 * l'échelle. C'est le seul axe qui répond à « est-ce que ça revient tous les
 * jours, par salves, ou trois fois dans l'année ? ».
 *
 * On dessine sur toute la période OBSERVÉE (du premier au dernier jour, avec au
 * moins un mois de large) et pas sur les seuls jours marqués : sans ça, un
 * mécanisme vu trois fois en une semaine remplirait la frise autant qu'un
 * mécanisme vu trois fois en trois ans.
 *
 * @param {Array<{periode: string, valeur: number}>} serie  un point par jour
 */
/**
 * @param {{de?: string, a?: string}} bornes  l'axe IMPOSÉ, quand un autre dessin
 *   doit partager exactement le même. Sans elles, l'axe se déduit des points —
 *   c'est le comportement historique, et celui de tous les autres appels.
 *
 *   Deux frises qui se superposent en croyant partager un axe alors que chacune
 *   se recadre sur ses propres bornes est pire que deux dessins séparés : l'œil
 *   lit une coïncidence de dates qui n'existe pas.
 */
function serieMarkup(serie, { titre = 'reconnu', de = null, a = null } = {}) {
  const pts = (serie ?? []).filter(p => /^\d{4}-\d{2}-\d{2}$/.test(p?.periode ?? ''));
  if (!pts.length) return '';
  const jour = d => Math.floor(Date.parse(d + 'T00:00:00Z') / 864e5);
  const j0 = jour(de ?? pts[0].periode), j1 = jour(a ?? pts.at(-1).periode);
  // Trente jours de large au minimum : sur une plage d'un ou deux jours, une
  // marque occuperait la moitié de la frise et se lirait comme « tout le temps ».
  const large = Math.max(30, j1 - j0);
  const H = 22, W = 100;
  const x = d => ((jour(d) - j0) / large) * W;
  const marques = pts.map(p => {
    const h = [2, 40, 70, 100][p.valeur] ?? 40;
    /* `dit` : ce que la personne a écrit de la quantité ce jour-là, quand elle
       l'a écrit. Absent, on ne met rien — on ne dit pas « 1 ». */
    return `<rect x="${x(p.periode).toFixed(2)}" y="${(H * (1 - h / 100)).toFixed(2)}"
      width="0.9" height="${(H * h / 100).toFixed(2)}" rx="0.4"
      ><title>${esc(fmtDay(p.periode))} · ${titre}${esc(p.dit ?? '')}</title></rect>`;
  }).join('');
  const jours = j1 - j0 + 1;
  return `<span class="tserie" role="img"
      aria-label="${esc(`${pts.length} ${titre} sur ${jours} jours`)}"
      title="${esc(`${pts.length} ${titre}, du ${fmtDay(pts[0].periode)} au ${fmtDay(pts.at(-1).periode)}`)}">
    <svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="none">${marques}</svg>
  </span>`;
}

/*
 * UNE SEULE LISTE DE MECANISMES, ET ELLE EST COLOREE.
 *
 * Il y en avait deux, l'une au-dessus de l'autre. Les MOTIFS -- ce que le
 * compagnon reconnait en conversation, tout de suite, avec un compte -- en
 * cartes colorees. Les THEMES -- ce qu'il tire d'une relecture de tout le
 * corpus, avec des preuves datees et une evolution -- en lignes grises en
 * dessous. Deux formes, deux couleurs, deux endroits, pour deux facons de
 * repondre a la meme question : « qu'est-ce qui revient chez moi ? »
 *
 * Une seule liste maintenant, et une seule forme. Ce qui les distingue reste
 * visible, mais dans le contenu et pas dans le decor : un motif s'ouvre sur les
 * journees ou il a ete reconnu, un theme sur les extraits qui le montrent.
 *
 * LA COULEUR EST DECLAREE, ET ELLE LE DIT. Toutes les teintes viennent de la
 * bande 232-336, disjointe de la rampe des notes. Un mecanisme est ce que le
 * compagnon comprend, pas ce que les journees mesurent : il ne peut donc pas
 * emprunter le vert d'une bonne journee, meme par accident.
 */

/**
 * LA TEINTE SUIT LE NOM, PAS LE RANG.
 *
 * Elle etait prise a l'index. Une piste qui passait de la deuxieme a la
 * premiere place changeait donc de couleur, et avec elle son ilot sur la carte
 * et tous ses mecanismes en dessous -- alors que rien de ce qu'elle disait
 * n'avait bouge. Sur la carte, la couleur est ce qu'on reconnait AVANT d'avoir
 * lu le titre : la faire tourner revient a rendre la carte etrangere.
 *
 * Une piste porte maintenant SA teinte, posee par le serveur et reconduite
 * d'une lecture a l'autre. L'index ne sert plus que de repli pour les lectures
 * enregistrees avant ce changement.
 */
const teintePiste = (p, i) => TEINTES_DECLAREES.includes(p?.teinte)
  ? p.teinte : TEINTES_DECLAREES[i % TEINTES_DECLAREES.length];

/**
 * La teinte d'un thème : celle de la piste qui le regroupe.
 *
 * Trois vues, un seul code couleur — l'îlot sur la carte, son titre dans
 * « Moi », ses mécanismes dans « Année » — sinon la même chose se présente en
 * trois couleurs et il faut la rechercher à chaque écran. Un thème hors de
 * toute piste tire la sienne de son propre nom : rien à quoi la rattacher,
 * mais au moins elle ne bouge plus quand un autre thème apparaît avant lui.
 */
function teinteTheme(t, i, pistes = []) {
  const nom = String(t?.nom ?? '').toLowerCase();
  const j = pistes.findIndex(p => (p.themes ?? []).some(x => String(x).toLowerCase() === nom));
  if (j >= 0) return teintePiste(pistes[j], j);
  let h = 2166136261;
  for (let k = 0; k < nom.length; k++) { h ^= nom.charCodeAt(k); h = Math.imul(h, 16777619); }
  return TEINTES_DECLAREES[(h >>> 0) % TEINTES_DECLAREES.length];
}

/**
 * Un mécanisme, quelle que soit sa provenance.
 *
 * @param {object} m  { cle, nom, teinte, intensite, serie, quoi, compte, corps }
 */
/**
 * UN MÉCANISME : SON NOM, ET UNE BARRE PLUTÔT QU'UN NOMBRE.
 *
 * « 16× » demande de lire un nombre, puis de le comparer au précédent, puis au
 * suivant. Une longueur posée sur une base commune se compare sans être lue :
 * c'est le deuxième encodage le plus précis après la position (Cleveland &
 * McGill), et de loin le plus rapide pour « lequel revient le plus ».
 *
 * On retire aussi la petite série : elle encodait une troisième fois ce que le
 * nombre et la barre disaient déjà, dans quinze pixels où rien ne se distingue.
 * Elle reste dans le détail, ouvert au clic, à une taille où elle veut dire
 * quelque chose.
 *
 * `max` est le plus grand compte de la liste : c'est lui qui donne la base
 * commune. Sans lui, chaque barre serait à sa propre échelle et les longueurs
 * ne se compareraient plus — le défaut exact qu'on vient corriger.
 */
function mecaMarkup(m, max = 0) {
  const ouvert = MIR_THEME === m.cle;
  const part = max > 0 && m.compte ? Math.max(6, Math.round(100 * m.compte / max)) : 0;
  return `<div class="meca${ouvert ? ' ouvert' : ''}" style="--m:${m.teinte}"
       data-meca="${esc(m.cle)}">
    <button class="mhead" aria-expanded="${ouvert}"
      ${m.compte ? `title="reconnu ${m.compte} fois dans vos conversations"` : ''}>
      <span class="tpuce" data-i="${m.intensite}"></span>
      <span class="tnom">${esc(m.nom)}</span>
      ${m.compte
        ? `<span class="mbarre"><i style="width:${part}%"></i></span>
           <span class="mcompte mono">${m.compte}</span>`
        : `<span class="mbarre"></span><span class="mcompte"></span>`}
    </button>
    ${ouvert ? `<div class="tcorps">${serieMarkup(m.serie)}${m.corps}</div>` : ''}
  </div>`;
}

/*
 * TROIS VISIBLES, LE RESTE DERRIÈRE UN GESTE.
 *
 * La liste s'affichait entière, tout le temps. Onze mécanismes rangés par
 * fréquence, en permanence sous la carte, c'est une machine à se comparer à ce
 * qu'on devrait être — la distinction ressassement / réflexion de Treynor &
 * Nolen-Hoeksema porte sur la FORME, pas sur le contenu : la même liste nourrit
 * l'un ou l'autre selon qu'elle s'impose ou qu'on va la chercher.
 *
 * Rien n'est caché : le repli dit combien il y en a, et le reste est à un clic.
 * Ce n'est pas la même chose que de ne pas les montrer — c'est la différence
 * entre une liste qu'on consulte et une liste qui vous attend.
 *
 * Et le tri reste la FRÉQUENCE, jamais une gravité. Le nombre de fois est un
 * fait ; « à quel point c'est grave » serait un verdict, et le produit n'en
 * rend pas.
 *
 * Tous à la même échelle : c'est ce qui les rend comparables.
 */
const MECA_VISIBLES = 3;
const mecaListe = (liste, plier = true) => {
  const max = Math.max(0, ...liste.map(m => m.compte ?? 0));
  const rendre = l => l.map(m => mecaMarkup(m, max)).join('');
  if (!plier || liste.length <= MECA_VISIBLES + 1) return rendre(liste);
  const tete = liste.slice(0, MECA_VISIBLES), reste = liste.slice(MECA_VISIBLES);
  // Un mécanisme ouvert qui tomberait dans le repli disparaîtrait au clic
  // suivant : le repli s'ouvre alors avec lui.
  const dedans = reste.some(m => MIR_THEME === m.cle);
  return `${rendre(tete)}<details class="mecaplus"${dedans ? ' open' : ''}>
    <summary>${reste.length} autre${reste.length > 1 ? 's' : ''}</summary>
    ${rendre(reste)}
  </details>`;
};

/** Un thème de la lecture : ses preuves datées, son chiffre, ses liens. */
function themeMeca(t, i, pistes = []) {
  return {
    cle: t.nom, nom: t.nom, teinte: teinteTheme(t, i, pistes),
    intensite: t.intensite, serie: t.serie, compte: null,
    corps: `
      <p class="tquoi">${esc(t.quoi)}</p>
      ${/* Le chiffre. Il ne vient PAS du modèle : il a choisi lequel des faits
            déjà calculés porte ce thème, et le serveur a mis la phrase. C'est
            pour ça qu'on peut l'afficher tel quel — il n'a traversé personne
            qui aurait pu l'arrondir. */''}
      ${t.chiffre ? `<p class="tchiffre">${esc(t.chiffre)}</p>` : ''}
      <div class="tpreuves">${t.preuves.map(p => `<button class="tpreuve" data-jour="${p.date}">
        <span class="mono">${fmtDay(p.date)}</span>
        <span>${esc(p.extrait)}</span>
      </button>`).join('')}</div>
      ${t.liens?.length ? `<p class="tliens">avec ${t.liens.map(l =>
        `<button data-theme-aller="${esc(l)}">${esc(l)}</button>`).join(' · ')}</p>` : ''}`
  };
}

/**
 * Un motif suivi par le compagnon.
 *
 * Son intensité vient de la HAUTEUR DE SA DERNIERE BARRE, pas de son compte
 * total : la pastille dit « où il en est », la série dit « d'où il vient ».
 * Un motif reconnu vingt fois il y a deux ans et plus jamais depuis ne doit pas
 * s'afficher aussi gros que celui de la semaine dernière.
 */
function motifMeca(m) {
  /*
   * L'ANCRAGE REMPLACE LA RESSEMBLANCE DE NOMS.
   *
   * On cherchait un nœud dont le nom contenait celui du motif : « la weed »
   * trouvait « la weed le soir », et tout le reste ne trouvait rien. C'était
   * une coïncidence de vocabulaire présentée comme un lien, et elle manquait
   * précisément les cas intéressants — un mécanisme et la chose qu'il touche
   * ne portent presque jamais le même nom.
   *
   * L'ancrage, lui, est COMPTÉ : même test exact de Fisher sur la journée
   * écrite suivante que les liens de la carte (voir server/promotion.js). Il ne
   * dit pas « ça s'appelle pareil », il dit « ceci, et cela juste après, tant
   * de fois sur tant ». Et il vit tant que le motif est un motif : c'est la
   * flèche entre la liste et la carte, pas un nœud de plus.
   */
  const etat = (PROMOTION?.motifs ?? []).find(x => x.id === m.id) ?? null;
  const a = etat?.ancrages?.[0] ?? null;
  return {
    cle: `motif:${m.id}`, nom: m.nom, teinte: m.teinte,
    intensite: m.serie?.at(-1)?.valeur ?? 1,
    serie: m.serie, compte: m.vues,
    corps: `
      <p class="tquoi">${esc(m.mecanisme)}</p>
      <p class="mmeta">
        Reconnu <b>${m.vues}</b> fois, la dernière le ${fmtDay(m.vu_le.slice(0, 10))}.
      </p>
      ${a ? `<p class="mancre">${ico('fleche', 12)}Sur ta carte, ${
        esc(PROMO_SENS[a.sens](a.noeud))} — <b>${a.apres}</b> fois sur ${a.sur}.</p>` : ''}
      ${etat?.etat === 'promu' ? `<p class="mancre promuici">${ico('valider', 12)}Il est sur
        ta carte — tu l'as accepté.</p>` : ''}
      <div class="mpalette">
        ${TEINTES_DECLAREES.map(t => `<button data-teinte="${t}" data-pour="${m.id}"
          style="--t:${t}" aria-pressed="${m.teinte === t}" aria-label="Teinte ${t}"></button>`).join('')}
        <button class="repdel" data-delmotif="${m.id}"
                title="Ne plus suivre" aria-label="Ne plus suivre ${esc(m.nom)}">ne plus suivre</button>
      </div>`
  };
}

/**
 * Les deux sources dans une seule liste, triées par ce qu'elles pèsent
 * MAINTENANT — l'intensité d'abord, la longueur de la série ensuite. Un
 * mécanisme qui vient d'être reconnu remonte donc au-dessus d'un thème calme,
 * ce qui est l'ordre dans lequel on veut les lire.
 */
function mecanismes(lecture) {
  /*
   * DEUX ÉCHELLES QUI NE SE COMPARENT PAS, ET UN SEUL TRI : C'ÉTAIT LE DÉSORDRE.
   *
   * Un thème porte une `intensite` donnée par le modèle ; un motif porte celle
   * de son dernier point de série. Trier la liste mélangée sur ce champ donnait
   * un ordre qui n'était celui d'aucune des deux grandeurs — à l'écran :
   * 16×, 11×, 6×, 6×, 5×, 5×, 4×, 1×, 20×, 6×, 6×, 12×. On cherchait une
   * logique qu'il n'y avait pas.
   *
   * Chaque sorte est donc ordonnée par SA grandeur, et elles ne s'entrelacent
   * jamais : les motifs d'abord, par nombre de fois reconnus — c'est le chiffre
   * qu'ils portent et celui qu'on vient lire — puis les thèmes par intensité.
   * Un rang, une grandeur : la première règle d'une liste qui se lit.
   */
  const themes = (lecture?.themes ?? []).map((x, i) => themeMeca(x, i, lecture?.pistes ?? []))
    .sort((a, b) => (b.intensite - a.intensite) || ((b.serie?.length ?? 0) - (a.serie?.length ?? 0)));
  const motifs = (S.motifs?.liste ?? []).map(motifMeca)
    .sort((a, b) => (b.compte - a.compte) || a.nom.localeCompare(b.nom, 'fr'));
  return [...motifs, ...themes];
}

/**
 * LES MECANISMES, RANGES SOUS LEURS PISTES.
 *
 * La meme lecture se presentait de deux facons : des ilots nommes sur la carte,
 * et une liste a plat en dessous. On voyait donc « depression » sur la toile
 * sans jamais savoir lesquels de ces douze mecanismes la portaient.
 *
 * Ils sont maintenant groupes, avec la teinte de leur ilot -- la meme que sur la
 * carte et la meme que dans « Moi ». Trois vues, un seul code couleur : un nom
 * lu quelque part se retrouve partout ailleurs sans qu'on le cherche.
 *
 * Ce qui n'appartient a aucune piste vient a la fin, sans titre. Ce n'est pas un
 * reste : c'est ce qui n'entre pas dans une case, et tout n'a pas a y entrer.
 */
/**
 * UNE PASTILLE DE NOEUD : ce que la carte porte, en liste.
 *
 * Elle dit ce que le noeud dit sur la toile -- son genre par la couleur du
 * point, son nom, et le nombre de journees qu'il porte. Cliquer l'ouvre dans le
 * meme panneau que cliquer le noeud lui-meme : deux chemins, une seule reponse.
 */
function noeudChip(n) {
  const j = (n.jours ?? []).length;
  const ouvert = NOEUD_OUVERT && String(NOEUD_OUVERT).toLowerCase() === String(n.nom).toLowerCase();
  return `<button class="ncarte${ouvert ? ' ouvert' : ''}" data-noeud-ouvrir="${esc(n.nom)}"
      style="--g:${TEINTE_GENRE[n.genre] ?? TEINTE_GENRE.activite}"
      title="${esc(n.quoi || NOM_GENRE[n.genre] || '')}">
    <span class="ncpuce"></span>
    <span class="ncnomc">${esc(n.nom)}</span>
    ${j ? `<span class="ncn mono">${j}</span>` : ''}
  </button>`;
}

/**
 * LES CHOSES D'UN GROUPE, DERRIERE UN CLIC.
 *
 * Sous la carte s'affichaient les MECANISMES et les NOEUDS, tous ouverts. Trois
 * pistes de douze noeuds chacune, ce sont trente-six pastilles a lire avant
 * d'arriver au deuxieme titre — et les noeuds, on les a deja sous les yeux :
 * ils sont sur la carte, juste au-dessus, dessines.
 *
 * Ce qui n'est nulle part ailleurs, c'est le MECANISME : « minimiser ce qui
 * vient de se passer » ne se dessine pas. Il reste donc ouvert, et les choses
 * se replient derriere leur compte.
 *
 * Sauf quand le groupe n'a AUCUN mecanisme : replier le seul contenu d'un
 * groupe donnerait un titre suivi de rien, et on croirait le groupe vide.
 */
function chosesMarkup(noeuds, ouvert = false) {
  if (!noeuds.length) return '';
  const n = noeuds.length;
  return `<details class="ncdetails"${ouvert ? ' open' : ''}>
    <summary>${n} chose${n > 1 ? 's' : ''} sur la carte</summary>
    <div class="ncartes">${noeuds.map(noeudChip).join('')}</div>
  </details>`;
}

/**
 * SOUS LA CARTE, CE QUE LA CARTE CONTIENT.
 *
 * On y listait les MECANISMES pendant que la toile montrait des NOEUDS. Les
 * deux venaient de la meme lecture, portaient les memes titres d'ilots, et ne
 * contenaient pas les memes choses : la zone « dependance » de la toile tenait
 * la weed et les anxios, la colonne « dependance » d'en dessous tenait « l'acte
 * t'est retire ». Rien ne se repondait, et il fallait deviner que c'etait
 * pourtant le meme groupe.
 *
 * La liste est donc devenue celle des NOEUDS, groupes par le meme calcul que
 * les enveloppes -- `ilotDesNoeuds`, une seule fois, partagee. Les deux ne
 * peuvent plus diverger : c'est la meme appartenance, affichee deux fois.
 *
 * Les mecanismes ne disparaissent pas pour autant : ils vivent sous les noeuds
 * de leur piste, en retrait. Un noeud est une CHOSE de sa vie, un mecanisme est
 * ce qu'elle fait -- et l'un explique l'autre.
 */
/* ===================== UN MOTIF MONTE S'IL TIENT =====================
 *
 * La liste des motifs vivait SOUS la carte sans jamais la toucher, alors que
 * les deux sont faites de la même matière : un motif est une liste de dates
 * portant un nom, un nœud de la carte aussi. Un motif s'ancre donc à un nœud
 * par une flèche comptée dès qu'un lien tient — et il devient un nœud
 * seulement s'il revient assez, réparti, ET que la personne dit oui.
 *
 * UNE PROPOSITION À LA FOIS, JAMAIS LA LISTE.
 *
 * « Voilà les onze mécanismes qu'on a repérés chez toi, classés par fréquence »
 * est une machine à ressasser : c'est la distinction ressassement / réflexion
 * (Treynor & Nolen-Hoeksema), et c'est la forme qui décide, pas le contenu.
 * « Celui-là revient assez pour figurer sur ta carte — tu veux ? », avec ses
 * journées à l'appui, demande une lecture. On n'en montre donc qu'un, et le
 * compteur dit combien attendent derrière — sans les nommer.
 */
let PROMOTION = null;      // ce que rend GET /api/promotion
let PROMO_VUE = 0;         // laquelle des propositions est à l'écran

const PROMO_MANQUE = {
  journees: (a, f) => `${a} journée${a > 1 ? 's' : ''} sur les ${f} qu'il faut`,
  reprises: (a, f) => `${a} retour${a > 1 ? 's' : ''} sur les ${f} qu'il faut — ` +
                      `des journées d'affilée font un seul retour`,
  ancrage: () => 'aucun lien compté vers une chose de ta carte',
};

const PROMO_SENS = {
  de: n => `revient AVANT « ${n} »`,
  vers: n => `revient APRÈS « ${n} »`,
  deux: n => `va avec « ${n} », dans les deux sens`,
};

/**
 * LA PROPOSITION : ce qu'on a compté, et la question.
 *
 * Trois choses et pas une de plus — le nom, la frise des journées, le compte
 * qui a fait tenir le lien. Pas de score, pas de « gravité », pas de rang :
 * seulement des faits datés, et deux boutons.
 */
function promoMarkup() {
  /*
   * LES RETENUS SONT MONTRÉS AVEC LES PROPOSÉS, PAS CACHÉS.
   *
   * Un mécanisme dont les comptes y sont mais qui ne peut pas monter — son nom
   * emprunte au vocabulaire du diagnostic, ou un nœud porte déjà ce nom — a le
   * droit d'être vu avec ses journées. C'est le bouton qui change, pas la
   * carte : au lieu de « le mettre sur ma carte », l'écran dit ce qui le
   * retient et ce qu'il y a à faire. Le cacher ferait disparaître le mécanisme
   * le plus repéré de quelqu'un sans un mot.
   */
  const props = (PROMOTION?.motifs ?? []).filter(m => m.etat === 'proposable' || m.retenu);
  if (!props.length) return '';
  const i = Math.min(PROMO_VUE, props.length - 1);
  const m = props[i];
  const a = m.ancrages?.[0] ?? null;
  const serie = m.jours.map(j => ({ periode: j, valeur: 2 }));
  const retenu = !!m.retenu;
  return `<div class="promo${retenu ? ' retenu' : ''}" data-promo="${m.id}">
    <div class="promotete">
      ${ico('carte', 13)}<span>Ce mécanisme revient assez pour figurer sur ta carte</span>
      ${props.length > 1 ? `<button class="promosuiv" data-promo-suiv="1"
        title="Voir la suivante">${i + 1}/${props.length} →</button>` : ''}
    </div>
    <p class="promonom" style="--t:${m.teinte}">${esc(m.nom)}</p>
    ${m.mecanisme ? `<p class="promoquoi">${esc(m.mecanisme)}</p>` : ''}
    ${serieMarkup(serie, { titre: 'reconnu' })}
    <ul class="promofaits">
      <li><b>${m.mesure}</b> journées, en <b>${m.reprises}</b> retours</li>
      ${a ? `<li>${esc(PROMO_SENS[a.sens](a.noeud))} — <b>${a.apres}</b> fois sur ${a.sur}</li>` : ''}
    </ul>
    ${m.nom_a_revoir ? `<p class="promoalerte">${ico('alerte', 12)}<span>Ce nom vient du
      vocabulaire des soignants, pas du tien. Il reste tel quel dans ta liste — mais la carte dure
      et se relit, et ce qui est dit avec tes mots s'y lit comme une observation là où un mot
      emprunté s'y installe comme une étiquette. <b>Renomme-le dans tes mots</b> et il pourra
      monter.</span></p>` : ''}
    ${m.collision ? `<p class="promoalerte">${ico('alerte', 12)}<span>Ta carte porte déjà une chose
      de ce nom. Deux nœuds identiques en rendraient un inatteignable : <b>renomme celui-ci</b> pour
      qu'on puisse les distinguer.</span></p>` : ''}
    <div class="promogestes">
      ${retenu
        ? `<button class="promooui" data-meca-aller="motif:${m.id}">Le renommer</button>`
        : `<button class="promooui" data-promo-oui="${m.id}">Le mettre sur ma carte</button>`}
      <button class="promonon" data-promo-non="${m.id}">Pas celui-là</button>
    </div>
    <p class="promopied">Rien ne monte tout seul, et tout peut redescendre.</p>
  </div>`;
}

/**
 * CE QUI EST DÉJÀ MONTÉ, ET COMMENT LE FAIRE REDESCENDRE.
 *
 * Un accord qu'on ne peut pas retirer n'est pas un accord : la ligne existe
 * pour ça, et pour rien d'autre. Elle ne s'affiche que s'il y a quelque chose
 * à retirer.
 */
function promusMarkup() {
  const p = (PROMOTION?.motifs ?? []).filter(m => m.etat === 'promu');
  if (!p.length) return '';
  return `<div class="promus">
    <div class="k faint">Sur ta carte — tu l'as accepté</div>
    <ul>${p.map(m => `<li>
      <span class="promusnom" style="--t:${m.teinte}">${esc(m.nom)}</span>
      <button class="promusdel" data-promo-retour="${m.id}"
        title="Le retirer de la carte — il reste dans ta liste">retirer</button>
    </li>`).join('')}</ul>
  </div>`;
}

function mecaGroupes(lecture) {
  const tous = mecanismes(lecture);
  const pistes = lecture?.pistes ?? [];
  /*
   * UN MOTIF PROMU N'APPARAÎT PAS DEUX FOIS DANS LA MÊME COLONNE.
   *
   * Il est un nœud sur la CARTE — c'est tout l'objet de la promotion — mais
   * sous la carte il a déjà sa ligne de motif, avec son compte et sa frise. Le
   * laisser passer aussi comme « chose » écrivait le même nom deux fois dans le
   * même groupe, à deux lignes d'intervalle, sans que rien ne l'explique.
   */
  const noeuds = (lecture?.carte?.noeuds ?? []).filter(n => !n.promu);
  if (!pistes.length && !noeuds.length) return mecaListe(tous);

  const ilotDe = ilotDesNoeuds(lecture?.carte, pistes);
  const restant = new Set(tous.map(m => m.cle));
  const places = new Set();
  const bloc = [];

  /*
   * UN MECANISME QUI PORTE LE NOM D'UN NOEUD APPARTIENT A SON ILOT.
   *
   * « les nuits blanches » est un noeud d'« autodestruction » ET un motif suivi
   * dans la conversation. Range par ses seuls themes, le motif tombait dans
   * « pas encore regroupe » -- le meme nom ecrit deux fois sur la meme page,
   * dans deux groupes differents, sans que rien n'explique pourquoi. Les
   * themes gardent la priorite (premier tour), le nom de noeud rattrape le
   * reste (second tour).
   */
  const parTheme = new Map();
  pistes.forEach((p, i) => {
    for (const t of p.themes ?? []) if (!parTheme.has(String(t).toLowerCase())) parTheme.set(String(t).toLowerCase(), i);
  });
  const ilotDuMeca = m => {
    const k = String(m.nom).toLowerCase();
    // `ilotDe` rend maintenant TOUS les ilots d'un noeud. Un mecanisme, lui, se
    // range sous UN titre : la liste d'en dessous est une liste, pas une carte,
    // et le meme nom ecrit sous deux titres se lirait comme deux choses. Le
    // premier qui l'a nomme le garde ici -- c'est aussi celui ou son noeud se
    // pose sur la toile, donc les deux moities designent bien le meme endroit.
    return parTheme.get(k) ?? (ilotDe.get(k) ?? [])[0] ?? null;
  };

  pistes.forEach((p, i) => {
    /*
     * `.includes` et plus `===` : un noeud peut appartenir a deux pistes, et il
     * doit alors apparaitre sous les deux titres. C'est la moitie « liste » du
     * recouvrement -- si elle continuait a le ranger dans la premiere venue,
     * l'enveloppe et la colonne d'en dessous se remettraient a diverger, ce
     * qu'on ne peut pas se permettre : c'est la meme lecture regardee de deux
     * facons.
     */
    const dedans = noeuds.filter(n => (ilotDe.get(String(n.nom).toLowerCase()) ?? []).includes(i));
    const meca = tous.filter(m => restant.has(m.cle) && ilotDuMeca(m) === i);
    if (!dedans.length && !meca.length) return;
    for (const m of meca) restant.delete(m.cle);
    for (const n of dedans) places.add(n.nom);
    const teinte = teintePiste(p, i);
    /*
     * `data-ilot` : le NUMERO de la piste, celui que la carte emploie pour ses
     * enveloppes. C'est le fil qui relie les deux moities de la page — survoler
     * ce groupe allume son ilot sur la toile, et survoler un noeud de la toile
     * allume ce groupe. Sans lui, la couleur commune est une coincidence qu'il
     * faut croire sur parole.
     */
    bloc.push(`<div class="mecagroupe" style="--p:${teinte}" data-ilot="${i}">
      <button class="mecatitre" data-ilot-voir="${i}"
              title="Le montrer sur la carte"><span></span>${esc(p.nom)}</button>
      ${meca.length ? `<div class="mecasous">${mecaListe(meca)}</div>` : ''}
      ${chosesMarkup(dedans, !meca.length)}
    </div>`);
  });

  /*
   * CE QUI N'A PAS ENCORE DE NOM. Ni un reste ni un echec : des choses qui
   * reviennent sans entrer dans une case, et tout n'a pas a y entrer. Elles ont
   * leur enveloppe pale sur la toile, sans titre, et leur colonne ici.
   */
  const libres = noeuds.filter(n => !places.has(n.nom));
  const seuls = tous.filter(m => restant.has(m.cle));
  if (libres.length || seuls.length) {
    bloc.push(`<div class="mecagroupe seuls">
      <div class="mecatitre"><span></span>pas encore regroupé</div>
      ${seuls.length ? `<div class="mecasous">${mecaListe(seuls)}</div>` : ''}
      ${chosesMarkup(libres, !seuls.length)}
    </div>`);
  }
  return bloc.join('');
}

/**
 * LA BANDE SOUS LA CARTE — et le mode lecture qui la remplace.
 *
 * La carte montre ce qui est relié, sans jamais dire QUAND. Un rond n'est
 * pourtant rien d'autre qu'une liste de jours : c'est ce que le modèle rend, et
 * c'est sur ces dates que le serveur compte les flèches. La bande le montre tel
 * quel, et le survol relie les deux moitiés — sans elle, « la boule » et le
 * journal juste à côté n'avaient aucune passerelle.
 */
function bandeMarkup(lecture) {
  if (!FONCT?.series?.dates?.length) return '';
  const corps = BANDE_LECTURE
    ? bandeCouches(lecture?.carte, FONCT, lecture?.schemas, BANDE_MODE, { prises: PRISES })
    : bandeLiee(lecture?.carte, FONCT);
  if (!corps) return '';
  // Une couche qui n'a rien à marquer n'a pas de bouton : sinon on clique sur
  // « ce qui se répète » et la bande se vide sans dire pourquoi.
  const tenues = new Set([...corps.matchAll(/data-couche="([a-z]+)"/g)].map(m => m[1]));
  const couches = BANDE_LECTURE ? `<div class="bcch">
      ${COUCHES.filter(c => tenues.has(c.id)).map(c => `<button data-couche="${c.id}" aria-pressed="${BANDE_MODE === c.id}"
        >${symbole(c.sym, 13)}${esc(c.nom)}</button>`).join('')}
      <button data-couche="" aria-pressed="${!BANDE_MODE}">tout voir</button>
    </div>` : '';
  const dit = BANDE_LECTURE
    ? (COUCHES.find(c => c.id === BANDE_MODE)?.dit
       ?? 'Chaque couche marque des jours <b>déjà écrits</b> — aucune n’ajoute de fait.')
    : '';
  return `<section class="bandewrap${BANDE_LECTURE ? ' lecture' : ''}">
    <div class="btete">
      <span class="k faint">${BANDE_LECTURE ? 'Comment ça se lit' : 'Quand'}</span>
      <button class="bmode" data-bande-mode aria-pressed="${BANDE_LECTURE}"
        title="${BANDE_LECTURE ? 'Revenir à la bande simple' : 'Voir ce qui se lit sur ces jours'}"
        >${BANDE_LECTURE ? 'fermer' : 'comment ça se lit'}</button>
    </div>
    ${couches}${corps}
    ${dit ? `<p class="bdit">${dit}</p>` : ''}
  </section>`;
}

/* =====================================================================
 * CE QUI A DE LA PRISE.
 *
 * L'ordre de la carte n'est pas décoratif. On montre d'abord CE QUI VIENT
 * AVANT, parce que c'est la seule ligne sur laquelle on peut agir un jour à
 * l'avance ; puis les séries, TOUTES, parce qu'un compteur remis à zéro
 * transforme un soir en échec total et que l'échec total est ce qui fait
 * enchaîner ; puis les deux fenêtres, qui disent le sens ; puis les phrases
 * qu'on a écrites soi-même. Le nombre de jours arrive dernier : c'est celui
 * qu'on regarde quand on n'a rien d'autre, et il n'apprend rien.
 * ===================================================================== */

const ICO_PRISE = { alcool: 'verre', cannabis: 'feuille', stimulants: 'eclair',
                    calmants: 'gelule', tabac: 'clope', argent: 'de' };
/* `craque` avait un trait brisé — l'image de l'échec, exactement ce que ce
   tableau refuse de dire d'un écart (voir l'argument Marlatt en tête de
   server/prises.js). La boucle qui revient dit le même fait sans le verdict.
   Elle est partagée avec `manque` : les deux disent « c'est revenu ». */
const ICO_SIGNE = { arreter: 'pause', craque: 'refaire', manque: 'refaire',
                    plus_que_prevu: 'plus', cache: 'oeilbarre' };

/**
 * LES JOURS EUX-MÊMES, AVANT LES ÉCARTS ENTRE EUX.
 *
 * La carte n'affichait que les intervalles, en barres. Sur un journal dont la
 * partie dense est récente, ça donnait UNE seule barre — l'écart de 473 jours
 * qui précède tout le reste — et rien d'autre : un dessin qui ne dit ni quand
 * ni à quel rythme, juste qu'il y a très longtemps il ne s'est rien passé.
 *
 * Les jours comptés viennent donc d'abord, à leur date, sur le même axe que la
 * frise des mécanismes : c'est la question qu'on se pose vraiment en ouvrant
 * cette carte — est-ce que ça se resserre ? est-ce que c'est par salves ?
 *
 * Les écarts restent EN DESSOUS, et tous. C'est la règle de ce tableau depuis
 * le début (voir l'argument Marlatt en tête de server/prises.js) : un compteur
 * remis à zéro transforme un soir en échec total, et l'échec total est ce qui
 * fait enchaîner. Montrer les jours ne remplace pas les séries, ça les précède.
 */
/**
 * =====================================================================
 *  LES JOURS AVEC, ET LE RYTHME — UN SEUL DESSIN, UN SEUL AXE.
 *
 * Il y en avait deux. En haut les jours comptés à leur date ; en dessous, les
 * INTERVALLES entre eux, en barres, sous la légende « jours d'affilée sans ».
 *
 * Le second ne mesurait rien de plus que le premier : `seriesSans` ne fait que
 * relever l'écart entre deux jours marqués consécutifs, donc la hauteur d'une
 * barre EST l'espacement entre deux barrettes de la frise, ré-encodé dans une
 * grammaire opposée — le temps en haut, le rang en bas. Deux dessins, une
 * mesure, et aucun des deux ne répondait à la question qu'on se pose vraiment
 * en ouvrant ce tableau : est-ce que ça se resserre ?
 *
 * Le rang du bas compte donc maintenant les jours AVEC, semaine par semaine,
 * sur le MÊME axe de temps que le rang du haut.
 *
 * ET NON, CE N'EST PAS LE COMPTEUR QUE L'ARGUMENT MARLATT REFUSE.
 * Ce qu'il interdit (voir la tête de server/prises.js) est UN nombre qui
 * retombe à zéro le lendemain d'un écart, parce qu'il transforme un soir en
 * échec total et que l'échec total est ce qui fait enchaîner. Une fréquence
 * hebdomadaire n'a pas d'événement de remise à zéro : un écart déplace UNE
 * barre de un, et les quarante semaines d'avant restent là avec leur valeur.
 * C'est même ce que le fichier réclame — « toutes les séries, côte à côte » —
 * avec la semaine pour unité.
 *
 * DEUX CREUX QUI NE SE DESSINENT PAS PAREIL, ET C'EST LA MOITIÉ DU TRAVAIL.
 *   · une semaine écrite sans prise : un trait plein, à ras. On SAIT.
 *   · une semaine sans une ligne écrite : une fente vide, hachurée. On ne sait
 *     pas, et c'est ce que `par_semaine[i] === null` veut dire.
 * Les fondre ferait lire une abstinence là où il n'y a qu'un silence — sur ce
 * terrain-là, c'est l'invention la plus facile et la plus coûteuse.
 *
 * ON NE MET AUCUN SUPERLATIF SUR LES ZÉROS. Pas de « meilleure semaine », pas
 * de « 6 semaines à 0 » : un record de zéros est un compteur d'abstinence
 * déguisé, qui se remet à zéro au premier écart. Le seul record gardé est
 * l'écart le plus long, qui, lui, ne se revendique pas.
 * =====================================================================
 */
/*
 * LA FENÊTRE : SIX MOIS, ET C'EST UNE CORRECTION MESURÉE.
 *
 * Le rang couvrait TOUT le journal, de la première ligne écrite à aujourd'hui.
 * Sur un vrai dossier — 27 journées écrites, dont l'essentiel sur les trois
 * dernières semaines, et 1717 jours de compte — ça donnait 142 fentes dont 124
 * hachurées : un mur de « on ne sait pas » dans lequel les trois semaines qui
 * portent l'information tenaient sur 3 % de la largeur.
 *
 * Honnête, et illisible. Or l'axe du rang du haut, lui, ne couvre que les jours
 * comptés : les deux rangs n'étaient donc pas le même axe, et deux axes censés
 * être le même qui glissent l'un par rapport à l'autre valent moins que deux
 * dessins séparés. Les deux sont maintenant bornés à la même fenêtre.
 */
const SEMAINES_VUES = 26;

/**
 * L'INTENSITÉ D'UNE SEMAINE, EN COULEUR — ET CE QU'ELLE A LE DROIT DE DIRE.
 *
 * Une échelle qui monte vers le rouge QUALIFIE, et c'est précisément ce que ce
 * tableau refuse partout ailleurs. Ce qui la rend tenable ici : elle ne colore
 * pas le fait d'en avoir pris, elle colore UNE QUANTITÉ QUE LA PERSONNE A
 * ÉCRITE. « deux joints » est de sa main ; la couleur ne fait que le rendre
 * visible à côté des autres semaines.
 *
 *   vert    1 à 2 jours
 *   jaune   3 à 4 jours
 *   orange  5 jours et plus
 *   rouge   au moins un jour où elle en a écrit PLUSIEURS
 *
 * LE ROUGE NE SE DEVINE JAMAIS. Il demande un nombre d'au moins deux, un
 * « des » / « quelques », ou deux mentions dans la même journée. Une journée
 * où elle a écrit « j'ai fumé » sans dire combien ne le déclenche pas : on ne
 * sait pas, et supposer « un » puis colorer inventerait une dose.
 */
const RSEM_NIVEAU = n => n >= 5 ? 3 : n >= 3 ? 2 : 1;

function rythmeMarkup(p, semaines) {
  const par = p.par_semaine ?? [];
  if (!semaines?.length || par.length !== semaines.length) return '';
  const forts = p.plusieurs_semaine ?? [];
  const haut = Math.max(1, ...par.filter(n => n != null));
  const barres = semaines.map((sem, i) => {
    const n = par[i];
    if (n == null)
      return `<span class="rsem muet" title="${esc(`semaine du ${fmtDay(sem.de)} — rien d’écrit`)}"></span>`;
    const h = n ? Math.max(3, Math.round(n / haut * 26)) : 1;
    const cl = !n ? 'zero' : forts[i] ? 'fort' : `n${RSEM_NIVEAU(n)}`;
    const dit = `semaine du ${fmtDay(sem.de)} — ${n} jour${n > 1 ? 's' : ''} sur ${
      sem.ecrites} écrite${sem.ecrites > 1 ? 's' : ''}`
      + (forts[i] ? `, dont un où tu en as écrit plusieurs` : '');
    return `<span class="rsem ${cl}" style="height:${h}px" title="${esc(dit)}"></span>`;
  }).join('');
  return `<div class="prsem">${barres}</div>`;
}

/*
 * DEUX RANGS, DEUX ÉCHELLES DE TEMPS — ET ILS NE S'ALIGNENT PLUS.
 *
 * Ils partageaient un axe imposé de vingt-six semaines. Ça les rendait
 * comparables et ça les rendait surtout INUTILES tous les deux : la frise du
 * haut, qui existe pour montrer le détail des derniers jours, écrasait ses
 * marques sur trois pour cent de la largeur.
 *
 * Chacun répond maintenant à sa question, à son échelle :
 *   en haut  — les 30 derniers jours, jour par jour : « quand, ces temps-ci »
 *   en bas   — six mois, semaine par semaine : « est-ce que ça se resserre »
 *
 * ET C'EST DIT SOUS CHACUN. Deux rangs superposés qui ne couvrent pas la même
 * période, sans que rien ne le dise, se lisent comme un seul axe — et l'œil
 * en tire des coïncidences de dates qui n'existent pas. C'était le défaut
 * qu'on cherchait à corriger en les alignant ; l'étiquette le corrige sans
 * abîmer les deux dessins.
 */
const JOURS_VUS = 30;

function joursMarkup(p, toutes) {
  const semaines = (toutes ?? []).slice(-SEMAINES_VUES);
  const vue = { ...p, par_semaine: (p.par_semaine ?? []).slice(-SEMAINES_VUES),
                plusieurs_semaine: (p.plusieurs_semaine ?? []).slice(-SEMAINES_VUES) };
  /* La fenêtre du haut part de la FIN du sol, pas du dernier jour compté : un
     mois sans rien doit se voir comme un mois sans rien, pas se recadrer sur
     la dernière fois. */
  const finSol = semaines.length
    ? new Date(Date.parse(semaines.at(-1).de + 'T00:00:00Z') + 6 * 864e5).toISOString().slice(0, 10)
    : null;
  const depuis = finSol
    ? new Date(Date.parse(finSol + 'T00:00:00Z') - (JOURS_VUS - 1) * 864e5).toISOString().slice(0, 10)
    : null;
  const tous = (p.jours ?? []).filter(d => /^\d{4}-\d{2}-\d{2}$/.test(d));
  const jours = tous.filter(d => !depuis || d >= depuis);
  if (tous.length < 2) return '';
  /* Le record qui reste, et le seul : l'écart le plus long. Il disparaissait
     avec les barres, et c'est précisément la compensation que l'argument
     Marlatt exige en échange du refus du compteur — les jours d'avant ne
     s'effacent pas. On le nomme selon la densité du journal : « sans » quand
     il est tenu, « entre deux fois » quand on ne sait pas ce qu'il y a dedans. */
  /*
   * LE RECORD NE SE DIT QUE QUAND IL VEUT DIRE QUELQUE CHOSE.
   *
   * Il affichait « le plus long écart : 473 jours » sur un dossier où ces 473
   * jours sont simplement une période où la personne n'écrivait pas. Le mot
   * « écart » y promet une mesure, et il n'y en a pas : c'est un trou de
   * journal, pas une abstinence.
   *
   * `lecture` porte déjà exactement cette distinction côté serveur — « series »
   * quand le journal est assez tenu pour que l'intervalle veuille dire quelque
   * chose, « ecarts » sinon. On ne garde donc le record que dans le premier
   * cas. C'est la compensation que l'argument Marlatt exige (les jours d'avant
   * ne s'effacent pas) ; elle ne vaut que si elle est vraie.
   */
  const record = p.lecture === 'series' ? p.plus_longue : 0;
  const cmb = p.combien_par_jour ?? {};
  const ditJour = d => {
    const c = cmb[d];
    return c == null ? '' : c === 'plusieurs' ? ' · plusieurs' : ` · ${c}`;
  };
  return `<div class="pjours">
    ${jours.length ? `<div class="prang">
      ${serieMarkup(jours.map(d => ({ periode: d, valeur: 2, dit: ditJour(d) })),
                    { titre: 'compté', de: depuis, a: finSol })}
      <span class="psleg faint">${jours.length} jour${jours.length > 1 ? 's' : ''} sur les 30 derniers</span>
    </div>` : `<p class="psleg faint">Rien sur les 30 derniers jours.</p>`}
    <div class="prang">
      ${rythmeMarkup(vue, semaines)}
      <span class="psleg faint">six mois, par semaine · ${tous.length} jour${
        tous.length > 1 ? 's' : ''} comptés en tout${
        record ? ` · le plus long sans&nbsp;: <b>${record} jours</b>` : ''}</span>
    </div>
  </div>`;
}

function priseMarkup(p) {
  const avant = p.avant_ca?.[0];
  const cout = p.apres_ca?.tient ? p.apres_ca : null;
  /* On compare des TAUX, pas des comptes : les deux fenêtres n'ont pas
     forcément la même taille pour qui écrit un jour sur douze, et « 5 » contre
     « 6 » ne veut rien dire tant qu'on ne sait pas sur combien. */
  const taux = (k, sur) => p[k] / Math.max(1, p[sur]);
  /* La flèche ne se dit que si les deux fenêtres ont été écrites pareil
     (`compare`) ET que l'écart tient au test (`pente_p`) : « 8 sur 30 contre
     1 sur 14 » se lisait « ça monte », et c'était le hasard. */
  const tient = p.compare && p.pente_p < 0.05;
  const ecart = tient ? taux('recent', 'recent_sur') - taux('avant', 'avant_sur') : 0;
  const tendance = !tient ? null : ecart > 0 ? 'monte' : 'baisse';   // un écart qui tient au test n'est jamais « pareil »

  return `<article class="prise">
    <header>
      <span class="pico">${ico(ICO_PRISE[p.cle] ?? 'point', 16)}</span>
      <b>${esc(p.nom)}</b>
      ${/* LE GENRE SE VOIT SUR LA LIGNE. Un traitement n'a ni record, ni pente,
            ni signes — trois absences, et rien n'expliquait pourquoi. On lit
            alors « il ne se passe rien » là où on a demandé qu'on ne surveille
            pas. Le mot le dit, en petit, une fois. */''}
      ${p.genre === 'traitement' ? `<span class="ptraite faint"
        title="Un traitement se compte : combien, quand. Il ne se surveille pas — pas de record, pas de pente."
        >traitement</span>` : ''}
      ${/* Le seul geste offert : reposer ces jours-là sur la bande, au milieu des
            cycles et des bascules. C'est là qu'on voit après quoi ça tombe —
            un tableau de chiffres ne l'a jamais montré à personne. */''}
      <button class="plien" data-voir-bande title="Voir ces jours sur la bande">${ico('bande', 13)}</button>
      <span class="pdepuis faint">dernière fois&nbsp;: ${p.depuis === 0 ? 'aujourd’hui'
        : p.depuis === 1 ? 'hier'
        : `il y a ${p.depuis} jours`}</span>
      ${casesMarkup(p.cle, p.suivi)}
    </header>

    ${avant ? `<p class="pavant">${ico('fleche', 13)}
      <span>après « <b>${esc(avant.nom)}</b> », c’est écrit le jour d’après&nbsp;: ${avant.apres} fois sur ${avant.sur}</span></p>` : ''}

    ${joursMarkup(p, p.semaines)}

    <p class="pfen">
      <span class="pf"><b>${p.recent}</b> <span class="faint">des ${p.recent_sur ?? p.fenetre ?? 30} dernières journées écrites</span></span>
      ${/* LE CHIFFRE NU EST PARTI, LA FLÈCHE RESTE. « les 28 d'avant : 5 » ne
            donnait que la matière première d'un calcul déjà rendu — la flèche
            dit « plus souvent qu'avant » et son titre porte les deux taux. */''}
      ${tient ? `<span class="ptend ${tendance}" title="${esc(
          `${p.recent} sur ${p.recent_sur} — contre ${p.avant} sur ${p.avant_sur} avant`)}"
          >${tendance === 'monte' ? '↗' : tendance === 'baisse' ? '↘' : '='}</span>` : ''}
    </p>

    ${p.signes?.length ? `<ul class="psignes">${p.signes.map(g => `<li>
      ${ico(ICO_SIGNE[g.id] ?? 'point', 13)}<span class="psdit">${esc(g.dit)}</span>
      <q>${esc(g.phrase)}</q></li>`).join('')}</ul>` : ''}

    ${cout ? `<p class="pcout faint">Le jour écrit d’après, ta note est basse ${cout.bas} fois sur ${cout.sur}
      (${Math.round(cout.hors_bas / cout.hors * 100)}&nbsp;% après les autres jours).</p>` : ''}
  </article>`;
}

/**
 * =====================================================================
 *  CE QUE TU SUIS, ET CE DONT TU ACCEPTES QU'ON TE PARLE.
 *
 * L'éditeur vit ICI, sur la carte qui montre les comptes, et pas dans un
 * panneau de réglages. C'est la leçon des « objectifs », retirés en leur temps
 * avec cet argument : un suivi séparé disait « voilà ce que tu as décidé »,
 * alors que la question qu'on se pose vraiment est « voilà à quoi ça tient ».
 * On règle une chose là où on la regarde.
 *
 * DEUX CASES, PAS UNE, ET C'EST TOUT L'ENJEU DE CET ÉCRAN.
 *
 *   compter    — ça entre dans ce tableau
 *   en parler  — le compagnon a le droit d'ouvrir le sujet
 *
 * Suivre une consommation dans un tableau qu'on ouvre quand on veut, et se la
 * faire demander au milieu d'une conversation, ne sont pas la même chose.
 * Confondre les deux ferait de la seconde le prix de la première. « en parler »
 * est donc décoché par défaut, partout : sur ce terrain, l'oubli doit tomber du
 * côté du silence.
 *
 * LE GENRE N'EST PAS UNE ÉTIQUETTE. « traitement » retire le record
 * d'abstinence, la pente et les signes — on ne met pas une ordonnance sous
 * surveillance — et impose au compagnon une question de COMPTE (« tu en as pris
 * combien ? ») plutôt qu'un « pas trop ? ».
 * =====================================================================
 */
const SUIVI_DE = (P, cle) => (P?.suivis ?? []).find(s => s.cle === cle) ?? null;

function casesMarkup(cle, s) {
  const on = (champ, actif, dit) => `<button class="scase${actif ? ' on' : ''}"
    data-suivi-bascule="${esc(cle)}" data-champ="${champ}"
    aria-pressed="${actif ? 'true' : 'false'}">${dit}</button>`;
  return `<span class="scases">
    ${on('actif', !s || s.actif, 'compter')}
    ${on('demander', !!s?.demander, 'en parler')}
  </span>`;
}

function suivisMarkup(P) {
  const connues = new Set((P?.prises ?? []).map(p => p.cle));
  /* Ce qu'elle suit et qui n'apparaît PAS dans le tableau : soit écrit moins de
     trois jours, soit décoché. Sans cette liste, décocher une chose la ferait
     disparaître de l'écran — et on ne pourrait plus la recocher. */
  const ailleurs = (P?.suivis ?? []).filter(s => !connues.has(s.cle));
  return `<div class="suivis">
    <p class="sdit faint">Ce que tu suis. « en parler » donne au compagnon le droit
      d’ouvrir le sujet&nbsp;; sans cette case il a les chiffres et se tait.</p>
    ${ailleurs.length ? `<ul class="sliste">${ailleurs.map(s => `<li>
      <span class="snom">${esc(s.nom)}</span>
      ${s.genre === 'traitement' ? '<span class="sgenre faint">traitement</span>' : ''}
      ${casesMarkup(s.cle, s)}
      <button class="soter" data-suivi-oter="${esc(s.cle)}" title="ne plus suivre">×</button>
    </li>`).join('')}</ul>` : ''}
    <form class="sajout" data-suivi-ajout>
      <input name="nom" placeholder="autre chose à suivre" maxlength="60" autocomplete="off">
      <input name="mots" placeholder="les mots que tu emploies" maxlength="120" autocomplete="off">
      <label class="straite"><input type="checkbox" name="traitement"> c’est un traitement</label>
      <button type="submit">ajouter</button>
    </form>
  </div>`;
}

/**
 * Poser un suivi depuis le formulaire.
 *
 * LA CLÉ EST DÉRIVÉE DU NOM, ET PRÉFIXÉE. Sans le préfixe « sien: », quelqu'un
 * qui tape « cannabis » écraserait la ligne de la famille écrite à la main —
 * celle dont l'expression est bien meilleure que tout ce qu'on fabriquerait.
 * Le préfixe garantit qu'une chose ajoutée à la main ne peut jamais prendre la
 * place d'une chose que le moteur sait déjà reconnaître.
 */
async function ajouterSuivi(form) {
  if (!form) return;
  const nom = String(form.nom?.value ?? '').trim();
  const mots = String(form.mots?.value ?? '').trim();
  if (!nom) return;
  const base = nom.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40);
  if (!base) return toast?.('Ce nom ne donne pas d’identifiant utilisable.');
  try {
    const r = await api('/api/suivis', {
      cle: `sien:${base}`, nom, mots: mots || nom,
      genre: form.traitement?.checked ? 'traitement' : 'reduire',
      actif: 1, demander: 0 });
    if (r?.erreur) return toast?.(r.erreur);
    PRISES = null;
    return renderLecture();
  } catch (err) { toast?.(`Ça n’a pas été ajouté — ${err.message}`); }
}

function prisesMarkup(P) {
  if (!P) return '';
  if (!P.assez) return `<p class="pvide faint">Pas encore assez de journées écrites pour compter quoi que ce soit.</p>`;
  if (!P.prises.length) return `<div class="prises"><p class="pvide faint">Rien n’est écrit 3 jours ou plus.
    ${P.ecartees.length ? `Écrit 1 ou 2 jours&nbsp;: ${P.ecartees.map(e => esc(e.nom)).join(', ')} — il en faut 3 pour compter.` : ''}</p>
    ${suivisMarkup(P)}</div>`;
  return `<div class="prises">${P.prises.map(p => priseMarkup({ ...p, fenetre: P.fenetre,
      semaines: P.semaines, suivi: SUIVI_DE(P, p.cle) })).join('')}
    ${suivisMarkup(P)}
    <p class="pnote faint">Ce tableau compte des jours écrits et te rend tes phrases. Il ne dit pas ce que tu es.</p>
  </div>`;
}

/**
 * LE SURVOL, DANS LES DEUX SENS.
 *
 * Survoler une piste de la bande allume le rond correspondant sur la toile, et
 * survoler un rond allume ses jours. C'est ce qui fait que les deux moitiés
 * sont une seule vue et pas deux dessins côte à côte — et c'est aussi la seule
 * façon, sur une bande de deux cents jours, de savoir à quoi appartient une
 * rangée de points.
 *
 * La toile est un CANVAS : elle ne porte pas d'élément par nœud. On lui passe
 * donc l'indice visé par `RELA_SURVOL`, qu'elle sait déjà dessiner en clair —
 * le même chemin que le survol de la souris sur le dessin lui-même.
 */
function brancherBande() {
  const b = $('.bandewrap'); if (!b) return;
  const viser = i => {
    if (BANDE_VISE === i) return;
    BANDE_VISE = i;
    for (const g of b.querySelectorAll('.bjn'))
      g.classList.toggle('vif', i != null && g.dataset.noeud === String(i));
    b.classList.toggle('vise', i != null);
    // La toile s'allume au même endroit : un seul geste, deux dessins.
    RELA_SURVOL = i ?? -1;
    RELA_PEINDRE?.();
  };
  b.addEventListener('pointerover', e => {
    const g = e.target.closest('.bjn');
    if (g) viser(Number(g.dataset.noeud));
  });
  b.addEventListener('pointerleave', () => viser(null));
  b.addEventListener('focusin', e => {
    const g = e.target.closest('.bjn');
    if (g) viser(Number(g.dataset.noeud));
  });
}

/** La carte de la lecture affichée, pour rapprocher un motif d'un nœud. */

/**
 * La carte organique.
 *
 * Elle est DESSINEE, pas disposee a la main : seize choses reliees dans tous les
 * sens n'ont pas de bonne place fixe, et le placement en cercle qui suffisait a
 * quatre themes donne ici une roue ou tous les traits passent par le centre.
 * On reprend donc le moteur de la carte des mots -- repulsion, ressorts,
 * regroupement par amas -- avec les GENRES comme amas.
 *
 * Le placement est reproductible (graine fixe, depart en spirale) : une carte
 * qui se redispose differemment a chaque ouverture ne se memorise pas, et on
 * perd le seul benefice d'une carte, qui est de reconnaitre sa forme.
 */
let RELA = null, RELA_DISPO = null, RELA_SURVOL = -1;

/** Le nœud dont on regarde le poids, ou null. Vidé en quittant « Ma carte ». */
let NOEUD_OUVERT = null;

/*
 * L'ÎLOT VISÉ : ce qui rattache la carte à la liste d'en dessous.
 *
 * Elles avaient l'air de deux mondes. En haut des CHOSES — « Londres », « la
 * weed » — en bas des MÉCANISMES, et rien qui montre que « dépendance » écrit
 * sur la toile et « dépendance » écrit sous la carte désignent le même groupe.
 * Même couleur, même nom, et pourtant deux listes.
 *
 * Survoler l'un allume l'autre, dans les deux sens. C'est le seul geste qui
 * prouve qu'ils parlent de la même chose : on le voit, on n'a pas à le croire.
 */
let ILOT_VISE = null;

function viserIlot(i) {
  if (ILOT_VISE === i) return;
  ILOT_VISE = i;
  RELA_PEINDRE?.();
  refleterIlotVise();
}

/**
 * REPOSER L'ÎLOT VISÉ SUR UNE LISTE QUI VIENT D'ÊTRE REFAITE.
 *
 * Les classes vivent sur le DOM, et « Ma carte » se redessine entièrement dès
 * qu'on ouvre un nœud. Après ce redessin, `ILOT_VISE` disait encore « la
 * dépendance » pendant que plus aucun groupe n'était éteint — et le garde
 * `if (ILOT_VISE === i) return;` refusait alors de le remettre, puisque de son
 * point de vue c'était déjà fait. Cliquer le titre ne faisait plus rien, une
 * fois sur deux, sans rien pour l'expliquer.
 */
function refleterIlotVise() {
  // La liste répond au même signal que la carte : le groupe visé garde son
  // encre, les autres s'effacent — exactement ce que fait la toile au-dessus.
  const v = $('#view');
  if (!v) return;
  v.classList.toggle('ilotvise', ILOT_VISE != null);
  for (const g of v.querySelectorAll('.mecagroupe')) {
    g.classList.toggle('eteint', ILOT_VISE != null && Number(g.dataset.ilot) !== ILOT_VISE);
  }
}

/*
 * CE QU'UN NOEUD PESE, quand on clique dessus.
 *
 * La carte porte des CHOSES -- « Londres », « la weed », « le dimanche soir » --
 * et juste dessous s'affichent des MECANISMES. Deux vocabulaires, deux listes,
 * et rien qui disait comment l'un touche l'autre : on regardait « Londres »
 * sans pouvoir savoir si ca comptait dans ce qui avait ete compris de soi, ou
 * si c'etait juste un endroit ou l'on etait alle.
 *
 * On aurait pu renommer les noeuds d'apres les mecanismes. On y aurait tout
 * perdu : une carte de mecanismes n'est plus une carte, c'est la meme liste
 * dessinee deux fois -- et ce qui fait la valeur de « Londres » sur une carte,
 * c'est justement que ce soit un lieu.
 *
 * Le lien passe donc par les JOURNEES, qui sont deja la des deux cotes. « Sur
 * les 51 journees ou Londres apparait, 34 portent aussi cette piste » est un
 * fait, pas une interpretation -- et le rapport a cote dit si c'est plus que ce
 * que le hasard expliquerait, sans quoi une piste presente partout paraitrait
 * peser sur tout.
 */
const RAPPORT_MOT = r => r >= 1.6 ? 'bien plus souvent qu’ailleurs'
                       : r >= 1.15 ? 'plus souvent qu’ailleurs'
                       : r <= 0.7 ? 'moins souvent qu’ailleurs' : 'autant qu’ailleurs';

function noeudMarkup() {
  if (!NOEUD_OUVERT) return '';
  const p = poidsDuNoeud(LECTURE?.lecture, NOEUD_OUVERT);
  if (!p) return '';
  const t = p.ilot?.teinte;
  return `<aside class="noeudcarte"${t != null ? ` style="--p:${t}"` : ''}>
    <div class="ncdessus">
      <span class="ncgenre" style="--g:${TEINTE_GENRE[p.genre] ?? TEINTE_GENRE.activite}">${
        esc(NOM_GENRE[p.genre] ?? p.genre)}</span>
      <button class="ncfermer" data-noeud-fermer aria-label="Fermer">${ico('fermer', 12)}</button>
    </div>
    <h3 class="ncnom">${esc(p.nom)}</h3>
    <p class="ncjours">${p.jours.length} journée${p.jours.length > 1 ? 's' : ''}${
      /* TOUS ses îlots, pas le premier. Une chose qui appartient à deux
         directions est celle sur laquelle on clique justement pour comprendre
         pourquoi — n'en nommer qu'une effacerait la réponse. */
      p.ilots?.length ? ` · dans ${p.ilots.map(x => `<b>${esc(x.nom)}</b>`).join(' et ')}`
                      : ' · hors des pistes'}</p>

    ${/*
       * UN NŒUD SE PRÉSENTE COMME UN MÉCANISME.
       *
       * Il n'avait qu'un nom, un compte et des chiffres. Un mécanisme, juste en
       * dessous, dit ce qu'il est en une phrase puis montre ses journées avec
       * ce qui y était écrit — et c'est exactement ce qu'on veut savoir d'un
       * nœud aussi : pourquoi cette chose est là, et à quoi ça ressemblait.
       *
       * La phrase vient du modèle, les extraits du journal. Les deux manquent
       * aux lectures faites avant ce changement, et le panneau s'en passe sans
       * rien casser — il faut une relecture pour les voir apparaître.
       */''}
    ${p.quoi ? `<p class="ncquoi">${esc(p.quoi)}</p>` : ''}

    ${/* CE NŒUD EST MONTÉ DEPUIS TES MOTIFS, ET LE PANNEAU LE DIT.
          Un nœud écrit par le modèle et un nœud que la personne a accepté ne
          sont pas le même objet : le premier est une lecture, le second un
          accord. Les confondre à l'écran reviendrait à faire passer l'un pour
          l'autre — et le retrait doit être là où l'on regarde le nœud, pas
          dans un réglage. */''}
    ${(() => {
      const pm = (PROMOTION?.motifs ?? []).find(m =>
        m.etat === 'promu' && m.nom.toLowerCase() === String(p.nom).toLowerCase());
      if (!pm) return '';
      return `<p class="ncpromu">${ico('valider', 12)}Monté depuis tes motifs — tu l'as accepté.
        Reconnu <b>${pm.mesure}</b> journées en <b>${pm.reprises}</b> retours.
        <button class="ncpromudel" data-promo-retour="${pm.id}">le retirer de la carte</button></p>`;
    })()}

    ${p.extraits.length ? `<div class="ncbloc">
      <span class="nck">Là où ça revient</span>
      <div class="ncjours-liste">${p.extraits.map(x => `<button class="ncjour" data-jour="${x.date}">
        <span class="mono">${fmtDay(x.date)}</span>
        <span>${esc(x.extrait)}</span>
      </button>`).join('')}</div>
      ${p.jours.length > p.extraits.length
        ? `<span class="ncreste">et ${p.jours.length - p.extraits.length} autre${
            p.jours.length - p.extraits.length > 1 ? 's' : ''} journée${
            p.jours.length - p.extraits.length > 1 ? 's' : ''} — les points autour du nœud</span>` : ''}
    </div>` : ''}

    ${p.pesees.length ? `<div class="ncbloc">
      <span class="nck">Ce que ça pèse</span>
      ${p.pesees.map(x => `<button class="ncpese" data-piste-voir="${esc(x.nom)}"
          style="--p:${x.teinte ?? 258}" title="Voir ce que cette piste regroupe">
        <span class="ncligne">
          <span class="ncnomp">${esc(x.nom)}${x.sien ? '<i>son îlot</i>' : ''}</span>
          <span class="ncpart mono">${Math.round(x.part * 100)}<small>%</small></span>
        </span>
        ${/* La barre dit la part, le texte dit ce qu'elle vaut. Une part seule
              ferait passer une piste présente partout pour une piste qui pèse. */''}
        <span class="ncbarre"><i style="width:${Math.round(x.part * 100)}%"></i></span>
        <span class="ncsous">${x.partage} de ses ${x.sur} journées — ${RAPPORT_MOT(x.rapport)}</span>
      </button>`).join('')}
    </div>` : `<p class="ncrien">Aucune piste ne partage ses journées. Ça arrive, et ça
      veut dire quelque chose : cette chose-là revient sans entrer dans ce qui a été compris.</p>`}

    ${p.liens.length ? `<div class="ncbloc">
      <span class="nck">Ce qui le relie</span>
      ${p.liens.map(l => `<button class="nclien" data-noeud-aller="${esc(l.autre)}">
        ${l.sortant ? '' : `<b>${esc(l.autre)}</b> `}<span>${esc(l.quoi)}</span>${
          l.sortant ? ` <b>${esc(l.autre)}</b>` : ''}
      </button>`).join('')}
    </div>` : ''}
  </aside>`;
}

function carteMarkup(carte) {
  /*
   * UNE CARTE VIDE LE DIT. Elle disparaissait en silence : la page s'ouvrait
   * sur les mécanismes seuls, et rien ne distinguait « cette lecture n'a pas
   * fait de carte » de « il n'y a pas de carte ici ». C'est le défaut le plus
   * désagréable qu'une vue puisse avoir — elle a l'air normale, et il manque
   * la moitié.
   *
   * Ça arrive pour de vraies raisons : une lecture enregistrée avant que la
   * carte existe, ou un modèle qui a rendu des nœuds sans nom. Dans les deux
   * cas, la réparation est la même et elle tient en un bouton.
   */
  if (!carte?.noeuds?.length) {
    return `<div class="cartevide">
      <p>Cette lecture n'a pas de toile — soit elle est plus vieille que la carte,
         soit la relecture n'a rendu aucun nœud.</p>
      <p class="sub">Les mécanismes ci-dessous viennent bien d'elle. Retisser en refait une.</p>
    </div>`;
  }
  return `<div class="cartewrap">
    <canvas id="cartec" aria-label="La carte de ce qui revient et de ce qui le relie"></canvas>
    ${/* Trois commandes, et le point du milieu est celle qui compte : après
          trois glissades on ne sait plus où l'on est, et sans lui il faudrait
          changer d'onglet pour revenir. */''}
    <div class="cartecmd">
      <button data-carte="plus" aria-label="Zoomer" title="Zoomer">+</button>
      <button data-carte="centre" aria-label="Revenir au centre" title="Revenir au centre"><i></i></button>
      <button data-carte="moins" aria-label="Dézoomer" title="Dézoomer">−</button>
    </div>
    <div class="cartelegende">${
      [...new Set(carte.noeuds.map(n => n.genre))].map(g =>
        `<span><i style="--g:${TEINTE_GENRE[g]}"></i>${esc(NOM_GENRE[g] ?? g)}</span>`).join('')}
      ${/* LES DEUX PHRASES N'EN FONT PLUS QU'UNE, sur une seule ligne.
            Elles disaient la même famille de chose — ce qu'un dessin veut dire
            — dans deux blocs séparés par un filet, ce qui forçait la légende
            sur deux ou trois lignes de 11,5 px juste sous la toile.

            Chaque moitié garde SA condition, et c'est la seule chose à ne pas
            rater ici : une phrase fusionnée non conditionnée promettrait une
            pointe comptée à une carte qui n'en dessine aucune — exactement
            l'affirmation gratuite que ce produit refuse. */''}
      ${(() => {
        const dits = [];
        if (carte.noeuds.some(n => n.jours?.length)) dits.push('un point = une journée');
        if (carte.liens?.some(l => l.appui?.sens === 'de' || l.appui?.sens === 'vers'))
          dits.push('une pointe = compté : ceci, et cela la fois d’après');
        return dits.length ? `<span class="cartepoints">${dits.join('&nbsp;· ')}</span>` : '';
      })()}
    </div>
  </div>`;
}

/*
 * ON SE PROMENE DEDANS.
 *
 * La carte tenait dans son cadre et n'en bougeait pas. Sur seize noeuds
 * regroupes par genre, l'amas le plus dense est justement celui qu'on veut
 * regarder de pres -- et c'est celui ou tout se chevauche. S'approcher ne rend
 * pas la carte plus jolie : ca la rend lisible la ou elle ne l'etait pas.
 *
 * Et chaque point est une journee, avec sa date : une carte qui dit « ces
 * trente-quatre fois » sans jamais dire lesquelles s'arrete a mi-chemin. Un
 * clic sur un point ouvre la journee.
 *
 * Le glisse et le clic se distinguent a la DISTANCE, pas au temps : quatre
 * pixels. Sur un ecran tactile, le doigt bouge toujours un peu -- au seuil
 * temporel, un appui pose devient une glissade et le point ne s'ouvre jamais.
 */
let RELA_VUE = null, RELA_JOUR = null;
/* Le pinceau de la carte courante, garde a portee pour que le mode pudique
   puisse redemander une image : les noms des noeuds sont peints, pas ecrits. */
let RELA_PEINDRE = null;
const GLISSE_MIN = 4;

function monterCarte(carte, pistes = []) {
  const cv = $('#cartec');
  if (!cv || !carte?.noeuds?.length) return;
  // Les pistes font les ILOTS : les noeuds qu'elles nomment se regroupent, et
  // leur nom se lit de loin, la ou seize noms de noeuds ne se lisent pas.
  RELA = versGraphe(carte, pistes);
  RELA_SURVOL = -1;
  RELA_JOUR = null;
  RELA_VUE = vueNeutre();

  const dpr = Math.min(2, window.devicePixelRatio || 1);
  let L = 0, H = 0;

  const poser = () => {
    L = cv.clientWidth; H = cv.clientHeight;
    if (!L || !H) return;
    cv.width = L * dpr; cv.height = H * dpr;
    RELA_DISPO = disposer(RELA, L, H);
    /*
     * LA MARGE DU HAUT COMPTE CE QUI EST DESSINÉ AU-DESSUS DU NŒUD, PAS LE NŒUD.
     *
     * Avec des îlots, c'est le titre du groupe qui dépasse — d'où 96. Sans
     * îlots, la marge était de 38, et le nom du nœud le plus haut sortait
     * quand même : au-dessus d'un nœud il y a son anneau de journées (jusqu'à
     * 36 px quand il en porte beaucoup) PUIS son nom (11 px de plus). Un nœud
     * posé à 38 du bord avait donc son nom hors de la toile — on voyait un
     * rond sans nom en haut d'une carte, ce qui ressemble à un bug de données
     * et n'en est pas un.
     */
    cadrer(RELA_DISPO.pts, L, H, 62, RELA.ilots?.length ? 96 : 66);
    RELA_VUE = vueNeutre();
    peindre();
  };
  let attente = 0;
  const peindre = () => {
    // La carte est redessinee a chaque passage dans « Ma carte » : sans cette
    // sortie, un pinceau garde d'une vue precedente peindrait sur une toile
    // detachee du document.
    if (!cv.isConnected) { if (RELA_PEINDRE === peindre) RELA_PEINDRE = null; return; }
    if (!RELA_DISPO || attente) return;
    // Une image par rafraichissement : molette et glisse produisent plus
    // d'evenements que l'ecran n'a de trames, et repeindre a chaque evenement
    // fait ramer une carte qui n'a rien de lourd a dessiner.
    attente = requestAnimationFrame(() => {
      attente = 0;
      dessinerRelations(cv.getContext('2d'), RELA, RELA_DISPO,
        { largeur: L, hauteur: H, survol: RELA_SURVOL, dpr, vue: RELA_VUE, jourSurvol: RELA_JOUR,
          pudique: !!S.settings?.pudique, ilotVise: ILOT_VISE });
    });
  };

  RELA_PEINDRE = peindre;

  const pos = e => {
    const r = cv.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  };

  const viser = (x, y) => {
    const ech = echelle(L, H);
    const j = journeeAu(RELA_DISPO?.pts ?? [], RELA, x, y, ech, RELA_VUE);
    const i = j ? j.noeud : noeudAu(RELA_DISPO?.pts ?? [], RELA, x, y, ech, RELA_VUE);
    const memeJour = (RELA_JOUR?.date ?? null) === (j?.date ?? null)
                  && (RELA_JOUR?.noeud ?? -1) === (j?.noeud ?? -1);
    if (i === RELA_SURVOL && memeJour) return;
    RELA_SURVOL = i; RELA_JOUR = j;
    // Survoler une chose allume le groupe auquel elle appartient, en bas de
    // page : c'est la même lecture, vue de deux façons.
    viserIlot(i >= 0 ? (RELA?.noeuds?.[i]?.ilot ?? null) : null);
    // Le doigt sur une journee ET sur un noeud : les deux s'ouvrent maintenant.
    // Un noeud qui s'allume au survol sans rien promettre etait l'inverse du
    // probleme -- il avait l'air cliquable et ne l'etait pas.
    cv.style.cursor = (j || i >= 0) ? 'pointer' : 'grab';
    peindre();
  };

  /* ---- le glissé ---- */
  let tire = null;
  cv.addEventListener('pointerdown', e => {
    if (e.button !== undefined && e.button !== 0) return;
    const p = pos(e);
    tire = { x0: p.x, y0: p.y, vx: RELA_VUE.x, vy: RELA_VUE.y, bouge: false, id: e.pointerId };
    cv.setPointerCapture?.(e.pointerId);
  });

  cv.addEventListener('pointermove', e => {
    const p = pos(e);
    if (!tire) return viser(p.x, p.y);
    const dx = p.x - tire.x0, dy = p.y - tire.y0;
    if (!tire.bouge && Math.hypot(dx, dy) < GLISSE_MIN) return;
    tire.bouge = true;
    cv.style.cursor = 'grabbing';
    RELA_VUE = { ...RELA_VUE, x: tire.vx + dx, y: tire.vy + dy };
    RELA_SURVOL = -1; RELA_JOUR = null;
    peindre();
  });

  const relacher = e => {
    if (!tire) return;
    const p = pos(e);
    const bouge = tire.bouge;
    cv.releasePointerCapture?.(tire.id);
    tire = null;
    if (bouge) { cv.style.cursor = 'grab'; return viser(p.x, p.y); }
    // Un vrai clic. Une journée d'abord : c'est la cible la plus fine, et celle
    // qu'on vise expressément quand on tombe dessus.
    const ech = echelle(L, H);
    const j = journeeAu(RELA_DISPO?.pts ?? [], RELA, p.x, p.y, ech, RELA_VUE);
    if (j) return ouvrirJour(j.date);
    // Sinon le nœud : il ouvre ce qu'il pèse dans les pistes d'en dessous.
    const i = noeudAu(RELA_DISPO?.pts ?? [], RELA, p.x, p.y, ech, RELA_VUE);
    const nom = i >= 0 ? RELA?.noeuds?.[i]?.nom : null;
    NOEUD_OUVERT = nom && nom !== NOEUD_OUVERT ? nom : null;
    renderLecture();
  };
  cv.addEventListener('pointerup', relacher);
  cv.addEventListener('pointercancel', () => { tire = null; cv.style.cursor = 'grab'; });
  cv.addEventListener('mouseleave', () => {
    if (tire) return;
    RELA_SURVOL = -1; RELA_JOUR = null; viserIlot(null); peindre();
  }, { passive: true });

  /* ---- la molette ---- */
  cv.addEventListener('wheel', e => {
    e.preventDefault();
    const p = pos(e);
    // `deltaMode` : certaines souris comptent en lignes, pas en pixels, et un
    // cran de molette y vaut 3 au lieu de 100 — sans ça le zoom est trente
    // fois plus lent sur ces machines-là.
    const d = e.deltaY * (e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? 400 : 1);
    RELA_VUE = zoomer(RELA_VUE, p.x, p.y, Math.exp(-d * 0.0016));
    viser(p.x, p.y);
    peindre();
  }, { passive: false });

  /* ---- le pincement, à deux doigts ---- */
  const doigts = new Map();
  let ecartInitial = 0, vueInitiale = null;
  cv.addEventListener('pointerdown', e => {
    if (e.pointerType !== 'touch') return;
    doigts.set(e.pointerId, pos(e));
    if (doigts.size === 2) {
      tire = null;                      // deux doigts : ce n'est plus un glissé
      const [a, b] = [...doigts.values()];
      ecartInitial = Math.hypot(a.x - b.x, a.y - b.y) || 1;
      vueInitiale = RELA_VUE;
    }
  });
  cv.addEventListener('pointermove', e => {
    if (e.pointerType !== 'touch' || !doigts.has(e.pointerId)) return;
    doigts.set(e.pointerId, pos(e));
    if (doigts.size !== 2 || !vueInitiale) return;
    const [a, b] = [...doigts.values()];
    const d = Math.hypot(a.x - b.x, a.y - b.y) || 1;
    const mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2;
    RELA_VUE = zoomer(vueInitiale, mx, my, d / ecartInitial);
    peindre();
  });
  const oublier = e => {
    doigts.delete(e.pointerId);
    if (doigts.size < 2) vueInitiale = null;
  };
  cv.addEventListener('pointerup', oublier);
  cv.addEventListener('pointercancel', oublier);

  /* ---- les commandes ---- */
  const cmd = cv.parentElement?.querySelector('.cartecmd');
  if (cmd) {
    cmd.onclick = e => {
      const b = e.target.closest('button');
      if (!b) return;
      const centre = { x: L / 2, y: H / 2 };
      if (b.dataset.carte === 'plus')  RELA_VUE = zoomer(RELA_VUE, centre.x, centre.y, 1.35);
      if (b.dataset.carte === 'moins') RELA_VUE = zoomer(RELA_VUE, centre.x, centre.y, 1 / 1.35);
      if (b.dataset.carte === 'centre') RELA_VUE = recadrer(RELA_DISPO?.pts ?? [], L, H, RELA?.ilots?.length ? 96 : 74);
      peindre();
    };
  }

  cv.style.cursor = 'grab';
  cv.style.touchAction = 'none';        // sinon le navigateur fait défiler la page

  // Un seul observateur, retire avec le canvas : sans ca, changer d'horizon
  // trois fois laisse trois observateurs qui repeignent un canvas detache.
  const ro = new ResizeObserver(() => poser());
  ro.observe(cv);
  poser();
}

/* ====================================================================
 * TES SCHÉMAS : LES BOUCLES DE COMPORTEMENT, EN CINQ MAILLONS.
 *
 * C'est la lecture du modèle, dans la forme de l'analyse fonctionnelle : ce
 * qui ouvre la boucle, ce qui monte, ce qu'on fait, ce que ça fait sur le
 * moment, ce que ça coûte ensuite — et la flèche qui ramène au début, parce que
 * c'est elle qui fait la boucle. Chaque schéma porte ses journées et ses
 * extraits : on peut aller vérifier. Les mécanismes reconnus au fil des
 * conversations (« peur avant de sortir ») viennent se ranger sous la boucle
 * qui les contient, au lieu de rester en liste à plat.
 * ================================================================== */
const SCH_FONCTION = { eviter: 'pour éviter', soulager: 'pour soulager', controler: 'pour garder la main', tenir: 'pour tenir', se_punir: 'pour se punir', fuir: 'pour fuir', se_rapprocher: 'pour se rapprocher' };
const SCH_MAILLONS = [['declencheur', 'ce qui ouvre'], ['reaction', 'ce qui monte'], ['comportement', 'ce que tu fais'], ['effet', 'sur le moment'], ['cout', 'ensuite']];
const SCH_FORCE = { 1: 'se rejoue parfois', 2: 'se rejoue souvent', 3: 'se rejoue très souvent' };
function schemasMarkup(schemas, { nu = false } = {}) {
  if (!schemas?.length) return '';
  const motifsConnus = new Map((S.motifs?.liste ?? []).map(m => [String(m.nom).toLowerCase(), m]));
  const cartes = schemas.map((sc, i) => {
    const maillons = SCH_MAILLONS.filter(([k]) => sc[k]).map(([k, lab]) => `<li class="schm ${k}"><span class="schk">${lab}</span><p>${esc(sc[k])}</p></li>`).join('<li class="schfl" aria-hidden="true"></li>');
    const motifs = (sc.motifs ?? []).map(n => { const m = motifsConnus.get(n); return `<span class="schmotif" title="${esc(m?.mecanisme ?? '')}">${esc(m?.nom ?? n)}${m?.vues ? `<b class="mono">${m.vues}×</b>` : ''}</span>`; }).join('');
    const preuves = (sc.preuves ?? []).map(p => `<li><button class="fjour" data-fonct-jour="${esc(p.date)}">${esc(fmtDay(p.date))}</button><q>${esc(p.extrait)}</q></li>`).join('');
    const n = sc.jours?.length ?? 0;
    return `<article class="schema" data-schema="${i}">
      <header class="schtete">
        <h3 class="schnom">${esc(sc.nom)}</h3>
        <span class="schfonc">${esc(SCH_FONCTION[sc.fonction] ?? '')}</span>
        <span class="schn faint">${n ? `${n} journée${n > 1 ? 's' : ''} · ` : ''}${SCH_FORCE[sc.force] ?? ''}${sc.suite === 'nouveau' ? ' · nouveau' : ''}</span>
      </header>
      <ol class="schchaine">${maillons}</ol>
      <div class="schboucle"><span>et ça ramène au début</span></div>
      ${motifs ? `<div class="schmotifs"><span class="faint">reconnu au fil des conversations :</span>${motifs}</div>` : ''}
      ${sc.casse ? `<p class="schcasse"><b>Ce qui l’a déjà cassée :</b> ${esc(sc.casse)}</p>` : ''}
      ${preuves ? `<details class="schpreuves"><summary>${(sc.preuves.length === 1) ? 'la journée qui le montre' : `${sc.preuves.length} journées qui le montrent`}</summary><ul>${preuves}</ul></details>` : ''}
    </article>`;
  }).join('');
  return `<section class="schemas">
    ${nu ? '' : `<div class="lechead"><div class="fonctete"><div class="k faint">Tes schémas</div>
      <span class="lecmeta faint">des boucles qui se rejouent, lues dans ce que tu as écrit · chaque maillon vient de tes mots, et se vérifie sur ses journées</span></div></div>`}
    <div class="schgrille">${cartes}</div>
  </section>`;
}


/* ====================================================================
 * LES JOURS À SURVEILLER, ET CE QUI REVIENT AUTOUR.
 *
 * La veille marque des jours. Ici on les regarde ensemble : à quel rythme ils
 * reviennent, à quelle heure ça s'écrit, et ce qui va avec — la nuit d'avant,
 * le coucher de la veille, la note de la veille, le week-end, les mots
 * absolus — compté contre les autres jours de la même période, et dit net
 * seulement quand le hasard ne l'explique pas. Puis les boucles (les schémas)
 * dans lesquelles ces jours tombent : « la porte » a 4 de ses 6 journées
 * parmi eux. Des comptes, jamais des causes.
 * ================================================================== */
const SURV_GENRE = { blessure: 'une blessure écrite', surdose: 'une surdose écrite', suicide: 'le suicide évoqué', envie_mal: 'l’envie de se faire du mal', moyen: 'un moyen à portée', en_main: 'un moyen dans la main', substance: 'un excès', dereel: 'le réel qui se décolle' };
function surveillesMarkup(C, schemas, { nu = false } = {}) {
  if (!C) return '';
  if (!C.n) return '';
  const tete = nu ? '' : `<div class="lechead"><div class="fonctete"><div class="k faint"
      title="Des comptes contre les autres journées écrites de la même période, jamais des causes. « net » veut dire que le hasard n’explique pas l’écart (test exact de Fisher à 5 %, corrigé pour le nombre de comptes, et qui doit tenir en comptant chaque grappe de jours une seule fois) ; sans « net », c’est un compte à regarder, pas une conclusion.">Les jours à surveiller, ce qui revient autour</div>
    <span class="lecmeta faint">${C.rythme ? esc(C.rythme) : `${C.n} ${C.n > 1 ? 'jours' : 'jour'} sur la période`}</span></div></div>`;
  if (C.manque) return `<section class="surv">${tete}<p class="sub" style="max-width:62ch">${esc(C.manque)}</p></section>`;
  const jours = C.jours.slice(-40).map(j => `<button class="fjour ${j.niveau}" data-fonct-jour="${esc(j.date)}" title="${esc(j.genres.map(g => SURV_GENRE[g] ?? g).join(' · '))}">${esc(fmtDay(j.date).replace(/ \d{4}$/, ''))}</button>`).join('');
  /*
   * CE QUI TIENT SE MONTRE ; CE QUI NE TIENT PAS SE REPLIE.
   *
   * Cinq cartes de la même taille, chacune avec ses deux barres et sa phrase,
   * dont trois finissaient par « Trop peu pour trancher ». À poids égal à
   * l'écran, on lisait cinq résultats là où il y en avait deux — et rien ne
   * disait lesquels. Ce qui est « net » (le hasard n'explique pas l'écart)
   * garde sa carte ; le reste devient une ligne, sous un repli qui dit
   * exactement ce qu'il contient.
   */
  const carte = p => `<article class="fonctcarte survcarte${p.appui?.net ? ' net' : ''}">
      <div class="survquoi">${esc(p.quoi)}${p.appui?.net ? '<span class="survnet">net</span>' : ''}</div>
      <p class="fonctphr">${esc(p.phrase)}</p>
      ${p.appui?.sur && p.appui?.hors_sur ? fonctBarres({ n: p.appui.n, d: p.appui.sur, lab: p.cle === 'heure' ? 'passages signalés' : 'jours à surveiller', txt: `${p.appui.n} / ${p.appui.sur}` }, { n: p.appui.hors_n, d: p.appui.hors_sur, lab: p.cle === 'heure' ? 'tes autres messages' : 'les autres', txt: `${p.appui.hors_n} / ${p.appui.hors_sur}` }) : ''}
    </article>`;
  const nets = C.phrases.filter(p => p.appui?.net), flous = C.phrases.filter(p => !p.appui?.net);
  const phrases = nets.length ? `<div class="fonctgrille">${nets.map(carte).join('')}</div>` : '';
  const replies = flous.length ? `<details class="survflous">
    <summary>${flous.length} ${flous.length > 1 ? 'comptes regardés' : 'compte regardé'} sans que le hasard soit écarté</summary>
    <div class="fonctgrille">${flous.map(carte).join('')}</div></details>` : '';
  // Les boucles où ces jours tombent.
  const set = new Set(C.jours.map(j => j.date));
  const boucles = (schemas ?? []).map(sc => { const dedans = (sc.jours ?? []).filter(d => set.has(d)); return dedans.length ? { sc, dedans } : null; }).filter(Boolean).sort((a, b) => b.dedans.length - a.dedans.length);
  const boucleHtml = boucles.length ? `<div class="survboucles"><div class="foncttitre">${ico('refaire', 14)}<span>Les boucles où ces jours tombent</span></div>
    ${boucles.map(({ sc, dedans }) => `<p class="survboucle">« <b>${esc(sc.nom)}</b> » : ${dedans.length} de ses ${sc.jours.length} ${sc.jours.length > 1 ? 'journées' : 'journée'} ${dedans.length > 1 ? 'sont des jours' : 'est un jour'} à surveiller — ${esc(sc.comportement)}</p>`).join('')}</div>` : '';
  return `<section class="surv">${tete}
    ${/* LA RANGÉE DE GENRES AGRÉGÉS EST PARTIE. Chaque pastille de jour porte
          déjà ses genres dans son `title`, et elle, on peut la cliquer pour
          ouvrir la journée. Deux rangées de pastilles l'une au-dessus de
          l'autre, dont une muette, c'est la même information deux fois. */''}
    <div class="fonctliste survjours">${jours}${C.jours.length > 40 ? `<span class="faint">… et ${C.jours.length - 40} autres</span>` : ''}</div>
    ${phrases}${replies}
    ${boucleHtml}
    ${/* La méthode se lit une fois, pas à chaque visite : elle passe au survol
          du titre plutôt qu'en pied de section. */''}
  </section>`;
}
/* ==================================================================
   COMMENT ÇA MARCHE CHEZ TOI.

   La carte de co-occurrence reliait des mots qui tombaient dans les mêmes
   journées. Un banc d'essai (tools/banc-approches) l'a notée 7 sur 100 : sans
   direction ni temps, elle ne retrouve presque rien de ce qu'on plante. Ce bloc
   montre ce que le banc a jugé retrouvable, et rien d'autre : des bascules
   datées, des liens d'un jour sur le lendemain dits par un comptage, la forme
   de la semaine, la régularité du coucher, l'inertie de la note, les mots
   absolus. Chaque phrase se vérifie ; aucune ne nomme un trouble. Et ce qu'on
   refuse de montrer se lit aussi, avec sa raison.
   ================================================================== */
const FONCT_ICO = { bascule: 'lune', lien: 'fleche', rythme: 'annee', regularite: 'epingle', inertie: 'refaire', mots: 'crayon' };
const FONCT_TITRE = { bascule: 'Ce qui a changé de niveau', lien: 'D’un jour sur le lendemain', rythme: 'La forme de la semaine', regularite: 'La régularité du coucher', inertie: 'La note, d’un jour à l’autre', mots: 'Les mots absolus' };
const FONCT_ORDRE = ['bascule', 'lien', 'rythme', 'regularite', 'inertie', 'mots'];

/** Deux barres qui se comparent : « 14 sur 18 » contre « 9 sur 30 ». */
function fonctBarres(a, b) {
  const W = 260, h = 9, L = 128, pa = a.d ? a.n / a.d : a.v, pb = b.d ? b.n / b.d : b.v;
  const max = Math.max(pa, pb, 1e-9);
  const lig = (y, p, lab, txt) => `<text x="0" y="${y + 8}" font-size="10" class="fmut">${esc(lab)}</text>
    <rect x="${L}" y="${y}" width="${W - L - 52}" height="${h}" rx="2" class="frail"/>
    <rect x="${L}" y="${y}" width="${Math.max(2, (W - L - 52) * p / max)}" height="${h}" rx="2" class="fplein"/>
    <text x="${W}" y="${y + 8}" font-size="10" text-anchor="end" class="fmono">${esc(txt)}</text>`;
  return `<svg viewBox="0 0 ${W} 34" class="fsvg" aria-hidden="true">${lig(2, pa, a.lab, a.txt)}${lig(20, pb, b.lab, b.txt)}</svg>`;
}
/** Une bascule : la série autour de la date, et les deux niveaux. */
function fonctBascule(it, series) {
  const i = series.dates.indexOf(it.date); if (i < 0) return '';
  const v = series[it.variable] ?? [], a = Math.max(0, i - 14), b = Math.min(v.length, i + 14);
  const pts = []; for (let t = a; t < b; t++) if (v[t] != null) pts.push([t, v[t]]);
  if (pts.length < 6) return '';
  const W = 220, H = 40, ys = pts.map(p => p[1]), lo = Math.min(...ys, it.appui.avant, it.appui.apres), hi = Math.max(...ys, it.appui.avant, it.appui.apres);
  const X = t => 4 + (t - a) / Math.max(1, b - 1 - a) * (W - 8), Y = y => 4 + (1 - (y - lo) / Math.max(1e-9, hi - lo)) * (H - 8);
  const d = pts.map((p, k) => (k ? 'L' : 'M') + X(p[0]).toFixed(1) + ' ' + Y(p[1]).toFixed(1)).join('');
  return `<svg viewBox="0 0 ${W} ${H}" class="fsvg" aria-hidden="true">
    <line x1="${X(a)}" y1="${Y(it.appui.avant)}" x2="${X(i)}" y2="${Y(it.appui.avant)}" class="fniveau"/>
    <line x1="${X(i)}" y1="${Y(it.appui.apres)}" x2="${X(b - 1)}" y2="${Y(it.appui.apres)}" class="fniveau"/>
    <line x1="${X(i)}" y1="2" x2="${X(i)}" y2="${H - 2}" class="fdate"/>
    <path d="${d}" class="fligne"/></svg>`;
}
function fonctFigure(it, series) {
  if (it.type === 'bascule') return fonctBascule(it, series);
  if (it.type === 'lien') return fonctBarres({ n: it.appui.bas.n, d: it.appui.bas.sur, lab: 'après ' + (it.appui.bas.cond ?? 'un jour bas'), txt: `${it.appui.bas.n} / ${it.appui.bas.sur}` }, { n: it.appui.haut.n, d: it.appui.haut.sur, lab: 'après ' + (it.appui.haut.cond ?? 'un jour haut'), txt: `${it.appui.haut.n} / ${it.appui.haut.sur}` });
  if (it.type === 'rythme') { if (it.variable === 'coucher') return ''; return fonctBarres({ v: Math.abs(it.appui.dedans), lab: it.appui.quand, txt: it.appui.dedans_txt ?? '' }, { v: Math.abs(it.appui.dehors), lab: 'le reste', txt: it.appui.dehors_txt ?? '' }); }
  if (it.type === 'mots') return fonctBarres({ v: it.appui.bas, lab: 'note la plus basse', txt: virgule(it.appui.bas.toFixed(1)) }, { v: it.appui.haut, lab: 'note la plus haute', txt: virgule(it.appui.haut.toFixed(1)) });
  return '';
}

/* ====================================================================
 * LA CARTE DES FONCTIONNEMENTS, EN FLÈCHES.
 *
 * Les mêmes comptes que les cartes en dessous, posés sur un seul dessin :
 * un nœud par mesure (coucher, sommeil, lever, note, écran, mots absolus),
 * une flèche par lien « aujourd'hui → demain » avec son compte écrit dessus,
 * un anneau pointillé sur ce qui a changé de niveau, une boucle sur la note
 * qui reste du même côté, une étiquette pour la forme de la semaine.
 *
 * Ce que ce dessin N'EST PAS : un réseau estimé (des coefficients à deux
 * décimales sur des flèches). Le banc a montré que le sens d'un couplage
 * n'est identifiable que dans un cas sur dix ; ce qui tient, c'est le
 * COMPTAGE, alors c'est le comptage qui est écrit sur la flèche. Un clic sur
 * un nœud ou une flèche mène à la carte qui porte la phrase entière.
 * ================================================================== */
const FG_NOM = { note: 'ta note', sommeil_h: 'ton sommeil', coucher: 'ton coucher', lever: 'ton lever', ecran_min: 'ton écran', absolus: 'tes mots absolus' };
/* Dans l'ordre d'une journée, de gauche à droite : le soir, la nuit, le matin, la journée. */
const FG_POS = { coucher: [96, 258], sommeil_h: [238, 104], lever: [380, 258], note: [522, 104], absolus: [704, 214], ecran_min: [620, 312] };
const fgCle = c => 'fonct-' + String(c).replace(/[^a-z0-9]+/gi, '-');
function fonctGraphe(F) {
  const items = F?.items ?? []; if (!items.length) return '';
  const R = 20, W = 760;
  const touche = new Set();
  for (const it of items) { if (it.variable) touche.add(it.variable); if (it.de) touche.add(it.de); if (it.vers) touche.add(it.vers); if (it.type === 'mots') { touche.add('absolus'); touche.add('note'); } }
  const noms = [...new Set([...Object.keys(FG_POS), ...touche])];
  const pos = {}; let libre = 0;
  for (const k of noms) pos[k] = FG_POS[k] ?? [120 + 150 * (libre++), 380];
  const H = libre ? 430 : 356;
  const nomDe = k => FG_NOM[k] ?? String(k).replace(/_/g, ' ');
  const dateCourte = d => fmtDay(d).replace(/ \d{4}$/, '');
  const titre = it => ` title="${esc(it.phrase)}"`;

  /* Les flèches : une courbe d'un bord de nœud à l'autre, bombée d'un côté —
     A→B et B→A se bombent chacune du sien, et ne se recouvrent pas. */
  const fleches = [];
  for (const it of items.filter(i => i.type === 'lien' && pos[i.de] && pos[i.vers] && i.de !== i.vers)) {
    const [ax, ay] = pos[it.de], [bx, by] = pos[it.vers];
    const dx = bx - ax, dy = by - ay, L = Math.hypot(dx, dy) || 1, nx = dy / L, ny = -dx / L;
    const cx = (ax + bx) / 2 + nx * 46, cy = (ay + by) / 2 + ny * 46;
    const dep = [ax + (cx - ax) / Math.hypot(cx - ax, cy - ay) * (R + 3), ay + (cy - ay) / Math.hypot(cx - ax, cy - ay) * (R + 3)];
    const arr = [bx + (cx - bx) / Math.hypot(cx - bx, cy - by) * (R + 7), by + (cy - by) / Math.hypot(cx - bx, cy - by) * (R + 7)];
    const mx = 0.25 * dep[0] + 0.5 * cx + 0.25 * arr[0], my = 0.25 * dep[1] + 0.5 * cy + 0.25 * arr[1];
    const b = it.appui.bas, h = it.appui.haut, txt = `${b.n}/${b.sur} · ${h.n}/${h.sur}`, lw = txt.length * 6.6 + 12;
    fleches.push(`<g class="fge" data-fonct-cle="${esc(it.cle)}"${titre(it)}>
      <path d="M${dep[0].toFixed(1)} ${dep[1].toFixed(1)}Q${cx.toFixed(1)} ${cy.toFixed(1)} ${arr[0].toFixed(1)} ${arr[1].toFixed(1)}" stroke-width="${(1.4 + 2 * (it.force ?? 0.5)).toFixed(1)}" marker-end="url(#fgfl)"/>
      <g class="fglab"><rect x="${(mx - lw / 2).toFixed(1)}" y="${(my - 9).toFixed(1)}" width="${lw.toFixed(1)}" height="18" rx="4"/><text x="${mx.toFixed(1)}" y="${(my + 4).toFixed(1)}" text-anchor="middle">${esc(txt)}</text></g>
    </g>`);
  }
  /* Les mots absolus et la note : le même jour, pas le lendemain — un trait, pas une flèche. */
  for (const it of items.filter(i => i.type === 'mots')) {
    const [ax, ay] = pos.absolus, [bx, by] = pos.note;
    const txt = `${it.appui.bas.toFixed(0)} vs ${it.appui.haut.toFixed(0)} / 100 mots`, lw = txt.length * 6.6 + 12, mx = (ax + bx) / 2, my = (ay + by) / 2;
    fleches.push(`<g class="fge mots" data-fonct-cle="${esc(it.cle)}"${titre(it)}>
      <path d="M${ax} ${ay}L${bx} ${by}" stroke-width="1.6"/>
      <g class="fglab"><rect x="${(mx - lw / 2).toFixed(1)}" y="${(my - 9).toFixed(1)}" width="${lw.toFixed(1)}" height="18" rx="4"/><text x="${mx}" y="${my + 4}" text-anchor="middle">${esc(txt)}</text></g>
    </g>`);
  }

  /* Les nœuds, et ce qui les décore. */
  const noeuds = noms.map(k => {
    const [x, y] = pos[k], actif = touche.has(k);
    const bascules = items.filter(i => i.type === 'bascule' && i.variable === k);
    const rythmes = items.filter(i => i.type === 'rythme' && i.variable === k);
    const inertie = items.find(i => i.type === 'inertie' && i.variable === k);
    const regul = items.find(i => i.type === 'regularite' && i.variable === k);
    const tags = [];
    for (const b of bascules) tags.push({ txt: `↕ ${dateCourte(b.date)}`, cle: b.cle, phrase: b.phrase });
    for (const r of rythmes) tags.push({ txt: `${r.appui.quand ?? 'la semaine'} ${r.appui.dedans > r.appui.dehors ? '↑' : '↓'}`, cle: r.cle, phrase: r.phrase });
    if (regul) tags.push({ txt: regul.classe === 'stable' ? 'régulier' : 'irrégulier', cle: regul.cle, phrase: regul.phrase });
    const haut = y < 180;   // les étiquettes vont du côté libre : au-dessus des nœuds du haut, en dessous des autres
    const nomY = haut ? y - R - 10 : y + R + 16;
    const tagY = i => haut ? nomY - 14 * (i + 1) : nomY + 14 * (i + 1);
    const boucle = inertie ? `<g data-fonct-cle="${esc(inertie.cle)}" title="${esc(inertie.phrase)}" class="fgboucle">
      <path d="M${(x + R * 0.5).toFixed(1)} ${(y - R * 0.87).toFixed(1)}C${(x + 44).toFixed(1)} ${(y - 62).toFixed(1)} ${(x + 70).toFixed(1)} ${(y - 12).toFixed(1)} ${(x + R + 5).toFixed(1)} ${(y + 3).toFixed(1)}" marker-end="url(#fgfl)"/>
      <text x="${x + 62}" y="${y - 38}" class="fgtag">${esc(inertie.classe === 'basse' ? `${inertie.appui.tot - inertie.appui.meme}/${inertie.appui.tot} change` : `${inertie.appui.meme}/${inertie.appui.tot} pareil`)}</text>
    </g>` : '';
    return `<g class="fgn${actif ? ' actif' : ''}">
      ${bascules.length ? `<circle cx="${x}" cy="${y}" r="${R + 6}" class="fgring" data-fonct-cle="${esc(bascules[0].cle)}"/>` : ''}
      <circle cx="${x}" cy="${y}" r="${R}"${actif ? ` data-fonct-cle="${esc((bascules[0] ?? rythmes[0] ?? inertie ?? regul ?? items.find(i => i.de === k || i.vers === k))?.cle ?? '')}"` : ''}/>
      <text x="${x}" y="${nomY}" text-anchor="middle" class="fgnom">${esc(nomDe(k))}</text>
      ${tags.map((t, i) => `<text x="${x}" y="${tagY(i)}" text-anchor="middle" class="fgtag" data-fonct-cle="${esc(t.cle)}" title="${esc(t.phrase)}">${esc(t.txt)}</text>`).join('')}
      ${boucle}
    </g>`;
  }).join('');

  return `<figure class="fgraphwrap">
    <svg viewBox="0 0 ${W} ${H}" class="fgraph" role="img" aria-label="La carte des fonctionnements : les mesures, et les liens comptés entre elles">
      <defs><marker id="fgfl" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="7" markerHeight="7" orient="auto"><path d="M0 0L10 5L0 10z"/></marker></defs>
      ${fleches.join('')}${noeuds}
    </svg>
    <figcaption class="fglegende">une flèche = « ceci aujourd’hui, cela demain », le chiffre = combien de fois sur combien, contre le reste · ↕ un changement de niveau · la boucle = la note qui reste du même côté · un clic mène à la phrase</figcaption>
  </figure>`;
}
/**
 * CE QU'IL MANQUE, EN JAUGES.
 *
 * Quatre phrases de deux lignes disaient « il en faut trente ». Les mêmes
 * données sur une base commune disent en plus la DISTANCE : « 1 sur 30 » et
 * « 28 sur 30 » ne demandent pas la même patience, et la phrase seule ne les
 * distinguait pas. C'est aussi ce qui transforme un reproche en compte à
 * rebours — on voit ce qui approche.
 */
function jaugesMarkup(jauges, manques) {
  if (!jauges?.length) return manques?.length ? `<p class="sub fonctmanque">${manques.map(esc).join(' ')}</p>` : '';
  return `<div class="fjauges">${jauges.map(j => {
    const part = Math.min(100, Math.round(100 * j.a / j.faut));
    /* « 4 sur 30 » ne dit pas d'où vient le 4. Quand le serveur sait l'expliquer
       (les nuits : un digest, puis une nuit dérivable dedans), la phrase se lit
       SOUS la jauge et pas seulement au survol — c'est la première question
       qu'on se pose devant un chiffre qui ne monte pas, et une infobulle ne
       répond qu'à ceux qui pensent à survoler. */
    return `<div class="fjauge" title="${esc(`${j.a} sur ${j.faut} — pour ${j.pour}`)}">
      <span class="fjnom">${esc(j.quoi)}</span>
      <span class="fjrail"><i style="width:${part}%"></i></span>
      <span class="fjn mono">${j.a}<span class="faint">/${j.faut}</span></span>
      <span class="fjpour faint">${esc(j.pour)}</span>
      ${j.pourquoi ? `<span class="fjpourquoi faint">${esc(j.pourquoi)}</span>` : ''}
    </div>`;
  }).join('')}</div>`;
}

/*
 * « RIEN NE SE DÉTACHE » NE PARLE QUE DE CE QUI A ÉTÉ COMPTÉ.
 *
 * La ligne était en dur : « un coucher ni très régulier ni très irrégulier …
 * les six comptes ont été faits » — affirmé sur un journal sans un seul
 * coucher, à trois lignes de la jauge « Aucune nuit mesurée ». Le serveur dit
 * maintenant, mécanisme par mécanisme, ce qu'il a calculé (`F.cherche`) : la
 * ligne ne nomme que ceux-là, et les autres passent sous « pas encore regardé ».
 */
const RIEN_DIT = [
  ['bascule_note', 'pas de bascule nette de la note', 'les bascules de la note'],
  ['bascule_sommeil', 'pas de bascule nette du sommeil', 'les bascules du sommeil'],
  ['liens', 'pas de lien confirmé au comptage', 'les liens d’un jour sur le lendemain'],
  ['rythme', 'pas de forme de semaine', 'la forme de la semaine'],
  ['regularite', 'un coucher ni très régulier ni très irrégulier', 'la régularité du coucher'],
  ['inertie', 'une note qui ne colle pas à la veille sans non plus en repartir', 'la note d’un jour à l’autre'],
  ['mots', 'des mots absolus qui ne suivent pas la note', 'les mots absolus'],
];
function rienTenu(cherche) {
  if (!cherche) return 'Aucun compte ne se détache pour l’instant.';
  const faits = RIEN_DIT.filter(([k]) => cherche[k]?.calcule);
  const reste = RIEN_DIT.filter(([k]) => !cherche[k]?.calcule);
  const dit = faits.map(([, d]) => d).join(', ');
  const tete = faits.length
    ? `${dit[0].toUpperCase()}${dit.slice(1)}. ${reste.length ? `Ces ${faits.length} comptes-là ont été faits` : 'Tous les comptes ont été faits'} pour l’instant, et aucun ne se détache.`
    : 'Rien n’a encore pu être compté.';
  const pas = reste.length
    ? ` Pas encore regardé : ${reste.map(([k, , quoi]) => cherche[k]?.raison ? `${quoi} (${cherche[k].raison})` : quoi).join(', ')}.`
    : '';
  return tete + pas;
}

function fonctionnementsMarkup(F, { nu = false } = {}) {
  if (!F) return '';
  const p = F.periode;
  /*
   * LA FENÊTRE SE DIT, SURTOUT QUAND ELLE S'OUVRE.
   *
   * Elle se compte en journées NOURRIES, pas en jours civils (voir
   * `debutDeFenetre`) : sur un journal écrit un jour sur douze, elle remonte
   * cinq ans en arrière pour rassembler de quoi compter. Sans un mot, l'en-tête
   * annoncerait « janvier 2022 → aujourd'hui » sans qu'on sache pourquoi, et on
   * croirait un réglage là où c'est ce qu'il a fallu.
   *
   * Et l'inverse compte autant : les nuits et le temps d'écran n'existent qu'à
   * partir du jour où Machi Tool les a mesurés. « 3 nuits » sur cinq ans a
   * l'air d'une panne ; c'est l'âge de la mesure, et rien ne le rendra
   * rétroactif. On le dit à l'endroit exact où le chiffre se lit.
   */
  const pas = p.mesure_depuis && p.de < p.mesure_depuis
    ? ` · Machi Tool ne mesure que depuis le ${fmtDay(p.mesure_depuis)}${p.nuits_dites ? `, mais ${p.nuits_dites > 1 ? 'des nuits sont écrites' : 'une nuit est écrite'} avant` : ''}` : '';
  const large = p.elargie
    ? ` · remontée jusqu’à ta première journée pour rassembler ${p.nourries} journées avec quelque chose dedans` : '';
  const tete = nu ? '' : `<div class="fonctete">
    <div class="k faint">Comment ça marche chez toi</div>
    <span class="lecmeta faint">${fmtDay(p.de)} → ${fmtDay(p.a)} · ${p.notes} ${p.notes > 1 ? 'journées notées' : 'journée notée'} · ${p.nuits} ${p.nuits > 1 ? 'nuits' : 'nuit'} · ${p.textes} ${p.textes > 1 ? 'journées écrites' : 'journée écrite'}${large}${pas}</span>
  </div>`;
  /* La phrase « Pas encore de quoi compter » est déjà l'état du repli FERMÉ,
     mot pour mot et sur la même condition. On ouvre pour savoir ce qu'il
     faudrait : ce sont les jauges, et elles chiffrent la distance. */
  if (!F.assez) return `<section class="fonct">${tete ? `<div class="lechead">${tete}</div>` : ''}
    ${jaugesMarkup(F.jauges, F.manques)}</section>`;
  const parType = new Map();
  for (const it of F.items) { if (!parType.has(it.type)) parType.set(it.type, []); parType.get(it.type).push(it); }
  const groupes = FONCT_ORDRE.filter(t => parType.has(t)).map(t => `
    <div class="fonctgroupe">
      <div class="foncttitre">${ico(FONCT_ICO[t], 14)}<span>${esc(FONCT_TITRE[t])}</span></div>
      ${parType.get(t).map(it => `<article class="fonctcarte" id="${fgCle(it.cle)}">
        <p class="fonctphr">${esc(it.phrase)}</p>
        ${fonctFigure(it, F.series)}
        ${it.jours?.length ? `<details class="fonctjours"><summary>${it.jours.length === 1 ? 'cette journée' : `ces ${it.jours.length} journées`}</summary>
          <div class="fonctliste">${it.jours.slice(0, 40).map(d => `<button class="fjour" data-fonct-jour="${esc(d)}">${esc(fmtDay(d))}</button>`).join('')}${it.jours.length > 40 ? `<span class="faint">… et ${it.jours.length - 40} autres</span>` : ''}</div></details>` : ''}
      </article>`).join('')}
    </div>`).join('');
  /*
   * « RIEN NE SE DÉTACHE » SE DIT EN UNE LIGNE, PAS EN SIX.
   *
   * Le paragraphe énumérait les six choses non trouvées, une par une. Il
   * occupait le tiers de l'écran pour dire « pas encore », et se lisait comme
   * un constat d'échec là où c'est une réponse honnête. La liste complète va
   * dans le repli, avec le reste de ce qu'on ne montre pas.
   */
  /*
   * QUAND RIEN NE SE DÉTACHE, LA LIGNE DIT CE QUI A ÉTÉ CHERCHÉ.
   *
   * Elle disait « aucun compte ne se détache pour l'instant » — c'est-à-dire
   * la reformulation exacte de la ligne du repli FERMÉ, sur la même condition.
   * Ouvrir le pli affichait la phrase qu'on venait de cliquer : un clic pour
   * rien.
   *
   * Mais la supprimer creusait un trou pire que le doublon. Nommer les SIX
   * familles cherchées est ce qui empêche de conclure qu'on n'en a regardé que
   * trois — et cette liste était enterrée dans un repli qu'on n'ouvre pas.
   * Elle remonte donc ici, une fois, à la place du doublon : la ligne fermée
   * dit qu'il n'y a rien, la ligne ouverte dit ce qu'on a regardé.
   */
  const RIEN_TENU = rienTenu(F.cherche);
  const rien = F.items.length ? '' : `<p class="sub fonctrien">${esc(RIEN_TENU)}</p>`;
  const manques = jaugesMarkup(F.jauges, F.manques);
  const exclus = `<details class="fonctexclus"><summary>Ce qu'on ne montre pas, et pourquoi</summary><ul>${
    /* `F.manques` N'EST PLUS RECOPIÉ ICI. Les jauges juste au-dessus portent
       les mêmes quatre faits, avec la distance en plus — le serveur le dit
       lui-même : elles REMPLACENT ces phrases. La vue les rendait toutes les
       deux, à quinze pixels d'écart. */
    /* NI `F.manques` NI LA LISTE DES SIX N'EST RECOPIÉE ICI.
       Les jauges au-dessus portent les mêmes quatre faits que `manques`, avec
       la distance en plus — le serveur dit lui-même qu'elles les REMPLACENT, et
       la vue les rendait toutes les deux à quinze pixels d'écart. Et les six
       familles sont maintenant sur la ligne visible, pas enterrées dans ce
       repli : c'est justement la chose qu'il ne fallait pas cacher. */
    ''
  }${F.exclus.map(e => `<li>${esc(e.raison)}</li>`).join('')}</ul></details>`;
  return `<section class="fonct">${tete ? `<div class="lechead">${tete}</div>` : ''}${rien}${fonctGraphe(F)}<div class="fonctgrille">${groupes}</div>${manques}${exclus}</section>`;
}

/**
 * UN REPLI DE « MA CARTE », qui dit son contenu sur sa ligne.
 *
 * Rien du tout quand il n'y a rien dedans : un repli vide promet une réponse
 * qu'il n'a pas, et l'ouvrir pour trouver le vide est pire que ne rien voir.
 */
function pliCarte({ dessin, titre, etat, corps }) {
  if (!corps) return '';
  return `<details class="rgroupe pcarte">
    <summary>
      <span class="rgico">${ico(dessin, 15)}</span>
      <span class="rgtitre">${titre}</span>
      <span class="rgetat faint">${etat ? esc(etat) : ''}</span>
    </summary>
    <div class="rgcorps">${corps}</div>
  </details>`;
}

async function renderLecture() {
  // La vue d'ensemble de « Ma carte » : ce qui s'ouvrira ensuite s'y encadre.
  JOUR_DANS = 'mirror';
  MIRROR_DATE = null;
  // La lecture (par modèle) et les fonctionnements (comptés ici) partent ensemble :
  // le second n'a pas à attendre le premier, il n'en dépend pas.
  const [l, f, p, pr] = await Promise.all([
    LECTURE ?? api('/api/lecture'),
    FONCT ?? api('/api/fonctionnements').catch(() => null),
    PRISES ?? api('/api/prises').catch(() => null),
    // La promotion ne bloque rien : sans elle la page est celle d'avant, sans
    // proposition. C'est la bonne dégradation — une question qu'on ne pose pas
    // vaut mieux qu'un écran qui n'arrive pas.
    PROMOTION ?? api('/api/promotion').catch(() => null)]);
  LECTURE = l; FONCT = f; PRISES = p; PROMOTION = pr;
  const L = LECTURE;

  /*
   * UNE LECTURE EXISTANTE PASSE AVANT TOUT LE RESTE.
   *
   * Les conditions (assez de journées, une clé) disent s'il est possible d'en
   * FAIRE une, pas s'il faut en montrer une. Testées d'abord, elles cachaient
   * une lecture parfaitement valide derrière « il faut au moins 12 journées » à
   * la première fois qu'on retire sa clé.
   */
  let corps;
  if (L.lecture) {
    // La carte d'abord : c'est la forme qu'on vient reconnaitre. La synthese la
    // dit en mots, les themes la detaillent -- l'ordre va du coup d'oeil au
    // detail, et pas l'inverse.
    /*
     * LA CARTE AU CENTRE, LE TEXTE SUR LE COTE.
     *
     * Ils etaient a parite : la carte dans une colonne, et dans l'autre la
     * synthese POSEE SUR les ilots. Un paragraphe de dix lignes prenait donc le
     * haut de la moitie droite, et ce qu'on venait voir -- les groupes detectes
     * et ce qu'ils contiennent -- commencait sous la ligne de flottaison.
     *
     * Or ce qui se regarde et ce qui se lit ne demandent pas la meme place. Une
     * carte a besoin de surface : c'est une forme, elle se reconnait d'un coup
     * d'oeil ou pas du tout. Un paragraphe a besoin d'une colonne etroite et de
     * rien d'autre -- au-dela de soixante caracteres par ligne, l'oeil perd sa
     * ligne en revenant a gauche.
     *
     * La carte prend donc toute la largeur utile, les ilots se rangent juste en
     * dessous, et la synthese passe en rail a droite, ou elle suit le defilement
     * sans jamais disputer la place a ce qu'elle commente.
     *
     * Sous 1180 px le rail passe dessous : une colonne de texte de 200 px ne
     * sert personne.
     */
    corps = `
      <div class="lectgrille">
        <div class="lectcarte">${carteMarkup(L.lecture.carte)}${bandeMarkup(L.lecture)}</div>
        ${/* La proposition est EN HAUT de la colonne des mécanismes : c'est
              d'eux qu'elle parle, et une question posée au milieu d'une liste
              ne se voit pas. Elle disparaît dès qu'il n'y a plus rien à
              proposer — un encart permanent qui dit « rien à proposer » est
              exactement l'exhaustivité permanente qu'on cherche à éviter. */''}
        <div class="lectmeca">${promoMarkup()}${promusMarkup()}${mecaGroupes(L.lecture)}</div>
        <aside class="lectdit">
          ${/* Le nœud ouvert prend la place de la synthèse : c'est une réponse à
                un geste qu'on vient de faire, elle passe devant un texte qui,
                lui, ne bouge pas. La synthèse revient dès qu'on referme. */''}
          ${NOEUD_OUVERT ? noeudMarkup() : `<p class="synthese">${esc(L.lecture.synthese)}</p>`}
        </aside>
      </div>`;
  } else if (LECTURE_EN_COURS) {
    corps = `<div class="lectvide"><span class="spin"></span>
      <p>Il relit ton journal.</p>
      <p class="sub">Ça prend un moment — il lit tout, pas un résumé.</p></div>`;
  } else if (!L.possible) {
    corps = `<div class="lectvide">
      <p>Il faut au moins ${L.minimum} journées écrites.</p>
      <p class="sub">Tu en as ${L.ecrites}. En dessous, ce qui ressortirait serait du bruit.</p></div>`;
  } else if (!L.cle) {
    corps = `<div class="lectvide">
      <p>Cette lecture demande une clé Claude.</p>
      <p class="sub">Compter des mots, l'application sait le faire seule. Reconnaître un fonctionnement
      qui ne se dit jamais deux fois avec les mêmes mots, non.</p>
      <button class="btn" data-aller-reglages>${ico('reglages')}Réglages</button></div>`;
  } else if (LECTURE_ERR) {
    corps = `<div class="lectvide">
      <p>La lecture n'a pas abouti.</p>
      <p class="sub lecterr">${esc(LECTURE_ERR)}</p>
      <button class="btn primary" data-lire>${ico('refaire')}Réessayer</button></div>`;
  } else {
    corps = `<div class="lectvide">
      <p>Ton journal n'a pas encore été lu.</p>
      <button class="btn primary" data-lire>${ico('oeil')}Lancer la lecture</button></div>`;
  }

  $('#view').innerHTML = `<div class="lecture">
    <div class="lechead">
      ${L.lecture ? `<span class="lecmeta faint">${L.jours} journées · ${fmtDay(L.fait_le.slice(0, 10))}${
        L.perime ? ` · <b>${L.retard} journée${L.retard > 1 ? 's' : ''} depuis</b>` : ''}</span>` : ''}
      ${/* UN LOT EN COURS SE DIT. Il rend en une heure au lieu de deux minutes :
             sans cette ligne, l'écran affiche « relire » pendant qu'une lecture
             est déjà partie, et cliquer en lancerait une deuxième — payante, sur
             le même corpus, pour le même résultat. */''}
      ${L.lecture ? (LECTURE_EN_COURS || L.enLot
        ? `<span class="lecmeta faint" title="${L.enLot
             ? 'Partie en tâche de fond, à moitié prix. Elle arrive dans l’heure.' : ''}">
             <span class="spin petit"></span> il relit${L.enLot ? ' — en fond' : ''}</span>`
        : `<button class="btn ghost" data-lire title="${L.refonte
             ? 'L’application a changé de façon de lire : il relira tout ton journal, en fond, dans l’heure.'
             : 'Refait la lecture sur les journées les plus denses. Tu la regardes se faire — deux minutes.'}">${ico('refaire')}relire</button>`) : ''}
      ${/* UNE SEULE ACTION, ET RIEN D'AUTRE À DÉCIDER.
             Il y avait « relire », et derrière un « + » trois entrées de plus :
             relire tout, retisser, ranger sur les journées vécues. Quatre
             portes pour un seul travail — relire et retisser étaient le MÊME
             appel au même prix, l'un muet et l'autre montré ; relire tout ne
             servait qu'à la refonte, qui part toute seule ; ranger n'est pas
             une lecture et tourne déjà seul. Un repli qui cache trois choix,
             c'est trois choix qu'on doit comprendre avant d'oser l'ouvrir.
             Ce qui reste utile à la main, mais rare, vit dans Réglages. */''}
    </div>
    ${/* Une relecture qui échoue par-dessus une lecture existante ne peut pas
          prendre l'écran — l'ancienne vaut mieux que rien — mais elle ne peut
          pas non plus se taire : sinon ce qu'on regarde est vieux sans qu'on le
          sache, et « relire » a l'air de ne rien faire. */''}
    ${L.lecture && LECTURE_ERR ? `<p class="sub lecterr lecterrhaut">La relecture n'a pas abouti — ceci est la lecture précédente. ${esc(LECTURE_ERR)}</p>` : ''}
    ${/* Un lot qui a échoué doit le dire, sinon la seule façon de s'en
          apercevoir est de remarquer que la date ne bouge plus. */''}
    ${!LECTURE_ERR && L.lotErreur ? `<p class="sub lecterr lecterrhaut">La lecture de fond n'a pas abouti — ${esc(L.lotErreur)} Tu peux relancer avec « relire ».</p>` : ''}
    ${/* LA REFONTE SE DIT. Quand la façon de lire a changé, la lecture affichée
          est celle d'avant, et la relecture qui la remplace se fait sur TOUT le
          journal, en fond. Sans cette ligne on regarderait une carte sans
          schémas sans savoir qu'ils arrivent. */''}
    ${L.refonte ? `<p class="sub lecrefonte">${(LECTURE_EN_COURS || L.enLot)
        ? `L’application a changé de façon de lire : il relit <b>tout</b> ton journal (${L.ecrites} journées écrites), en fond. Les schémas se régénèrent, ça peut prendre jusqu’à une heure. En attendant, ceci est la lecture d’avant.`
        : `L’application a changé de façon de lire : cette lecture est celle d’avant, sans schémas. La relecture complète part toute seule à l’ouverture ; sinon, « relire » la fait partir en fond.`}</p>` : ''}
    ${L.lecture ? '<div class="k faint dequoi">De quoi tu parles</div>' : ''}
    ${corps}
    ${/*
       * QUATRE SECTIONS EMPILÉES DEVIENNENT LA TOILE, PUIS TROIS REPLIS.
       *
       * La toile et ses groupes sont « Ma carte » : ce qu'on vient voir, et ce
       * qui doit être là en arrivant. Les trois autres sont des LECTURES de ce
       * même journal, chacune longue — des boucles en cinq maillons, des
       * comptes avec leurs barres, des jours avec leurs cartes. Empilées, il
       * fallait descendre quatre écrans pour savoir qu'elles existaient, et le
       * plus souvent pour lire « pas encore assez ».
       *
       * Repliées, chacune dit sur sa ligne CE QU'ELLE CONTIENT : « 4 boucles »,
       * « rien ne se détache encore », « 11 jours sur 180 ». C'est déjà la
       * réponse à la question qu'on se pose neuf fois sur dix, et ça se lit
       * sans un clic. Ouvrir, c'est demander le détail — ce qui est un autre
       * geste, et qui mérite toute la page.
       */''}
    ${pliCarte({ dessin: 'refaire', titre: 'Tes schémas',
      etat: L.lecture?.schemas?.length
        ? `${L.lecture.schemas.length} boucle${L.lecture.schemas.length > 1 ? 's' : ''} qui se rejouent`
        : null,
      corps: schemasMarkup(L.lecture?.schemas, { nu: true }) })}

    ${pliCarte({ dessin: 'suivi', titre: 'Comment ça marche chez toi',
      etat: !FONCT ? null
        : !FONCT.assez ? 'pas encore de quoi compter'
        : FONCT.items.length ? `${FONCT.items.length} chose${FONCT.items.length > 1 ? 's' : ''} comptée${FONCT.items.length > 1 ? 's' : ''}`
        : 'rien ne se détache encore',
      corps: fonctionnementsMarkup(FONCT, { nu: true }) })}

    ${/* Sous les schémas, pas au-dessus : ce qui a de la prise se lit à la
          lumière de ce qui tourne, et ouvrir la carte sur un tableau de
          consommations en ferait le sujet de la page. */''}
    ${pliCarte({ dessin: 'verre', titre: 'Ce que tu consommes',
      etat: !PRISES ? null
        : !PRISES.assez ? 'pas encore de quoi compter'
        : PRISES.prises.length
          /* ON NOMME — SAUF EN PUDIQUE. « 2 choses suivies » disait
             « surveillées » sans dire quoi : le repli fermé devenait une
             inquiétude sans objet, et il fallait l'ouvrir pour savoir de quoi
             on s'inquiétait. Mais ces noms-là se lisent par-dessus une épaule ;
             le mode pudique existe exactement pour ce moment, et il rend alors
             le compte nu. */
          ? (S.settings?.pudique
              ? `${PRISES.prises.length} chose${PRISES.prises.length > 1 ? 's' : ''}`
              : PRISES.prises.map(x => x.nom.replace(/^(?:l[’']|le |la |les )/, '')).join(', '))
          : 'rien d’écrit 3 jours',
      corps: prisesMarkup(PRISES) })}

    ${pliCarte({ dessin: 'alerte', titre: 'Les jours à surveiller',
      etat: FONCT?.surveilles?.n
        /* `rythme` COMMENCE DÉJÀ PAR LE COMPTE : « 11 jours à surveiller sur
           180 jours, … ». La ligne fermée écrivait donc « 11 jours · 11 jours à
           surveiller sur 180 jours » — et `.rgetat` est en nowrap avec
           ellipsis, si bien que le doublon mangeait la moitié utile. */
        ? (FONCT.surveilles.rythme
           || `${FONCT.surveilles.n} jour${FONCT.surveilles.n > 1 ? 's' : ''}`)
        : null,
      corps: surveillesMarkup(FONCT?.surveilles, L.lecture?.schemas, { nu: true }) })}
  </div>${tissageMarkup()}`;

  wireLecture();
  wireIlots();
  refleterIlotVise();   // la liste vient d'être refaite : elle a perdu l'îlot visé
  monterCarte(L.lecture?.carte, L.lecture?.pistes ?? []);

  // « elle doit toujours faire de l'analyse de fond » : si elle manque, on la
  // lance en arrivant, sans rien demander. Si elle existe mais a pris du
  // retard, on ne relance que quand le retard compte vraiment — le serveur en
  // décide, fenêtre par fenêtre. Sinon écrire tous les soirs relancerait une
  // relecture complète tous les soirs, pour un thème qui n'aura pas bougé.
  // L'ancienne reste affichée pendant ce temps : une lecture d'hier vaut mieux
  // qu'un écran d'attente.
  //
  // `!LECTURE_ERR` N'EST PAS UNE PRECAUTION, C'EST L'ARRET D'UNE BOUCLE.
  // `lancerLecture()` re-rend en sortant, quoi qu'il arrive. Sans ce garde-fou,
  // une lecture qui echoue re-rend, le re-rendu relance, la relance echoue :
  // l'ecran tourne en rond et l'API est appelee en continu tant que l'onglet
  // est ouvert. On ne relance donc jamais tout seul apres un echec -- le bouton
  // « Réessayer » est la pour ca, et lui sait qu'on l'a demande.
  if (!LECTURE_EN_COURS && !LECTURE_ERR && L.possible && L.cle && L.arelire) lancerLecture({ fond: true });
}

/**
 * LE CLIC « RELIRE ». Une seule règle, et elle tient en deux lignes :
 *
 * - Un clic attend une réponse, et deux minutes de rien, c'est deux minutes où
 *   l'on croit que c'est cassé. Il passe donc par le tissage : la même lecture
 *   que « relire » d'avant, même corpus, même prix, mais MONTRÉE — les
 *   journées s'allument, la toile se pose. « retisser » n'était rien d'autre
 *   que ça, et n'avait pas à être un deuxième bouton.
 *
 * - Sauf quand la façon de lire a changé. Le serveur relit alors TOUT le
 *   journal, dix fois plus de texte, et le faire en direct sur un clic
 *   coûterait dix fois le prix d'un « relire » ordinaire, sans que rien à
 *   l'écran ne l'ait dit. Ce clic-là part en fond, en lot, à moitié prix —
 *   exactement ce que la relance automatique aurait fait à l'ouverture.
 */
async function relire() {
  if (LECTURE?.refonte) return lancerLecture({ fond: true });
  return retisser();
}

/**
 * @param {{fond?: boolean}} opts  `fond` : c'est la relance automatique, pas un
 *   clic. Elle part en LOT, à moitié prix : personne ne la regarde apparaître,
 *   l'écran garde la lecture précédente, et une heure d'attente ne coûte rien à
 *   qui n'attend pas. Un clic sur « relire », lui, veut une réponse.
 */
async function lancerLecture({ fond = false, complet = false } = {}) {
  if (LECTURE_EN_COURS) return;
  LECTURE_EN_COURS = true;
  LECTURE_ERR = null;
  const avait = !!LECTURE?.lecture;
  if (!avait) await renderLecture();       // l'attente ne s'affiche que s'il n'y a rien à montrer
  try {
    const r = await api('/api/lecture', { fond, complet });
    LECTURE = r;
    // Les pistes viennent de CETTE lecture : celles gardees pour « Moi »
    // parlent d'une fenetre qui vient d'etre relue, et il faut les redemander.
    MOI = null;
    if (r.usage) { S.usage = r.usage; syncGauge(); }
  } catch (err) {
    // Le toast pour celui qui regarde, l'écran pour celui qui revient.
    LECTURE_ERR = err.message;
    toast(err.message);
  } finally {
    LECTURE_EN_COURS = false;
    if (view === 'mirror' && !MIRROR_DATE) await renderLecture();
  }
}

/**
 * LES DEUX MOITIES DE LA PAGE SE REPONDENT.
 *
 * On survole un groupe de mecanismes : son ilot s'allume sur la carte, les
 * autres s'eteignent. On survole un noeud de la carte : son groupe s'allume en
 * bas. C'est le meme signal dans les deux sens, et c'est ce qui fait qu'on
 * arrete de voir deux listes pour voir une seule lecture.
 *
 * Sur `#view` et non sur chaque groupe : la vue est reconstruite a chaque
 * rendu, et poser un ecouteur par groupe a chaque fois les empile.
 */
function wireIlots() {
  const v = $('#view');
  if (!v) return;
  const lire = e => {
    const g = e.target.closest?.('.mecagroupe[data-ilot]');
    viserIlot(g ? Number(g.dataset.ilot) : null);
  };
  v.addEventListener('pointerover', lire);
  // Le clavier suit la souris : c'est la meme information, et une carte qu'on
  // ne peut allumer qu'au survol n'existe pas pour qui navigue au clavier.
  v.addEventListener('focusin', lire);
  v.addEventListener('pointerleave', () => viserIlot(null));
}

function wireLecture() {
  brancherBande();
  $('#view').onclick = async e => {
    const bm = e.target.closest('[data-bande-mode]');
    if (bm) { BANDE_LECTURE = !BANDE_LECTURE; BANDE_MODE = null; return renderLecture(); }
    const bc = e.target.closest('[data-couche]');
    if (bc) { BANDE_MODE = bc.dataset.couche || null; return renderLecture(); }
    /* « Voir ces jours sur la bande » : on ouvre le mode lecture sur la couche
       des prises et on remonte jusqu'à elle. Sans le défilement le clic
       paraîtrait sans effet — la bande est en haut de l'onglet, le tableau
       tout en bas. */
    if (e.target.closest('[data-voir-bande]')) {
      BANDE_LECTURE = true; BANDE_MODE = 'prise';
      await renderLecture();
      $('.bandewrap')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      return;
    }

    /*
     * LES DEUX CASES D'UN SUIVI.
     *
     * Le serveur est la seule source : on ne peint pas l'état à l'avance. Ce
     * n'est pas le même arbitrage que pour un ressenti — là-bas le geste doit
     * se voir tout de suite, et un échec se retire. Ici, une case « en parler »
     * qui s'allumerait sans que le serveur l'ait enregistrée ferait croire à
     * une permission donnée. Une permission affichée et non enregistrée est
     * pire qu'un demi-seconde d'attente.
     */
    const sb = e.target.closest('[data-suivi-bascule]');
    if (sb) {
      const cle = sb.dataset.suiviBascule, champ = sb.dataset.champ;
      const p = (PRISES?.prises ?? []).find(x => x.cle === cle);
      const s = (PRISES?.suivis ?? []).find(x => x.cle === cle);
      const etat = { cle, nom: s?.nom ?? p?.nom ?? cle, mots: s?.mots ?? null,
                     genre: s?.genre ?? p?.genre ?? 'reduire',
                     actif: s ? !!s.actif : true, demander: !!s?.demander };
      etat[champ] = !etat[champ];
      /* Décocher « compter » décoche aussi « en parler » : le compagnon ne peut
         pas avoir le droit de parler d'une chose qu'on a retirée du tableau. */
      if (!etat.actif) etat.demander = false;
      sb.disabled = true;
      try {
        const r = await api('/api/suivis', etat);
        if (r?.erreur) throw new Error(r.erreur);
        PRISES = null;
        return renderLecture();
      } catch (err) { toast?.(`Ça n’a pas été enregistré — ${err.message}`); sb.disabled = false; }
      return;
    }

    /*
     * AJOUTER QUELQUE CHOSE À SUIVRE.
     *
     * Le bouton est dans un <form>, donc le clic passe par ici avant que le
     * navigateur ne recharge la page — d'où le `preventDefault` explicite.
     * Il se déclenche AUSSI sur « Entrée » dans un champ, ce qui est le geste
     * naturel et qu'on ne veut pas perdre : c'est pour ça qu'on écoute le
     * bouton ET la soumission plutôt que le seul clic.
     */
    const sa = e.target.closest('[data-suivi-ajout] button[type="submit"]');
    if (sa) { e.preventDefault(); return ajouterSuivi(sa.closest('form')); }

    const so = e.target.closest('[data-suivi-oter]');
    if (so) {
      try {
        await api('/api/suivis', { cle: so.dataset.suiviOter }, 'DELETE');
        PRISES = null;
        return renderLecture();
      } catch (err) { toast?.(`Ça n’a pas été retiré — ${err.message}`); }
      return;
    }
    // Une journée citée par un fonctionnement s'ouvre : la preuve est à un clic.
    const fj = e.target.closest('[data-fonct-jour]');
    if (fj) return renderMirror(fj.dataset.fonctJour);
    // Un nœud ou une flèche du dessin : la carte qui porte la phrase entière se montre.
    const fc = e.target.closest('[data-fonct-cle]');
    if (fc) {
      const carte = document.getElementById(fgCle(fc.dataset.fonctCle));
      if (carte) {
        carte.scrollIntoView({ behavior: 'smooth', block: 'center' });
        carte.classList.add('fonctvise'); setTimeout(() => carte.classList.remove('fonctvise'), 1800);
      }
      return;
    }
    // Le panneau d'un nœud : le refermer, aller à un nœud voisin, ou descendre
    // sur la piste dont il vient de dire le poids.
    if (e.target.closest('[data-noeud-fermer]')) { NOEUD_OUVERT = null; return renderLecture(); }
    const na = e.target.closest('[data-noeud-aller]') || e.target.closest('[data-noeud-ouvrir]');
    if (na) {
      const nom = na.dataset.noeudAller ?? na.dataset.noeudOuvrir;
      // Recliquer celui qui est ouvert le referme : c'est le geste attendu
      // d'une liste, et sans lui on ne peut plus revenir a la synthese.
      NOEUD_OUVERT = NOEUD_OUVERT === nom ? null : nom;
      return renderLecture();
    }
    const iv = e.target.closest('[data-ilot-voir]');
    if (iv) {
      // Le titre d'un groupe renvoie a la carte : c'est le meme ilot, et le
      // geste evident quand on lit un nom en bas est de vouloir le voir en haut.
      viserIlot(Number(iv.dataset.ilotVoir));
      $('#view').querySelector('.cartewrap')?.scrollIntoView({ block: 'center', behavior: 'smooth' });
      return;
    }
    const pv = e.target.closest('[data-piste-voir]');
    if (pv) {
      // On ne referme PAS le panneau : on veut pouvoir lire les mécanismes en
      // gardant sous les yeux le chiffre qui vient de nous y envoyer.
      const nom = pv.dataset.pisteVoir.toLowerCase();
      const g = [...$('#view').querySelectorAll('.mecagroupe')]
        .find(x => x.querySelector('.mecatitre')?.textContent.trim().toLowerCase() === nom);
      g?.scrollIntoView({ block: 'center', behavior: 'smooth' });
      g?.classList.add('vise');
      setTimeout(() => g?.classList.remove('vise'), 1600);
      return;
    }

    // La palette d'un comportement : ouverte sur place, pas dans un panneau.
    // Cinq pastilles n'ont pas besoin d'une fenêtre pour se poser.
    const tc = e.target.closest('[data-teinte][data-pour]');
    if (tc) {
      e.stopPropagation();                    // sans ça le clic replierait le mécanisme
      const item = tc.closest('.meca');
      // La couleur change à l'écran avant la réponse du serveur : c'est un
      // choix esthétique immédiat, pas une écriture qu'on attend.
      item.style.setProperty('--m', tc.dataset.teinte);
      for (const b of item.querySelectorAll('.mpalette [data-teinte]')) {
        b.setAttribute('aria-pressed', String(b === tc));
      }
      try {
        S.motifs = await api('/api/motifs', { id: Number(tc.dataset.pour), teinte: Number(tc.dataset.teinte) });
      } catch (err) { toast(err.message); }
      return;
    }
    /*
     * MONTER, ÉCARTER, RETIRER — et voir la proposition suivante.
     *
     * Les trois gestes passent par la même route et rendent le même objet : un
     * seul aller-retour, et l'état de tous les motifs revient avec. `LECTURE`
     * est vidée parce qu'un nœud vient d'apparaître ou de disparaître sur la
     * carte, et la carte est calculée côté serveur.
     */
    const pg = e.target.closest('[data-promo-oui],[data-promo-non],[data-promo-retour]');
    if (pg) {
      const d = pg.dataset;
      const id = Number(d.promoOui ?? d.promoNon ?? d.promoRetour);
      const oui = 'promoOui' in d ? true : 'promoNon' in d ? false : null;
      pg.disabled = true;
      try {
        PROMOTION = await api('/api/promotion', { id, oui });
        PROMO_VUE = 0;
        // Un nœud vient de monter ou de descendre : la carte n'est plus celle
        // qu'on a en mémoire.
        if (oui !== false) LECTURE = null;
        return renderLecture();
      } catch (err) { pg.disabled = false; return toast(err.message); }
    }
    /* « Le renommer » ouvre la fiche du motif dans la liste en dessous, où le
       champ existe déjà. Une seconde façon de renommer, dans la carte, serait
       une seconde façon de diverger. */
    const ma = e.target.closest('[data-meca-aller]');
    if (ma) {
      MIR_THEME = ma.dataset.mecaAller;
      await renderLecture();
      const el = $('#view')?.querySelector(`[data-meca="${CSS.escape(MIR_THEME)}"]`);
      el?.scrollIntoView({ block: 'center', behavior: 'smooth' });
      return;
    }
    if (e.target.closest('[data-promo-suiv]')) {
      const n = (PROMOTION?.motifs ?? []).filter(m => m.etat === 'proposable' || m.retenu).length;
      PROMO_VUE = n ? (PROMO_VUE + 1) % n : 0;
      return renderLecture();
    }

    const dm = e.target.closest('[data-delmotif]');
    if (dm) {
      try {
        S.motifs = await api('/api/motifs', { delete: Number(dm.dataset.delmotif) });
        return renderLecture();
      } catch (err) { return toast(err.message); }
    }

    if (e.target.closest('[data-lire]')) return relire();
    if (e.target.closest('#tsfin')) return fermerTissage();
    if (e.target.closest('[data-aller-reglages]')) { view = 'settings'; syncNav(); return renderSettings(); }
    const j = e.target.closest('[data-jour]');
    if (j) return ouvrirJour(j.dataset.jour);
    const a = e.target.closest('[data-theme-aller]');
    if (a) { MIR_THEME = a.dataset.themeAller; return renderLecture(); }
    const t = e.target.closest('[data-meca]');
    if (t) {
      MIR_THEME = MIR_THEME === t.dataset.meca ? null : t.dataset.meca;
      return renderLecture();
    }
  };
}

/* ===================== le jour ===================== */

/**
 * @param {string|null} date
 * @param {{garderCal?: boolean}} [opt]
 *   `garderCal` : on vient de feuilleter le calendrier, le curseur ne doit PAS
 *   se recaler sur la journée ouverte — c'est tout l'intérêt du geste. Partout
 *   ailleurs il se recale : ouvrir une preuve de 2023 en laissant le calendrier
 *   sur août 2026 montre un mois qui n'a rien à voir avec ce qu'on lit.
 */
async function renderMirror(date, { garderCal = false } = {}) {
  if (!S.stats.days) return renderNoData('Le miroir a besoin de journées passées pour te montrer quoi que ce soit.');
  // Sans date, on est sur la lecture. C'est elle, la vue d'ensemble ; le jour
  // s'ouvre depuis une preuve, un repère, la frise ou le calendrier.
  if (!date) return renderLecture();
  if (!garderCal) MIR_CAL = { vue: 'jour', curseur: date.slice(0, 7) };
  MIRROR_DATE = date;
  const m = await api(`/api/mirror?date=${date}&mois=${MIR_CAL.curseur}`);
  MIRROR_CARNET = m.carnet ?? [];
  const prev = dayShift(date, -1), next = dayShift(date, 1);
  const nav = `<div class="daynav">
      <button class="wide" data-lecture title="Revenir à la vue d'ensemble">‹ ma carte</button>
      <button data-goto="${prev}" aria-label="Jour précédent">‹</button>
      <button data-goto="${next}" ${next > jourCivil() ? 'disabled' : ''} aria-label="Jour suivant">›</button>
      ${date !== S.today ? `<button class="wide" data-goto="${S.today}">${ico('point', 12)}aujourd'hui</button>` : ''}
    </div>`;

  /* --- SPEC 4.1 : sous le plancher, aucune statistique. --- */
  if (m.floored) {
    $('#view').innerHTML = `
      <div class="card floorbox">
        <div style="display:flex;align-items:center;gap:14px;flex-wrap:wrap;margin-bottom:5px">
          <h2 style="margin:0">Aujourd'hui, pas de chiffres</h2>
          <div style="margin-left:auto">${nav}</div>
        </div>
        <p class="sub" style="color:#c9a19b">
          Tu as noté ${m.note}/10. En dessous de ${m.floor.threshold}, cet outil ne sort aucune statistique.
          Un chiffre rassurant maintenant ne vaudrait rien.
        </p>
        <div class="helpline">
          Si tu as besoin de parler à quelqu'un maintenant : <b>3114</b>, gratuit, 24h/24, partout en France.
        </div>
      </div>

      ${/* L'API renvoyait déjà `reperes` dans cette branche, et le markup ne
            l'affichait jamais : le champ était reçu et jeté. Le plancher retire
            des chiffres, pas des faits qu'on a soi-même posés. */''}
      ${veilleBanner(m.jour?.veille)}
      ${reperesMarkup(m.reperes, date)}
      ${/* MEME RAISON POUR LES MESURES, et le même piège : le serveur les envoie
            dans cette branche, et il suffirait de ne pas écrire cette ligne pour
            qu'elles soient reçues et jetées, comme les repères l'ont été.

            Ce qui les accompagne d'habitude — « les journées au-dessus de 6,2 h
            sont notées 2,2 points plus haut » — n'arrive pas jusqu'ici : le
            serveur le retire sous le plancher. Une durée de sommeil est un fait
            qu'une montre a relevé ; la phrase qui l'explique est ce que le
            plancher existe pour retenir. */''}
      ${m.mesures?.length ? `<div class="card">${mesuresMarkup(m.mesures)}</div>` : ''}
      ${notesDuJourMarkup(m.carnet)}

      ${m.yesterday.text ? `<div class="card hier">
        <h2>Hier</h2>
        <p class="serif" style="white-space:pre-wrap;font-size:15.5px;line-height:1.65;margin:0">${esc(m.yesterday.text)}</p>
      </div>` : ''}
      ${m.rawPast?.length ? `<div class="card">
        <h2>Ce que tu as écrit avant</h2>
        ${m.rawPast.map(p => `<div class="simitem">
          <div class="hd"><span class="d">${fmtDay(p.date)}</span></div>
          <p class="q">${esc(p.text)}</p>
        </div>`).join('')}
      </div>` : ''}
      ${!m.rawPast?.length && !m.yesterday.text ? `<div class="card" style="display:flex;align-items:center;gap:20px">
        <div style="width:76px;height:76px;flex:none">${petMarkup(S.settings, S.ambiance)}</div>
        <div>
          <p style="margin:0 0 4px">Il n'y a rien d'écrit à te remontrer pour l'instant.</p>
          <p class="sub" style="margin:0 0 12px">Le miroir a besoin de tes mots pour servir à quelque chose. Il n'en a pas encore.</p>
          <button class="btn" id="backToChat">${ico('crayon')}Écrire</button>
        </div>
      </div>` : ''}`;
    const f = $('#cnForm'); if (f) f.dataset.jour = date;
    wireMirror();
    return;
  }

  /*
   * CE QUE LA JOURNEE OUVERTE NE MONTRE PLUS.
   *
   * Elle portait « Tu as deja ecrit ca » -- les journees qui ressemblent a
   * celle-ci -- , une reference, un ecart, et une preuve de resolution. Quatre
   * blocs de statistiques poses a cote d'un texte que quelqu'un vient de
   * rouvrir pour le relire.
   *
   * Le rapprochement n'a pas disparu du produit : il a change de bouche. C'est
   * le compagnon qui dit « ce n'est pas la premiere fois », dans Parler, quand
   * il juge que ca sert -- pas une colonne qui l'affiche a chaque ouverture,
   * qu'on ait demande ou non. La difference est celle entre quelqu'un qui te le
   * rappelle et une machine qui te le ressort.
   *
   * Reste ce qu'on venait chercher : la note, ce qui a ete ecrit, et le repere
   * de ce jour-la s'il y en a un.
   */
  const moi = JOUR_DANS === 'moi';
  /*
   * LA BARRE DE NAVIGATION D'UN JOUR A L'AUTRE.
   *
   * Dans « Ma carte » elle est EN TETE : on arrive d'une preuve, et la premiere
   * chose dont on a besoin est la porte du retour. Dans « Moi » elle est SOUS
   * LE CALENDRIER, collee a la journee qu'elle fait defiler -- posee en haut,
   * elle annoncerait une date avant qu'on ait vu de quel mois on parle, et
   * repeterait celle que la journee affiche deja trois lignes plus bas.
   */
  const barre = `<div class="retourlect${moi ? ' souscal' : ''}">
      ${moi ? '' : '<button data-lecture>‹ ma carte</button>'}
      <span class="faint">${fmtDay(date)}${date === S.today ? " · aujourd'hui" : ''}</span>
      <button data-goto="${prev}" aria-label="Jour précédent">‹</button>
      <button data-goto="${next}" ${next > jourCivil() ? 'disabled' : ''} aria-label="Jour suivant">›</button>
      ${date !== S.today ? `<button data-goto="${S.today}">aujourd'hui</button>` : ''}
    </div>`;
  $('#view').innerHTML = `
    ${moi ? '' : barre}
    <div class="jourseul${moi ? ' dansmoi' : ''}">
      ${/* Dans « Moi », le mois est un RUBAN : une case par jour, de gauche à
            droite. Ailleurs (une journée ouverte depuis « Ma carte ») c'est la
            grille de sept colonnes, parce qu'on y arrive d'une preuve et qu'on
            veut voir où ce jour tombe dans sa semaine. */''}
      ${moi ? moiRechercheMarkup() : ''}
      ${moi ? moiCorrelMarkup() : ''}
      ${moi ? moisRuban(m, date) : calendarMarkup(m, date)}
      ${moi ? barre : ''}
      ${veilleBanner(m.jour?.veille)}
      ${reperesMarkup(m.reperes, date)}

      <div class="card dayread">
        <div class="dayhead">
          <div>
            <div class="k faint">${fmtDay(date)}${date === S.today ? " \u00b7 aujourd'hui" : ''}</div>
            <button class="bignum${m.note !== null ? ' noted' : ''}" id="dayNote"
                 aria-expanded="${DAY_NOTE_OUVERT}"
                 title="${m.note !== null ? 'Changer cette note' : 'Noter cette journée'}"
                 style="${m.note !== null ? `color:${deltaColor(m.ecart ?? m.delta)};--halo:${deltaColor(m.ecart ?? m.delta)}` : 'color:var(--ink-faint)'}">
              ${m.note ?? '\u2014'}<span class="sl">/10</span>
            </button>
          </div>
          <button class="daydrop" data-erase="${date}" title="Effacer cette journée">${ico('corbeille', 12)}effacer</button>
        </div>

        ${/*
           * ON PEUT CHANGER LA NOTE D'UNE JOURNEE, ICI ET NULLE PART AILLEURS.
           *
           * Elle ne se posait que sur aujourd'hui : une note mise trop vite le
           * restait pour toujours, et une journee sautee gardait son trou. Sur
           * une serie de quatre ans, une note fausse pese autant qu'une vraie.
           *
           * Le geste est ici parce qu'on y est deja : on relit la journee, on
           * voit ce qu'on avait ecrit, et c'est le seul endroit ou l'on a de
           * quoi juger. Un formulaire de rattrapage ailleurs demanderait de
           * noter des journees qu'on ne relit pas.
           *
           * Il est REPLIE : on ouvre une journee pour la relire cent fois pour
           * une fois qu'on la renote, et une echelle deployee en permanence
           * invite a bouger ce qui n'a pas besoin de bouger.
           */''}
        ${DAY_NOTE_OUVERT ? `<div class="notestrip jourstrip" id="dayStrip">
          ${Array.from({ length: 11 }, (_, n) => {
            const c = noteScaleRGB(n);
            return `<button data-jn="${n}" aria-pressed="${m.note === n}" style="background:rgb(${c})"
              data-tip="${esc(S.anchors.find(a => a.note === n)?.descr ?? `${n}/10`)}">${n}</button>`;
          }).join('')}
          ${m.note !== null ? `<button class="jourdenote" data-jn="">${ico('moins', 12)}retirer</button>` : ''}
        </div>` : ''}
        ${/* LA BARRE « DANS LA JOURNÉE » A ÉTÉ RETIRÉE.
              Elle disait « 1 → 8, ça a beaucoup bougé » ; le graphe de la
              fenêtre de volatilité, deux colonnes plus loin, dit la même chose
              en montrant QUAND ça a bougé et il porte déjà le même « 1 → 8 »
              sous lui. Deux affichages du même fait, dont le plus voyant était
              le moins situé. La fonction qui la dessinait est partie avec :
              c'était son seul appel, et une fonction gardée « au cas où » est
              du code mort qu'on relit à chaque passage. */''}
        ${journeeMarkup(m)}
      </div>

      ${notesDuJourMarkup(m.carnet)}

      ${/* LE QUANTIFIED SELF NE REDÉROULE PLUS UN GRAND PANNEAU ICI.
            Il redisait, en gros et en bas, ce que « Ce qui a été mesuré »
            porte déjà en haut de la journée — lever, coucher, sommeil, temps
            d'écran (les trois premières applications au survol). Deux fois la
            même chose sur une page, c'est une de trop ; on garde celle qui est
            à côté de ce qu'on a vécu. La synchronisation, elle, continue en
            fond (voir renderMoi) pour que ces mesures restent fraîches, et le
            branchement vit dans Réglages. */''}
    </div>`;
  const form = $('#cnForm'); if (form) form.dataset.jour = date;
  wireMirror();
}

/**
 * Le calendrier du mois. Le point du Miroir n'etait pas evident : on y navigue
 * dans son passe, un jour a la fois, mais rien ne le montrait -- deux fleches
 * et un titre. Une grille de mois rend le deplacement visible et donne le
 * contexte immediat : ou tombe ce jour dans la semaine, ce qu'il y avait autour,
 * quelles journees portent du texte.
 *
 * Les journees non notees restent affichees, en creux. Dans un journal, un trou
 * est une information -- pas une case a masquer.
 */
const JOURS_COURT = ['L', 'M', 'M', 'J', 'V', 'S', 'D'];

/**
 * Le repère de la journée ouverte, s'il y en a un.
 *
 * Il y en avait deux sortes. Ce qui est POSE CE JOUR-LA, et le dernier repere
 * AVANT -- « voila ou tu en etais ». Le second partait d'une bonne idee et
 * donnait, sur une journee ordinaire, un encart permanent titre « Reperes »
 * pour annoncer quelque chose d'il y a onze mois. Un bloc qui ne se tait jamais
 * finit par ne plus rien dire, et il occupait la place au-dessus de la note.
 *
 * Le bloc ne parle donc plus que quand ce jour-la porte vraiment un repere.
 * Pour retrouver le precedent, il y a la frise, dont c'est le metier.
 */
/*
 * DE COMBIEN LA JOURNEE A BOUGE.
 *
 * Le compagnon releve, pendant la conversation, ou quelqu'un SEMBLE etre quand
 * le ton bascule. Ce n'est pas une note et ca ne doit pas pouvoir se lire comme
 * une : on n'affiche donc jamais la moyenne de ces releves -- une moyenne
 * ressemblerait a une note, se lirait comme une note, et finirait comparee a la
 * vraie, alors qu'elles ne mesurent pas la meme chose et n'ont pas ete posees
 * par le meme juge.
 *
 * On affiche l'ECART. « De 3 a 8 dans la meme soiree » ne prononce aucun
 * verdict sur la soiree : c'est un fait sur son amplitude, verifiable, et c'est
 * exactement ce qu'on cherche quand on se demande si une journee a tenu.
 *
 * CONTOURE, JAMAIS REMPLI. « Ce qui est rempli est mesure, ce qui est contoure
 * est declare » : ces bornes sont dites par le compagnon, la note de la journee
 * est mesuree par la personne. Les deux ne peuvent pas se confondre a l'oeil.
 */
/* ==================== LA JOURNÉE, HEURE PAR HEURE ====================

   On ouvrait une journée et on y trouvait sa note, son texte, et rien de ce qui
   s'était PASSÉ dedans. Or une journée notée 8 peut contenir « juste envie de
   mourir » écrit le soir : c'est la bascule qui la raconte, pas le niveau moyen.

   Trois colonnes, et chacune répond à une question différente :
     — CE QUI S'EST DIT : l'heure, et la phrase de ce moment-là. Sa phrase,
       choisie, jamais réécrite — une paraphrase de ce qu'on a écrit un mauvais
       soir n'a aucune raison d'être plus juste que la phrase.
     — CE QUI A BOUGÉ : la volatilité, et de quoi on a parlé.
     — CE QUE TU AS ÉCRIT : la note du soir, telle quelle.
   ==================================================================== */

/**
 * LA MARQUE D'UN MOMENT : DE QUOI IL PARLE, ET S'IL EST À SURVEILLER.
 *
 * C'ÉTAIT UN ROND BLEU, ET IL NE DISAIT RIEN. Il portait la teinte de la scène
 * et l'opacité de sa force — sauf que `readMood` est taillé pour choisir un
 * décor sur une journée entière, pas pour lire vingt mots : sur soixante-dix
 * journées de banc, les 225 moments sortaient TOUS en `drift` force 0. Le même
 * rond, à la même couleur, à la même opacité, sur chaque ligne. Une marque
 * constante n'est pas une information, c'est du décor — et elle occupait la
 * seule place où l'on pouvait dire de quoi ce moment-là parlait.
 *
 * À sa place, les icônes des SUJETS — les mêmes que devant les blocs de droite
 * et que sur la frise, pour que la même chose ne se dise pas de deux façons —
 * et, quand la veille a marqué ce moment-là, le signe d'alerte du ruban des
 * mois. Le même dessin au même sens : une journée à surveiller sur le ruban, un
 * moment à surveiller sur la ligne.
 *
 * L'HUMEUR NE DISPARAÎT PAS : elle est dans la barre de droite, qui la porte
 * déjà sur l'échelle de la personne, contour pour une lecture, plein pour un
 * relevé. Le rond, lui, la répétait sans jamais la dire.
 */
const marqueMoment = m => {
  const sujets = (m.themes ?? [])
    .map(t => `<span class="jmico" data-tip="${esc(NOMS[t] ?? t)}">${icone(t, 14)}</span>`).join('');
  /* Le signe passe APRÈS les sujets, donc contre la phrase : c'est cette
     phrase-là qu'il concerne, pas la ligne en général. */
  const v = m.veille?.niveau
    ? `<span class="jmalerte ${esc(m.veille.niveau)}" data-tip="${esc(ditVeille(m.veille))}">${alerteGlyph(12)}</span>`
    : '';
  return `<span class="jmarque">${sujets}${v}</span>`;
};

/* Ce que le signe d'un moment annonce, par GENRE et pas par couleur — la même
   règle que le bandeau du jour : « le suicide a été évoqué » et « un objet
   dangereux était à portée » sont deux jaunes, et ce ne sont pas le même
   moment. */
/* `VEILLE_DIT` a été écrit pour le bandeau d'une JOURNÉE : quatre de ses phrases
   finissent par « ce jour-là ». Posées telles quelles sur une ligne de 08:10,
   elles racontent la journée devant une phrase — et c'est justement ce qu'on ne
   veut plus, puisque la marge dit maintenant CE passage-là. Seules ces quatre-là
   changent ; les autres ne situent rien et servent aux deux. */
const VEILLE_DIT_ICI = {
  ...VEILLE_DIT,
  blessure:  'une blessure est écrite ici',
  envie_mal: 'l’envie de se faire du mal est écrite ici',
  substance: 'un excès d’alcool ou une prise de substance est écrite ici',
  surdose:   'une surdose est écrite ici'
};
const ditVeille = v => {
  const quoi = [...new Set((v.genres ?? []).map(g => VEILLE_DIT_ICI[g]).filter(Boolean))];
  return `À surveiller — ${quoi.length ? quoi.join(' · ')
    : v.niveau === 'rouge' ? VEILLE_DIT_ICI.blessure : VEILLE_DIT_ICI.suicide}`;
};

/** Un moment : son heure, sa marque, sa phrase. Cliquer désigne son passage. */
/**
 * L'ESTIMATION D'UN MOMENT — ET CE QUI LA DISTINGUE D'UNE NOTE.
 *
 * Le produit ne note personne à sa place. Une estimation lue dans des mots
 * n'est donc pas affichée comme une note : elle porte un « ≈ », elle est en
 * trait et non pleine, et le survol dit d'où elle vient. Un relevé posé à la
 * main, lui, est une MESURE — il s'affiche plein, sans tilde, et il l'emporte
 * sur la déduction. « Ce qui est rempli est mesuré, ce qui est contouré est
 * déclaré » : la règle du produit tient jusqu'ici.
 *
 * Rien du tout quand le lexique n'a rien à dire. Afficher la référence « par
 * défaut » sur la moitié des moments ferait passer un chiffre constant pour
 * une lecture, ce qui est pire que le silence.
 */
function estimeMarkup(e) {
  if (!e) return '';
  const mesure = e.dApres === 'releve';
  /*
   * UNE COULEUR, PAS UN CHIFFRE.
   *
   * « ≈8,5 » sur une phrase du soir est un verdict déguisé en mesure : c'est
   * une estimation lue dans des mots, et l'écrire à la décimale près lui donne
   * une précision qu'elle n'a pas. Pire, ça se lit comme une note — celle que
   * ce produit ne pose jamais à la place de la personne.
   *
   * Reste ce que l'estimation SAIT vraiment : une position sur une échelle,
   * du rouge au vert. On la voit d'un coup d'œil, elle se compare d'une ligne
   * à l'autre, et personne ne peut la citer comme un chiffre.
   *
   * La règle du produit tient : ce qui est RELEVÉ à la main est plein, ce qui
   * est LU dans les mots est un contour. Le nombre exact reste au survol, pour
   * qui va le chercher.
   */
  const v = virgule(e.valeur);
  return `<span class="jest ${mesure ? 'mesure' : 'lu'}"
    style="--c:${noteScaleColor(e.valeur)}"
    title="${mesure ? `relevé à la main à ce moment-là — ${v}/10`
                    : e.dApres === 'modele' ? `estimé par le compagnon, pas par toi — environ ${v}/10`
                    : `estimation lue dans tes mots, personne ne l’a posée — environ ${v}/10`}"
    aria-label="${mesure ? 'relevé' : 'estimation'} ${v} sur 10"></span>`;
}

/**
 * CLIQUER UN MOMENT MONTRE SON PASSAGE, À DROITE.
 *
 * Les deux colonnes racontent la même journée par deux bouts : à gauche ce
 * qu'on a ressenti, heure par heure ; à droite ce qu'on a écrit. Elles se
 * lisaient côte à côte sans jamais se répondre — pour retrouver la phrase
 * derrière une ligne de cinq heures du matin, il fallait relire tout le pavé
 * de droite en cherchant l'endroit.
 *
 * Le lien se fait par les MESSAGES, pas par l'heure affichée : un moment et un
 * passage sont exactement les mêmes messages. Rapprocher par l'heure marcherait
 * presque, et « presque » veut dire qu'un jour ça désignerait le mauvais
 * passage sans que rien ne le dise.
 *
 * C'est une désignation, pas une sélection : re-cliquer éteint, cliquer
 * ailleurs éteint. Rien n'est enregistré, rien ne change de place.
 */
/**
 * ALLUMER UN MESSAGE PRÉCIS dans la journée qu'on vient d'ouvrir, et l'amener
 * sous les yeux. C'est ce qui fait qu'un résultat de recherche mène VRAIMENT à
 * sa phrase, au lieu de mener au jour où elle est quelque part.
 */
function allumerMessage(id) {
  for (const el of document.querySelectorAll('.vise, .autour')) el.classList.remove('vise', 'autour');
  const cle = String(id);
  // `data-ids` est une liste séparée par des virgules : `~=` ne la lit pas
  // (il attend des espaces), alors on la coupe nous-mêmes.
  const cible = document.querySelector(`.jsphr[data-id="${CSS.escape(cle)}"]`)
             ?? [...document.querySelectorAll('.jmoment[data-ids]')]
                  .find(el => (el.dataset.ids ?? '').split(',').includes(cle));
  if (!cible) return false;
  cible.classList.add('vise');
  cible.scrollIntoView({
    behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth',
    block: 'center'
  });
  return true;
}

function montrerLePassage(moment) {
  const dejaLa = moment?.classList.contains('vise');
  for (const el of document.querySelectorAll('.jmoment.vise, .jsujet.vise, .jsphr.vise, .dayText.vise, .jsphr.autour'))
    el.classList.remove('vise', 'autour');
  // Une ligne de messages rangés n'a rien à montrer à droite : cliquer éteint.
  if (!moment || dejaLa || moment.dataset.range) return;

  const ids = new Set((moment.dataset.ids ?? '').split(',').filter(Boolean));
  if (!ids.size) return;
  moment.classList.add('vise');

  /*
   * LA PHRASE, PAS LE PAVÉ. Un moment désigne des messages précis ; on allume le
   * MORCEAU de texte qui vient de ces messages (`.jsphr[data-id]`), pas tout le
   * bloc. Sans morceaux (texte importé d'un seul tenant), on retombe sur le bloc
   * entier — mieux vaut le pavé que rien.
   *
   * ET LA PHRASE DE LA LIGNE, PAS LES VINGT-CINQ MINUTES AUTOUR D'ELLE.
   *
   * Découper les blocs message par message n'avait rien changé à l'écran, parce
   * que la granularité qui manquait n'était pas dans le bloc : elle est dans le
   * MOMENT. Un moment tient tant qu'il ne s'est pas écoulé vingt-cinq minutes —
   * c'est-à-dire, un soir, toute la conversation. Cliquer « 21:06 · je me sens
   * vide » allumait donc les cinq messages du soir, soit la colonne de droite en
   * entier, alors qu'on venait de cliquer UNE ligne qui montre UNE phrase.
   *
   * Les messages de la phrase AFFICHÉE (`data-coeur`) sont désignés ; les autres
   * messages du même moment restent visibles en retrait, pour qu'on voie jusqu'où
   * il va sans que tout se vaille. Sans `data-coeur`, on retombe sur tout le
   * moment : le comportement d'avant, jamais pire.
   */
  const coeurs = new Set((moment.dataset.coeur ?? '').split(',').filter(Boolean));
  const morceaux = [...document.querySelectorAll('.jsphr[data-id]')]
    .filter(el => ids.has(el.dataset.id));
  const designes = coeurs.size ? morceaux.filter(el => coeurs.has(el.dataset.id)) : [];
  const vus = designes.length ? designes : morceaux;
  for (const el of morceaux) el.classList.add(vus.includes(el) ? 'vise' : 'autour');
  if (!vus.length) {
    for (const s of document.querySelectorAll('.jsujet[data-ids]')) {
      if ((s.dataset.ids ?? '').split(',').some(x => ids.has(x))) { s.classList.add('vise'); vus.push(s); }
    }
  }
  /*
   * Une journée d'un seul tenant n'a pas de passages découpés : il n'y a qu'un
   * pavé, et le désigner en entier ne montre rien. On ne fait alors rien plutôt
   * que d'allumer tout l'écran.
   */
  if (!vus.length) return;
  // On amène le premier sous les yeux, sans brutalité : le texte peut être long
  // et le passage visé se trouver hors de la fenêtre.
  const doux = !matchMedia('(prefers-reduced-motion: reduce)').matches;
  vus[0].scrollIntoView({ block: 'nearest', behavior: doux ? 'smooth' : 'auto' });
}

function momentMarkup(m) {
  /* Le `title` revient, mais SEULEMENT quand `m.sens` existe. Il valait
     « Neutre » sur 82 % des lignes — une infobulle qui ment par constance — et
     c'est pour ça qu'il avait été retiré ; sauf que sur les 18 % restants il
     portait la seule phrase qui disait l'ambiance de ce passage-là (« le vide —
     un puits sans fond »). `m.sens` est nul dès que la force est nulle : le
     tester suffit à garder l'un sans l'autre. */
  return `<li class="jmoment${m.veille?.niveau ? ` aveille ${esc(m.veille.niveau)}` : ''}"
      data-moment="${esc(m.ts)}" ${m.sens ? `title="${esc(m.sens)}"` : ''}
      ${/* Des messages rangés au carnet n'ont pas de passage à droite : la ligne
            garde ses identifiants (une recherche la retrouve), mais ne se
            présente pas comme un bouton qui montrerait un passage. */''}
      ${m.ids?.length && m.rangeSeul ? `data-ids="${esc(m.ids.join(','))}" data-range="1"` : ''}
      ${m.ids?.length && !m.rangeSeul ? `data-ids="${esc(m.ids.join(','))}" tabindex="0" role="button"
      ${/* Les messages de la phrase que CETTE ligne montre : c'est elle que le
            clic désigne à droite, pas les vingt-cinq minutes autour d'elle. */''}
      ${m.coeurIds?.length ? `data-coeur="${esc(m.coeurIds.join(','))}"` : ''}
      aria-label="Montrer ce passage dans ce que tu as écrit"` : ''}>
    <span class="jheure mono">${esc(m.heure)}</span>
    ${marqueMoment(m)}
    ${/* Un moment fait seulement de messages rangés au carnet n'a pas de phrase
          à lui : on le dit, sans rien nommer, plutôt qu'une ligne vide. */''}
    <span class="jcoeur${m.rangeSeul ? ' faible' : ''}">${m.rangeSeul ? 'un message rangé au carnet' : esc(m.coeur)}</span>
    ${estimeMarkup(m.estime)}
  </li>`;
}

/** De quoi on a parlé, en icônes — les mêmes que sur la frise. */
/* ==================================================================
   CE QU'UNE MACHINE A MESURE CE JOUR-LA.

   Une journée notée 4 avec quatre heures de sommeil derrière n'est pas la même
   journée qu'une journée notée 4 après huit heures. C'est exactement ce dont
   personne ne se souvient en relisant — et c'est ce que le journal seul ne
   pourra jamais dire.
   ================================================================== */

/** `sommeil_h` a été normalisé à l'entrée ; on lui rend ses espaces pour le lire. */
const nomMesure = cle => String(cle ?? '').replace(/_/g, ' ');

const valMesure = m => m.valeur == null
  ? (m.texte ?? '—')
  : new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 2 }).format(m.valeur);

/* Une espace insécable fine avant l'unité : « 8,2 h », pas « 8,2h ». Collée,
   l'unité se lit comme une décimale de plus. Insécable, parce qu'un retour à la
   ligne entre le nombre et son unité les sépare définitivement. */
const uniteDe = m => m.unite ? `\u202f${esc(m.unite)}` : '';

/**
 * LA PHRASE D'UN LIEN — ET LE MOT QU'ELLE N'EMPLOIE JAMAIS.
 *
 * Un lien entre le sommeil et l'humeur ne dit pas lequel des deux mène : dormir
 * peu peut abîmer la journée, une journée qui s'annonce mal peut aussi tenir
 * éveillé la nuit d'avant. On dit donc « vont avec », jamais « à cause de ».
 *
 * Et on donne l'écart EN POINTS, pas le coefficient : « r = 0,42 » ne veut rien
 * dire pour personne, alors que « 1,8 point plus bas » se vérifie contre son
 * propre souvenir — ce qu'on veut justement que la personne fasse.
 */
function phraseLien(l) {
  if (!l?.moitie) return '';
  const e = Math.abs(l.moitie.ecart);
  if (e < 0.3) return '';
  const quand = l.decalage === 1 ? 'le lendemain sont notées' : 'sont notées';
  // Le seuil passe par le MÊME formateur que les valeurs juste au-dessus :
  // « au-dessus de 6.2 » à côté de « 8,2 h » donne deux conventions décimales
  // dans trois centimètres, et l'œil bute avant de comprendre pourquoi.
  return `Les journées au-dessus de ${valMesure({ valeur: l.moitie.seuil })}${uniteDe(l)} ${quand}
    <b>${virgule(e.toFixed(1))} point${e >= 2 ? 's' : ''}
    ${l.moitie.ecart > 0 ? 'plus haut' : 'plus bas'}</b> — sur ${l.n} journées.`;
}

/**
 * CE QUI A ÉTÉ MESURÉ — ET CE QUI SE REPLIE.
 *
 * Sur un traqueur qui compte par titre de fenêtre, cette colonne affichait
 * quarante lignes de `titres discord #meme-review`. Chacune vraie, aucune
 * cherchée : ce sont les rouages qui produisent la nuit et l'archétype, dits en
 * deux lignes juste en dessous. Le panneau les repliait déjà de son côté ; la
 * colonne du milieu de la journée, elle, les gardait tous ouverts, et redevenait
 * le mur qu'on venait d'enlever ailleurs.
 *
 * Ils ne disparaissent pas — une donnée arrivée a le droit d'être vue, et la
 * cacher sans le dire ferait croire qu'elle n'est pas arrivée. Ils se replient,
 * ce qui n'est pas la même chose. Reste ouvert ce qui se mesure sur un CORPS —
 * sommeil, poids, pas, cœur — et tout ce qui va avec les journées notées : un
 * rouage qui bouge avec la personne n'est plus un rouage, c'est une trouvaille.
 */
/**
 * LE POSTE, EN LÉGER : d'abord le lever, puis le coucher, le sommeil, l'écran.
 *
 * L'heure porte une ICÔNE, pas le mot « dit » : soleil au lever, lune au coucher.
 * Sa source se lit au survol, et une ESTIMATION se distingue à l'œil — préfixée
 * d'un « ≈ » et grisée — d'une heure dite ou mesurée : on ne fait jamais passer
 * une déduction pour une mesure. Le temps d'écran est fendu application / web ;
 * survoler l'un montre ses trois premiers.
 */
/**
 * CE QUI A ÉTÉ MESURÉ — VERSION MINIMALISTE.
 *
 * Rien de plus que : le lever ; le sommeil (couché → levé → durée) UNIQUEMENT
 * s'il a eu lieu ; l'état de la synchro ; le temps d'écran, appli et web, avec
 * les cinq plus regardés de chaque. Pas de « source », pas de repli de mesures,
 * pas d'inconnu affiché en « — » : ce qu'on n'a pas, on ne le dit pas.
 */
/*
 * À QUELLE FAMILLE APPARTIENT UNE APPLICATION.
 *
 * Un petit signe devant chaque nom : est-ce qu'on était avec des gens (social),
 * en train de jouer (jeu), en train de faire (outil) — ou est-ce qu'on ne sait
 * pas (inconnu). On ne devine que ce qu'on reconnaît ; le reste reste « inconnu »
 * plutôt que de se faire passer pour rangé. Les jeux Steam qu'on ne connaît pas
 * par leur nom tombent dans « inconnu » : c'est honnête, et l'application locale
 * saura les nommer mieux avec le temps.
 */
const ICO_CAT = { social: 'gens', jeu: 'jeu', video: 'video', outil: 'code', inconnu: 'point' };
const NOM_CAT = { social: 'social', jeu: 'jeu', video: 'vidéo', outil: 'outil', inconnu: 'inconnu' };
/*
 * LES SITES MANQUAIENT, ET C'ÉTAIT LE PLUS GROS SEGMENT QUI EN PÂTISSAIT.
 *
 * Ces listes ne contenaient que des exécutables : sur la barre de répartition,
 * YouTube — vingt-huit pour cent de la journée — sortait en gris « inconnu »,
 * juste à côté de « claude » et « machitool » proprement colorés. La couleur
 * doit renseigner sur ce qui pèse, pas seulement sur ce qui se lance depuis le
 * bureau.
 *
 * Et « vidéo » devient une famille à part entière. Elle était rangée sous
 * « outil » (VLC) ou nulle part (YouTube, Netflix) — or trois heures de vidéo
 * ne se lisent pas comme trois heures d'éditeur de code, et c'est précisément
 * la distinction qu'on vient chercher.
 */
const CAT_APPS = {
  social: ['discord', 'slack', 'messenger', 'whatsapp', 'telegram', 'teams', 'signal',
           'instagram', 'twitter', 'x.com', 'facebook', 'snapchat', 'reddit', 'tiktok',
           'skype', 'zoom', 'mastodon', 'bluesky'],
  jeu:    ['steam', 'bodycam', 'epicgames', 'riotclient', 'league', 'valorant', 'minecraft',
           'csgo', 'cs2', 'dota', 'osu', 'battle.net', 'origin', 'gog', 'game', 'itch.io'],
  video:  ['youtube', 'netflix', 'twitch', 'vimeo', 'dailymotion', 'disney', 'prime video',
           'arte', 'crunchyroll', 'vlc', 'mpc', 'plex'],
  outil:  ['code', 'devenv', 'pycharm', 'sublime', 'terminal', 'powershell', 'cmd', 'wt',
           'explorer', 'obs', 'photoshop', 'premiere', 'blender', 'machitool', 'claude',
           'chatgpt', 'github', 'stackoverflow', 'notion', 'excel', 'word', 'figma',
           'lightshot', 'fl64', 'fl studio', 'davinci', 'ableton']
};
function categorieApp(nom) {
  const n = String(nom || '').toLowerCase();
  for (const [cat, liste] of Object.entries(CAT_APPS))
    if (liste.some(x => n.includes(x))) return cat;
  return 'inconnu';
}

function posteMarkup(p, synchro) {
  p = p || {};
  const heure = h => `<span class="mono">${esc(h)}</span>`;

  /*
   * LE NUMÉRO DU JOUR, ET SEULEMENT QUAND IL EN FAUT UN.
   *
   * « levé 15:51, couché 10:33 » se lit comme une absurdité tant qu'on ne dit
   * pas que le 10:33 est celui du lendemain. Chez quelqu'un qui vit la nuit,
   * les deux bouts d'une même journée vécue tombent presque toujours sur deux
   * dates différentes, et il fallait refaire le calcul de tête à chaque fois —
   * y compris pour savoir si le site s'était trompé.
   *
   * On ne le montre QUE quand les deux bornes changent de jour. Le poser à
   * chaque fois ajouterait deux nombres à lire sur toutes les journées
   * ordinaires, pour ne rien apprendre : un numéro qui est toujours là cesse
   * d'être un signe. Et quand il apparaît, il apparaît sur les DEUX — sinon il
   * faut deviner laquelle des deux heures il corrige.
   *
   * Le jour vient du serveur (`posteDuJour`), où la règle « a-t-on passé
   * minuit » est déjà écrite. La refaire ici ferait un juge de plus.
   */
  const numJour = d => String(d || '').slice(8, 10).replace(/^0/, '');
  const deuxJours = p.lever?.jour && p.coucher?.jour && p.lever.jour !== p.coucher.jour;
  const marque = d => deuxJours && d
    ? `<span class="jpjour" title="${esc(d)}">${numJour(d)}</span>` : '';

  // Le lever, si on le connaît.
  const lever = p.lever?.heure
    ? `<span class="jpost" title="levé${p.lever.jour ? ` le ${p.lever.jour}` : ''}">${
        ico('soleil', 13)}${heure(p.lever.heure)}${marque(p.lever.jour)}</span>`
    : '';

  /*
   * LE SOLEIL ET LA LUNE SONT LES DEUX BOUTS DE LA MÊME JOURNÉE VÉCUE.
   *
   * La lune montrait `dormi_de` : l'heure à laquelle on s'était endormi AVANT
   * cette journée — le coucher de la veille. À côté d'un lever de 15:34
   * s'affichait donc « couché 23:59 », deux bornes prises dans deux journées
   * différentes, présentées comme une paire. On lisait « je me suis couché à
   * 23:59 et levé à 15:34 », ce qui n'est arrivé ni l'un ni l'autre.
   *
   * La lune, c'est le coucher qui FERME la journée ouverte par ce lever —
   * 03:18 s'il faut passer minuit pour l'atteindre. Tant qu'on ne s'est pas
   * recouché, il n'y en a pas, et l'absence est une réponse juste : une
   * journée en cours n'a pas encore de fin.
   */
  const aDormi = p.sommeil_h != null;
  const heureCoucher = p.coucher?.heure || null;
  const sommeil = heureCoucher
    ? `<span class="jpost" title="couché — la fin de cette journée${
        p.coucher?.jour ? `, le ${p.coucher.jour}` : ''}">${
        ico('lune', 13)}${heure(heureCoucher)}${marque(p.coucher?.jour)}</span>`
    : '';
  // LA DUREE SUR SA PROPRE LIGNE, et elle parle de la nuit qui a OUVERT la
  // journée : c'est ce qu'on cherche le matin — combien de temps j'ai dormi.
  /*
   * LE SOMMEIL PASSE DEVANT, ET IL EST GROS.
   *
   * Il était une pastille parmi les autres, de la taille du lever et du
   * temps d'écran. Or c'est la mesure qu'on vient chercher : quelqu'un qui
   * dort beaucoup le sait, et veut voir le chiffre, pas le déduire de deux
   * heures affichées côte à côte.
   *
   * ET SA MÉDIANE À LUI, JAMAIS UNE NORME. « 10,2 h » ne dit rien tout seul —
   * long pour quelqu'un, ordinaire pour un autre. Le repère est SA série, la
   * même convention qu'ailleurs dans ce produit. On ne qualifie pas : ni
   * « trop », ni « pas assez ». Le chiffre, son habitude, et la lecture lui
   * appartient — une étiquette posée par un écran sur le sommeil de quelqu'un
   * est exactement ce que ce produit refuse de faire.
   */
  const ecartSommeil = p.sommeil_cote && p.sommeil_mediane != null
    ? `<span class="jpdcote ${p.sommeil_cote}">${
        p.sommeil_cote === 'pile' ? '=' : p.sommeil_cote === 'haut' ? '↑' : '↓'}
        <span class="faint">${p.sommeil_cote === 'pile' ? 'ta médiane'
          : `${p.sommeil_cote === 'haut' ? 'au-dessus de' : 'sous'} ${virgule(p.sommeil_mediane)} h`}</span></span>`
    : '';
  const dormi = aDormi
    ? `<div class="jpdormi"><span class="jpdgros" title="${esc(p.dormi_de
        ? `temps de sommeil — la nuit avant ce lever, endormi vers ${p.dormi_de}${
            p.dormi_de_jour ? ` le ${p.dormi_de_jour}` : ''}`
        : 'temps de sommeil — la nuit avant ce lever')}">${
        ico('lit', 15)}<b>${virgule(p.sommeil_h)}</b><i>h de sommeil</i></span>${ecartSommeil}</div>`
    : '';

  /*
   * LE TEMPS D'ÉCRAN EST UNE RÉPARTITION, PAS DEUX LISTES.
   *
   * On lisait « 142 min appli » puis cinq lignes, « 249 min web » puis cinq
   * autres — dix nombres à additionner de tête pour savoir où était passée la
   * journée. Or la question n'est jamais « combien de minutes claude » : c'est
   * « sur quoi est passée ma journée », et une part se lit sans compter.
   *
   * UNE SEULE BARRE, sur TOUT le temps mesuré — applications et sites mêlés,
   * parce que la frontière entre les deux n'intéresse personne : YouTube dans
   * un navigateur et VLC en local sont la même heure de vidéo. Chaque segment
   * est large comme sa part, et coloré par sa FAMILLE (social, jeu, outil,
   * inconnu) : la couleur donne la forme de la journée d'un coup d'œil, le
   * survol donne le nom, les minutes et la part.
   *
   * CE QUI N'EST PAS DANS LES PREMIERS N'EST PAS PERDU : le reste occupe son
   * propre segment, gris, à sa vraie largeur. Sans lui, une barre pleine à 60 %
   * de la journée se lirait comme la journée entière.
   */
  /* Quatre familles, quatre TEINTES FRANCHEMENT distinctes. Avec l'accent vert
     du produit pour « social » et un vert d'eau pour « outil », la barre sortait
     en quatre verts : lisible en pourcentages, illisible en un coup d'œil —
     c'est-à-dire ratée, puisque le coup d'œil est tout ce qu'on lui demande. */
  const TEINTE_CAT = { social: '#b79cf5', jeu: '#e0913f', video: '#e05a68',
                       outil: '#3d8bd4', inconnu: '#6b7280' };
  /* Les thèmes, eux, ne sont pas des familles : une roue à part, assez large
     pour qu'aucune ne se confonde avec une voisine. */
  /* Dix-neuf sujets, dix-neuf teintes assez écartées pour qu'aucune ne se
     confonde avec sa voisine dans la barre. Une couleur manquante n'était pas
     neutre : elle renvoyait au gris « inconnu », et « guerre » — le plus gros
     segment — sortait de la même couleur que ce qui n'est pas classé. */
  const TEINTE_THEME = {
    guerre: '#8d5a4a', politique: '#c9b03e', influenceurs: '#d46fb0', urbex: '#8a9a5b',
    rp: '#9b6fd4', jeu: '#e0913f', creation: '#e05a68', musique: '#43c1b0',
    science: '#3d8bd4', sante: '#66c2a5', sport: '#5c8a6a', cuisine: '#d98b5f',
    humour: '#e8c547', voyage: '#4fa3c7', adulte: '#7a5c8d', actu: '#b0a58a',
    achat: '#7f8fa6', argent: '#6b9e78', dev: '#5b7fd4'
  };
  /*
   * LES LIEUX N'ONT PAS DE TEINTE, ET C'EST VOLONTAIRE.
   *
   * Leur donner une couleur de la palette des sujets les ferait lire comme des
   * sujets — c'est-à-dire exactement le contraire de ce qu'ils disent. Ils
   * partagent tous le même gris hachuré : « on sait où, pas de quoi ».
   *
   * Ici, seulement de quoi les écrire en français. Les mots viennent de Machi
   * Tool sans accents (ils voyagent dans un digest), et « reseau » affiché tel
   * quel dans une légende a l'air d'une erreur.
   */
  const NOM_LIEU = {
    video: 'vidéo', reseau: 'réseau social', forum: 'forum', recherche: 'recherche',
    boutique: 'boutique', encyclo: 'encyclopédie', messagerie: 'messagerie',
    courrier: 'courrier', accueil: 'page d’accueil'
  };
  const repartition = () => {
    const total = (p.ecran?.app_min ?? 0) + (p.ecran?.web_min ?? 0);
    if (!total) return '';
    const parts = [...(p.ecran?.top_app ?? []), ...(p.ecran?.top_web ?? [])]
      .filter(x => x?.min > 0).sort((a, b) => b.min - a.min);
    const nommes = parts.reduce((n, x) => n + x.min, 0);
    const reste = Math.max(0, total - nommes);
    const tous = reste >= 1 ? [...parts, { nom: 'le reste', min: reste, reste: true }] : parts;
    const pct = m => (100 * m / total);
    const seg = x => {
      const c = x.reste ? 'var(--line)' : TEINTE_CAT[categorieApp(x.nom)];
      const part = Math.round(pct(x.min));
      return `<span class="jrseg" style="width:${pct(x.min).toFixed(2)}%;background:${c}"
        data-tip="${esc(`${x.nom} · ${x.min} min · ${part} %`)}"></span>`;
    };
    // La légende ne reprend que ce qui se voit : sous 4 %, un segment est un
    // trait, et le nommer dans la liste ferait chercher à l'œil quelque chose
    // d'invisible.
    const lisibles = tous.filter(x => pct(x.min) >= 4).slice(0, 6);
    /*
     * LE NOM DE L'ONGLET EN PREMIER, LE SITE EN DESSOUS.
     *
     * La ligne disait « youtube · 34 % » : l'endroit, jamais la page. Personne
     * ne se demande combien de temps il a passé « sur youtube » — la question
     * est ce qu'il y regardait, et le titre le dit.
     *
     * Le site reste, en petit, parce que c'est lui qui a servi à compter : le
     * titre montré est le PLUS LONG de la ligne, pas le seul, et le faire
     * passer pour le tout serait faux. La ligne s'ouvre donc sur la liste
     * entière, comme celle des sujets juste en dessous — même geste, même
     * grammaire. Sans titres collectés, la ligne reste le site seul : on ne
     * fait pas semblant d'avoir une donnée qu'on n'a pas.
     */
    const ligneLeg = x => {
      const teinte = x.reste ? 'var(--line)' : TEINTE_CAT[categorieApp(x.nom)];
      const part = `<span class="mono faint">${Math.round(pct(x.min))} %</span>`;
      const puce = `<i style="background:${teinte}"></i>`;
      if (!x.titres?.length) {
        return `<li>${puce}<span class="jrnom">${esc(x.nom)}</span>${part}</li>`;
      }
      const tete = x.titres[0];
      /* Le site passe SOUS le pli, pas à côté du titre : la colonne fait vingt
         caractères de large, et un titre plus une part plus un badge la
         débordaient — le badge sortait du cadre. Il reste la première chose
         qu'on lit en ouvrant, parce que c'est lui qui a servi à compter. */
      return `<li class="jrouvre"><details>
        <summary>${puce}<span class="jrnom" title="${esc(`${tete.titre} — sur ${x.nom}`)}">${
          esc(tete.titre)}</span>${part}</summary>
        <div class="jrou">sur ${esc(x.nom)}</div>
        <ol class="jrtitres">${x.titres.map(t => `<li>
          <span class="jrt">${esc(t.titre)}</span><span class="mono faint">${t.min} min</span>
        </li>`).join('')}</ol>
      </details></li>`;
    };
    return `<div class="jrepart">
      <div class="jrbarre" role="img" aria-label="${esc(`répartition de ${total} minutes d’écran`)}">${tous.map(seg).join('')}</div>
      <div class="jrpied">
        <span class="jpetete">${ico('oeil', 12)}${heure(total + ' min')} <span class="faint">d’écran</span></span>
        <ul class="jrleg">${lisibles.map(ligneLeg).join('')}</ul>
      </div>
    </div>`;
  };
  /*
   * ET LA MÊME BARRE POUR LES SUJETS, quand Machi Tool les a classés.
   *
   * Elle répond à l'autre question : pas « sur quel site », mais « de quoi ça
   * parlait ». Deux barres l'une sous l'autre, même grammaire — la largeur est
   * la part, le survol donne les minutes. Ce qui n'a pas été classé n'apparaît
   * pas : la barre des thèmes est plus courte que celle de l'écran, et ce vide
   * est honnête. On le dit en toutes lettres plutôt que d'étirer les segments
   * jusqu'au bord.
   */
  const barreThemes = () => {
    const th = p.ecran?.themes ?? [];
    /*
     * ET OÙ C'ÉTAIT, QUAND LE TITRE NE DIT PAS DE QUOI IL PARLE.
     *
     * « 95 % que rien ne classe », disait la ligne du bas. En relisant les
     * onglets derrière ce chiffre, il n'y manquait pas des mots-clés : la
     * moitié n'avaient aucun sujet à trouver. « youtube », « x », « google »
     * sont des pages d'accueil. On sait OÙ c'était, pas de quoi ça parlait.
     *
     * CES MINUTES-LÀ NE SONT PAS DES SUJETS, ET LA BARRE NE DOIT PAS LES
     * MONTRER COMME TELS. Elles ne prennent donc pas de couleur de sujet :
     * segments hachurés, en gris, à la suite — et dans la légende, sous une
     * ligne qui dit ce qu'on en sait exactement. Rangées parmi les sujets,
     * elles rafleraient la barre en racontant qu'on sait ce qui a été regardé.
     *
     * LA BARRE S'AFFICHE MÊME SANS UN SEUL SUJET, et c'est le cas fréquent :
     * sur les onze onglets relevés, neuf n'avaient pas de sujet. Exiger un
     * thème pour montrer les lieux aurait laissé l'écran aussi vide qu'avant.
     */
    const lx = p.ecran?.lieux ?? [];
    /*
     * ET LE DERNIER PALIER : LE SITE, ET RIEN DE PLUS.
     *
     * Trois degrés de ce qu'on sait, du plus au moins : de quoi ça parlait,
     * où c'était, et — faute des deux — le nom du site. « irontide », « e621 »,
     * « the registry of trades » n'ont pas de type, mais ils ont un nom, et
     * c'est nous qui l'avons trouvé. Sur une vraie journée ils faisaient 17 %
     * comptés comme « rien ne classe » : un nom trouvé puis jeté est pire
     * qu'un nom qu'on n'a pas.
     *
     * Chaque degré est plus pâle que le précédent, et la légende le DIT — le
     * dégradé seul ne se lit pas pour tout le monde, et surtout il ne dit pas
     * ce qui manque à chaque étage.
     */
    const st = p.ecran?.sites ?? [];
    if (!th.length && !lx.length && !st.length) return '';
    /*
     * ET SUR QUEL TOTAL, ce qui décidait à lui seul du chiffre affiché.
     *
     * Cette barre divisait par l'ÉCRAN ENTIER, applications comprises, alors
     * que ses deux champs sont le NAVIGATEUR SEUL, par décision — une heure
     * passée DANS Blender et une heure de tuto Blender ne sont pas la même
     * heure. Mesuré sur une vraie journée : 58 % de l'écran était FL Studio,
     * Premiere et Discord. Ces 58 % ne pouvaient structurellement jamais être
     * classés par un champ « web », et la ligne du bas les annonçait comme
     * « rien ne classe » — alors qu'ils sont nommés, un par un, dans la barre
     * juste au-dessus. Le plus gros chiffre de l'écran disait « on ne sait
     * rien » d'un temps qu'on connaissait précisément.
     *
     * Le total est donc celui auquel ces minutes appartiennent, et il est
     * ÉCRIT sous la barre : deux barres côte à côte qui ne se comptent pas sur
     * la même chose doivent le dire, sinon la plus courte se lit comme un
     * manque. Les vieilles journées, dont les thèmes mêlent les applications
     * (`themes_sur === 'ecran'`), gardent l'écran entier — c'est bien leur
     * total à elles, et elles n'ont pas de lieux de toute façon.
     */
    const surWeb = p.ecran?.themes_sur !== 'ecran';
    const ecranTotal = (p.ecran?.app_min ?? 0) + (p.ecran?.web_min ?? 0);
    const base = surWeb ? (p.ecran?.web_min ?? 0) : ecranTotal;
    const classe = th.reduce((n, x) => n + x.min, 0);
    const situe = lx.reduce((n, x) => n + x.min, 0);
    const nomme = st.reduce((n, x) => n + x.min, 0);
    if (!base || !(classe + situe + nomme)) return '';
    const pct = m => (100 * m / base);
    const seg = x => `<span class="jrseg" style="width:${pct(x.min).toFixed(2)}%;background:${TEINTE_THEME[x.nom] ?? '#6b7280'}"
        data-tip="${esc(`${x.nom} · ${x.min} min · ${Math.round(pct(x.min))} % de ton écran`)}"></span>`;
    const segLieu = x => `<span class="jrseg jrlieu" style="width:${pct(x.min).toFixed(2)}%"
        data-tip="${esc(`${NOM_LIEU[x.nom] ?? x.nom} · ${x.min} min · on sait où, pas de quoi ça parlait`)}"></span>`;
    const segSite = x => `<span class="jrseg jrsite" style="width:${pct(x.min).toFixed(2)}%"
        data-tip="${esc(`${x.nom} · ${x.min} min · on ne sait que le site`)}"></span>`;
    const reste = base - classe - situe - nomme;
    return `<div class="jrepart jrthemes">
      <div class="jrbarre">${th.map(seg).join('')}${lx.map(segLieu).join('')}${
        st.map(segSite).join('')}</div>
      <div class="jrpied">
        ${/* LE TOTAL, ÉCRIT. La barre du dessus compte l'écran entier, celle-ci
              le navigateur seul : sans ce repère, deux barres de largeurs
              différentes se lisent comme deux parts du même tout. */''}
        <span class="jpetete">${ico('globe', 12)}${heure(base + ' min')} <span class="faint">${
          surWeb ? 'de navigateur' : 'd’écran'}</span></span>
        ${/*
            LA LÉGENDE S'OUVRE SUR CE QUI A ÉTÉ REGARDÉ. Un sujet sans ses titres
            est un verdict : « 40 min de guerre », et débrouille-toi. Avec eux,
            c'est un relevé qu'on peut ouvrir et contester — et il faut pouvoir
            le contester, parce que c'est une table de mots-clés qui a classé,
            pas quelqu'un qui a compris. Un sujet dont Machi Tool n'a pas gardé
            les titres reste une ligne simple : rien à ouvrir, on ne fait pas
            semblant. */''}
        ${/*
            ET DANS UN SUJET, DE QUOI IL S'AGIT. « 40 min de guerre » compte
            pareil une soirée de cartes du front et une nuit de bodycams. Les
            deux premières sous-catégories tiennent sur la ligne du sujet — donc
            visibles sans rien ouvrir, puisque c'est là tout l'intérêt — et le
            détail avec ses minutes attend derrière le même repli que les titres.

            CE QUI N'EST PAS AFFINÉ N'EST PAS EFFACÉ : leur total est toujours
            inférieur au sujet, et la ligne « n min que rien n'affine » le dit.
            Sans elle, deux sous-catégories sur cinq se liraient comme la
            totalité du sujet. */''}
        <ul class="jrleg">${th.filter(x => pct(x.min) >= 4).slice(0, 8).map(x => {
          const sous = x.sous ?? [];
          const apercu = sous.length
            ? `<span class="jrsous">${sous.slice(0, 2).map(o => esc(o.nom)).join(' · ')}${
                sous.length > 2 ? ` +${sous.length - 2}` : ''}</span>` : '';
          const puce = `<i style="background:${TEINTE_THEME[x.nom] ?? '#6b7280'}"></i>
            <span class="jrnom">${esc(x.nom)}</span>${apercu}<span class="mono faint">${Math.round(pct(x.min))} %</span>`;
          if (!x.titres?.length && !sous.length) return `<li>${puce}</li>`;
          const flou = Math.max(0, x.min - sous.reduce((n, o) => n + o.min, 0));
          const detail = sous.length ? `<ul class="jrsousl">${sous.map(o => `<li>
              <span class="jrt">${esc(o.nom)}</span><span class="mono faint">${o.min} min</span>
            </li>`).join('')}${flou >= 1 ? `<li class="jrflou">
              <span class="jrt">rien n’affine</span><span class="mono faint">${flou} min</span>
            </li>` : ''}</ul>` : '';
          return `<li class="jrouvre"><details>
            <summary>${puce}</summary>
            ${detail}
            <ol class="jrtitres">${x.titres.slice(0, 10).map(t => `<li>
              <span class="jrt">${esc(t.titre)}</span><span class="mono faint">${t.min} min</span>
            </li>`).join('')}</ol>
          </details></li>`;
        }).join('')}</ul>
        ${lx.length ? `<ul class="jrleg jrleglieux">
          <li class="jrlieutitre">${Math.round(pct(situe))} % dont on sait seulement l’endroit</li>
          ${lx.slice(0, 6).map(x => `<li><i class="jrlieup"></i>
            <span class="jrnom">${esc(NOM_LIEU[x.nom] ?? x.nom)}</span>
            <span class="mono faint">${x.min} min</span></li>`).join('')}
        </ul>` : ''}
        ${st.length ? `<ul class="jrleg jrleglieux jrlegsites">
          ${/* UNE JOURNÉE RELUE LE DIT. Elle rend des noms de sites, pas des
                catégories : « on ne sait que le site » est déjà la phrase
                juste, mais elle vient d'une déduction faite ici et pas d'une
                mesure faite sur la machine — et c'est une différence qu'on
                n'a pas le droit d'effacer. */''}
          <li class="jrlieutitre">${Math.round(pct(nomme))} % dont on ne sait que le site${
            p.ecran?.sites_deduits ? ' <span class="faint">· relu après coup</span>' : ''}</li>
          ${st.slice(0, 6).map(x => `<li><i class="jrsitep"></i>
            <span class="jrnom">${esc(x.nom)}</span>
            <span class="mono faint">${x.min} min</span></li>`).join('')}
        </ul>` : ''}
        ${reste >= 1 ? `<span class="faint jrreste">${Math.round(pct(reste))} % qui n’a même pas de nom</span>` : ''}
      </div>
    </div>`;
  };
  const ecran = repartition() + barreThemes();

  // L'état de la synchro : réutilise le badge (à jour / rien reçu depuis… /
  // Machi Tool ne répond pas), tenu à jour en direct via #qssyncbadge.
  const sync = `<div class="jpsync"><span id="qssyncbadge">${qsSynchroMarkup(synchro ?? QS_DATA?.synchro ?? null)}</span></div>`;

  if (!lever && !sommeil && !dormi && !ecran) {
    // Rien mesuré : on montre quand même la synchro (elle dit pourquoi).
    return `<div class="jposte"><div class="k faint">Ce qui a été mesuré</div>${sync}</div>`;
  }
  return `<div class="jposte">
    <div class="k faint">Ce qui a été mesuré</div>
    <div class="jpostligne">${lever}${sommeil}</div>
    ${dormi}
    ${ecran}
    ${sync}
  </div>`;
}

function mesuresMarkup(mesures, { titre = true } = {}) {
  if (!mesures?.length) return '';
  const ligne = m => {
        const phrase = phraseLien(m.lien);
        return `<li class="jm${m.lien ? ' lie' : ''}">
          <span class="jmnom">${esc(nomMesure(m.cle))}</span>
          <span class="jmval">${esc(valMesure(m))}${m.unite ? `<i>${esc(m.unite)}</i>` : ''}</span>
          ${/* Le côté, et pas seulement la valeur : « 5,4 » ne dit ni si c'est
                beaucoup ni par rapport à quoi. La médiane de SA série épargne à
                la personne d'avoir à retenir ses propres normales.

                TROIS ÉTATS ET PAS DEUX. Avec un simple `>=`, la valeur qui EST
                la médiane s'annonçait « au-dessus de » suivi d'elle-même —
                « 8 562 ↑ au-dessus de 8 562 ». Ça arrive à chaque série impaire
                dont on ouvre le jour du milieu, c'est-à-dire souvent. */''}
          ${m.cote ? `<span class="jmcote ${m.cote}">${m.cote === 'pile' ? '=' : m.cote === 'haut' ? '↑' : '↓'}
            <span class="faint">${m.cote === 'pile'
              ? 'ta médiane'
              : `${m.cote === 'haut' ? 'au-dessus de' : 'sous'} ${valMesure({ valeur: m.mediane })}`}</span></span>` : ''}
          ${phrase ? `<span class="jmlien">${phrase}</span>` : ''}
        </li>`;
  };

  const ouvertes = mesures.filter(m => !m.detail || m.lien);
  const rouages = mesures.filter(m => m.detail && !m.lien);
  // Rien d'ouvert et rien qui se replie : tout est déjà résumé par « poste ».
  if (!ouvertes.length && !rouages.length) return '';

  return `<div class="jmesures">
    ${titre ? '<div class="k faint">Ce qui a été mesuré</div>' : ''}
    ${ouvertes.length ? `<ul class="jmlist">${ouvertes.map(ligne).join('')}</ul>` : ''}
    ${rouages.length ? `<details class="jmrouages">
      <summary>${rouages.length} mesure${rouages.length > 1 ? 's' : ''} derrière ces chiffres</summary>
      <ul class="jmlist">${rouages.map(ligne).join('')}</ul>
    </details>` : ''}
  </div>`;
}

function thematiquesMarkup(ts) {
  if (!ts?.length) return '';
  return `<div class="jthemes">
    <div class="k faint">De quoi tu as parlé</div>
    <div class="jtlist">
      ${ts.map(t => `<span class="jtheme" title="${esc(t.extrait)}">
        <span class="jticone">${icone(t.theme, 15)}</span>
        <span class="jtnom">${esc(NOMS[t.theme] ?? t.theme)}</span>
        ${t.n > 1 ? `<span class="jtn mono">${t.n}</span>` : ''}
      </span>`).join('')}
    </div>
  </div>`;
}

/**
 * LE CORPS DE LA JOURNÉE OUVERTE.
 *
 * Sans fil ce jour-là, on retombe sur ce qui existait : le texte, seul, en
 * pleine largeur. Trois colonnes dont deux vides seraient un tableau de bord
 * qui annonce des choses qu'il n'a pas.
 */
/**
 * LE TEXTE DU SOIR, DÉCOUPÉ EN SUJETS.
 *
 * Ce qu'on écrit le soir arrive d'un bloc : six cents mots où l'on passe de sa
 * nuit à son ex, de son ex à sa mère, sans un alinéa. Relu trois mois plus
 * tard, ce bloc ne se relit pas — on le survole.
 *
 * ON NE RÉÉCRIT RIEN, ET ON N'ENLÈVE RIEN. Le texte est là mot pour mot, dans
 * son ordre ; on pose des coupures là où le sujet change, une icône en face, et
 * l'estimation du passage à droite. Une paraphrase de ce qu'on a écrit un
 * mauvais soir n'a aucune raison d'être plus juste que la phrase — le découpage
 * est la seule façon de structurer sans toucher au texte.
 *
 * Le serveur rend une liste VIDE quand il n'a trouvé qu'un seul sujet : une
 * icône posée au-dessus de toute une journée serait une étiquette, pas un
 * repère. On retombe alors sur le texte tel quel, ce qui est le bon défaut.
 */
function sujetsMarkup(sujets) {
  if (!sujets?.length) return '';
  /* PAS D'ESTIMATION ICI. Cette colonne sert à VOIR LES SUJETS, pas à relire une
     note : le chiffre du passage se lit déjà dans les moments à gauche et dans
     la note de la journée. L'icône, plus grande, porte le sujet ; la survoler en
     donne le nom — c'est tout ce qu'on vient chercher ici. */
  // Le texte du bloc, découpé par MESSAGE quand on le sait : chaque morceau porte
  // son identifiant, pour que cliquer un moment à gauche n'allume que la phrase
  // qui le porte et non tout le pavé. Sans morceaux (texte importé d'un bloc), on
  // retombe sur le texte tel quel.
  const corps = s => s.morceaux?.length
    ? s.morceaux.map(m => `<span class="jsphr"${m.id != null ? ` data-id="${esc(m.id)}"` : ''}>${esc(m.texte)}</span>`).join(' ')
    : esc(s.texte);
  // EFFACER UN PASSAGE : « pour supprimer les conversations hors du contexte
  // psychologique ». Un bouton discret par passage, qui demande avant d'effacer.
  return `<div class="jsujets">${sujets.map(s => `
    <div class="jsujet"${s.ids?.length ? ` data-ids="${esc(s.ids.join(','))}"` : ''}>
      <span class="jsmarque">
        <span class="jsico" data-tip="${esc(NOMS[s.theme] ?? s.theme)}">${icone(s.theme, 20)}</span>
        ${s.heure ? `<span class="jsheure mono">${esc(s.heure)}</span>` : ''}
      </span>
      <p class="serif jstexte">${corps(s)}</p>
      ${s.ids?.length ? `<button class="jseff" data-effacer="${esc(s.ids.join(','))}"
        data-heure="${esc(s.heure ?? '')}" title="Effacer ce passage" aria-label="Effacer ce passage">${ico('corbeille', 13)}</button>` : ''}
    </div>`).join('')}</div>`;
}

/**
 * LA JOURNÉE EN TROIS COLONNES — TOUJOURS LES MÊMES, TOUJOURS À LA MÊME PLACE.
 *
 * Elles se repliaient quand elles n'avaient rien : une journée sans relevé
 * perdait sa colonne du milieu, et le texte glissait dessous. D'une journée à
 * l'autre, la page changeait donc de forme — et on cherchait l'humeur à
 * gauche là où elle venait d'être, avant de comprendre que tout avait bougé
 * d'un cran.
 *
 * Une colonne vide est une INFORMATION : elle dit qu'il n'y a rien eu, à
 * l'endroit où il y aurait pu y avoir quelque chose. La retirer efface la
 * question au lieu d'y répondre.
 *
 * L'ordre est fixe et se lit de gauche à droite comme la journée elle-même :
 * ce qu'on a ressenti, ce dont on a parlé et ce qui a bougé, ce qu'on a écrit.
 */
/**
 * CE QUI A BOUGÉ DANS LA JOURNÉE — SUR L'AXE DE LA JOURNÉE VÉCUE.
 *
 * Elle avait été retirée parce qu'elle traçait les mêmes valeurs que les
 * pastilles de la colonne de gauche, « la même journée dessinée deux fois ».
 * L'argument tenait tant que son axe était l'INDEX des moments : quatre points
 * régulièrement espacés ne disent rien que la liste ne dise mieux.
 *
 * Sur l'axe du TEMPS, ce n'est plus la même chose. Quatre messages à 19:45,
 * 21:06, 00:16 et 06:09 ne sont pas quatre pas égaux : ils sont serrés en début
 * de soirée puis très écartés, et c'est exactement ce que la volatilité veut
 * montrer — à quel moment de la journée ça bascule, et sur combien de temps.
 * La liste donne les heures une par une ; la courbe donne leur forme.
 *
 * L'axe va du LEVER au COUCHER — la journée vécue, pas la journée civile. Un
 * point à 06:09 chez quelqu'un levé à 19:00 tombe donc aux quatre cinquièmes
 * de sa journée, et non au petit matin d'une grille qui ne le concerne pas.
 * Sans les deux bornes, on retombe sur le premier et le dernier moment, et
 * l'axe ne prétend plus rien mesurer d'autre que lui-même.
 *
 * Ce qui est PLEIN est mesuré, ce qui est CONTOURÉ est déclaré : un point plein
 * est un ressenti que la personne a posé elle-même, un point creux est lu dans
 * ses mots. La règle du produit vaut jusqu'ici.
 */
/* Un identifiant par courbe. Deux <defs> homonymes dans la même page se marchent
   dessus — le dégradé du second repeint le premier —, et c'est exactement le
   piège que `_gradN` évite déjà dans charts.js. */
let _volN = 0;

function volatiliteMarkup(v, poste) {
  const hum = (v?.humeurs ?? []).filter(h => h.heure && Number.isFinite(h.valeur));
  if (hum.length < 2) return '';
  // LA COURBE NE S'ÉTIRE PLUS SUR TOUTE LA COLONNE.
  //
  // Elle était dessinée dans un cadre de 220 × 42 que `preserveAspectRatio="none"`
  // étirait jusqu'aux ~490 px de la colonne : les cercles sortaient en ovales de
  // 13,4 × 6,6 px (mesuré au navigateur), et quatre points sur un ruban de
  // 490 × 46 se lisaient comme un trait, pas comme une courbe d'humeur. Le cadre
  // est maintenant borné en CSS (.jvcadre) et son aspect conservé : à n'importe
  // quelle largeur de fenêtre, un cercle reste un cercle.
  const W = 300, H = 72, PB = 10, PX = 11;
  const min = h => { const m = /^(\d{1,2}):(\d{2})$/.exec(String(h ?? '')); return m ? +m[1] * 60 + +m[2] : null; };
  // Tout se mesure DEPUIS LE LEVER, dans le sens du temps : 06:09 après un
  // lever à 19:00 vaut 11 h 09 de journée, pas « treize heures avant ».
  const depuis = (h, l) => { const a = min(l), b = min(h); return a == null || b == null ? null : (((b - a) % 1440) + 1440) % 1440; };
  const lever = poste?.lever?.heure ?? null;
  const coucher = poste?.coucher?.heure ?? null;
  const t0 = lever ?? hum[0].heure;
  const ts = hum.map(h => depuis(h.heure, t0) ?? 0);
  // La fin : le coucher s'il est connu, sinon le dernier moment. Jamais zéro —
  // une journée d'un seul instant n'a pas d'axe.
  const fin = Math.max(coucher ? depuis(coucher, t0) ?? 0 : 0, ...ts) || 1;
  const x = t => PX + (t / fin) * (W - PX * 2);

  const vals = hum.map(h => h.valeur);
  const bas = Math.min(...vals), haut = Math.max(...vals);
  /*
   * L'ÉCHELLE VERTICALE S'OUVRE SUR LA JOURNÉE, PAS SUR TOUTE LA NOTATION.
   *
   * De 0 à 10 sur 32 px utiles, la journée mesurée en exemple — 4 à 8, la plus
   * grosse bascule qu'on ait à montrer — n'occupait que 12,8 px sur 42 : tout
   * s'écrasait au milieu, et « ce qui a bougé » ne montrait rien qui bouge.
   *
   * La fenêtre suit donc les valeurs du jour, avec un PLANCHER d'amplitude.
   * Sans ce plancher, une journée de 5,0 à 5,2 se déplierait sur toute la
   * hauteur et se lirait comme une catastrophe : trois points minimum, et une
   * journée immobile garde le droit d'avoir l'air immobile. L'échelle bouge,
   * elle ne se cache pas — ses deux bouts sont écrits sous la courbe (« 4 → 8 »).
   */
  const AMPLI_MIN = 3;
  const marge = Math.max(0, (AMPLI_MIN - (haut - bas)) / 2);
  let vb = bas - marge, vh = haut + marge;
  // On repousse la fenêtre à l'intérieur de 0..10 au lieu de la rogner : rognée,
  // une journée à 10/10 collait son point au bord haut du cadre.
  if (vb < 0) { vh = Math.min(10, vh - vb); vb = 0; }
  if (vh > 10) { vb = Math.max(0, vb - (vh - 10)); vh = 10; }
  const y = val => PB + (1 - (val - vb) / (vh - vb)) * (H - PB * 2);

  const pts = hum.map((h, i) => ({ ...h, x: x(ts[i]), y: y(h.valeur), c: noteColor(h.valeur, 6) }));
  const id = `jv${++_volN}`;

  /*
   * LA LIGNE PORTE LA RAMPE DES NOTES, comme les pastilles du fil à côté : la
   * couleur d'un segment est celle des moments qu'il relie. Une ligne grise
   * entre des points colorés donnait deux lectures de la même chose, dont une
   * muette.
   *
   * Les arrêts se posent dans l'ordre des X et non dans celui des moments : un
   * message écrit juste avant le lever retombe en fin d'axe (l'écart au lever se
   * compte modulo 24 h), et SVG rend un dégradé VIDE dès qu'un offset recule.
   */
  const arrets = [...pts].sort((a, b) => a.x - b.x).map(p =>
    `<stop offset="${(((p.x - PX) / (W - PX * 2)) * 100).toFixed(2)}%" stop-color="${p.c}"/>`).join('');

  /*
   * UNE MESURE ET UNE LECTURE NE SE RELIENT PAS. Un trait entre un relevé posé
   * par la personne et une estimation lue dans ses mots ferait passer l'une
   * pour la suite de l'autre. On trace donc des tronçons : des points du même
   * genre qui se suivent, et rien entre deux genres différents — une
   * estimation du compagnon ne se relie pas non plus à une lecture des mots.
   */
  const troncons = [];
  for (const p of pts) {
    const t = troncons.at(-1);
    if (t && t[0].dApres === p.dApres) t.push(p);
    else troncons.push([p]);
  }
  const traces = troncons.filter(t => t.length >= 2);
  const chemin = t => t.map(p => `${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join('L');
  // Le remplissage est le MÊME dégradé que la ligne, fondu vers le bas par un
  // masque. Une couleur pleine sous la courbe, sur un fond aussi sombre, faisait
  // une tache qu'on lisait avant la courbe ; le fondu s'éteint pile sur le sol,
  // sinon le bas de l'aire se coupe net et le graphe redevient une boîte.
  const aire = traces.map(t => `<path d="M${t[0].x.toFixed(1)} ${H}L${chemin(t)}L${t.at(-1).x.toFixed(1)} ${H}Z"
       fill="url(#${id}l)" mask="url(#${id}m)"/>`).join('');
  const ligne = traces.length ? `<path d="${traces.map(t => `M${chemin(t)}`).join('')}" fill="none" stroke="url(#${id}l)" stroke-width="1.6"
       stroke-linejoin="round" stroke-linecap="round"/>` : '';
  // Le repère de 5/10 ne se trace que s'il tombe dans la fenêtre : posé au milieu
  // du cadre quelle que soit l'échelle — ce que faisait la ligne à H/2 —, il
  // annonçait « 5 » à l'endroit où il y avait 7, et ça se lit sans se vérifier.
  const cinq = vb <= 5 && 5 <= vh
    ? `<line x1="${PX}" y1="${y(5).toFixed(1)}" x2="${W - PX}" y2="${y(5).toFixed(1)}"
             stroke="var(--line)" stroke-dasharray="2 4"><title>5/10</title></line>` : '';
  const points = pts.map(p => {
    const mesure = p.dApres === 'releve';
    const vtxt = virgule(p.valeur);
    // Le creux est rempli du fond et non laissé transparent : la ligne passait
    // au travers du point, et « plein ou creux » — mesuré ou lu — ne se
    // distinguait plus, alors que c'est toute la règle du produit.
    return `<circle cx="${p.x.toFixed(1)}" cy="${p.y.toFixed(1)}" r="3.4"
       fill="${mesure ? p.c : 'var(--bg)'}" stroke="${p.c}" stroke-width="${mesure ? 0 : 1.6}"
       ><title>${esc(p.heure)} · ${mesure ? '' : '≈'}${vtxt}/10${mesure ? ' (relevé)' : p.dApres === 'modele' ? ' (estimé par le compagnon)' : ' (lu dans tes mots)'}</title></circle>`;
  }).join('');

  const fmt = virgule;
  // Ce que dit le pied : relevé par la personne, lu dans ses mots, ou estimé
  // par le compagnon — jamais « relevé à la main » pour un chiffre qu'elle n'a
  // pas posé.
  const pied = hum.some(h => h.dApres === 'releve') ? 'relevé à la main'
    : hum.every(h => h.dApres === 'mots') ? 'lu dans tes mots'
    : hum.every(h => h.dApres === 'modele') ? 'estimé par le compagnon'
    : 'estimé, pas relevé';
  /*
   * LES DEUX BOUTS DE L'AXE, À LEURS DEUX BOUTS.
   *
   * « 19:00 → 06:30 » serré sur une ligne sous la courbe se lisait comme une
   * légende et pas comme un axe : rien ne disait que 19:00 tombait à gauche du
   * dessin et 06:30 à droite. Ils sont posés aux extrémités du cadre, alignés
   * sur lui.
   *
   * Le « ≈ » dit ce qu'il dit partout ailleurs dans le produit : ce bout-là
   * n'est pas un lever ou un coucher connu, c'est le premier (ou le dernier)
   * moment, faute de mieux. Sans lui, l'axe prétendrait mesurer une journée
   * vécue qu'on n'a pas mesurée.
   */
  /*
   * LE BOUT DE DROITE N'EST PAS TOUJOURS LE COUCHER, NI LE DERNIER MOMENT ÉCRIT.
   *
   * Un moment de la journée vécue posé AVANT le lever mesuré retombe en fin
   * d'axe — l'écart au lever se compte modulo 24 h, et c'est lui qui fixe
   * `fin`. Le coucher tombait alors au MILIEU du dessin (mesuré : x=147 sur
   * 289) pendant que « 06:30 » restait écrit tout à droite, et `hum.at(-1)`
   * n'aurait pas mieux fait : le dernier écrit dans l'ordre des ts n'est pas
   * le plus à droite. Une borne posée à sa place AFFIRME où elle est —
   * l'ancienne légende « 19:00 → 06:30 » n'affirmait rien et avait donc le
   * droit d'être approximative. On lit donc le bout SUR LE DESSIN.
   */
  const finEstLeCoucher = coucher != null && depuis(coucher, t0) === fin;
  const boutDroit = pts.reduce((a, b) => (b.x > a.x ? b : a));
  const borne = (h, connu, quoi) => `<span title="${quoi}">${connu ? '' : '≈'}${esc(h)}</span>`;
  return `<div class="jvol">
    <div class="k faint">Ce qui a bougé</div>
    <div class="jvcadre">
      <svg viewBox="0 0 ${W} ${H}" class="jvsvg" aria-hidden="true">
        <defs>
          <linearGradient id="${id}l" gradientUnits="userSpaceOnUse" x1="${PX}" y1="0" x2="${W - PX}" y2="0">${arrets}</linearGradient>
          <linearGradient id="${id}f" gradientUnits="userSpaceOnUse" x1="0" y1="${PB}" x2="0" y2="${H}">
            <stop offset="0%" stop-color="#fff" stop-opacity=".38"/>
            <stop offset="100%" stop-color="#fff" stop-opacity="0"/>
          </linearGradient>
          <mask id="${id}m"><rect x="0" y="0" width="${W}" height="${H}" fill="url(#${id}f)"/></mask>
        </defs>
        ${cinq}${aire}${ligne}${points}
      </svg>
      <div class="jvbornes">
        ${borne(lever ?? hum[0].heure, !!lever, lever ? 'lever' : 'premier moment — lever inconnu')}
        ${borne(finEstLeCoucher ? coucher : boutDroit.heure, finEstLeCoucher,
                finEstLeCoucher ? 'coucher' : 'le bout de la journée écrite — le coucher n\'est pas là')}
      </div>
    </div>
    <div class="jvpied">
      <span class="jvchiffre mono">${fmt(bas)} <span class="faint">→</span> ${fmt(haut)}</span>
      <span class="faint">${pied}</span>
    </div>
  </div>`;
}

function journeeMarkup(m) {
  const j = m.journee ?? {};
  const moments = j.moments ?? [];
  const decoupe = sujetsMarkup(j.sujets);
  const texte = decoupe || (m.jour?.text
    ? `<p class="serif dayText">${esc(m.jour.text)}</p>`
    : `<p class="jvide">${m.note !== null ? 'Notée, sans texte.' : 'Rien d’écrit ce jour-là.'}</p>`);
  // Minimaliste : le poste (lever, sommeil, synchro, écran) et de quoi on a
  // parlé. Le détail chiffré des mesures ne s'entasse plus ici.
  const cote = `${posteMarkup(m.poste, m.synchro)}${thematiquesMarkup(j.thematiques)}`;

  return `<div class="jgrille">
    <div class="jcol jfil">
      <div class="k faint">Humeurs de la journée</div>
      ${volatiliteMarkup(j.volatilite, m.poste)}
      ${moments.length
        ? `<ol class="jmoments">${moments.map(momentMarkup).join('')}</ol>`
        : '<p class="jvide">Rien n’a été dit ce jour-là.</p>'}
    </div>
    ${/* Vide, la colonne du milieu prend le titre que ses blocs portent
          d'habitude eux-mêmes : sans lui, son texte flottait plus bas que les
          deux autres colonnes et la rangée de titres était bancale. */''}
    <div class="jcol jcote">
      ${cote || `<div class="k faint">Ce qui a été mesuré</div>
                 <p class="jvide">Rien de mesuré, rien de relevé.</p>`}
    </div>
    <div class="jcol jecrit">
      <div class="k faint">Ce que tu as écrit</div>
      ${texte}
    </div>
  </div>`;
}


function reperesMarkup(rep, date) {
  const jour = rep?.jour ?? [];
  if (!jour.length) return '';
  const aura = prendreAura(date);

  return `<div class="card reperes${aura ? ' aura' : ''}">
    <div class="k faint repk">${jour.length > 1 ? 'Repères' : 'Repère'}</div>
    <div class="repliste">
      ${jour.map(r => `<div class="rep pose">
        <span class="ricone-box"${teinteDe(r) != null
          ? ` style="color:hsl(${teinteDe(r)} 62% 62%)"` : ''}>${icone(r.theme, 22)}</span>
        <div class="reptxt"><b>${esc(r.label)}</b><span class="faint">${esc(NOMS[r.theme] ?? 'jalon')}</span></div>
      </div>`).join('')}
    </div>
  </div>`;
}

function calendarMarkup(m, date) {
  const cases = m.calendrier ?? [];
  if (!cases.length) return '';
  const par = new Map(cases.map(c => [c.date, c]));
  return `<div class="card calcard">${calMarkup({
    vue: MIR_CAL.vue,
    curseur: MIR_CAL.curseur ?? date.slice(0, 7),
    debut: date,
    min: '1900-01-01', max: jourCivil(), aujourdhui: S.today,
    /*
     * Une journée notée porte la couleur de son écart, exactement celle de sa
     * case dans la grille de l'Année. Une journée écrite mais non notée porte
     * un point : dans un journal, un trou est une information, et le masquer
     * ferait croire qu'il ne s'est rien passé.
     */
    jour: d => {
      const c = par.get(d);
      if (!c) return null;
      if (c.note !== null && c.note !== undefined) {
        return { couleur: deltaColor(c.ecart ?? c.delta ?? 0), ecrit: c.texte };
      }
      return c.texte ? { ecrit: true } : null;
    }
  })}</div>`;
}

function wireMirror() {
  // Rejouer la journee la ou l'on est. Sans ca, cliquer une case du calendrier
  // depuis « Moi » renverrait la vue de « Ma carte », onglet inchange : la page
  // change sous les pieds sans que rien ne dise pourquoi.
  const rejouer = (d, o) => (JOUR_DANS === 'moi' ? renderMoi(d, o) : renderMirror(d, o));

  /*
   * AU CLAVIER AUSSI. Un moment porte `role="button" tabindex="0"` : il ANNONCE
   * qu'on peut l'activer, et aucun `keydown` ne l'écoutait. On pouvait donc
   * l'atteindre à la tabulation, le voir prendre le focus, appuyer sur Entrée
   * et n'obtenir rien — la pire des trois issues, parce que le lecteur d'écran
   * a promis un bouton et que le silence se lit comme une panne. Un attribut
   * qui promet une interaction est une dette tant que le gestionnaire n'existe
   * pas ; c'est ici qu'on la solde.
   */
  $('#view').onkeydown = e => {
    if (e.key !== 'Enter' && e.key !== ' ') return;
    const mom = e.target.closest?.('.jmoment[data-ids]');
    if (!mom) return;
    e.preventDefault();          // Espace fait défiler la page, sinon
    montrerLePassage(mom);
  };

  $('#view').onclick = async e => {
    /* Le mois : une case par jour, de gauche à droite. */
    const mb = e.target.closest('[data-mois]');
    if (mb) { MIR_CAL.curseur = mb.dataset.mois; return renderMoi(MIRROR_DATE, { garderCal: true }); }

    /*
     * UN MOMENT DÉSIGNE SON PASSAGE. C'est de la désignation, pas de la
     * navigation : rien n'est enregistré, rien ne change de place, et cliquer
     * ailleurs éteint. On ne redessine donc PAS la journée — la reconstruire
     * effacerait justement ce qu'on vient d'allumer.
     */
    const mom = e.target.closest('.jmoment[data-ids]');
    if (mom) { montrerLePassage(mom); return; }
    if (e.target.closest('.jgrille')) return;   // dans la grille, sans cible : on laisse
    montrerLePassage(null);                     // ailleurs : on éteint


    // La note de la journée ouverte : l'échelle s'ouvre, puis se pose.
    if (e.target.closest('#dayNote')) {
      DAY_NOTE_OUVERT = !DAY_NOTE_OUVERT;
      return rejouer(MIRROR_DATE, { garderCal: true });
    }
    const jn = e.target.closest('[data-jn]');
    if (jn) {
      const v = jn.dataset.jn === '' ? null : Number(jn.dataset.jn);
      await api('/api/note', { date: MIRROR_DATE, note: v });
      // L'état global porte le compte de journées et la référence : les deux
      // viennent de bouger, et le rail les affiche.
      S = await api('/api/state');
      syncHeader();
      DAY_NOTE_OUVERT = false;
      toast(v === null ? 'Note retirée' : `Journée notée ${v}/10`);
      return rejouer(MIRROR_DATE, { garderCal: true });
    }

    // AVANT [data-goto] : une note datée porte les deux (sa date ouvre le
    // Miroir, sa croix la retire), et [data-goto] fait un return immédiat.
    const dcn = e.target.closest('[data-delcn]');
    if (dcn) {
      await api('/api/carnet', { delete: Number(dcn.dataset.delcn) });
      toast('Note retirée');
      return rejouer(MIRROR_DATE);
    }

    // Le calendrier : feuilleter ne change pas le jour ouvert ; cliquer une
    // case, si. Deux gestes, deux effets.
    const c = e.target.closest('[data-cal]');
    if (c) {
      if (c.dataset.cal === 'jour') {
        MIR_CAL.curseur = c.dataset.d.slice(0, 7);
        await rejouer(c.dataset.d);
        /*
         * LA JOURNÉE VIENT À L'ÉCRAN.
         *
         * Dans « Moi », le calendrier arrive après les pistes : cliquer une
         * case chargeait la journée SOUS le pli, et il fallait faire défiler
         * pour voir ce qu'on venait de demander — l'écran ne bougeait pas, on
         * pouvait croire que le clic n'avait rien fait.
         *
         * On amène la journée en haut, pas au centre : le calendrier reste
         * juste au-dessus, à portée pour en ouvrir une autre.
         */
        $('#view').querySelector('.jourseul')?.scrollIntoView({ block: 'start', behavior: 'smooth' });
        return;
      }
      MIR_CAL = calClic({ ...MIR_CAL, debut: MIRROR_DATE }, c.dataset);
      return rejouer(MIRROR_DATE, { garderCal: true });
    }
    if (e.target.closest('[data-lecture]')) { MIRROR_DATE = null; return renderLecture(); }
    // Effacer la recherche : on replie la barre et on revient à la journée.
    if (e.target.closest('#rechClear')) { RECH = { q: '', data: null }; return rejouer(MIRROR_DATE, { garderCal: true }); }
    // Un mot corrélé cliqué part dans la barre de recherche : on a vu le lien,
    // on va lire les journées qui le portent. Pas de nouveau rendu — on remplit
    // le champ et on laisse son écouteur (débattu) faire la recherche.
    const ct = e.target.closest('[data-correlterme]');
    if (ct) {
      const inp = $('#rechInput');
      if (inp) {
        inp.value = ct.dataset.correlterme;
        inp.dispatchEvent(new Event('input', { bubbles: true }));
        inp.focus();
        $('.moirech')?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
      }
      return;
    }
    const g = e.target.closest('[data-goto]');
    if (g) {
      /* OUVRIR LE JOUR, ET ALLUMER LA PHRASE.
         Un résultat de recherche qui ne fait qu'ouvrir la journée oblige à
         chercher une deuxième fois, dans une colonne qui peut faire trois
         écrans. On garde donc l'identifiant du message, et on l'allume une
         fois la journée dessinée — le même chemin que les humeurs. */
      const vise = g.dataset.vise || null;
      const r = rejouer(g.dataset.goto);
      if (vise) Promise.resolve(r).then(() => allumerMessage(vise));
      return r;
    }
    if (e.target.closest('#backToChat')) return go('tonight');

    const eff = e.target.closest('[data-effacer]');
    if (eff) {
      const ids = eff.dataset.effacer.split(',').map(Number).filter(Number.isInteger);
      const h = eff.dataset.heure;
      if (!confirm(`Effacer ce passage${h ? ` de ${h}` : ''} — ${ids.length > 1 ? `tes ${ids.length} messages` : 'ton message'} `
          + `et les réponses du compagnon qui ${ids.length > 1 ? 'leur' : 'lui'} répondaient ?\n\n`
          + 'Sans retour. Il ne comptera plus nulle part : ni dans la journée, ni dans la carte, '
          + 'ni dans les échos, ni dans ce que le compagnon se rappelle.')) return;
      try {
        const r = await api('/api/passage/effacer', { ids });
        S = await api('/api/state');
        SERIES = null;
        syncHeader();
        rejouer(r.dates?.[0] ?? S.today);
        toast(r.supprimes > 1 ? `Passage effacé (${r.supprimes} messages).` : 'Passage effacé.');
      } catch (err) { toast(err.message); }
      return;
    }
    const del = e.target.closest('[data-erase]');
    if (del) {
      const d = del.dataset.erase;
      // Une seule journée : pas de mot à retaper, mais une confirmation quand
      // même. Le geste est petit, la perte ne l'est pas.
      // Ce que le geste ne détruit PAS doit être dit : une note apportée n'a pas
      // été écrite ce jour-là, elle a été rangée là, et elle survit.
      const n = (MIRROR_CARNET ?? []).length;
      const garde = n ? `\n\n${n} note${n > 1 ? 's' : ''} apportée${n > 1 ? 's' : ''} sur ce jour rester${n > 1 ? 'ont' : 'a'} dans ton carnet.` : '';
      if (!confirm(`Effacer la journée du ${fmtDay(d)} — sa note et son texte ?${garde}`)) return;
      try {
        await api('/api/delete-day', { date: d });
        S = await api('/api/state');
        SERIES = null;
        syncHeader();
        rejouer(d);
        toast('Journée effacée');
      } catch (err) { toast(err.message); }
    }
  };
  // La barre de recherche de « Moi », si elle est là (elle ne l'est pas dans
  // « Ma carte ») : frappe débattue, Entrée, effacer. Les clics sur un résultat
  // portent [data-goto] et passent par le gestionnaire ci-dessus.
  wireRechercheMoi();
  wireCorrelMoi();
}

/* ============================= vue : carte =============================

   Ce que quatre ans de journal contiennent et qu'aucune courbe ne montre : ce
   dont on parle, et ce qui revient avec quoi. Rien n'est généré — on compte des
   mots déjà écrits, on les colore par les notes déjà posées.            */

/* ---------------------------------------------------------------------
 * « JE REMARQUE » N'EST PLUS UN ONGLET.
 *
 * Il portait la carte des MOTS : des co-occurrences, un trait quand deux mots
 * tombent la meme journee. Elle savait dire que « fatigue » et « boulot » vont
 * ensemble, et rien de plus -- un trait sans verbe ne dit pas ce qui se passe
 * entre deux choses. Elle vivait a cote d'une autre vue qui, elle, comprenait
 * quelque chose, et il fallait choisir un onglet sans savoir lequel repondait.
 *
 * Un seul onglet maintenant : « Ma carte ». La synthese, la carte organique, et
 * les themes -- une seule lecture, un seul endroit. Le jour reste dessous.
 *
 * Le calcul des mots n'est PAS supprime : server/graph.js et ses routes vivent
 * toujours, testes, avec l'invariant du carnet qu'ils portent. Ce qui a disparu
 * est l'onglet qui les affichait.
 * ------------------------------------------------------------------- */


/* ============================= vue : réglages ============================= */

/* ==================================================================
   QUANTIFIED SELF : CE QU'UNE AUTRE APPLICATION A ENVOYE.
   ================================================================== */

let QSVUE = 'series';

/** Un nombre lisible d'un coup d'oeil : 8410 devient « 8 410 », 6.2 reste « 6,2 ». */
const qsNombre = v => v == null ? '—' : new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 2 }).format(v);

/**
 * « aujourd'hui 14:07 » plutôt qu'une date complète.
 *
 * On regarde ce journal quand on vient de brancher quelque chose, c'est-à-dire
 * dans les minutes qui suivent. Une date absolue oblige alors à calculer si
 * c'est bien l'envoi qu'on vient de déclencher.
 */
function qsQuand(iso) {
  const d = new Date(iso);
  const jour = d.toISOString().slice(0, 10);
  const auj = new Date().toISOString().slice(0, 10);
  const q = jour === auj ? "aujourd'hui" : jour === dayShift(auj, -1) ? 'hier' : fmtDay(jour);
  return `${q} ${fmtTime(iso)}`;
}

/*
 * L'EXEMPLE EST DANS LA PAGE, PAS DANS UNE DOC.
 *
 * Ce qu'on cherche en arrivant ici est « qu'est-ce que je colle dans l'autre
 * application ? ». La route, la clé et une charge qui marche répondent en une
 * fois ; un lien vers un fichier README fait ouvrir un deuxième onglet pour
 * apprendre trois lignes.
 */
const qsExemple = cle => `curl -X POST ${location.origin}/api/qs \\
  -H "Authorization: Bearer ${cle || '<ta-clé>'}" \\
  -H "Content-Type: application/json" \\
  -d '{"source":"montre","date":"${new Date().toISOString().slice(0, 10)}",
       "mesures":{"sommeil_h":6.2,"pas":8410,"cafe":3}}'`;

function qsSeriesMarkup(series) {
  if (!series.length) return `<p class="faint" style="font-size:12.5px;margin:14px 0 0">
    Rien n'est encore arrivé. Envoie la commande ci-dessus : la série apparaîtra ici.</p>`;
  return `<div class="tblwrap"><table class="tbl qstbl">
    <thead><tr>
      <th>Série</th><th>Source</th><th class="n">Points</th><th>Étendue</th><th>Dernière</th><th></th>
    </tr></thead><tbody>
    ${series.map(x => `<tr>
      <td class="mono">${esc(x.cle)}${x.unite ? ` <span class="faint">${esc(x.unite)}</span>` : ''}</td>
      <td class="faint">${esc(x.source)}</td>
      <td class="n">${x.n}</td>
      ${/* Une série entièrement textuelle n'a pas d'étendue, et en afficher une
            calculée sur zéro nombre donnerait « 0 – 0 », qu'on lirait comme une
            mesure plate au lieu d'une absence de mesure. */''}
      <td class="faint">${x.sansNombre === x.n ? 'texte'
        : `${qsNombre(x.bas)} – ${qsNombre(x.haut)}`}</td>
      <td>${x.derniere
        ? `${qsNombre(x.derniere.valeur) === '—' ? esc(x.derniere.texte ?? '') : qsNombre(x.derniere.valeur)}
           <span class="faint" style="font-size:11.5px">· ${fmtDay(x.derniere.date)}</span>`
        : '—'}</td>
      <td><button class="btn qsoubli" data-source="${esc(x.source)}" data-cle="${esc(x.cle)}"
            style="padding:2px 8px;font-size:11px" data-tip="oublier cette série">${ico('corbeille', 11)}</button></td>
    </tr>`).join('')}
    </tbody></table></div>`;
}

function qsJournalMarkup(journal) {
  if (!journal.length) return `<p class="faint" style="font-size:12.5px;margin:14px 0 0">
    Aucun envoi reçu pour l'instant.</p>`;
  return `<div class="tblwrap"><table class="tbl qstbl">
    <thead><tr>
      <th>Quand</th><th>Source</th><th class="n">Reçues</th><th class="n">Gardées</th><th>Ce qui a été laissé</th>
    </tr></thead><tbody>
    ${journal.map(l => `<tr class="${l.statut >= 400 ? 'qsko' : l.gardees < l.recues ? 'qspartiel' : ''}">
      <td class="mono">${qsQuand(l.quand)}</td>
      <td class="faint">${esc(l.source ?? '—')}
        ${l.apercu ? `<span class="qsapercu">${esc(l.apercu)}</span>` : ''}</td>
      <td class="n">${l.recues}</td>
      <td class="n">${l.gardees}</td>
      ${/* La raison EN TOUTES LETTRES. Un code d'erreur renverrait au code
            source, et personne ne lit le code source de son journal intime. */''}
      <td>${l.refus ? esc(l.refus) : '<span class="faint">—</span>'}</td>
    </tr>`).join('')}
    </tbody></table></div>`;
}

function qsMarkup(qs) {
  const s = S.settings;
  return `
    <h2>${ico('antenne', 15)}Quantified self</h2>
    <p class="sub">
      Une application qui mesure — une montre, un téléphone, une balance, un tracker de sommeil —
      pousse ici ce qu'elle relève. Elle utilise <b>la même clé que la passerelle</b> : un seul secret
      à coller, un seul à révoquer. <b>Rien de ce qui arrive ici ne compte comme une journée écrite</b> —
      une mesure est relevée par une machine, une journée est vécue et notée à la main.
    </p>
    ${!s.passerelleCle ? `<p class="warn" style="font-size:12.5px;margin:0 0 12px">
      Aucune clé : crée-la dans <b>La passerelle</b>, juste au-dessus. Sans elle, rien ne peut envoyer.</p>` : ''}
    <pre class="qscode">${esc(qsExemple(s.passerelleCle))}</pre>
    <p class="faint" style="font-size:11.5px;margin:8px 0 16px">
      La forme du JSON est libre : à plat, dans une enveloppe, en lot, ou avec un niveau d'imbrication.
      Les noms sont normalisés — <span class="mono">Sommeil (h)</span> et <span class="mono">sommeil_h</span>
      sont la même série. Un même jour renvoyé deux fois <b>remplace</b>, il ne s'additionne pas.
      <span class="mono">source · date · at · ts · mesures</span> décrivent l'envoi : ce ne sont jamais des mesures.
    </p>
    <div class="horizons qsonglets">
      <button data-qsvue="series" aria-pressed="${QSVUE === 'series'}">Séries ${qs.series.length || ''}</button>
      <button data-qsvue="journal" aria-pressed="${QSVUE === 'journal'}">Journal ${qs.journal.length || ''}</button>
    </div>
    <div id="qspan">${QSVUE === 'series' ? qsSeriesMarkup(qs.series) : qsJournalMarkup(qs.journal)}</div>
    ${QSVUE === 'journal' && qs.journal.length ? `<button class="btn" id="qsvider"
      style="margin-top:12px;padding:3px 10px;font-size:11.5px">${ico('corbeille', 11)}vider le journal</button>` : ''}`;
}

/* Quels groupes des Réglages sont dépliés. Une vue qui se reconstruit ne doit
   pas replier ce que quelqu'un vient d'ouvrir — voir `groupe` plus bas. */
/*
 * CE QUE CE CURSEUR COÛTE, À CÔTÉ DE CE QU'IL PROMET.
 *
 * Il annonçait « 14 journées passées transmises » pendant qu'un plafond
 * serveur n'en laissait passer que trois — le compagnon ne s'en souvenait pas
 * parce qu'il ne les avait jamais eues. Le plafond est parti : c'est le
 * curseur qui décide maintenant, et il décide donc aussi de la dépense.
 *
 * Le chiffre vient de la DERNIÈRE RÉPONSE réellement partie, pas d'un calcul
 * refait ici : c'est la seule mesure qui ne puisse pas diverger de ce qui est
 * envoyé. Absent tant qu'aucune réponse n'a été mesurée — un curseur sans
 * chiffre vaut mieux qu'un chiffre inventé.
 */
function poidsMemoireDit() {
  const derniere = [...COUTS.keys()].sort((a, b) => b - a)
    .map(id => COUTS.get(id)?.composition).find(c => c?.memoire);
  if (!derniere) return '';
  return ` · <span class="faint">sa mémoire pèse ${fmtTok(derniere.memoire)} signes à chaque message</span>`;
}

const REGLAGES_OUVERTS = new Set();

/*
 * DEUX PLACEHOLDERS FIGÉS, C'EST UNE VUE QUI SE REFAIT TROP VITE.
 *
 * « Quantified self… » et « vérification… » sont les textes d'attente que
 * `peindreQS` et `montrerFuseau` remplacent quand leur requête revient. Les
 * voir tous les deux à l'écran ne veut pas dire que les requêtes ont échoué —
 * elles écrivent alors un message d'erreur — mais que le `innerHTML` de la vue
 * a été REFAIT avant leur retour : le contenu arrive dans un nœud déjà
 * détaché, et ce qu'on regarde est un placeholder tout neuf. C'est la
 * signature d'un rendu en boucle, et c'est ce qu'on voyait à l'écran.
 *
 * Deux réponses ici, et une troisième plus bas (la mémoire des remplissages).
 *
 * 1. ON COALESCE. Rendre deux fois dans la même image ne montre rien de plus
 *    que rendre une fois : les appels rapprochés se fondent en un seul, joué à
 *    la prochaine image. Ça ne guérit pas un appelant qui s'emballe, ça
 *    l'empêche de rendre l'écran inutilisable.
 *
 * 2. ON LE DIT. Un rendu qui se répète est un défaut, pas un régime : au-delà
 *    du seuil, on écrit une fois dans la console QUI appelle. Sans cette pile,
 *    « ça clignote » ne se diagnostique pas — il a fallu monter un décor, 400
 *    mesures et un observateur pour ne PAS le reproduire.
 */
const RENDU = { demande: false, quand: [], dit: false };
const RENDUS_MAX = 6;          // par fenêtre
const RENDUS_FENETRE = 2000;   // ms

function renderSettings() {
  const pile = new Error().stack;
  if (RENDU.demande) return RENDU.demande;
  RENDU.demande = new Promise(resolve => {
    requestAnimationFrame(async () => {
      RENDU.demande = false;
      const t = Date.now();
      RENDU.quand = RENDU.quand.filter(x => t - x < RENDUS_FENETRE);
      RENDU.quand.push(t);
      if (RENDU.quand.length > RENDUS_MAX && !RENDU.dit) {
        RENDU.dit = true;
        console.warn(`[réglages] ${RENDU.quand.length} rendus en ${RENDUS_FENETRE} ms — `
                   + 'quelque chose rappelle renderSettings() en boucle. Dernier appelant :\n' + pile);
      }
      try { await peindreReglages(); } finally { resolve(); }
    });
  });
  return RENDU.demande;
}

async function peindreReglages() {
  const s = S.settings;

  /*
   * ==================================================================
   *  DOUZE CARTES DÉPLIÉES DEVIENNENT CINQ GROUPES REPLIÉS.
   *
   * Cet onglet était un rouleau : douze sections ouvertes à la suite, sur
   * quatre écrans de haut. Or on ne vient jamais dans les réglages « voir les
   * réglages » — on vient en changer UN, et il faut d'abord dérouler tout le
   * reste pour le trouver.
   *
   * Ils sont donc groupés par ce qu'on vient y faire, et repliés. Chaque
   * groupe porte son ÉTAT COURANT sur sa ligne : « Machi · Claude Sonnet 5 »,
   * « clé posée », « plancher 3 · tenue 2 jours ». C'est ce qui permet de
   * répondre à « c'est réglé comment ? » sans rien ouvrir, et de savoir lequel
   * ouvrir quand on veut changer quelque chose. Un repli qui cache son état ne
   * fait que déplacer le problème.
   *
   * LE MODE PRIVÉ NE SE REPLIE PAS. On l'allume dans la seconde qui précède un
   * partage d'écran ; un réglage d'urgence derrière deux clics n'est pas un
   * réglage d'urgence. Il reste en haut, entier, avec son raccourci.
   * ==================================================================
   */
  const MODELES = { 'claude-opus-5-5': 'Opus 5.5', 'claude-sonnet-5-5': 'Sonnet 5.5',
                    'claude-haiku-5-5': 'Haiku 5.5', 'claude-haiku-4-5': 'Haiku 4.5' };
  const etatModele = s.chatBackend === 'anthropic'
    ? `Claude ${MODELES[s.anthropicModelChat] ?? s.anthropicModelChat ?? ''}`.trim()
    : s.chatBackend === 'ollama' ? 'Ollama, sur cette machine' : 'hors-ligne, relances scriptées';

  /*
   * UN GROUPE OUVERT RESTE OUVERT.
   *
   * Ils étaient rendus sans mémoire, alors que ceux de l'onglet Année gardent
   * la leur (`CARNET_PLI`, `REPERES_PLI`). Or `renderSettings()` reconstruit
   * l'innerHTML de la vue, et plusieurs réglages l'appellent en se
   * modifiant — changer la tenue, poser une clé, basculer un mode. Le groupe
   * qu'on était en train de régler se refermait donc SOUS LES DOIGTS, à
   * chaque changement, et il fallait le rouvrir pour faire le suivant.
   *
   * Le commentaire de `#pudique` plus bas disait déjà « surtout PAS
   * renderSettings() ici : il reconstruit l'innerHTML de la vue » — c'était
   * une rustine posée sur un réglage, là où le défaut était dans le groupe.
   */
  const groupe = ({ cle, dessin, titre, etat, corps }) => `<details class="rgroupe" data-pli="${cle}"${
    REGLAGES_OUVERTS.has(cle) ? ' open' : ''}>
    <summary>
      <span class="rgico">${ico(dessin, 15)}</span>
      <span class="rgtitre">${titre}</span>
      <span class="rgetat faint">${etat}</span>
    </summary>
    <div class="rgcorps">${corps}</div>
  </details>`;

  $('#view').innerHTML = `
    ${/* Le rideau, à portée de main : c'est le seul réglage qu'on cherche en
          urgence, et le seul qui ne supporte pas d'être derrière un repli. */''}
    <div class="card rprive">
      ${pudMarkup()}
      <p class="sub" style="margin:6px 0 0;font-size:12px">Éteint les <b>mots</b>, garde les <b>formes</b> — un rideau, pas une gomme.</p>
    </div>

    <div class="reglages">
      ${groupe({ cle: 'compagnon', dessin: 'parler', titre: 'Le compagnon', etat: `${esc(s.petName)} · ${esc(etatModele)}`, corps: `
        <h3>Son nom, sa tête</h3>
                <p class="sub">Change sa tête et son nom. Il n'a accès à aucune de tes statistiques.</p>
        <label class="field"><span>Nom</span>
          <input type="text" id="petName" value="${esc(s.petName)}"></label>
        <label class="field"><span>Apparence</span></label>
        <div class="spritepick" id="spritepick">
          ${Object.entries(PETS).map(([k, p]) => `
            <button data-sprite="${k}" aria-pressed="${s.petSprite === k}" data-tip="${esc(p.name)}">${p.svg}</button>`).join('')}
          ${s.petImage ? `<button data-sprite="custom" aria-pressed="${s.petSprite === 'custom'}" data-tip="ton image"><img src="${s.petImage}"></button>` : ''}
        </div>
        <label class="field" style="margin-top:14px"><span>Ou charge ton PNG</span>
          <input type="file" id="petFile" accept="image/png,image/jpeg,image/webp,image/gif"></label>
        <h3>Sa voix</h3>
                <p class="sub">Des blips, un par syllabe — ou une vraie voix qui lit ses réponses au fil de l'eau.</p>
        <label class="field"><span>
          <input type="checkbox" id="blipEnabled" ${s.blipEnabled ? 'checked' : ''} style="width:auto;margin-right:7px">
          Le compagnon fait du bruit quand il parle</span></label>
        <div class="voixmode" role="radiogroup" aria-label="Sa voix">
          <button data-voixmode="blips" aria-pressed="${s.voixMode !== 'parole'}">Blips</button>
          <button data-voixmode="parole" aria-pressed="${s.voixMode === 'parole'}"
                  ${Parole.disponible() ? '' : 'disabled title="Ce navigateur ne sait pas lire à voix haute"'}>Voix du navigateur</button>
          <button data-voixmode="kokoro" aria-pressed="${s.voixMode === 'kokoro'}">Kokoro — Jarvis</button>
        </div>
        ${/* KOKORO : une voix calculee par le serveur, sur cette machine. Kokoro
              n'a pas de voix d'homme francaise : les « Jarvis » sont des voix
              britanniques qui lisent du francais, seules ou melees a la seule
              voix francaise du modele. */''}
        <div id="kokoroCfg" ${s.voixMode === 'kokoro' ? '' : 'hidden'}>
          <p class="sub" id="kokoroEtat" style="margin:10px 0 0;font-size:12px">…</p>
          <label class="field" style="margin-top:10px"><span>Préréglage</span>
            <select id="kokoroPreset"><option value="">…</option></select></label>
          <div class="row" style="gap:11px;margin-top:12px;align-items:flex-end">
            <label class="field"><span>Débit <b class="mono" id="kd">${Number(s.kokoroDebit).toFixed(2)}</b></span>
              <input type="range" id="kokoroDebit" min=".7" max="1.4" step=".05" value="${s.kokoroDebit}"></label>
            <button class="btn" id="kokoroEssai" type="button">Écouter</button>
          </div>
        </div>
        ${/* LA VOIX PARLEE. Seules les voix francaises sont proposees, les
              meilleures d'abord. Celles qui ne sont pas sur la machine le
              disent : le texte part chez leur editeur pour etre lu. */''}
        <div id="paroleCfg" ${s.voixMode === 'parole' ? '' : 'hidden'}>
          <label class="field" style="margin-top:12px"><span>Voix</span>
            <select id="paroleVoix"><option value="">chargement des voix…</option></select></label>
          <p class="sub" id="paroleNote" style="margin:4px 0 0;font-size:12px"></p>
          <div class="row" style="gap:11px;margin-top:12px;align-items:flex-end">
            <label class="field"><span>Débit <b class="mono" id="pd">${Number(s.paroleDebit).toFixed(2)}</b></span>
              <input type="range" id="paroleDebit" min=".7" max="1.5" step=".05" value="${s.paroleDebit}"></label>
            <button class="btn" id="paroleEssai" type="button">Écouter</button>
          </div>
        </div>
        <div class="voicepick" id="voicepick" ${s.voixMode !== 'blips' ? 'hidden' : ''}>
          ${VOICES.map(v => `<button data-voice="${v.id}" aria-pressed="${s.blipVoice === v.id}">
            <b>${esc(v.name)}</b><span>${esc(v.hint)}</span></button>`).join('')}
        </div>
        <div class="row" style="gap:11px;margin-top:14px">
          <label class="field" id="blipPitchBox" ${s.voixMode !== 'blips' ? 'hidden' : ''}><span>Hauteur <b class="mono" id="bp">${s.blipPitch}</b></span>
            <input type="range" id="blipPitch" min=".6" max="1.6" step=".05" value="${s.blipPitch}"></label>
          <label class="field"><span>Volume <b class="mono" id="bv">${Math.round(s.blipVolume * 100)}%</b></span>
            <input type="range" id="blipVolume" min="0" max="1" step=".05" value="${s.blipVolume}"></label>
        </div>
        <p class="sub" id="blipHint" style="margin:0;font-size:12px" ${s.voixMode !== 'blips' ? 'hidden' : ''}>Clique un timbre pour l'écouter.</p>
        <h3>Le modèle</h3>
              <p class="sub">Par défaut, aucun modèle : les relances sont scriptées et rien ne quitte cette machine.</p>
      ${segment('chatBackend', 'Backend', BACKENDS, s.chatBackend)}
      <div id="backendCfg"></div>` })}

      ${groupe({ cle: 'mesure', dessin: 'antenne', titre: 'Ce qui te mesure', etat: s.passerelleCle ? 'une clé posée' : 'aucune clé — rien ne peut interroger le site', corps: `
        <h3>La passerelle</h3>
              <p class="sub">
        Une application qui tourne sur ta machine — une guirlande, une lampe, un widget — peut venir
        demander au site ce qu'il a en attente. Elle lit une couleur, une note sur dix, un titre de
        repère. <b>Jamais le journal</b> : pas une phrase écrite, pas un message, pas une lecture.
      </p>
      <div class="field">
        <span>Clé</span>
        <div class="keystate ${s.passerelleCle ? 'stored' : 'none'}" id="passState">
          ${s.passerelleCle
            ? `<b class="mono" id="passCle">${esc(s.passerelleCle)}</b>
               <button class="btn" id="passRefaire" style="padding:2px 9px;font-size:11.5px;margin-left:6px">${ico('refaire', 11)}la remplacer</button>
               <button class="btn" id="passRetirer" style="padding:2px 9px;font-size:11.5px;margin-left:6px">${ico('corbeille', 11)}la retirer</button>`
            : `<b>Aucune clé</b> — rien ne peut interroger le site.
               <button class="btn" id="passCreer" style="padding:2px 9px;font-size:11.5px;margin-left:6px">${ico('plus', 11)}en créer une</button>`}
        </div>
        <p class="faint" style="font-size:11.5px;margin:8px 0 0">
          ${/* La route est nommee ici parce que c'est ce qu'on doit recopier, et
                qu'aller la chercher ailleurs veut dire ouvrir le code. */''}
          L'application interroge <span class="mono">GET /api/machitool/attente</span> et présente la clé
          en <span class="mono">Authorization: Bearer</span>, en <span class="mono">X-Machitool-Cle</span>
          ou en <span class="mono">?cle=</span> — les trois marchent.
          La retirer coupe l'accès tout de suite, sans toucher à ta session.
        </p>
      </div>
        <div class="card qscard" id="qscard"><p class="faint" style="font-size:12.5px;margin:0">Quantified self…</p></div>
        <h3>L'heure</h3>
                <p class="sub">
          « Aujourd'hui » est ta journée à toi, pas celle du serveur. Ton navigateur annonce
          ton fuseau à chaque requête ; voici ce que le serveur en fait.
        </p>
        <div class="fuseau" id="fuseau"><span>vérification…</span></div>
        <p class="sub" style="margin:0;font-size:12.5px">
          Si les deux heures ne concordent pas, une note posée après minuit tombe sur la veille.
          Rien à régler à la main : c'est détecté tout seul, et ça suit tes voyages
          comme le changement d'heure.
        </p>` })}

      ${/*
         * LE CONNECTEUR A SON GROUPE, ET CE N'EST PAS UN RANGEMENT.
         *
         * Il etait sous « Ce qui te mesure », avec la passerelle et le quantified
         * self. Deux raisons de l'en sortir, et la seconde est la vraie.
         *
         * Il n'y est pas a sa place : ce groupe dit ce qui MESURE quelqu'un --
         * une montre, une balance, une guirlande qui vient lire. Le connecteur ne
         * mesure rien : il ECRIT. Le mettre la demandait de lire trois ecrans
         * pour comprendre dans quel sens va le fil.
         *
         * Et surtout : ce groupe est le plus lourd de la page -- il porte la
         * carte du quantified self, qui se remplit apres coup et peut rendre des
         * centaines de series. Y accrocher une chose qu'on vient regler une fois
         * la rendait tributaire de tout ce qui peut mal se passer dedans. Un
         * reglage qu'on ne peut pas atteindre n'existe pas.
         */''}
      ${groupe({ cle: 'connecteur', dessin: 'parler', titre: 'Le connecteur',
                 etat: s.connecteurCle ? 'une clé posée' : 'aucune clé — rien ne peut déposer ici', corps: `
        <p class="sub">
          Une conversation que tu tiens ailleurs — sur Claude, sur ChatGPT, sur ce que tu veux — peut
          déposer une note dans ton carnet. Elle sera relue ici, et ta carte en tiendra compte.
          <b>Ça écrit, ça ne lit pas</b> : rien de ton journal ne part vers le modèle à qui tu parles.
        </p>
        <div class="field">
          <span>Clé</span>
          <div class="keystate ${s.connecteurCle ? 'stored' : 'none'}" id="connState">
            ${s.connecteurCle
              ? `<b class="mono" id="connCle">${esc(s.connecteurCle)}</b>
                 <button class="btn" id="connRefaire" style="padding:2px 9px;font-size:11.5px;margin-left:6px">${ico('refaire', 11)}la remplacer</button>
                 <button class="btn" id="connRetirer" style="padding:2px 9px;font-size:11.5px;margin-left:6px">${ico('corbeille', 11)}la retirer</button>`
              : `<b>Aucune clé</b> — aucune conversation ne peut déposer ici.
                 <button class="btn" id="connCreer" style="padding:2px 9px;font-size:11.5px;margin-left:6px">${ico('plus', 11)}en créer une</button>`}
          </div>
          ${/*
             * L'ADRESSE PORTE LA CLÉ, ET C'EST TOUT CE QU'ON COLLE.
             *
             * Le premier essai séparait les deux — l'adresse ici, la clé dans un
             * en-tête. Sans en-tête, le serveur rendait 401 ; or 401 dans le
             * contrat MCP ne veut pas dire « clé fausse » mais « va
             * t'authentifier ». Claude.ai est parti en découverte OAuth et a
             * rendu « Impossible de s'inscrire auprès du service de connexion ».
             * Un champ à remplir de moins, et plus de dialogue à avoir.
             */''}
          <div class="field" id="connUrl" style="margin-top:12px">
            <span>Adresse à coller</span>
            <div class="keystate ${s.connecteurCle ? 'stored' : 'none'}">
              ${s.connecteurCle
                ? `<b class="mono" id="connLien">${esc(location.origin)}/mcp/${esc(s.connecteurCle)}</b>`
                : '<b>Crée une clé, et l’adresse apparaît.</b>'}
            </div>
            <p class="faint" style="font-size:11.5px;margin:8px 0 0">
              <b>Cette adresse est un secret</b> : elle porte la clé, donc quiconque l'a peut
              écrire dans ton carnet. Elle ne se colle que dans les réglages de ton connecteur.
              La remplacer invalide l'ancienne sur-le-champ, sans toucher à la passerelle.
            </p>
          </div>
        </div>` })}

      ${groupe({ cle: 'notes', dessin: 'suivi', titre: 'Comment tes notes se lisent', etat: `plancher ${s.floorMode === 'relative' ? 'référence − 3' : s.floor} · tenue ${s.sustain} jour${s.sustain > 1 ? 's' : ''}`, corps: `
        <h3>Le plancher</h3>
                <p class="sub">Sous ce seuil, aucune statistique n'est affichée. Uniquement tes entrées passées, brutes.</p>
        <label class="field"><span>Mode</span>
          <select id="floorMode">
            <option value="fixed" ${s.floorMode === 'fixed' ? 'selected' : ''}>Seuil fixe</option>
            <option value="relative" ${s.floorMode === 'relative' ? 'selected' : ''}>Relatif (référence − 3)</option>
          </select></label>
        <label class="field"><span>Seuil fixe</span>
          <input type="number" id="floor" min="0" max="10" step="1" value="${s.floor}"></label>
        <h3>Le retour à la référence</h3>
                <p class="sub">Combien de jours consécutifs au-dessus de la référence comptent comme une vraie remontée.</p>
        <label class="field"><span>Tenue exigée <b class="mono" id="sv">${s.sustain}</b> jour${s.sustain > 1 ? 's' : ''}</span>
          <input type="range" id="sustain" min="1" max="5" step="1" value="${s.sustain}"></label>` })}

      ${groupe({ cle: 'donnees', dessin: 'ranger', titre: 'Tes données', etat: `${S.stats.days} journées notées · ${S.stats.textDays} avec du texte`, corps: `
        <h3>Ce qu'il y a</h3>
                <p class="sub">${S.stats.days} journées notées · ${S.stats.textDays} avec du texte · ${esc(S.stats.firstDate)} → ${esc(S.stats.lastDate)}</p>
        <p class="sub" style="font-size:12.5px">
          Tout est dans un fichier SQLite sur ce disque. Aucun compte, aucun serveur, aucune synchro.
        </p>
        <div style="display:flex;gap:9px;flex-wrap:wrap">
          <button class="btn" id="jsonVoir" aria-expanded="false">${ico('oeil')}Voir le JSON</button>
          <button class="btn" id="export">${ico('sortir')}Télécharger le JSON</button>
          <a class="btn" href="/api/export" target="_blank" rel="noopener">${ico('fleche')}Ouvrir dans un onglet</a>
          <form method="post" action="/logout" style="margin:0"><button class="btn" type="submit">${ico('partir')}Se déconnecter</button></form>
        </div>
        ${/* LE JSON SE LIT ICI, SANS RIEN TÉLÉCHARGER. Une section à la fois
              (journées, messages, repères, ancres), un filtre qui garde les
              objets contenant le mot tapé, et « copier » pour emporter
              exactement ce qu'on voit. Rien ne sort de la machine. */''}
        <div class="jsonvue" id="jsonVue" hidden>
          <div class="jsonbarre">
            <div class="jsononglets" id="jsonOnglets" role="tablist"></div>
            <input type="search" id="jsonFiltre" placeholder="Filtrer (un mot, une date…)" aria-label="Filtrer le JSON">
            <button class="btn" id="jsonCopier">Copier</button>
          </div>
          <p class="sub jsoncompte" id="jsonCompte"></p>
          <pre class="jsonpre mono" id="jsonPre"></pre>
        </div>
        <h3>Sortir la frise et l’année</h3>
        <p class="sub">De quoi travailler le dessin ailleurs, sur de vraies données : une frise se
          règle sur un vrai parcours, pas sur sept repères inventés qui tombent tous bien.</p>
        <p class="sub" style="font-size:12.5px">
          <b>Sans les phrases</b> remplace chaque citation par sa longueur. C’est ce qu’il faut pour
          la mise en page — ce qui compte pour un dessin, c’est combien de signes une ligne doit
          porter, pas ce qu’elle raconte. Les dates, les repères, les heures et les notes y sont
          entiers dans les deux cas.
        </p>
        <div style="display:flex;gap:9px;flex-wrap:wrap">
          <button class="btn" id="exFriseMuet">${ico('sortir')}Sans les phrases</button>
          <button class="btn ghost" id="exFrise">${ico('sortir')}Avec mes phrases</button>
        </div>
        <h3>Rapporter une conversation</h3>
        <p class="sub">Un salon Discord imprimé en PDF, une conversation avec Claude exportée,
          une messagerie — ou un journal, un résumé jour par jour : le modèle le lit, retrouve qui
          parle, le jour et l'heure, et chaque message rejoint « Parler » à sa place — tes phrases comptent dans ta journée, celles des
          autres restent marquées d'où elles viennent.</p>
        <div style="display:flex;gap:10px;flex-wrap:wrap;align-items:flex-end">
          <label class="field" style="margin:0"><span>Fichier PDF ou texte</span>
            <input type="file" id="convFile" accept="application/pdf,.pdf,.txt,text/plain"></label>
        </div>
        <p class="sub" style="font-size:12px;margin:6px 0 0">Une lecture coûte des jetons (le document entier passe au modèle). Rien n'est écrit avant que tu aies vu l'aperçu.</p>
        <div id="convReport"></div>
        <h3>Importer un historique</h3>
                <p class="sub">L'export d'une grille annuelle depuis un tableur : une ligne par mois,
          les notes en colonnes 1 à 31. Les repères d'étalonnage présents dans la feuille sont
          récupérés au passage.</p>
        <label class="field"><span>Fichier CSV</span>
          <input type="file" id="csvFile" accept=".csv,text/csv,text/plain"></label>
        <div id="importReport"></div>
        <h3>Coller des notes déjà écrites</h3>
                <p class="sub">Les notes du tableur donnent les chiffres ; celles-ci donnent les mots.</p>
        <p class="sub" style="font-size:12.5px">
          Chaque journée commence par une date sur sa propre ligne, puis le texte en dessous.
          <span class="mono">2024-03-12</span>, <span class="mono">12/03/2024</span> ou
          <span class="mono">12 mars 2024</span> — le jour avant le mois. Ce qui précède la
          première date est ignoré.
        </p>
        <textarea id="notesPaste" rows="8" placeholder="12 mars 2024&#10;Nuit blanche, je tourne en rond…&#10;&#10;13 mars 2024&#10;Un peu mieux."
          style="width:100%;resize:vertical;background:var(--panel-2);border:1px solid var(--line);
                 border-radius:var(--r);padding:10px 12px;font:13.5px/1.6 var(--sans)"></textarea>
        <div style="display:flex;align-items:center;gap:10px;margin-top:10px;flex-wrap:wrap">
          <button class="btn" id="scanNotes">${ico('loupe')}Analyser</button>
          <span class="sub" style="margin:0">Rien n'est écrit avant que tu aies vu le résultat.</span>
        </div>
        <div id="notesReport"></div>` })}

      ${groupe({ cle: 'effacer', dessin: 'corbeille', titre: 'Effacer', etat: 'sans retour', corps: `<div class="danger">        <p class="sub">Sans retour. Exporte d'abord si tu hésites — c'est le bouton juste au-dessus.</p>
        <div class="wipepick" id="wipePick">
          <button data-portee="notes" aria-pressed="false">
            <b>Les notes</b><span>les chiffres partent, le texte reste</span></button>
          <button data-portee="texte" aria-pressed="false">
            <b>Le texte</b><span>les mots partent, la courbe reste</span></button>
          <button data-portee="tout" aria-pressed="false">
            <b>Tout</b><span>journées, texte, repères, jalons</span></button>
        </div>
        <div id="wipeConfirm"></div></div>` })}

      ${/* Le texte long du mode privé : le bouton est en haut, l'explication
            ici, pour qui veut savoir ce qu'il éteint exactement. */''}
      ${groupe({ cle: 'ecran', dessin: 'oeil', titre: "Montrer l'écran", etat: s.pudique ? 'mode privé actif' : 'mode privé éteint', corps: `        <p class="sub">
          Partager son écran, c'est montrer à quelqu'un d'autre un journal écrit pour soi.
          Le mode privé éteint les <b>mots</b> et garde les <b>formes</b> : tes messages,
          tes journées, tes notes rangées, les noms des mécanismes et des repères deviennent
          des traces illisibles ; les notes, la grille, les couleurs, les courbes et les amas
          de ta carte restent. L'application se montre entière, sans que personne puisse la lire.
        </p>
        ${pudMarkup()}
        ${segment('fondAnime', 'Le fond animé', [
          { id: 'oui', label: 'animé', note: 'le décor qui suit la conversation' },
          { id: 'non', label: 'éteint', note: 'plus léger pour la machine' }
        ], s.fondAnime !== false, { bool: true })}
        ${Ambiance.raison && s.fondAnime !== false ? `<p class="sub" style="margin:-4px 0 0;font-size:12.5px;color:var(--warn)">
          Éteint sur cet appareil : ${esc(Ambiance.raison)}.${Ambiance.raison.includes('sans carte graphique') ? ''
            : ' Remets « animé » pour réessayer.'}</p>` : ''}
        <p class="sub" style="margin:0;font-size:12.5px">
          Ça ne change rien à ce qui est enregistré — c'est un rideau, pas une gomme.
          <b>Toi non plus</b> tu ne peux plus lire pendant ce temps : c'est ce qui fait
          qu'il n'y a rien à oublier de recacher.
        </p>` })}
    </div>`;

  /*
   * UN SEUL ÉCOUTEUR POUR TOUTES LES RANGÉES, POSÉ SUR LE BLOC.
   *
   * Le bloc est reconstruit d'un coup ; les boutons qu'il contient ne
   * survivent pas au rendu suivant. Un écouteur par bouton serait donc à
   * raccrocher à chaque fois, et c'est autant d'occasions d'en oublier un --
   * la panne la plus longue à comprendre, parce qu'un bouton qui ne fait
   * rien s'affiche normalement.
   *
   * L'état repart de ce que le serveur a RÉELLEMENT enregistré, pas de ce
   * qu'on vient de cliquer : si l'enregistrement échoue, le bouton ne doit
   * pas mentir en restant allumé.
   */
  $('.reglages')?.addEventListener('click', async e => {
    const b = e.target.closest('.segm button[data-val]');
    if (!b) return;
    const rangee = b.closest('[data-segm]');
    const cle = rangee.dataset.segm;
    if (b.getAttribute('aria-pressed') === 'true') return;   // déjà choisi
    const bool = rangee.dataset.bool === '1';
    const versBase = v => bool ? v === 'oui' : v;
    const versBouton = v => bool ? (v ? 'oui' : 'non') : v;
    const avant = [...rangee.querySelectorAll('button')].map(x => x.getAttribute('aria-pressed'));
    for (const x of rangee.querySelectorAll('button')) x.disabled = true;
    try {
      const s2 = await saveSettings({ [cle]: versBase(b.dataset.val) });
      for (const x of rangee.querySelectorAll('button'))
        x.setAttribute('aria-pressed', String(x.dataset.val === versBouton(s2[cle])));
      if (cle === 'chatBackend') return renderBackendCfg();
      // Rallumé à la main : on oublie que cet appareil n'avait pas suivi.
      if (cle === 'fondAnime') { appliquerFond({ forcer: s2.fondAnime !== false }); renderSettings(); }
    } catch (err) {
      [...rangee.querySelectorAll('button')].forEach((x, i) => x.setAttribute('aria-pressed', avant[i]));
      toast(err.message);
    } finally {
      for (const x of rangee.querySelectorAll('button')) x.disabled = false;
    }
  });

  renderBackendCfg();
  montrerFuseau();

  const bind = (id, key, ev = 'change', get = el => el.value) =>
    $('#' + id)?.addEventListener(ev, async e => { await saveSettings({ [key]: get(e.target) }); });

  bind('petName', 'petName', 'change');
  bind('floorMode', 'floorMode');
  bind('floor', 'floor', 'change', el => Number(el.value));
  bind('blipEnabled', 'blipEnabled', 'change', el => el.checked);
  $('#sustain')?.addEventListener('change', async e => { await saveSettings({ sustain: Number(e.target.value) }); renderSettings(); });

  wireVoixParlee();

  $('#voicepick')?.addEventListener('click', async e => {
    const b = e.target.closest('[data-voice]');
    if (!b) return;
    await saveSettings({ blipVoice: b.dataset.voice });
    for (const x of $('#voicepick').children) x.setAttribute('aria-pressed', String(x === b));
    Blip.preview(b.dataset.voice, S.settings);      // le clic autorise l'audio
  });
  $('#blipPitch')?.addEventListener('input', async e => {
    $('#bp').textContent = e.target.value;
    await saveSettings({ blipPitch: Number(e.target.value) });
  });
  $('#blipPitch')?.addEventListener('change', () => Blip.preview(S.settings.blipVoice, S.settings));
  $('#blipVolume')?.addEventListener('input', async e => {
    $('#bv').textContent = Math.round(e.target.value * 100) + '%';
    await saveSettings({ blipVolume: Number(e.target.value) });
  });
  $('#blipVolume')?.addEventListener('change', () => Blip.preview(S.settings.blipVoice, S.settings));

  // Surtout PAS renderSettings() ici : il reconstruit l'innerHTML de la vue,
  // donc détruit et recrée le <select> pendant que son menu natif est encore
  // ouvert. Le navigateur rouvrait alors le popup sur l'élément neuf, la
  // sélection repartait, et le menu clignotait sans fin. On ne redessine que
  // le bloc qui dépend réellement du choix.
  $('#wipePick')?.addEventListener('click', e => {
    const b = e.target.closest('button[data-portee]');
    if (!b) return;
    const portee = b.dataset.portee;
    for (const x of $('#wipePick').querySelectorAll('button')) {
      x.setAttribute('aria-pressed', String(x === b));
    }
    const quoi = { notes: 'toutes tes notes', texte: 'tout ton texte', tout: 'tout ton journal' }[portee];
    // Un mot à retaper, pas une case à cocher : c'est la seule action de
    // l'application qui détruise des années sans retour, et un bouton seul se
    // clique par réflexe.
    $('#wipeConfirm').innerHTML = `
      <div class="wipeask">
        <p>Pour effacer <b>${quoi}</b>, tape <b class="mono">SUPPRIMER</b> ci-dessous.</p>
        <div class="wipefield">
          <input type="text" id="wipeWord" autocomplete="off" spellcheck="false" placeholder="SUPPRIMER">
          <button class="btn danger" id="wipeGo" disabled>${ico('corbeille')}Effacer</button>
        </div>
      </div>`;
    const mot = $('#wipeWord'), go = $('#wipeGo');
    mot.focus();
    mot.addEventListener('input', () => { go.disabled = mot.value.trim() !== 'SUPPRIMER'; });
    go.addEventListener('click', async () => {
      go.disabled = true; go.textContent = 'Effacement…';
      try {
        const r = await api('/api/wipe', { portee, confirm: mot.value.trim() });
        S = await api('/api/state');
        SERIES = null;
        syncHeader();
        renderSettings();
        const n = Object.values(r.compte).reduce((a, b) => a + b, 0);
        toast(n ? `${n} lignes effacées · ${r.restant.days} journées restantes` : 'Rien à effacer');
      } catch (err) {
        go.disabled = false; go.textContent = 'Réessayer';
        toast(err.message);
      }
    });
  });

  $('#spritepick').addEventListener('click', async e => {
    const b = e.target.closest('[data-sprite]');
    if (!b) return;
    await saveSettings({ petSprite: b.dataset.sprite });
    monterPet();                        // le compagnon vit dans le rail, pas dans la vue
    renderSettings();
  });

  $('#petFile').addEventListener('change', e => {
    const f = e.target.files?.[0];
    if (!f) return;
    if (f.size > 3 * 1024 * 1024) return toast('Image trop lourde (max 3 Mo)');
    const r = new FileReader();
    r.onload = async () => {
      await saveSettings({ petImage: r.result, petSprite: 'custom' });
      renderSettings();
      toast('Compagnon mis à jour');
    };
    r.readAsDataURL(f);
  });

  $('#scanNotes')?.addEventListener('click', async e => {
    // capture AVANT le await : le DOM vide currentTarget des que le handler rend
    // la main, ce qui arrive au premier await d'une fonction async.
    const b = e.currentTarget;
    const texte = $('#notesPaste')?.value ?? '';
    if (!texte.trim()) { toast('Colle d\'abord tes notes.'); return; }
    b.disabled = true; b.textContent = 'Analyse…';
    try {
      const r = await api('/api/import-notes', { text: texte });
      NOTES_PASTE = texte;
      drawNotesPreview(r.preview);
    } catch (err) {
      $('#notesReport').innerHTML = `<p class="sub" style="color:var(--warn);margin:12px 0 0">${esc(err.message)}</p>`;
    } finally {
      b.disabled = false; b.textContent = 'Analyser';
    }
  });

  wireImportConversation();

  $('#csvFile')?.addEventListener('change', async e => {
    const f = e.target.files?.[0];
    if (!f) return;
    if (f.size > 8 * 1024 * 1024) return toast('Fichier trop lourd (max 8 Mo)');
    let csv;
    try { csv = await f.text(); } catch (err) { return toast('Lecture impossible'); }
    IMPORT_CSV = csv;
    const box = $('#importReport');
    box.innerHTML = '<p class="sub" style="margin:12px 0 0">Analyse…</p>';
    try {
      const { preview } = await api('/api/import', { csv });
      drawImportPreview(preview);
    } catch (err) {
      box.innerHTML = `<p class="sub" style="margin:12px 0 0;color:var(--danger)">${esc(err.message)}</p>`;
    }
  });

  for (const [id, phrases] of [['exFriseMuet', 0], ['exFrise', 1]]) {
    $('#' + id)?.addEventListener('click', async e => {
      const b = e.currentTarget;
      b.disabled = true;
      try {
        const d = await api(`/api/export/frise?jours=60&phrases=${phrases}`);
        const url = URL.createObjectURL(new Blob([JSON.stringify(d, null, 1)],
                                                 { type: 'application/json' }));
        const a = document.createElement('a');
        a.href = url;
        a.download = `frise-${S.today}${phrases ? '' : '-sans-phrases'}.json`;
        a.click();
        URL.revokeObjectURL(url);
      } catch (err) { toast(`L’export a échoué : ${err.message}`); }
      finally { b.disabled = false; }
    });
  }
  wireJsonVue();

  $('#export').addEventListener('click', async () => {
    const data = await api('/api/export');
    const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = `braindebugger-${S.today}.json`;
    a.click();
    URL.revokeObjectURL(url);
  });
}

/*
 * ==================================================================
 *  UN CHOIX FERMÉ DE TROIS OPTIONS N'EST PAS UN MENU DÉROULANT.
 *
 * Ces réglages étaient des `<select>`. Sur au moins une machine, le menu
 * natif du compagnon s'ouvrait et se refermait sans qu'on puisse cliquer
 * dedans -- panne que je n'ai pas su reproduire ici, ni sur base vide, ni
 * sur quatre ans de journal, ni avec un quart de seconde de latence. Un
 * menu natif est un objet du système d'exploitation : ce qu'il fait ne se
 * décide pas dans cette page, et donc ça ne se corrige pas depuis cette
 * page non plus.
 *
 * D'où la sortie : ne plus s'en servir. Trois options, trois boutons, tout
 * visible d'un coup. Le geste devient un clic au lieu de deux, on voit ce
 * qu'on ne choisit pas -- ce qui compte ici, parce que la question qu'on se
 * pose devant ce réglage est « lequel est moins cher », pas « lequel est
 * sélectionné » -- et il ne reste plus rien qui puisse s'ouvrir ni se
 * refermer.
 *
 * L'application faisait déjà ça pour la tête du compagnon (`#spritepick`) :
 * ce n'est pas une invention, c'est la règle de la maison appliquée là où
 * elle manquait.
 * ==================================================================
 */
const BACKENDS = [
  { id: 'scripted',  label: 'aucun modèle', note: 'relances scriptées, hors-ligne' },
  { id: 'anthropic', label: 'Claude',       note: 'API Anthropic' },
  { id: 'ollama',    label: 'Ollama',       note: 'sur cette machine' }
];

const PENSEES = [
  { id: 'non', label: 'répond d’un trait',  note: 'moins cher, et la réponse entière tient' },
  { id: 'oui', label: 'réfléchit d’abord',  note: 'plus juste sur une question difficile' }
];

const EFFORTS = [
  { id: 'low',    label: 'bas',    note: 'répond vite' },
  { id: 'medium', label: 'moyen',  note: '' },
  { id: 'high',   label: 'élevé',  note: 'réfléchit plus, répond moins vite' }
];

/*
 * `bool` : le reglage vaut vrai ou faux en base, pas « oui » ou « non ».
 * La rangee garde des identifiants lisibles et la conversion se fait au seul
 * endroit qui touche a la base -- la delegation. Stocker la chaine « oui »
 * dans un reglage booleen marcherait aujourd'hui et casserait le jour ou
 * quelqu'un ecrit `if (s.chatPensee)` : « non » est vrai.
 */
const segment = (id, titre, options, valeur, { bool = false } = {}) => `<div class="field">
  <span>${esc(titre)}</span>
  <div class="segm" data-segm="${id}"${bool ? ' data-bool="1"' : ''} role="group" aria-label="${esc(titre)}">
    ${options.map(o => `<button type="button" data-val="${esc(o.id)}" aria-pressed="${
      o.id === (bool ? (valeur ? 'oui' : 'non') : valeur)}">
      <b>${esc(o.label)}</b>${o.note ? `<i>${esc(o.note)}</i>` : ''}
    </button>`).join('')}
  </div>
</div>`;

/*
 * LA LISTE DES MODÈLES NE CHANGE PAS ENTRE DEUX PEINTURES.
 *
 * Elle était relue à chaque rendu du panneau. Sur un serveur distant, cet
 * aller-retour dure le temps du réseau, et PENDANT ce temps le bloc est
 * vide : les trois réglages du modèle disparaissent puis reviennent. C'est
 * exactement l'état qu'une capture d'écran a attrapé -- « Backend » seul,
 * plus rien en dessous. Le serveur rend une constante ; on la garde.
 */
let MODELES_CONNUS = null;
async function lireModeles() {
  if (MODELES_CONNUS) return MODELES_CONNUS;
  try { MODELES_CONNUS = await api('/api/models'); }
  catch { return { models: [], hasEnvKey: false }; }   // sans mémoriser l'échec
  return MODELES_CONNUS;
}

/** La carte « La voix » : le choix du mode, et les réglages de la voix parlée. */
function wireVoixParlee() {
  const cfg = $('#paroleCfg'), sel = $('#paroleVoix'), note = $('#paroleNote');
  if (!cfg || !sel) return;

  const dire = v => !v ? 'Aucune voix française sur ce navigateur.'
    : v.localService ? 'Voix installée sur cette machine : le texte ne sort pas.'
    : 'Voix en ligne : pour la lire, le navigateur envoie le texte à son éditeur (Google, Microsoft…).';

  Parole.voix().then(toutes => {
    const fr = classerVoix(toutes);
    const defaut = voixParDefaut(toutes);
    if (!fr.length) { sel.innerHTML = '<option value="">aucune voix française</option>'; note.textContent = dire(null); return; }
    sel.innerHTML = `<option value="">la meilleure voix locale${defaut ? ` (${esc(defaut.name)})` : ''}</option>`
      + fr.map(v => `<option value="${esc(v.voiceURI)}" ${v.voiceURI === S.settings.paroleVoix ? 'selected' : ''}>
          ${esc(v.name)}${v.localService ? '' : ' — en ligne'}</option>`).join('');
    const choisie = fr.find(v => v.voiceURI === S.settings.paroleVoix) ?? defaut;
    note.textContent = dire(choisie);
  });

  sel.addEventListener('change', async () => {
    await saveSettings({ paroleVoix: sel.value });
    const toutes = await Parole.voix();
    note.textContent = dire(toutes.find(v => v.voiceURI === sel.value) ?? voixParDefaut(toutes));
    Parole.essayer(S.settings);
  });

  $('#paroleDebit')?.addEventListener('input', e => { $('#pd').textContent = Number(e.target.value).toFixed(2); });
  $('#paroleDebit')?.addEventListener('change', async e => {
    await saveSettings({ paroleDebit: Number(e.target.value) });
    Parole.essayer(S.settings);
  });
  $('#paroleEssai')?.addEventListener('click', () => Parole.essayer(S.settings));

  // Kokoro : ce que le serveur sait faire, et sinon ce qu'il manque, en clair.
  api('/api/voix/kokoro').then(k => {
    $('#kokoroPreset').innerHTML = k.presets.map(p =>
      `<option value="${esc(p.id)}" ${p.id === (S.settings.kokoroPreset || k.defaut) ? 'selected' : ''}>${esc(p.nom)}</option>`).join('');
    $('#kokoroEtat').innerHTML = k.disponible
      ? `Calculée sur cette machine, ${k.calcul ? `par ta <b>${esc(k.calcul)}</b>` : `sur ta carte graphique si elle répond, sinon le processeur`} : le texte ne sort pas.`
      : `<span style="color:var(--warn)">Pas encore installée — il manque ${esc(k.manque.join(', '))}.</span>
         Dans le dossier de l'application : <span class="mono">npm install</span> puis
         <span class="mono">npm run voix:installer</span> (~350 Mo, une fois), et redémarre.
         En attendant, c'est la voix du navigateur qui parle.`;
  }).catch(() => {});
  $('#kokoroPreset')?.addEventListener('change', async e => {
    await saveSettings({ kokoroPreset: e.target.value });
    Parole.essayer(S.settings);
  });
  $('#kokoroDebit')?.addEventListener('input', e => { $('#kd').textContent = Number(e.target.value).toFixed(2); });
  $('#kokoroDebit')?.addEventListener('change', async e => {
    await saveSettings({ kokoroDebit: Number(e.target.value) });
    Parole.essayer(S.settings);
  });
  $('#kokoroEssai')?.addEventListener('click', () => Parole.essayer(S.settings, 'Bonsoir. Je suis là, si vous voulez me raconter votre journée.'));

  for (const b of document.querySelectorAll('[data-voixmode]')) {
    b.addEventListener('click', async () => {
      const mode = b.dataset.voixmode;
      await saveSettings({ voixMode: mode });
      for (const x of document.querySelectorAll('[data-voixmode]')) x.setAttribute('aria-pressed', String(x === b));
      cfg.hidden = mode !== 'parole';
      $('#kokoroCfg').hidden = mode !== 'kokoro';
      for (const id of ['#voicepick', '#blipPitchBox', '#blipHint']) { const el = $(id); if (el) el.hidden = mode !== 'blips'; }
      // Le clic autorise l'audio : c'est le moment de faire entendre le choix.
      if (mode === 'blips') { Parole.stop(); Blip.preview(S.settings.blipVoice, S.settings); }
      else Parole.essayer(S.settings);
    });
  }
}

/*
 * LE VISUALISEUR DU JSON, DANS « TES DONNÉES ».
 *
 * L'export ne se lisait qu'en le téléchargeant puis en l'ouvrant ailleurs. Ici
 * on le lit sur place : une section à la fois, un filtre, et « copier » qui
 * emporte exactement les objets affichés. L'affichage est plafonné pour que la
 * page reste fluide sur des années de messages ; la copie, elle, prend tout ce
 * que le filtre garde.
 */
const JSON_SECTIONS = [
  ['entries', 'Journées'], ['messages', 'Messages'], ['events', 'Repères'], ['anchors', 'Ancres'],
  ['demandesNote', 'Chiffres demandés'],
];
const JSON_AFFICHES = 400;
const sansAccent = s => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

function wireJsonVue() {
  const btn = $('#jsonVoir'), vue = $('#jsonVue');
  if (!btn || !vue) return;
  const etat = { data: null, section: 'entries', filtre: '', gardes: [] };

  const dessiner = () => {
    $('#jsonOnglets').innerHTML = JSON_SECTIONS.map(([cle, nom]) =>
      `<button role="tab" data-jsonsection="${cle}" aria-selected="${etat.section === cle}">
        ${nom} <span class="faint">${(etat.data[cle] ?? []).length}</span></button>`).join('');
    const tout = etat.data[etat.section] ?? [];
    const f = sansAccent(etat.filtre.trim());
    etat.gardes = f ? tout.filter(x => sansAccent(JSON.stringify(x)).includes(f)) : tout;
    const vus = etat.gardes.slice(0, JSON_AFFICHES);
    $('#jsonCompte').textContent = `${etat.gardes.length} objet${etat.gardes.length > 1 ? 's' : ''}`
      + (f ? ` sur ${tout.length}` : '')
      + (etat.gardes.length > vus.length ? ` · ${vus.length} affichés (« Copier » prend tout)` : '');
    $('#jsonPre').textContent = JSON.stringify(vus, null, 2);
  };

  btn.addEventListener('click', async () => {
    const ouvrir = vue.hidden;
    vue.hidden = !ouvrir;
    btn.setAttribute('aria-expanded', String(ouvrir));
    if (!ouvrir || etat.data) return;
    $('#jsonPre').textContent = 'Chargement…';
    try { etat.data = await api('/api/export'); }
    catch (err) { $('#jsonPre').textContent = err.message; return; }
    dessiner();
  });

  $('#jsonOnglets').addEventListener('click', e => {
    const o = e.target.closest('[data-jsonsection]');
    if (!o || !etat.data) return;
    etat.section = o.dataset.jsonsection;
    dessiner();
  });

  let deb;
  $('#jsonFiltre').addEventListener('input', e => {
    clearTimeout(deb);
    deb = setTimeout(() => { etat.filtre = e.target.value; if (etat.data) dessiner(); }, 200);
  });

  $('#jsonCopier').addEventListener('click', async () => {
    if (!etat.data) return;
    try {
      await navigator.clipboard.writeText(JSON.stringify(etat.gardes, null, 2));
      toast(`${etat.gardes.length} objet${etat.gardes.length > 1 ? 's' : ''} copié${etat.gardes.length > 1 ? 's' : ''}`);
    } catch { toast('Copie refusée par le navigateur — sélectionne le texte à la main.'); }
  });
}

async function renderBackendCfg() {
  const s = S.settings;
  const el = $('#backendCfg');
  if (!el) return;

  // Ce qui sort de la machine doit être relu à chaque changement de backend,
  // pas une seule fois à la première lecture : il vit donc dans le bloc qui se
  // redessine, pas dans le markup figé de la vue.
  const SORTIE_ANTHROPIC = `<p class="sub" style="margin:12px 0 0;font-size:12.5px;color:var(--warn)">
    Dans ce mode, <b>le texte de tes conversations part chez Anthropic</b>. Tes notes, tes
    statistiques et tes journées chiffrées ne bougent pas : le Miroir est du calcul et
    de la recherche, il ne fait aucun appel réseau. Seul ce que tu écris dans le chat sort d'ici.
  </p>`;

  /*
   * CE QUI SORT DU MENU DE MA CARTE — POUR TOUS LES MODES, PAS SEULEMENT CELUI
   * D'ANTHROPIC.
   *
   * Ces deux boutons vivaient dans la branche `anthropic`. Le backend par
   * défaut est `scripted` : quelqu'un qui n'a jamais mis de clé — c'est-à-dire
   * le cas normal à l'installation — n'avait donc AUCUN moyen d'atteindre
   * « Ranger les soirées sur les journées vécues », qui est gratuit, ne fait
   * appel à aucun modèle, et corrige précisément l'historique ancien. La même
   * faute que le `return` documenté plus bas, sous une autre forme : une
   * fonction utile enfermée dans une branche qui n'a rien à voir avec elle.
   *
   * Rare, à la main, avec sa raison d'être écrite à côté : on ne propose pas un
   * bouton sans dire quand s'en servir, ni ce qu'il coûte. Le coût, lui, dépend
   * bien du mode — c'est la seule chose qui reste conditionnelle ici.
   */
  const COUT_RELECTURE = s.chatBackend === 'anthropic'
    ? "chaque journée écrite, pas l'échantillon — jusqu'à un dollar environ, rendu dans l'heure."
    : "chaque journée écrite, pas l'échantillon — sur ton modèle à toi, sans rien envoyer chez Anthropic.";
  const OUTILS_JOURNAL = `
    <div class="field" style="margin-top:14px">
      <span>Relire tout le journal</span>
      <div style="display:flex;align-items:center;gap:10px;margin-top:6px;flex-wrap:wrap">
        <button class="btn" data-lire-tout>${ico('oeil')}Relire tout, en fond</button>
        <span class="sub" style="margin:0;font-size:12px">${COUT_RELECTURE}</span>
      </div>
      <p class="sub" style="margin:6px 0 0;font-size:12px">
        Quand s'en servir : quand la carte semble à côté de ce que tu as écrit depuis longtemps,
        ou après une lecture de fond qui n'a pas abouti. Quand l'application change de façon de
        lire, cette relecture part toute seule — tu n'as rien à faire.
      </p>
    </div>
    <div class="field" style="margin-top:14px">
      <span>Ranger les soirées sur les journées vécues</span>
      <div style="display:flex;align-items:center;gap:10px;margin-top:6px;flex-wrap:wrap">
        <button class="btn" data-ranger-nuits>${ico('lune')}Ranger tout le journal</button>
        <span class="sub" style="margin:0;font-size:12px">gratuit, sans modèle, sans risque à refaire.</span>
      </div>
      <p class="sub" style="margin:6px 0 0;font-size:12px">
        Une journée finit au coucher, pas à minuit : chaque soirée rejoint la journée qu'elle
        terminait, d'après tes nuits. Ça se fait seul au fil des jours ; ce bouton ne sert
        qu'une fois, pour l'historique ancien, si des soirées d'il y a des mois sont restées
        sur le lendemain.
      </p>
    </div>`;

  if (s.chatBackend === 'anthropic') {
    const info = await lireModeles();
    el.innerHTML = `<div class="row">
      ${/* DEUX MODÈLES, PARCE QUE C'EST DEUX MÉTIERS. Le compagnon tient une
            conversation du soir, quarante fois par jour ; la lecture relit
            quatre ans de journal, une fois par semaine. C'est la seule tâche du
            produit où l'intelligence se voit vraiment, et la seule qui mérite
            le modèle le plus cher. */''}
      ${segment('anthropicModelChat', 'Le compagnon', info.models, s.anthropicModelChat)}
      ${segment('anthropicModel', 'La lecture de fond', info.models, s.anthropicModel)}
      ${segment('anthropicEffort', 'Effort', EFFORTS, s.anthropicEffort)}
      ${/* CE RÉGLAGE-LÀ EST LE POSTE DE DÉPENSE. La réflexion se facture en
            sortie, et la sortie fait la quasi-totalité de la facture d'une
            soirée. Il est ici, à côté du modèle, parce que c'est la même
            question posée deux fois : combien on met dans une phrase. */''}
      ${/* Sur un modèle dont la réflexion ne s'éteint pas, le choix n'existe
            plus : on le dit, plutôt que d'afficher un bouton qui promet une
            économie qu'il ne fait pas. Le réglage reste en base, intact, pour
            le jour où l'on revient à un modèle qui l'entend. */''}
      ${info.models.find(m => m.id === s.anthropicModelChat)?.penseToujours
        ? `<div class="field"><span>Sa façon de répondre</span>
             <p class="faint" style="font-size:12px;margin:4px 0 0">Il réfléchit toujours avant de répondre :
             ce modèle ne permet pas de l’éteindre. C’est l’effort, juste au-dessus, qui règle combien
             — et donc ce que ça coûte.</p></div>`
        : segment('chatPensee', 'Sa façon de répondre', PENSEES, s.chatPensee, { bool: true })}
    </div>
    <div class="field">
      <span>Clé API</span>
      <div class="keystate ${s.keySource}" id="keyState">
        ${s.keySource === 'env'
          ? `<b>Fournie par l'environnement</b> — variable <code>ANTHROPIC_API_KEY</code>. Rien à faire.
             ${s.hasStoredKey ? `Une clé traîne aussi en base ; elle est ignorée.
               <button class="btn" id="clearKey" style="padding:2px 9px;font-size:11.5px;margin-left:6px">${ico('corbeille', 11)}l'effacer</button>` : ''}`
          : s.keySource === 'stored'
            ? `<b>Enregistrée dans l'app</b> — elle n'est jamais renvoyée au navigateur.
               <button class="btn" id="clearKey" style="padding:2px 9px;font-size:11.5px;margin-left:6px">${ico('corbeille', 11)}effacer</button>`
            : `<b>Aucune clé</b> — le compagnon reste en mode hors-ligne.`}
      </div>
      ${/* PAS UN CHAMP MOT DE PASSE : le navigateur y versait tout seul un mot
            de passe enregistré, qui s'enregistrait, redessinait la page, et se
            reversait — une boucle. Un champ texte masqué, que les gestionnaires
            de mots de passe laissent tranquille. */''}
      <input type="text" id="apiKey" name="bd-anthropic-key" value="" autocomplete="off" spellcheck="false"
        autocapitalize="off" data-lpignore="true" data-1p-ignore data-bwignore data-form-type="other"
        style="-webkit-text-security:disc"
        placeholder="${s.keySource === 'none' ? 'sk-ant-… — colle ta clé ici' : 'sk-ant-… — pour la remplacer'}">
      <p class="faint" style="font-size:11.5px;margin:6px 0 0">
        Sur un serveur, préfère la variable d'environnement : la clé ne passe alors jamais par la base,
        et elle l'emporte sur toute clé collée ici — sur une instance à plusieurs comptes, c'est celle
        de l'hébergeur qui doit servir. Sans variable, la clé collée ici prend le relais.
      </p>
      <div style="display:flex;align-items:center;gap:10px;margin-top:11px;flex-wrap:wrap">
        <button class="btn" id="testKey">${ico('cle')}Tester la clé</button>
        <span id="keyResult" class="sub" style="margin:0"></span>
      </div>
    </div>
    <label class="field"><span>Mémoire — <b class="mono">${s.memoryDays}</b> journée${s.memoryDays > 1 ? 's' : ''} passée${s.memoryDays > 1 ? 's' : ''} transmise${s.memoryDays > 1 ? 's' : ''}${
      poidsMemoireDit()}</span>
      <input type="range" id="memoryDays" min="0" max="30" step="1" value="${s.memoryDays}"></label>
    <p class="sub" style="margin:0;font-size:12px">
      Ce qui donne la continuité : sans mémoire, il repart de zéro chaque soir. Seul le
      <b>texte</b> de ces journées est transmis — jamais tes notes, jamais tes statistiques.
      À 0, il ne connaît que la conversation du jour.
    </p>
    <label class="field" style="margin-top:14px"><span>
      <input type="checkbox" id="carnetMemoire" ${s.carnetMemoire !== false ? 'checked' : ''}
             style="width:auto;margin-right:7px">
      Lui transmettre les notes que tu lui as données</span></label>
    <p class="sub" style="margin:0;font-size:12px">
      ${CARNET.compte?.total
        ? `Les ${Math.min(12, CARNET.compte.total)} dernières des ${CARNET.compte.total} notes rangées sont transmises, tronquées.`
        : "Tu ne lui as encore rien donné à ranger."}
      Il peut aller chercher les autres lui-même quand la conversation y touche.
      Décocher les retire du contexte sans rien effacer.
      <br>Hors ligne, le compagnon n'a ni tes journées ni tes notes.
    </p>
    <label class="field" style="margin-top:14px"><span>
      <input type="checkbox" id="prisesMemoire" ${s.prisesMemoire !== false ? 'checked' : ''}
             style="width:auto;margin-right:7px">
      Lui transmettre ce qui a de la prise</span></label>
    <p class="sub" style="margin:0;font-size:12px">
      Les comptages de « Ce qui a de la prise » — les jours, ce qui vient avant, et les phrases
      que <b>tu as écrites</b>. Il n'ouvre jamais le sujet de lui-même&nbsp;; il a les nombres
      quand c'est toi qui en parles. Décocher les retire du contexte sans rien effacer.
    </p>
    <label class="field" style="margin-top:14px"><span>
      <input type="checkbox" id="lectureEnLot" ${s.lectureEnLot !== false ? 'checked' : ''}
             style="width:auto;margin-right:7px">
      La lecture de fond part en tâche de fond</span></label>
    <p class="sub" style="margin:0;font-size:12px">
      Elle part toute seule quand sept journées ou notes de plus ont été écrites depuis la dernière
      lecture ; l'écran garde la lecture précédente affichée, et personne ne la regarde apparaître.
      En tâche de fond elle rend <b>dans l'heure</b> au lieu de deux minutes, et coûte <b>moitié moins</b>.
      <br>« relire » reste immédiat : quand tu cliques, tu la regardes se faire.
      Décochée, la lecture complète ci-dessous part aussi en direct, au plein tarif.
    </p>
    <label class="field" style="margin-top:14px"><span>
      <input type="checkbox" id="sansEnveloppe" ${s.sansEnveloppe ? 'checked' : ''}
             style="width:auto;margin-right:7px">
      Retirer l'enveloppe de jetons</span></label>
    <p class="sub" style="margin:0;font-size:12px">
      L'enveloppe existe parce que d'habitude c'est la clé de l'hébergeur qui règle : à zéro,
      le compagnon retombe hors-ligne au lieu de couper quelqu'un au milieu d'une phrase.
      Sur ton propre journal, avec ta propre clé, elle ne protège de rien.
      <br>Décochée, il n'y a plus de plafond et plus de repli.
      <b>Le compte des jetons continue</b> — c'est même tout ce qu'il reste pour savoir
      ce que ça coûte.
    </p>` + SORTIE_ANTHROPIC;
  } else if (s.chatBackend === 'ollama') {
    el.innerHTML = `<div class="row">
      <label class="field"><span>URL Ollama</span><input type="text" id="ollamaUrl" value="${esc(s.ollamaUrl)}"></label>
      <label class="field"><span>Modèle</span><input type="text" id="ollamaModel" value="${esc(s.ollamaModel)}"></label>
    </div>`;
  } else if (s.chatBackend === 'openai') {
    el.innerHTML = `<div class="row">
      <label class="field"><span>URL de base</span><input type="text" id="apiUrl" placeholder="https://api.exemple.com/v1" value="${esc(s.apiUrl)}"></label>
      <label class="field"><span>Modèle</span><input type="text" id="apiModel" value="${esc(s.apiModel)}"></label>
    </div>
    <label class="field"><span>Clé API</span><input type="password" id="apiKey" value="${esc(s.apiKey)}"></label>`;
  } else { el.innerHTML = ''; }
  el.innerHTML += OUTILS_JOURNAL;

  /*
   * PAS DE `return` ICI, ET C'EST UNE CORRECTION.
   *
   * Il y en avait un dans la branche « aucun modèle », et il quittait
   * renderSettings() tout entier -- pas seulement le bloc du backend. Tout ce
   * qui suit dans cette fonction restait donc SANS GESTIONNAIRE dans le mode
   * hors-ligne : la clé de la passerelle ne se créait pas, la lecture en lot ne
   * se cochait pas, le carnet ne se retirait pas du contexte. Les boutons
   * s'affichaient normalement et ne faisaient rien -- la panne la plus longue à
   * comprendre, parce qu'il n'y a rien à voir.
   *
   * Et c'était le mode exactement le plus concerné : quelqu'un qui tient à ce
   * que rien ne sorte de sa machine est le premier à vouloir brancher une
   * application locale.
   *
   * Tous les branchements ci-dessous passent par `?.`, donc l'absence des
   * champs du backend ne casse rien.
   */
  for (const id of ['ollamaUrl', 'ollamaModel']) {
    $('#' + id)?.addEventListener('change', async e => { await saveSettings({ [id]: e.target.value }); });
  }

  /*
   * LA CLÉ, SANS BOUCLE. Le champ est vide en permanence : une chaîne vide
   * n'efface pas la clé enregistrée (l'effacement passe par le bouton). On
   * n'enregistre que ce qui a la forme d'une clé (« sk-ant-… »), une seule
   * fois par valeur, et on repeint le cadre de la clé — pas toute la page :
   * `renderSettings()` refermait et rouvrait les groupes sous les doigts, et
   * un navigateur qui remplit le champ tout seul relançait le tout sans fin.
   */
  const peindreCle = () => {
    const st = S.settings, el = $('#keyState');
    if (!el) return;
    el.className = `keystate ${st.keySource}`;
    el.innerHTML = st.keySource === 'env'
      ? `<b>Fournie par l'environnement</b> — variable <code>ANTHROPIC_API_KEY</code>. Rien à faire.
         ${st.hasStoredKey ? `Une clé traîne aussi en base ; elle est ignorée.
           <button class="btn" id="clearKey" style="padding:2px 9px;font-size:11.5px;margin-left:6px">${ico('corbeille', 11)}l'effacer</button>` : ''}`
      : st.keySource === 'stored'
        ? `<b>Enregistrée dans l'app</b> — elle n'est jamais renvoyée au navigateur.
           <button class="btn" id="clearKey" style="padding:2px 9px;font-size:11.5px;margin-left:6px">${ico('corbeille', 11)}effacer</button>`
        : `<b>Aucune clé</b> — le compagnon reste en mode hors-ligne.`;
    const champ = $('#apiKey');
    if (champ) champ.placeholder = st.keySource === 'none' ? 'sk-ant-… — colle ta clé ici' : 'sk-ant-… — pour la remplacer';
    $('#clearKey')?.addEventListener('click', effacerCle);
  };
  const effacerCle = async () => {
    await saveSettings({ apiKey: '', clearKey: true });
    peindreCle();
    toast('Clé effacée');
  };
  let derniereCleEssayee = '';
  $('#apiKey')?.addEventListener('change', async e => {
    const v = e.target.value.trim();
    e.target.value = '';
    if (!v || v === derniereCleEssayee) return;
    derniereCleEssayee = v;
    if (!/^sk-ant-[A-Za-z0-9_-]{20,}$/.test(v)) {
      $('#keyResult').innerHTML = '<span style="color:var(--danger)">Ce n’est pas une clé Anthropic (elle commence par « sk-ant- ») : rien n’a été enregistré.</span>';
      return;
    }
    try {
      await saveSettings({ apiKey: v });
      peindreCle();
      toast(S.settings.keySource === 'env' ? 'Clé enregistrée — mais celle de l’environnement reste prioritaire' : 'Clé enregistrée');
    } catch (err) {
      $('#keyResult').innerHTML = `<span style="color:var(--danger)">${esc(err.message)}</span>`;
    }
  });
  $('#testKey')?.addEventListener('click', async e => {
    const b = e.currentTarget, out = $('#keyResult');
    b.disabled = true; b.textContent = 'Test…'; out.textContent = '';
    try {
      const r = await api('/api/test-key', {});
      out.innerHTML = r.ok
        ? `<span style="color:var(--accent)">✓ ${esc(r.displayName ?? r.model)} accessible</span>`
        : `<span style="color:var(--danger)">${esc(r.reason)}</span>`;
    } catch (err) {
      out.innerHTML = `<span style="color:var(--danger)">${esc(err.message)}</span>`;
    } finally {
      b.disabled = false; b.innerHTML = ico('cle') + 'Tester la clé';
    }
  });

  $('#clearKey')?.addEventListener('click', effacerCle);

  /*
   * LA CLÉ DE LA PASSERELLE. Elle est CRÉÉE par le serveur, jamais choisie ici :
   * une clé tapée à la main est une clé devinable, et celle-ci ouvre une route
   * qui répond sans session.
   *
   * Elle reste affichée en clair après création — contrairement à la clé
   * Anthropic, qui ne revient jamais au navigateur. Il faut pouvoir la recopier
   * dans l'application qui s'en sert, et le seul navigateur qui la reçoit est
   * celui de la session déjà ouverte.
   */
  const poserPasserelle = async () => {
    await api('/api/passerelle/cle', {});
    S.settings = (await api('/api/state')).settings;
    renderSettings();
    toast('Clé créée — colle-la dans ton application');
  };
  $('#passCreer')?.addEventListener('click', poserPasserelle);
  $('#passRefaire')?.addEventListener('click', poserPasserelle);
  $('#passRetirer')?.addEventListener('click', async () => {
    await fetch('/api/passerelle/cle', { method: 'DELETE', headers: enTetes() });
    S.settings = (await api('/api/state')).settings;
    renderSettings();
    toast('Clé retirée — l’application ne peut plus interroger le site');
  });
  /*
   * ON REPEINT LE BLOC, PAS LA PAGE.
   *
   * `renderSettings()` reconstruit l'`innerHTML` de toute la vue : les
   * `<details>` sont détruits puis recréés, donc chaque groupe ouvert se ferme
   * et se rouvre sous les doigts, et ce qu'on visait est ailleurs le temps du
   * clic. Le fichier se le disait déjà ailleurs — « surtout PAS
   * renderSettings() ici » — et la règle vaut pour un bouton qui ne change
   * qu'une ligne.
   *
   * Poser une clé n'en change qu'une : celle-là. On rend donc le bloc à
   * lui-même, et on raccroche ses trois boutons — c'est du markup neuf.
   */
  const peindreConnecteur = () => {
    const el = $('#connState');
    if (!el) return;
    const cle = S.settings.connecteurCle;
    el.className = `keystate ${cle ? 'stored' : 'none'}`;
    el.innerHTML = cle
      ? `<b class="mono" id="connCle">${esc(cle)}</b>
         <button class="btn" id="connRefaire" style="padding:2px 9px;font-size:11.5px;margin-left:6px">${ico('refaire', 11)}la remplacer</button>
         <button class="btn" id="connRetirer" style="padding:2px 9px;font-size:11.5px;margin-left:6px">${ico('corbeille', 11)}la retirer</button>`
      : `<b>Aucune clé</b> — aucune conversation ne peut déposer ici.
         <button class="btn" id="connCreer" style="padding:2px 9px;font-size:11.5px;margin-left:6px">${ico('plus', 11)}en créer une</button>`;
    // L'adresse porte la clé : la laisser en arrière donnerait à recopier une
    // adresse que le serveur vient de refuser.
    const lien = $('#connUrl .keystate');
    if (lien) {
      lien.className = `keystate ${cle ? 'stored' : 'none'}`;
      lien.innerHTML = cle
        ? `<b class="mono" id="connLien">${esc(location.origin)}/mcp/${esc(cle)}</b>`
        : '<b>Crée une clé, et l’adresse apparaît.</b>';
    }
    // L'état sur la ligne du repli répond à « c'est réglé comment ? » sans rien
    // ouvrir : le laisser en arrière ferait mentir le repli fermé.
    const tete = $('details[data-pli="connecteur"] .rgetat');
    if (tete) tete.textContent = cle ? 'une clé posée' : 'aucune clé — rien ne peut déposer ici';
    brancherConnecteur();
  };

  const poserConnecteur = async () => {
    await api('/api/connecteur/cle', {});
    S.settings = (await api('/api/state')).settings;
    peindreConnecteur();
    toast('Clé créée — colle-la dans les en-têtes du connecteur');
  };

  function brancherConnecteur() {
    $('#connCreer')?.addEventListener('click', poserConnecteur);
    $('#connRefaire')?.addEventListener('click', poserConnecteur);
    $('#connRetirer')?.addEventListener('click', async () => {
      await fetch('/api/connecteur/cle', { method: 'DELETE', headers: enTetes() });
      S.settings = (await api('/api/state')).settings;
      peindreConnecteur();
      toast('Clé retirée — plus aucune conversation ne peut déposer ici');
    });
    // Un clic copie : trente-deux caractères, et une faute de frappe dans un
    // secret ne se voit qu'au refus. L'adresse d'abord — c'est elle qu'on colle.
    const copier = (sel, quoi, dit) => $(sel)?.addEventListener('click', async e => {
      try { await navigator.clipboard.writeText(quoi()); toast(dit); }
      catch {
        const r = document.createRange();
        r.selectNodeContents(e.currentTarget);
        const s2 = getSelection(); s2.removeAllRanges(); s2.addRange(r);
      }
    });
    copier('#connLien', () => `${location.origin}/mcp/${S.settings.connecteurCle ?? ''}`, 'Adresse copiée');
    copier('#connCle', () => S.settings.connecteurCle ?? '', 'Clé copiée');
  }
  brancherConnecteur();

  // Un clic sur la clé la copie : la recopier à la main, c'est trente-deux
  // caractères et une faute de frappe.
  $('#passCle')?.addEventListener('click', async e => {
    try {
      await navigator.clipboard.writeText(e.target.textContent.trim());
      toast('Clé copiée');
    } catch { /* pas de presse-papiers : elle est lisible à l'écran, ça suffit */ }
  });
  /*
   * LA CARTE QUANTIFIED SELF SE REMPLIT APRÈS COUP.
   *
   * Elle interroge une route à elle, et pas /api/state : brancher son inventaire
   * sur l'état général le ferait recalculer à chaque note posée, à chaque
   * message envoyé, pour une carte qu'on ouvre trois fois dans sa vie. Elle
   * arrive donc en différé, et la page ne l'attend pas pour s'afficher.
   */
  const peindreQS = async () => {
    let carte = $('#qscard');
    if (!carte) return;
    // Ce qu'on savait déjà, tout de suite : un rendu qui suit ne doit pas
    // remettre le texte d'attente pour une réponse qu'on a en main.
    if (QS_VU) { carte.innerHTML = qsMarkup(QS_VU); brancherQS(carte); }
    try {
      const qs = await api('/api/qs');
      QS_VU = qs;
      // Le nœud a pu être remplacé pendant l'attente : on repeint celui qui est
      // À L'ÉCRAN. Écrire dans un orphelin laisse le placeholder sous les yeux.
      carte = $('#qscard') ?? carte;
      carte.innerHTML = qsMarkup(qs);
      brancherQS(carte);
    } catch (err) {
      ($('#qscard') ?? carte).innerHTML = `<h2>${ico('antenne', 15)}Quantified self</h2>
        <p class="warn" style="font-size:12.5px;margin:0">${esc(err.message)}</p>`;
    }
  };

  function brancherQS(carte) {
      carte.querySelectorAll('[data-qsvue]').forEach(b => b.addEventListener('click', () => {
        QSVUE = b.dataset.qsvue;
        peindreQS();
      }));
      carte.querySelectorAll('.qsoubli').forEach(b => b.addEventListener('click', async () => {
        // Une série s'oublie sans confirmation à rallonge : c'est une série
        // mesurée par une machine, elle repartira au prochain envoi. Ce qui ne
        // se récupère pas, ce sont les journées — et elles ne sont pas ici.
        const { retirees } = await api('/api/qs/oublier', { source: b.dataset.source, cle: b.dataset.cle });
        toast(`${retirees} mesure${retirees > 1 ? 's' : ''} oubliée${retirees > 1 ? 's' : ''}`);
        peindreQS();
      }));
      carte.querySelector('#qsvider')?.addEventListener('click', async () => {
        await api('/api/qs/journal/vider', {});
        peindreQS();
      });
  }
  peindreQS();

  $('[data-lire-tout]')?.addEventListener('click', async e => {
    const b = e.currentTarget;
    b.disabled = true;
    try {
      await lancerLecture({ fond: true, complet: true });
      if (LECTURE_ERR) return;                 // lancerLecture l'a déjà dit
      toast(LECTURE?.enLot ? 'Il relit tout ton journal, en fond. La carte arrive dans l’heure.'
                           : 'Tout le journal a été relu.');
    } finally { b.disabled = false; }
  });
  $('[data-ranger-nuits]')?.addEventListener('click', e => rangerLesNuits(e.currentTarget));
  $('#lectureEnLot')?.addEventListener('change', async e => {
    await saveSettings({ lectureEnLot: e.target.checked });
    toast(e.target.checked ? 'La lecture de fond partira en tâche de fond' : 'La lecture de fond sera immédiate');
  });
  $('#prisesMemoire')?.addEventListener('change', async e => {
    await saveSettings({ prisesMemoire: e.target.checked });
  });
  $('#carnetMemoire')?.addEventListener('change', async e => {
    await saveSettings({ carnetMemoire: e.target.checked });
    toast(e.target.checked ? 'Carnet transmis' : 'Carnet retiré du contexte — rien n\'est effacé');
  });

  // L'état de l'enveloppe se lit dans la jauge, pas dans les réglages : elle est
  // rafraîchie tout de suite, sinon on coche et rien ne bouge à l'écran.
  $('#sansEnveloppe')?.addEventListener('change', async e => {
    await saveSettings({ sansEnveloppe: e.target.checked });
    try { S.usage = (await api('/api/state')).usage; syncGauge(); } catch { /* la jauge suivra */ }
  });
  $('#memoryDays')?.addEventListener('change', async e => {
    await saveSettings({ memoryDays: Number(e.target.value) });
    renderSettings();
  });
}

/**
 * L'heure du serveur, mise face a celle du navigateur.
 *
 * On compare les deux HORLOGES, pas les deux fuseaux : deux identifiants
 * differents peuvent dire la meme heure, et c'est l'heure qui decide sur
 * quelle case de la grille tombe une note. On tolere une minute d'ecart --
 * l'aller-retour reseau peut tomber pile sur un changement de minute.
 */
/* Ce que la dernière requête a rendu. Un rendu qui suit repeint AVEC, au lieu
   de remettre le texte d'attente : on ne fait pas patienter quelqu'un pour une
   réponse qu'on a déjà. Voir le garde de `renderSettings`. */
let TEMPS_VU = null;
/* Idem pour l'inventaire du quantified self, qui est le plus long à venir. */
let QS_VU = null;

async function montrerFuseau() {
  const el = $('#fuseau');
  if (!el) return;
  if (TEMPS_VU) peindreFuseau(el, TEMPS_VU);
  try {
    const t = await api('/api/temps');
    const ici = new Date();
    const hhmm = `${String(ici.getHours()).padStart(2, '0')}:${String(ici.getMinutes()).padStart(2, '0')}`;
    const ecart = Math.abs(
      (Number(t.heure.slice(0, 2)) * 60 + Number(t.heure.slice(3))) -
      (ici.getHours() * 60 + ici.getMinutes()));
    const ok = Math.min(ecart, 1440 - ecart) <= 1;
    TEMPS_VU = t;
    /* Le nœud a pu être remplacé pendant l'attente : on repeint CELUI QUI EST
       À L'ÉCRAN, pas celui qu'on tenait au départ. Écrire dans un orphelin
       laisse le texte d'attente sous les yeux et n'avertit de rien. */
    peindreFuseau($('#fuseau') ?? el, t, hhmm, ok);
  } catch {
    ($('#fuseau') ?? el).innerHTML = '<span>l\'heure du serveur est injoignable</span>';
  }
}

function peindreFuseau(el, t, hhmm = null, ok = null) {
  if (!el) return;
  if (hhmm === null) {
    const ici = new Date();
    hhmm = `${String(ici.getHours()).padStart(2, '0')}:${String(ici.getMinutes()).padStart(2, '0')}`;
    const ecart = Math.abs((Number(t.heure.slice(0, 2)) * 60 + Number(t.heure.slice(3)))
                         - (ici.getHours() * 60 + ici.getMinutes()));
    ok = Math.min(ecart, 1440 - ecart) <= 1;
  }
  el.innerHTML = `
    <span class="horloge">${esc(t.heure)}</span>
    <span>chez le serveur · <b>${esc(t.zone)}</b> ${esc(t.decalage)}</span>
    <span>${hhmm} ici · <b>${esc(FUSEAU || 'fuseau inconnu')}</b></span>
    <span class="verdict ${ok ? 'ok' : 'ko'}">${ok
      ? '✓ à ton heure'
      : "⚠ le serveur n'est pas à ton heure"}</span>`;
}

/* --------- import d'un historique tableur --------- */

let IMPORT_CSV = null;

/**
 * Aperçu avant écriture. On montre ce qui va se passer — et surtout combien de
 * journées existantes seraient écrasées — plutôt que de demander de faire
 * confiance à un choix de fichier.
 */
function drawImportPreview(p) {
  const box = $('#importReport');
  if (!box) return;
  box.innerHTML = `
    <div style="border-top:1px solid var(--line-soft);margin-top:14px;padding-top:14px">
      <div class="statgrid" style="margin-bottom:14px">
        <div><div class="k">Journées lues</div><div class="v">${p.total}</div></div>
        <div><div class="k">Nouvelles</div><div class="v" style="color:var(--accent)">${p.added}</div></div>
        <div><div class="k">Écrasées</div><div class="v" style="color:${p.overwrite ? 'var(--warn)' : 'var(--ink)'}">${p.overwrite}</div></div>
        <div><div class="k">Identiques</div><div class="v">${p.unchanged}</div></div>
      </div>
      <p class="sub" style="margin:0 0 10px">
        <span class="mono">${esc(p.first)}</span> → <span class="mono">${esc(p.last)}</span>
      </p>
      <div style="display:flex;flex-direction:column;gap:1px;margin-bottom:12px">
        ${p.years.map(y => `<div style="display:flex;gap:12px;padding:5px 0;border-top:1px solid var(--line-soft);font-size:13px">
          <span class="mono" style="flex:0 0 46px">${esc(y.year)}</span>
          <span class="muted" style="flex:0 0 84px">${y.count} jours</span>
          <span class="mono muted">moyenne ${y.avg}</span>
        </div>`).join('')}
      </div>
      ${p.anchors.length ? `<p class="sub" style="margin:0 0 8px">Repères d'étalonnage trouvés :</p>
        <div class="anchors" style="margin:0 0 14px">
          ${p.anchors.map(a => `<div class="anchor">
            <span class="n" style="background:rgb(${noteScaleRGB(a.note)})">${a.note}</span>
            <span class="l"><b>${esc(a.label)}</b> — ${esc(a.descr)}</span></div>`).join('')}
        </div>` : ''}
      ${p.overwrite ? `<p class="sub" style="color:var(--warn);margin:0 0 12px">
        ${p.overwrite} journée${p.overwrite > 1 ? 's' : ''} déjà notée${p.overwrite > 1 ? 's' : ''} ${p.overwrite > 1 ? 'seront remplacées' : 'sera remplacée'} par la valeur du fichier.</p>` : ''}
      <button class="btn primary" id="doImport">${ico('ranger')}Importer ${p.total} journées</button>
    </div>`;

  $('#doImport').onclick = async e => {
    const b = e.currentTarget;
    b.disabled = true;
    b.textContent = 'Import…';
    try {
      const r = await api('/api/import', { csv: IMPORT_CSV, apply: true });
      S = await api('/api/state');
      syncHeader();
      syncAmbiance();
      SERIES = null;                 // la série complète doit être rechargée
      IMPORT_CSV = null;
      renderSettings();
      toast(`${r.imported} journées importées`);
    } catch (err) {
      b.disabled = false;
      b.textContent = 'Réessayer';
      toast(err.message);
    }
  };
}

let NOTES_PASTE = null;

/**
 * Aperçu des notes collées. Même règle que pour le CSV : on montre ce qui va
 * être écrit avant de l'écrire. Ici l'enjeu n'est pas l'écrasement — rien n'est
 * remplacé — mais la date : un bloc rangé sous le mauvais jour ferait rendre au
 * miroir des mots qui n'ont pas été écrits ce jour-là. C'est pour ça que chaque
 * date interprétée est affichée en clair.
 */
/*
 * RAPPORTER UNE CONVERSATION — le fichier, l'aperçu, puis l'écriture.
 *
 * Le fichier est lu UNE fois par le modèle ; le serveur garde la transcription
 * sous un jeton. Changer « qui est toi » ou le jour de référence replace les
 * messages sans relire — ce sont des corrections gratuites, elles doivent
 * l'être aussi en temps.
 */
function wireImportConversation() {
  const input = $('#convFile'), box = $('#convReport');
  if (!input || !box) return;
  let dernier = null;

  const lireEnBase64 = f => new Promise((ok, ko) => {
    const r = new FileReader();
    r.onload = () => ok(String(r.result).replace(/^data:[^,]*,/, ''));
    r.onerror = () => ko(new Error('lecture du fichier impossible'));
    r.readAsDataURL(f);
  });

  const heure = iso => new Date(iso).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });

  const dessiner = a => {
    dernier = a;
    const journal = a.genre === 'journal';
    const aPoser = a.total - a.doublons;
    const unite = n => journal ? `journée${n > 1 ? 's' : ''}` : `message${n > 1 ? 's' : ''}`;
    box.innerHTML = `<div class="convapercu">
      <div class="statgrid" style="margin-bottom:12px">
        <div><div class="k">${journal ? 'Journées' : 'Messages'}</div><div class="v">${a.total}</div></div>
        <div><div class="k">À ajouter</div><div class="v" style="color:var(--accent)">${aPoser}</div></div>
        <div><div class="k">Déjà là</div><div class="v">${a.doublons}</div></div>
        ${journal ? `<div><div class="k">Au carnet</div><div class="v">${a.notes?.length ?? 0}</div></div>`
                  : `<div><div class="k">Journées</div><div class="v">${a.jours}</div></div>`}
      </div>
      <p class="sub" style="margin:0 0 10px">${esc(a.plateforme)}${a.titre ? ` · ${esc(a.titre)}` : ''}
        · <span class="mono">${esc(a.du ?? '?')}</span> → <span class="mono">${esc(a.au ?? '?')}</span></p>
      ${a.coupee ? `<p class="sub" style="color:var(--warn);margin:0 0 10px">Le document était trop long pour une lecture : seule la première partie a été transcrite. Coupe le PDF pour le reste.</p>` : ''}
      ${/* Un journal n'a qu'une voix, la sienne : pas de « qui est toi ». Et la
            date de référence ne sert qu'à « Hier » / « Aujourd'hui » — sans
            eux, elle ne ferait qu'inviter à corriger ce qui est juste. */''}
      <div class="row" style="gap:12px;align-items:flex-end;margin-bottom:10px">
        ${journal ? '' : `<label class="field" style="margin:0"><span>Toi, dans cette conversation</span>
          <select id="convMoi">${a.participants.map(p => `<option value="${esc(p.nom)}" ${p.nom === a.moi ? 'selected' : ''}>${esc(p.nom)} — ${p.n} message${p.n > 1 ? 's' : ''}${p.est_un_modele ? ' (modèle)' : ''}</option>`).join('')}</select></label>`}
        ${a.relatifs || a.sansDate ? `<label class="field" style="margin:0"><span>« Aujourd'hui » dans le document</span>
          <input type="date" id="convRef" value="${esc(a.reference)}"></label>` : ''}
      </div>
      ${a.sansDate ? `<p class="sub" style="font-size:12.5px;margin:0 0 8px">${a.sansDate} message${a.sansDate > 1 ? 's' : ''} sans date écrite : placé${a.sansDate > 1 ? 's' : ''} au jour ci-dessus.</p>` : ''}
      ${journal
        ? `<p class="sub" style="font-size:12.5px;margin:0 0 8px">Une journée du document = un message de toi ce jour-là, posé à 21 h quand aucune heure n'est écrite.</p>`
        : a.sansHeure ? `<p class="sub" style="font-size:12.5px;margin:0 0 8px">${a.sansHeure} sans heure écrite : une minute après le précédent, dans l'ordre du document.</p>` : ''}
      ${a.notes?.length ? `<p class="sub" style="font-size:12.5px;margin:0 0 8px">Rangé au <b>carnet</b>, pas sur un jour — ${a.notes.length} partie${a.notes.length > 1 ? 's' : ''} qui parle${a.notes.length > 1 ? 'nt' : ''} de toute la période : ${a.notes.map(n => `« ${esc(n.titre)} »`).join(', ')}.</p>` : ''}
      <div class="convliste">
        ${a.extrait.map(m => `<div class="convligne${m.doublon ? ' doublon' : ''}${m.role === 'user' ? ' moi' : ''}">
          <span class="mono">${esc(m.date)} ${m.heureConnue ? heure(m.ts) : (journal ? '' : heure(m.ts))}</span>
          <b>${esc(m.auteur)}</b>
          <span class="convtexte">${esc(m.text)}</span>
        </div>`).join('')}
        ${a.total > a.extrait.length ? `<p class="sub" style="margin:6px 0 0;font-size:12px">… et ${a.total - a.extrait.length} de plus.</p>` : ''}
      </div>
      ${aPoser || a.notes?.length
        ? `<button class="btn primary" id="convFaire">${ico('plus')}${aPoser ? `Ajouter ${aPoser} ${unite(aPoser)} à « Parler »` : 'Ranger au carnet'}</button>`
        : `<p class="sub" style="margin:0">Tout est déjà dans le fil. Rien à ajouter.</p>`}
    </div>`;

    const replacer = async () => {
      try {
        const r = await api('/api/import-conversation', { jeton: a.jeton, moi: $('#convMoi')?.value ?? a.moi, reference: $('#convRef')?.value ?? a.reference });
        dessiner(r.apercu);
      } catch (err) { toast(err.message); }
    };
    $('#convMoi')?.addEventListener('change', replacer);
    $('#convRef')?.addEventListener('change', replacer);
    $('#convFaire')?.addEventListener('click', async e => {
      const b = e.currentTarget;
      b.disabled = true; b.textContent = 'Ajout…';
      try {
        const r = await api('/api/import-conversation', { jeton: dernier.jeton, moi: dernier.moi, reference: dernier.reference, apply: true });
        box.innerHTML = `<p class="sub" style="margin:12px 0 0;color:var(--accent)">${r.poses} message${r.poses > 1 ? 's' : ''} ajouté${r.poses > 1 ? 's' : ''} au fil, sur ${r.jours.length} journée${r.jours.length > 1 ? 's' : ''} écrite${r.jours.length > 1 ? 's' : ''}${r.rangees ? ` · ${r.rangees} note${r.rangees > 1 ? 's' : ''} au carnet` : ''}.</p>`;
        input.value = '';
        S = await api('/api/state');
      } catch (err) { b.disabled = false; b.textContent = 'Réessayer'; toast(err.message); }
    });
  };

  input.addEventListener('change', async () => {
    const f = input.files?.[0];
    if (!f) return;
    const pdf = /pdf$/i.test(f.type) || /\.pdf$/i.test(f.name);
    if (f.size > 8 * 1024 * 1024) return toast('Fichier trop lourd (8 Mo au plus) — coupe-le en morceaux.');
    box.innerHTML = '<p class="sub" style="margin:12px 0 0">Lecture par le modèle… une longue conversation prend une minute ou deux.</p>';
    try {
      const corps = pdf ? { pdf: await lireEnBase64(f), nom: f.name } : { texte: await f.text(), nom: f.name };
      const r = await api('/api/import-conversation', corps);
      dessiner(r.apercu);
    } catch (err) {
      box.innerHTML = `<p class="sub" style="margin:12px 0 0;color:var(--warn)">${esc(err.message)}</p>`;
    }
  });
}

function drawNotesPreview(p) {
  const box = $('#notesReport');
  if (!box) return;

  const teinte = { nouvelle: 'var(--accent)', ajout: 'var(--warn)', identique: 'var(--ink-faint)' };
  const mot = { nouvelle: 'nouvelle', ajout: 'ajout', identique: 'déjà là' };

  box.innerHTML = `
    <div style="border-top:1px solid var(--line-soft);margin-top:14px;padding-top:14px">
      <div class="statgrid" style="margin-bottom:14px">
        <div><div class="k">Journées</div><div class="v">${p.total}</div></div>
        <div><div class="k">Nouvelles</div><div class="v" style="color:var(--accent)">${p.nouvelles}</div></div>
        <div><div class="k">Ajouts</div><div class="v" style="color:${p.ajouts ? 'var(--warn)' : 'var(--ink)'}">${p.ajouts}</div></div>
        <div><div class="k">Déjà là</div><div class="v">${p.identiques}</div></div>
      </div>
      <p class="sub" style="margin:0 0 10px">
        <span class="mono">${esc(p.first)}</span> → <span class="mono">${esc(p.last)}</span>
        · ${p.mots} mots
      </p>
      ${p.ignore ? `<p class="sub" style="margin:0 0 10px;color:var(--ink-faint)">
        Ignoré, avant la première date : <i>${esc(p.ignore)}</i></p>` : ''}
      <div style="display:flex;flex-direction:column;gap:1px;margin-bottom:12px;max-height:260px;overflow-y:auto">
        ${p.apercu.map(a => `<div style="display:flex;gap:12px;padding:6px 0;border-top:1px solid var(--line-soft);font-size:13px;align-items:baseline">
          <span class="mono" style="flex:0 0 88px">${esc(a.date)}</span>
          <span style="flex:0 0 60px;font-size:11.5px;color:${teinte[a.etat]}">${mot[a.etat]}</span>
          <span class="muted" style="flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(a.extrait)}</span>
        </div>`).join('')}
      </div>
      ${p.nouvelles + p.ajouts
        ? `<button class="btn primary" id="doNotes">${ico('plus')}Ajouter ${p.nouvelles + p.ajouts} journée${p.nouvelles + p.ajouts > 1 ? 's' : ''} au miroir</button>`
        : `<p class="sub" style="margin:0">Tout est déjà dans le miroir. Rien à ajouter.</p>`}
    </div>`;

  $('#doNotes')?.addEventListener('click', async e => {
    const b = e.currentTarget;
    b.disabled = true; b.textContent = 'Ajout…';
    try {
      const r = await api('/api/import-notes', { text: NOTES_PASTE, apply: true });
      S = await api('/api/state');
      syncHeader();
      syncAmbiance();
      SERIES = null;
      NOTES_PASTE = null;
      renderSettings();
      toast(`${r.imported.journees} journées ajoutées au miroir`);
    } catch (err) {
      b.disabled = false; b.textContent = 'Réessayer';
      toast(err.message);
    }
  });
}

/*
 * LA VUE « SUIVI » A ÉTÉ RETIRÉE — l'interface, pas le travail.
 *
 * Elle montrait les séances et le compte rendu à emporter chez un praticien.
 * Elle ne sert pas pour l'instant, et un onglet qu'on n'ouvre jamais est un
 * onglet de plus à traverser pour atteindre les quatre autres.
 *
 * CE QUI RESTE, ET POURQUOI : la table `seances`, `server/compte-rendu.js` et
 * ses routes sont intacts, avec leurs tests. Même règle que pour les objectifs
 * en leur temps — on retire l'interface, pas les données ni le calcul.
 * Remettre l'onglet est alors une ligne dans `VIEWS` ; l'avoir supprimé aurait
 * voulu dire le réécrire.
 */

/* ==================================================================
   LE VISUALISEUR DES DONNÉES REÇUES.

   Réglages répond « est-ce que ça rentre » : les noms des séries, le journal
   des envois, les refus. C'est une console de branchement. Elle ne répond pas
   à la question de quelqu'un qui regarde SES données — « qu'est-ce qu'il y a
   dedans ? » — et les digests d'activité, eux, n'étaient visibles nulle part :
   ils ne se lisaient que par la clé, c'est-à-dire depuis l'application qui les
   envoie.

   ON NE REFORMATE PAS LE DIGEST. Sa forme appartient à l'application qui
   l'écrit et elle bougera ; la figer ici voudrait dire la casser à chaque
   version de leur côté. Le rendu est donc GÉNÉRIQUE — il descend dans ce qu'on
   lui donne, quelle que soit sa forme.
   ================================================================== */

let QS_DATA = null;
/* Le jour que le panneau décrit. Distinct du jour ouvert tant que la réponse
   n'est pas rentrée : c'est lui qui dit si une réponse en retard est encore
   la bonne. */
let QS_JOUR = null;

const qsNb = v => new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 2 }).format(v);

/**
 * L'unité est portée par le NOM de la clé : un segment `s` des secondes, `min`
 * des minutes.
 *
 * Elle n'est pas toujours À LA FIN. L'aplatissement d'un objet imbriqué la
 * met AU MILIEU : `temps_par_contexte_s` + `navigateur` donne
 * `temps_par_contexte_s_navigateur`, et une règle ancrée sur la fin y lit un
 * nombre de secondes brut — « 2 087 » au lieu de « 35 min ». On cherche donc le
 * segment où qu'il soit.
 *
 * `h` n'en est pas : la valeur reste un nombre d'heures, rien à convertir, et
 * le « h » du nom est alors la seule chose qui dise l'unité.
 */
const UNITES = new Set(['s', 'min']);
const segmentsDe = k => String(k ?? '').split('_').filter(Boolean);
const uniteDuNom = k => {
  const seg = segmentsDe(k);
  // Une clé qui n'est QUE « s » est un nom, pas une unité : on ne la vide pas.
  return seg.length > 1 ? seg.find(x => UNITES.has(x)) ?? null : null;
};

/**
 * Les secondes en durée lisible. `temps_par_contexte_s` est un nom qui dit son
 * unité : 4830 ne se lit pas, « 1 h 22 » se lit. La convention `_s` vient des
 * données elles-mêmes, on ne la choisit pas.
 *
 * Elle est portée par le nom du BLOC autant que par celui de la valeur :
 * `temps_par_contexte_s: { code: 4938 }` n'a d'unité que sur le parent, et
 * « code : 4 938 » ne veut rien dire. La clé parente descend donc comme
 * repli — la clé propre gagne toujours si elle dit elle-même son unité.
 */
function qsValeur(cle, v, herite = '') {
  if (v == null) return '—';
  if (typeof v === 'boolean') return v ? 'oui' : 'non';
  if (typeof v !== 'number') return String(v);
  const u = uniteDuNom(cle) ?? uniteDuNom(herite);
  if (u === 's' && v >= 60) {
    const h = Math.floor(v / 3600), m = Math.round((v % 3600) / 60);
    return h ? `${h} h ${String(m).padStart(2, '0')}` : `${m} min`;
  }
  if (u === 'min' && v >= 60) return `${Math.floor(v / 60)} h ${String(Math.round(v % 60)).padStart(2, '0')}`;
  return qsNb(v);
}

/**
 * Le nom d'une clé, lisible.
 *
 * Le `s` n'est pas un mot, c'est l'unité — et elle est déjà dans la valeur en
 * face (« 1 h 22 ») : l'afficher deux fois donne « temps par contexte s
 * navigateur », qui se lit comme une faute de frappe. On retire donc le segment
 * qu'on a pris pour unité, et LUI SEUL : ce qui n'a pas servi à formater la
 * valeur reste écrit, parce que cacher un morceau du nom que la personne a
 * choisi n'est pas à nous.
 */
function qsNom(k) {
  const u = uniteDuNom(k);
  const seg = segmentsDe(k);
  if (!u) return seg.join(' ');
  const i = seg.indexOf(u);
  return [...seg.slice(0, i), ...seg.slice(i + 1)].join(' ');
}

/** Descend dans un objet de forme inconnue. Deux niveaux, puis on replie. */
function qsArbre(obj, profondeur = 0, herite = '') {
  if (obj == null) return '<span class="qsnul">—</span>';
  if (Array.isArray(obj)) {
    if (!obj.length) return '<span class="qsnul">vide</span>';
    if (obj.every(x => typeof x !== 'object')) {
      return `<span class="qsliste">${obj.map(x => esc(String(x))).join(' · ')}</span>`;
    }
    return `<div class="qsniv">${obj.map(x => qsArbre(x, profondeur + 1, herite)).join('')}</div>`;
  }
  if (typeof obj !== 'object') return esc(String(obj));

  const lignes = Object.entries(obj).map(([k, v]) => {
    const feuille = v == null || typeof v !== 'object';
    const suivante = uniteDuNom(k) ? k : herite;
    return `<div class="qsl">
      <span class="qsk">${esc(qsNom(k))}</span>
      ${feuille ? `<span class="qsv">${esc(qsValeur(k, v, herite))}</span>`
                : `<div class="qsv">${qsArbre(v, profondeur + 1, suivante)}</div>`}
    </div>`;
  });
  return `<div class="qsniv${profondeur ? ' dedans' : ''}">${lignes.join('')}</div>`;
}

/**
 * Une série en courbe, avec sa médiane.
 *
 * La courbe seule dit la forme et rien d'autre : montée, descente, dents de
 * scie. Ce qu'on veut savoir en la regardant, c'est OU ON EN EST par rapport à
 * d'habitude — donc le trait de la médiane, en pointillé, et le dernier point
 * marqué. Sans lui, il faut compter les crêtes pour trouver la droite.
 *
 * Le dernier point est PLEIN, comme partout ailleurs dans l'application : ce
 * qui est rempli est mesuré, ce qui est contouré est déclaré. Une mesure venue
 * d'une montre est mesurée.
 */
function qsCourbe(points, { mediane = null } = {}) {
  const pts = points.filter(p => p.valeur != null);
  if (pts.length < 2) return '';
  const v = pts.map(p => p.valeur);
  const W = 260, H = 44, M = 4;
  const bas = Math.min(...v, mediane ?? Infinity), haut = Math.max(...v, mediane ?? -Infinity);
  const etendue = haut - bas || 1;
  const yDe = val => H - M - ((val - bas) / etendue) * (H - M * 2);
  const xDe = i => (i / Math.max(1, pts.length - 1)) * W;

  const d = pts.map((p, i) => `${i ? 'L' : 'M'}${xDe(i).toFixed(1)} ${yDe(p.valeur).toFixed(1)}`).join(' ');
  const yMed = mediane == null ? null : yDe(mediane).toFixed(1);
  const dx = xDe(pts.length - 1).toFixed(1), dy = yDe(pts.at(-1).valeur).toFixed(1);

  return `<svg class="qssvg" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" aria-hidden="true">
    ${yMed != null ? `<line class="qsmed" x1="0" y1="${yMed}" x2="${W}" y2="${yMed}"
                            stroke-dasharray="3 4" stroke-width="1"/>` : ''}
    <path d="${d}" fill="none" stroke="currentColor" stroke-width="1.3"
          stroke-linejoin="round" stroke-linecap="round"/>
    <circle class="qspoint" cx="${dx}" cy="${dy}" r="2.6"/>
  </svg>`;
}

/**
 * LE DIGEST D'UN JOUR, LU.
 *
 * Le serveur a regroupé ce qui allait ensemble : quatorze titres de pages ne
 * sont pas quatorze mesures, c'est une mesure découpée. On rend donc les
 * familles en une ligne chacune — leur poids, les plus grosses nommées, et le
 * reste COMPTÉ, jamais effacé en silence — puis tout ce qui n'a pas été
 * regroupé, tel quel.
 *
 * Le brut reste accessible en dessous. On ne remplace pas la donnée par son
 * résumé : on met le résumé devant.
 */
function qsLuMarkup(lu) {
  if (!lu || (!lu.familles?.length && !lu.lignes?.length)) return '';
  const fam = (lu.familles ?? []).map(f => `<div class="qsfam">
    <div class="qsfamtete">
      <span class="qsfamnom">${esc(qsNom(f.nom))}</span>
      <span class="qsfamn faint">${f.n} entrées</span>
      <span class="qsfamtot mono">${esc(qsValeur(f.nom, f.total))}</span>
    </div>
    <div class="qsfamt">
      ${f.tetes.map(t => `<span class="qsfamx"><b>${esc(t.nom)}</b>
        <span class="mono">${esc(qsValeur(t.cle, t.valeur, f.nom))}</span></span>`).join('')}
      ${f.reste ? `<span class="qsfamx reste">+ ${f.reste} autres
        <span class="mono">${esc(qsValeur(f.nom, f.resteTotal))}</span></span>` : ''}
    </div>
  </div>`).join('');

  /*
   * EN CELLULES, PAS EN RANGEES PLEINE LARGEUR.
   *
   * Une rangee qui traverse mille pixels met le nom a gauche et sa valeur a
   * l'autre bout : l'oeil doit traverser le vide pour les rapprocher, six fois
   * de suite. Six cellules cote a cote se lisent d'un coup.
   */
  const lignes = (lu.lignes ?? []).map(l => `<div class="qscell">
    <span class="qscv mono">${esc(qsValeur(l.cle, l.valeur))}</span>
    <span class="qsck">${esc(qsNom(l.chemin.join(' ')))}</span>
  </div>`).join('');

  return `${lignes ? `<div class="qscells">${lignes}</div>` : ''}${fam}`;
}

/**
 * Une série, sa dernière valeur, son côté, et son lien s'il en a un.
 *
 * L'ORDRE DE LECTURE EST VOULU : le nom, puis la dernière valeur — c'est la
 * seule qu'on ait en tête —, puis où elle tombe par rapport à d'habitude, puis
 * la forme, puis les bornes. Le lien vient en dernier parce qu'il est la seule
 * ligne qui parle du JOURNAL, et qu'on ne le lit qu'après avoir compris le
 * chiffre.
 */
function qsSerieMarkup(s, fin = null) {
  const phrase = phraseLien(s.lien);
  const numerique = s.bas != null;
  /*
   * LA DATE NE S'AFFICHE QUE QUAND ELLE APPREND QUELQUE CHOSE.
   *
   * Écrite sur chaque carte, c'est treize fois « 1 sep 2026 » : du bruit, et
   * une ligne de plus qui passait à la ligne sur les noms longs. Écrite quand
   * la série s'arrête AVANT la fin de la fenêtre, c'est la seule chose qui
   * distingue « la montre n'a rien envoyé depuis trois semaines » de « tout va
   * bien » — et cette différence, aucune courbe ne la montre.
   */
  const arretee = s.dernier && fin && s.dernier.date < fin;
  return `<div class="qsserie${s.lien ? ' lie' : ''}">
    <div class="qsstete">
      <span class="qsnom"><b>${esc(qsNom(s.cle))}</b>
        <span class="faint">${esc(s.source)}</span></span>
      <span class="qsn mono">${s.n} pts</span>
    </div>

    ${s.dernier ? `<div class="qsdernier">
      <span class="qsval mono">${numerique
        ? `${esc(qsValeur(s.cle, s.dernier.valeur))}${s.unite ? `<i>${esc(s.unite)}</i>` : ''}`
        : esc(String(s.dernier.texte ?? '—'))}</span>
      ${s.cote ? `<span class="jmcote ${s.cote}">${s.cote === 'pile' ? '=' : s.cote === 'haut' ? '↑' : '↓'}
        <span class="faint">${s.cote === 'pile' ? 'ta médiane'
          : `${s.cote === 'haut' ? 'au-dessus de' : 'sous'} ${esc(qsValeur(s.cle, s.mediane))}`}</span></span>` : ''}
      ${arretee ? `<span class="qsquand mono">jusqu'au ${fmtDay(s.dernier.date)}</span>` : ''}
    </div>` : ''}

    ${qsCourbe(s.points, { mediane: s.mediane })}

    ${/* Une série de texte n'a ni courbe ni bornes. Ce qu'elle a, c'est sa
          dernière valeur et le nombre de valeurs DIFFÉRENTES : « 08:23, une
          seule valeur sur 40 jours » dit tout de suite que la mesure est
          constante, donc qu'elle n'apprend rien — et le dire vaut mieux que
          l'écrire « texte », qui n'est pas une information. */''}
    <div class="qsbornes mono">
      ${numerique ? `${esc(qsValeur(s.cle, s.bas))} → ${esc(qsValeur(s.cle, s.haut))}${s.unite ? ` ${esc(s.unite)}` : ''}
        ${/* La moyenne passe par le MÊME formateur que les bornes : « 22 min →
              1 h 58 · moy. 4 139,88 » donne deux unités dans la même ligne, et
              l'œil bute avant de comprendre pourquoi. */''}
        <span class="faint">· moy. ${esc(qsValeur(s.cle, s.moyenne))}</span>`
      : `<span class="faint">${s.distinctes === 1 ? 'toujours la même valeur'
          : `${s.distinctes} valeurs différentes`}</span>`}
    </div>

    ${phrase ? `<p class="qslien">${phrase}</p>` : ''}
  </div>`;
}

/**
 * LA NUIT, ET LA FORME DE LA JOURNÉE.
 *
 * Ce sont les deux questions qu'on se pose vraiment devant des mesures : « j'ai
 * mal dormi ? » et « ma journée est passée où ? ». Une série de plus n'y répond
 * pas — « sommeil_h 5,4 » est vrai et ne dit rien tant qu'on ne sait pas ce que
 * valent SES nuits.
 *
 * Tout ce qui est écrit ici est un ÉCART À SA PROPRE NORMALE. Pas de « trop »,
 * pas de « pas assez » : ces mots supposent une bonne quantité, et personne ici
 * n'est en position de la fixer.
 *
 * ---------------------------------------------------------------------
 * DEUX LIGNES ET UNE NOTE, LÀ OÙ IL Y AVAIT DEUX CARTES.
 *
 * Le bloc s'ouvrait sur deux encadrés et trois chiffres de 21 pixels —
 * « 9 h 20 · 06:10 · 15:30 », chacun sous son étiquette. C'est le format d'un
 * tableau de bord : ça annonce que le chiffre est le sujet de la page. Or on ne
 * vient pas lire son heure de coucher, on vient voir si la nuit et la journée
 * ont dépassé — et ça tient sur une ligne chacune.
 *
 * Reste donc, à taille de texte :
 *   — LA NUIT : sa durée, ses deux bornes, ce qui a dépassé ;
 *   — LA JOURNÉE D'ORDINATEUR : son icône, son nom, ses preuves, et ce qui a
 *     été consulté — une icône et une durée par famille.
 *
 * LES ICÔNES REMPLACENT DES MOTS, ELLES N'EN AJOUTENT PAS. Une lune et un
 * soleil disent « couché » et « levé » sans les écrire ; l'étiquette exacte —
 * et surtout la différence entre une heure MESURÉE et la dernière activité de
 * la machine — reste dans l'infobulle et dans le trait sous le chiffre.
 */
/*
 * DEPUIS QUAND LA MACHINE S'EST TUE.
 *
 * Trois heures : Machi Tool renvoie la journée en cours à mesure qu'elle
 * grossit, donc un silence plus long pendant qu'on est devant l'écran n'est
 * pas un creux, c'est une panne. Le seuil est écrit ici pour être discuté ;
 * la puce, elle, affiche la DURÉE RÉELLE, de sorte que personne n'ait à faire
 * confiance à ce chiffre pour se faire son idée.
 */
const SYNCHRO_FRAICHE = 180;

/** « il y a 12 min », « il y a 5 h », « il y a 3 j ». */
function depuisMot(min) {
  if (min == null) return null;
  if (min < 2) return 'à l’instant';
  if (min < 60) return `il y a ${min} min`;
  const h = Math.round(min / 60);
  if (h < 36) return `il y a ${h} h`;
  return `il y a ${Math.round(min / 1440)} j`;
}

/**
 * EST-CE QUE ÇA ARRIVE ENCORE ?
 *
 * Sans cette ligne, une journée sans mesures se lit « je n'ai rien fait » alors
 * qu'elle veut dire « rien n'est arrivé ». Ce sont deux phrases opposées, et
 * seule la seconde est vérifiable.
 *
 * Le repos n'a pas besoin d'être annoncé : quand ça arrive, la puce est
 * discrète. Elle passe en orange quand ça ne vient plus — c'est le seul moment
 * où elle a quelque chose à dire.
 */
/*
 * L'ETAT LIVE D'UNE TENTATIVE DE SYNCHRO DEPUIS L'APPLICATION LOCALE.
 *
 * Il prime sur l'etat serveur dans le badge : « synchronisation… » puis, selon
 * l'issue, le silence (le badge redevient « à jour » apres rechargement) ou une
 * raison. Une seule tentative en vol a la fois.
 */
let SYNC_APP = { etat: 'idle', message: '' };   // idle | encours | hors | echec
let SYNC_DERNIERE = 0;                           // horodatage de la derniere tentative
let SYNC_GEN = 0;                                // jeton de generation, contre les chevauchements

/** La première version de Machi Tool qui relève la demande de synchro déposée sur le site. */
const VERSION_LIT_LA_DEMANDE = '1.19.0';
const versionAuMoins = (v, min) => {
  const a = String(v).split('.').map(Number), b = String(min).split('.').map(Number);
  for (let i = 0; i < 3; i++) if ((a[i] || 0) !== (b[i] || 0)) return (a[i] || 0) > (b[i] || 0);
  return true;
};

function qsSynchroMarkup(sy) {
  const surAujourdhui = QS_JOUR === S.today;
  // L'état live d'une tentative ne concerne QUE le jour courant : sur un jour
  // passé (qui ne se synchronise jamais), le badge doit refléter son propre `sy`,
  // pas un échec relatif à aujourd'hui resté affiché.
  if (surAujourdhui) {
    if (SYNC_APP.etat === 'encours')
      return `<span class="qssync" title="Tentative de synchronisation avec Machi Tool">${
        ico('antenne', 11)}synchronisation…</span>`;
    // Une tentative a eu lieu et a échoué : on affiche SA RAISON, jamais un
    // simple « désynchronisé ». C'est tout l'objet du badge — dire pourquoi.
    if (SYNC_APP.etat === 'hors' || SYNC_APP.etat === 'echec') {
      /*
       * LA VERSION, QUAND ELLE EXPLIQUE L'ÉCHEC. « Demande déposée, il l'enverra
       * à son prochain relevé » suppose une application qui sait lire la
       * demande (1.19 et plus). Si la dernière qui a parlé est plus vieille, la
       * demande ne sera jamais lue : autant le dire, et dire quoi faire.
       */
      const v = sy?.version;
      const vieille = v && !versionAuMoins(v, VERSION_LIT_LA_DEMANDE);
      const msg = SYNC_APP.message + (vieille
        ? ` · Machi Tool ${v} ne sait pas encore lire la demande, mets-le à jour (clic droit sur son icône)` : '');
      return `<span class="qssync tard" title="${esc(msg)}">${ico('antenne', 11)}${esc(msg)}</span>`;
    }
  }
  if (!sy) return '';
  if (sy.depuis_min == null) {
    // Jamais rien reçu : la raison n'est pas « c'est vieux », c'est que rien
    // n'est jamais arrivé. On le dit, et on dit quoi vérifier.
    return `<span class="qssync muet" title="Aucun digest n’a jamais été reçu de Machi Tool. Vérifie que l’application tourne, que l’envoi au site est coché, et que la clé de la passerelle est la même des deux côtés.">${
      ico('antenne', 11)}Machi Tool ne s’est jamais connecté</span>`;
  }
  const frais = sy.depuis_min < SYNCHRO_FRAICHE;
  const quand = depuisMot(sy.depuis_min);
  if (frais)
    return `<span class="qssync"
      title="Dernier envoi reçu ${esc(quand)}${sy.version ? ` par Machi Tool ${esc(sy.version)}` : ''}${sy.dernierJour ? ` · dernière journée couverte : ${fmtDay(sy.dernierJour)}` : ''}">${
      ico('antenne', 11)}à jour</span>`;
  /*
   * PAS FRAIS : ON N'ÉCRIT JAMAIS « désynchronisé · il y a 14 h » TOUT SEUL.
   *
   * Ce message disait le symptôme sans la cause. Sur aujourd'hui, une
   * vérification est lancée en parallèle (chargerQS) et sa raison — Machi Tool
   * éteint, clé absente, site qui refuse — remplacera ceci dès qu'elle rentre.
   * En attendant, on annonce la vérification plutôt qu'un reproche muet.
   */
  const detail = `Dernier envoi reçu ${esc(quand)}${sy.dernierJour ? ` · dernière journée couverte : ${fmtDay(sy.dernierJour)}` : ''}`;
  if (surAujourdhui)
    return `<span class="qssync tard" title="${detail} — on redemande à Machi Tool un état à jour.">${
      ico('antenne', 11)}rien reçu depuis ${esc(quand)} — vérification…</span>`;
  // Sur un jour passé, il ne se resynchronise plus : on dit l'état, sans alarme.
  return `<span class="qssync tard" title="${detail}">${
    ico('antenne', 11)}dernier envoi ${esc(quand)}</span>`;
}

/* ===================== CE QUI A ETE REGARDE, ET AVEC QUOI =====================
 *
 * LA DONNEE ETAIT DEJA LA, ET PERSONNE NE LA VOYAIT. Le digest de Machi Tool
 * porte deux familles qui repondent tout de suite a « ma journee est passee
 * ou ? » -- les titres de pages web d'un cote, le temps par application de
 * l'autre. Elles n'existaient qu'au fond de « ce qui est arrive · 75 champs »,
 * derriere deux replis, melangees a soixante-treize autres lignes.
 *
 * ON NE RECALCULE RIEN : `lireDigest` a deja fait le regroupement cote serveur,
 * avec ses tetes et son « + 21 autres ». On remonte simplement les deux
 * familles qu'on sait nommer, telles quelles, en haut du panneau.
 *
 * DES BARRES, PAS DES CHIFFRES SEULS. On ne sait pas ce que compte la famille
 * « web » -- des secondes, des echantillons, des visites : l'application qui
 * envoie ne le dit pas, et `digest.js` refuse de le supposer. Une barre
 * proportionnelle au total de la famille se lit sans unite, et le nombre reste
 * ecrit a cote pour qui veut le sien.
 *
 * LE RESTE N'EST PAS EFFACE. « + 21 autres » garde sa ligne, avec son poids :
 * une donnee arrivee a le droit d'etre vue, et cacher sans le dire ferait
 * croire qu'elle n'est pas arrivee.
 */
const FAM_WEB = ['web', 'navigateur', 'browser', 'site', 'page', 'onglet', 'url', 'titre'];
const FAM_APP = ['contexte', 'application', 'app', 'fenetre', 'window', 'process', 'programme', 'logiciel'];

const familleEst = (nom, mots) => {
  const k = String(nom ?? '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  return mots.some(m => k.includes(m));
};

/** Une famille du digest, en lignes avec leur barre. */
function qsFamVue(f, titre, icone) {
  if (!f) return '';
  const total = f.total || 1;
  const ligne = (nom, valeur, cle, reste = false) => {
    const part = Math.max(2, Math.round((valeur / total) * 100));
    return `<div class="qsvl${reste ? ' reste' : ''}">
      <span class="qsvn" title="${esc(nom)}">${esc(nom)}</span>
      <span class="qsvb"><i style="width:${part}%"></i></span>
      <span class="qsvv mono">${esc(qsValeur(cle, valeur, f.nom))}</span>
    </div>`;
  };
  /*
   * NOTRE TITRE, ET LE SIEN. Le nôtre parce que « temps par contexte » ne dit
   * rien à qui ouvre la page ; le sien à côté parce que ce n'est pas à nous de
   * renommer ce que l'application a choisi d'appeler comme ça — `digest.js`
   * s'en tient à cette règle, et l'affichage ne va pas la défaire.
   */
  const sien = qsNom(f.nom);
  return `<div class="qsvue">
    <div class="qsvt">${ico(icone, 12)}<span>${esc(titre)}</span>
      <span class="faint">${esc(sien)} · ${f.n} entrée${f.n > 1 ? 's' : ''}</span>
      <span class="qsvtot mono">${esc(qsValeur(f.nom, f.total))}</span></div>
    ${f.tetes.map(t => ligne(t.nom, t.valeur, t.cle)).join('')}
    ${f.reste ? ligne(`+ ${f.reste} autres`, f.resteTotal, f.nom, true) : ''}
  </div>`;
}

function qsVuMarkup(lu) {
  const fams = lu?.familles ?? [];
  /* Le contexte AVANT le web : « avec quoi » cadre « quoi ». Et les deux
     familles se cherchent par leur nom parce que c'est l'application qui
     envoie qui le choisit -- elle peut l'appeler « temps par contexte »
     aujourd'hui et autrement demain. */
  const app = fams.find(f => familleEst(f.nom, FAM_APP));
  const web = fams.find(f => f !== app && familleEst(f.nom, FAM_WEB));
  if (!app && !web) return '';
  return `<div class="qsvues">
    ${qsFamVue(app, 'Les applications', 'code')}
    ${qsFamVue(web, 'Ce que tu as regardé', 'globe')}
  </div>`;
}

function qsNuitMarkup(nuit, archetype, jour, usage) {
  if (!nuit && !archetype && !usage) return '';
  return `<div class="qsallure">
    ${qsNuitLigne(nuit)}
    ${qsJourneeLigne(archetype, usage)}
    ${/* CE QUE C'EST, ET CE QUE CE N'EST PAS. Sans cette ligne, une étiquette
          posée par une machine s'installe dans la tête — et ce produit refuse
          ça depuis le premier jour. Elle a sa ligne à elle, sous les chiffres
          qu'elle qualifie, et pas au milieu d'eux. */''}
    ${archetype ? '<p class="qsarchnote">Ça décrit ta journée d’ordinateur, pas toi.</p>' : ''}
  </div>`;
}

/**
 * LA NUIT EN UNE LIGNE : combien, de quand à quand, et ce qui a dépassé.
 *
 * L'ORDRE EST CELUI DE LA QUESTION. « J'ai mal dormi ? » se répond par une
 * durée ; les deux bornes ne viennent qu'après, pour situer cette durée dans la
 * journée. Elles étaient à égalité de taille avec elle, ce qui obligeait à lire
 * les trois pour trouver celle qu'on cherchait.
 *
 * MESURÉ / DÉDUIT, LA RÈGLE DU PRODUIT TIENT JUSQU'ICI. Une heure relevée par
 * une montre s'écrit pleine ; une heure déduite de la dernière activité de la
 * machine porte un trait pointillé, et son infobulle dit ce qu'elle est
 * vraiment. Faire passer « dernière activité » pour « couché » serait inventer
 * une heure d'endormissement que personne n'a relevée.
 */
function qsNuitLigne(nuit) {
  if (!nuit) return '';
  const borne = (heure, mesure, dessin, mot, proxy) => heure == null ? '' : `<span
    class="qsab${mesure ? '' : ' lu'}" title="${esc(mesure ? mot : proxy)}">${ico(dessin, 12)}<span
    class="mono">${esc(heure)}</span></span>`;

  /* Les deux bornes tiennent dans UN seul morceau : « 02:40 → 11:20 » se lit
     d'un trait, alors que trois morceaux séparés par l'espacement de la ligne
     donnaient trois choses à rapprocher de l'œil. */
  const bornes = nuit.coucher == null && nuit.lever == null ? '' : `<span class="qsaborne">
    ${borne(nuit.coucher, nuit.coucherMesure, 'lune', 'couché', 'dernière activité de la machine — aucune heure de coucher n’a été mesurée')}
    ${nuit.coucher != null && nuit.lever != null ? '<span class="qsfl">→</span>' : ''}
    ${borne(nuit.lever, nuit.leverMesure, 'soleil', 'levé', 'première activité de la machine — aucune heure de lever n’a été mesurée')}
  </span>`;

  return `<div class="qsalig">
    ${nuit.duree != null
      ? `<span class="qsadur mono" title="de sommeil">${esc(qsDuree(nuit.duree))}</span>`
      : ''}
    ${bornes}
    ${/* Ce qui dépasse, et seulement ce qui dépasse. Une phrase chaque matin
          est une phrase qu'on n'ouvre plus au bout d'une semaine — « une nuit
          comme les autres » se dit donc en trois mots, en gris, à la fin. */''}
    ${nuit.dit?.length
      ? `<span class="qsecarts">${nuit.dit.map(p =>
          `<span class="qsecart ${esc(p.sens)}">${esc(p.texte)}</span>`).join('')}</span>`
      : '<span class="qsecart calme">une nuit comme les autres</span>'}
  </div>`;
}

/**
 * LA JOURNÉE D'ORDINATEUR : sa forme, et de quoi elle était faite.
 *
 * L'ÉTIQUETTE NE VOYAGE JAMAIS SANS SES CHIFFRES. C'est la règle du fichier qui
 * la calcule, et elle survit au passage en une ligne : les preuves restent
 * écrites à côté du nom, en gris, et les durées par famille suivent sur la même
 * ligne. Un mot posé par une machine qu'on ne peut pas contester s'installe
 * dans la tête ; celui-ci se vérifie en trois secondes.
 *
 * CE QU'ON A CONSULTÉ SE DIT EN ICÔNES, PAS EN ÉTIQUETTES. Six familles avec
 * leur nom écrit feraient six mots pour six durées qu'on lit déjà ; le nom et
 * la part restent dans l'infobulle, où l'on va quand on ne reconnaît pas un
 * dessin.
 */
function qsJourneeLigne(archetype, usage) {
  if (!archetype && !usage) return '';
  /* Brut ici, échappé au moment de l'écrire : joindre des morceaux déjà
     échappés puis les repasser dans `esc` donnerait « &amp;quot; » à l'écran. */
  const preuves = (archetype?.preuves ?? []).map(p => `${p.quoi} ${p.valeur}`).join(' · ');

  return `<div class="qsalig qsaligjour">
    ${archetype ? `<span class="qsarchn">
      <span class="qsarchi">${ico(ICO_ARCHETYPE[archetype.cle] ?? 'point', 13)}</span>${esc(archetype.nom)}</span>` : ''}
    ${preuves ? `<span class="qsarchp">${esc(preuves)}</span>` : ''}
    ${usage ? `<span class="qsctxs">${usage.parts.map(p =>
      `<span class="qsctx" title="${esc(p.nom)} · ${p.part} % de ${esc(qsDuree(usage.total))} d’écran">${
        ico(ICO_FAMILLE[p.fam] ?? 'point', 12)}<span class="mono">${esc(qsDuree(p.minutes))}</span></span>`).join('')}</span>` : ''}
  </div>`;
}

/** « 6 h 20 », « 45 min ». Les minutes du serveur, lisibles. */
function qsDuree(min) {
  const m = Math.abs(Math.round(min ?? 0));
  if (m < 60) return `${m} min`;
  const r = m % 60;
  return r ? `${Math.floor(m / 60)} h ${String(r).padStart(2, '0')}` : `${Math.floor(m / 60)} h`;
}

/**
 * =====================================================================
 * LE PANNEAU, EN QUELQUES LIGNES.
 *
 * Il montrait treize cartes de séries avec leurs courbes et leurs bornes,
 * derrière un bouton, avec un sélecteur de fenêtre. Sur des données réelles ça
 * donnait quarante lignes de titres de pages : tout était là, rien ne se
 * lisait, et il fallait deux clics pour y arriver.
 *
 * Il ne reste que ce qu'on vient chercher, et ça tient en trois blocs :
 *
 *   1. LA NUIT — combien de temps, couché quand, levé quand, et l'écart à SA
 *      propre normale.
 *   2. LA FORME DE LA JOURNÉE — un archétype, avec les chiffres qui l'ont
 *      produit, parce qu'une étiquette sans ses chiffres ne se conteste pas.
 *   3. QUELQUES PUCES — le temps d'écran, où il est passé, le rythme.
 *
 * Le reste — les séries, les journées d'avant, le digest brut — se replie. Il
 * n'est pas supprimé : une donnée arrivée a le droit d'être vue, et la cacher
 * sans le dire ferait croire qu'elle n'est pas arrivée.
 * =====================================================================
 */
function qsPanneauMarkup(d) {
  if (!d) return '<div class="card qspan"><p class="jvide">…</p></div>';

  const rien = !d.series.length && !d.activite.length;
  if (rien) {
    return `<div class="card qspan">
      <div class="qstete"><h2>${ico('antenne', 15)}Quantified self</h2></div>
      <p class="sub" style="margin:0">Rien n'est arrivé. Le branchement est dans
      <b>Réglages › Quantified self</b>.</p></div>`;
  }

  const series = [...d.series].sort((a, b) =>
    (b.lien ? 1 : 0) - (a.lien ? 1 : 0) || b.n - a.n || a.cle.localeCompare(b.cle));
  const lies = series.filter(s => s.lien).length;
  const brut = d.jourActivite ?? null;

  /*
   * LE PANNEAU DECRIT LE JOUR OUVERT, ET LE DIT.
   *
   * Il annoncait « la derniere journee recue · 1 sep » sous le titre du 2, et
   * affichait la nuit du 1er a cote de « rien n'a ete dit ce jour-la ». Deux
   * journees differentes sur la meme page, sans que rien ne les distingue.
   *
   * Quand rien n'est arrive, on l'ecrit -- et la puce de synchro dit si c'est
   * parce qu'il ne s'est rien passe ou parce que plus rien n'arrive. Ce sont
   * deux phrases opposees, et seule la seconde se verifie.
   */
  const vide = d.recu === false;
  return `
    <div class="card qspan">
      <div class="qstete">
        <h2>${ico('antenne', 15)}Quantified self</h2>
        <span id="qssyncbadge">${qsSynchroMarkup(d.synchro)}</span>
      </div>
      ${d.jourLu ? `<div class="qsjour k faint">${fmtDay(d.jourLu)}</div>` : ''}

      ${vide ? `<p class="jvide qsrien">Rien n'est arrivé ce jour-là.</p>` : `
        ${qsNuitMarkup(d.nuit, d.archetype, d.jourLu, d.usage)}
        ${qsPucesMarkup(d)}
        ${qsVuMarkup(d.jourActivite?.lu)}
      `}

      ${/* TOUT LE RESTE SE REPLIE. Les séries répondent à « comment ça
            évolue », le brut à « qu'est-ce qui est arrivé exactement » : deux
            questions qu'on ne pose pas en ouvrant. */''}
      ${/* LE BRUT AUSSI SUIT LE JOUR OUVERT. Il montrait la dernière journée
            reçue pendant que le reste du panneau en décrivait une autre. */''}
      ${brut?.digest ? `<details class="qsbrutd">
        <summary>ce qui est arrivé le ${fmtDay(brut.date)} · ${brut.lu?.champs ?? Object.keys(brut.digest).length} champs</summary>
        ${qsLuMarkup(brut.lu)}
        <details class="qsbrutd"><summary>tel quel</summary>${qsArbre(brut.digest)}</details>
      </details>` : ''}

      ${series.length ? `<details class="qsseriesd">
        <summary>${series.length} série${series.length > 1 ? 's' : ''} de mesures${
          lies ? ` · ${lies} qui ${lies > 1 ? 'vont' : 'va'} avec tes journées` : ''}</summary>
        <div class="qsseries">${series.map(x => qsSerieMarkup(x, d.jusqu_au)).join('')}</div>
        ${lies ? `<p class="qsnote">Les séries en couleur vont avec tes journées notées — pas
          « à cause de », <b>avec</b>. Le sens, s'il y en a un, t'appartient.</p>` : ''}
      </details>` : ''}
    </div>`;
}

/**
 * QUELQUES PUCES, ET PAS UNE DE PLUS.
 *
 * Une valeur, ce qu'elle est, et son écart à SA normale quand on en a une. Pas
 * de courbe, pas de bornes, pas de moyenne : ce sont des réponses à d'autres
 * questions, et elles sont repliées plus bas.
 *
 * Une puce ne s'écrit que si son chiffre existe. Une ligne vide, un tiret, un
 * zéro qui veut dire « on ne sait pas » : chacun apprend à ne plus lire.
 */
function qsPucesMarkup(d) {
  const p = [];
  const j = d.jour ?? {};

  if (j.ecran != null) {
    p.push({ v: qsDuree(Math.round(j.ecran / 60)), k: 'devant un écran',
             note: j.ecranEcart != null && Math.abs(j.ecranEcart) >= 30
               ? `${qsDuree(Math.abs(j.ecranEcart))} de ${j.ecranEcart > 0 ? 'plus' : 'moins'} que d'habitude`
               : null,
             sens: j.ecranEcart > 0 ? 'plus' : j.ecranEcart < 0 ? 'moins' : null });
  }
  /*
   * PAS DE PUCE « OÙ C'EST PASSÉ » : la ligne d'allure la dit déjà, en mieux.
   * « 70 % de navigation » ne nomme que la plus grosse famille ; la rangée
   * d'icônes juste au-dessus les donne toutes, avec leurs durées. Deux
   * affichages du même fait, dont le plus voyant est le moins complet.
   *
   * `j.ou` reste dans la charge utile du serveur : il n'est pas faux, il est
   * dit ailleurs, et le retirer de la route obligerait à le recalculer le jour
   * où quelqu'un le réaffiche.
   */
  if (j.bascules != null) {
    p.push({ v: qsNb(j.bascules), k: 'bascules de fenêtre',
             note: j.basculesFois != null
               ? `${virgule(j.basculesFois.toFixed(1))}× ta normale` : null,
             sens: j.basculesFois > 1.15 ? 'plus' : j.basculesFois < 0.85 ? 'moins' : null });
  }
  if (j.pauses != null) p.push({ v: qsNb(j.pauses), k: 'pauses' });

  if (!p.length) return '';
  return `<ul class="qspuces">${p.map(x => `<li class="qspuce${x.sens ? ' ' + x.sens : ''}">
    <span class="qspv mono">${esc(x.v)}</span>
    <span class="qspk">${esc(x.k)}</span>
    ${x.note ? `<span class="qspn">${esc(x.note)}</span>` : ''}
  </li>`).join('')}</ul>`;
}

/**
 * QUATRE-VINGT-DIX JOURS, ET PLUS DE SÉLECTEUR.
 *
 * Il y en avait trois — 30 j, 90 j, 1 an — et ils réglaient quelque chose que
 * personne ne vient régler : ce qu'on regarde ici est SA JOURNÉE, pas une
 * tendance. La fenêtre ne sert plus qu'à donner aux médianes de quoi être des
 * médianes, et quatre-vingt-dix jours suffisent pour ça.
 */
const QS_FENETRE = 90;

async function chargerQS(jour = null, { syncAuto = true } = {}) {
  const vise = jour ?? QS_JOUR ?? S.today;
  /*
   * ON REDEMANDE QUAND LE JOUR CHANGE. Le panneau était chargé une fois et
   * gardé : en feuilletant le calendrier, il continuait à décrire la journée
   * d'où l'on venait, sous le titre de celle qu'on regardait.
   */
  const vide = !QS_DATA || QS_JOUR !== vise;
  QS_JOUR = vise;
  const hote = $('#qspanneau');
  // Au premier chargement seulement : ensuite on garde ce qui est affiché
  // plutôt que de le faire clignoter pour le remettre identique.
  if (hote && vide) hote.innerHTML = qsPanneauMarkup(null);
  try { QS_DATA = await api(`/api/qs/contenu?jours=${QS_FENETRE}&jour=${encodeURIComponent(vise)}`); }
  catch (err) { QS_DATA = null;
    const h = $('#qspanneau');
    if (h) h.innerHTML = `<div class="card"><p class="warn">${esc(err.message)}</p></div>`;
    return; }
  /*
   * UNE REPONSE EN RETARD N'ECRASE PAS UN JOUR PLUS RECENT. Trois clics rapides
   * sur « jour suivant » lancent trois requêtes ; si la première rentre en
   * dernier, elle repeint le panneau avec une journée qu'on a déjà quittée.
   */
  if (QS_JOUR !== vise) return;
  const h = $('#qspanneau');
  if (h) h.innerHTML = qsPanneauMarkup(QS_DATA);

  /*
   * ON OUVRE UNE JOURNEE ENCORE OUVERTE : ON VA CHERCHER LE FRAIS.
   *
   * Regarder aujourd'hui declenche un tirage du digest a jour sur la machine,
   * sans attendre le prochain envoi automatique de Machi Tool. On ne le fait que
   * pour la journee vecue courante (les jours passes ne bougent plus), et on
   * s'espace : inutile de tirer a chaque aller-retour de calendrier.
   */
  const desync = QS_DATA?.synchro && QS_DATA.synchro.depuis_min != null
                 && QS_DATA.synchro.depuis_min >= SYNCHRO_FRAICHE;
  const aAttendu = Date.now() - SYNC_DERNIERE > 45000;
  // Ni pendant une tentative ('encours'), ni pendant sa fenêtre de relance
  // ('hors') : sinon deux tirages se chevauchent et le « un seul essai » saute.
  const libre = SYNC_APP.etat !== 'encours' && SYNC_APP.etat !== 'hors';
  if (syncAuto && vise === S.today && (desync || aAttendu) && libre)
    synchroniserDepuisApp(vise);
}

/** Le badge de synchro, remis a jour seul pendant une tentative. */
function rafraichirBadgeSync() {
  const el = $('#qssyncbadge');
  if (el) el.innerHTML = qsSynchroMarkup(QS_DATA?.synchro ?? null);
}

/**
 * RELANCER MACHI TOOL QUAND IL NE REPOND PAS.
 *
 * Un navigateur ne demarre aucun programme local ; le seul geste permis est
 * d'ouvrir une URL de schema, que Windows associe a l'application. On passe par
 * un lien invisible plutot que par `location`, pour ne pas quitter la page.
 */
function lancerApp() {
  try {
    const a = document.createElement('a');
    a.href = 'machitool://sync';
    a.style.display = 'none';
    document.body.appendChild(a);
    a.click();
    a.remove();
  } catch { /* schema non enregistre : rien a faire de plus */ }
}

/**
 * TIRER LE DIGEST DU JOUR DEPUIS L'APPLICATION LOCALE, ET LE RANGER.
 *
 * Le navigateur, sur le meme poste que Machi Tool, appelle 127.0.0.1 avec la
 * cle de la passerelle (celle qu'il tient deja), puis relaie le digest au site
 * par la meme route que l'application. Succes : le panneau se recharge et se met
 * a jour tout seul. Echec : on dit pourquoi. Injoignable : sans doute eteint,
 * on tente de le relancer par le schema d'URL, puis un seul nouvel essai.
 */
async function synchroniserDepuisApp(jour, { relance = true } = {}) {
  // Un seul vol à la fois : ni pendant la tentative ('encours'), ni pendant sa
  // fenêtre de relance ('hors'). Sinon deux tirages se chevauchent.
  if (SYNC_APP.etat === 'encours' || SYNC_APP.etat === 'hors') return;
  SYNC_DERNIERE = Date.now();
  const gen = ++SYNC_GEN;                 // jeton : une tentative plus récente prime
  SYNC_APP = { etat: 'encours', message: '' };
  rafraichirBadgeSync();

  // Un fetch vers 127.0.0.1 qui se connecte mais ne répond pas (app en cours de
  // démarrage, handler bloqué) laisserait le badge coincé sur « synchronisation… »
  // et bloquerait toute relance. Un délai court le bascule en échec/hors.
  const tireAvecDelai = (u, opts = {}, ms = 4000) => {
    const ctrl = new AbortController();
    const t = setTimeout(() => ctrl.abort(), ms);
    return fetch(u, { ...opts, signal: ctrl.signal }).finally(() => clearTimeout(t));
  };

  let cle, url;
  try { ({ cle, url } = await api('/api/passerelle/local')); }
  catch { SYNC_APP = { etat: 'echec', message: 'clé de passerelle introuvable' }; return rafraichirBadgeSync(); }
  if (!cle) {
    SYNC_APP = { etat: 'echec', message: 'aucune clé — crée-la dans Réglages › La passerelle' };
    return rafraichirBadgeSync();
  }

  let charge;
  try {
    // `?tout=1` : on demande TOUT l'historique d'un coup — chaque jour avec son
    // lever, son coucher, son temps d'écran — pour tout remettre à jour en un
    // seul aller-retour. Une version d'application d'avant ignore le paramètre
    // et rend le seul digest du jour ; on sait retomber dessus plus bas.
    const r = await tireAvecDelai(url + '/activite?tout=1', { headers: { 'X-Machitool-Cle': cle } });
    if (!r.ok) {
      SYNC_APP = { etat: 'echec', message: r.status === 401
        ? 'Machi Tool refuse la clé' : `Machi Tool a répondu ${r.status}` };
      return rafraichirBadgeSync();
    }
    charge = await r.json();
  } catch {
    // Injoignable ou muet : sans doute éteint. On le relance, puis un unique
    // nouvel essai — mais seulement si aucune tentative plus récente n'a pris la
    // main entre-temps (jeton de génération).
    /* LE FILET : la demande part par le site.
       Machi Tool interroge le site toutes les quelques minutes ; on y dépose
       « envoie ta journée ». C'est ce qui fait marcher « synchroniser » depuis
       un téléphone, ou quand le serveur local ne répond pas. */
    api('/api/passerelle/synchro', {}).catch(() => null);
    SYNC_APP = { etat: 'hors', message: relance
      ? 'Machi Tool ne répond pas — relance en cours, et la demande est déposée'
      : 'Machi Tool ne répond pas — demande déposée, il l’enverra à son prochain relevé' };
    rafraichirBadgeSync();
    if (relance) {
      lancerApp();
      setTimeout(() => {
        if (SYNC_GEN !== gen) return;    // une autre tentative est passée : on s'efface
        SYNC_APP = { etat: 'idle', message: '' };
        synchroniserDepuisApp(jour, { relance: false });
      }, 6000);
    }
    return;
  }

  try {
    // Tout l'historique si l'application l'a rendu ({jours:[...]}), sinon le
    // seul digest du jour (application d'avant). Le site accepte les deux.
    const corps = Array.isArray(charge?.jours) ? { jours: charge.jours } : charge;
    const r = await tireAvecDelai('/api/machitool/activite', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Machitool-Cle': cle },
      body: JSON.stringify(corps)
    }, 12000);
    if (!r.ok) { SYNC_APP = { etat: 'echec', message: 'le site a refusé le digest' }; return rafraichirBadgeSync(); }
  } catch {
    SYNC_APP = { etat: 'echec', message: 'envoi au site impossible' };
    return rafraichirBadgeSync();
  }

  SYNC_APP = { etat: 'idle', message: '' };
  // RÉPONSE EN RETARD : si l'utilisateur a changé de jour pendant la synchro (1
  // à quelques secondes), on ne le ramène pas de force sur le jour synchronisé.
  // Le digest est déjà rangé côté serveur ; le jour regardé récupérera le frais
  // à sa prochaine ouverture. On se contente de rafraîchir le badge.
  const affiche = JOUR_DANS === 'moi' ? MIRROR_DATE : QS_JOUR;
  if (jour !== affiche) return rafraichirBadgeSync();
  if (JOUR_DANS === 'moi') await renderMoi(jour, { garderCal: true });
  else await chargerQS(jour, { syncAuto: false });
}

/* ============================= routage ============================= */

/**
 * LA BORNE CIVILE, LA OU « AUJOURD'HUI » NE SUFFIT PAS.
 *
 * `S.today` est la journée VÉCUE : à 2 h du matin, c'est encore la veille, et
 * c'est ce qu'on veut partout où l'on parle de sa journée. Mais une date
 * MAXIMALE — celle d'un repère, celle d'une note de carnet, le jour suivant
 * dans la navigation — est celle du calendrier : bornée à la journée vécue, la
 * journée d'après deviendrait injoignable toutes les nuits.
 *
 * Le repli sur `S.today` couvre un état servi par une version d'avant.
 */
const jourCivil = () => S?.jourCivil ?? S?.today;

/* ============================== vue : chercher ==============================
 *
 * RETROUVER UN MOT OU UNE PHRASE, PARTOUT OÙ ON L'A ÉCRIT.
 *
 * Pas « ma carte » (les proximités, ce qui se ressemble) : ici on cherche le
 * texte EXACT, et on veut toutes ses instances — chaque jour, chaque fois, à
 * quelle heure. « Combien de fois j'ai parlé de ça, et quand » se répond en le
 * voyant, pas en s'en souvenant. Chaque résultat ouvre sa journée.
 */
let RECH = { q: '', data: null };

/*
 * LES CORRÉLATIONS : ce qui revient dans tes bonnes journées, et dans les
 * mauvaises. On ne charge qu'à l'ouverture du volet — c'est une question qu'on
 * se pose, pas un chiffre qu'on surveille — et on garde la réponse tant qu'on
 * reste dans « Moi ».
 */
let CORREL = { data: null, charge: false };

/* Surligne le terme cherché dans un extrait. Comme `highlight`, on cherche sur
   une copie aplatie de MÊME longueur (accents retirés), pour que les positions
   restent valides sur le texte d'origine et que « fatigue » éclaire « fatigué ». */
function surlignerTerme(texte, q) {
  const motif = echapRe(aplat(String(q)));
  if (!motif.trim()) return esc(texte);
  const plat = aplat(texte);
  const re = new RegExp(motif, 'gi');
  const spans = [];
  let m;
  while ((m = re.exec(plat)) !== null) {
    spans.push([m.index, m.index + m[0].length]);
    if (m.index === re.lastIndex) re.lastIndex++;   // pas de boucle sur un vide
  }
  if (!spans.length) return esc(texte);
  let out = '', cur = 0;
  for (const [a, b] of spans) { out += esc(texte.slice(cur, a)) + `<mark>${esc(texte.slice(a, b))}</mark>`; cur = b; }
  return out + esc(texte.slice(cur));
}

function rechResultatsMarkup(d) {
  if (!d) return `<p class="sub rechvide">Tape un mot ou une phrase pour retrouver partout où tu l'as écrit — chaque jour, chaque fois, avec l'heure.</p>`;
  if (d.court) return `<p class="sub rechvide">Au moins deux lettres.</p>`;
  if (!d.total) return `<p class="sub rechvide">Rien trouvé pour « ${esc(d.q)} » dans ce que tu as écrit.</p>`;
  const nJ = d.jours.length;
  const entete = `<p class="rechcompte"><b>${d.total}</b> fois, sur <b>${nJ}</b> jour${nJ > 1 ? 's' : ''}${
    d.tronque ? ' <span class="faint">· les 500 premières</span>' : ''}</p>`;
  const jours = d.jours.map(j => `
    <section class="rechjour">
      <button class="rechdate" data-goto="${j.date}">${fmtDay(j.date)}<span class="faint mono"> · ${j.hits.length}</span></button>
      <ul class="rechhits">
        ${j.hits.map(h => `<li class="rechhit" data-goto="${j.date}"${
          h.id ? ` data-vise="${esc(String(h.id))}"` : ''} title="Ouvrir le ${fmtDay(j.date)} sur cette phrase">
          <span class="rechh mono">${fmtTime(h.ts)}</span>
          <span class="rechtx">${surlignerTerme(h.extrait, d.q)}${h.rangee ? ' <span class="rechrangee">note</span>' : ''}</span>
        </li>`).join('')}
      </ul>
    </section>`).join('');
  return entete + jours;
}

/*
 * LA RECHERCHE VIT DANS « MOI », en haut, repliée jusqu'à ce qu'on tape.
 *
 * Un onglet à part faisait un aller-retour pour une chose qu'on fait en
 * regardant sa journée. Ici c'est une barre, sur place : on tape, les
 * résultats tombent dessous, un clic ouvre le jour. Repliée, elle ne prend
 * qu'une ligne — le tableau de bord reste ce qu'il était.
 */
function moiRechercheMarkup() {
  const actif = !!(RECH.q && RECH.data);
  return `<div class="moirech${actif ? ' actif' : ''}">
    <form id="rechForm" class="rechbar" autocomplete="off" role="search">
      <span class="rechbico">${ico('loupe', 15)}</span>
      <input id="rechInput" type="search" name="q" value="${esc(RECH.q)}"
             placeholder="Chercher un mot ou une phrase dans tout ce que tu as écrit…"
             aria-label="Chercher dans tout ce que tu as écrit">
      ${RECH.q ? `<button type="button" class="rechclear" id="rechClear" aria-label="Effacer la recherche">${ico('fermer', 14)}</button>` : ''}
    </form>
    <div id="moiRechRes" class="moirechres">${actif ? rechResultatsMarkup(RECH.data) : ''}</div>
  </div>`;
}

/** Branche la barre de recherche de « Moi » : frappe (débattue), Entrée, effacer. */
function wireRechercheMoi() {
  const form = $('#rechForm'), input = $('#rechInput'), box = $('#moiRechRes');
  if (!form || !input || !box) return;
  const lancer = async () => {
    const q = input.value.trim();
    RECH.q = q;
    if (q.length < 2) {
      RECH.data = q ? { q, total: 0, jours: [], court: true } : null;
      box.innerHTML = RECH.data ? rechResultatsMarkup(RECH.data) : '';
      $('.moirech')?.classList.toggle('actif', !!RECH.data);
      return;
    }
    box.innerHTML = `<p class="sub rechvide">Recherche…</p>`;
    $('.moirech')?.classList.add('actif');
    try { RECH.data = await api(`/api/chercher?q=${encodeURIComponent(q)}`); }
    catch (err) { box.innerHTML = `<p class="warn" style="margin:10px 2px">${esc(err.message)}</p>`; return; }
    box.innerHTML = rechResultatsMarkup(RECH.data);
  };
  form.addEventListener('submit', e => { e.preventDefault(); lancer(); });
  // Recherche à la frappe, mais espacée : on ne tire pas à chaque lettre.
  let deb;
  input.addEventListener('input', () => { clearTimeout(deb); deb = setTimeout(lancer, 250); });
}

/**
 * QUI SE SOUVIENT DES REPLIS — UN SEUL ÉCOUTEUR, POSÉ UNE FOIS.
 *
 * `toggle` NE REMONTE PAS : il ne bouillonne pas, donc on l'écoute en CAPTURE
 * sur la vue, plutôt que d'en accrocher un par `<details>`.
 *
 * IL ÉTAIT POSÉ DANS LES FONCTIONS DE RENDU, DONC À CHAQUE RENDU. `#view` n'est
 * jamais remplacé — seul son `innerHTML` l'est — et `go()` ne défait que
 * `onclick`, pas les écouteurs ajoutés par `addEventListener`. Ils s'empilaient
 * donc sans fin : MESURÉ à six écouteurs après cinq allers-retours entre deux
 * vues, et rien ne les enlève jamais. Chaque reconstruction de la vue refait
 * naître les `<details open>`, ce qui émet un `toggle` par groupe ouvert — et
 * chacun réveillait alors toute la pile.
 *
 * ET CHACUN NE RÉCLAME QUE SES PROPRES REPLIS. Celui de la vue journal disait
 * « si ce n'est pas le carnet, ce sont les repères » : ouvrir un groupe des
 * Réglages écrivait donc dans `REPERES_PLI`, qui n'a rien à voir. Deux vues qui
 * se partagent un événement doivent chacune reconnaître ce qui est à elles.
 */
function suivreLesReplis() {
  document.getElementById('view')?.addEventListener('toggle', e => {
    const d = e.target.closest?.('[data-pli]');
    const pli = d?.dataset?.pli;
    if (!pli) return;
    if (pli === 'carnet') { CARNET_PLI = d.open; return; }
    if (pli === 'reperes') { REPERES_PLI = d.open; return; }
    if (!d.classList.contains('rgroupe')) return;
    if (d.open) REGLAGES_OUVERTS.add(pli);
    else REGLAGES_OUVERTS.delete(pli);
  }, true);
}

/*
 * LE VOLET DES CORRÉLATIONS.
 *
 * Replié par défaut : c'est la recherche stat « profonde », on la déplie quand
 * on vient la chercher. Deux colonnes — ce qui tire la note vers le haut, ce
 * qui la tire vers le bas — chaque mot pris sur le LOG ENTIER des journées, pas
 * sur la seule note. Un clic sur un mot le rejoue dans la recherche au-dessus :
 * on voit le lien, puis on va lire les jours qui le portent.
 */
function moiCorrelMarkup() {
  return `<details class="moicorrel" id="correlBox"${CORREL.charge ? ' open' : ''}>
    <summary class="correlsum">${ico('loupe', 14)} Ce qui va avec tes bonnes et tes mauvaises journées</summary>
    <div id="correlRes" class="correlres">${CORREL.data ? correlResultatsMarkup(CORREL.data) : '<p class="sub" style="margin:8px 2px">…</p>'}</div>
  </details>`;
}

function correlResultatsMarkup(d) {
  if (!d?.assez) {
    const manque = d ? d.min * 2 : 8;
    return `<p class="sub" style="margin:8px 2px">Il faut au moins ${manque} journées à la fois notées et écrites pour y voir un lien — tu en as ${d?.nJours ?? 0}. Écris et note encore un peu, ça viendra.</p>`;
  }
  const ligne = x => `<li class="correlmot" data-correlterme="${esc(x.terme)}" title="Chercher « ${esc(x.terme)} » dans tout ce que tu as écrit">
    <b>${esc(x.terme)}</b>
    <span class="correlecart mono">${x.ecart > 0 ? '+' : ''}${x.ecart}</span>
    <span class="faint">· ${x.jours} j</span>
  </li>`;
  const col = (titre, items, vide) => `<div class="correlcol">
    <h4 class="correlh">${titre}</h4>
    ${items.length ? `<ul>${items.map(ligne).join('')}</ul>` : `<p class="sub">${vide}</p>`}
  </div>`;
  return `<p class="sub" style="margin:8px 2px">Sur ${d.nJours} journées écrites et notées (note moyenne ${d.base}). Écart de note des jours qui portent chaque mot.</p>
    <div class="correlcols">
      ${col('↑ tes meilleures journées', d.hausses, 'rien de net')}
      ${col('↓ tes journées plus basses', d.baisses, 'rien de net')}
    </div>`;
}

/** Charge les corrélations à la première ouverture du volet, puis les garde. */
function wireCorrelMoi() {
  const box = $('#correlBox'), res = $('#correlRes');
  if (!box || !res) return;
  box.addEventListener('toggle', async () => {
    if (!box.open || CORREL.charge) return;
    CORREL.charge = true;
    res.innerHTML = `<p class="sub" style="margin:8px 2px">Calcul sur tout ton journal…</p>`;
    try { CORREL.data = await api('/api/correle'); }
    catch (err) { CORREL.charge = false; res.innerHTML = `<p class="warn" style="margin:10px 2px">${esc(err.message)}</p>`; return; }
    res.innerHTML = correlResultatsMarkup(CORREL.data);
  });
}

const VIEWS = {
  tonight: renderTonight,
  moi: () => renderMoi(),
  year: () => renderYear(),
  mirror: () => renderMirror(),
  settings: renderSettings
};

const NOM_VUE = { tonight: 'Parler', moi: 'Moi', year: 'Année', mirror: 'Ma carte',
                  settings: 'Réglages' };

/**
 * LES ONGLETS PRENNENT LEUR ICÔNE, UNE FOIS.
 *
 * Le dessin vit dans `icones.js` et pas en double dans le HTML : une icône
 * corrigée l'est partout où elle sert. Posée au démarrage plutôt qu'à chaque
 * `syncNav`, parce qu'elle ne change jamais — seul le nom à côté bouge.
 */
function monterNav() {
  for (const b of document.querySelectorAll('nav button[data-view]')) {
    const c = b.querySelector('.navico');
    if (c && !c.firstChild) c.innerHTML = ico(ICO_VUE[b.dataset.view] ?? 'point', 15);
  }
}

function syncNav() {
  monterNav();
  for (const b of document.querySelectorAll('nav button')) {
    b.setAttribute('aria-current', String(b.dataset.view === view));
  }
  const t = $('#viewName');
  if (t) t.innerHTML = `${esc(NOM_VUE[view] ?? '')}<span class="glyphe" id="viewGlyphe"></span>`;
  /*
   * LE RAIL SE TAIT DANS PARLER.
   *
   * Il était « constant d'une vue à l'autre », et c'était la bonne règle tant
   * qu'il ne portait qu'une identité. Il a fini par porter le nom du produit,
   * le compte de jours, la dernière phrase du compagnon RECOPIÉE sous son
   * portrait, et le nom du décor — quatre choses à lire à gauche d'un écran où
   * l'on vient écrire une phrase.
   *
   * Dans Parler il ne reste que la bestiole. Ailleurs, tout revient : ce sont
   * des vues qu'on lit, pas des vues où l'on parle.
   */
  document.querySelector('.shell')?.setAttribute('data-vue', view);
  syncAmbianceRail();
}

/*
 * Le décor, nommé.
 *
 * Il porte le nom du DÉCOR, pas celui d'une humeur. « Brume » décrit la pièce ;
 * « mélancolique » décrirait la personne, et l'application ne qualifie jamais
 * personne -- c'est la règle qui tient depuis le premier jour. La différence
 * n'est pas cosmétique : un décor, on le regarde ; une étiquette, on la porte.
 */
/* La derniere scene affichee, et le minuteur qui la fait disparaitre. */
let AMB_VUE = null, AMB_MINUTEUR = 0;

const NOM_SCENE = {
  drift: 'Neutre', brume: 'Brume', abyss: 'Abysse', eclipse: 'Éclipse',
  voidwell: 'Vide', monolith: 'Monolithe', grain: 'Grain', mandel: 'Récursif'
};

/* Un glyphe par scène. Dessiné au trait, jamais rempli : c'est une marque, pas
   une icône de statut. */
const GLYPHE_SCENE = {
  drift:    '<circle cx="9" cy="9" r="6"/>',
  brume:    '<path d="M2.5 7.5h13"/><path d="M4 11h10"/>',
  abyss:    '<path d="M9 3 16 15H2z"/>',
  eclipse:  '<circle cx="9" cy="9" r="6"/><path d="M12 4a6 6 0 0 0 0 10" fill="currentColor" stroke="none" opacity=".55"/>',
  voidwell: '<circle cx="9" cy="9" r="6"/><circle cx="9" cy="9" r="1.6"/>',
  monolith: '<rect x="6" y="2.5" width="6" height="13" rx="1"/>',
  grain:    '<path d="M2.5 9h2l1.5-4 2 8 2-6 1.5 3h4"/>',
  mandel:   '<circle cx="7.5" cy="9" r="4.6"/><circle cx="12.6" cy="9" r="2.3"/><circle cx="15.6" cy="9" r="1.1"/>'
};

function glypheMarkup(scene) {
  const d = GLYPHE_SCENE[scene] ?? GLYPHE_SCENE.drift;
  return `<svg viewBox="0 0 18 18" width="12" height="12" fill="none" stroke="currentColor"
    stroke-width="1.15" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
}

function syncAmbianceRail() {
  const scene = S?.ambiance?.scene ?? 'drift';
  /*
   * « drift » a deux vies. C'est la scène par DÉFAUT — celle qu'on affiche
   * quand rien ne ressort — et c'est aussi celle d'un état, être perdu, qui a
   * ses mots à lui. La force les sépare, et le nom doit suivre : « Neutre »
   * posé sur « être perdu — des étoiles, aucun cap » se contredisait à voix
   * haute.
   */
  const nom = scene === 'drift' && (S?.ambiance?.force ?? 0) > 0
    ? 'Dérive' : (NOM_SCENE[scene] ?? 'Neutre');
  const g = $('#viewGlyphe');
  if (g) g.innerHTML = glypheMarkup(scene);

  const el = $('#ambianceRead');
  if (!el) return;
  el.hidden = false;
  /*
   * DANS PARLER, LE NOM DU DÉCOR N'APPARAÎT QUE QUAND IL CHANGE.
   *
   * C'est le fond lui-même qu'on est censé regarder ; sa légende affichée en
   * permanence à côté est une étiquette collée sur un tableau. Elle sert
   * pourtant, une fois : au moment où la scène bascule, pour qu'on sache que ce
   * n'est pas le hasard. Elle se montre donc quelques secondes, puis s'en va —
   * et reste affichée en clair dans les autres vues, où rien ne se joue.
   */
  if (view === 'tonight') {
    const neuf = scene !== AMB_VUE;
    AMB_VUE = scene;
    el.classList.toggle('passager', true);
    el.classList.toggle('la', neuf);
    if (neuf) {
      clearTimeout(AMB_MINUTEUR);
      AMB_MINUTEUR = setTimeout(() => el.classList.remove('la'), 7000);
    }
  } else {
    el.classList.remove('passager', 'la');
  }
  const sens = S?.ambiance?.sens ?? null;
  el.innerHTML = `<span class="k">Ambiance</span>
    <span class="v">${esc(nom)}${glypheMarkup(scene)}</span>
    ${/* CE QUE LE DÉCOR REPRÉSENTE. Sans ça, le fond change et personne ne sait
          pourquoi : c'est une décoration. Nommé, ça devient une lecture — mais
          une lecture qu'on peut contredire, et c'est ce qui la rend acceptable.
          La phrase dit ce que la SCÈNE porte, jamais ce que la personne est. */''}
    ${sens ? `<span class="sens">${esc(sens)}</span>` : ''}`;
  el.title = "Le décor du fond, pas une lecture de ta journée : l'application ne qualifie jamais une journée.";
}

async function go(v) {
  view = v;
  // Le panneau d'un nœud répond à un geste fait dans « Ma carte » : le garder
  // ouvert en revenant plus tard afficherait une réponse à une question qu'on
  // ne se souvient pas d'avoir posée.
  if (v !== 'mirror') NOEUD_OUVERT = null;
  // Rattraper est un geste ponctuel, pas un mode dans lequel on reste : le
  // curseur de note revient à aujourd'hui dès qu'on change de vue.
  NOTE_JOUR = null;
  syncNav();
  $('#view').onclick = null;
  PetTalk.stop();
  Parole.stop();
  $('#view').innerHTML = '<div class="empty">…</div>';
  try { await VIEWS[v](); }
  catch (err) { $('#view').innerHTML = `<div class="card"><h2>Erreur</h2><p class="sub">${esc(err.message)}</p></div>`; }
}

/**
 * Ouverture et fermeture de la fenêtre, signalées au serveur.
 *
 * Sans ça, le compagnon traite pareil quelqu'un qui ferme et rouvre deux
 * minutes plus tard et quelqu'un qui revient après trois semaines : dans un cas
 * il redit bonjour au milieu d'une phrase, dans l'autre il enchaîne comme si de
 * rien n'était.
 *
 * La fermeture part par sendBeacon : un fetch classique est annulé quand la
 * page meurt, c'est exactement le moment où on veut l'envoyer. Et sur
 * `pagehide` plutôt que `beforeunload`, seul événement fiable sur mobile — un
 * onglet mis en arrière-plan puis tué ne déclenche jamais `beforeunload`.
 */
function suivreSession() {
  api('/api/session', {}).catch(() => { /* sans effet sur l'usage */ });
  const fermer = () => {
    try {
      navigator.sendBeacon?.('/api/session',
        new Blob([JSON.stringify({ close: true })], { type: 'application/json' }));
    } catch { /* le navigateur part, tant pis */ }
  };
  addEventListener('pagehide', fermer);
  addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') fermer(); });
}

/** Le fond animé, s'il est voulu et si la machine le porte. */
function appliquerFond({ forcer = false } = {}) {
  if (S.settings?.fondAnime === false) { Ambiance.couper('coupé dans Réglages'); syncAmbianceRail(); return; }
  if (Ambiance.start({ forcer })) syncAmbiance();
  else syncAmbianceRail();
}

/** Applique la scène choisie par le serveur. Sans effet si le fond est absent. */
function syncAmbiance() {
  const a = S.ambiance;
  if (a) Ambiance.set(a.scene, a.energie);
  syncAmbianceRail();
  // L'astronaute suit le decor, pas la note. Il vit dans le rail et n'est pas
  // redessine par les vues : c'est ici, et nulle part ailleurs, qu'il change
  // de visage.
  const art = $('#art');
  if (art && S.settings?.petSprite !== 'custom') art.innerHTML = petMarkup(S.settings, a);
}

async function boot() {
  /* L'état est demandé par index.html dès que le HTML arrive, pendant que les
     modules se chargent (voir le script là-bas) : on reprend cette demande
     plutôt que d'en refaire une, une fois tout le JavaScript arrivé. Si elle a
     échoué, ou si la page n'en a pas lancé, on redemande normalement. */
  const deja = window.__ETAT;
  window.__ETAT = null;
  S = (deja && await deja.catch(() => null)) || await api('/api/state');
  suivreSession();
  // Une fois, ici, et plus jamais : voir `suivreLesReplis`.
  suivreLesReplis();
  // Le fond démarre après l'état : il doit savoir quelle scène poser d'entrée,
  // sinon on voit la scène par défaut céder la place trois secondes plus tard.
  monterPet();
  /* LE FOND ATTEND QUE LA PAGE SOIT LÀ. Il démarrait avant le premier
     affichage : sa mise en route (contexte WebGL, shader) passait avant ce
     qu'on est venu lire. La scène est connue (S vient d'arriver), donc il
     démarre directement sur la bonne. */
  syncAmbianceRail();
  (window.requestIdleCallback ?? (f => setTimeout(f, 300)))(() => appliquerFond(), { timeout: 2500 });
  document.querySelector('nav').addEventListener('click', e => {
    const b = e.target.closest('button[data-view]');
    if (b) go(b.dataset.view);
  });
  syncHeader();
  syncGauge();

  $('#gauge')?.addEventListener('click', e => { e.stopPropagation(); toggleGauge(); });
  document.addEventListener('click', e => {
    // Le bouton pudique vit dans le panneau de la jauge ET dans les reglages :
    // un seul ecouteur a la racine, plutot qu'un par endroit qui le dessine.
    // On vise la CLASSE et pas l'attribut : `data-pudique` est pose sur la
    // racine quand le mode est actif, et un `closest('[data-pudique]')`
    // remontait jusqu'a elle -- le moindre clic dans la page rebasculait.
    if (e.target.closest('[data-bascule-pudique]')) { basculerPudique(); return; }
    if (!$('#gaugePanel').hidden && !e.target.closest('#gaugePanel') && !e.target.closest('#gauge')) toggleGauge(false);
  });
  document.addEventListener('keydown', e => {
    if (e.key === 'Escape') toggleGauge(false);
    // Ctrl+Maj+P : le raccourci existe parce que le geste est urgent -- on
    // partage son ecran dans la seconde, pas apres avoir cherche un bouton.
    // Avec Maj, il ne peut pas partir d'une frappe dans la zone de saisie.
    if ((e.ctrlKey || e.metaKey) && e.shiftKey && (e.key === 'P' || e.key === 'p')) {
      e.preventDefault();
      basculerPudique();
    }
  });
  appliquerPudique();

  /* Le fil vient de `/api/state` : ce qui l'accompagne aussi. Sans ça, un
     rechargement rouvrait l'échelle sous une question déjà relevée, et les
     pastilles de coût disparaissaient jusqu'au message suivant. */
  RESSENTIS = new Map((S.ressentis ?? []).map(r => [Number(r.message_id), releve(r)]));
  majCouts(S.couts);

  go('tonight');
}

/*
 * UN ÉCRAN NOIR NE DIT RIEN, ET C'EST LE PIRE DES ÉTATS.
 *
 * `boot` est une suite d'`await` qui commence par `/api/state`. La première
 * qui lève saute tout le reste : les icônes de la barre ne sont jamais
 * dessinées — elles sont vides dans le HTML, c'est le démarrage qui les
 * remplit — `go()` n'est jamais appelé, et il reste une page noire avec le nom
 * du produit et rien à cliquer.
 *
 * VU EN VRAI, et impossible à diagnostiquer de l'extérieur : une application
 * qu'on croit plantée alors qu'une seule requête n'a pas répondu. La console
 * portait l'erreur, mais il faut savoir l'ouvrir — et surtout savoir qu'il y a
 * quelque chose à y chercher.
 *
 * Elle dit donc maintenant ce qui s'est passé, elle dessine quand même la
 * barre pour qu'on puisse aller ailleurs, et elle propose de réessayer.
 */
boot().catch(err => {
  try { monterNav(); } catch { /* même la barre peut manquer : on continue */ }
  const quoi = esc(err?.message || String(err));
  const v = $('#view');
  if (v) v.innerHTML = `<div class="card">
    <h2>Le démarrage n'a pas abouti</h2>
    <p class="sub">${quoi}</p>
    <p class="sub">Tes journées ne sont pas perdues : c'est l'écran qui n'a pas
      pu se construire, pas le journal. Si ça se répète, l'erreur ci-dessus est
      exactement ce qu'il faut rapporter.</p>
    <p><button class="btn" onclick="location.reload()">Réessayer</button></p>
  </div>`;
  console.error('démarrage interrompu :', err);
});


/* ==========================================================================
   RETISSER LA TOILE — ET LA REGARDER SE FAIRE.

   « Relire » existait : un bouton, deux minutes de sablier, une carte qui
   apparaît d'un coup. Or ce qui se passe entre les deux est ce que cette
   application fait de plus rare — tout le journal est relu, et une forme en
   sort. Le cacher derrière un sablier, c'est jeter la seule chose qu'elle a de
   spectaculaire.

   TROIS TEMPS, ET AUCUN N'EST DÉCORATIF.

   1. On rassemble. Une lueur par journée relue — pas « des particules », le
      nombre exact des journées, et leur écart donne leur couleur. Regarder
      quatre ans de sa vie s'allumer point par point est déjà quelque chose.

   2. Il lit. Les lueurs respirent, et un compteur dit combien de signes le
      modèle a écrits. Pas de barre de progression : on ne sait pas quand ça
      s'arrête, et une barre qui avance vers une fin inventée ment à chaque
      seconde.

   3. Ça se tisse. Chaque lueur rejoint LA CHOSE QUI LA RÉCLAME — un nœud porte
      ses journées, c'est ce qu'il est. Puis la simulation tourne à l'image :
      ce qu'on regarde alors est la disposition en train de se faire, quatre
      tours par image, pas une animation qui l'imiterait.

   À la fin, les groupes se nomment, un par un.
   ========================================================================== */

let TISSAGE = null;         // { phase, corpus, G, sim, vue, lueurs, trouves, pct, ancienne, groupes, err }
/* Le nombre de tours d'une disposition complète : c'est le travail à étaler. */
const TOURS_TISSAGE = 320;
let TISSAGE_BOUCLE = 0;

const PHASES = {
  rassemble: 'je relis tout',
  lit:       'elle lit',
  tisse:     'ça se tisse',
  fini:      null
};

/** Le temps restant, en clair. « dans 4 h 20 » se lit ; « 15 600 000 » non. */
function enClair(ms) {
  const m = Math.ceil(ms / 60000);
  if (m < 60) return `${m} min`;
  const h = Math.floor(m / 60);
  return `${h} h ${String(m % 60).padStart(2, '0')}`;
}

/**
 * La place de départ d'une lueur : une spirale de tournesol.
 *
 * L'angle d'or répartit n points sans jamais former de rangée ni de rayon —
 * c'est la disposition la plus régulière qui n'ait pas l'air rangée. Une grille
 * dirait « voici un tableau de données » ; une spirale dit « voici beaucoup de
 * jours », ce qui est vrai.
 */
const OR = Math.PI * (3 - Math.sqrt(5));
function spirale(i, n, L, H) {
  const r = Math.sqrt((i + 0.5) / n) * Math.min(L, H) * 0.42;
  const a = i * OR;
  return { x: L / 2 + Math.cos(a) * r, y: H / 2 + Math.sin(a) * r };
}

/** La vue qui fait tenir un nuage de points dans le cadre, sans le déformer. */
function vuePour(pts, L, H, marge = 72) {
  if (!pts.length) return vueNeutre();
  let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
  for (const p of pts) {
    if (p.x < x0) x0 = p.x; if (p.x > x1) x1 = p.x;
    if (p.y < y0) y0 = p.y; if (p.y > y1) y1 = p.y;
  }
  /*
   * LE HAUT ET LE BAS SONT PRIS. Le titre occupe le premier cinquième de
   * l'écran, les groupes le dernier ; une toile centrée dans TOUT le cadre
   * passe donc dessous et sous les deux. On cadre dans ce qui reste.
   */
  const haut = H * 0.20, bas = H * 0.18;
  const dispo = H - haut - bas;
  const k = Math.min((L - marge * 2) / Math.max(1, x1 - x0),
                     (dispo - marge) / Math.max(1, y1 - y0), 1.5);
  return { k,
    x: marge + (L - marge * 2 - (x1 - x0) * k) / 2 - x0 * k,
    y: haut + (dispo - (y1 - y0) * k) / 2 - y0 * k };
}

const versLa = (a, b, t) => a + (b - a) * t;

function tissageMarkup() {
  const t = TISSAGE;
  if (!t) return '';
  const titre = t.err ? 'ça n’a pas abouti' : (PHASES[t.phase] ?? 'ta toile');
  return `<div class="tissage" id="tissage">
    <canvas id="tissagecv"></canvas>
    ${/* LE POURCENTAGE, en trait fin tout en haut. Il ne compte pas le temps —
          on ne sait pas combien le modèle va prendre — il compte ce qui est
          ARRIVÉ : les thèmes, les pistes, les nœuds, puis les tours de
          simulation. Un pourcentage tiré d'une horloge avance quand rien ne se
          passe, et ment donc pile au moment où l'on doute. */''}
    <div class="tsjauge"><i id="tsjaugei" style="width:0%"></i></div>
    <div class="tspct mono" id="tspct">0 %</div>
    <div class="tstrouves" id="tstrouves"></div>
    <div class="tsdessus">
      <div class="tstitre">${esc(titre)}</div>
      <div class="tsdit" id="tsdit">${esc(t.dit ?? '')}</div>
      ${t.err ? `<p class="tserr">${esc(t.err)}</p>` : ''}
      ${t.phase === 'fini' || t.err
        ? `<button class="btn" id="tsfin">${t.err ? 'revenir' : 'voir ma carte'}</button>` : ''}
    </div>
    ${t.groupes?.length ? `<div class="tsgroupes">${t.groupes.map((g, i) =>
      `<span class="tsg" style="--p:${g.teinte ?? TEINTES_DECLAREES[i % TEINTES_DECLAREES.length]};
              --d:${(i * 0.45).toFixed(2)}s">${esc(g.nom)}</span>`).join('')}</div>` : ''}
  </div>`;
}

/**
 * LE POURCENTAGE, ET IL NE RECULE JAMAIS.
 *
 * Il vient de deux sources — la structure reçue pendant la lecture, puis les
 * tours de simulation — et deux sources qui se relaient peuvent se croiser. Un
 * chiffre qui redescend fait douter de tout le reste, alors qu'il ne dit que
 * « j'ai changé de règle ». On garde donc le maximum atteint.
 */
function tissagePct(p) {
  if (!TISSAGE || !Number.isFinite(p)) return;
  TISSAGE.pct = Math.max(TISSAGE.pct ?? 0, Math.min(100, Math.round(p)));
  const j = $('#tsjaugei'), t = $('#tspct');
  if (j) j.style.width = `${TISSAGE.pct}%`;
  if (t) t.textContent = `${TISSAGE.pct} %`;
}

/**
 * UNE TROUVAILLE ARRIVE.
 *
 * C'est un nom que le modèle vient d'écrire, cueilli dans son JSON au moment
 * où il le referme. Rien n'est deviné : si la pastille dit « pensée de fin de
 * nuit », c'est que ces mots-là viennent d'être écrits.
 */
const GENRE_TROUVE = { theme: 'mécanisme', piste: 'groupe', noeud: 'chose' };
function tissageTrouve({ genre, nom }) {
  if (!TISSAGE) return;
  (TISSAGE.trouves ??= []).push({ genre, nom });
  const hote = $('#tstrouves');
  if (!hote) return;
  const el = document.createElement('span');
  el.className = `tstr ${genre}`;
  el.title = GENRE_TROUVE[genre] ?? '';
  el.textContent = nom;
  hote.appendChild(el);
  /*
   * LA BANDE DEBORDE, ET CE N'EST PAS N'IMPORTE QUOI QU'ON RETIRE.
   *
   * Les mécanismes et les groupes arrivent EN PREMIER dans le JSON, les choses
   * ensuite et en nombre. Un simple « on garde les vingt derniers » effaçait
   * donc exactement ce que l'utilisateur voulait voir apparaître -- les
   * patterns -- pour laisser une bande de noms d'objets. On ne fait rouler que
   * les choses ; les patterns restent, ils sont le sujet.
   */
  const roulants = [...hote.children].filter(x => x.classList.contains('noeud'));
  const trop = hote.children.length - 20;
  for (let i = 0; i < trop && i < roulants.length; i++) hote.removeChild(roulants[i]);
}

/** Le texte sous le titre, réécrit sans reconstruire la vue : elle porte un canvas. */
function tissageDit(texte) {
  if (TISSAGE) TISSAGE.dit = texte;
  const el = $('#tsdit');
  if (el) el.textContent = texte;
  const ti = $('.tstitre');
  if (ti && TISSAGE) ti.textContent = TISSAGE.err ? 'ça n’a pas abouti' : (PHASES[TISSAGE.phase] ?? 'ta toile');
}

/**
 * L'ANCIENNE TOILE, RECADREE POUR L'ECRAN OU ELLE S'EFFACE.
 *
 * Elle a ete disposee dans le cadre du Miroir, qui est plus petit et pas au
 * meme endroit que le voile plein ecran. Rejouee telle quelle, elle se tassait
 * dans un coin -- on voyait bien quelque chose s'en aller, mais pas SA carte.
 * On la refait donc tenir dans l'ecran, centree, avant de la disperser.
 */
function cadrerAncienne(pts, L, H) {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const p of pts) {
    if (p.x < x0) x0 = p.x; if (p.x > x1) x1 = p.x;
    if (p.y < y0) y0 = p.y; if (p.y > y1) y1 = p.y;
  }
  if (!Number.isFinite(x0)) return { k: 1, x: 0, y: 0 };
  const l = Math.max(1, x1 - x0), h = Math.max(1, y1 - y0);
  const k = Math.min(L * 0.78 / l, H * 0.72 / h);
  return { k, x: L / 2 - (x0 + x1) / 2 * k, y: H / 2 - (y0 + y1) / 2 * k };
}

/**
 * LA BOUCLE. Une image, trois couches : les lueurs, les liens, les nœuds.
 *
 * Elle tourne du premier événement à la fin, et c'est la même boucle qui montre
 * les journées puis la toile — sans coupure, parce que ce sont les mêmes points.
 */
function tissageBoucle() {
  const cv = $('#tissagecv');
  if (!cv || !TISSAGE) { TISSAGE_BOUCLE = 0; return; }
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  const L = cv.clientWidth, H = cv.clientHeight;
  if (cv.width !== L * dpr) { cv.width = L * dpr; cv.height = H * dpr; }
  const ctx = cv.getContext('2d');
  const t = TISSAGE;
  t.image = (t.image ?? 0) + 1;

  // Les lueurs s'allument en deux secondes et demie, quel que soit le nombre de
  // journées et quelle que soit la machine — même raison que pour le tissage.
  if (t.lueurs && t.nees < t.lueurs.length) {
    const now = performance.now();
    t.neesDepuis = (t.neesDepuis ?? 0) + Math.min(120, now - (t.horlogeL ?? now));
    t.horlogeL = now;
    t.nees = Math.min(t.lueurs.length, Math.ceil(t.lueurs.length * (t.neesDepuis / 2500)));
  }

  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, L, H);

  /* ---- 0. l'ancienne toile, qui s'efface ----
     Six secondes pour se dissoudre : le temps de la reconnaître avant qu'elle
     s'en aille. Les nœuds se dispersent en s'éteignant — ils ne « fondent »
     pas, ils s'écartent, ce qui est ce qu'on va leur refaire faire juste
     après. */
  if (t.ancienne) {
    /*
     * SIX SECONDES DE MONTRE, PAS CENT QUATRE-VINGTS IMAGES.
     *
     * Compté par image, l'effacement durait six secondes sur une machine à
     * trente images et vingt-cinq sur une machine lente — et la vieille toile
     * était encore là, par-dessus la neuve, quand celle-ci finissait de se
     * poser. C'est le même piège que pour le tissage : on mesure le temps.
     */
    const now = performance.now();
    t.effDepuis = (t.effDepuis ?? 0) + Math.min(120, now - (t.horlogeE ?? now));
    t.horlogeE = now;
    t.effacee = Math.min(1, t.effDepuis / 6000);
    const o = 1 - t.effacee;
    if (o > 0.01) {
      const a = t.ancienne;
      const v = (a.cadre ??= cadrerAncienne(a.pts, L, H));
      const dansLa = p => ({ x: p.x * v.k + v.x, y: p.y * v.k + v.y });
      const derive = t.effacee * 70;
      const cx = L / 2, cy = H / 2;
      ctx.globalAlpha = o * 0.5;
      ctx.lineCap = 'round';
      for (const l of a.G.liens ?? []) {
        const p1 = dansLa(a.pts[l.s]), p2 = dansLa(a.pts[l.t]);
        if (!p1 || !p2) continue;
        ctx.beginPath(); ctx.moveTo(p1.x, p1.y); ctx.lineTo(p2.x, p2.y);
        ctx.strokeStyle = `hsl(${TEINTE_GENRE[a.G.noeuds[l.s]?.genre] ?? 288} 45% 46%)`;
        ctx.lineWidth = 0.8; ctx.stroke();
      }
      for (let i = 0; i < a.G.noeuds.length; i++) {
        const p = dansLa(a.pts[i]);
        if (!p) continue;
        // Chacun s'écarte du centre, un peu plus à chaque image.
        const dx = p.x - cx, dy = p.y - cy, d = Math.hypot(dx, dy) || 1;
        const x = p.x + dx / d * derive, y = p.y + dy / d * derive;
        const r = (4 + Math.log2(1 + (a.G.noeuds[i].jours ?? 1)) * 2.2) * v.k * (1 - t.effacee * 0.5);
        ctx.globalAlpha = o;
        ctx.strokeStyle = `hsl(${TEINTE_GENRE[a.G.noeuds[i].genre] ?? 288} 50% 56%)`;
        ctx.lineWidth = 1.3;
        ctx.beginPath(); ctx.arc(x, y, Math.max(0.5, r), 0, 7); ctx.stroke();
      }
    } else if (t.effacee >= 1) t.ancienne = null;
  }

  /* ---- la simulation avance, si elle a commencé ---- */
  if (t.sim && !t.pose) {
    /*
     * LE TISSAGE DURE SIX SECONDES. PAS TROIS CENT VINGT IMAGES.
     *
     * Le débit était compté PAR IMAGE. Sur une machine à soixante images par
     * seconde ça donnait les six secondes voulues ; sur une machine lente —
     * un vieux téléphone, un navigateur qui rame — la même chose prenait
     * cinquante secondes. Le spectacle n'a pas à punir celui qui a le moins de
     * puissance : c'est exactement l'inverse de ce qu'on veut.
     *
     * On mesure donc le TEMPS écoulé, et on rattrape ce qu'il faut de tours.
     * Et on garde la courbe : le début, où tout bouge et où c'est beau, prend
     * son temps ; la fin, où les points ne font que se caler au pixel près,
     * passe vite.
     */
    const DUREE = 6000;
    const now = performance.now();
    const dt = Math.min(120, now - (t.horloge ?? now));   // un onglet en fond ne rattrape pas tout d'un coup
    t.horloge = now;
    t.ecoule = (t.ecoule ?? 0) + dt;
    const avance = Math.min(1, t.ecoule / DUREE);
    // La vitesse va du simple au quintuple ; son intégrale sur la durée vaut
    // les 320 tours, quel que soit le nombre d'images qu'on a eues pour ça.
    const vitesse = TOURS_TISSAGE / DUREE * (0.4 + 1.2 * avance);
    t.debit = (t.debit ?? 0) + vitesse * dt;
    const n = Math.floor(t.debit);
    t.debit -= n;
    if (n > 0 && t.sim.pas(n)) t.pose = true;
    const cible = vuePour(t.sim.pts, L, H);
    // La vue rejoint sa cible au lieu d'y sauter : le cadre bouge à chaque tour
    // tant que la toile s'étale, et sauter donnerait un tremblement.
    t.vue = t.vue ? { k: versLa(t.vue.k, cible.k, 0.08),
                      x: versLa(t.vue.x, cible.x, 0.08),
                      y: versLa(t.vue.y, cible.y, 0.08) } : cible;
    // Une fois posée, on cesse de poursuivre : la vue se cale sur le cadrage
    // exact. Sinon elle s'arrête là où le rattrapage en était, et la toile
    // finit de travers pour une raison invisible.
    tissagePct(70 + 30 * Math.min(1, 1 - t.sim.restant() / TOURS_TISSAGE));
    if (t.pose) { t.arrivee = t.image; t.vue = cible; tissagePct(100); }
  }
  const v = t.vue ?? vueNeutre();
  const dansLaVue = p => ({ x: p.x * v.k + v.x, y: p.y * v.k + v.y });

  /* ---- 1. les lueurs : une par journée relue ---- */
  const resp = 0.5 + 0.5 * Math.sin(t.image / 26);
  for (let i = 0; i < (t.nees ?? 0); i++) {
    const g = t.lueurs[i];
    if (g.cible) {
      // Elle rejoint la chose qui la réclame. Un nœud PORTE ses journées :
      // ce trajet n'est pas une transition, c'est ce que la carte veut dire.
      const c = dansLaVue(t.sim.pts[g.cible.i]);
      const a = g.cible.a;
      g.x = versLa(g.x, c.x + Math.cos(a) * g.cible.r * v.k, 0.055);
      g.y = versLa(g.y, c.y + Math.sin(a) * g.cible.r * v.k, 0.055);
    } else if (g.perdue) {
      g.o = Math.max(0, (g.o ?? 1) - 0.012);      // aucune chose ne la réclame
    }
    const o = (g.o ?? 1) * (g.cible ? 0.85 : 0.34 + 0.3 * resp);
    if (o <= 0.01) continue;
    ctx.globalAlpha = o;
    ctx.fillStyle = g.c;
    ctx.beginPath();
    ctx.arc(g.x, g.y, g.cible ? 1.5 : 1.9, 0, 7);
    ctx.fill();
  }

  /* ---- 2. les liens, puis 3. les nœuds — ils entrent quand la toile arrive ---- */
  if (t.G && t.sim) {
    const entree = Math.min(1, (t.image - (t.debutToile ?? t.image)) / 90);
    ctx.globalAlpha = entree * 0.5;
    ctx.lineCap = 'round';
    for (const l of t.G.liens) {
      const a = dansLaVue(t.sim.pts[l.s]), b = dansLaVue(t.sim.pts[l.t]);
      const mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2;
      const dx = b.x - a.x, dy = b.y - a.y;
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.quadraticCurveTo(mx - dy * 0.13, my + dx * 0.13, b.x, b.y);
      ctx.strokeStyle = `hsl(${TEINTE_GENRE[t.G.noeuds[l.s].genre] ?? 288} 55% 58%)`;
      ctx.lineWidth = (0.7 + l.force * 2) * v.k;
      ctx.stroke();
    }

    /* Les enveloppes, tout à la fin : un îlot n'est un îlot qu'une fois posé. */
    if (t.pose && t.arrivee) {
      const ilots = Math.min(1, (t.image - t.arrivee) / 45);
      for (const a of t.G.ilots ?? []) {
        const dedans = t.G.noeuds.map((n, i) => [n, i]).filter(([n]) => siensDe(n).includes(a.i))
          .map(([, i]) => dansLaVue(t.sim.pts[i]));
        if (dedans.length < 2) continue;
        const forme = contour(dedans, 34 * v.k);
        ctx.globalAlpha = ilots * (a.nom ? 0.16 : 0.08);
        ctx.fillStyle = `hsl(${a.teinte ?? 288} 55% 58%)`;
        /* EN COURBES, comme sur la vraie carte : un polygone se lit comme un
           schéma, une forme lissée se lit comme un groupe. C'est le même tracé
           des deux côtés — ce qu'on regarde se faire doit ressembler à ce qu'on
           trouvera après. */
        ctx.beginPath();
        const mi = (x, y) => ({ x: (x.x + y.x) / 2, y: (x.y + y.y) / 2 });
        let m = mi(forme.at(-1), forme[0]);
        ctx.moveTo(m.x, m.y);
        for (let k = 0; k < forme.length; k++) {
          const suiv = mi(forme[k], forme[(k + 1) % forme.length]);
          ctx.quadraticCurveTo(forme[k].x, forme[k].y, suiv.x, suiv.y);
        }
        ctx.closePath();
        ctx.fill();
      }
    }

    for (let i = 0; i < t.G.noeuds.length; i++) {
      const n = t.G.noeuds[i], p = dansLaVue(t.sim.pts[i]);
      const r = (4 + Math.log2(1 + (n.jours ?? 1)) * 2.2) * v.k * entree;
      if (r < 0.4) continue;
      ctx.globalAlpha = entree;
      ctx.fillStyle = '#0a0c0b';
      ctx.beginPath(); ctx.arc(p.x, p.y, r, 0, 7); ctx.fill();
      ctx.strokeStyle = `hsl(${TEINTE_GENRE[n.genre] ?? 288} 58% 64%)`;
      ctx.lineWidth = 1.6;
      ctx.beginPath(); ctx.arc(p.x, p.y, r, 0, 7); ctx.stroke();
    }
  }

  TISSAGE_BOUCLE = requestAnimationFrame(tissageBoucle);
}

/**
 * Les lueurs, une par journée, colorées par l'ÉCART de leur journée.
 *
 * L'écart vient du serveur, avec la date. Il venait d'un cache du client qui
 * n'existe que dans « Année » et n'a pas cette forme : toutes les lueurs
 * sortaient donc de la même couleur, et on regardait une pluie de points
 * identiques au lieu de ses années dans les couleurs qu'elles ont eues.
 */
function poserLueurs(jours, L, H) {
  const n = jours.length || 1;
  return jours.map((j, i) => {
    const p = spirale(i, n, L, H);
    return { date: j.d, x: p.x, y: p.y, o: 1,
             c: deltaColor(j.e) ?? 'rgb(120,130,124)' };
  });
}

/**
 * LES LUEURS TROUVENT LEUR CHOSE.
 *
 * Chaque nœud porte ses journées. On répartit donc chaque lueur sur l'anneau du
 * nœud qui la réclame — le premier qui la réclame : une journée peut appartenir
 * à plusieurs choses, et la dupliquer en ferait deux journées.
 */
function accrocherLueurs(t) {
  const parDate = new Map();
  t.G.noeuds.forEach((n, i) => {
    const jours = (n.occurrences ?? []).map(j => (typeof j === 'string' ? j : j?.d)).filter(Boolean);
    jours.forEach((d, k) => {
      if (parDate.has(d)) return;
      parDate.set(d, { i, a: (k / Math.max(1, jours.length)) * Math.PI * 2,
                       r: 9 + Math.log2(1 + jours.length) * 3.4 });
    });
  });
  for (const g of t.lueurs) {
    const c = parDate.get(g.date);
    if (c) g.cible = c; else g.perdue = true;
  }
}

/**
 * RANGER LES SOIRÉES SUR LES JOURNÉES VÉCUES. Une journée finit au coucher,
 * pas à minuit : on relit les nuits de tout le journal et chaque soirée
 * rejoint la journée qu'elle terminait. Aucun modèle, aucun jeton, idempotent.
 *
 * Ce n'est pas une lecture — ça déplace des messages — et ça tourne déjà seul
 * à chaque borne dite et sur les derniers mois au démarrage. Le bouton ne
 * sert qu'au rattrapage de l'historique ancien, une fois ; il vit dans
 * Réglages, pas dans l'en-tête de Ma carte.
 */
async function rangerLesNuits(bouton) {
  if (bouton) bouton.disabled = true;
  try {
    const r = await api('/api/nuits/ranger', {});
    /*
     * CE QUE LE BOUTON A RETROUVÉ SE DIT AUSSI.
     *
     * Le rangement commence par relire les vieux messages avec l'extracteur
     * d'aujourd'hui : « je viens de me lever », écrit il y a trois ans, n'avait
     * jamais été lu parce que l'extracteur n'existait pas encore. Ces bornes
     * retrouvées sont ce qui rend le rangement possible ; les taire ferait
     * croire que les journées se sont déplacées toutes seules.
     */
    const bornes = r.bornes_retrouvees
      ? `${r.bornes_retrouvees} heure${r.bornes_retrouvees > 1 ? 's' : ''} de lever ou de coucher retrouvée${r.bornes_retrouvees > 1 ? 's' : ''} dans ce que tu avais déjà écrit` : '';
    const bouges = r.messages
      ? `${r.messages} passage${r.messages > 1 ? 's' : ''} rangé${r.messages > 1 ? 's' : ''} sur ${r.jours} journée${r.jours > 1 ? 's' : ''}` : '';
    toast([bornes, bouges].filter(Boolean).join(' · ') || 'Tout était déjà à sa place.');
    // Tout ce qui se compte par journée est à recompter : les messages ont changé de jour.
    LECTURE = FONCT = FONCT_AN = NUITS = PRISES = null;
    if (view === 'mirror' && !MIRROR_DATE) await renderLecture();
  } catch (err) {
    toast('Le rangement n’a pas abouti.');
  } finally { if (bouton) bouton.disabled = false; }
}

async function retisser() {
  if (TISSAGE) return;
  // La route en flux ne vérifie pas qu'un lot est en vol ; l'écran, si. Deux
  // lectures payantes sur le même corpus pour le même résultat, c'est non.
  if (LECTURE?.enLot) return toast('Une lecture est déjà partie, en fond. Elle arrive dans l’heure.');
  LECTURE_ERR = null;   // on réessaie : l'écran ne doit pas garder l'échec d'avant par-dessus la nouvelle toile
  /*
   * ON NE PART PAS D'UNE PAGE NOIRE.
   *
   * Le voile s'ouvrait sur du vide, et la carte qu'on regardait disparaissait
   * d'un coup — comme si elle avait été effacée avant qu'on décide. Ce qui se
   * passe est l'inverse : on REFAIT celle-là. Elle est donc reprise telle
   * qu'elle est à l'écran, positions comprises, et elle se dissout pendant que
   * les journées s'allument.
   *
   * On copie les points : la simulation d'après écrit dans le même tableau, et
   * sans copie l'ancienne toile se mettrait à bouger avec la nouvelle.
   */
  const ancienne = (RELA?.noeuds?.length && RELA_DISPO?.pts?.length)
    ? { G: RELA, pts: RELA_DISPO.pts.map(p => ({ x: p.x, y: p.y })), cadre: null }
    : null;
  TISSAGE = { phase: 'rassemble', dit: 'je rassemble ton journal…', lueurs: null, nees: 0,
              G: null, sim: null, vue: null, groupes: null, err: null, image: 0,
              pct: 0, trouves: [], ancienne, effacee: 0 };
  await renderLecture();
  cancelAnimationFrame(TISSAGE_BOUCLE);
  TISSAGE_BOUCLE = requestAnimationFrame(tissageBoucle);

  /*
   * LA BOUCLE NE S'ARRETE PAS AVEC LE FLUX.
   *
   * Elle etait coupee a la fin du flux -- ce qui semblait propre, et ne l'etait
   * pas : le serveur a fini d'envoyer bien AVANT que la toile ait fini de se
   * poser. La simulation a trois cent vingt tours a jouer apres le dernier
   * evenement, et la couper la fige en six images. La boucle appartient a
   * l'ecran ; elle s'arrete quand on ferme le tissage, pas quand le serveur se
   * tait.
   */

  try {
    await fluxSSE('/api/lecture/retisser', {}, (ev, d) => {
      const cv = $('#tissagecv');
      const L = cv?.clientWidth || 900, H = cv?.clientHeight || 600;
      if (ev === 'refus') {
        TISSAGE.err = `Tu as retissé il y a peu — reviens dans ${enClair(d.attente)}.`;
        tissageDit('');
        rejouerTissage();
      } else if (ev === 'corpus') {
        TISSAGE.corpus = d;
        TISSAGE.lueurs = poserLueurs(d.jours ?? [], L, H);
        TISSAGE.nees = 0;
        tissageDit(`${d.journees} journées · ${d.ecrites} écrites · ${d.reperes} repères · ${d.motifs} motifs`);
      } else if (ev === 'trouve') {
        if (TISSAGE.phase !== 'lit') TISSAGE.phase = 'lit';
        tissageTrouve(d);
        tissagePct(d.pourcent);
      } else if (ev === 'lit') {
        if (TISSAGE.phase !== 'lit') { TISSAGE.phase = 'lit'; }
        tissagePct(d.pourcent);
        /*
         * CE QU'ELLE A TROUVÉ, pas combien de signes elle a tapés. « 14 208
         * signes » était honnête et vide — personne ne se demande combien de
         * signes. « 4 mécanismes, 11 choses » dit où en est le travail.
         */
        const c = d.comptes ?? {};
        const bouts = [];
        if (c.theme) bouts.push(`${c.theme} mécanisme${c.theme > 1 ? 's' : ''}`);
        if (c.piste) bouts.push(`${c.piste} groupe${c.piste > 1 ? 's' : ''}`);
        if (c.noeud) bouts.push(`${c.noeud} chose${c.noeud > 1 ? 's' : ''}`);
        tissageDit(bouts.length ? bouts.join(' · ')
                                : `${new Intl.NumberFormat('fr-FR').format(d.signes)} signes`);
      } else if (ev === 'toile') {
        LECTURE = { ...(LECTURE ?? {}), ...d, possible: true, perime: false, arelire: false };
        MOI = null;
        const pistes = d.lecture?.pistes ?? [];
        const G = versGraphe(d.lecture?.carte, pistes);
        /*
         * LA TOILE ATTEND QUE TOUTES LES JOURNEES SOIENT LA.
         *
         * Sur un journal court -- ou un modele rapide -- la lecture revient
         * avant que les lueurs aient fini de s'allumer, et la toile se posait
         * par-dessus des journees a moitie arrivees. On ne saute pas le premier
         * temps parce que le second est pret : ce qu'on relit merite d'etre vu
         * en entier, meme quand ca va vite.
         */
        const poser = () => {
          if (!TISSAGE) return;
          if (TISSAGE.lueurs && TISSAGE.nees < TISSAGE.lueurs.length) return setTimeout(poser, 120);
          TISSAGE.phase = 'tisse';
          TISSAGE.G = G;
          TISSAGE.sim = disposer(G, L, H, { progressif: true });
          TISSAGE.sim.pas(1);                    // un tour, pour que les centres existent
          TISSAGE.debutToile = TISSAGE.image;
          accrocherLueurs(TISSAGE);
          /*
           * « 0 CHOSES, 0 LIENS » N'EST PAS UN RÉSULTAT, C'EST UN ÉCHEC MUET.
           *
           * Affiché tel quel au-dessus d'un bouton « voir ma carte » qui ouvre
           * le vide, il se lit comme une panne — et il l'était : le serveur
           * refuse désormais qu'une lecture vide écrase la précédente (voir
           * `setLecture`), mais une PREMIÈRE lecture peut légitimement ne rien
           * rendre. Alors on le dit, au lieu de montrer un zéro.
           */
          tissageDit(G.noeuds.length
            ? `${G.noeuds.length} choses, ${G.liens.length} liens`
            : 'Il n’a rien trouvé à relier cette fois — relance quand tu auras écrit un peu plus.');
        };
        poser();
      } else if (ev === 'fini') {
        TISSAGE.groupes = d.groupes ?? [];
        if (d.usage) { S.usage = d.usage; syncGauge(); }
        // Les groupes ne se nomment qu'une fois la toile POSÉE : les annoncer
        // sur une toile qui bouge encore, c'est nommer ce qui n'a pas de forme.
        const attendre = () => {
          if (TISSAGE?.pose) { TISSAGE.phase = 'fini'; rejouerTissage(); }
          else if (TISSAGE) setTimeout(attendre, 200);
        };
        attendre();
      } else if (ev === 'erreur' || ev === 'error') {
        TISSAGE.err = d.error ?? 'la lecture n’a pas abouti';
        rejouerTissage();
      }
    });
  } catch (err) {
    if (TISSAGE) { TISSAGE.err = err.message; rejouerTissage(); }
  }
}

/* Redessine l'habillage SANS toucher au canvas : le reconstruire perdrait la
   toile en cours de tissage, qui vit dans son contexte. */
function rejouerTissage() {
  const hote = $('#tissage');
  if (!hote || !TISSAGE) return;
  const dessus = hote.querySelector('.tsdessus');
  const t = TISSAGE;
  if (dessus) {
    dessus.innerHTML = `<div class="tstitre">${esc(t.err ? 'ça n’a pas abouti' : (PHASES[t.phase] ?? 'ta toile'))}</div>
      <div class="tsdit" id="tsdit">${esc(t.dit ?? '')}</div>
      ${t.err ? `<p class="tserr">${esc(t.err)}</p>` : ''}
      ${t.phase === 'fini' || t.err
        ? `<button class="btn" id="tsfin">${t.err ? 'revenir' : 'voir ma carte'}</button>` : ''}`;
  }
  let g = hote.querySelector('.tsgroupes');
  if (t.groupes?.length && t.phase === 'fini') {
    if (!g) { g = document.createElement('div'); g.className = 'tsgroupes'; hote.appendChild(g); }
    g.innerHTML = t.groupes.map((x, i) =>
      `<span class="tsg" style="--p:${x.teinte ?? TEINTES_DECLAREES[i % TEINTES_DECLAREES.length]};
              --d:${(i * 0.45).toFixed(2)}s">${esc(x.nom)}</span>`).join('');
  }
}

/** Fermer le tissage : la toile est déjà en base, on affiche la vraie carte. */
async function fermerTissage() {
  cancelAnimationFrame(TISSAGE_BOUCLE);
  TISSAGE_BOUCLE = 0;
  TISSAGE = null;
  await renderLecture();
}

/**
 * UN FLUX SSE, LU À LA MAIN.
 *
 * `EventSource` ne sait pas faire de POST. Le compagnon lit déjà son flux comme
 * ça ; celui-ci suit la même forme — un événement par ligne `event:`, sa charge
 * sur la ligne `data:` qui suit.
 */
async function fluxSSE(url, corps, onEvent) {
  const res = await fetch(url, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(corps ?? {})
  });
  if (!res.ok) throw new Error(`${res.status} ${await res.text().catch(() => '')}`.slice(0, 200));
  const lecteur = res.body.getReader();
  const dec = new TextDecoder();
  let tampon = '';
  for (;;) {
    const { value, done } = await lecteur.read();
    if (done) break;
    tampon += dec.decode(value, { stream: true });
    const blocs = tampon.split('\n\n');
    tampon = blocs.pop() ?? '';
    for (const bloc of blocs) {
      let ev = 'message', data = '';
      for (const ligne of bloc.split('\n')) {
        if (ligne.startsWith('event: ')) ev = ligne.slice(7).trim();
        else if (ligne.startsWith('data: ')) data += ligne.slice(6);
      }
      if (!data) continue;
      /*
       * ON SÉPARE LA LECTURE DU TRAITEMENT, ET C'EST TOUT L'ENJEU.
       *
       * Les deux étaient dans le même `try` : un bloc partiel et un bug dans le
       * gestionnaire tombaient dans le même `catch` vide. Résultat, une erreur
       * dans le traitement d'un événement disparaissait sans trace — pas de
       * message, pas de ligne en console, juste un écran qui n'avance plus.
       *
       * Le `catch` ne couvre donc plus que l'analyse, qui est la seule chose
       * dont l'échec soit normal. Ce que fait le gestionnaire de la donnée,
       * lui, a le droit de casser bruyamment.
       */
      let charge;
      try { charge = JSON.parse(data); } catch { continue; }   // bloc partiel
      onEvent(ev, charge);
    }
  }
}
