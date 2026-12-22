import { randomUUID } from 'node:crypto';
import {
  db, getSettings, setSettings, publicSettings, allEntries, getEntry, setNote,
  addMessage, poserApercus, messagesForDate, recentMessages, filAncre, allEvents, deleteEvent,
  comptesVerdicts,
  allAnchors, setAnchor, getUser, deleteDay, clearNote, wipe, OWNER,
  addEvent, allMotifs, addMotif, marquerMotif, motifsDesMessages, deleteMotif, teinterMotif, motifSeries,
  promouvoirMotif,
  addCarnet, allCarnet, carnetDuJour, updateCarnet, deleteCarnet, countCarnet,
  updateEvent, renommerMotif, rangerMessage, allObjectifs, addObjectif, marquerObjectif, deleteObjectif,
  lesSuivis, poserSuivi, retirerSuivi,
  getLecture, setLecture, rembobiner, effacerPassage, addReleve, relevesDuJour, relevesDuMessage, relevesDeToi, amplitude, amplitudes, TEINTES,
  inventaireMesures, derniereMesure, oublierMesure, journalQS, viderJournalQS, mesuresDuJour,
  allSeances, addSeance, updateSeance, deleteSeance, motifsEntre,
  toutesMesures, signatureQS, activiteJours, activiteDuJour, derniereSynchro, versionMachiTool, joursEcrits,
  mesuresEntre, poserMesure, normaliserTs,
  redaterMessages, rebuildEntryText, tousMessagesUtilisateur,
  addDemandeNote, demandesDepuis, toutesDemandesNote, repondreDemandeNote
} from './db.js';
import { peutDemander, peutDemanderSiBascule, demandeOuverte, formulesRecentes } from './demande-note.js';
import { PRESETS as PRESETS_KOKORO, PRESET_DEFAUT as PRESET_KOKORO, manque as manqueKokoro, synthetiser, enWav, kokoro as chargerKokoro,
         fournisseurActif, nomFournisseur, fournisseurs } from './kokoro.js';
import { usageFor, record as recordUsage, serieUsage, profilUsage, FENETRES,
         coutsParMessage } from './usage.js';
import { buildSeries, episodes, followUp, yearGrid, streak, indexByDate, addDays, median, medianeLisse, CONTRAST_SATURATION, DEFAULT_ETALON } from './stats.js';
import { inspectCSV, applyImport } from './import-csv.js';
import { compteRendu, intervalle } from './compte-rendu.js';
import { debutDuRapport, unites, messagesDuRapport, choixParDefaut, assembler, notesDuRapport,
         reperesDuRapport, texteAChoisir, CONSIGNE_CHOIX, OUTIL_CHOIX, MAX_TOTAL } from './rapport-seance.js';
import { joursDuRendezVous, comptesDuRendezVous } from './rendez-vous.js';
import { passagesSansVerdict, lancerLotVeille, releverLotVeille, MAX_PAR_LOT }
  from './juge-veille-lot.js';
import { SENS_VERDICT } from './juge-veille.js';
import { liens } from './liens.js';
import { inspectNotes, applyNotes } from './import-notes.js';
import * as sessions from './sessions.js';
import { readMoodFil, readEnergy, SENS } from './mood.js';
import { buildGraph, MIN_JOURS } from './graph.js';
import { journee } from './journee.js';
import { fonctionnements } from './fonctionnements.js';
import { nuits, nuitDuJour, nuitDite, rythmeUtilisateur, sommeilHabituel, paireEstUneNuit, MIN_NUIT } from './nuits.js';
import { occasionDeDemander, proposerNoteBlock, demandesDuFil } from './proposer-note.js';
import { occasionDeDemanderConso } from './demander-conso.js';
import { horizonBlock } from './horizons.js';
import { attente, poserCle, retirerCle, synchroDemandee } from './passerelle.js';
import * as connecteur from './connecteur.js';
import { transcrire, placerMessages, marquerDoublons, ecrireMessages, apercu as apercuImport,
         devinerMoi, notesHorsJours, PDF_OCTETS_MAX, TEXTE_MAX } from './import-conversation.js';
import { corpusPour, lire, lireEnFlux, lancerLot, releverLot, MIN_JOURS as LECTURE_MIN, VERSION_LECTURE, clientDe } from './lecture.js';
import { sensDesLiens } from './sens.js';
import { etats as etatsMotifs, injecterPromus, SEUILS_PROMOTION } from './promotion.js';
import { nuitDe, archetypeDe, usageDuJour, resumeDuJour, estDetail, enMinutes,
         chiffresDuJour, contient, COUCHER, LEVER, DERNIERE, PREMIERE } from './allure.js';
import { lireDigest } from './digest.js';
import { bornesDitesDans, bornesConnues, medianeBorne, jourVecuDe, coupureDe, veilleDe,
         SOURCE_DIT, CLE_LEVER, CLE_COUCHER, MIDI, noteDiteDans } from './jour-vecu.js';
import { veilleDuJour, DIT as VEILLE_DIT, AIDE as VEILLE_AIDE } from './veille.js';
import { conversationGrave } from './gravite.js';
import { JARVIS_MODELE } from './jarvis.js';
const { presence, presenceNote } = sessions;
import { buildIndex, search, tokenize, termesDuDoc } from './search.js';
import { saillant, poids as poidsMot, lisible } from './lexique.js';
import { correlations } from './correlations.js';
// Partage avec le navigateur : le theme d'un repere doit etre le meme des deux
// cotes, sinon l'icone annoncee n'est pas celle qui s'affiche. Voir l'en-tete
// de web/reperes.js.
import { themeDe, ICONES } from '../web/reperes.js';
// Meme raison : la geometrie de la frise doit etre calculee une seule fois, au
// meme endroit, sinon le serveur annonce une hauteur et le navigateur en
// dessine une autre.
import { voies, etendue, estPeriode, finEffective } from '../web/frise.js';
import { reply, resolveKey, echoBlock, ECHO_CAR, memoryBlock, sommaireBlock, anchorBlock, fenetreBlock, grilleExtrait, bornerPeriode, jalonBlock, motifBlock, carnetBlock, prisesBlock, demanderConsoBlock, posteBlock,
         CARNET_CAR, ANTHROPIC_MODELS, testKey, demanderOutil, optionsDuModele,
         plafondDuCompagnon, prechaufferAnthropic } from './chat.js';
// L'heure de celui qui ecrit, pas celle du processus. Voir server/temps.js.
import { jourLocal, heureLocale, etatDuTemps } from './temps.js';
import { comparaisons } from './comparer.js';
import { prises, FAMILLES, motsDuSuivi, familleDuSuivi } from './prises.js';
import { proposerLechelle, DU_COMPAGNON } from '../web/ressenti.js';

/* ---------- cache : la serie complete coute ~10ms sur 1700 jours ----------
   Indexe par utilisateur : un cache global rendrait le journal de l'un a
   l'autre, ce qui serait la pire fuite possible sur ce produit. */
const _cache = new Map();
/*
 * LES PRISES ONT LEUR CACHE, ET IL EST OBLIGATOIRE.
 *
 * `prises()` repasse les expressions de six familles sur TOUT le journal :
 * mesuré à 270 ms sur 750 journées d'un millier de caractères. Ce n'est rien
 * pour un onglet qu'on ouvre, et c'est inacceptable dans `recentMemory`, qui
 * tourne à CHAQUE message envoyé — un quart de seconde de calcul bloquant
 * ajouté à chaque phrase, sur le seul fil du serveur.
 *
 * Le calcul ne dépend que du journal et de la carte, et `invalidate` est déjà
 * appelé à chaque écriture. Le même cache, la même clé, la même vidange.
 */
const _prises = new Map();
export function invalidate(userId) {
  if (userId === undefined) { _cache.clear(); _prises.clear(); }
  else { _cache.delete(userId); _prises.delete(userId); }
}
function prisesDe(userId = OWNER) {
  if (!_prises.has(userId))
    /*
     * LES SUIVIS SONT DANS L'OBJET MÉMOÏSÉ, PAS ENVELOPPÉS AUTOUR.
     *
     * Enveloppés (`{ ...prisesDe(u), suivis }`), deux appels de suite rendaient
     * deux objets différents : l'analyse restait bien partagée, mais la
     * propriété « la route rend le même objet » — qui a son test — tombait, et
     * avec elle la seule garde qui dit que le calcul n'est pas refait à chaque
     * ouverture de la carte. Ici c'est gratuit : les deux écritures de suivi
     * invalident déjà ce cache.
     */
    _prises.set(userId, { ...prises(userId, { carte: getLecture(userId)?.contenu?.carte ?? null }),
                          suivis: lesSuivis(userId) });
  return _prises.get(userId);
}
/**
 * PRÉCHAUFFER LES JOURNAUX DES PERSONNES VUES CES SEPT DERNIERS JOURS.
 *
 * Appelé une fois au démarrage, avant toute requête : la série, les écarts de
 * « Moi » et les prises sont les trois calculs que l'ouverture paie à froid.
 * Borné aux personnes récentes — préchauffer un compte abandonné depuis un an
 * coûterait du démarrage pour personne.
 */
export async function prechaufferMemoires({ jours = 7, max = 20 } = {}) {
  const depuis = new Date(Date.now() - jours * 86400000).toISOString();
  const ids = new Set([OWNER]);
  try {
    for (const r of db.prepare('SELECT id FROM users WHERE seen_at >= ? ORDER BY seen_at DESC LIMIT ?').all(depuis, max)) ids.add(r.id);
  } catch { /* pas de table users : la machine n'a que son propriétaire */ }
  /* UNE ÉTAPE À LA FOIS, ET LA MAIN RENDUE ENTRE CHAQUE. Chaque calcul est
     synchrone ; enchaînés d'un bloc, ils retenaient toute requête arrivée
     pendant ce temps — y compris la vérification de santé de l'hébergeur.
     `setImmediate` laisse passer ce qui attend avant l'étape suivante. */
  const souffler = () => new Promise(r => setImmediate(r));
  let n = 0;
  for (const u of ids) {
    if (!db.prepare('SELECT 1 FROM entries WHERE user_id = ? LIMIT 1').get(u)) continue;
    for (const etape of [series, ecartsDe, prisesDe, x => fonctionnementsDe(x, 180), x => fonctionnementsDe(x, 400)]) { await souffler(); etape(u); }
    n++;
  }
  return n;
}

/*
 * LES FONCTIONNEMENTS, MÉMOÏSÉS SUR CE QU'ILS LISENT.
 *
 * Deux cents millisecondes de calcul à chaque ouverture de « Ma carte », sur
 * le fil du serveur : les deux autres routes de la page attendaient derrière.
 * Le calcul lit les journées, les messages (pour la veille), les mesures, les
 * digests de Machi Tool et les réglages (le rythme). La clé est faite de
 * sommes sur ces cinq tables — un ajout, une correction, une suppression les
 * déplace — plus le jour courant, puisqu'une fenêtre sans fin explicite
 * s'arrête aujourd'hui. Pas d'invalidation à ne pas oublier : la clé suffit.
 */
const _fonct = new Map();
function cleFonctionnements(userId, jours) {
  const un = sql => JSON.stringify(db.prepare(sql).get(userId));
  return [jours, today(),
    un('SELECT COUNT(*) n, MAX(date) d, TOTAL(note * julianday(date)) s, TOTAL(LENGTH(text)) l FROM entries WHERE user_id = ?'),
    un('SELECT COUNT(*) n, MAX(id) m, TOTAL(LENGTH(text)) l, TOTAL(id * LENGTH(text)) il, TOTAL(COALESCE(rangee, 0)) r FROM messages WHERE user_id = ?'),
    un('SELECT COUNT(*) n, MAX(recu_le) d, TOTAL(valeur) v FROM mesures WHERE user_id = ?'),
    un('SELECT COUNT(*) n, MAX(recu_le) d, TOTAL(LENGTH(digest)) l FROM activite_jours WHERE user_id = ?'),
    JSON.stringify(getSettings(userId))].join('|');
}
function fonctionnementsDe(userId = OWNER, jours = 180) {
  const cle = cleFonctionnements(userId, jours);
  const k = `${userId}|${jours}`;
  const vu = _fonct.get(k);
  if (vu?.cle === cle) return vu.res;
  const res = fonctionnements(userId, { jours });
  _fonct.set(k, { cle, res });
  return res;
}

function series(userId = OWNER) {
  if (!_cache.has(userId)) {
    const rows = allEntries(userId);
    const s = buildSeries(rows, { etalon: getSettings(userId).etalon });
    const textDocs = rows.filter(r => r.text && r.text.trim()).map(r => ({ id: r.date, text: r.text }));
    // Le carnet a SON index, jamais fusionne avec celui des journees. BM25
    // normalise par la longueur moyenne des documents : verser les notes dans
    // l'index des journees deplacerait cette moyenne pour TOUTES les journees et
    // degraderait « Tu as deja ecrit ca » partout, y compris sur des journees
    // sans aucun rapport. Le prefixe « n » garantit qu'un identifiant de note ne
    // peut jamais etre confondu avec une cle de date.
    const carnet = allCarnet(userId);
    _cache.set(userId, {
      rows, series: s, byDate: indexByDate(s),
      index: buildIndex(textDocs), textCount: textDocs.length,
      carnet, indexCarnet: buildIndex(carnet.map(c => ({ id: `n${c.id}`, text: c.texte })))
    });
  }
  return _cache.get(userId);
}
/*
 * LES ÉCARTS DE « MOI » SONT MÉMOÏSÉS DANS L'ENTRÉE DE LA SÉRIE.
 *
 * `comparaisons()` teste chaque candidate par décalage sur toutes les notes :
 * 150 à 340 ms sur 1700 journées, refaits à CHAQUE ouverture de l'onglet, pour
 * rendre six phrases. Le résultat ne dépend que des journées (l'entrée de
 * `_cache` meurt avec elles, à chaque écriture) et des DATES des repères — et
 * les écritures de repères n'invalident pas `_cache`. D'où la signature : les
 * dates triées. Un repère ajouté, déplacé ou retiré change la clé.
 */
/*
 * LE NIVEAU DE VEILLE D'UN JOUR, MÉMOÏSÉ SUR SES MESSAGES.
 *
 * La grille de l'année demande `veilleDuJour` pour chacun des 365 jours : les
 * expressions de la veille repassent sur toute l'année, ~180 ms à chaque
 * ouverture de l'onglet, pour un résultat qui ne change que si les messages du
 * jour changent. La clé est donc le CONTENU lu par `veilleDuJour` (rôle, texte,
 * rangement) : un message ajouté, corrigé, rangé ou effacé la change, sans
 * dépendre d'aucune invalidation à ne pas oublier. Seul le niveau est gardé —
 * c'est tout ce que la grille affiche.
 */
const _veilles = new Map();
/* Les transcriptions lues et pas encore écrites, une heure au plus. En mémoire :
   un redémarrage fait relancer l'import, ce qui ne perd rien. */
const IMPORTS_EN_COURS = new Map();
function niveauVeille(date, userId = OWNER) {
  const msgs = messagesForDate(date, userId);
  const cle = JSON.stringify(msgs.map(m => [m.role, m.rangee, m.text]));
  const k = `${userId}|${date}`;
  const vu = _veilles.get(k);
  if (vu && vu.cle === cle) return vu.niveau;
  const niveau = veilleDuJour(date, userId, { messages: msgs })?.niveau ?? null;
  _veilles.set(k, { cle, niveau });
  return niveau;
}
function ecartsDe(userId = OWNER) {
  const entree = series(userId);
  const sig = allEvents(userId).map(e => e?.date ?? '').sort().join(',');
  if (!entree.ecarts || entree.ecarts.sig !== sig)
    entree.ecarts = { sig, liste: comparaisons(entree.rows, allEvents(userId))
      .sort((a, b) => a.p - b.p).slice(0, 6) };
  return entree.ecarts.liste;
}

/**
 * Les journees ecrites les plus recentes, dans les mots exacts de l'utilisateur.
 * Uniquement du TEXTE : jamais les statistiques, jamais les episodes. Le
 * compagnon n'a pas a connaitre les chiffres -- c'est le Miroir qui les montre.
 */
/**
 * @param {string} date
 * @param {string} userId
 * @param {string|null} texte  ce qu'il vient d'ecrire, pour y chercher des echos
 */
/**
 * COMBIEN DE MESSAGES DU FIL PARTENT AVEC CHAQUE QUESTION.
 *
 * C'etait soixante. Renvoyes a chaque tour, et un echange avec outils coute
 * deux ou trois tours : soixante messages traversaient le reseau trois fois
 * pour une reponse de deux phrases.
 *
 * Vingt-cinq suffisent, parce que la memoire longue de ce produit ne passe pas
 * par le fil : les journees passees, les reperes, la grille et les motifs
 * arrivent par le bloc de memoire, et ce que la lecture de fond a compris
 * arrive par la lecture. Le fil ne sert qu'a une chose -- savoir de quoi on
 * est en train de parler -- et vingt-cinq messages, c'est une soiree entiere.
 */
/*
 * Pair, parce que la fenetre est ancree par paliers pairs (voir `filAncre`) :
 * un debut de fenetre qui tombe toujours sur un message de la personne.
 */
/*
 * ==================================================================
 *  VINGT-QUATRE MESSAGES, C'ETAIT DOUZE ECHANGES.
 *
 * Mesure sur un journal reel : une soiree de conversation y fait 36 messages
 * en mediane, et 12 des 27 soirees depassent les 24. La plus longue en fait
 * 174 -- dont 150 hors de la fenetre. Le compagnon perdait donc regulierement
 * les deux premiers tiers de la soiree EN COURS : il redemandait ce qui venait
 * d'etre dit, et repondait a cote du contexte, sur la meme soiree.
 *
 * CE CHIFFRE A ETE CHOISI QUAND LE PROMPT PESAIT 66 000 JETONS et que chaque
 * message de plus se payait plein tarif. Il en pese trois fois moins, la tete
 * tient une heure en cache, et un message du fil vaut une quarantaine de
 * jetons relus a un dixieme. La fenetre est donc devenue le mauvais arbitrage
 * : elle economisait des centiemes de centime en coutant la conversation.
 *
 * Soixante couvre la soiree mediane et la grande majorite des autres. Ce qui
 * deborde encore n'est pas perdu : la journee en cours est relue dans la
 * memoire, et la carte dit ou aller chercher le reste.
 * ==================================================================
 */
export const FIL_TRANSMIS = 60;

/*
 * =====================================================================
 *  LA MEMOIRE A UN PLAFOND, ET CE QUI DEBORDE SE VA CHERCHER.
 *
 * Elle faisait 125 000 signes chez quelqu'un -- les deux tiers d'un prompt de
 * 66 000 jetons. Le cache ne resout pas ca : il vit au mieux une heure, et
 * quelqu'un qui revient parler toutes les une a cinq heures repart A FROID a
 * chaque fois. Un depart a froid coute la TAILLE du prompt, plein tarif, et
 * aucun reglage de cache n'y change rien. Mesure : 0,17 $ le message.
 *
 * ON NE PERD RIEN, ON DEPLACE. Le compagnon a deja `lire_carnet`,
 * `lire_grille`, `chercher_journees` et `chercher_repere` : ce qui ne tient
 * pas dans le budget reste atteignable, il va le chercher quand la
 * conversation y touche -- et il ne le paie que ce jour-la, au lieu de le
 * porter a chaque phrase de chaque soiree.
 *
 * CE N'EST PAS UNE INVENTION : la grille entiere tenait ici et pesait 77 % de
 * la memoire ; elle a ete remplacee par cinq semaines, le reste derriere
 * `lire_grille`. C'est la meme decision, etendue aux sept autres blocs.
 *
 * L'ORDRE EST UN ORDRE DE VALEUR POUR UNE CONVERSATION, pas de taille. Ce qui
 * situe la personne tout de suite et ne coute presque rien passe devant ; ce
 * qui est du materiau de reference, gros et consultable, passe derriere.
 *
 * EN SIGNES ET PAS EN JETONS : c'est ce que le serveur sait compter sans
 * rappeler l'API.
 *
 * LE CHIFFRE A ETE REMONTE DE 28 000 A 120 000, et c'est un aveu. A 28 000 il
 * arbitrait ce que le curseur « Memoire » venait de decider -- quatorze
 * journees demandees, trois portees -- au lieu de se contenter d'empecher un
 * carnet d'enfler sans limite. Ce que coute la memoire se voit maintenant sur
 * l'ecran, a cote du curseur : c'est la que ca se decide, pas ici.
 * =====================================================================
 */
export const BUDGET_MEMOIRE = 120_000;

/*
 * IL N'Y A PLUS DE PLAFOND SUR LES JOURNEES, ET C'EST UNE CORRECTION.
 *
 * Il valait 14 000 signes. Mesure sur un journal reel : quatorze journees
 * ecrites pesent 95 824 signes, donc le plafond n'en gardait TROIS. Le
 * reglage affichait « 14 journees passees transmises » et le compagnon en
 * recevait trois -- il ne s'en souvenait pas parce qu'il ne les avait jamais
 * eues, et la personne en face le voyait redemander ce qu'elle venait de dire.
 *
 * UN REGLAGE QUI MENT EST PIRE QU'UN REGLAGE CHER. Le nombre de journees est
 * un choix explicite, pose sur un curseur, par quelqu'un qui voit maintenant
 * ce que chaque message lui coute. Le plafond le remplacait par un autre
 * chiffre, sans le dire, et l'ecran continuait d'annoncer le premier.
 *
 * `BUDGET_MEMOIRE` reste, et c'est son vrai role : empecher un carnet ou une
 * lecture de fond d'enfler sans limite. Il ne doit pas arbitrer un choix que
 * quelqu'un vient de faire a la main.
 */

/** L'ordre dans lequel les blocs entrent dans le budget. Le premier reste. */
export const ORDRE_MEMOIRE = [
  'ancres',    // sa legende de notes : trois lignes, et rien ne se lit sans
  'grille',    // cinq semaines de notes : petit, et c'est le present
  'repères',   // les faits dates de sa vie : ce qui fait qu'on le connait
  'motifs',    // les mecanismes deja nommes : sans eux il les redeclare
  'journées',  // ce qu'il a ecrit ces jours-ci, dans ses mots
  'carte',     // de quoi parle TOUT le reste : une ligne par journee, et l'outil pour la lire
  'prises',    // ce qui a de la prise chez lui : court, et ca parle du present
  'horizons',  // les syntheses de la lecture de fond
  'carnet',    // ce qu'il a apporte d'ailleurs : le plus gros, le plus substituable
];

/** Ce qu'on dit au compagnon d'un bloc qui n'a pas tenu. */
const OU_LE_TROUVER = {
  ancres:     null,
  grille:     'ses notes jour par jour — `lire_grille` les donne',
  'repères':  'ses repères datés — `chercher_repere` les cherche',
  motifs:     null,
  'journées': 'ses journées plus anciennes — `chercher_journees` les cherche',
  carte:      'la carte de son journal n’est pas chargée : tu ne sais pas de quoi parlent '
              + 'ses journées passées, donc ne le devine pas — `chercher_journees` sur un mot '
              + 'qu’il vient de dire reste possible',
  /*
   * LES DEUX SANS OUTIL. On le dit quand meme, et differemment : ils ne se
   * rechargent pas, donc la seule chose utile est que le compagnon sache ce
   * qu'il n'a PAS. Sans cette ligne il repondrait « ca dure depuis longtemps »
   * de memoire -- c'est-a-dire en l'inventant, sur le terrain exact ou ce
   * produit ne doit jamais inventer.
   */
  horizons:   'les synthèses sur la durée (« depuis quand ça dure ») ne sont pas chargées : '
              + 'ne parle pas de distance de tête, reconstruis-la avec `lire_grille` ou `chercher_journees`',
  prises:     'ce qui a de la prise chez lui n’est pas chargé : ne le suppose pas',
  carnet:     'ce qu’il a apporté d’ailleurs — `lire_carnet` le cherche',
};

/**
 * @param {Map<string,string>} ecrits  les blocs, par nom
 * @returns {{texte: string|null, hors: string[]}}
 */
export function memoireSousBudget(ecrits, budget = BUDGET_MEMOIRE) {
  const gardes = [], hors = [];
  let reste = budget;
  // Les noms inconnus de l'ordre passent en dernier : un bloc ajoute un jour
  // sans sa ligne ici ne doit pas pousser dehors un bloc qu'on a classe.
  const noms = [...ORDRE_MEMOIRE.filter(n => ecrits.has(n)),
                ...[...ecrits.keys()].filter(n => !ORDRE_MEMOIRE.includes(n))];
  /*
   * PRIORITE STRICTE : le premier bloc qui ne tient pas FERME LA PORTE.
   *
   * Un remplissage glouton -- « on saute celui-la et on prend les suivants »
   * -- laissait passer les petits blocs de la fin par-dessus un gros bloc du
   * debut : ses journees ecrites sortaient, et les syntheses restaient. C'est
   * exactement l'inverse de l'ordre qu'on vient de declarer, et ca ne se voit
   * pas -- la memoire a l'air pleine.
   *
   * Les blocs qui peuvent MAIGRIR le font avant d'arriver ici (voir les
   * journees dans `recentMemory`) : c'est la seule facon de faire tenir un
   * gros bloc prioritaire sans sacrifier tout ce qui le suit.
   */
  let ferme = false;
  for (const nom of noms) {
    const t = ecrits.get(nom);
    if (!ferme && t.length <= reste) { gardes.push(t); reste -= t.length; }
    else { hors.push(nom); ferme = true; }
  }
  /*
   * ON DIT CE QUI MANQUE. Un contexte ampute en silence, c'est un compagnon
   * qui affirme ne rien savoir d'une chose qu'il pourrait aller lire -- et la
   * personne en face conclut qu'il a oublie.
   */
  if (hors.length) {
    const dits = hors.map(n => OU_LE_TROUVER[n]).filter(Boolean);
    gardes.push(`CE QUI N'EST PAS ICI, ET QUE TU PEUX ALLER CHERCHER\n`
      + `Tout n'entre pas dans ce que tu portes en permanence — c'est ce qui te rend `
      + `rapide et peu coûteux. Il ne manque rien : ça se lit à la demande.\n`
      + (dits.length ? dits.map(d => `· ${d}`).join('\n') + '\n' : '')
      + `Va le chercher quand la conversation y touche, pas avant. Et ne dis jamais `
      + `que tu ne sais pas : dis ce que tu vas regarder, ou regarde-le.`);
  }
  return { texte: gardes.length ? gardes.join('\n\n---\n\n') : null, hors };
}

export function recentMemory(date, userId = OWNER, texte = null) {
  const s = getSettings(userId);
  const days = Number(s.memoryDays ?? 0);

  /*
   * CE QUE PESE CHAQUE BLOC, NOMME.
   *
   * La memoire fait 125 000 signes chez quelqu'un, et c'est les deux tiers du
   * prompt : relue du cache a un dixieme du prix, elle coute quand meme un
   * centime et demi A CHAQUE MESSAGE, et le jour ou le cache manque, dix fois
   * ca. Le total ne dit pas LEQUEL des huit blocs est la baleine -- et ils
   * viennent du journal de la personne, donc aucune autre machine ne les
   * reproduit.
   *
   * On compte en SIGNES et pas en jetons : c'est ce que le serveur sait
   * compter sans rappeler l'API, et l'ordre de grandeur suffit pour voir
   * lequel ecrase les autres. C'est la seule chose qu'on cherche ici.
   */
  const tailles = {};
  const ecrits = new Map();
  const poser = (nom, bloc) => {
    if (!bloc) return;
    ecrits.set(nom, String(bloc));
    tailles[nom] = String(bloc).length;
  };

  if (days) {
    const rows = db.prepare(`
      SELECT date, note, text FROM entries
      WHERE user_id = ? AND date < ? AND text IS NOT NULL AND TRIM(text) <> ''
      ORDER BY date DESC LIMIT ?
    `).all(userId, date, days).reverse();
    poser('journées', memoryBlock(rows));

    /*
     * ET LA CARTE DE TOUT LE RESTE.
     *
     * Les journees ci-dessus ne portent que les plus recentes -- autant que
     * le curseur en demande, et pas une de moins. La carte, elle, couvre TOUT le
     * journal pour mille fois moins cher : une ligne par journee, avec les
     * mots qui la distinguent. C'est ce qui permet au compagnon de savoir
     * QUOI demander a `chercher_journees` -- sans elle, il ne peut chercher
     * que ce dont on vient de lui parler.
     *
     * On retire de la carte les journees dont il porte deja le texte : les
     * lister deux fois paierait deux fois la meme journee.
     */
    const { index, rows: toutes, byDate, carnet: notes, indexCarnet } = series(userId);
    const portees = new Set(rows.map(r => r.date));
    const jours = toutes
      .filter(r => r.text && r.text.trim() && r.date < date && !portees.has(r.date))
      .map(r => ({ date: r.date, note: byDate.get(r.date)?.note ?? null,
                   mots: termesDuDoc(index, r.date, 5) }));
    const apportees = (s.carnetMemoire !== false ? notes ?? [] : [])
      .map(n => ({ id: n.id, quand: n.quand, jour: n.jour,
                   mots: termesDuDoc(indexCarnet, `n${n.id}`, 5) }));
    poser('carte', sommaireBlock(jours, apportees));
  }

  // Les reperes survivent a « Nouveau chat » : c'est ce qui fait qu'un fil
  // repartant de zero connait quand meme la personne en face.
  poser('ancres', anchorBlock(allAnchors(userId)));

  /*
   * LA FENETRE COURTE, PAS LA GRILLE ENTIERE.
   *
   * La grille complete tenait ici, et pesait 2951 des 3855 tokens de la memoire
   * stable a trois ans -- 77 %, le seul bloc qui grandisse vraiment, mille
   * tokens de plus par annee vecue, a chaque message. Elle est remplacee par
   * cinq semaines jour par jour, plus trois lignes de socle, et le reste
   * s'atteint avec `lire_grille`.
   *
   * La grille ne disparait pas : elle reste ce qu'elle a toujours ete pour la
   * personne -- son historique, a l'ecran, en entier. C'est le COMPAGNON qui
   * cesse de la porter en permanence.
   */
  const { rows, series: ser } = series(userId);
  const ref = ser.length ? ser[ser.length - 1].reference : null;
  poser('grille', fenetreBlock(rows, { fin: date, reference: ref }));

  // Ce que le compagnon a deja pose. Sans cette liste il reposerait chaque
  // matin le repere de la veille, et declarerait trois fois le meme motif sous
  // trois noms voisins -- l'echec classique d'un agent sans etat.
  /*
   * OU IL EN EST, SUR PLUSIEURS DISTANCES.
   *
   * Le compagnon avait les quatorze dernieres journees telles qu'ecrites, et la
   * grille des notes sur quatre ans. Entre les deux, rien : sur « ca fait
   * combien de temps que ca dure ? », il avait le texte de la semaine et une
   * suite de chiffres, et il repondait a cote.
   *
   * Ces quatre synthese sont ecrites UNE FOIS par la lecture de fond, qui lit
   * deja tout. Elles ne remplacent pas les journees brutes -- il doit lire ce
   * qu'elle a ECRIT, pas un resume d'elle -- elles portent la DISTANCE, qu'il
   * n'avait pas du tout. Et elles ne changent qu'une fois par semaine, donc
   * elles se mettent en cache avec le reste de la memoire stable.
   */
  if (days) {
    poser('horizons', horizonBlock(getLecture(userId)?.contenu?.horizons));
  }

  poser('repères', jalonBlock(allEvents(userId)));
  poser('motifs', motifBlock(allMotifs(userId)));

  // Le carnet, sous le MEME `if (days)` que les journees : l'interface promet
  // qu'a zero le compagnon ne connait que la conversation du jour, et ca doit
  // rester vrai. C'est aussi la maniere de retirer le carnet du contexte sans
  // rien detruire.
  if (days && s.carnetMemoire !== false) {
    poser('carnet', carnetBlock(series(userId).carnet));
  }

  /*
   * CE QUI A DE LA PRISE, SOUS LA MEME GARDE.
   *
   * Meme raison que le carnet : a memoire zero, l'interface promet qu'il ne
   * connait que la conversation du jour. Et un reglage a lui, parce que se
   * savoir compte sur ce terrain-la n'est pas la meme chose que se savoir lu.
   *
   * Le bloc est calcule ici et pas mis en cache ailleurs : `prises()` relit le
   * journal entier, mais uniquement du texte deja charge, et le resultat ne
   * change qu'avec les comptages -- donc il se met en cache avec le reste de la
   * memoire stable, ce qui est tout l'interet de le poser ici plutot que dans
   * le tour en cours.
   */
  if (days && s.prisesMemoire !== false) {
    try {
      poser('prises', prisesBlock(prisesDe(userId)));
    } catch { /* un comptage qui echoue ne doit pas emporter la conversation */ }
  }

  /*
   * Les echos : ce qu'il a deja ecrit de tres proche de ce qu'il vient de dire.
   *
   * Sous le MEME `if (days)` que les journees, et pour la meme raison : a
   * memoire zero, l'interface promet qu'il ne connait que la conversation du
   * jour, et lui passer trois journees de 2023 par une autre porte ferait de
   * cette promesse un mensonge.
   *
   * Le seuil est celui de l'ancien panneau, a l'identique -- score > 0.6 ET au
   * moins un mot saillant. C'est ce qui fait que le bloc est absent la plupart
   * du temps : present a chaque tour, il deviendrait du bruit, et le compagnon
   * finirait par le citer pour meubler.
   */
  /*
   * ===================================================================
   * A PARTIR D'ICI, CE QUI CHANGE A CHAQUE PHRASE.
   *
   * Tout ce qui precede tient la journee : les journees passees, les ancres,
   * la grille, les jalons, les motifs, le carnet. Ces blocs partent dans le
   * prompt systeme, avec un point de reprise de cache -- ils sont relus a
   * un dixieme du prix a chaque message de la soiree.
   *
   * Les echos et la presence, eux, dependent de CE QUI VIENT D'ETRE ECRIT.
   * Poses dans le systeme, ils invalideraient a chaque phrase le cache de
   * toute la conversation qui suit : le cache ne prendrait jamais, et on
   * paierait en plus le quart de surcout de l'ecriture. Ils partent donc a
   * part, et le compagnon les recoit dans le dernier tour.
   * ===================================================================
   */
  const { texte: stable, hors } = memoireSousBudget(ecrits);
  for (const nom of hors) delete tailles[nom];
  const volatil = [];

  if (days && texte && String(texte).trim().length >= 12) {
    const { index, rows, byDate, textCount } = series(userId);
    if (textCount >= 2) {
      const hits = search(index, String(texte), { limit: 3, exclude: new Set([date]) })
        .filter(h => h.score > 0.6 && h.forts.length);
      const bloc = echoBlock(hits.map(h => ({
        date: h.id,
        note: byDate.get(h.id)?.note ?? null,
        text: rows.find(r => r.date === h.id)?.text ?? ''
      })).filter(h => h.text.trim()));
      if (bloc) volatil.push(bloc);
    }
  }

  // La presence : depuis quand il n'a rien dit. Elle change entre deux
  // messages par definition, donc elle est du cote volatil.
  const note = presenceNote(presence(userId));
  if (note) volatil.push(note);

  /*
   * CE QUE SA MACHINE A MESURÉ AUJOURD'HUI — volatil, et pour deux raisons.
   *
   * Les minutes d'écran grandissent toute la journée et le coucher n'apparaît
   * qu'en fin de soirée : posé du côté stable, ce bloc invaliderait le cache à
   * chaque message. Il change aussi de jour vécu à jour vécu.
   *
   * ON PASSE PAR `jourVecu`, PAS PAR `today()`. Quelqu'un qui écrit à 3 h du
   * matin finit la journée ouverte la veille à 15 h ; `today()` lui rendrait le
   * poste d'une journée qui n'a pas encore commencé pour lui — c'est-à-dire un
   * lever vide, un instant après lui avoir dit à quelle heure il s'est levé.
   */
  try {
    const bloc = posteBlock(posteDuJour(jourVecu(userId), userId));
    if (bloc) volatil.push(bloc);
  } catch { /* un pont qui tombe ne doit pas emporter la conversation */ }

  /*
   * L'OCCASION DE DEMANDER OÙ IL EN EST — volatile par nature.
   *
   * Elle dépend du message qu'on vient de lire et des relevés déjà posés
   * aujourd'hui : posée du côté stable, elle invaliderait le cache à chaque
   * phrase. Et elle est RARE par construction (voir proposer-note.js) : un bloc
   * présent à chaque tour deviendrait du bruit, et le compagnon finirait par
   * poser la question pour meubler.
   */
  try {
    /* LES DEMANDES DU JOUR VIENNENT DE LA BASE, PAS DU FIL.
       Les freins horaires se lisent bien sur trente messages — ils regardent
       moins d'une heure. Le compte quotidien, non : une soirée bavarde passe
       les trente messages, et les questions plus anciennes sortiraient du fil
       sans jamais avoir été comptées. C'est justement le cas où quelqu'un a
       déjà été relancé six fois. */
    const jour = today();
    const occ = occasionDeDemander(recentMessages(30, userId), relevesDuJour(jour, userId),
                                   Date.now(), demandesDuFil(messagesForDate(jour, userId)));
    const bloc = proposerNoteBlock(occ);
    if (bloc) volatil.push(bloc);
  } catch { /* un signal qui échoue ne doit pas emporter la conversation */ }

  /*
   * ET L'OCCASION D'OUVRIR LE SUJET D'UNE CONSOMMATION — même endroit, même
   * raison, freins bien plus stricts (voir server/demander-conso.js).
   *
   * LE FIL VA CHERCHER UNE SEMAINE, ET PAS TRENTE MESSAGES. Un des freins est
   * « pas deux fois la même chose dans la semaine », et il se lit dans le fil :
   * sur trente messages on ne voit pas au-delà d'une soirée, et le frein
   * hebdomadaire ne freinerait rien. C'est la différence entre un mécanisme
   * qui se retient et un mécanisme qui a l'air de se retenir.
   */
  try {
    const P = prisesDe(userId);
    if (P?.prises?.some(p => p.parle)) {
      const suivis = lesSuivis(userId);
      const dejaLa = new Set(FAMILLES.map(f => f.cle));
      const familles = [...FAMILLES, ...suivis.filter(x => x.actif && !dejaLa.has(x.cle))
                                             .map(familleDuSuivi).filter(Boolean)];
      const occ = occasionDeDemanderConso({
        fil: recentMessages(400, userId), prises: P.prises, familles,
        veille: veilleDuJour(today(), userId)?.niveau ?? null
      });
      const bloc = demanderConsoBlock(occ);
      if (bloc) volatil.push(bloc);
    }
  } catch { /* idem : un signal qui échoue ne doit pas emporter la conversation */ }

  return { stable, echos: volatil.length ? volatil.join('\n\n---\n\n') : null, tailles };
}

/**
 * La scene du fond, pour le navigateur.
 *
 * Calculee sur le fil COURANT, pas sur tout l'historique : le decor suit la
 * conversation en train de se tenir. Rien de ce qui est ici ne remonte au
 * compagnon -- s'il savait qu'un decor existe, il en parlerait, et commenter le
 * decor revient a commenter l'humeur.
 */
export function ambiance(userId = OWNER) {
  // Du plus ancien au plus recent : `readMoodFil` fait decroitre le poids en
  // remontant, et l'ordre est ce qui le lui dit.
  // Un message rangé au carnet « ne raconte pas ce jour-là » : il ne teint pas
  // le décor non plus.
  const msgs = recentMessages(80, userId).filter(m => m.role === 'user' && !m.rangee).map(m => m.text);
  const t = today();
  const note = getEntry(t, userId)?.note ?? null;
  const { series: ser } = series(userId);
  const ref = ser.length ? ser[ser.length - 1].reference : null;
  const m = readMoodFil(msgs, note);
  /*
   * `drift` a deux vies, et il ne faut pas les confondre. C'est la scene par
   * DEFAUT -- celle qu'on affiche quand rien ne ressort -- et c'est aussi
   * celle d'un etat, etre perdu, qui a maintenant ses mots a elle. La force
   * les separe : a zero, on n'a rien compris et on ne pretend rien ; au-dessus,
   * c'est une reponse, et elle a le droit de se dire.
   */
  return { scene: m.scene, force: m.force,
           sens: m.force > 0 ? (SENS[m.scene] ?? null) : null,
           energie: readEnergy(note, ref) };
}

/** Ce que le navigateur a le droit de savoir de la personne connectée. */
export function publicUser(userId) {
  const u = getUser(userId);
  return u ? { id: u.id, username: u.username, avatar: u.avatar } : { id: userId, username: null, avatar: null };
}

/**
 * La journee de CELUI QUI ECRIT.
 *
 * Pas celle du processus : heberge, il tourne en UTC, et une note posee a
 * 00h30 a Paris tombait sur la veille -- un trou dans la grille, et la
 * journee d'avant notee deux fois. La zone vient du navigateur (en-tete
 * « X-Fuseau », pose une fois pour toute la requete dans index.js) ; a
 * defaut, celle du serveur, qui est la bonne quand tout tourne sur la meme
 * machine -- le cas nominal de ce produit.
 */
export const today = () => jourLocal(Date.now());

/* ==================================================================
   LA JOURNEE VECUE : celle qui commence au lever, pas a minuit.
   ================================================================== */

/** Sur quelle fenetre on cherche ses bornes. Assez pour une mediane stable. */
const FENETRE_LEVERS = 120;

const MEMO_LEVERS = new Map();

/**
 * SES BORNES, RELUES UNE FOIS PAR CHANGEMENT DE MESURES.
 *
 * La question « a quelle journee appartient cet instant ? » se pose a chaque
 * message ; recharger cent vingt jours de mesures a chaque fois serait cent
 * vingt jours pour une seule heure. Comme pour les liens, l'invalidation se
 * fait a la SIGNATURE et pas au temps : une borne qu'on vient d'enregistrer
 * doit compter tout de suite, et c'est justement le moment ou quelqu'un ecrit.
 */
export function bornesDe(userId = OWNER) {
  const sig = signatureQS(userId);
  const vu = MEMO_LEVERS.get(userId);
  if (vu?.sig === sig) return vu.out;
  const fin = today();
  const bornes = bornesConnues(mesuresEntre(addDays(fin, -FENETRE_LEVERS + 1), fin, userId));
  const out = { bornes, med: medianeBorne(bornes) };
  MEMO_LEVERS.set(userId, { sig, out });
  return out;
}

/**
 * LA JOURNEE A LAQUELLE APPARTIENT MAINTENANT.
 *
 * C'est ce qui remplace `today()` pour un message qui arrive : quelqu'un qui
 * ecrit a 2 h du matin finit sa soiree, il ne commence pas sa journee. Sans
 * lever connu, `jourVecuDe` rend la journee civile -- on ne deplace rien sur
 * une supposition.
 *
 * CE QUI EST DEJA ECRIT NE BOUGE PAS. Une borne enregistree a 8 h ne va pas
 * rechercher les messages de 7 h pour les redater : la grille de quelqu'un ne
 * doit pas se reecrire derriere lui.
 */
export const jourVecu = (userId = OWNER, quand = Date.now()) => {
  const { bornes, med } = bornesDe(userId);
  return jourVecuDe(quand, { bornes, medBorne: med }) ?? today();
};

/**
 * NOTER UNE JOURNÉE, EN LE DISANT À JARVIS.
 *
 * « Fais en sorte qu'on puisse noter les journées passées directement à
 * travers Jarvis en disant « note la journée » avec la note qui suit ; si
 * Jarvis comprend une note sur une journée, il la rajoutera à cet instant T. »
 * La même écriture que l'échelle de l'écran (`POST /api/note`) : tout de suite,
 * sur la journée vécue par défaut, ou sur une journée passée ; jamais une
 * journée qui n'a pas encore eu lieu. Rend le texte du résultat, ou lève.
 */
export function noterJournee({ note, jour } = {}, userId = OWNER) {
  const n = Number(note);
  if (!Number.isFinite(n) || n < 0 || n > 10) throw new Error('Il faut une note de 0 à 10.');
  const v = Math.round(n * 2) / 2;                    // un demi-point au plus fin : « six et demi »
  const aujourdhui = jourVecu(userId);
  const j = String(jour ?? '').trim() || aujourdhui;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(j) || Number.isNaN(Date.parse(j + 'T00:00:00Z'))) {
    throw new Error('Jour illisible : il faut AAAA-MM-JJ.');
  }
  if (j > aujourdhui) throw new Error('Cette journée n\'a pas encore eu lieu : on ne la note pas d\'avance.');
  const avant = getEntry(j, userId)?.note ?? null;
  setNote(j, v, userId);
  invalidate(userId);
  const quand = j === aujourdhui ? 'La journée' : `La journée du ${jourLisibleCourt(j)}`;
  return `${quand} est notée ${String(v).replace('.', ',')}/10`
    + (avant !== null && avant !== v ? ` (elle était à ${String(avant).replace('.', ',')}).` : '.');
}

const JOURS_SEMAINE = ['dimanche', 'lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi'];
const MOIS_ANNEE = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre',
                    'octobre', 'novembre', 'décembre'];
function jourLisibleCourt(d) {
  const t = new Date(d + 'T00:00:00Z');
  return `${JOURS_SEMAINE[t.getUTCDay()]} ${t.getUTCDate()} ${MOIS_ANNEE[t.getUTCMonth()]}`;
}

/**
 * CE QUE CE MESSAGE DIT DE SON LEVER OU DE SON COUCHER, ENREGISTRE.
 *
 * Le chemin sans modele et sans application tierce : « je viens de me lever »
 * suffit. L'heure vient de la phrase quand elle y est, sinon de l'instant du
 * message -- quelqu'un qui ecrit « je viens de me lever » vient de se lever.
 *
 * @returns {boolean} vrai si une borne a ete posee.
 */
export function noterBornesDites(texte, userId = OWNER, quand = Date.now()) {
  // UN MESSAGE PEUT DIRE LES DEUX : « je me suis levé tôt ... je me suis
  // couché à minuit trente ». N'en poser qu'une jetait l'autre.
  const bornes = bornesDitesDans(texte);
  const date = jourLocal(quand);
  if (!bornes.length || !date) return false;
  let pose = false;
  for (const b of bornes) {
    const heure = b.heure ?? heureLocale(quand);
    if (!heure) continue;
    poserMesure({ date, source: SOURCE_DIT, cle: b.genre === 'lever' ? CLE_LEVER : CLE_COUCHER,
                  texte: heure, userId });
    pose = true;
  }
  if (pose) recalerLaNuit(date, userId);
  return pose;
}

/**
 * UNE NOTE ECRITE DANS LA CONVERSATION DEVIENT UN RELEVE.
 *
 * Un « 1/10 » ecrit au coucher, noir sur blanc, restait absent partout. Le
 * compagnon a bien un outil pour poser un releve, mais c'est LUI qui
 * decide de s'en servir — hors ligne, distrait, ou simplement occupe a
 * repondre, il ne le fait pas. Ce qui est ecrit en toutes lettres ne doit
 * dependre de personne.
 *
 * LE RELEVE PORTE `source: 'toi'`, le mot que la colonne emploie deja pour
 * « la personne l'a pose elle-meme ». C'est exactement ce dont il s'agit : elle
 * l'a ecrit. Inventer un troisieme mot ferait un troisieme vocabulaire pour la
 * meme chose, et `relevesDeToi` — qui alimente deja l'ecran — ne le verrait
 * pas.
 *
 * ET IL N'Y EN A QU'UN PAR MESSAGE. Le meme message relu deux fois — une
 * relecture retroactive, un rangement — ne doit pas empiler deux fois la meme
 * note : `addReleve` est ancre au message, et on regarde d'abord s'il en porte
 * deja un.
 *
 * ET IL PORTE L'HEURE DU MESSAGE, pas celle de la lecture. `quand` manquait :
 * relus apres coup, les « 1/10 » de septembre etaient tous dates de la nuit
 * de la relecture, et plus aucun ne retrouvait son moment -- la courbe
 * affichait a la place une devinette tiree des mots, precisement sur les pires
 * moments. Sans `quand` (le chemin en direct), le relevé est de maintenant,
 * comme le message.
 *
 * @returns {boolean} vrai si un releve a ete pose.
 */
export function noterNoteDite(texte, messageId, date, userId = OWNER, quand = undefined) {
  if (!messageId || !date) return false;
  const n = noteDiteDans(texte);
  if (!n) return false;
  if (relevesDuMessage(messageId, userId).length) return false;
  const r = addReleve({ messageId, date, valeur: n.valeur, quoi: n.extrait,
                        source: 'toi', userId, quand });
  return !!r;
}

/**
 * LES NOTES DITES DEJA RELUES A LA MAUVAISE HEURE, REMISES A LA LEUR.
 *
 * Avant que `noterNoteDite` recoive `quand`, la relecture du journal a pose des
 * relevés datés de l'instant ou elle tournait. On les rend a leur message : son
 * instant, et sa journée (un message range sur la soirée qu'il terminait
 * emmene son relevé avec lui).
 *
 * PAS EN SQL AVEUGLE. « source 'toi' et posé plus d'une heure apres le message »
 * attraperait aussi les relevés que la personne pose en touchant l'echelle
 * (`poserCeQuIlDit`) : ancrés a un message, légitimement posés des heures plus
 * tard, et leur heure est la bonne. On ne touche qu'aux relevés qui SONT une
 * note dite : un message de la personne, dont l'extracteur relit aujourd'hui
 * exactement le même extrait et le même chiffre. Idempotent : un relevé déjà a
 * sa place n'est pas réécrit.
 *
 * @returns {number} combien de relevés ont été remis a leur heure.
 */
export function reparerLesNotesDites() {
  const lignes = db.prepare(
    `SELECT r.id, r.ts, r.date, r.valeur, r.quoi, m.ts AS mts, m.date AS mdate, m.text
       FROM releves r JOIN messages m ON m.id = r.message_id AND m.user_id = r.user_id
      WHERE r.source = 'toi' AND m.role = 'user'`
  ).all();
  const maj = db.prepare('UPDATE releves SET ts = ?, date = ? WHERE id = ?');
  let n = 0;
  for (const r of lignes) {
    if (!r.mts || !r.mdate) continue;
    const ts = normaliserTs(r.mts);
    if (r.ts === ts && r.date === r.mdate) continue;
    const dite = noteDiteDans(r.text);
    if (!dite || dite.valeur !== r.valeur) continue;
    if (String(r.quoi ?? '').trim() !== String(dite.extrait ?? '').trim()) continue;
    maj.run(ts, r.mdate, r.id);
    n++;
  }
  return n;
}

/**
 * LA NUIT QU'ON VIENT DE FERMER REJOINT LA JOURNEE QU'ELLE TERMINAIT.
 *
 * On apprend la frontiere APRES coup : « je vais me coucher » arrive a 6 h du
 * matin, et tout ce qui a ete ecrit cette nuit-la est deja range sur la
 * journee civile du lendemain. Sans ce recalage, la borne est enregistree, la
 * regle est juste, et l'ecran continue d'afficher la soiree au mauvais endroit
 * -- ce qui revient a n'avoir rien fait.
 *
 * CE QUI EST DEPLACE EST BORNE ET EXPLICABLE : les messages de CETTE journee
 * civile, ecrits AVANT la coupure. Rien d'autre, jamais plus d'un jour en
 * arriere. Une grille ne se reecrit pas toute seule ; une soiree se range
 * derriere l'heure ou elle s'est terminee.
 *
 * @returns {number} combien de messages ont change de journee.
 */
export function recalerLaNuit(date, userId = OWNER, bornesPretes = null) {
  // Les bornes peuvent venir de l'appelant : quand on reprend tout le journal,
  // les recalculer par jour ferait des milliers de requêtes pour le même
  // résultat.
  const { bornes, med } = bornesPretes ?? bornesDe(userId);
  const coupure = coupureDe(date, bornes, med);
  if (coupure == null) return 0;

  const avant = messagesForDate(date, userId).filter(m => {
    // IDEMPOTENCE : ne toucher qu'aux messages RÉELLEMENT écrits le jour civil
    // `date`. Un message déjà rangé sur `date` par un recalage précédent garde
    // un ts du petit matin ; sans ce garde, on le comparerait encore à la
    // coupure de `date` et on le renverrait un jour plus tôt à chaque passe —
    // dérive sans fin, texte des journées corrompu. Le jour civil se lit sur le
    // TS (jamais réécrit), comme le fait jourVecuDe.
    if (jourLocal(m.ts) !== date) return false;
    const h = enMinutes(heureLocale(m.ts));
    return h != null && h < coupure;
  });
  if (!avant.length) return 0;

  const veille = veilleDe(date);
  const bouges = redaterMessages(avant.map(m => m.id), veille, userId);
  // Le texte d'une journee est DERIVE de ses messages : les deux jours touches
  // se reconstruisent, sinon la veille garderait un texte trop court et le
  // lendemain un texte qui ne lui appartient plus.
  rebuildEntryText(date, userId);
  rebuildEntryText(veille, userId);
  invalidate(userId);
  return bouges;
}

/**
 * UNE BORNE RECALE LA NUIT, QUELLE QUE SOIT LA PORTE PAR LAQUELLE ELLE ENTRE.
 *
 * Le recalage n'etait declenche que par les deux chemins qui passent par le
 * compagnon : la phrase (« je vais me coucher ») et l'outil `noter_bornes`. Une
 * heure de coucher qui arrivait par la PASSERELLE -- le JSON que Machi Tool ou
 * une montre pousse -- etait enregistree, s'affichait dans « ce qui a ete
 * mesure », servait a `coupureDe`... et ne deplacait rien.
 *
 * Le resultat se voyait a l'ecran : coucher dit 06:10 le 1er septembre, et les
 * messages de 01:56 et 05:43 toujours ranges sur le 1er, alors que la regle du
 * produit les met au 31 aout. La borne etait la, la regle etait juste, et la
 * grille montrait autre chose -- ce qui revient a n'avoir rien fait.
 *
 * Une seule regle, un seul endroit : toute mesure qui peut deplacer la coupure
 * d'une journee fait rejouer le recalage de cette journee-la.
 *
 * @param {Array<{date: string, cle: string}>} mesures
 * @returns {number} combien de messages ont change de journee.
 */
export function recalerSurBornes(mesures, userId = OWNER) {
  const jours = new Set();
  for (const m of mesures ?? []) {
    if (!m?.date || !m?.cle) continue;
    // Les memes familles de cles que `bornesConnues` sait lire. Une cle qui ne
    // pese pas sur la coupure ne doit pas faire rejouer un deplacement.
    if (contient(m.cle, [...COUCHER, ...LEVER, ...DERNIERE, ...PREMIERE])
        || m.cle === CLE_COUCHER || m.cle === CLE_LEVER) jours.add(m.date);
  }
  let bouges = 0;
  for (const d of jours) bouges += recalerLaNuit(d, userId);
  return bouges;
}

/**
 * LA REPRISE : LES NUITS QU'ON N'A PAS RANGEES A L'EPOQUE.
 *
 * Brancher le recalage sur la passerelle ne soigne que ce qui arrivera. Une
 * base qui porte deja « coucher 06:10 » le 1er septembre garde ses deux
 * messages de la nuit sur le 1er, indefiniment -- la borne est la, la regle est
 * juste, et l'ecran continue de montrer autre chose.
 *
 * On rejoue donc la regle une fois au demarrage, sur la fenetre ou les bornes
 * comptent. C'est BORNE (jamais plus d'un jour en arriere, jamais au-dela de la
 * fenetre), IDEMPOTENT (un message deja range est du bon cote de la coupure et
 * ne bouge plus), et ANNONCE : le compte part dans le journal de demarrage
 * plutot que de se faire en silence.
 *
 * Ce n'est pas « la grille se reecrit toute seule » : c'est la meme regle,
 * appliquee aux memes bornes, au seul moment ou l'on peut encore rattraper ce
 * qui a ete manque.
 *
 * @returns {number} combien de messages ont change de journee.
 */
export function reprendreLesNuits(userId = OWNER) {
  const fin = today();
  const debut = addDays(fin, -FENETRE_LEVERS + 1);
  return recalerSurBornes(mesuresEntre(debut, fin, userId), userId);
}

/* ==================================================================
   RANGER TOUT LE JOURNAL SUR LES JOURNÉES VÉCUES.

   `reprendreLesNuits` ne regarde que les cent vingt derniers jours, et
   seulement les jours qui portent une MESURE. Deux trous, et le second est le
   plus grave : pendant des mois, Machi Tool n'a envoyé aucun coucher (il le
   calculait pour le mauvais jour), donc aucune nuit n'a jamais recalé quoi que
   ce soit. Des soirées entières sont restées sur le lendemain.

   Depuis, `server/nuits.js` sait relire ces nuits dans ce qui était DÉJÀ
   stocké — la dernière touche du soir, la première du matin, les absences.
   On peut donc reprendre tout le journal, une fois, du premier jour au
   dernier : pour chaque journée, la coupure la plus sûre qu'on connaisse, et
   les messages écrits avant elle rejoignent la soirée qu'ils terminaient.

   L'ordre compte : du plus ANCIEN au plus récent. Un message déplacé de D vers
   D−1 ne doit pas être redéplacé quand on traitera D−1 — le garde
   d'idempotence de `recalerLaNuit` (le jour civil se lit sur le ts, jamais
   réécrit) s'en charge, et le sens du parcours évite d'y revenir.
   ================================================================== */

/**
 * Les coupures de TOUT le journal : les nuits relues d'abord (elles viennent du
 * clavier, c'est la source la plus sûre), les mesures ensuite, la médiane pour
 * les jours qui n'ont ni l'une ni l'autre.
 *
 * @returns {{bornes: Map<string, number>, med: number|null}}
 */
export function bornesDuJournal(userId = OWNER) {
  const bornes = bornesConnues(toutesMesures(userId).map(m => ({ ...m, texte: m.texte ?? null })));
  // Les nuits passent DEVANT : « couché à 04:17 » lu dans le clavier vaut mieux
  // qu'une extinction de poste, et couvre les jours où aucune mesure n'existe.
  for (const n of nuits(userId, { jours: 3650 })) {
    const h = enMinutes(n.coucher);
    if (h == null || h >= MIDI) continue;   // un coucher d'après-midi ne borne rien
    bornes.set(n.date, h);
  }
  return { bornes, med: medianeBorne(bornes) };
}

/**
 * RELIRE LE PASSÉ AVEC L'EXTRACTEUR D'AUJOURD'HUI.
 *
 * `noterBornesDites` ne tourne qu'À L'ÉCRITURE : « je viens de me lever » pose
 * une mesure au moment où la phrase arrive, et jamais après. Tout ce qui a été
 * écrit AVANT que cet extracteur existe — ou avant qu'il apprenne une tournure
 * de plus — n'a donc jamais été lu. Le journal contient la phrase, l'appli sait
 * la comprendre, et pourtant la mesure n'existe pas : c'est le trou le moins
 * visible, parce que rien ne le signale.
 *
 * On repasse donc sur tous les messages de la personne. L'heure de repli n'est
 * pas « maintenant » mais l'INSTANT DU MESSAGE : « je viens de me lever »,
 * écrit il y a trois ans à 15:12, dit un lever à 15:12 ce jour-là, pas un lever
 * aujourd'hui. C'est toute la différence entre relire et réécrire.
 *
 * IDEMPOTENT, ET DANS LE BON SENS : on ne pose que ce qui manque. Une borne
 * déjà dite ce jour-là — par la personne, par le compagnon, par un passage
 * précédent — n'est jamais écrasée ; on ne va pas contredire ce qui a été
 * enregistré à chaud avec une relecture faite après coup. Un seul message par
 * jour et par genre suffit : le PREMIER dans le temps gagne, comme à l'époque.
 *
 * @returns {number} combien de bornes ont été retrouvées.
 */
export function relireLesBornesDites(userId = OWNER) {
  // `toutesMesures` ne rendrait rien ici : elle filtre sur `valeur IS NOT NULL`,
  // et une borne dite vit dans `texte` (« 15:12 »), pas dans `valeur`.
  const deja = new Set();
  for (const m of mesuresEntre('0001-01-01', '9999-12-31', userId))
    if (m.source === SOURCE_DIT) deja.add(`${m.date}|${m.cle}`);
  let poses = 0;
  // `tousMessagesUtilisateur` rend du plus récent au plus ancien : on remonte le
  // temps à l'endroit pour que le premier message d'une journée l'emporte.
  for (const msg of tousMessagesUtilisateur(userId).slice().reverse()) {
    const bornes = bornesDitesDans(msg.text);
    if (!bornes.length) continue;
    const quand = normaliserTs(msg.ts) ?? Date.parse(`${msg.date}T12:00:00`);
    const date = jourLocal(quand);
    if (!date) continue;
    for (const b of bornes) {
      const heure = b.heure ?? heureLocale(quand);
      if (!heure) continue;
      const cle = b.genre === 'lever' ? CLE_LEVER : CLE_COUCHER;
      if (deja.has(`${date}|${cle}`)) continue;
      poserMesure({ date, source: SOURCE_DIT, cle, texte: heure, userId });
      deja.add(`${date}|${cle}`);
      poses++;
    }
  }
  return poses;
}

/**
 * ET LES NOTES DITES, SUR TOUT LE JOURNAL.
 *
 * Même raison que pour les bornes : l'extracteur vient d'apparaître, et tout ce
 * qui a été écrit avant lui est resté lettre morte. « ressenti avant de
 * m'endormir 1/10 là » attendait depuis le 8 septembre.
 *
 * Idempotent par construction — `noterNoteDite` refuse un message qui porte
 * déjà un relevé — donc on peut la relancer sans empiler.
 *
 * @returns {number} combien de relevés ont été posés.
 */
export function relireLesNotesDites(userId = OWNER) {
  let poses = 0;
  for (const msg of tousMessagesUtilisateur(userId)) {
    if (noterNoteDite(msg.text, msg.id, msg.date, userId, normaliserTs(msg.ts) ?? undefined)) poses++;
  }
  return poses;
}

/**
 * RANGER TOUT LE JOURNAL. Rend ce qui a bougé, et sur combien de jours.
 * @returns {{jours: number, messages: number, sans_coupure: number,
 *            bornes_retrouvees: number, notes_retrouvees: number}}
 */
/*
 * LE NUMERO MONTE QUAND LES EXTRACTEURS APPRENNENT QUELQUE CHOSE.
 *
 * 1 : le passe du coucher (« je me suis couche »), « jme » pour « je me »,
 *     et minuit/midi ecrits en lettres.
 */
const VERSION_BORNES = 1;

/**
 * Relit tout le journal UNE FOIS quand les extracteurs ont appris une tournure.
 *
 * APRES LA REPONSE, ET PAS PENDANT. La relecture prend une demi-seconde sur
 * mille sept cents journees -- pas grand-chose, sauf que c'est `/api/state`
 * qui ouvre la page, et qu'une demi-seconde de plus devant un ecran vide est
 * exactement ce dont on se plaint. Le drapeau monte AVANT de lancer : deux
 * onglets ouverts en meme temps ne la lanceraient pas deux fois.
 */
export function relireSiLesOreillesOntChange(userId = OWNER) {
  try {
    if (Number(getSettings(userId)?.bornesLues ?? 0) >= VERSION_BORNES) return false;
    setSettings({ bornesLues: VERSION_BORNES }, userId);
    setImmediate(() => {
      try { rangerToutLeJournal(userId); }
      catch (e) { console.error('relecture des bornes :', e?.message ?? e); }
    });
    return true;
  } catch { return false; }
}


export function rangerToutLeJournal(userId = OWNER) {
  // Les notes dites d'abord : elles ne déplacent aucune journée, donc leur
  // ordre vis-à-vis du rangement n'a pas d'importance — mais les oublier ici
  // laisserait tout un journal sans elles jusqu'au prochain message écrit.
  const notes_retrouvees = relireLesNotesDites(userId);
  // D'ABORD RELIRE, ENSUITE RANGER. Une borne retrouvée dans un vieux message
  // est une coupure de plus, et donc une soirée de plus remise à sa place :
  // ranger avant de relire ferait le travail sur des bornes qu'on est justement
  // en train de retrouver.
  const bornesRetrouvees = relireLesBornesDites(userId);
  const { bornes, med } = bornesDuJournal(userId);
  const dates = joursEcrits(userId);
  let messages = 0, jours = 0, sansCoupure = 0;
  for (const d of dates) {
    const coupure = coupureDe(d, bornes, med);
    if (coupure == null) { sansCoupure++; continue; }
    const bouges = recalerLaNuit(d, userId, { bornes, med });
    if (bouges) { messages += bouges; jours++; }
  }
  if (messages || bornesRetrouvees) invalidate(userId);
  return { jours, messages, sans_coupure: sansCoupure,
           bornes_retrouvees: bornesRetrouvees, notes_retrouvees };
}

/* ==================================================================
   LES LIENS ENTRE LES MESURES ET LES NOTES, CALCULES UNE FOIS.
   ================================================================== */

const MEMO_LIENS = new Map();

/**
 * Le calcul croise toute la base de mesures contre tout le journal. On
 * feuillette vingt journées d'affilée dans « Moi », et le refaire à chaque clic
 * serait vingt fois le même travail pour vingt fois le même résultat.
 *
 * L'invalidation ne se fait pas au temps mais à la SIGNATURE des données : un
 * cache d'une minute rendrait un résultat périmé juste après un envoi, ce qui
 * est précisément le moment où quelqu'un regarde.
 */
export function liensDe(userId = OWNER) {
  const sig = signatureQS(userId);
  const vu = MEMO_LIENS.get(userId);
  if (vu?.sig === sig) return vu.out;
  const out = liens(toutesMesures(userId), allEntries(userId));
  MEMO_LIENS.set(userId, { sig, out });
  return out;
}

/**
 * LES MESURES D'UNE JOURNEE, SITUEES.
 *
 * « 5,4 » tout seul ne dit rien : ni si c'est beaucoup, ni si ça compte. On
 * ajoute donc deux choses, et seulement deux.
 *
 * D'abord le COTE : au-dessus ou en dessous de la médiane de la série. C'est ce
 * qui transforme un nombre en information sans demander à personne de retenir
 * ses propres normales.
 *
 * Ensuite le LIEN, quand il existe et qu'il a survécu à la correction. Une
 * mesure sans lien connu reste affichée : elle est arrivée, elle a le droit
 * d'être vue, et la cacher ferait croire qu'elle n'a pas été reçue.
 */
export function mesuresSituees(date, userId = OWNER, { avecLiens = true } = {}) {
  const jour = mesuresDuJour(date, userId);
  if (!jour.length) return [];
  const { liens: trouves } = avecLiens ? liensDe(userId) : { liens: [] };
  const toutes = toutesMesures(userId);

  const medianes = new Map();
  for (const m of toutes) {
    const k = `${m.source} ${m.cle}`;
    if (!medianes.has(k)) medianes.set(k, []);
    medianes.get(k).push(m.valeur);
  }
  for (const [k, v] of medianes) {
    v.sort((a, b) => a - b);
    medianes.set(k, v.length % 2 ? v[(v.length - 1) / 2]
      : (v[v.length / 2 - 1] + v[v.length / 2]) / 2);
  }

  return jour.map(m => {
    const k = `${m.source} ${m.cle}`;
    const med = medianes.get(k) ?? null;
    // Le lien du jour même passe devant celui du lendemain : sur la journée
    // qu'on est en train de lire, c'est celui qui parle d'elle.
    const pour = trouves.filter(l => l.source === m.source && l.cle === m.cle)
                        .sort((a, b) => a.decalage - b.decalage);
    return {
      ...m,
      /*
       * UN ROUAGE, OU UNE MESURE QU'ON VIENT LIRE ?
       *
       * Le meme partage qu'au panneau : `temps_par_contexte_s_*`,
       * `titres <app>:<page>`, `bascules`, `pauses_nombre` sont ce qui PRODUIT
       * la nuit et l'archetype, deja dits en une ligne juste en dessous. Sur un
       * vrai traqueur ils sont quarante, et la colonne du milieu de la journee
       * redevenait le mur qu'on venait d'enlever ailleurs.
       *
       * Ils ne disparaissent pas -- ils se replient. Ce qui se mesure sur un
       * CORPS reste ouvert : le sommeil, le poids, les pas, le coeur.
       */
      detail: estDetail(m.cle),
      mediane: med == null ? null : Math.round(med * 100) / 100,
      /*
       * TROIS ETATS. Avec deux, la valeur qui EST la médiane tombait du côté
       * « haut » et s'annonçait au-dessus d'elle-même. Sur une série impaire,
       * c'est exactement la journée du milieu — pas un cas de bord.
       */
      cote: med == null || m.valeur == null ? null
        : m.valeur === med ? 'pile' : m.valeur > med ? 'haut' : 'bas',
      lien: pour[0] ?? null
    };
  });
}

/**
 * LE POSTE DU JOUR, EN LEGER : lever, coucher, sommeil, temps d'ecran.
 *
 * De quoi tenir la colonne « ce qui a ete mesure » sans y deverser les quarante
 * cles du digest. Chaque borne porte SA SOURCE, dans l'ordre du plus sur au
 * moins sur -- ce que la personne a DIT, puis ce que la machine a MESURE, puis
 * une ESTIMATION lue sur la plage d'activite, puis rien du tout (inconnu). On ne
 * fait jamais passer une estimation pour une mesure.
 *
 * L'ecran est fendu en temps d'application et temps web, chacun avec ses trois
 * premiers, pour le survol.
 */
export function posteDuJour(date, userId = OWNER) {
  const dig = activiteDuJour(date, userId)?.digest ?? null;
  const jourM = mesuresDuJour(date, userId);
  const jourMdemain = mesuresDuJour(addDays(date, 1), userId);
  const ditLever = () => {
    const m = jourM.find(x => x.source === SOURCE_DIT && x.cle === CLE_LEVER);
    return m ? (m.texte ?? null) : null;
  };
  /*
   * LE COUCHER QUI FERME LE JOUR N'EST PAS CELUI DU MATIN MÊME.
   *
   * Un coucher DIT posé le jour D à une heure du MATIN (< MIDI) n'est pas la fin
   * de D : c'est la coupure qui OUVRE D — on s'est endormi ce matin-là après une
   * nuit blanche, et ce coucher ferme D-1. Le prendre pour le coucher de D
   * affichait « couché 09:45 » un jour où on venait de se lever à 17:30, et où
   * l'on ne s'était pas encore recouché. Le coucher qui ferme VRAIMENT D est :
   *   - un coucher DIT du SOIR de D (>= MIDI : « je vais me coucher » ce soir), ou
   *   - un coucher DIT du MATIN de D+1 (< MIDI : « je me couche » passé minuit).
   */
  const ditCoucherFermant = () => {
    const soir = jourM.find(x => x.source === SOURCE_DIT && x.cle === CLE_COUCHER
                              && (enMinutes(x.texte) ?? 0) >= MIDI);
    if (soir) return soir.texte ?? null;
    const apresMinuit = jourMdemain.find(x => x.source === SOURCE_DIT && x.cle === CLE_COUCHER
                              && (enMinutes(x.texte) ?? 1440) < MIDI);
    return apresMinuit ? (apresMinuit.texte ?? null) : null;
  };
  const poste = dig?.poste ?? {};
  const plage = dig?.plage ?? {};
  // LA NUIT LUE DANS LE CLAVIER (server/nuits.js) : plus juste que le poste
  // quand l'ordinateur reste allumé, et elle dit ce qui ne colle pas. Le rythme
  // de la personne (ses médianes sur quatre-vingt-dix jours) départage les
  // silences du jour — sans lui, une journée loin du poste passerait devant
  // une nuit plus courte.
  const rythme = rythmeUtilisateur(userId);
  /*
   * `nuitDite` ET PAS `nuitDuJour` : ce que la personne a ÉCRIT compte aussi.
   *
   * L'appel nu ne voit que les digests. La liste de l'onglet Année, elle,
   * appliquait déjà les bornes écrites — donc le 18 septembre, « jme suis
   * couché a minuit trente » donnait une nuit dans un écran et rien dans
   * l'autre. Deux juges, deux réponses, sur la même nuit.
   */
  const nuit = nuitDite(date, dig, activiteDuJour(addDays(date, -1), userId)?.digest ?? null,
                        userId, { rythme });
  // LE COUCHER MESURÉ QUI FERME LE JOUR EST DANS LE DIGEST DU LENDEMAIN.
  //
  // `poste.coucher` de D est la dernière extinction AVANT le réveil de D —
  // c'est-à-dire le coucher de la nuit qui a OUVERT D (soir de D-1), apparié à
  // `poste.reveil` pour donner `sommeil_h`. Le coucher qui FERME le jour vécu D
  // (soir de D) est la dernière extinction avant le réveil de D+1 : il vit donc
  // dans le digest de D+1. Le lever, lui, reste celui de D.
  const digDemain = activiteDuJour(addDays(date, 1), userId)?.digest ?? null;
  const posteFin = digDemain?.poste ?? {};
  /*
   * LA NUIT QUI FERME D, lue dans le clavier : le silence qui commence le soir
   * de D (ou après minuit) et se termine au réveil de D+1. Son `coucher` est
   * exactement l'heure où la journée vécue D s'est arrêtée — y compris quand
   * elle s'arrête à 3 h du matin.
   */
  /*
   * CELLE-CI RESTE NUE, ET C'EST VOULU. `nuitFin` ne sert pas à la durée
   * dormie mais au COUCHER qui ferme la journée — et les bornes écrites y sont
   * déjà appliquées plus bas, avec leur propre règle (un coucher du matin
   * ferme la VEILLE). Les faire entrer ici aussi les comptait deux fois et
   * changeait la source affichée.
   */
  const nuitFin = nuitDuJour(digDemain, dig, { rythme });
  /*
   * 23:59 N'EST PAS UNE HEURE DE COUCHER, C'EST UNE FIN DE JOURNÉE CIVILE.
   *
   * `plage.a` est la dernière touche relevée DANS le fichier du jour, et ce
   * fichier s'arrête à minuit. Quelqu'un encore debout à minuit y laisse donc
   * 23:59 — ce qui veut dire « la journée n'était pas finie », l'exact contraire
   * d'un coucher. Affiché tel quel, ça collait le coucher au bord du jour civil
   * pendant que le lever, lui, était à 15:34 : les deux bornes ne racontaient
   * plus la même journée vécue.
   */
  const auBordDeMinuit = h => (enMinutes(h) ?? 0) >= 23 * 60 + 55;
  /*
   * ET LE COUCHER NE PEUT PAS ÊTRE AVANT LA DERNIÈRE CHOSE ÉCRITE.
   *
   * Les messages sont déjà rangés sur les journées vécues : celui de 03:18
   * appartient à la journée ouverte à 15:34 la veille. Un coucher proposé à
   * 23:59 est donc réfuté par une phrase écrite trois heures plus tard — la
   * personne était manifestement debout. On mesure tout depuis le lever, dans
   * le sens du temps, pour que « 03:18 » compte comme APRÈS « 23:59 ».
   */
  const depuisLever = (h, lever) => {
    const a = enMinutes(lever), b = enMinutes(h);
    if (a == null || b == null) return null;
    return (((b - a) % 1440) + 1440) % 1440;
  };
  const dernierEcrit = () => {
    const m = messagesForDate(date, userId)
      // Comparaison de CHAÎNES ISO : elle est juste, l'ordre lexicographique
      // d'un ISO 8601 est son ordre chronologique — mais seulement à fuseau
      // constant. On trie sur l'instant, comme partout ailleurs.
      .filter(x => x.role === 'user' && x.text?.trim() && Number.isFinite(Date.parse(x.ts)))
      .sort((a, b) => Date.parse(a.ts) - Date.parse(b.ts)).at(-1);
    return m ? heureLocale(m.ts) : null;
  };
  /*
   * LE COUCHER PAR LE SILENCE, EN DERNIER RECOURS.
   *
   * Ni l'ordi éteint (le JSON), ni une phrase (« je vais me coucher ») : reste ce
   * que la nuit laisse toujours — l'arrêt d'écrire. On cherche, dans la fenêtre
   * soir de D → matin de D+1, le dernier message d'une salve suivi d'un silence
   * d'au moins ~6-7 h (le message suivant vient bien plus tard). Ce message-là
   * marque l'endormissement. Un jour encore en cours n'a pas ce silence : rien
   * n'est estimé tant qu'on n'a pas recommencé à écrire le lendemain.
   */
  const estimeCoucherParSilence = () => {
    const SEUIL = 6.5 * 3600 * 1000;
    /*
     * `ts` EST UNE CHAÎNE ISO, PAS UN NOMBRE — et c'est ce qui cassait tout.
     *
     * `messagesForDate` rend le `ts` tel qu'il est stocké : « 2026-09-07T03:18…».
     * Soustraire deux chaînes donne NaN, et `NaN < SEUIL` est FAUX : la garde
     * qui devait passer au message suivant tant que le silence est trop court
     * ne passait jamais. La fonction rendait donc le PREMIER message du soir de
     * D — c'est-à-dire, chez quelqu'un qui se lève l'après-midi, son lever
     * lui-même. « Couché 15:34, levé 15:34 » : réfuté deux lignes plus bas par
     * la phrase de 03:18, et le coucher disparaissait de l'écran.
     *
     * D'où l'absence de la lune à côté du soleil, tous les jours où Machi Tool
     * n'avait pas encore envoyé le trou du lendemain. Le tri souffrait du même
     * mal — un comparateur qui rend NaN ne trie rien.
     */
    const instant = m => Date.parse(m.ts);
    const users = [...messagesForDate(date, userId), ...messagesForDate(addDays(date, 1), userId)]
      .filter(m => m.role === 'user' && m.text?.trim() && Number.isFinite(instant(m)))
      .sort((a, b) => instant(a) - instant(b));
    /*
     * LE PLUS LONG SILENCE, PAS LE PREMIER ASSEZ LONG.
     *
     * En rendant le premier écart de plus de six heures et demie, on prenait
     * une soirée sans écrire pour un endormissement : « 18:37 puis plus rien
     * jusqu'à 03:18 » donnait couché 18:37, alors que la phrase de 03:18 prouve
     * qu'on était debout. La réfutation d'en dessous rattrapait le coup en
     * effaçant le coucher — le résultat juste, obtenu de la mauvaise façon :
     * l'écran n'affichait plus rien du tout là où la bonne réponse (03:18) était
     * dans les données.
     *
     * Le sommeil qui ferme la journée est le plus long silence de la fenêtre,
     * pas le premier qui dépasse un seuil. Le seuil ne sert plus qu'à dire
     * « c'est une nuit, pas une pause ». Quand le plus long silence est une
     * absence de l'après-midi, la réfutation écarte bien cette estimation —
     * mais elle n'efface PLUS la journée pour autant : depuis que les cinq
     * sources sont une liste et non un escalier de `return`, `plage.a` a
     * encore sa chance derrière, et sur un jour clos c'est elle qu'on voit.
     * Ce commentaire a dit le contraire pendant tout le temps où une source
     * réfutée emportait les suivantes avec elle — le défaut du 7 septembre.
     */
    let choisi = null, plusLong = SEUIL;
    for (let i = 0; i < users.length - 1; i++) {
      const creux = instant(users[i + 1]) - instant(users[i]);
      if (creux < plusLong) continue;
      const jourMsg = jourLocal(users[i].ts);
      const min = enMinutes(heureLocale(users[i].ts)) ?? 0;
      const soirD = jourMsg === date && min >= MIDI;
      const matinDemain = jourMsg === addDays(date, 1) && min < MIDI;
      if (soirD || matinDemain) { choisi = heureLocale(users[i].ts); plusLong = creux; }
    }
    return choisi;
  };
  /*
   * 00:00 N'EST PAS UN LEVER NON PLUS, C'EST LE BORD OÙ LE FICHIER S'OUVRE.
   *
   * Symétrique de 23:59 : chez quelqu'un encore debout à minuit, la première
   * touche du fichier du jour est 00:00 — la suite de la veille, pas un réveil.
   * Les vieux digests de Machi Tool en faisaient un `poste.reveil` sans
   * coucher, que l'écran affichait « levé 00:00 (mesure) » pendant que la vraie
   * nuit (05:26 → 16:15) n'était nulle part. Une mesure de lever a un coucher
   * devant elle, sinon ce n'est pas une nuit — et une estimation sur `plage.de`
   * ne vaut qu'au delà des cinq premières minutes du jour civil.
   */
  const auBordDeMinuitOuvrant = h => (enMinutes(h) ?? 0) <= 5;
  /*
   * ================================================================
   * UN LEVER EST PRÉCÉDÉ D'UN SILENCE. SINON CE N'EST PAS UN LEVER.
   *
   * Chez quelqu'un de nocturne encore debout à minuit, le fichier du jour
   * s'ouvre à 00:19 — et 00:19 est passé pour un lever, avec `poste.reveil`
   * comme avec `plage.de`. Sur une journée réelle : « levé 00:19, couché 16:27,
   * 3,7 h », là où la personne s'était couchée à 11:30 et levée à 18:00. Les
   * trois nombres étaient faux ensemble, et rien ne le disait.
   *
   * Le garde qui existait ne refusait que les cinq premières minutes du jour
   * civil — un seuil arbitraire, que dix-neuf minutes suffisent à franchir. La
   * règle juste ne parle pas d'heure : elle demande qu'il se soit passé quelque
   * chose AVANT, ou plutôt que rien ne se soit passé. Une dernière touche à
   * 23:59 et un « lever » à 00:19, c'est vingt minutes : personne n'a dormi, le
   * fichier civil a simplement changé de nom.
   *
   * Sans digest de la veille on ne sait pas, et on accepte : refuser
   * effacerait le lever de la première journée de tout le monde.
   * ================================================================
   */
  const digVeille = activiteDuJour(addDays(date, -1), userId)?.digest ?? null;
  const derniereActiviteAvant = min => {
    // Sur un axe où 0 = minuit qui ouvre `date` ; la veille est négative.
    const bouts = [];
    const av = enMinutes(digVeille?.plage?.a);
    if (av != null) bouts.push(av - 1440);
    for (const tr of digVeille?.trous ?? []) {
      const a = enMinutes(tr.a); if (a != null) bouts.push(a - 1440);
    }
    for (const tr of dig?.trous ?? []) {
      const a = enMinutes(tr.a); if (a != null) bouts.push(a);
    }
    const avant = bouts.filter(t => t < min);
    return avant.length ? Math.max(...avant) : null;
  };
  const apresUnSilence = h => {
    const t = enMinutes(h);
    if (t == null) return false;
    const derniere = derniereActiviteAvant(t);
    // Rien de connu avant : on ne sait pas, et on ne refuse pas.
    return derniere == null || t - derniere >= MIN_NUIT * 60;
  };
  const bornerLever = () => {
    const d = ditLever();
    if (d) return { heure: d, source: 'dit' };
    if (nuit?.lever && nuit.coucher) return { heure: nuit.lever, source: 'mesure' };
    if (paireEstUneNuit(poste) && apresUnSilence(poste.reveil)) {
      return { heure: poste.reveil, source: 'mesure' };
    }
    if (plage.de && !auBordDeMinuitOuvrant(plage.de) && apresUnSilence(plage.de)) {
      return { heure: plage.de, source: 'estime' };
    }
    return { heure: null, source: null };
  };
  /*
   * LE COUCHER, DANS L'ORDRE DEMANDÉ : d'abord le JSON (l'ordinateur éteint —
   * l'extinction mesurée), sinon la nuit lue au clavier, sinon ce qui est dit
   * dans la conversation (« je vais me coucher »), sinon l'estimation par le
   * silence. `plage.a` (la dernière activité relevée) reste le tout dernier filet.
   *
   * UNE LISTE, PAS UN ESCALIER DE `return` QUI REND LA PREMIÈRE RÉPONSE.
   *
   * La réfutation d'en dessous (« on ne se couche pas avant d'avoir écrit »)
   * arrivait APRÈS le choix : la première source qui répondait gagnait, et si
   * elle se faisait réfuter, le coucher tombait à null sans que personne n'aille
   * demander aux suivantes. Le 7 septembre : levé 19:00, la nuit lue au clavier
   * proposait 21:33 (Machi Tool n'avait envoyé du 8 que le début de la nuit
   * blanche, sans le trou du matin), réfuté par la phrase de 07:47 — et
   * l'estimation par le silence, qui donnait justement 07:47, n'était jamais
   * consultée. « ☀ 19:00 » tout seul, sans lune, alors que la bonne heure était
   * dans les données. On garde donc TOUS les candidats et la réfutation choisit
   * parmi eux, au lieu d'effacer dès le premier.
   *
   * Chacun est une fonction, pas une valeur : `estimeCoucherParSilence` relit
   * deux journées de messages, et on ne la paie que si les candidats d'avant
   * n'ont rien donné ou se sont fait réfuter.
   */
  const candidatsCoucher = [
    // La paire du lendemain passe par le même juge : « couché 16:27, réveil
    // 18:00 » n'est pas une nuit, et n'était donc pas un coucher.
    () => paireEstUneNuit(posteFin) ? { heure: posteFin.coucher, source: 'mesure' } : null,
    // Le silence du clavier qui ferme D : il traverse minuit sans se faire
    // couper, là où `plage.a` s'arrête au bord du fichier du jour.
    () => nuitFin?.coucher ? { heure: nuitFin.coucher, source: 'mesure' } : null,
    () => { const dit = ditCoucherFermant(); return dit ? { heure: dit, source: 'dit' } : null; },
    () => { const est = estimeCoucherParSilence(); return est ? { heure: est, source: 'estime' } : null; },
    // `plage.a` est la dernière touche RELEVÉE, pas la dernière de la journée :
    // sur une journée en cours, c'est « maintenant » — le digest arrivé à 19:47
    // affichait « couché 19:47 » à quelqu'un qui n'a pas quitté sa chaise. Elle
    // ne vaut estimation que sur une journée close.
    () => (plage.a && !auBordDeMinuit(plage.a) && date < today()) ? { heure: plage.a, source: 'estime' } : null
  ];
  const tp = dig?.temps_par_contexte_s ?? {};
  let appS = 0, webS = 0; const apps = [], webs = [];
  for (const [k, v] of Object.entries(tp)) {
    if (typeof v !== 'number' || v <= 0) continue;
    if (k.startsWith('web:')) { webS += v; webs.push([k.slice(4), v]); }
    else { appS += v; apps.push([k, v]); }
  }
  /*
   * LE NOM DE L'ONGLET D'ABORD, LE SITE ENSUITE.
   *
   * La légende de l'écran disait « youtube · 34 % », « autre · 9 % » — c'est-à-
   * dire l'endroit, jamais la page. Or personne ne se demande combien de temps
   * il a passé « sur youtube » : la question est ce qu'il y regardait, et Machi
   * Tool envoie déjà les titres d'onglets par catégorie quand l'option est
   * cochée. Ils étaient là, au fond du digest brut, derrière deux replis.
   *
   * Le site NE DISPARAÎT PAS : il reste sous le titre, parce que c'est lui qui
   * a servi à compter et qu'un titre seul ne dit pas d'où il vient. Et quand
   * les titres ne sont pas collectés, la ligne reste le site seul — on ne fait
   * pas semblant d'avoir une donnée qu'on n'a pas.
   */
  const parCat = dig?.titres ?? {};
  const titresDe = cle => Object.entries(parCat[cle] ?? {})
    .filter(([, sec]) => typeof sec === 'number' && sec > 0)
    .sort((a, b) => b[1] - a[1])
    .map(([t, sec]) => ({ titre: String(t).slice(0, 120), min: Math.round(sec / 60) }))
    .filter(x => x.min >= 1)
    .slice(0, 10);
  const top = (arr, prefixe = '') => arr.sort((a, b) => b[1] - a[1]).slice(0, 5)
    .map(([nom, s]) => {
      const titres = titresDe(prefixe + nom);
      return { nom, min: Math.round(s / 60), ...(titres.length ? { titres } : {}) };
    });
  /*
   * LES THÉMATIQUES : DE QUOI PARLAIT CE QU'ON REGARDAIT.
   *
   * « 249 min web » ne dit rien — trois heures de documentaires et trois heures
   * de doomscroll font le même chiffre, et le site ne recevait que celui-là.
   * Machi Tool classe désormais chaque instant par SUJET, sur le titre de
   * l'onglet, EN LOCAL : seul le mot arrive ici, jamais le titre.
   *
   * Le total des thèmes ne vaut PAS le total de l'écran, et c'est voulu : un
   * instant que rien ne classe ne compte nulle part plutôt que d'être rangé de
   * force. L'écran doit donc le dire, pas les faire coïncider.
   */
  /*
   * DE QUOI PARLE CE QU'ON CONSULTE SUR INTERNET — et rien d'autre.
   *
   * On montrait `temps_par_theme_s`, qui mêle les applications : une heure de
   * « création » passée DANS Blender y voisinait avec une heure passée à
   * regarder un tuto de Blender. L'une est du travail, l'autre de la
   * consultation, et les additionner rendait la question sans réponse. C'est
   * `temps_par_theme_web_s` qu'on lit maintenant — le navigateur seul.
   *
   * ET LES TITRES DERRIÈRE, quand Machi Tool les garde : un chiffre qui annonce
   * « 40 min de guerre » sans pouvoir montrer sur quoi il se fonde est une
   * autorité qu'on ne peut pas contredire, et une table de mots-clés se trompe
   * forcément quelque part. Pouvoir ouvrir la liste et dire « ça, ce n'était pas
   * de la guerre » est la seule chose qui rend la mesure honnête.
   */
  /*
   * ET LES SOUS-CATÉGORIES, sous leur thème.
   *
   * « 40 min de guerre » est déjà mieux que « 249 min web ». Mais la guerre
   * suivie sur des cartes et une nuit de bodycams ne sont pas la même soirée,
   * et le thème les compte pareil. Machi Tool fait une seconde passe, en local,
   * sur le titre de l'onglet.
   *
   * Leur total est INFÉRIEUR à celui du thème, toujours : ce qu'aucune
   * sous-catégorie ne reconnaît reste dans son thème, compté une seule fois.
   * L'écran doit donc les montrer comme une précision sur une part, jamais
   * comme une découpe complète — sinon la barre mentirait par construction.
   */
  /*
   * ET QUAND LE TITRE NE DIT PAS DE QUOI IL PARLE : OÙ C'ÉTAIT.
   *
   * « 95 % que rien ne classe », disait la barre. En relisant les onglets
   * derrière ce chiffre, ce ne sont pas des mots-clés qui manquaient : la
   * moitié n'avaient aucun sujet à trouver. « youtube », « x », « google »,
   * « reddit - the heart of the internet » sont des pages d'accueil. On sait
   * OÙ c'était, on ne sait pas de quoi ça parlait.
   *
   * UN CHAMP À PART, ET C'EST TOUT L'INTÉRÊT. Rangé parmi les sujets, « video »
   * se lirait « on sait ce que tu regardais » alors qu'on sait seulement sur
   * quel site tu étais — et ferait exactement ce pour quoi « video » et
   * « social » avaient été retirés des thèmes : rafler ce que les familles
   * précises n'avaient pas pris. Machi Tool ne le remplit d'ailleurs que
   * lorsque aucun sujet n'a répondu ; les deux ne se recouvrent jamais.
   *
   * L'écran doit donc le montrer comme une PRÉCISION SUR CE QU'ON IGNORE, pas
   * comme un sujet de plus.
   */
  /*
   * ET SUR QUEL TOTAL CES MINUTES SE COMPTENT, dit plutôt que deviné.
   *
   * `temps_par_theme_web_s` est le NAVIGATEUR SEUL, par décision — une heure
   * passée DANS Blender et une heure de tuto Blender ne sont pas la même
   * heure. Le repli sur `temps_par_theme_s`, lui, mêle les applications : il
   * ne sert qu'aux journées d'avant ce champ, et il ne se compte pas sur le
   * même total. Sans le dire, l'écran divisait les deux par l'écran entier.
   */
  const thWeb = dig?.temps_par_theme_web_s;
  const th = thWeb ?? dig?.temps_par_theme_s ?? {};
  const parTitre = dig?.titres_par_theme ?? {};
  const parSous = dig?.temps_par_sous_theme_web_s ?? {};
  const minutes = src => Object.entries(src ?? {})
    .filter(([, v]) => typeof v === 'number' && v > 0)
    .sort((a, b) => b[1] - a[1])
    .map(([nom, s]) => ({ nom, min: Math.round(s / 60) }))
    .filter(x => x.min >= 1);
  const lieux = minutes(dig?.temps_par_lieu_web_s);
  /*
   * ET LE DERNIER PALIER : LE SITE, ET RIEN DE PLUS.
   *
   * « irontide », « e621 », « the registry of trades » n'ont pas de type —
   * mais ils ont un NOM, et c'est Machi Tool qui l'a trouvé. Les compter
   * « rien ne classe » jetait 17 % d'une vraie journée qu'on pouvait citer :
   * un nom trouvé puis jeté est pire qu'un nom qu'on n'a pas.
   *
   * À PART DES LIEUX, ET PAS PAR PRUDENCE. « forum » est une catégorie,
   * « irontide » est un nom propre ; les mettre dans la même liste ferait
   * croire à une taxonomie où il y aurait « irontide ». Machi Tool en écarte
   * déjà « autre », qui est le mot qu'il écrit quand il n'a PAS trouvé de nom.
   */
  /*
   * ET POUR LES JOURNÉES D'AVANT : LE SITE, DÉDUIT DE CE QU'ON A DÉJÀ.
   *
   * `temps_par_site_seul_s` n'existe que depuis que Machi Tool sait le
   * calculer. Toutes les journées d'avant l'affichaient « n % qui n'a même pas
   * de nom » — et c'était FAUX : leurs noms sont dans la barre juste au-dessus,
   * puisque le digest porte ses titres rangés par site.
   *
   * On les déduit donc sans aucune table et sans rien redemander : `titres`
   * donne, par site, les secondes de chaque page ; `titres_par_theme` donne
   * celles qu'un sujet a déjà prises. La soustraction est ce qu'aucun sujet
   * n'a su nommer, et on sait sur quel site c'était.
   *
   * CE QU'ON NE DÉDUIT PAS : le TYPE du lieu. « vidéo », « forum » viennent
   * d'une table qui vit dans Machi Tool, et la recopier ici en ferait deux qui
   * divergent au premier mot ajouté. Une journée relue rend donc des NOMS, pas
   * des catégories — ce qui est moins, et vrai.
   *
   * `titres_par_theme` est plafonné à dix titres par sujet : la soustraction
   * peut donc rendre un peu TROP. Elle est bornée par site, et la somme reste
   * sous le temps de navigateur — vérifié sur une journée réelle : 174 min
   * déduites + 34 de sujets = 208, pour 214 de navigateur.
   */
  const SITE_SANS_NOM = new Set(['autre', 'sans titre', 'inconnu', '']);
  const sitesDeduits = () => {
    const titres = dig?.titres;
    if (!titres || typeof titres !== 'object') return [];
    const prisParUnSujet = new Map();
    for (const d of Object.values(dig?.titres_par_theme ?? {})) {
      for (const [t, sec] of Object.entries(d ?? {})) {
        if (typeof sec === 'number' && sec > 0) prisParUnSujet.set(t, (prisParUnSujet.get(t) ?? 0) + sec);
      }
    }
    const par = {};
    for (const [cat, d] of Object.entries(titres)) {
      if (!String(cat).startsWith('web:')) continue;
      const site = String(cat).slice(4);
      if (SITE_SANS_NOM.has(site)) continue;
      let reste = 0;
      for (const [t, sec] of Object.entries(d ?? {})) {
        if (typeof sec !== 'number' || sec <= 0) continue;
        reste += Math.max(0, sec - Math.min(sec, prisParUnSujet.get(t) ?? 0));
      }
      if (reste > 0) par[site] = reste;
    }
    return minutes(par);
  };
  /*
   * QUAND DÉDUIRE : QUAND CE QUI EST DÉJÀ LÀ NE COUVRE PAS CE QU'ON SAIT.
   *
   * « A-t-elle le champ ? » ne suffit pas. Une journée dont Machi Tool s'est
   * mis à jour à 18 h porte un `temps_par_lieu_web_s` VRAI mais partiel — 30
   * minutes là où ses propres titres en nomment 174 — et la traiter comme
   * classée la laissait à 15 %.
   *
   * On compare donc les deux. La déduction rend un peu TROP (dix titres par
   * sujet au plafond, donc des minutes déjà prises qu'on recompte), d'où la
   * marge : tant que la mesure couvre 80 % de ce que la déduction trouve, elle
   * est bonne et on n'y touche pas. En dessous, elle est en retard, et on
   * montre la déduction À SA PLACE — jamais en plus, sinon les deux
   * s'additionneraient et la journée durerait plus longtemps qu'elle n'a duré.
   *
   * CE QU'ON PERD EN DÉDUISANT : le type. « vidéo · 24 min » cède la place à
   * « youtube · 96 min ». Moins précis sur ces 24 minutes-là, et vrai sur les
   * 96 — c'est le bon échange, et l'écran dit « relu après coup ».
   */
  const themes = Object.entries(th)
    .filter(([, v]) => typeof v === 'number' && v > 0)
    .sort((a, b) => b[1] - a[1])
    .map(([nom, s]) => {
      const sous = Object.entries(parSous[nom] ?? {})
        .filter(([, v]) => typeof v === 'number' && v > 0)
        .sort((a, b) => b[1] - a[1])
        .map(([n, sec]) => ({ nom: n, min: Math.round(sec / 60) }))
        .filter(x => x.min >= 1);
      return {
        nom, min: Math.round(s / 60),
        ...(sous.length ? { sous } : {}),
        titres: Object.entries(parTitre[nom] ?? {})
          .sort((a, b) => b[1] - a[1])
          .map(([t, sec]) => ({ titre: String(t).slice(0, 120), min: Math.round(sec / 60) }))
          .filter(x => x.min >= 1)
      };
    })
    .filter(x => x.min > 0);

  /* Le bloc ci-dessous lit `themes` : il vient donc APRÈS lui, et pas à côté
     des autres champs de l'écran. Placé plus haut, il levait dans la zone
     morte de la déclaration — `posteDuJour` tombait, et la journée entière
     revenait vide sans que rien ne le dise. */
  const somme = xs => xs.reduce((n, x) => n + x.min, 0);
  const mesures = minutes(dig?.temps_par_site_seul_s);
  /*
   * ET UN PLAFOND DUR, PARCE QUE LA DÉDUCTION REND TROP.
   *
   * `titres_par_theme` garde les DIX plus longs titres par sujet, au-dessus de
   * trente secondes : ce qu'un sujet a réellement pris est donc sous-compté, et
   * la soustraction recompte ces minutes-là. Mesuré : une journée rendait
   * 112 % — 240 minutes nommées sur 214 de navigateur. Une barre qui dépasse
   * la journée est pire que la barre vide qu'on remplace.
   *
   * On remplit donc jusqu'au temps qui RESTE vraiment, du plus gros site au
   * plus petit, et on tronque le dernier. Ce qui dépasse ne s'affiche pas :
   * mieux vaut montrer les trois gros sites et s'arrêter que montrer les dix
   * et mentir sur le total.
   */
  const borner = (xs, plafond) => {
    const out = [];
    let reste = plafond;
    for (const x of xs) {
      if (reste <= 0) break;
      out.push(x.min <= reste ? x : { ...x, min: reste });
      reste -= Math.min(x.min, reste);
    }
    return out;
  };
  const webMin = Math.round(webS / 60);
  const deduits = borner(sitesDeduits(), Math.max(0, webMin - somme(themes)));
  const couvre = somme(lieux) + somme(mesures);
  const enRetard = somme(deduits) > 0 && couvre < 0.8 * somme(deduits);
  const sites = enRetard ? deduits : mesures;
  const ecran = (appS || webS) ? {
    app_min: Math.round(appS / 60), web_min: Math.round(webS / 60),
    top_app: top(apps), top_web: top(webs, 'web:'),
    themes: themes.length ? themes : null,
    // « web » ou « ecran » : le total auquel les minutes ci-dessus se
    // rapportent. Les lieux, eux, sont toujours le navigateur.
    themes_sur: themes.length ? (thWeb ? 'web' : 'ecran') : null,
    lieux: enRetard ? null : (lieux.length ? lieux : null),
    sites: sites.length ? sites : null,
    // L'écran doit pouvoir dire « relu », parce qu'une journée relue rend des
    // noms de sites et pas des catégories : ce n'est pas la même promesse.
    sites_deduits: enRetard ? true : null
  } : null;
  const lever = bornerLever();
  /*
   * LE COUCHER FERME LA JOURNÉE QUE LE LEVER A OUVERTE — ou il n'est pas là.
   *
   * Une journée en cours n'a pas encore de coucher (le dernier candidat refuse
   * `plage.a` tant que le jour n'est pas clos), et c'est une réponse : « — »
   * se lit tout de suite, « couché 23:59 » se croit. Reste le cas où un coucher
   * proposé est réfuté par une phrase écrite plus tard : ça écarte CE candidat,
   * pas la journée — le suivant a droit à sa chance. Quand aucun ne survit, on
   * rend null, et c'est la bonne réponse.
   */
  let ecrit;   // lu au plus une fois : `dernierEcrit` relit les messages du jour,
               // et une journée où aucun candidat ne se présente n'a rien à réfuter.
  const refute = h => {
    if (ecrit === undefined) ecrit = lever.heure ? depuisLever(dernierEcrit(), lever.heure) : null;
    const fin = depuisLever(h, lever.heure);
    return ecrit != null && fin != null && fin < ecrit;
  };
  let coucher = { heure: null, source: null };
  for (const proposer of candidatsCoucher) {
    const c = proposer();
    if (c?.heure && !refute(c.heure)) { coucher = c; break; }
  }
  /*
   * LA DURÉE VIENT DE LA NUIT RETENUE, ET DE NULLE PART AILLEURS.
   *
   * Elle se rabattait sur `poste.sommeil_h` quand aucune nuit n'était dérivée —
   * c'est-à-dire précisément quand `nuitDuJour` venait de JUGER cette paire
   * inutilisable. Le chiffre revenait alors par la fenêtre : « 3,7 h » sous un
   * lever vide, sur une journée où la personne avait dormi six heures et demie.
   * Un seul juge, une seule réponse.
   */
  const sommeil_h = nuit?.sommeil_h ?? null;
  if (!lever.heure && !coucher.heure && sommeil_h == null && !ecran) return null;
  // `dormi_de` : l'heure de coucher de la nuit QU'ON A DORMIE (celle qui va avec
  // `sommeil_h` et le réveil), lue telle quelle dans le digest. C'est ce qu'on
  // montre en « couché » sur la vue minimaliste — le sommeil comme un épisode
  // (couché -> levé -> durée), pas le coucher qui fermera CE soir.
  /*
   * SUR QUEL JOUR TOMBE CHAQUE BORNE — parce que « levé 15:51, couché 10:33 »
   * se lit comme une absurdité tant qu'on ne dit pas que le 10:33 est celui du
   * LENDEMAIN.
   *
   * Chez quelqu'un qui vit la nuit, les deux bouts d'une même journée vécue
   * tombent presque toujours sur deux dates civiles différentes. L'écran
   * affichait deux heures nues, et il fallait refaire le raisonnement de tête à
   * chaque fois — y compris pour savoir si le site s'était trompé.
   *
   * LE CALCUL SE FAIT ICI, ET PAS DANS LA PAGE. La règle « a-t-on passé
   * minuit » est déjà écrite dans ce fichier, à deux endroits (`depuisLever` et
   * `ditCoucherFermant`) ; la réécrire dans le client ferait un troisième juge,
   * et le jour où les trois ne diraient plus la même chose, c'est l'écran qui
   * aurait tort sans qu'on sache pourquoi.
   *
   * Le lever OUVRE la journée : il est sur `date`, par définition. Le coucher
   * la FERME : il est sur `date` s'il vient après le lever dans la journée
   * vécue, sur le lendemain s'il a fallu passer minuit pour l'atteindre. Sans
   * lever connu, on retombe sur la convention de `ditCoucherFermant` : avant
   * midi, c'est le lendemain.
   */
  const jourDeLaBorne = (h, apres) => {
    const b = enMinutes(h);
    if (b == null) return null;
    const a = enMinutes(apres);
    if (a == null) return b < MIDI ? addDays(date, 1) : date;
    return b < a ? addDays(date, 1) : date;
  };
  if (lever.heure) lever.jour = date;
  if (coucher.heure) coucher.jour = jourDeLaBorne(coucher.heure, lever.heure);
  /*
   * `dormi_de` est l'autre sens : c'est le coucher qui a OUVERT la nuit
   * terminée par ce lever, donc il est DERRIÈRE lui. Même matin que le lever
   * s'il est plus tôt dans la journée (endormi à 06:48, levé à 15:51), la
   * veille sinon (endormi à 23:59, levé le lendemain à 15:51).
   */
  const dormi_de = nuit?.coucher ?? null;
  const dormi_de_jour = dormi_de && enMinutes(dormi_de) != null && enMinutes(lever.heure) != null
    ? (enMinutes(dormi_de) < enMinutes(lever.heure) ? date : addDays(date, -1))
    : null;
  /*
   * ET CE QUE ÇA VAUT POUR ELLE. « 10,2 h » ne dit rien tout seul : long pour
   * quelqu'un, ordinaire pour un autre. On rend donc SA médiane à côté, et de
   * quel côté cette nuit tombe — la même convention qu'ailleurs pour les
   * mesures. On ne qualifie pas : ni « trop », ni « pas assez ». On montre le
   * chiffre, on montre son habitude, et la lecture lui appartient.
   */
  const habituel = sommeil_h == null ? null : sommeilHabituel(userId);
  const sommeil_mediane = habituel?.mediane ?? null;
  const sommeil_nuits = habituel?.nuits ?? null;
  const sommeil_cote = sommeil_mediane == null || sommeil_h == null ? null
    : Math.abs(sommeil_h - sommeil_mediane) < 0.5 ? 'pile'
    : sommeil_h > sommeil_mediane ? 'haut' : 'bas';
  return { lever, coucher, sommeil_h, sommeil_mediane, sommeil_nuits, sommeil_cote,
           // Même raison que `sommeil_h` : le coucher de la nuit DORMIE vient de
           // la nuit retenue. Le reprendre au poste ressusciterait la paire que
           // `nuitDuJour` vient d'écarter.
           dormi_de, dormi_de_jour, nuit_souci: nuit?.souci ?? null, ecran };
}

/* Découpe un texte en phrases, pour situer une occurrence à l'endroit précis
   où elle a été écrite plutôt que dans six cents mots. */
const enPhrases = t => String(t).split(/(?<=[.!?…])\s+|\n+/).map(p => p.trim()).filter(Boolean);
/* Sans accent ni casse : « fatigue » trouve « fatigué ». Même aplatissement des
   deux côtés, pour ne jamais rater un mot à cause d'un accent. */
const normCherche = s => String(s ?? '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
const MAX_RESULTATS = 500;

/**
 * TOUTES LES INSTANCES D'UN MOT OU D'UNE PHRASE, PAR JOUR ET PAR HEURE.
 *
 * On rend la phrase qui porte le terme (pas le message entier), avec le jour et
 * l'horodatage — de quoi répondre à « quand ai-je parlé de ça, et combien de
 * fois ». Groupé par journée, la plus récente d'abord ; dans chaque journée,
 * dans l'ordre où c'est arrivé. Plafonné, parce qu'un terme courant sortirait
 * la moitié du journal et la recherche n'est plus une recherche.
 */
export function chercher(terme, userId = OWNER) {
  const brut = String(terme ?? '').trim();
  const q = normCherche(brut).replace(/\s+/g, ' ').trim();
  if (q.length < 2) return { q: brut, total: 0, jours: [], court: true };

  const parJour = new Map();
  let total = 0, tronque = false;
  for (const r of tousMessagesUtilisateur(userId)) {
    for (const p of enPhrases(r.text)) {
      if (!normCherche(p).includes(q)) continue;
      if (total >= MAX_RESULTATS) { tronque = true; break; }
      const e = parJour.get(r.date) ?? [];
      e.push({ id: r.id, ts: r.ts, extrait: p.slice(0, 400), rangee: !!r.rangee });
      parJour.set(r.date, e);
      total++;
    }
    if (tronque) break;
  }
  const jours = [...parJour.entries()]
    .sort((a, b) => (a[0] < b[0] ? 1 : -1))
    .map(([date, hits]) => ({ date, hits: hits.sort((x, y) => (x.ts < y.ts ? -1 : 1)) }));
  return { q: brut, total, jours, tronque };
}

/**
 * SPEC 4.1 - Le plancher.
 * Sous le seuil, AUCUNE statistique n'est calculee ni renvoyee. Uniquement les
 * entrees passees, brutes. La regle est appliquee ici, pas dans l'interface :
 * un chiffre rassurant a ce moment-la est vecu comme une invalidation, et une
 * regle qui ne vit que dans le front finit toujours par etre contournee.
 */
export function floorState(note, reference, s) {
  if (note === null || note === undefined) return { floored: false };
  const threshold = s.floorMode === 'relative' && reference !== null
    ? reference - 3
    : s.floor;
  return { floored: note <= threshold, threshold, mode: s.floorMode };
}

const MIN_COMPARABLE = 5;   // SPEC 4.4 - aveu d'ignorance

/* =====================  handlers  ===================== */

/**
 * Les journees d'un noeud, decorees de leur ecart.
 *
 * La lecture stocke des DATES, pas des ecarts : un ecart se calcule contre une
 * reference glissante, et fige dans le JSON il vaudrait ce qu'il valait le jour
 * de la lecture. Deux mois plus tard la carte afficherait une meteo perimee
 * sans que rien ne le signale. On decore donc au moment de lire.
 *
 * L'ecart, et pas la note : la carte du Miroir dit des ECARTS partout ailleurs,
 * et deux echelles differentes dans la meme page se lisent l'une pour l'autre.
 */
/*
 * COMBIEN DE JOURNEES D'UN NOEUD ON RENVOIE EN TOUTES LETTRES.
 *
 * Un noeud porte jusqu'a cent vingt dates. Les rendre toutes avec le texte de
 * la journee ferait passer la lecture de quelques dizaines de kilo-octets a
 * plusieurs centaines, pour un panneau qui en montre six. Les plus RECENTES,
 * parce que c'est celles-la qu'on reconnait -- et parce qu'une chose qui
 * revient encore compte plus qu'une chose qui revenait.
 */
const EXTRAITS_PAR_NOEUD = 6;
const EXTRAIT_CAR = 110;

/** Le texte de chaque journee ecrite, par date. Bati a la demande, pas mis en cache :
    il ne sert qu'aux deux routes de la lecture, et il vit le temps d'une reponse. */
function textesParJour(userId) {
  const m = new Map();
  for (const r of series(userId).rows) if (r.text?.trim()) m.set(r.date, r.text);
  return m;
}

function decorerCarte(lecture, byDate, parJour = new Map()) {
  const c = lecture?.carte;
  if (!c?.noeuds?.length) return lecture;
  return {
    ...lecture,
    carte: {
      ...c,
      /*
       * LE SENS DES LIENS, COMPTÉ. Le modèle déclare « précède » ; les
       * journées des deux nœuds permettent de le vérifier -- ceci un jour,
       * cela le lendemain, contre le reste. La toile ne pose une flèche que
       * là où le compte tient (voir sens.js) ; ailleurs le trait reste nu et
       * le verbe reste au survol.
       */
      liens: sensDesLiens(c, new Set(parJour.keys())),
      noeuds: c.noeuds.map(n => {
        const jours = (n.jours ?? []).map(d => {
          const j = byDate.get(d);
          return { d, e: j?.ecart ?? null };
        });
        /*
         * LES OCCURRENCES, EN TOUTES LETTRES.
         *
         * Un noeud avait ses dates et rien d'autre : quarante points sur une
         * couronne, et pour savoir ce qu'il y avait dedans il fallait ouvrir
         * une journee, puis une autre. Un theme, lui, montre ses preuves
         * datees avec la phrase. Le noeud n'avait pas de raison d'en montrer
         * moins -- c'est la meme question : « pourquoi cette chose est-elle
         * la ? »
         *
         * On ne garde que les journees qui portent du TEXTE : une date sans
         * rien a lire donne une ligne vide, et une ligne vide dans une liste
         * de preuves ressemble a une preuve qui manque.
         */
        const extraits = [...(n.jours ?? [])].reverse()
          .map(d => ({ date: d, texte: (parJour.get(d) ?? '').trim() }))
          .filter(x => x.texte)
          .slice(0, EXTRAITS_PAR_NOEUD)
          .map(x => ({
            date: x.date,
            extrait: x.texte.length > EXTRAIT_CAR
              ? x.texte.slice(0, EXTRAIT_CAR).trimEnd() + '…' : x.texte
          }));
        return { ...n, jours, extraits };
      })
    }
  };
}

/**
 * De quoi parle un texte : ses termes saillants, et le theme qui les domine.
 *
 * `saillant` est le meme seuil que celui du reste de l'application : ce sont
 * les mots qui nomment un etat ou un mecanisme, pas ceux qui nomment une
 * circonstance. « anxieux » pese, « ensuite » non.
 */
function quoiDedans(texte, max = 4) {
  const t = tokenize(String(texte ?? ''));
  const compte = new Map();
  for (const m of t) {
    if (!saillant(m)) continue;
    compte.set(m, (compte.get(m) ?? 0) + 1);
  }
  const termes = [...compte.entries()]
    // Le poids d'abord, la frequence ensuite : un mot lourd vu une fois dit
    // plus qu'un mot tiede vu trois fois.
    .sort((a, b) => (poidsMot(b[0]) - poidsMot(a[0])) || (b[1] - a[1]))
    .slice(0, max)
    .map(([m]) => m);
  return { termes, theme: termes.length ? themeDe(termes.join(' ')) : 'jalon' };
}

/**
 * Les sept derniers jours sans note, aujourd'hui exclu (il a sa propre carte).
 * Du plus recent au plus ancien : on rattrape en remontant.
 */
function aNoter(rows, aujourdhui) {
  // `rows`, pas la serie : la serie porte les notes et les ecarts, pas le
  // TEXTE -- et c'est le texte qui dit lesquels de ces jours valent d'etre
  // rattrapes en premier.
  const par = new Map(rows.map(r => [r.date, r]));
  const out = [];
  for (let k = 1; k <= 7; k++) {
    const d = addDays(aujourdhui, -k);
    const j = par.get(d);
    if (j?.note === null || j?.note === undefined) {
      out.push({ date: d, ecrit: !!j?.text?.trim() });
    }
  }
  return out;
}

/**
 * TOUT CE QUE LE MODELE VOIT QUAND IL RELIT LE JOURNAL.
 *
 * Extrait de la route pour une raison precise : la LECTURE PRECEDENTE en fait
 * partie, et c'est le genre de branchement qui tombe en panne sans bruit. Sans
 * elle, chaque relecture repart de zero -- les memes journees, relues a froid,
 * ressortent sous d'autres noms et dans d'autres groupes. Vu de l'ecran, ce
 * n'est pas une lecture plus fine : c'est toute la carte qui se reorganise
 * parce qu'on a ecrit trois soirs de plus, et plus rien de ce qu'on avait
 * compris ne s'y retrouve.
 *
 * Rien ici ne peut se verifier depuis la route, qui s'arrete au modele. En
 * appelant CETTE fonction, un test lit le corpus lui-meme et voit si la lecture
 * d'avant y est.
 */
/**
 * UNE LECTURE À REFAIRE EN ENTIER.
 *
 * Elle existe (sinon c'est une première lecture, pas une refonte) et elle a été
 * faite par une version antérieure de la façon de lire. Ce n'est pas « en
 * retard » : ce qu'elle rend n'a plus la forme qu'on attend, et la relecture
 * qui la remplace se fait sur TOUT le journal, pas sur l'échantillon.
 */
export function lectureARefondre(userId) {
  const l = getLecture(userId);
  return !!l?.contenu && (Number(l.contenu.version) || 1) < VERSION_LECTURE;
}

/**
 * OÙ EN EST CHAQUE MOTIF, VIS-À-VIS DE LA CARTE.
 *
 * Une seule source pour les deux routes qui en ont besoin : celle qui rend la
 * lecture (pour y poser les nœuds promus) et celle qui rend la liste des
 * motifs (pour y montrer les propositions). Deux calculs séparés finiraient par
 * diverger, et la divergence se lirait comme un nœud proposé d'un côté et
 * absent de l'autre — ce que personne ne saurait expliquer.
 */
export function etatDesMotifs(userId, carte = null) {
  const c = carte ?? getLecture(userId)?.contenu?.carte ?? null;
  const ecrites = series(userId).rows.filter(r => r.text && r.text.trim()).map(r => r.date);
  return etatsMotifs(allMotifs(userId), motifSeries(userId), c, ecrites);
}

export function corpusDuJournal(userId, rows = series(userId).rows,
                                carnet = series(userId).carnet, { complet = false } = {}) {
  const avant = getLecture(userId);
  return corpusPour({
    rows, events: allEvents(userId), carnet, complet,
    motifs: allMotifs(userId), objectifs: allObjectifs(userId),
    amplitudes: amplitudes(userId),
    // Sa légende (0, 2, 5, 8…) : sans elle le modèle lit une échelle générique,
    // et un 0 se fond dans les « ≤3 ». Envoyée seulement depuis que le nom
    // d'une piste lourde exige huit journées et deux retours (lecture.js).
    ancres: allAnchors(userId),
    // La consigne lui demande d'en reprendre les noms ; la validation, elle, ne
    // se contente pas de le demander : elle verifie ce qui a ete repris et fait
    // suivre les couleurs.
    precedente: avant?.contenu ? { ...avant.contenu, fait_le: avant.fait_le } : null
  });
}

/**
 * ALLER VOIR SI LE LOT EST PRET, ET LE RANGER S'IL L'EST.
 *
 * Appelee en passant, quand quelqu'un ouvre « Ma carte ». Elle ne jette jamais :
 * un lot qui echoue range son message d'erreur et rend la main -- l'ecran doit
 * afficher la lecture precedente, pas une page blanche parce que le releve d'un
 * lot n'a pas abouti.
 *
 * Le corpus est RECONSTRUIT ici, pas conserve depuis le lancement. Le journal ne
 * fait que grandir : une date que le modele a citee etait dans le corpus qu'il a
 * lu, donc elle est dans celui d'aujourd'hui. Garder une copie de tout le corpus
 * dans les reglages pendant une heure aurait coute plus cher que le lot.
 */
/*
 * UNE LECTURE QUI ECHOUE A QUAND MEME ETE PAYEE.
 *
 * Coupee au plafond ou rendue sans carte, elle a consomme ses jetons -- une
 * lecture coupee les consomme meme TOUS. Les oublier ferait mentir la jauge
 * exactement le jour ou la lecture coute le plus pour rien.
 */
function compterLectureRatee(userId, err, s) {
  const u = err?.usage;
  if (!u) return;
  recordUsage(userId, err.modele ?? s?.anthropicModel, u.input, u.output, u.cacheLu, u.cacheEcrit, 'carte');
}

async function releverLecture(userId) {
  const s = getSettings(userId);
  const lot = s.lectureLot;
  if (!lot?.id) return null;
  try {
    const { rows, carnet } = series(userId);
    const corpus = corpusDuJournal(userId, rows, carnet, { complet: !!lot.complet });
    const r = await releverLot(lot.id, corpus, s);
    if (!r.pret) return null;

    recordUsage(userId, r.modele, r.usage.input, r.usage.output, r.usage.cacheLu, r.usage.cacheEcrit, 'carte');
    const ecrites = rows.filter(x => x.text && x.text.trim());
    const pose = setLecture({
      contenu: r.lecture, jusqu_au: ecrites.at(-1)?.date ?? null,
      jours: corpus.jours, modele: r.modele, userId
    });
    // Le lot est fini quoi qu'il arrive — on ne le relèvera pas deux fois — mais
    // s'il n'a rien rendu, ça se dit là où l'écran va le lire.
    setSettings({ lectureLot: null,
                  lectureLotErreur: pose?.refusee
                    ? "La lecture de fond n'a rien rendu — ta carte précédente est gardée." : null }, userId);
    return r;
  } catch (err) {
    /*
     * ON NE JETTE LE LOT QUE S'IL EST VRAIMENT FINI.
     *
     * Une cle absente, une coupure de trois secondes, un 500 passager : ce sont
     * des pannes qui passent, et jeter le lot pour l'une d'elles perdrait une
     * lecture deja payee. Seul un lot expire, echoue ou introuvable est retire
     * -- le garder ferait retenter le meme echec a chaque ouverture de la page.
     */
    if (err?.lotFini) {
      compterLectureRatee(userId, err, s);
      setSettings({ lectureLot: null, lectureLotErreur: String(err.message).slice(0, 200) }, userId);
    }
    return null;
  }
}

/**
 * Ce qui accompagne une phrase dite à Jarvis, dans la copie transmise au
 * modèle seulement : la réponse sera lue par une voix de synthèse.
 */
export const CONSIGNE_VOIX = '[Dit à voix haute, à Jarvis. Ta réponse sera lue par une voix de synthèse : '
  + 'parle comme à l’oral, deux ou trois phrases, sans liste, sans titre, sans emoji ni mise en forme.]';

export function avecConsigneVoix(history) {
  const i = history.length - 1;
  if (i >= 0 && history[i].role === 'user') {
    history[i] = { ...history[i], text: `${history[i].text}\n\n${CONSIGNE_VOIX}` };
  }
  return history;
}

/**
 * LE MODE PSYCHOLOGUE DE JARVIS TOURNE SUR SONNET. Demandé : « en mode
 * psychologue, fais qu'il reste avec Claude Sonnet aussi, c'est du psychologue
 * light ». Ce qui est dit à Jarvis passe par le même compagnon — même fil,
 * même journal, même veille, même section crise — mais sur le modèle de
 * Jarvis, effort bas, sans réflexion. Le chat écrit garde le modèle choisi
 * dans Réglages. Un message grave monte toujours l'effort (`reglageDuTour`).
 */
export function reglagesDeLaVoix(s) {
  return { ...s, anthropicModelChat: JARVIS_MODELE, anthropicEffort: 'low', chatPensee: false };
}

/** Une clé d'API Anthropic, à sa forme : « sk-ant- » puis des lettres, chiffres, - et _. */
export function cleAnthropicPlausible(v) {
  return /^sk-ant-[A-Za-z0-9_-]{20,300}$/.test(String(v ?? '').trim());
}

export const routes = {

  /*
   * L'heure que le serveur retient, a la demande.
   *
   * Elle existe pour etre REGARDEE : si cet encart et l'horloge du navigateur
   * ne disent pas la meme minute, c'est que l'en-tete « X-Fuseau » ne passe
   * pas -- un proxy qui la coupe, une page servie depuis un cache d'avant.
   * Sans ce point de controle, le symptome se lit six mois plus tard, sous la
   * forme d'un trou dans la grille qu'on ne s'explique pas.
   */
  'GET /api/temps': () => etatDuTemps(),

  'GET /api/state': ({ userId }) => {
    relireSiLesOreillesOntChange(userId);
    const s = getSettings(userId);
    const { series: ser, byDate, textCount } = series(userId);
    /*
     * « AUJOURD'HUI » EST SA JOURNEE, PAS CELLE DU CALENDRIER.
     *
     * A 2 h du matin, quelqu'un finit sa soiree : la note qu'il pose, ce qu'il
     * ecrit et les sujets qu'il aborde appartiennent a la journee qui se
     * termine. Sans lever connu, `jourVecu` rend la journee civile -- rien ne
     * bouge tant qu'on ne sait rien.
     *
     * `jourCivil` part a cote parce que les BORNES restent civiles : la date
     * maximale d'un repere ou d'une note de carnet est ce que dit le
     * calendrier, sinon la journee d'apres devient injoignable pendant la nuit.
     */
    const t = jourVecu(userId);
    const civil = today();
    const entry = getEntry(t, userId);
    const last = ser.length ? ser[ser.length - 1] : null;
    // Lu une fois : trois appels rendaient trois fois la même liste, et c'est
    // la liste qui décide de tout ce qui l'accompagne ci-dessous.
    const filDuJour = recentMessages(80, userId);
    const idsDuFil = filDuJour.map(m => m.id);
    return {
      today: t,
      jourCivil: civil,
      // De quoi verifier a l'ecran que la chaine tient : la zone que le serveur
      // a retenue et l'heure qu'il en tire. Si ca ne colle pas avec l'horloge du
      // navigateur, c'est que l'en-tete ne passe pas.
      temps: etatDuTemps(),
      settings: publicSettings(s),
      entry,
      anchors: allAnchors(userId),
      messages: filDuJour,
      /*
       * CE QUI ACCOMPAGNE LE FIL, ET POURQUOI C'EST ICI.
       *
       * `GET /api/messages` les rendait deja -- mais RIEN NE L'APPELAIT. Le fil
       * de la page vient d'ici, au demarrage, et de la reponse en flux ensuite.
       * Resultat : au rechargement, la page ne savait plus a quelles questions
       * on avait deja repondu, et l'echelle reapparaissait sous une question
       * deja relevee. Le serveur refusait bien le deuxieme releve -- la donnee
       * n'a jamais ete fausse -- mais l'ecran proposait un geste qui ne pouvait
       * qu'echouer, ce qui est la seule chose qu'une interface ne doit pas
       * faire.
       *
       * La route reste : c'est elle qui sert un JOUR PASSE qu'on rouvre.
       */
      /*
       * L'HEURE VOYAGE AVEC LA VALEUR, ET C'EST TOUT L'OBJET DU RELEVÉ.
       *
       * Elle était jetée ici. Un relevé n'est pas une note de journée : c'est
       * un point posé À UN INSTANT, et deux points dans la même soirée disent
       * ce qu'aucune note de fin de journée ne dit — à quelle vitesse ça
       * bouge. Sans l'heure, l'écran ne pouvait afficher qu'un chiffre nu,
       * indistinguable d'une note du jour.
       */
      ressentis: relevesDeToi(idsDuFil, userId)
        .map(r => ({ message_id: r.message_id, valeur: r.valeur, ts: r.ts })),
      couts: Object.fromEntries(coutsParMessage(idsDuFil, userId)),
      motifs: motifsDuFil(userId),
      user: publicUser(userId),
      usage: usageFor(userId),
      ambiance: ambiance(userId),
      stats: {
        days: ser.length,
        textDays: textCount,
        firstDate: ser.length ? ser[0].date : null,
        lastDate: last ? last.date : null,
        reference: last ? last.reference : null,
        streak: streak(ser, entry?.note != null ? t : addDays(t, -1)),
        years: [...new Set(ser.map(x => x.date.slice(0, 4)))].sort(),
        /*
         * LES JOURS QU'IL N'A PAS NOTES, DERRIERE LUI.
         *
         * On ne note qu'aujourd'hui, et une semaine sautee restait sautee pour
         * toujours : la grille gardait ses trous, et la reference glissante
         * comptait avec un mois de moins. Ce n'est pas une lacune d'interface,
         * c'est une perte de donnees -- la seule que ce produit ne sache pas
         * reparer.
         *
         * Sept jours, pas trente. Au-dela, on ne se souvient plus de sa
         * journee, et une note posee de memoire lointaine vaut moins que pas de
         * note du tout : elle entre dans la meme serie que les autres sans
         * avoir ete calibree comme elles.
         */
        aNoter: aNoter(series(userId).rows, t)
      },
      saturation: CONTRAST_SATURATION
    };
  },

  /** Les N dernieres journees ecrites, pour donner de la continuite au compagnon. */
  /*
   * Appele par la page quand on ouvre « Parler » ou qu'on commence a taper.
   * Ne rend jamais d'erreur a l'ecran : un prechauffage rate coute un premier
   * message un peu plus lent, pas un toast.
   */
  'POST /api/compagnon/prechauffer': async ({ userId }) => {
    try { return await prechaufferCompagnon(userId); }
    catch (err) { return { fait: false, pourquoi: String(err?.message ?? err).slice(0, 200) }; }
  },

  /*
   * LA VOIX KOKORO. L'etat dit si elle est installee et ce qui manque ; la
   * synthese rend une phrase en WAV. Les phrases passent une par une : deux
   * syntheses en meme temps se partageraient le processeur et la premiere
   * phrase -- celle qu'on attend -- arriverait plus tard.
   */
  'GET /api/voix/kokoro': () => {
    const m = manqueKokoro();
    return { disponible: !m.length, manque: m, defaut: PRESET_KOKORO,
             // Ce qui calcule : connu une fois le modele charge, sinon ce qu'on essaiera.
             calcul: fournisseurActif ? nomFournisseur(fournisseurActif) : null,
             essaiera: fournisseurs().map(nomFournisseur),
             presets: Object.entries(PRESETS_KOKORO).map(([id, p]) => ({ id, nom: p.nom })) };
  },

  // Charger le modele (une seconde ou deux) quand on ouvre « Parler », pas a
  // la premiere phrase : sinon c'est la premiere reponse qui paie l'attente.
  'POST /api/voix/kokoro/charger': async () => {
    if (manqueKokoro().length) return { charge: false };
    await chargerKokoro();
    return { charge: true, calcul: nomFournisseur(fournisseurActif) };
  },

  'POST /api/voix/kokoro': async ({ body }) => {
    const texte = String(body.texte ?? '').trim().slice(0, 600);
    if (!texte) return { error: 'rien à dire' };
    const preset = PRESETS_KOKORO[body.preset] ? body.preset : PRESET_KOKORO;
    const multiple = Math.max(0.7, Math.min(1.4, Number(body.debit) || 1));
    const tour = fileKokoro.then(() => synthetiser(texte, { preset, debit: PRESETS_KOKORO[preset].debit * multiple }));
    fileKokoro = tour.catch(() => {});
    return { audio: enWav(await tour), type: 'audio/wav' };
  },

  'GET /api/models': () => ({ models: ANTHROPIC_MODELS, hasEnvKey: !!process.env.ANTHROPIC_API_KEY }),

  /** Vérifie la clé sans consommer de jetons (API des modèles, pas de génération). */
  'POST /api/test-key': async ({ userId }) => {
    try { return await testKey(getSettings(userId)); }
    catch (err) { return { ok: false, reason: String(err.message ?? err) }; }
  },

  'POST /api/message': async ({ body, userId }) => {
    const text = String(body.text ?? '').trim();
    if (!text) return { error: 'texte vide' };
    /*
     * SA JOURNEE, PAS CELLE DU CALENDRIER.
     *
     * `body.date` est explicite quand la personne ecrit DANS un jour passe
     * qu'elle a ouvert : ce choix-la l'emporte sur tout. Sans lui, la journee
     * est celle qu'elle vit -- a 2 h du matin, c'est encore hier.
     *
     * La borne se pose AVANT de dater : « je viens de me lever » a 11 h doit
     * ouvrir la journee de 11 h, pas se ranger dans celle d'avant.
     */
    noterBornesDites(text, userId);
    const date = body.date ?? jourVecu(userId);
    const now = new Date().toISOString();
    /*
     * À VOIX HAUTE, PAR JARVIS.
     *
     * Machi Tool entend « Jarvis, … », transcrit sur le poste, et pose la
     * phrase ici par sa clé de passerelle. C'est le même fil, le même
     * compagnon, la même veille : rien de ce qui protège une conversation
     * écrite ne saute parce qu'elle a été dite. Seule la forme de la réponse
     * change — elle sera LUE par une voix de synthèse, donc parlée, courte,
     * sans liste ni mise en forme. La consigne voyage avec la copie transmise
     * au modèle, jamais dans le journal : ce qui y est rangé, c'est ce que la
     * personne a dit.
     */
    const source = body.source === 'voix' ? 'voix' : 'web';

    const idMsg = addMessage({ ts: now, date, source, role: 'user', text, userId });
    // Une note écrite en toutes lettres devient un relevé, sans passer par le
    // modèle : voir `noterNoteDite`. Après l'enregistrement, parce qu'un relevé
    // s'ancre au message qui le porte.
    noterNoteDite(text, idMsg, date, userId);
    invalidate(userId);

    const history = filAncre(FIL_TRANSMIS, userId).map(m => ({ role: m.role, text: m.text, ts: m.ts }));
    if (source === 'voix') avecConsigneVoix(history);
    const m = recentMemory(date, userId, text);
    /*
     * LES OUTILS AUSSI SUR CETTE ROUTE-CI.
     *
     * Elle appelait `reply` sans eux, alors que la route en flux les passe :
     * le compagnon n'était donc pas le même selon le tuyau — ici il ne pouvait
     * ni poser un repère, ni relever une humeur, ni corriger une date. Et
     * comme les outils ouvrent le préfixe de cache, les deux routes n'en
     * partageaient aucun : celle-ci repayait tout son prompt à chaque message.
     */
    const reglages = source === 'voix' ? reglagesDeLaVoix(getSettings(userId)) : getSettings(userId);
    const r = await reply(history, reglages, { memory: m.stable, echos: m.echos,
                                                          blocsMemoire: m.tailles,
                                                          outils: outilsPour(userId, idMsg),
                                                          grave: conversationGrave(history) });
    /* L'ORDRE COMPTE : le relevé de dépense nomme la réponse, il ne peut donc
       pas être écrit avant elle. */
    const idPet = addMessage({ ts: new Date().toISOString(), date, source, role: 'pet',
                               text: r.text, repli: raisonDuRepli(r), userId });
    if (r.usage) recordUsage(userId, r.model, r.usage.input, r.usage.output,
                             r.usage.cacheLu, r.usage.cacheEcrit, 'chat', idPet, r.composition ?? null);
    return {
      messages: recentMessages(80, userId), backend: r.backend,
      degraded: r.degraded ?? null, refused: r.refused ?? false,
      reponse: r.text
    };
  },

  /* `ressentis` voyage avec le fil : sans lui, l'échelle réapparaîtrait sous
     une question déjà répondue à chaque rechargement de la page, et le même
     instant se relèverait deux fois. */
  'GET /api/messages': ({ query, userId }) => {
    const messages = query.date ? messagesForDate(query.date, userId) : recentMessages(80, userId);
    const ids = messages.map(m => m.id);
    return {
      messages,
      ressentis: relevesDeToi(ids, userId).map(r => ({ message_id: r.message_id, valeur: r.valeur, ts: r.ts })),
      /*
       * CE QUE CHAQUE REPONSE A COUTE. Voyage avec le fil, comme les
       * ressentis : sans ca il faudrait un appel par message, c'est-a-dire
       * quatre-vingts appels pour afficher une pastille.
       *
       * Les reponses d'avant cette version n'ont pas de detail -- le lien
       * n'existait pas. La carte n'a alors pas d'entree pour elles, et l'ecran
       * le dit plutot que d'afficher un zero qui ressemble a « gratuit ».
       */
      couts: Object.fromEntries(coutsParMessage(ids, userId))
    };
  },

  'POST /api/note': ({ body, userId }) => {
    const date = body.date ?? today();
    const note = body.note === null ? null : Number(body.note);
    if (note !== null && (!Number.isFinite(note) || note < 0 || note > 10)) return { error: 'note hors 0..10' };
    setNote(date, note, userId);
    invalidate(userId);
    return { entry: getEntry(date, userId) };
  },

  /*
   * L'ANNÉE PORTE LES SIGNES, ELLE AUSSI.
   *
   * C'est la seule vue où l'on voit une PÉRIODE : trois rouges en une semaine
   * ne se lisent pas en feuilletant les jours un par un, et c'est justement la
   * forme qu'on est venu chercher ici.
   *
   * Les signes se calculent sur l'année demandée, pas sur tout le journal :
   * relire quatre ans de messages pour peindre une grille de trois cent
   * soixante-cinq cases coûterait une seconde à chaque changement d'année.
   */
  'GET /api/year': ({ query, userId }) => {
    const an = Number(query.year ?? today().slice(0, 4));
    const grille = yearGrid(series(userId).series, an);
    for (const mo of grille.months) {
      for (const j of mo.days) {
        if (j?.date) j.veille = niveauVeille(j.date, userId);
      }
    }
    return grille;
  },

  /**
   * CHERCHER UN MOT OU UNE PHRASE DANS TOUT CE QU'ON A ÉCRIT.
   *
   * Pas une carte de proximité (ça, c'est « ma carte »), pas un résumé : le
   * texte EXACT, partout où on l'a tapé. Chaque instance porte SON jour et SON
   * heure — « quand ai-je parlé de ça, et combien de fois ». On rend la phrase
   * qui contient le terme, pas le message entier : c'est l'endroit précis qu'on
   * cherche, pas six cents mots autour.
   *
   * Insensible aux accents et à la casse (« fatigue » trouve « fatigué »). On
   * cherche ce que la PERSONNE a écrit, jamais les réponses du compagnon.
   */
  'GET /api/chercher': ({ query, userId }) => chercher(query.q ?? '', userId),

  /**
   * CORRÉLER LE LOG DES JOURNÉES À LEUR NOTE -- la recherche stat « profonde ».
   *
   * La recherche rend des jours ; celle-ci rend un LIEN : les mots du log entier
   * de chaque journée mis en face de la note de ce jour, sur tout le corpus. Les
   * `rows` sont déjà en cache (c'est `series()` qui les garde) -- rien n'est
   * recalculé ni relu sur le disque, on ne fait que corréler ce qui est là.
   *
   * Tout reste sur la machine : aucune donnée ne sort, c'est du calcul local sur
   * la base locale.
   */
  'GET /api/correle': ({ query, userId }) => {
    const { rows } = series(userId);
    const min = Math.max(2, Math.min(30, Number(query?.min) || 4));
    return correlations(rows, { min, limit: 15 });
  },

  /** Serie compacte pour les courbes : tableaux paralleles, ~5x plus leger que des objets. */
  'GET /api/series': ({ userId }) => {
    const s = series(userId).series;
    return {
      date: s.map(x => x.date),
      note: s.map(x => x.note),
      reference: s.map(x => x.reference),
      delta: s.map(x => x.delta),
      contrastFixed: s.map(x => x.contrastFixed),
      contrastGlobal: s.map(x => x.contrastGlobal),
      contrastRelative: s.map(x => x.contrastRelative),
      midValue: s.map(x => x.midValue),
      cumEtalon: s.map(x => x.cumEtalon),
      cumDeltaRef: s.map(x => x.cumDeltaRef),
      cumFixed: s.map(x => x.cumFixed),
      cumGlobal: s.map(x => x.cumGlobal),
      cumRelative: s.map(x => x.cumRelative),
      etalon: getSettings(userId).etalon ?? median(s.map(x => x.note).sort((a, b) => a - b)),
      globalMedian: median(s.map(x => x.note).sort((a, b) => a - b)),
      mean: s.length ? Math.round(s.reduce((a, b) => a + b.note, 0) / s.length * 1000) / 1000 : null,
      events: reperes(userId).events,
      motifs: motifsDuFil(userId)
    };
  },

  /**
   * Le Miroir -- SPEC 2. Trois mecanismes, par ordre d'importance :
   * preuve de resolution, similitude, contradiction.
   * Ne genere aucun texte. Rend des dates, des chiffres et des mots deja ecrits.
   */
  'GET /api/mirror': ({ query, userId }) => {
    const s = getSettings(userId);
    const date = query.date ?? today();
    /*
     * LA NUIT DU JOUR REGARDÉ EST RANGÉE AVANT D'ÊTRE LUE.
     *
     * Une borne peut arriver bien après les messages qu'elle range (« couché
     * 06:10 » posé à 6 h du matin, ou poussé par Machi Tool le lendemain), et
     * `reprendreLesNuits` ne repasse qu'au démarrage. Sans ce filet, on ouvre la
     * journée et on la voit encore mal rangée. `recalerLaNuit` est borné (jamais
     * plus d'un jour en arrière, seulement les messages d'avant une coupure
     * CONNUE) et idempotent : un jour déjà rangé n'y bouge rien.
     */
    recalerLaNuit(date, userId);
    const { series: ser, byDate, index, rows, textCount } = series(userId);
    const cur = byDate.get(date) ?? null;
    const entry = getEntry(date, userId);
    const note = entry?.note ?? null;
    const reference = cur?.reference ?? (ser.length ? ser[ser.length - 1].reference : null);

    const floor = floorState(note, reference, s);

    // Ce que le Miroir montrait le moins bien : la journee qu'on regarde. On se
    // baladait dans l'historique sans jamais voir ce qu'on avait ecrit CE jour-la.
    /*
     * SUR LA JOURNÉE OUVERTE, LE SIGNE ARRIVE AVEC SA PREUVE.
     *
     * Un signe sans la phrase qui l'a produit serait un verdict de machine.
     * Avec elle, c'est un rappel de ce qu'on a écrit — et si le signe est faux,
     * ça se voit tout de suite, ce qu'il faut pour qu'on continue à le croire
     * quand il est juste.
     */
    const veille = veilleDuJour(date, userId);
    const jour = { date, note, text: entry?.text ?? '',
                   veille: veille ? { ...veille, dit: VEILLE_DIT[veille.niveau],
                                      aide: veille.niveau === 'rouge' ? VEILLE_AIDE : null } : null };

    // Le mois affiche, pour le calendrier. Il ne suit PAS forcement le jour
    // ouvert : on feuillette mars sans quitter la journee qu'on lisait.
    // Les journees sans note en font partie : c'est un calendrier, les trous s'y
    // voient et c'est une information.
    const mois = /^\d{4}-\d{2}$/.test(String(query.mois ?? '')) ? query.mois : date.slice(0, 7);
    const [an, mo] = mois.split('-').map(Number);
    const nbJours = new Date(Date.UTC(an, mo, 0)).getUTCDate();
    const calendrier = [];
    for (let d = 1; d <= nbJours; d++) {
      const j = `${mois}-${String(d).padStart(2, '0')}`;
      const pt = byDate.get(j);
      const e = rows.find(r => r.date === j);
      calendrier.push({
        date: j,
        note: e?.note ?? null,
        delta: pt?.delta ?? null,
        // La couleur lit l'écart à la référence lissée (stats.js) : un même 5
        // ne change plus de couleur parce que la médiane entière a sauté.
        ecart: pt?.ecart ?? null,
        texte: !!(e?.text && e.text.trim()),
        /*
         * LE SIGNE DE VEILLE, SUR LE RUBAN DU MOIS.
         *
         * Une pastille « crise 5 » avait le même poids visuel qu'une pastille
         * « création 3 » : cinq passages sur une crise et trois sur un projet,
         * rangés côte à côte comme deux sujets de conversation. Ici le mois
         * porte le NIVEAU, et rien d'autre — le détail s'ouvre en cliquant le
         * jour, avec la phrase qui l'a déclenché.
         */
        veille: niveauVeille(j, userId)
      });
    }

    // 3. CONTRADICTION : l'entree d'hier, brute, sans commentaire.
    const y = addDays(date, -1);
    const yEntry = getEntry(y, userId);
    const yesterday = yEntry ? { date: y, note: yEntry.note ?? null, text: yEntry.text ?? '' } : { date: y, note: null, text: '' };

    // Sous le plancher : rien d'autre que du brut. SPEC 4.1.
    if (floor.floored) {
      const past = rows.filter(r => r.text && r.text.trim() && r.date < date)
        .slice(-5).reverse()
        .map(r => ({ date: r.date, text: r.text, note: r.note }));
      // Les reperes passent le plancher : ce sont des faits que la personne a
      // elle-meme poses, pas une statistique calculee sur elle.
      /*
       * LES MESURES PASSENT LE PLANCHER, LEURS LIENS NON.
       *
       * La règle du plancher n'est pas « on cache tout » : les repères et les
       * notes apportées le franchissent déjà, parce que ce sont des FAITS que
       * la personne a posés, pas une statistique calculée sur elle. Une durée
       * de sommeil relevée par une montre est de la même nature — un fait,
       * daté, que rien n'interprète.
       *
       * La phrase du lien, elle, est exactement ce que le plancher existe pour
       * retenir. « Les journées au-dessus de 6,2 h sont notées 2,2 points plus
       * haut », sur une journée que quelqu'un vient de noter 2, c'est
       * l'application qui explique à quelqu'un qui va mal que ça se voyait
       * venir. On garde le chiffre, on retire le commentaire.
       */
      return { date, note, jour, calendrier, floored: true, floor, yesterday, rawPast: past,
               episodes: null, similar: null, reperes: reperesDuJour(date, userId),
               amplitude: amplitude(date, userId),
               mesures: mesuresSituees(date, userId, { avecLiens: false }),
               carnet: carnetDuJour(date, userId) };
    }

    // 1. PREUVE DE RESOLUTION
    const sustain = Number(query.sustain ?? s.sustain ?? 2);
    const ep = note === null ? { applicable: false, reason: 'no_note' }
                             : episodes(ser, note, { horizon: 60, sustain });
    if (ep.applicable && ep.count < MIN_COMPARABLE) {
      ep.insufficient = true;             // SPEC 4.4
      ep.minComparable = MIN_COMPARABLE;
    }

    // 2. SIMILITUDE
    // v1 textuelle (BM25) quand il y a du texte ; sinon repli numerique honnete
    // sur les journees de meme note. L'historique importe ne contient que des
    // chiffres : sans ce repli, le Miroir serait vide le premier jour.
    let similar = null;
    const curText = entry?.text ?? '';
    // Un rapprochement doit tenir sur un mot qui NOMME quelque chose. Deux
    // journees qui n'ont en commun que « juste », « encore » ou « c'est » ne se
    // ressemblent pas : elles sont ecrites dans la meme langue. Les afficher
    // quand meme donne une fausse impression de theme, ce qui est pire que ne
    // rien montrer -- on retombe alors sur la comparaison par note, honnete.
    const hits = curText.trim() && textCount >= 2
      ? search(index, curText, { limit: 8, exclude: new Set([date]) }).filter(h => h.forts.length)
      : [];
    if (hits.length) {
      similar = {
        mode: 'text',
        items: hits.slice(0, 5).map(h => ({
          date: h.id, score: h.score, terms: h.terms, forts: h.forts,
          note: byDate.get(h.id)?.note ?? null,
          text: rows.find(r => r.date === h.id)?.text ?? '',
          band: followUp(ser, h.id, 14)
        }))
      };
    } else if (note !== null) {
      const same = ser.filter(x => x.date < date && x.note === note).slice(-5).reverse();
      similar = {
        mode: 'note',
        reason: textCount < 2 ? 'no_text_corpus' : (curText.trim() ? 'no_theme' : 'no_text_today'),
        items: same.map(x => ({
          date: x.date, note: x.note, delta: x.delta, text: '',
          band: followUp(ser, x.date, 14)
        }))
      };
    }

    // Les rapprochements partent des plus recents : ce qu'on a ecrit le mois
    // dernier eclaire mieux aujourd'hui qu'une journee de 2022, meme si le score
    // de similitude y est plus fort.
    if (similar?.items?.length) {
      similar.items = similar.items.slice().sort((a, b) => b.date.localeCompare(a.date));
    }
    return { date, note, jour, calendrier, reference, delta: cur?.delta ?? null, ecart: cur?.ecart ?? null,
             floored: false, floor, yesterday, episodes: ep, similar, textCount,
             reperes: reperesDuJour(date, userId),
             amplitude: amplitude(date, userId),
             /*
              * LA JOURNEE HEURE PAR HEURE. Ce qui manquait le plus : on ouvrait
              * une journee et on y voyait sa note et son texte, jamais ce qui
              * s'y etait PASSE. Une journee notee 8 peut contenir « juste envie
              * de mourir » ecrit le soir, et c'est la bascule qui la raconte.
              */
             /*
              * LA RÉFÉRENCE VOYAGE AVEC LA JOURNÉE. Les estimations des moments
              * se lisent par rapport à la normale DE LA PERSONNE : chez
              * quelqu'un qui tourne à 4, une journée à 5 est une bonne journée,
              * et la caler sur le milieu de l'échelle la peindrait en médiocre.
              */
             journee: journee(date, userId, { reference }),
             /*
              * CE QU'UNE MACHINE A MESURE CE JOUR-LA. Une journée notée 4 avec
              * quatre heures de sommeil derrière n'est pas la même journée
              * qu'une journée notée 4 après huit heures — et c'est exactement
              * ce dont personne ne se souvient en relisant.
              */
             mesures: mesuresSituees(date, userId),
             // Le poste en leger : lever, coucher, sommeil, temps d'ecran. Ce
             // qui tient la colonne « ce qui a ete mesure » ; le detail se
             // replie derriere.
             poste: posteDuJour(date, userId),
             // L'etat de la synchro, en leger : depuis combien de temps le
             // dernier envoi de Machi Tool a ete recu. La vue minimaliste le
             // montre a cote du poste ; l'ecran choisit les mots.
             synchro: (() => {
               const ts = derniereSynchro(userId);
               return { depuis_min: ts ? Math.max(0, Math.round((Date.now() - Date.parse(ts)) / 60000)) : null,
                        version: versionMachiTool(userId) };
             })(),
             // Les notes apportees passent le plancher, pour la meme raison que
             // les reperes : ce sont des faits que la personne a poses
             // elle-meme, pas une statistique calculee sur elle.
             carnet: carnetDuJour(date, userId) };
  },

    'GET /api/search': ({ query, userId }) => {
    const { index, rows, byDate, series: ser } = series(userId);
    const q = String(query.q ?? '').trim();
    if (!q) return { items: [], query: q };
    const hits = search(index, q, { limit: 20 });
    return {
      query: q,
      items: hits.map(h => ({
        date: h.id, score: h.score, terms: h.terms, forts: h.forts,
        note: byDate.get(h.id)?.note ?? null,
        text: rows.find(r => r.date === h.id)?.text ?? '',
        band: followUp(ser, h.id, 14)
      }))
    };
  },

  /**
   * Import d'un historique tableur depuis l'interface -- SPEC 8, etape 1.
   * En deux temps : un apercu qui ne touche a rien, puis l'ecriture. Ecraser
   * des annees de notes sur un simple choix de fichier serait indefendable.
   */
  'POST /api/import': ({ body, userId }) => {
    const csv = String(body.csv ?? '');
    if (!csv.trim()) return { error: 'fichier vide' };

    const existing = new Map(allEntries(userId).filter(r => r.note !== null).map(r => [r.date, r.note]));
    let report;
    try { report = inspectCSV(csv, { existing }); }
    catch (err) { return { error: `CSV illisible : ${err.message}` }; }

    if (!report.total) {
      return { error: "Aucune journée reconnue. Le format attendu est une grille année par année, avec une ligne par mois (Jan, Feb, …) et les notes en colonnes 1 à 31." };
    }
    if (!body.apply) {
      const { entries, ...preview } = report;
      return { preview };
    }
    const written = applyImport(report.entries, report.anchors, userId);
    invalidate(userId);
    const { entries, ...preview } = report;
    return { imported: written, preview };
  },

  /**
   * Import de notes deja ecrites, collees en bloc.
   *
   * Le pendant texte de l'import CSV. Les notes du tableur donnent des chiffres ;
   * celles-ci donnent des mots, et sans mots le miroir n'a rien a comparer : la
   * recherche par similitude reste muette sur des annees de journal.
   *
   * Meme regle qu'ailleurs : un apercu qui ne touche a rien, puis l'ecriture.
   */
  /**
   * IMPORTER UNE CONVERSATION (PDF ou texte) DANS LE FIL.
   *
   * Deux temps, comme l'import de notes. Sans `jeton` : le modèle lit le
   * document une fois, la transcription est gardée en mémoire et l'aperçu part
   * (qui parle, de quand à quand, ce qui est déjà là). Avec `jeton` : on
   * replace avec ce que la personne a corrigé — qui elle est, le jour de
   * référence pour « hier » — sans relire, et `apply` écrit.
   */
  'POST /api/import-conversation': async ({ body, userId }) => {
    const s = getSettings(userId);
    let tenu = body.jeton ? IMPORTS_EN_COURS.get(`${userId}|${body.jeton}`) : null;
    if (body.jeton && !tenu) return { error: 'Cette lecture a expiré — relance l’import du fichier.' };

    if (!tenu) {
      const pdf = body.pdf ? String(body.pdf).replace(/^data:[^,]*,/, '') : null;
      const texte = body.texte ? String(body.texte).slice(0, TEXTE_MAX) : null;
      if (!pdf && !texte?.trim()) return { error: 'Rien à lire : choisis un PDF ou colle la conversation.' };
      if (pdf && pdf.length * 0.75 > PDF_OCTETS_MAX) return { error: `Le PDF dépasse ${PDF_OCTETS_MAX / 1048576} Mo — coupe-le en morceaux.` };
      if (!resolveKey(s).key) return { error: 'La lecture d’un document demande un modèle : pose une clé API dans Réglages › Le compagnon.' };
      if (usageFor(userId).exhausted) return { error: 'L’enveloppe de jetons du mois est épuisée.' };
      let r;
      try {
        r = await transcrire({ pdf, texte }, s, { client: await clientDe(s), demanderOutil, optionsDuModele });
      } catch (err) { return { error: err.message }; }
      recordUsage(userId, r.modele, r.usage.input, r.usage.output, r.usage.cacheLu, r.usage.cacheEcrit, 'import');
      if (!r.transcription.messages.length && !r.transcription.horsJours.length)
        return { error: 'Rien de daté ni de transcriptible dans ce document.' };
      const jeton = randomUUID();
      tenu = { jeton, transcription: r.transcription, coupee: r.coupee, nom: String(body.nom ?? '').slice(0, 120) };
      IMPORTS_EN_COURS.set(`${userId}|${jeton}`, tenu);
      setTimeout(() => IMPORTS_EN_COURS.delete(`${userId}|${jeton}`), 3600_000).unref?.();
    }

    const t = tenu.transcription;
    const noms = new Set(t.participants.map(p => p.nom));
    const moi = noms.has(body.moi) ? body.moi : devinerMoi(t.participants, { pseudo: publicUser(userId).username });
    const reference = /^\d{4}-\d{2}-\d{2}$/.test(body.reference ?? '') ? body.reference : jourVecu(userId);
    const places = marquerDoublons(placerMessages(t, { moi, reference, jourDe: ts => jourVecu(userId, ts) }), userId);
    const notes = notesHorsJours(t, places);
    const vu = { jeton: tenu.jeton, moi, reference, coupee: tenu.coupee, ...apercuImport(t, places, notes) };
    if (!body.apply) return { apercu: vu };

    const ecrit = ecrireMessages(places, userId, notes);
    IMPORTS_EN_COURS.delete(`${userId}|${tenu.jeton}`);
    invalidate(userId);
    return { ...ecrit, apercu: vu };
  },

  'POST /api/import-notes': ({ body, userId }) => {
    const texte = String(body.text ?? '');
    if (!texte.trim()) return { error: 'rien à importer' };

    // `today` vient d'ici et non du fond du parseur : c'est lui qui sert de
    // repere aux dates sans annee, et le fuseau du serveur n'est pas celui de
    // la personne qui colle.
    const report = inspectNotes(texte, userId, { today: today() });
    if (!report.total) {
      return { error: "Aucune date reconnue. Chaque journée commence par une date — 2024-03-12, 12/03/2024, 12 mars 2024, ou 17/08 sans l'année — soit sur sa propre ligne avec le texte en dessous, soit dans une colonne si tu colles un tableau." };
    }
    const { entries, ...preview } = report;
    if (!body.apply) return { preview };

    const written = applyNotes(entries, userId);
    invalidate(userId);
    return { imported: written, preview };
  },

  /**
   * Ouverture et fermeture de la fenetre.
   *
   * La fermeture arrive par sendBeacon et peut se perdre : un navigateur tue ne
   * l'envoie jamais. On ne s'en sert donc que comme indice -- c'est l'ouverture
   * qui fait foi, et une session restee ouverte est refermee a la suivante.
   */
  'POST /api/session': ({ body, userId }) => {
    if (body.close) return { closed: sessions.close(userId) };
    const info = sessions.open(userId);
    return { session: info, presence: sessions.presence(userId) };
  },

  /**
   * Nouveau fil.
   *
   * Le curseur avance : les messages anterieurs quittent la conversation. RIEN
   * n'est efface -- le texte des journees reste dans le journal, le miroir le
   * fouille toujours, et le compagnon garde ses reperes et sa memoire des jours
   * ecrits. C'est un changement de sujet, pas une suppression : effacer des
   * annees d'ecriture sur un clic serait irreparable, et personne ne clique un
   * bouton « nouveau chat » en pensant perdre son journal.
   */
  'POST /api/chat/new': ({ userId }) => {
    const since = new Date().toISOString();
    setSettings({ chatSince: since }, userId);
    return { chatSince: since, messages: recentMessages(80, userId) };
  },

  /**
   * Suppression d'une journee, depuis le Miroir ou la grille.
   * `note: true` n'efface que le chiffre et garde ce qui a ete ecrit.
   */
  'POST /api/delete-day': ({ body, userId }) => {
    const date = String(body.date ?? '');
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return { error: 'date invalide' };
    if (body.noteOnly) clearNote(date, userId); else deleteDay(date, userId);
    invalidate(userId);
    return { date, ok: true };
  },

  /**
   * Remise a zero.
   *
   * Le mot a retaper n'est pas de la ceremonie : c'est la seule action de
   * l'application qui detruise des annees sans retour, et un bouton seul se
   * clique par reflexe. On demande donc un geste qui ne peut pas etre fait
   * distraitement, et on rend le compte de ce qui est parti -- sans quoi
   * personne ne sait si l'action a marche.
   */
  'POST /api/wipe': ({ body, userId }) => {
    const portee = String(body.portee ?? '');
    if (!['notes', 'texte', 'tout'].includes(portee)) return { error: 'portée inconnue' };
    if (String(body.confirm ?? '') !== 'SUPPRIMER') {
      return { error: 'confirmation manquante' };
    }
    const compte = wipe(portee, userId);
    invalidate(userId);
    const { series: ser, textCount } = series(userId);
    return { portee, compte, restant: { days: ser.length, textDays: textCount } };
  },

  /**
   * La carte des mots.
   *
   * Elle ne sort QUE du texte deja ecrit et des notes deja posees. Rien n'est
   * genere, rien n'est qualifie : on compte ce qui revient, et avec quoi.
   *
   * Le plancher s'applique ici comme partout ailleurs (SPEC 4.1) : sous le
   * seuil, aucune statistique. Une carte est une statistique -- une tres jolie,
   * ce qui la rend plus dangereuse qu'un chiffre, pas moins.
   */
  'GET /api/graph': ({ query, userId }) => {
    const s = getSettings(userId);
    const { rows, series: ser } = series(userId);
    const t = today();
    const note = getEntry(t, userId)?.note ?? null;
    const reference = ser.length ? ser[ser.length - 1].reference : null;
    const floor = floorState(note, reference, s);
    if (floor.floored) return { floored: true, floor };

    const f = String(query.fenetre ?? 'tout');
    const jours = f === '30' ? 30 : f === '90' ? 90 : f === '365' ? 365 : null;
    const since = jours ? addDays(t, -jours) : null;

    return { floored: false, fenetre: f, minimum: MIN_JOURS,
             ...buildGraph(rows, allAnchors(userId), { since, carnet: series(userId).carnet }) };
  },

  'GET /api/events': ({ userId }) => ({ events: allEvents(userId, { genre: 'tous' }) }),

  /**
   * La frise de vie.
   *
   * Elle ne calcule AUCUNE statistique : elle place des faits que la personne a
   * elle-meme poses, et va chercher la couleur des journees qu'ils couvrent.
   * C'est pourquoi elle traverse le plancher de la SPEC 4.1 la ou la carte
   * s'arrete -- il n'y a rien ici qui puisse etre rendu contre quelqu'un un
   * mauvais soir, seulement ce qu'il a ecrit lui-meme.
   */
  'GET /api/frise': ({ userId }) => {
    const s = getSettings(userId);
    const { series: ser, byDate } = series(userId);
    const events = allEvents(userId);
    const t = today();

    const et = etendue({
      naissance: s.naissance,
      events: events.map(e => ({ date: e.date, fin: finEffective(e, t) })),
      premierJour: ser.length ? ser[0].date : null,
      dernierJour: ser.length ? ser[ser.length - 1].date : null,
      aujourdhui: t
    });

    /*
     * LA REGLE DE COULEUR : ce qui est REMPLI est MESURE, ce qui est CONTOURE
     * est DECLARE.
     *
     * Le serveur ne rend donc jamais une couleur : il rend les ECARTS des
     * journees couvertes, et le dessin en fait un degrade. Une periode prend
     * ainsi le degrade des jours qu'elle recouvre, jamais leur moyenne -- sur un
     * corpus reel, la moyenne des ecarts sur trois ans tient entre −0,08 et
     * +0,12, soit deux jaunes indiscernables : six barres de la meme couleur.
     *
     * Et la ou il n'y a pas de journees -- l'enfance, tout ce qui precede le
     * journal -- il n'y a pas d'ecart, donc pas de couleur. On ne colorie pas ce
     * qu'on ne sait pas.
     */
    /*
     * UNE SEULE BASE POUR TOUTE LA FRISE : la médiane (lissée) du journal
     * entier. Chaque période se lisait contre l'année qui la précédait : une
     * période dure de 2024 (27 journées à 3 ou moins) posée après une année
     * basse sortait la plus claire de la frise. Des barres posées côte à côte
     * doivent se comparer à la même chose.
     */
    const base = medianeLisse(ser.map(x => x.note).sort((a, b) => a - b));
    const ecartBase = n => (n === null || n === undefined || base === null)
      ? null : Math.round((n - base) * 1000) / 1000;
    const couverture = (debut, fin) => ser
      .filter(x => x.date >= debut && x.date <= fin)
      .map(x => ({ date: x.date, delta: ecartBase(x.note) }));

    const jours = (a, b) => Math.round(
      (Date.parse(b + 'T00:00:00Z') - Date.parse(a + 'T00:00:00Z')) / 86400000) + 1;

    const periodes = events.filter(estPeriode);
    const lanes = voies(periodes.map(e => ({ date: e.date, fin: finEffective(e, t) })), 14);

    return {
      etendue: et,
      naissance: s.naissance,
      teintes: TEINTES,
      points: events.filter(e => !estPeriode(e)).map(e => ({
        id: e.id, date: e.date, label: e.label,
        theme: e.theme ?? themeDe(e.label),
        teinte: e.teinte ?? null, fort: e.fort ? 1 : 0,
        ecart: ecartBase(byDate.get(e.date)?.note),
        note: byDate.get(e.date)?.note ?? null
      })),
      periodes: periodes.map((e, i) => {
        const fin = finEffective(e, t);
        return {
          id: e.id, date: e.date, fin, ouvert: e.ouvert ? 1 : 0, label: e.label,
          theme: e.theme ?? themeDe(e.label),
          teinte: e.teinte ?? null, fort: e.fort ? 1 : 0,
          voie: lanes[i].voie,
          duree: jours(e.date, fin),
          // Les journees ecrites sous la barre. Leur nombre dit aussi sur quoi
          // la couleur repose : une barre de quatre ans posee sur trois mois de
          // journal ne doit pas se lire comme quatre ans de mesure.
          jours: couverture(e.date, fin)
        };
      })
    };
  },

  /**
   * Le carnet.
   *
   * N'appelle JAMAIS floorState : elle ne rend aucun agregat calcule sur la
   * personne, seulement des lignes qu'elle a posees elle-meme. Meme exception
   * que pour les reperes -- le plancher retire des chiffres, jamais des faits
   * qu'on a soi-meme deposes, et c'est precisement un mauvais soir qu'on a
   * quelque chose a deposer.
   */
  /**
   * « Ce que je remarque » — l'etat global.
   *
   * Un recensement du corpus, pas un bulletin. Il repond a « qu'est-ce que ce
   * journal contient », jamais a « comment vas-tu ». Le sujet de chaque ligne
   * est un MOT ; la personne n'y est jamais sujet.
   *
   * Le plancher est teste ICI, avant tout calcul : une regle qui ne vit que
   * dans l'interface finit toujours par etre contournee.
   */
  'GET /api/remarque': ({ query, userId }) => {
    const s = getSettings(userId);
    const { rows, series: ser, carnet } = series(userId);
    const t = today();
    const note = getEntry(t, userId)?.note ?? null;
    const reference = ser.length ? ser[ser.length - 1].reference : null;
    const floor = floorState(note, reference, s);
    if (floor.floored) return { floored: true, floor };

    const f = String(query.fenetre ?? 'tout');
    const j = f === '30' ? 30 : f === '90' ? 90 : f === '365' ? 365 : null;
    const since = j ? addDays(t, -j) : null;
    const anchors = allAnchors(userId);
    const G = buildGraph(rows, anchors, { since, carnet });

    return {
      ...G,
      fenetre: f,
      // Les journees ECRITES qui portent aussi une note, pas toutes les journees
      // notees : « 425 écrites · 1700 notées » posait deux populations
      // differentes sous deux etiquettes voisines, ce que cet ecran existe
      // precisement pour empecher.
      notees: rows.filter(r => r.text && r.text.trim() && r.note !== null
                            && (!since || r.date >= since)).length,
      bouge: G.assez ? deplacements(rows, anchors, carnet, t) : [],
      carnetNotes: carnet.slice(-3).reverse()
    };
  },

  /**
   * Le dossier d'un theme.
   *
   * `nom` est verifie contre l'amas trouve par son id : les amas sont
   * renumerotes a chaque construction du graphe, donc un identifiant seul,
   * garde dans un lien ou dans l'historique du navigateur, designerait un jour
   * un autre theme sans que rien ne le signale.
   */
  'GET /api/theme': ({ query, userId }) => {
    const s = getSettings(userId);
    const { rows, series: ser, byDate, carnet } = series(userId);
    const t = today();
    const note = getEntry(t, userId)?.note ?? null;
    const reference = ser.length ? ser[ser.length - 1].reference : null;
    const floor = floorState(note, reference, s);
    if (floor.floored) return { floored: true, floor };

    const f = String(query.fenetre ?? 'tout');
    const j = f === '30' ? 30 : f === '90' ? 90 : f === '365' ? 365 : null;
    const since = j ? addDays(t, -j) : null;
    const G = buildGraph(rows, allAnchors(userId), { since, carnet });
    if (!G.assez) return { assez: false, jours: G.jours, minimum: G.minimum };

    const id = Number(query.amas);
    const amas = G.amas.find(a => a.id === id);
    if (!amas) return { perime: true };
    if (query.nom && amas.nom !== String(query.nom)) return { perime: true, nom: amas.nom };

    const membres = G.noeuds.filter(n => n.amas === id);
    const mots = new Set(membres.map(n => n.mot));

    // Les journees ou au moins un mot du theme apparait. On repart du texte :
    // `n.dates` n'expose que les six dernieres, de quoi ouvrir le Miroir, pas de
    // quoi lister.
    const dedans = rows
      .filter(r => r.text && r.text.trim() && (!since || r.date >= since))
      .map(r => ({ r, hits: [...new Set(tokenize(r.text))].filter(m => mots.has(m)) }))
      .filter(x => x.hits.length)
      .map(x => ({
        date: x.r.date, note: x.r.note ?? null,
        delta: byDate.get(x.r.date)?.delta ?? null,
        mots: x.hits,
        extrait: x.r.text.slice(0, 260)
      }))
      .reverse();

    // Les notes du carnet qui contiennent un mot du theme. Rendues ENTIERES, et
    // jamais melangees aux journees : aucune moyenne, aucun ecart, et le mot
    // « jours » n'apparait pas a cote d'elles.
    const notes = carnet
      .filter(c => tokenize(c.texte).some(m => mots.has(m)))
      .map(c => ({ ...c, mots: [...new Set(tokenize(c.texte))].filter(m => mots.has(m)) }))
      .reverse();

    const idx = new Map(G.noeuds.map((n, i) => [i, n]));
    const liens = G.liens
      .filter(l => idx.get(l.s)?.amas === id && idx.get(l.t)?.amas === id)
      .map(l => ({
        a: idx.get(l.s).mot, b: idx.get(l.t).mot, n: l.jours ?? null,
        ja: idx.get(l.s).jours, jb: idx.get(l.t).jours, force: l.force
      }))
      .sort((x, y) => y.force - x.force)
      .slice(0, 12);

    return {
      amas, membres, liens, jours: dedans, notes,
      fenetre: f, minNotees: G.minNotees,
      moyenneGlobale: G.moyenneGlobale,
      carnetTotal: carnet.length
    };
  },

  /*
   * LES NOTES, AVEC CE QUI EN RESSORT.
   *
   * Une note collee fait souvent trois mille signes. Deroulees, dix d'entre
   * elles remplissent quinze ecrans, et l'on ne peut plus retrouver celle qu'on
   * cherche -- une liste ou rien ne se distingue n'est pas une liste, c'est un
   * mur.
   *
   * On calcule donc pour chacune les quelques termes qui pesent (le meme
   * lexique que partout ailleurs, jamais un lexique a part), et le theme
   * dominant qui lui donne son icone. Ca ne resume pas la note -- le resume
   * serait une reformulation, et ses mots lui appartiennent : ca dit seulement
   * de quoi elle parle, pour qu'on sache laquelle ouvrir.
   */
  'GET /api/carnet': ({ userId }) => ({
    notes: allCarnet(userId).map(n => ({ ...n, ...quoiDedans(n.texte) })),
    compte: countCarnet(userId)
  }),

  /**
   * CE QUE LE COMPAGNON A LU.
   *
   * Une seule question : « qu'est-ce qu'il sait de moi ? ». Elle se pose, et
   * jusqu'ici rien n'y repondait -- les notes rangees depuis la conversation
   * disparaissaient dans une table que rien n'affichait en entier.
   *
   * Trois populations, jamais melangees, parce qu'elles ne veulent pas dire la
   * meme chose : les JOURNEES ecrites (ce qu'il a vecu et note), les MESSAGES
   * du fil (ce qu'ils se sont dit), les NOTES rangees (ce qu'il a apporte
   * d'ailleurs). Une seule addition des trois et le compte de journees, qui
   * sert de denominateur a toute la carte, cesserait de vouloir dire quelque
   * chose.
   */
  'GET /api/contexte': ({ userId }) => {
    const { rows, carnet } = series(userId);
    const msg = db.prepare(
      "SELECT COUNT(*) t, COUNT(DISTINCT date) j FROM messages WHERE user_id = ? AND role = 'user'"
    ).get(userId);
    const ecrites = rows.filter(r => r.text && r.text.trim()).length;
    return {
      notes: carnet,
      compte: countCarnet(userId),
      journal: { jours: rows.length, ecrites,
                 premier: rows[0]?.date ?? null, dernier: rows.at(-1)?.date ?? null },
      fil: { messages: msg.t, jours: msg.j },
      memoire: getSettings(userId).memoryDays
    };
  },

  /**
   * Ecrire dans le carnet. La validation est ICI et pas dans une consigne.
   *
   * `jour` et `quand` s'excluent : une date connue OU les mots de la personne
   * quand elle ne l'est pas. Les garder tous les deux ferait deux verites sur
   * la meme note, et l'affichage devrait en choisir une.
   */
  'POST /api/carnet': ({ body, userId }) => {
    const rendre = () => ({ notes: allCarnet(userId), compte: countCarnet(userId) });

    if (body.delete) { deleteCarnet(Number(body.delete), userId); invalidate(userId); return rendre(); }

    const texte = String(body.texte ?? '').trim();
    if (!texte) return { error: 'Rien à ajouter.' };
    if (texte.length > 4000) {
      return { error: "Trop long pour une note (4000 caractères). Pour un bloc entier, passe par « Coller des notes déjà écrites » dans Réglages : il découpe par date." };
    }

    let jour = body.jour ? String(body.jour) : null;
    if (jour && !/^\d{4}-\d{2}-\d{2}$/.test(jour)) return { error: 'Date invalide : il faut AAAA-MM-JJ.' };
    if (jour && jour > today()) return { error: "Cette date est dans le futur." };
    // Exclusifs : une date connue, ou des mots a la place. Jamais les deux.
    const quand = jour ? null : (String(body.quand ?? '').trim().slice(0, 60) || null);

    if (body.id) {
      if (!updateCarnet(Number(body.id), { texte, jour, quand }, userId)) return { error: 'Note introuvable.' };
    } else {
      addCarnet({ texte, jour, quand, source: body.source === 'colle' ? 'colle' : 'saisie', userId });
    }
    invalidate(userId);
    return rendre();
  },

  /**
   * LA LECTURE : ce que le compagnon comprend du fonctionnement.
   *
   * GET rend ce qui est en base, avec de quoi savoir s'il faut relancer. Une
   * lecture est perimee quand des journees ont ete ecrites APRES la derniere
   * qu'elle a vue -- pas quand elle est vieille. Une lecture faite il y a un
   * mois sur un journal auquel on n'a rien ajoute est toujours juste, et la
   * relancer couterait des jetons pour rendre exactement la meme chose.
   */
  /*
   * « MOI » : ce que la vue simplifiee a besoin de savoir en plus du calendrier.
   *
   * Le calendrier et la journee ouverte viennent deja de /api/mirror -- les
   * redemander ici ferait deux sources pour la meme case de grille, et un jour
   * elles divergeraient. Cette route ne rend donc que ce qui lui manque : les
   * PISTES de la fenetre choisie, et les ECARTS que le serveur sait calculer.
   *
   * Les ecarts ne passent PAS par le modele. Ils sont mesures ici, phrase
   * comprise -- « LE MODELE CHOISIT LE FAIT, LE SERVEUR POSSEDE LE NOMBRE ».
   * C'est aussi pour ca qu'ils s'affichent meme quand aucune lecture n'a
   * jamais tourne : ils ne coutent rien et ne dependent de personne.
   */
  'GET /api/moi': ({ userId }) => {
    const { rows, series: ser } = series(userId);
    const l = getLecture(userId);
    // Les mieux établies d'abord (p), et non plus les plus gros écarts : trier
    // par |écart| mettait en tête le plus petit groupe, le plus extrême par hasard.
    const ecarts = ecartsDe(userId);
    const dernier = ser.length ? ser[ser.length - 1] : null;
    // La même série que /api/state : depuis aujourd'hui s'il est noté, sinon
    // depuis hier. `streak(ser)` sans date rendait 0 sur 1732 jours notés.
    const auj = today();
    return {
      pistes: l?.contenu?.pistes ?? [],
      themes: (l?.contenu?.themes ?? []).map(t => ({ nom: t.nom, quoi: t.quoi, intensite: t.intensite })),
      synthese: l?.contenu?.synthese ?? null,
      fait_le: l?.fait_le ?? null,
      lue: !!l,
      ecarts,
      resume: {
        jours: rows.length,
        ecrites: rows.filter(r => r.text && r.text.trim()).length,
        reference: dernier?.reference ?? null,
        serie: streak(ser, getEntry(auj, userId)?.note != null ? auj : addDays(auj, -1))
      }
    };
  },

  /* ---------- la passerelle vers une application locale ----------
     Creer la cle et la retirer se font depuis la session, comme tout le reste
     des reglages. C'est la LECTURE de /api/passerelle/attente qui se passe de
     session : elle est appelee par un programme, pas par un navigateur. */
  /*
   * « SYNCHRONISER » QUAND L'APPLICATION N'EST PAS À PORTÉE.
   *
   * Le site ne peut rien pousser vers la machine de Machi Tool : elle n'a pas
   * d'adresse joignable depuis Internet. Depuis un téléphone, un autre poste,
   * ou quand le serveur local ne répond pas, la demande se DÉPOSE ici et Machi
   * Tool la ramasse à son prochain relevé (quelques minutes). Le chemin direct
   * — le navigateur qui interroge 127.0.0.1 — reste le plus rapide et passe
   * d'abord ; celui-ci est le filet.
   */
  'POST /api/passerelle/synchro': ({ userId }) => ({
    demande_le: synchroDemandee(userId),
    // De quoi écrire une phrase juste à l'écran, sans supposer l'intervalle.
    delai_max_min: 10
  }),
  'POST /api/passerelle/cle': ({ userId }) => ({ cle: poserCle(userId) }),
  'DELETE /api/passerelle/cle': ({ userId }) => { retirerCle(userId); return { ok: true }; },

  /*
   * LE CONNECTEUR — sa clé, et ce qui est déjà entré par là.
   *
   * La clé se relit dans Réglages, comme celle de la passerelle : il faut
   * pouvoir la recopier dans les réglages d'un service tiers, et une clé qu'on
   * ne peut plus voir est une clé qu'on refait à chaque fois. `publicSettings`
   * ne retire que la clé API ; celle-ci voyage donc avec les réglages, vers la
   * session déjà ouverte et elle seule.
   */
  'GET /api/connecteur': ({ userId }) => ({
    posee: connecteur.cleExiste(userId),
    /* COMBIEN DE NOTES SONT DÉJÀ ENTRÉES PAR LÀ. Sans ce compte, une personne
       qui a branché un connecteur ne sait pas s'il a jamais servi — et une
       porte dont on ignore si elle s'ouvre finit par rester ouverte. */
    notes: allCarnet(userId).filter(n => n.source === 'connecteur').length,
  }),
  'POST /api/connecteur/cle': ({ userId }) => ({ cle: connecteur.poserCle(userId) }),
  'DELETE /api/connecteur/cle': ({ userId }) => { connecteur.retirerCle(userId); return { ok: true }; },

  /*
   * DE QUOI ALLER CHERCHER LE DIGEST DIRECTEMENT SUR LA MACHINE.
   *
   * Le navigateur, qui tourne sur le meme poste que Machi Tool, peut tirer le
   * digest du jour de 127.0.0.1 quand on ouvre une journee encore ouverte --
   * sans attendre le prochain envoi automatique. Il lui faut pour cela la MEME
   * cle que la passerelle (celle que Machi Tool presente deja), et l'adresse
   * locale. Cette route est DERRIERE le verrou : seule la personne connectee, sur
   * sa propre machine, recoit sa propre cle. Elle ne sort jamais autrement.
   */
  'GET /api/passerelle/local': ({ userId }) => ({
    cle: getSettings(userId).passerelleCle || '',
    url: 'http://127.0.0.1:7373'
  }),

  /*
   * LA CONSOMMATION DE JETONS DANS LE TEMPS. Une courbe, par heure (48 dernières)
   * ou par jour (30 derniers). De quoi voir d'un coup où ça a coûté, sans ouvrir
   * une facture — l'enveloppe reste une jauge, pas un compte.
   */
  /*
   * LE PROFIL D'UN ÉCHANGE, CETTE SEMAINE ET LA PRÉCÉDENTE. C'est ce qui dit
   * si une optimisation a servi : le total du mois, lui, monte avec l'usage.
   */
  'GET /api/usage/profil': ({ userId }) => profilUsage(userId),

  /*
   * QUATRE FENÊTRES, ET LA MESURE SE CHOISIT À L'ÉCRAN.
   *
   * Le serveur rend les quatre mesures sur la même série — volume, jetons par
   * échange, dollars par échange, part du cache. Les recalculer par un
   * aller-retour à chaque clic ferait payer un changement d'axe au prix d'une
   * requête, pour des données déjà là.
   */
  'GET /api/usage/serie': ({ query, userId }) =>
    serieUsage(userId, FENETRES[query.grain] ? query.grain : 'jour'),

  /* ---------- quantified self : ce qui est arrive, et par quel tuyau ----------
   *
   * L'inventaire AVANT le journal, et c'est l'ordre qui compte : deux series
   * presque identiques (`pas` et `pas_jour`) sautent aux yeux dans un
   * inventaire et se noient dans une liste d'envois. La question qu'on se pose
   * en ouvrant l'onglet est « qu'est-ce que le site croit savoir ? », pas
   * « qu'est-ce qui est arrive a 14h07 ? ».
   */
  'GET /api/qs': ({ userId }) => {
    const series = inventaireMesures(userId).map(x => ({
      ...x,
      moyenne: x.moyenne == null ? null : Math.round(x.moyenne * 100) / 100,
      derniere: derniereMesure(x.source, x.cle, userId)
    }));
    return {
      series,
      total: series.reduce((n, x) => n + x.n, 0),
      journal: journalQS(userId),
      // La cle est la meme que celle de la lecture : un seul secret a coller
      // dans l'application qui envoie, un seul a revoquer si elle fuit.
      cle: !!getSettings(userId).passerelleCle
    };
  },

  /*
   * TOUT CE QUI EST ARRIVE, AVEC SES VALEURS.
   *
   * `GET /api/qs` sert la console de Reglages : elle repond « quelles series
   * existent, et est-ce que ca rentre ». Celle-ci repond a une autre question,
   * qui est celle de quelqu'un qui regarde SES donnees : « qu'est-ce qu'il y a
   * dedans ». D'ou les points eux-memes, et les digests d'activite tels
   * qu'envoyes.
   *
   * Les digests ne se lisaient que par la cle, c'est-a-dire depuis
   * l'application qui les envoie -- jamais depuis le site. Ils arrivaient donc
   * et n'etaient visibles nulle part.
   */
  'GET /api/qs/contenu': ({ query, userId }) => {
    const jours = Math.max(7, Math.min(365, Number(query?.jours) || 60));
    const fin = today();
    const debut = addDays(fin, -jours + 1);
    /*
     * LE JOUR REGARDE, ET PAS LE DERNIER RECU.
     *
     * Le bloc decrivait toujours la derniere journee arrivee, ou qu'on soit
     * dans le calendrier. Ouvert au 2 septembre, il annoncait « la derniere
     * journee recue · 1 sep » et affichait la nuit du 1er sous le titre du 2 :
     * a cote de « rien n'a ete dit ce jour-la », la page racontait deux
     * journees differentes en meme temps.
     *
     * On decrit donc LE jour demande. Quand rien n'est arrive ce jour-la, on le
     * dit -- c'est une information, pas un trou a combler avec la journee
     * d'a cote.
     */
    const jourVise = /^\d{4}-\d{2}-\d{2}$/.test(String(query?.jour ?? ''))
      ? String(query.jour) : fin;

    const par = new Map();
    for (const m of mesuresEntre(debut, fin, userId)) {
      const k = `${m.source} ${m.cle}`;
      if (!par.has(k)) par.set(k, { source: m.source, cle: m.cle, unite: m.unite ?? null, points: [] });
      par.get(k).points.push({ date: m.date, valeur: m.valeur, texte: m.texte });
    }
    /*
     * LES LIENS SONT CALCULES SUR TOUT L'HISTORIQUE, PAS SUR LA FENETRE.
     *
     * Une correlation demande vingt journees appariees au minimum. La calculer
     * sur les trente derniers jours la rendrait a la fois fragile et dependante
     * du reglage de la fenetre -- « je passe de 30 a 90 jours et un lien
     * apparait » est exactement ce qu'un lien ne doit pas faire. La fenetre
     * regle ce qu'on REGARDE, pas ce qu'on calcule.
     */
    const { liens: trouves } = liensDe(userId);

    const series = [...par.values()].map(s => {
      const v = s.points.map(p => p.valeur).filter(x => x != null);
      const tri = [...v].sort((a, b) => a - b);
      const med = tri.length
        ? (tri.length % 2 ? tri[(tri.length - 1) / 2] : (tri[tri.length / 2 - 1] + tri[tri.length / 2]) / 2)
        : null;
      // Le dernier point qui porte QUELQUE CHOSE : une série de texte
      // (« premiere_activite : 08:23 ») en a un, et « 08:23 » est ce qu'on veut
      // voir. Ne chercher que du numérique la laissait vide.
      const dernier = [...s.points].reverse().find(p => p.valeur != null || p.texte) ?? null;
      // Le lien du jour meme passe devant celui du lendemain, comme a cote de
      // la journee : deux vues du meme fait doivent dire la meme chose.
      const pour = trouves.filter(l => l.source === s.source && l.cle === s.cle)
                          .sort((a, b) => a.decalage - b.decalage);
      return {
        ...s,
        n: s.points.length,
        bas: v.length ? Math.min(...v) : null,
        haut: v.length ? Math.max(...v) : null,
        // La moyenne sert d'echelle au trace, pas de verite sur la personne.
        moyenne: v.length ? Math.round(v.reduce((a, b) => a + b, 0) / v.length * 100) / 100 : null,
        /*
         * LA MEDIANE, ET PAS SEULEMENT LA MOYENNE. C'est elle qui sert de
         * repere sur la courbe et qui decide du COTE d'une valeur -- la meme
         * convention qu'a cote de la journee, pour que « au-dessus de » veuille
         * dire la meme chose aux deux endroits.
         */
        mediane: med == null ? null : Math.round(med * 100) / 100,
        /*
         * UN ROUAGE DE LA NUIT OU DE L'ARCHÉTYPE. Il a déjà été dit plus haut,
         * en phrase ; sa carte se replie plutôt que de répéter. Il ne disparaît
         * pas : une mesure arrivée a le droit d'être vue.
         */
        detail: estDetail(s.cle),
        // Pour une série de texte : combien de valeurs DIFFERENTES. Une seule
        // sur quarante jours dit que la mesure est constante, donc muette.
        distinctes: new Set(s.points.map(p => p.texte).filter(Boolean)).size,
        dernier,
        cote: med == null || dernier?.valeur == null ? null
          : dernier.valeur === med ? 'pile' : dernier.valeur > med ? 'haut' : 'bas',
        lien: pour[0] ?? null
      };
    }).sort((a, b) => b.n - a.n || a.cle.localeCompare(b.cle));

    /*
     * LA RECEPTION. « Quatre series » ne dit pas si l'application envoie
     * encore. Un branchement casse se voit ici, et nulle part ailleurs : le
     * dernier jour recu, et combien de jours sur la fenetre en portent.
     */
    const joursAvecMesure = new Set();
    for (const s of par.values()) for (const p of s.points) joursAvecMesure.add(p.date);
    const jourDActivite = new Set(activiteJours(userId, 400).map(j => j.date));
    const couverts = new Set([...joursAvecMesure, ...[...jourDActivite].filter(d => d >= debut && d <= fin)]);
    const dernierJour = couverts.size ? [...couverts].sort().at(-1) : null;

    return {
      depuis: debut, jusqu_au: fin, jours,
      series,
      reception: {
        couverts: couverts.size,
        attendus: jours,
        dernier: dernierJour,
        // Le silence en jours, plutot qu'une date a soustraire de tete.
        depuis_jours: dernierJour
          ? Math.round((Date.parse(`${fin}T00:00:00Z`) - Date.parse(`${dernierJour}T00:00:00Z`)) / 86400000)
          : null
      },
      // Le digest est garde tel quel en base : on le rend parse, pas reformate.
      // Sa forme appartient a l'application qui l'envoie, pas a ce site.
      /*
       * `activiteJours` REND DEJA LE DIGEST RELU. Le reparser le faisait
       * echouer sur un objet, et chaque journee ressortait « illisible » alors
       * qu'elles etaient toutes bonnes. On accepte quand meme la chaine, au
       * cas ou la base porte une ligne ecrite avant ce parsage.
       */
      /*
       * LA NUIT ET LA FORME DU JOUR, calculées sur la fenêtre regardée.
       *
       * Elles ne sortent pas d'une série de plus : elles répondent aux deux
       * questions qu'on se pose vraiment devant ces chiffres — « j'ai mal
       * dormi ? » et « ma journée est passée où ? ». Sur LE JOUR REGARDÉ, et
       * sur aucun autre.
       */
      ...(() => {
        const tous = [...par.values()].flatMap(s2 => s2.points.map(p => ({
          date: p.date, cle: s2.cle, valeur: p.valeur, texte: p.texte, unite: s2.unite
        })));
        const duJour = tous.filter(x => x.date === jourVise);
        const act = activiteDuJour(jourVise, userId);
        /*
         * `recu` DIT S'IL EST ARRIVE QUELQUE CHOSE, et il se calcule sur les
         * deux sources : la montre peut avoir envoyé sans Machi Tool, ou
         * l'inverse. Sans lui, une journée vide et une journée jamais reçue
         * s'affichent pareil — or l'une dit « tu n'as rien fait » et l'autre
         * « on ne sait pas », ce qui n'est pas du tout la même chose.
         */
        if (!duJour.length && !act) {
          return { jourLu: jourVise, recu: false,
                   nuit: null, archetype: null, usage: null, jour: null, jourActivite: null };
        }
        /*
         * `usage` PART AVEC L'ARCHETYPE, ET SORT DU MEME COMPTAGE.
         *
         * L'archetype nomme la forme de la journee en un mot ; l'usage dit de
         * quoi elle etait faite, famille par famille. Recalculer l'un des deux
         * ailleurs, plus tard, ferait deux comptages qui peuvent diverger -- et
         * une etiquette qui contredit ses propres chiffres est pire qu'une
         * etiquette seule. `jour` sort du meme comptage, pour la meme raison.
         */
        return { jourLu: jourVise, recu: true,
                 nuit: nuitDe(duJour, tous),
                 archetype: archetypeDe(duJour, tous), usage: usageDuJour(duJour),
                 // Les quelques chiffres qui font les puces : le temps d'écran,
                 // où il est passé, le rythme. Chacun avec son écart à SA normale.
                 jour: chiffresDuJour(duJour, tous),
                 /*
                  * LE DIGEST DU JOUR PART AVEC, RELU.
                  *
                  * `activite` n'en porte que soixante ; une journée plus
                  * ancienne serait ouverte sans rien à montrer alors que la
                  * base l'a. Une requête ciblée coûte une ligne et vaut pour
                  * toute la profondeur de l'historique.
                  */
                 jourActivite: act
                   ? { date: act.date, recu_le: act.recu_le, digest: act.digest,
                       lu: lireDigest(act.digest) }
                   : null };
      })(),

      /*
       * EST-CE QUE C'EST A JOUR ?
       *
       * `reception` répond « quels jours sont couverts » — c'est la DONNÉE.
       * Ici on répond « quand la machine a-t-elle parlé pour la dernière
       * fois », ce qui est la LIAISON, et les deux se cassent séparément : une
       * passerelle muette depuis deux jours laisse un historique parfaitement
       * couvert jusqu'à avant-hier. Sans cette ligne, une journée vide se lit
       * comme « je n'ai rien fait » alors qu'elle veut dire « rien n'est
       * arrivé ».
       */
      synchro: (() => {
        const ts = derniereSynchro(userId);
        return {
          recu_le: ts,
          // En minutes : l'écran choisit lui-même s'il dit « il y a 20 min »
          // ou « il y a deux jours ». Le serveur ne met pas en français une
          // durée dont il ne sait pas comment elle sera affichée.
          depuis_min: ts ? Math.max(0, Math.round((Date.now() - Date.parse(ts)) / 60000)) : null,
          dernierJour,
          // La version de l'application qui a parlé en dernier : c'est elle qui
          // dit si « demande déposée » a une chance d'être lue.
          version: versionMachiTool(userId)
        };
      })(),

      /*
       * CHAQUE JOUR PART AVEC SON RÉSUMÉ.
       *
       * La ligne qui referme un digest disait « 7 champs ». Sept champs de
       * quoi ? Elle dit maintenant ce qu'il y a dedans — combien d'écran, où
       * c'est passé, à quel rythme — et le brut reste derrière le clic, entier,
       * pour qui veut vérifier.
       */
      /*
       * LA LISTE EST LEGERE. LE POIDS NE PART QUE POUR LE JOUR REGARDE.
       *
       * Elle portait, pour CHACUNE des soixante journees, le digest brut ET sa
       * version lue : 11 Ko + 32 Ko par jour, 2,7 Mo au chargement de la page.
       * La page n'en lisait rien -- elle compte la longueur de cette liste, et
       * rien d'autre. Le brut et le lu qu'elle affiche viennent de
       * `jourActivite`, plus bas, qui ne concerne QUE le jour ouvert.
       *
       * Deux megaoctets et demi traverses et jetes a chaque ouverture, pour
       * calculer un nombre. Sur une connexion lente c'est une page qui ne
       * s'ouvre pas ; rechargee en boucle, c'est un onglet qui meurt.
       *
       * ET « lu » EST PLUS GROS QUE LE BRUT, ce qui dit qu'il ne resume rien :
       * 32 Ko contre 11. Il est ecrit pour etre lu par un humain sur UNE
       * journee -- ce qu'il fait tres bien -- pas pour partir soixante fois.
       */
      activite: activiteJours(userId, 60).map(j => ({
        date: j.date, recu_le: j.recu_le, resume: resumeDuJour(mesuresDuJour(j.date, userId))
      }))
    };
  },

  'POST /api/qs/oublier': ({ body, userId }) => {
    const { source, cle } = body ?? {};
    if (!source || !cle) return { error: 'source et clé requises' };
    // Une integration ratee doit pouvoir s'annuler. Sans ca, un premier essai
    // qui envoie des minutes la ou on voulait des heures pollue la serie pour
    // toujours, et la seule issue est d'en creer une deuxieme a cote.
    return { retirees: oublierMesure(source, cle, userId) };
  },

  'POST /api/qs/journal/vider': ({ userId }) => ({ vides: viderJournalQS(userId) }),

  /* ---------- le rapport depuis la dernière séance ---------- */

  'GET /api/rapport-seance/debut': ({ userId }) => debutDuRapport(userId, jourVecu(userId)),

  /*
   * LE RELEVÉ, À RELIRE AVANT D'IMPRIMER. Le PDF, lui, se fabrique dans le
   * navigateur à partir de ce que la personne a gardé (web/pdf.js).
   */
  'GET /api/rapport-seance': async ({ query, userId }) => {
    const fin = jourVecu(userId);
    const debut = /^\d{4}-\d{2}-\d{2}$/.test(String(query?.depuis ?? ''))
      ? String(query.depuis) : debutDuRapport(userId, fin).debut;
    if (debut > fin) return { error: 'la date de départ est dans le futur' };
    const liste = unites(messagesDuRapport(userId, debut, fin));
    let choisis, choix = 'automatique', pourquoi = null;
    const s = getSettings(userId);
    if (liste.length && s.chatBackend === 'anthropic') {
      try {
        const r = await choisirAvecLeModele(liste, s);
        choisis = r.numeros;
        choix = 'modele';
        recordUsage(userId, r.modele, r.usage.input, r.usage.output, r.usage.cacheLu, r.usage.cacheEcrit, 'rapport');
      } catch (err) {
        pourquoi = String(err?.message ?? err).slice(0, 200);
      }
    }
    if (!choisis) choisis = choixParDefaut(liste);
    return {
      debut, fin, choix, pourquoi, lues: liste.length,
      jours: assembler({ debut, fin, liste, choisis,
                         notes: notesDuRapport(userId, debut, fin),
                         reperes: reperesDuRapport(userId, debut, fin) })
    };
  },

  /* ---------- le suivi : les séances, et le compte rendu ---------- */

  'GET /api/seances': ({ userId }) => ({ seances: allSeances(userId) }),

  'POST /api/seances': ({ body, userId }) => {
    const { id, date, praticien, apporter, supprimer } = body ?? {};
    if (supprimer && id) return { supprimee: deleteSeance(id, userId) };
    if (id) {
      const patch = {};
      for (const k of ['date', 'praticien', 'apporter']) if (k in (body ?? {})) patch[k] = body[k];
      if ('date' in patch && !/^\d{4}-\d{2}-\d{2}$/.test(String(patch.date))) return { error: 'date invalide' };
      const s = updateSeance(id, patch, userId);
      return s ? { seance: s } : { error: 'séance introuvable' };
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(String(date ?? ''))) return { error: 'date invalide' };
    return { seance: addSeance({ date, praticien, apporter, userId }) };
  },

  /*
   * LE COMPTE RENDU. Aucun appel a un modele -- voir l'en-tete de
   * server/compte-rendu.js pour les trois raisons. Ici, on se contente de
   * poser devant lui tout ce que la base sait, et il compte.
   *
   * L'intervalle se calcule AVANT d'aller chercher les motifs : ils se lisent
   * sur deux fenetres (celle-ci et la precedente, de meme longueur), et il faut
   * connaitre les bornes pour les demander.
   */
  /**
   * LE DOCUMENT D'UN RENDEZ-VOUS, EN UN SEUL APPEL.
   *
   * Deux frises, et elles ne répondent pas à la même question. La première va
   * de la naissance à aujourd'hui : c'est le CONTEXTE, les faits que la
   * personne a posés elle-même. La seconde tient sur trente jours et montre
   * ce qui s'est dit et ce qui s'est mesuré, jour par jour.
   *
   * TOUT EST DÉJÀ CALCULÉ AILLEURS, et c'est voulu : la frise vient de la même
   * route que l'écran, les nuits de `nuits()`, les signes de `veilleDuJour`.
   * Un document qui recalculerait ses chiffres à sa façon finirait par ne plus
   * dire la même chose que l'application dont il sort — et c'est le document
   * qu'on emporte, donc c'est lui qui aurait tort devant quelqu'un.
   */
  /**
   * RELIRE LES PASSAGES SIGNALÉS — le lot part, et on n'attend pas.
   *
   * Il ne juge que ce qui n'a pas encore de verdict : un jugement est payé, et
   * il ne changera pas tant que le passage ne change pas. Relancer sur un
   * journal déjà relu ne repose donc rien et ne coûte rien.
   */
  'POST /api/veille/juger': async ({ userId }) => {
    const s = getSettings(userId);
    if (s.veilleLot?.id) return { deja: true, lot: s.veilleLot };
    const dates = series(userId).rows.map(r => r.date);
    const aJuger = passagesSansVerdict(dates, userId);
    if (!aJuger.length) return { n: 0, message: 'Tous les passages signalés ont déjà été relus.' };
    const lot = await lancerLotVeille(aJuger, s);
    setSettings({ veilleLot: { id: lot.id, n: lot.n, le: Date.now() },
                  veilleLotErreur: null }, userId);
    return { n: lot.n, lot: lot.id, reste: aJuger.length >= MAX_PAR_LOT };
  },

  /** Où en est la relecture. Appelée en passant, jamais en boucle. */
  'GET /api/veille/jugement': async ({ userId }) => {
    const s = getSettings(userId);
    const comptes = comptesVerdicts(userId);
    if (!s.veilleLot?.id) return { enCours: false, comptes, sens: SENS_VERDICT,
                                   erreur: s.veilleLotErreur ?? null };
    try {
      const dates = new Map();
      for (const r of series(userId).rows)
        for (const m of messagesForDate(r.date, userId)) dates.set(m.id, r.date);
      const r = await releverLotVeille(s.veilleLot.id, s, { userId, dates });
      if (!r.pret) return { enCours: true, etat: r.etat, n: s.veilleLot.n, comptes, sens: SENS_VERDICT };
      setSettings({ veilleLot: null }, userId);
      invalidate(userId);
      return { enCours: false, poses: r.poses, illisibles: r.illisibles,
               comptes: comptesVerdicts(userId), sens: SENS_VERDICT };
    } catch (err) {
      // Même règle que pour la lecture : on ne jette le lot que s'il est
      // vraiment fini. Une coupure de trois secondes perdrait un lot déjà payé.
      if (err?.lotFini) setSettings({ veilleLot: null,
        veilleLotErreur: String(err.message).slice(0, 200) }, userId);
      return { enCours: !err?.lotFini, erreur: String(err.message).slice(0, 200), comptes };
    }
  },

  /**
   * LA FRISE ET L'ANNÉE, EN UN FICHIER QU'ON PEUT DONNER À LIRE.
   *
   * Pour itérer sur le dessin avec de vraies données : une frise se règle sur
   * un vrai parcours, pas sur sept repères inventés qui tombent tous bien.
   *
   * `phrases=0` REMPLACE CHAQUE CITATION PAR SA LONGUEUR. C'est la version qui
   * suffit à travailler la mise en page — ce qui compte pour un dessin, c'est
   * combien de signes une ligne doit porter, pas ce qu'elle raconte. Elle
   * existe pour qu'on n'ait pas à choisir entre « aider quelqu'un à régler son
   * écran » et « lui donner son journal à lire ».
   */
  'GET /api/export/frise': ({ query, userId }) => {
    const jours = Math.max(7, Math.min(400, parseInt(query?.jours ?? '30', 10) || 30));
    const phrases = query?.phrases === '1';
    const rdv = routes['GET /api/rendez-vous']({ query: { jours: String(jours) }, userId });
    const muet = t => t == null ? null : (phrases ? t : `«${String(t).length} signes»`);
    return {
      genere_le: today(),
      avec_phrases: phrases,
      frise: rdv.frise,
      comptes: rdv.comptes,
      derniers: rdv.derniers.map(j => ({
        ...j,
        signes: j.signes.map(x => ({ ...x, extrait: muet(x.extrait) })),
        evoques: j.evoques.map(x => ({ ...x, extrait: muet(x.extrait) }))
      })),
      // La grille de l'année : c'est elle qui donne la densité réelle du
      // journal, et donc à quoi ressemble une frise qui n'est pas remplie.
      annee: series(userId).rows.map(r => ({ date: r.date, note: r.note ?? null,
                                             ecrit: !!(r.text && r.text.trim()) }))
    };
  },

  'GET /api/rendez-vous': ({ query, userId }) => {
    const jours = Math.max(7, Math.min(120, parseInt(query?.jours ?? '30', 10) || 30));
    const { byDate } = series(userId);
    const notes = new Map([...byDate].map(([d, x]) => [d, x?.note ?? null]));
    const derniers = joursDuRendezVous(userId, { jours, notes });
    return {
      fait_le: today(),
      jours,
      frise: routes['GET /api/frise']({ userId }),
      derniers,
      comptes: comptesDuRendezVous(derniers)
    };
  },

  'GET /api/compte-rendu': ({ query, userId }) => {
    const date = /^\d{4}-\d{2}-\d{2}$/.test(String(query?.date ?? '')) ? query.date : today();
    const entries = allEntries(userId);
    const seances = allSeances(userId);
    const iv = intervalle(seances, date, entries[0]?.date ?? null);

    const avantFin = iv.precedente ? addDays(iv.debut, -1) : null;
    const avantDebut = avantFin ? addDays(avantFin, -(iv.jours - 1)) : null;

    return {
      date,
      rendu: compteRendu({
        entries, seances,
        events: allEvents(userId),
        ancres: allAnchors(userId),
        motifs: motifsEntre(iv.debut, iv.fin, userId),
        motifsAvant: avantDebut ? motifsEntre(avantDebut, avantFin, userId) : [],
        amplitudes: amplitudes(userId)
      }, date)
    };
  },

  /*
   * LES FONCTIONNEMENTS : comment ça marche chez cette personne, en comptant.
   * Aucun modèle, aucune clé : tout se calcule ici, sur ce que la base tient
   * (notes, nuits, coucher, écran, mots absolus, mesures). C'est la carte
   * qu'un banc d'essai a jugée la plus juste ; voir server/fonctionnements.js.
   */
  /**
   * LES NUITS D'UNE PÉRIODE : coucher, lever, durée, et ce qui ne colle pas.
   * Lues dans l'activité du poste (server/nuits.js), le dit passant devant.
   */
  /*
   * RANGER TOUT LE JOURNAL SUR LES JOURNÉES VÉCUES.
   *
   * Une journée ne commence pas à minuit : elle commence au lever et finit au
   * coucher, souvent bien après minuit. Pendant des mois, aucune nuit n'est
   * arrivée (Machi Tool les calculait pour le mauvais jour), donc rien n'a
   * jamais été rangé : des soirées entières sont restées sur le lendemain.
   * Les nuits se relisent maintenant dans ce qui était déjà stocké — c'est ce
   * bouton qui reprend le journal entier, du premier jour au dernier.
   */
  'POST /api/nuits/ranger': ({ userId }) => rangerToutLeJournal(userId),

  'GET /api/nuits': ({ query, userId }) => {
    const jours = Math.max(7, Math.min(730, parseInt(query.jours ?? '90', 10) || 90));
    return { jours, nuits: nuits(userId, { jours }) };
  },

  'GET /api/fonctionnements': ({ query, userId }) => {
    const jours = Math.max(60, Math.min(730, parseInt(query.jours ?? '180', 10) || 180));
    return fonctionnementsDe(userId, jours);
  },

  /*
   * CE QUI A DE LA PRISE.
   *
   * La carte de la lecture entre dans le calcul : c'est elle qui donne « ce qui
   * vient avant ». Sans clé, sans lecture, la route répond quand même — les
   * comptages, les séries et les signes ne demandent que le journal ; seul le
   * déclencheur manque, et il manque en silence plutôt que de tout retenir.
   */
  /* Les suivis voyagent AVEC les prises : l'écran qui les montre est celui qui
     les règle, et un second appel pour deux cases à cocher ferait clignoter la
     carte entre les deux réponses. Ils sont posés dans `prisesDe`, à l'intérieur
     du cache — voir l'argument là-bas. */
  'GET /api/prises': ({ userId }) => prisesDe(userId),

  /*
   * CE QU'ELLE A DIT QU'ELLE SUIVAIT.
   *
   * Le moteur compte six familles qu'il sait reconnaitre. Il ne connait pas son
   * traitement, et il ne peut pas connaitre tout ce qui existe sans devenir un
   * catalogue de faux positifs. Ces routes sont la ou elle le lui dit.
   *
   * `invalidate` a CHAQUE ecriture, et ce n'est pas une precaution : le calcul
   * des prises est memoise par utilisateur (`_prises`), et la memoisation du
   * detecteur est clavee sur les familles declarees. Sans cet appel, on ajoute
   * un mot, la page se recharge, et rien n'a bouge -- on conclut que ca ne
   * marche pas.
   */
  'GET /api/suivis': ({ userId }) => ({ suivis: lesSuivis(userId) }),

  'POST /api/suivis': ({ body, userId }) => {
    const cle = String(body?.cle ?? '').trim();
    if (!cle) return { erreur: 'il faut dire de quoi il s’agit' };
    /* UNE CHOSE QU'ON NE SAIT PAS CHERCHER NE SE SUIT PAS -- et on le DIT.
       Rangee muette, elle apparaitrait dans la liste, cochee, sans jamais rien
       compter : la pire des deux erreurs, parce qu'elle se lit comme « il n'y
       en a pas eu ». */
    const dejaLa = FAMILLES.some(f => f.cle === cle);
    if (!dejaLa && !motsDuSuivi(body?.mots).length)
      return { erreur: 'il faut au moins un mot de trois lettres pour la retrouver dans tes journées' };
    const s = poserSuivi({ cle, nom: body?.nom, mots: body?.mots, genre: body?.genre,
                           actif: body?.actif ?? 1, demander: body?.demander ?? 0, userId });
    invalidate(userId);
    return { suivi: s, suivis: lesSuivis(userId) };
  },

  'DELETE /api/suivis': ({ body, query, userId }) => {
    const cle = String(body?.cle ?? query?.cle ?? '').trim();
    if (!cle) return { erreur: 'il faut dire lequel' };
    const fait = retirerSuivi(cle, userId);
    invalidate(userId);
    return { retire: fait, suivis: lesSuivis(userId) };
  },

  /*
   * TU RÉPONDS TOI-MÊME À LA QUESTION QU'IL VIENT DE POSER.
   *
   * Le compagnon estimait déjà où quelqu'un SEMBLE être (`relever_humeur`).
   * Ceci est l'autre moitié : ce que la personne dit d'elle, en un geste,
   * quand il demande « où tu en es ». Le relevé garde sa source, parce que les
   * deux n'ont pas été posés par le même juge — et c'est ce qui permet, plus
   * tard, de ne jamais présenter l'un pour l'autre.
   *
   * On refuse un relevé qui n'est pas une réponse à une vraie question : sans
   * ce garde-fou, n'importe quel appel poserait un chiffre sur n'importe quel
   * message, et l'amplitude de la journée compterait des points qui ne veulent
   * rien dire.
   */
  /*
   * OU QUELQU'UN EN EST, MAINTENANT — PAR DEUX CHEMINS.
   *
   * 1. IL REPOND A LA QUESTION. `messageId` designe la bulle qui l'a posee, et
   *    le serveur REVERIFIE qu'elle la posait : la page peut se tromper, ou
   *    etre modifiee.
   * 2. IL LE POSE DE LUI-MEME, sans qu'on lui ait rien demande. Mesure sur son
   *    propre journal, le compagnon ne formulait la question de facon
   *    reconnaissable que sur 1,6 % de ses messages -- attendre qu'il la pose,
   *    c'est ne jamais rien relever. Le bouton du champ de saisie ouvre la meme
   *    echelle a n'importe quel moment.
   *
   * UN RELEVE SPONTANE S'ACCROCHE QUAND MEME A UN MESSAGE, et ce n'est pas une
   * contrainte de base : c'est ce qui lui donne son contexte. « 3/10 » seul ne
   * dit rien ; « 3/10 pendant qu'on parlait de ca » se relit. D'ou le refus si
   * le fil est vide -- il n'y a alors aucun instant ou l'accrocher, et c'est la
   * note de la journee qui sert a ca.
   *
   * UN SEUL RELEVE PAR MESSAGE, sur les deux chemins. Tant que rien n'a ete
   * dit, c'est le meme instant : le relever deux fois ne mesure pas un ecart,
   * ca mesure deux clics.
   */
  'POST /api/releve': ({ body, userId }) => poserCeQuIlDit(body, userId),

  'GET /api/lecture': async ({ userId }) => {
    /*
     * ON RELEVE LE LOT EN PASSANT.
     *
     * Pas de `setInterval` qui interroge l'API toute la nuit : il couterait
     * plus d'appels que la lecture elle-meme n'en fait. On regarde quand
     * quelqu'un ouvre « Ma carte » -- c'est-a-dire exactement quand le resultat
     * sert a quelque chose.
     */
    await releverLecture(userId);
    const { rows } = series(userId);
    const ecrites = rows.filter(r => r.text && r.text.trim());
    const dernier = ecrites.at(-1)?.date ?? null;
    const l = getLecture(userId);
    /*
     * Le RETARD : combien de journees ecrites depuis la derniere que la lecture
     * a vue. C'est ce qui decide de relancer toute seule, et pas le simple fait
     * qu'une journee ait ete ajoutee -- ecrire tous les soirs declencherait
     * alors une relecture complete du corpus tous les soirs, pour un theme qui
     * n'aura pas bouge d'un cheveu.
     *
     * Le seuil ne suit plus une fenetre : il n'y en a plus qu'une, tout le
     * journal. Sept journees ecrites de plus, c'est le moment ou une nouvelle
     * lecture a une chance de dire autre chose -- en dessous, on paierait un
     * appel pour retrouver les memes themes.
     */
    /*
     * Le retard compte les journees ecrites ET les notes apportees depuis.
     *
     * Coller trois ans de carnet est l'evenement qui change le plus une carte,
     * et c'est exactement celui qui ne comptait pas : une note rangee n'est pas
     * une journee (c'est tout l'invariant du carnet), donc elle ne bougeait pas
     * le retard, donc la carte restait celle d'avant.
     *
     * Elles se comptent par leur date d'APPORT, pas par le jour dont elles
     * parlent : un souvenir de 1998 apporte ce soir est nouveau ce soir.
     */
    const notes = carnetRecent(l?.fait_le, userId);
    const retard = (l?.jusqu_au
      ? ecrites.filter(r => r.date > l.jusqu_au).length
      : ecrites.length) + notes;
    const SEUIL = 7;
    const refonte = lectureARefondre(userId);
    return {
      // La façon de lire a changé depuis cette lecture : elle est à refaire, en entier.
      refonte,
      version: l?.contenu?.version ?? null,
      // Une lecture faite avant la bascule vers « tout le journal » : elle
      // s'affiche, mais elle est perimee par construction.
      ancienne: !!l?.ancienne,
      /*
       * LES MOTIFS PROMUS SONT POSÉS SUR LA CARTE ICI, AU RENDU.
       *
       * Pas en base : la lecture stockée reste ce que le modèle a écrit. Un
       * nœud promu apparaît quand la carte part vers l'écran et disparaît si la
       * personne revient en arrière — donc une relecture ne l'efface pas, et
       * une promotion ne salit pas la lecture. Les deux objets gardent leur
       * nature, ce qui est la seule raison pour laquelle cette fonctionnalité
       * n'est pas « tous les motifs deviennent des nœuds » avec des étapes.
       *
       * L'injection passe AVANT `decorerCarte` : le nœud promu reçoit alors ses
       * journées décorées et ses extraits comme n'importe quel autre, et
       * `sensDesLiens` recompte ses flèches avec la même règle que celles du
       * modèle. Un traitement à part se verrait, et se verrait comme un
       * privilège.
       */
      lecture: l?.contenu
        ? decorerCarte(
            l.contenu.carte
              ? { ...l.contenu, carte: injecterPromus(l.contenu.carte, etatDesMotifs(userId, l.contenu.carte)) }
              : l.contenu,
            series(userId).byDate, textesParJour(userId))
        : null,
      fait_le: l?.fait_le ?? null,
      jours: l?.jours ?? 0,
      modele: l?.modele ?? null,
      // Assez de matiere pour que la question ait un sens ?
      possible: ecrites.length >= LECTURE_MIN,
      minimum: LECTURE_MIN,
      ecrites: ecrites.length,
      retard,
      notes,
      perime: !!l && retard > 0,
      // Ce qui declenche une relecture sans qu'on la demande.
      /*
       * ET PAS PENDANT QU'UN LOT EST EN VOL. Le garde vaut aussi -- surtout --
       * quand il n'y a AUCUNE lecture : c'est le cas ou `arelire` est vrai
       * quoi qu'il arrive, donc celui ou la relance automatique repartirait a
       * chaque ouverture de la page sur un lot deja parti.
       */
      arelire: (!l || retard >= SEUIL || refonte) && !getSettings(userId).lectureLot,
      /*
       * UN LOT EN COURS SE DIT. Sans ca, l'ecran affiche « relire » pendant
       * qu'une lecture est deja partie, et cliquer en lancerait une deuxieme
       * -- payante, sur le meme corpus, pour le meme resultat.
       */
      enLot: !!getSettings(userId).lectureLot,
      lotErreur: getSettings(userId).lectureLotErreur || null,
      /*
       * CE QU'IL RESTE A ATTENDRE AVANT DE POUVOIR RETISSER.
       *
       * En millisecondes, et pas un booleen : « pas maintenant » est une porte
       * fermee sans explication. « dans 4 h 20 » est une porte fermee dont on
       * connait l'heure d'ouverture, et ce n'est pas la meme chose a vivre.
       */
      retissage: attenteRetissage(userId),
      cle: resolveKey(getSettings(userId)).source !== 'none'
    };
  },

  'POST /api/lecture': async ({ body, userId }) => {
    const s = getSettings(userId);
    const { rows, carnet } = series(userId);
    const ecrites = rows.filter(r => r.text && r.text.trim());
    if (ecrites.length < LECTURE_MIN) {
      return { error: `Il faut au moins ${LECTURE_MIN} journées écrites pour que ça veuille dire quelque chose.` };
    }
    /*
     * EN ENTIER quand on le demande (« relire tout »), ou quand la façon de lire
     * a changé depuis la dernière lecture : c'est la relecture qui refait les
     * schémas sur tout le journal, pas sur les cinquante journées les plus
     * denses. Le reste du temps, l'échantillon suffit et coûte dix fois moins.
     */
    const complet = !!body?.complet || lectureARefondre(userId);
    const corpus = corpusDuJournal(userId, rows, carnet, { complet });
    if (!corpus.dates.size) {
      return { error: "Rien d'écrit dans ton journal — il n'y a rien à lire." };
    }
    /*
     * EN LOT QUAND PERSONNE N'ATTEND, DIRECT QUAND QUELQU'UN ATTEND.
     *
     * `fond: true` est mis par la relance automatique : elle part toute seule
     * quand le retard atteint le seuil, l'ecran garde la lecture precedente
     * affichee, et personne ne regarde. Le lot rend en une heure au lieu de deux
     * minutes et facture la moitie -- c'est exactement l'echange qu'on veut.
     *
     * Le bouton « relire » n'envoie pas `fond` : quelqu'un vient de cliquer, il
     * attend une reponse, et lui faire attendre une heure pour economiser trente
     * centimes serait un mauvais echange.
     */
    if (body?.fond && s.lectureEnLot !== false) {
      if (s.lectureLot?.id) return { error: 'Une lecture est déjà partie.' };
      try {
        const lot = await lancerLot(corpus, s);
        setSettings({ lectureLot: { id: lot.id, depuis: new Date().toISOString(), complet },
                      lectureLotErreur: null }, userId);
      } catch (err) { return { error: String(err?.message ?? err).slice(0, 300) }; }
      // Pas de lecture a rendre : celle d'avant reste a l'ecran, et `enLot` dit
      // pourquoi le bouton ne repond plus.
      return { enLot: true, ...(await routes['GET /api/lecture']({ userId })) };
    }

    let r;
    try { r = await lire(corpus, s); }
    catch (err) {
      compterLectureRatee(userId, err, s);
      return { error: String(err?.message ?? err).slice(0, 300) };
    }
    recordUsage(userId, r.modele, r.usage.input, r.usage.output, r.usage.cacheLu, r.usage.cacheEcrit, 'carte');
    const l = setLecture({
      contenu: r.lecture, jusqu_au: ecrites.at(-1)?.date ?? null,
      jours: corpus.jours, modele: r.modele, userId
    });
    if (l?.refusee) return { error: "Le modèle n'a rien rendu cette fois — ta carte précédente est gardée telle quelle. Réessaie." };
    return { ancienne: false,
             lecture: decorerCarte(l.contenu, series(userId).byDate, textesParJour(userId)),
             fait_le: l.fait_le, jours: l.jours,
             modele: l.modele, possible: true, perime: false, retard: 0,
             arelire: false, cle: true, usage: usageFor(userId) };
  },

  /*
   * REMBOBINER : revenir a un message et repartir de la.
   *
   * On rend le texte du message vise pour que l'interface le remette dans le
   * composeur. Rien n'est perdu en silence : ce qui disparait de la base
   * reapparait dans le champ ou on ecrit, et c'est la personne qui decide de le
   * renvoyer ou non.
   *
   * `invalidate` n'est pas facultatif : la serie, l'index de recherche et le
   * compte des journees ecrites sont en cache, et le rembobinage vient de
   * changer le texte d'une journee. Sans lui, l'ecran suivant montrerait des
   * chiffres calcules sur une phrase qui n'existe plus.
   */
  'POST /api/message/rembobiner': ({ body, userId }) => {
    const id = Number(body?.id);
    if (!Number.isInteger(id)) return { error: 'identifiant de message manquant' };
    const r = rembobiner(id, userId);
    if (!r) return { error: "Ce message n'existe plus." };
    invalidate(userId);
    return { ...r, messages: recentMessages(80, userId), motifs: motifsDuFil(userId) };
  },

  /*
   * EFFACER UN PASSAGE D'UNE JOURNÉE — ses phrases et les réponses qui leur
   * répondaient, rien d'autre (voir `effacerPassage`). La confirmation est
   * côté page ; ici, on n'efface que les messages de la personne connectée.
   */
  'POST /api/passage/effacer': ({ body, userId }) => {
    const ids = Array.isArray(body?.ids) ? body.ids : [];
    if (!ids.length) return { error: 'aucun message désigné' };
    const r = effacerPassage(ids, userId);
    if (!r.supprimes) return { error: 'Ce passage n’existe plus.' };
    invalidate(userId);
    return r;
  },

  'GET /api/objectifs': ({ userId }) => ({ objectifs: allObjectifs(userId) }),

  /**
   * Retirer un objectif. C'est le compagnon qui les enregistre, mais c'est la
   * personne qui decide de ce qu'elle s'engage a tenir -- sans quoi une
   * resolution prise un soir la suit pour de bon.
   */
  'POST /api/objectifs': ({ body, userId }) => {
    if (body.delete) deleteObjectif(Number(body.delete), userId);
    return { objectifs: allObjectifs(userId) };
  },

  'GET /api/motifs': ({ userId }) => motifsDuFil(userId),

  /**
   * OÙ EN EST CHAQUE MOTIF, ET CE QUI LUI MANQUE POUR MONTER.
   *
   * `manque` part avec l'état, toujours : un seuil qu'on ne peut pas voir est
   * un seuil qu'on ne peut pas contester, et celui-ci sera contesté — c'est un
   * chiffre choisi, pas une loi.
   */
  'GET /api/promotion': ({ userId }) => {
    const carte = getLecture(userId)?.contenu?.carte ?? null;
    return {
      seuils: SEUILS_PROMOTION,
      // Sans carte, aucun motif ne peut s'ancrer : l'écran doit le dire plutôt
      // que d'afficher onze mécanismes qui « n'ont pas assez de liens ».
      carte: carte?.noeuds?.length ?? 0,
      motifs: etatDesMotifs(userId, carte),
    };
  },

  /**
   * MONTER, ÉCARTER, REVENIR EN ARRIÈRE.
   *
   * Trois gestes et pas deux. Sans le troisième, un « non » cliqué par erreur
   * serait définitif et un « oui » regretté resterait sur la carte — or c'est
   * précisément le geste qui sépare une lecture collaborative d'un verdict.
   */
  'POST /api/promotion': ({ body, userId }) => {
    const id = Number(body?.id);
    if (!Number.isInteger(id)) return { error: 'Quel motif ?' };
    const oui = body.oui === true ? true : body.oui === false ? false : null;
    /*
     * ON NE MONTE QUE CE QUI EST PROPOSABLE. La route est le seul chemin, et
     * un client (ou un onglet resté ouvert depuis avant que le compte change)
     * pourrait sinon promouvoir un motif à trois journées. Écarter et revenir
     * en arrière restent permis dans tous les cas : ce sont des retraits.
     */
    if (oui === true) {
      const e = etatDesMotifs(userId).find(x => x.id === id);
      if (!e) return { error: `Aucun motif #${id}.` };
      if (e.etat !== 'proposable' && e.etat !== 'ecarte') {
        return { error: 'Ce motif ne remplit pas encore les conditions.', manque: e.manque };
      }
      if (e.etat === 'ecarte' && e.manque.length) {
        return { error: 'Ce motif ne remplit plus les conditions.', manque: e.manque };
      }
    }
    const r = promouvoirMotif(id, oui, userId);
    if (!r.ok) return { error: `Aucun motif #${id}.` };
    const carte = getLecture(userId)?.contenu?.carte ?? null;
    return { seuils: SEUILS_PROMOTION, carte: carte?.noeuds?.length ?? 0,
             motifs: etatDesMotifs(userId, carte) };
  },

  /**
   * Retirer un motif. C'est le compagnon qui les cree, mais c'est la personne
   * qui decide de ce qui est suivi chez elle -- sans quoi une observation posee
   * de travers s'installe pour de bon.
   */
  'POST /api/motifs': ({ body, userId }) => {
    if (body.delete) deleteMotif(Number(body.delete), userId);
    if (body.teinte) teinterMotif(Number(body.id), Number(body.teinte), userId);
    return motifsDuFil(userId);
  },
  'POST /api/events': ({ body, userId }) => {
    if (body.delete) { deleteEvent(Number(body.delete), userId); return reperes(userId); }
    if (!body.date || !body.label) return { error: 'date et label requis' };
    if (!ISO_JOUR.test(String(body.date))) return { error: 'Date invalide : il faut AAAA-MM-JJ.' };
    // `fin` accepte ici, et c'est ce qui rend une periode possible : la colonne
    // existait, l'affectation en voies etait ecrite et testee, et aucun chemin
    // ne pouvait en creer une.
    const fin = body.fin ? String(body.fin) : null;
    if (fin && !ISO_JOUR.test(fin)) return { error: 'Fin invalide : il faut AAAA-MM-JJ.' };
    if (fin && fin < body.date) return { error: 'La fin est avant le début.' };
    // Validation en code, jamais dans une consigne : la teinte doit venir de la
    // table declaree, sinon la separation avec la rampe des notes ne tient plus.
    const teinte = body.teinte == null ? null : Number(body.teinte);
    if (teinte !== null && !TEINTES.includes(teinte)) return { error: 'Teinte inconnue.' };

    // Psy ou agenda, et une heure pour un rendez-vous. Absents d'une
    // modification : on garde ce qui était là.
    if (body.genre !== undefined && !['psy', 'agenda'].includes(body.genre)) return { error: 'Genre inconnu.' };
    if (body.heure && !/^([01]\d|2[0-3]):[0-5]\d$/.test(String(body.heure))) return { error: 'Heure invalide : il faut HH:MM.' };
    const champs = {
      date: String(body.date), fin, label: String(body.label).slice(0, 120),
      theme: body.theme ?? null, teinte, fort: body.fort ? 1 : 0,
      ouvert: body.ouvert ? 1 : 0,
      genre: body.genre, heure: body.heure === undefined ? undefined : (body.heure || null)
    };
    /*
     * MODIFIER, ET PAS SEULEMENT POSER.
     *
     * Sans ce chemin, corriger une date se faisait en supprimant le repere et
     * en le reposant -- sur le fait le plus lourd d'une frise, avec un bouton
     * « × » comme premiere etape. updateEvent filtre deja sur user_id : un
     * identifiant devine ne suffit pas.
     */
    if (body.id) {
      if (!updateEvent(Number(body.id), champs, userId)) return { error: 'Repère introuvable.' };
    } else {
      addEvent({ ...champs, genre: champs.genre ?? 'psy', heure: champs.heure ?? null, userId });
    }
    return reperes(userId);
  },

  'POST /api/settings': ({ body, userId }) => {
    // Une chaine vide ne doit pas effacer la cle par accident : le champ est
    // vide dans l'interface puisqu'on ne la renvoie jamais. L'effacement est
    // une action explicite.
    const patch = { ...body };
    if (patch.apiKey === '' && !body.clearKey) delete patch.apiKey;
    /*
     * CE QUI N'EST PAS UNE CLÉ ANTHROPIC N'EN DEVIENT PAS UNE. Le navigateur
     * remplissait tout seul le champ avec un mot de passe enregistré : il était
     * rangé comme clé, la page se redessinait, le champ se remplissait encore —
     * une boucle, et un mot de passe en base. Une clé commence par « sk-ant- ».
     */
    if (typeof patch.apiKey === 'string' && patch.apiKey !== '' && !cleAnthropicPlausible(patch.apiKey)) {
      return { error: 'Ce n’est pas une clé Anthropic : elle commence par « sk-ant- ». Rien n’a été enregistré.' };
    }

    // setSettings ne verifie que l'existence de la cle, jamais la forme. Une
    // naissance dans le futur etire la frise de plusieurs annees sur du vide ;
    // une naissance posterieure a la premiere journee ecrite la ferait
    // commencer apres son propre journal.
    if (patch.naissance !== undefined && patch.naissance !== null && patch.naissance !== '') {
      const n = String(patch.naissance);
      const { series: ser } = series(userId);
      if (!/^\d{4}-\d{2}-\d{2}$/.test(n) || n < '1900-01-01') {
        return { error: 'Date de naissance invalide.' };
      }
      if (n > today()) return { error: "Cette date est dans le futur." };
      if (ser.length && n > ser[0].date) {
        return { error: `Ta première journée écrite est le ${ser[0].date} : la naissance ne peut pas être après.` };
      }
    }
    if (patch.naissance === '') patch.naissance = null;
    if (body.clearKey) patch.apiKey = '';
    delete patch.clearKey;
    return { settings: publicSettings(setSettings(patch, userId)) };
  },

  'POST /api/anchors': ({ body, userId }) => {
    if (body.note === undefined) return { error: 'note requise' };
    setAnchor(Number(body.note), String(body.label ?? ''), String(body.descr ?? ''), userId);
    return { anchors: allAnchors(userId) };
  },

  /** Les donnees appartiennent a l'utilisateur, et il doit pouvoir partir avec. */
  'GET /api/export': ({ userId }) => ({
    exportedAt: new Date().toISOString(),
    entries: allEntries(userId),
    events: allEvents(userId),
    anchors: allAnchors(userId),
    // `rangee` : un message rangé au carnet n'est pas une journée racontée, et
    // sans ce drapeau un export rechargé le recompterait comme tel.
    messages: db.prepare('SELECT id, ts, date, source, role, text, COALESCE(rangee, 0) AS rangee FROM messages WHERE user_id = ? ORDER BY ts').all(userId),
    // Les miniatures aussi : ce sont ses images, et elles partent avec le reste.
    images: db.prepare('SELECT id, message_id, nom, media, octets FROM apercus WHERE user_id = ? ORDER BY id')
      .all(userId).map(r => ({ id: r.id, message_id: r.message_id, nom: r.nom, media: r.media,
                               base64: Buffer.from(r.octets).toString('base64') })),
    // Ce qui manquait à « partir avec » : ses notes rangées, les relevés pris
    // en conversation, ce qu'il a dit suivre et ce qu'il a décidé de tenir.
    carnet: allCarnet(userId),
    releves: db.prepare('SELECT id, message_id, date, ts, valeur, quoi, source FROM releves WHERE user_id = ? ORDER BY ts, id').all(userId),
    suivis: lesSuivis(userId),
    objectifs: allObjectifs(userId),
    // Les chiffres qu'il a donnés quand le compagnon les lui a demandés : à part
    // de ses notes du soir, comme dans la base.
    demandesNote: toutesDemandesNote(userId)
  }),

  /** La jauge de jetons : ce qu'il reste ce mois-ci, et ce que ça a coûté. */
  'GET /api/usage': ({ userId }) => usageFor(userId),
};


/**
 * Envoi d'un message avec reponse streamee.
 *
 * `send(event, data)` ecrit un evenement SSE. Sequence :
 *   user  -> le message de l'utilisateur est enregistre
 *   delta -> fragments de texte, au fil de la generation
 *   done  -> message complet enregistre, etat du backend
 */
/**
 * Ce qui a change de place.
 *
 * DEUX FRACTIONS posees cote a cote, jamais une tendance. « augmente »,
 * « progresse », « s'ameliore » sont des verbes de trajectoire, et une
 * trajectoire est deja une these sur quelqu'un. On rend les deux proportions
 * avec leurs denominateurs, on classe par leur ecart, et on s'arrete la.
 */
function deplacements(rows, anchors, carnet, t) {
  /*
   * DEUX PÉRIODES QUI NE SE RECOUVRENT PAS. Les 90 derniers jours étaient
   * comparés à « tout », qui les contient : avec 41 journées écrites sur 44
   * dans les 90 jours, les deux ensembles étaient presque les mêmes et l'écart
   * (0,028 au plus) ne mesurait aucun mouvement. On compare donc aux jours
   * d'AVANT, et chaque côté doit avoir ses MIN_JOURS journées écrites.
   */
  const debut = addDays(t, -90);
  const recent = buildGraph(rows, anchors, { since: debut, carnet });
  if (!recent.assez) return [];
  const avant = buildGraph(rows.filter(r => r.date < debut), anchors, { carnet });
  if (!avant.assez) return [];

  const parMot = new Map(avant.noeuds.map(n => [n.mot, n]));
  return recent.noeuds
    .filter(n => parMot.has(n.mot))
    .map(n => {
      const g = parMot.get(n.mot);
      return {
        mot: n.mot,
        recentJours: n.jours, recentSur: recent.jours,
        avantJours: g.jours, avantSur: avant.jours,
        // Ce nombre ne s'affiche pas : il ne sert qu'a classer.
        ecart: (n.jours / recent.jours) - (g.jours / avant.jours)
      };
    })
    .sort((a, b) => Math.abs(b.ecart) - Math.abs(a.ecart))
    .slice(0, 8);
}

/**
 * Les reperes d'une journee, plus le voisinage.
 *
 * Le repere exact du jour est rare -- il y en a peut-etre quinze sur quatre
 * ans. N'afficher que celui-la laisserait le bloc vide 99 % du temps, donc
 * invisible. Le dernier repere pose AVANT ce jour, lui, existe toujours, et
 * c'est lui qui repond a la question qu'on se pose vraiment en rouvrant une
 * vieille journee : « j'en etais ou, a ce moment-la ? »
 */
const ISO_JOUR = /^\d{4}-\d{2}-\d{2}$/;

/** Les notes apportees depuis un instant donne, par leur date d'apport. */
const carnetRecent = (depuis, userId) =>
  depuis ? allCarnet(userId).filter(c => c.cree_le > depuis).length : allCarnet(userId).length;

/**
 * Les reperes, decores de leur theme.
 *
 * `e.theme ?? themeDe(e.label)`, et jamais `themeDe(e.label)` seul : la colonne
 * dit « NULL = deduit du libelle », donc une valeur presente est un CHOIX. La
 * liste ecrasait ce choix a chaque lecture -- on pouvait changer l'icone d'un
 * repere, le serveur l'enregistrait, et il revenait a l'icone du libelle au
 * rechargement suivant, sans que rien ne le signale.
 */
export const reperes = userId => ({
  // La liste de l'année : les deux genres, pour poser, voir et corriger au même endroit.
  events: allEvents(userId, { genre: 'tous' }).map(e => ({ ...e, theme: e.theme ?? themeDe(e.label) }))
});

function reperesDuJour(date, userId) {
  const tous = allEvents(userId);
  const decore = e => ({ ...e, theme: e.theme ?? themeDe(e.label) });
  const avant = tous.filter(e => e.date < date).slice(-1)[0] ?? null;
  return {
    jour: tous.filter(e => e.date === date).map(decore),
    avant: avant ? { ...decore(avant), jours: joursEntre(avant.date, date) } : null
  };
}

const joursEntre = (a, b) =>
  Math.round((Date.parse(b + 'T00:00:00Z') - Date.parse(a + 'T00:00:00Z')) / 86400000);

/*
 * LES PIECES JOINTES D'UN MESSAGE.
 *
 * L'ORIGINAL vaut pour CE tour : il part au compagnon et ne touche jamais la
 * base. Une image apporte en plus sa MINIATURE (`apercu`), faite par le
 * navigateur : c'est elle, et elle seule, qui reste au fil pour qu'on revoie
 * ce qu'on avait montré (voir `poserApercus`). Voir l'en-tete de blocsDePiece() dans chat.js --
 * ce qui compte dans un compte rendu se range en note, en texte, et c'est la
 * qu'il sert ensuite.
 *
 * Les fichiers TEXTE (.md, .txt, .csv...) ne passent pas par ici : le
 * navigateur les lit et les colle dans le message. Ils sont donc enregistres
 * avec lui, comme tout ce qu'on ecrit.
 */
const PIECES_MAX = 5;
const PIECE_OCTETS = 8 * 1024 * 1024;

function piecesDe(body) {
  const out = [];
  for (const p of (Array.isArray(body?.pieces) ? body.pieces : []).slice(0, PIECES_MAX)) {
    const donnees = String(p?.donnees ?? '');
    // La taille est verifiee ICI et pas seulement dans le navigateur : le
    // client peut mentir, et un PDF de cent mega fait tomber la requete
    // entiere -- avec le message qu'on venait d'ecrire.
    if (!donnees || donnees.length * 0.75 > PIECE_OCTETS) continue;
    const a = p?.apercu;
    out.push({ nom: String(p?.nom ?? 'pièce jointe').slice(0, 120),
               media: String(p?.media ?? ''), donnees,
               ...(a?.donnees ? { apercu: { media: String(a.media ?? ''), donnees: String(a.donnees) } } : {}) });
  }
  return out;
}

/* ==========================================================================
   RETISSER LA TOILE.

   « Relire » existait deja : un bouton, deux minutes de sablier, une carte qui
   apparait d'un coup. Ce qui se passe entre les deux est pourtant ce qui a le
   plus de valeur -- tout le journal est relu, tous les motifs sont repasses, et
   la toile se refait. Le cacher derriere un sablier, c'est jeter la seule chose
   que cette application fait de spectaculaire.

   Retisser, c'est le meme travail, MONTRE. Le serveur dit ce qu'il rassemble,
   puis combien le modele a ecrit, puis rend la carte ; l'ecran la tisse pour de
   bon -- la simulation tourne a l'image, ce ne sont pas des decorations.

   DEUX FOIS PAR JOUR. Ce n'est pas une limite de cout, meme si ca en est une :
   une lecture de fond coute entre dix-huit et soixante centimes. C'est que
   RIEN NE CHANGE en une heure. Une toile qu'on peut refaire a volonte devient
   un bouton qu'on presse en attendant qu'il dise autre chose, et une lecture
   qu'on rejoue jusqu'a ce qu'elle plaise n'est plus une lecture.
   ========================================================================== */

/**
 * ZÉRO — LE REFROIDISSEMENT EST LEVÉ, POUR L'INSTANT.
 *
 * Il valait douze heures, et la raison tenait : rien ne change en une heure,
 * une toile qu'on peut refaire à volonté devient un bouton qu'on presse en
 * attendant qu'il dise autre chose. Le produit est encore en construction et
 * il faut pouvoir retisser en boucle pour regarder ce que ça donne : la
 * mécanique reste entière, seul le délai passe à zéro, et le remettre est une
 * ligne.
 *
 * Ce qui a changé entre-temps et rend la levée moins chère : la lecture porte
 * maintenant un cache de prefixe. Deux retissages du même journal à quelques
 * minutes d'intervalle relisent quatre-vingt mille jetons à un dixième du
 * prix — c'est-à-dire exactement le geste que ce délai empêchait.
 */
export const RETISSAGE_ATTENTE = 0;

/**
 * Ce qu'il reste à attendre, en millisecondes. 0 quand c'est possible.
 * Lu depuis les réglages : le champ n'est écrit QUE par un retissage manuel
 * réussi — ni la relecture de fond ni un échec ne consomment le tour.
 */
export function attenteRetissage(userId = OWNER) {
  const q = getSettings(userId).dernierRetissage;
  if (!q) return 0;
  const t = Date.parse(q);
  if (!Number.isFinite(t)) return 0;
  return Math.max(0, RETISSAGE_ATTENTE - (Date.now() - t));
}

/**
 * Le retissage, en flux.
 *
 * Les evenements disent CE QUI SE PASSE, jamais un pourcentage : on ne sait pas
 * combien de temps le modele va prendre, et une barre qui avance vers une fin
 * inventee est un mensonge de plus a chaque seconde.
 */
export async function retisser(body, send, userId = OWNER) {
  const attente = attenteRetissage(userId);
  if (attente > 0) {
    send('refus', { attente, raison: 'Tu as déjà retissé récemment.' });
    return;
  }

  const s = getSettings(userId);
  const { rows, carnet } = series(userId);
  const ecrites = rows.filter(r => r.text && r.text.trim());
  if (ecrites.length < LECTURE_MIN) {
    send('erreur', { error: `Il faut au moins ${LECTURE_MIN} journées écrites pour que ça veuille dire quelque chose.` });
    return;
  }

  const corpus = corpusDuJournal(userId, rows, carnet, { complet: !!body?.complet || lectureARefondre(userId) });
  if (!corpus.dates.size) {
    send('erreur', { error: "Rien d'écrit dans ton journal — il n'y a rien à lire." });
    return;
  }

  /*
   * CE QU'ON RASSEMBLE, EN CHIFFRES REELS.
   *
   * L'ecran en fait une lueur par journee. Ce ne sont pas des particules
   * decoratives : il y a exactement autant de points que de journees relues, et
   * c'est ce qui fait que regarder ca veut dire quelque chose.
   */
  /*
   * CHAQUE JOURNEE PART AVEC SON ECART.
   *
   * L'ecran en fait une lueur, et l'ecart en fait sa COULEUR : la meme rampe
   * que la grille, que la journee, que les points d'un noeud. Sans lui, on
   * regarde une pluie de points identiques ; avec, on regarde ses annees
   * s'allumer dans les couleurs qu'elles ont vraiment eues.
   */
  const { byDate } = series(userId);
  send('corpus', {
    journees: rows.length,
    ecrites: ecrites.length,
    jours: [...corpus.dates].sort().map(d => ({ d, e: byDate.get(d)?.ecart ?? null })),
    reperes: allEvents(userId).length,
    motifs: allMotifs(userId).length,
    carnet: carnet.length,
    depuis: rows[0]?.date ?? null,
    jusqu_au: ecrites.at(-1)?.date ?? null
  });

  let r;
  try {
    /*
     * DEUX RYTHMES, PARCE QUE CE SONT DEUX CHOSES.
     *
     * Une TROUVAILLE part tout de suite : c'est un nom que le modele vient
     * d'ecrire, et l'attendre pour l'annoncer avec le compteur suivant le
     * ferait arriver apres coup. Le compteur, lui, se calme -- le modele rend
     * des centaines de fragments par seconde, et autant d'ecritures SSE
     * encombreraient le tuyau pour un chiffre qui ne se lit pas si vite.
     */
    let dernier = 0;
    r = await lireEnFlux(corpus, s, ({ signes, pense, trouves, pourcent, comptes }) => {
      for (const t of trouves ?? []) send('trouve', { ...t, pourcent });
      if (signes - dernier < 400) return;
      dernier = signes;
      send('lit', { signes, pense, pourcent, comptes });
    });
  } catch (err) {
    compterLectureRatee(userId, err, s);
    send('erreur', { error: String(err?.message ?? err).slice(0, 300) });
    return;
  }

  recordUsage(userId, r.modele, r.usage.input, r.usage.output, r.usage.cacheLu, r.usage.cacheEcrit, 'carte');
  const l = setLecture({
    contenu: r.lecture, jusqu_au: ecrites.at(-1)?.date ?? null,
    jours: corpus.jours, modele: r.modele, userId
  });
  /*
   * UNE LECTURE VIDE NE REMPLACE PAS CELLE D'AVANT (voir `setLecture`), et
   * l'écran doit l'apprendre autrement que par un « 0 choses, 0 liens ». On
   * envoie une erreur plutôt que la toile : ta carte est toujours là, c'est la
   * relecture qui n'a rien rendu.
   */
  if (l?.refusee) {
    send('erreur', { error: "Le modèle n'a rien rendu cette fois — ta carte précédente est gardée telle quelle. Réessaie." });
    return;
  }
  // LE TOUR EST CONSOMME ICI, et pas avant : un retissage qui echoue sur une
  // coupure de reseau ne doit pas couter les douze heures.
  setSettings({ dernierRetissage: new Date().toISOString() }, userId);

  const lecture = decorerCarte(l.contenu, series(userId).byDate, textesParJour(userId));
  // La toile d'abord — c'est elle qui se tisse à l'écran. Les groupes ensuite,
  // parce qu'ils n'ont de sens qu'une fois la toile posée.
  send('toile', { lecture, fait_le: l.fait_le, jours: l.jours, modele: l.modele, pourcent: 70 });
  send('fini', {
    attente: RETISSAGE_ATTENTE,
    groupes: (l.contenu?.pistes ?? []).map(p => ({ nom: p.nom, teinte: p.teinte ?? null,
                                                   noeuds: (p.noeuds ?? []).length })),
    usage: usageFor(userId)
  });
}

/**
 * LES RELEVÉS DU FIL, DANS LA FORME QUE LA PAGE ATTEND.
 *
 * Trois endroits construisaient déjà ces trois champs à la main ; le flux de
 * conversation, lui, ne les envoyait pas du tout. La page fait pourtant
 * `new Map(data.ressentis ?? [])` sur ses événements, donc chaque échange
 * remplaçait la table par une VIDE et effaçait de l'écran toutes les échelles
 * déjà répondues — y compris celle qu'on venait de toucher.
 */
export const ressentisDuFil = (userId = OWNER, messages = null) => {
  const ids = (messages ?? recentMessages(80, userId)).map(m => m.id);
  return relevesDeToi(ids, userId)
    .map(r => ({ message_id: r.message_id, valeur: r.valeur, ts: r.ts }));
};

/**
 * POSER CE QU'IL DIT DE LUI — un seul endroit, deux appelants.
 *
 * La route `POST /api/releve` (il marque son humeur, et rien d'autre ne se
 * passe) et le flux de conversation (il répond à la question posée, et le
 * compagnon enchaîne) doivent valider EXACTEMENT la même chose. Deux copies de
 * ces garde-fous divergeraient au premier correctif, et c'est précisément le
 * genre d'endroit où une divergence pose un chiffre sur un message qui ne
 * demandait rien.
 *
 * @returns {{erreur: string}|{ok: true, releve: object, messageId: number}}
 */
export function poserCeQuIlDit(body, userId = OWNER) {
  const v = Number(body?.valeur);
  if (!Number.isFinite(v)) return { erreur: 'il manque la valeur' };
  const fil = recentMessages(80, userId);
  const repondus = new Set(relevesDeToi(fil.map(x => x.id), userId).map(r => Number(r.message_id)));

  const spontane = body?.messageId == null;
  const m = spontane ? fil.at(-1) : fil.find(x => Number(x.id) === Number(body.messageId));
  if (!m) {
    return { erreur: spontane ? 'il faut avoir dit quelque chose pour situer ce moment'
                              : 'ce message n’est plus dans le fil' };
  }
  if (repondus.has(Number(m.id))) return { erreur: 'tu viens de le poser' };

  if (!spontane) {
    // Le rôle vient de `ressenti.js`, comme dans la page. Il était écrit en
    // dur ici — et faux : la route refusait donc TOUT relevé posé sur un
    // message, sans jamais le dire autrement que par un refus poli.
    const dernierDuCompagnon = [...fil].reverse().find(x => x.role === DU_COMPAGNON);
    if (!proposerLechelle(m, { dernier: Number(dernierDuCompagnon?.id) === Number(m.id), repondus }))
      return { erreur: 'ce message ne demande pas où tu en es' };
  }

  const r = addReleve({ messageId: Number(m.id), date: jourVecu(userId), valeur: v,
                        quoi: String(m.text).trim().slice(0, 160), source: 'toi', userId });
  if (!r) return { erreur: 'valeur illisible' };
  invalidate(userId);
  return { ok: true, releve: r, messageId: Number(m.id) };
}

/**
 * LE MODÈLE CHOISIT, IL N'ÉCRIT PAS. Il rend des numéros ; tout numéro qui
 * n'est pas dans la liste est jeté, et le texte vient toujours de la base.
 */
export async function choisirAvecLeModele(liste, s, client = null) {
  const model = s.anthropicModel || 'claude-opus-5-5';
  const demande = demanderOutil(model, OUTIL_CHOIX.name);
  const options = optionsDuModele(model, { effort: 'low', repli: false });
  client ??= await clientDe(s);
  const res = await client.messages.create({
    model,
    max_tokens: plafondDuCompagnon(options),
    ...options,
    system: CONSIGNE_CHOIX,
    tools: [OUTIL_CHOIX],
    tool_choice: demande.tool_choice,
    messages: [{ role: 'user', content: demande.consigne + texteAChoisir(liste) }]
  });
  const appel = res.content?.find(b => b.type === 'tool_use');
  if (!appel) throw new Error(`le modèle n'a pas rendu de choix (fin : ${res.stop_reason})`);
  const connus = new Set(liste.map(u => u.id));
  const numeros = [...new Set((appel.input?.numeros ?? []).map(Number))].filter(n => connus.has(n)).slice(0, MAX_TOTAL);
  const u = res.usage ?? {};
  return { numeros, modele: res.model ?? model,
           usage: { input: u.input_tokens ?? 0, output: u.output_tokens ?? 0,
                    cacheLu: u.cache_read_input_tokens ?? 0, cacheEcrit: u.cache_creation_input_tokens ?? 0 } };
}

/**
 * Ce qui a remplacé le compagnon, en une phrase — ou rien s'il a répondu.
 * Le mode hors-ligne CHOISI n'est pas un repli : il n'y a rien à expliquer.
 */
export function raisonDuRepli(r) {
  if (!r || r.backend !== 'scripted') return null;
  if (r.exhausted) return 'enveloppe de jetons du mois épuisée';
  if (r.refused) return 'le modèle a décliné de répondre';
  if (r.degraded) return String(r.degraded);
  return null;
}

/*
 * L'INDICATION DU TOUR : CE QUE LE COMPAGNON A LE DROIT DE DEMANDER, MAINTENANT.
 *
 * Elle part dans le dernier tour, avec les echos -- jamais dans le systeme, ou
 * elle invaliderait le cache a chaque message. Deux cas seulement :
 *   - une question « combien, la ? » serait accordee si une bascule arrivait :
 *     le compagnon peut alors relever ET demander dans le meme appel, au lieu
 *     d'enchainer deux allers-retours avant d'ecrire sa premiere lettre ;
 *   - une question est ouverte : le chiffre qu'il donne se range avec
 *     noter_moment.
 * Le reste du temps, rien : une indication negative a chaque tour finirait
 * par faire de la question un sujet.
 */
function indicationDuTour(userId) {
  const etat = {
    demandes: demandesDepuis(new Date(Date.now() - 48 * 3600_000).toISOString(), userId),
    releves: relevesDuJour(today(), userId),
    date: today()
  };
  if (demandeOuverte(etat.demandes, etat.date)) {
    return "INDICATION DU TOUR — Tu lui as demandé son chiffre juste avant. S'il en donne un, range-le avec noter_moment.";
  }
  if (peutDemanderSiBascule(etat).ok) {
    const f = formulesRecentes(etat.demandes);
    return 'INDICATION DU TOUR — La question est ouverte : si tu relèves une bascule à ce tour, tu peux lui demander '
      + 'son chiffre (relever_humeur et demander_note dans le même tour).'
      + (f.length ? ` Pas avec ces mots-là : ${f.map(x => `« ${x} »`).join(', ')}.` : '');
  }
  return null;
}

/*
 * QUAND LE COMPAGNON A PARLE POUR LA DERNIERE FOIS, PAR PERSONNE.
 *
 * Sert au prechauffage : un cache se garde cinq minutes et chaque lecture le
 * prolonge. Tant qu'on parle, la conversation le tient chaud toute seule, et
 * un prechauffage ne serait qu'une ecriture de plus a payer. En memoire et pas
 * en base : apres un redemarrage le cache est froid de toute facon.
 */
const dernierAppelCompagnon = new Map();
/** La file des syntheses Kokoro : une phrase a la fois, dans l'ordre d'arrivee. */
let fileKokoro = Promise.resolve();
export const PRECHAUFFE_APRES_MS = 4 * 60_000;

export async function prechaufferCompagnon(userId = OWNER, maintenant = Date.now()) {
  const settings = getSettings(userId);
  if (settings.chatBackend !== 'anthropic') return { fait: false, pourquoi: 'pas de modèle distant' };
  if (usageFor(userId).exhausted) return { fait: false, pourquoi: 'enveloppe épuisée' };
  const dernier = dernierAppelCompagnon.get(userId) ?? 0;
  if (maintenant - dernier < PRECHAUFFE_APRES_MS) return { fait: false, pourquoi: 'déjà chaud' };
  // On le note AVANT l'appel : deux onglets qui s'ouvrent ensemble ne doivent
  // pas payer deux ecritures.
  dernierAppelCompagnon.set(userId, maintenant);
  const memoire = recentMemory(jourVecu(userId), userId, null);
  // `chauffe` et pas `r` : ce n'est pas une réponse du compagnon, elle n'a
  // aucun message auquel attacher sa dépense (voir cout-par-message.test.js).
  const chauffe = await prechaufferAnthropic(settings, { memory: memoire.stable, outils: outilsPour(userId, null) });
  const u = chauffe.usage;
  recordUsage(userId, chauffe.model, u.input, u.output, u.cacheLu, u.cacheEcrit, 'chat');
  return { fait: true, cacheEcrit: u.cacheEcrit, cacheLu: u.cacheLu };
}

export async function streamMessage(body, send, userId = OWNER) {
  const pieces = piecesDe(body);
  let text = String(body.text ?? '').trim();

  /*
   * IL RÉPOND À LA QUESTION D'UN GESTE, ET LA CONVERSATION CONTINUE.
   *
   * Toucher l'échelle posait un relevé et s'arrêtait là : le compagnon avait
   * demandé « comment tu te sens ? », la réponse était enregistrée, et il n'en
   * savait rien. Il fallait la lui RÉÉCRIRE pour qu'il enchaîne — on répondait
   * donc deux fois à la même question, une fois du doigt et une fois au
   * clavier. Le geste n'était pas une réponse, c'était une case à cocher avant
   * de répondre.
   *
   * Le relevé se pose AVANT le message : s'il est refusé (la question n'en
   * était pas une, le fil a bougé, le chiffre est déjà posé), rien n'est
   * écrit et rien n'est facturé. L'inverse laisserait une bulle orpheline dans
   * le fil et un appel au modèle payé pour rien.
   */
  let releve = null;
  if (body?.ressenti) {
    const pose = poserCeQuIlDit(body.ressenti, userId);
    if (pose.erreur) { send('error', { error: pose.erreur }); return; }
    releve = pose;
    if (!text) text = `${Number(body.ressenti.valeur)}/10`;
  }

  if (!text && !pieces.length) { send('error', { error: 'texte vide' }); return; }
  // Un message qui n'est QUE des pieces jointes reste un message : sans cette
  // ligne il s'enregistrerait vide, et le fil montrerait une bulle blanche.
  if (!text) text = pieces.map(p => `[${p.nom}]`).join(' ');

  // Voir `POST /api/message` : la borne se pose avant de dater, et une date
  // explicite -- un jour passe ouvert a l'ecran -- l'emporte sur tout.
  noterBornesDites(text, userId);
  const date = body.date ?? jourVecu(userId);
  const messageId = addMessage({ ts: new Date().toISOString(), date, source: 'web', role: 'user', text, userId });
  // Avant l'envoi du fil ci-dessous : la bulle a ses images dès son premier rendu.
  if (pieces.length) poserApercus(messageId, pieces, userId);
  /* PAS DEUX FOIS LE MÊME INSTANT. `noterNoteDite` lit « 3/10 » dans une
     phrase et en fait un relevé — ce qui est exactement ce qu'on vient de
     poser, à la main, sur la question. Le laisser tourner ici relèverait le
     même geste deux fois : deux points au lieu d'un dans la journée, et deux
     unités mangées au budget qui décide quand le compagnon peut redemander. */
  if (!releve) noterNoteDite(text, messageId, date, userId);
  invalidate(userId);
  send('user', { messages: recentMessages(80, userId), ressentis: ressentisDuFil(userId) });

  const history = filAncre(FIL_TRANSMIS, userId).map(m => ({ role: m.role, text: m.text, ts: m.ts }));
  // Les pieces s'accrochent au message qu'on vient d'ecrire, pas a l'historique.
  if (pieces.length && history.length) history[history.length - 1].pieces = pieces;
  const settings = getSettings(userId);

  const before = usageFor(userId);
  // Le texte du message en cours declenche les echos ; ils repartent a part du
  // reste de la memoire, parce qu'ils changent a chaque phrase et que le reste
  // tient la journee (voir `recentMemory`).
  const memoire = recentMemory(date, userId, text);
  dernierAppelCompagnon.set(userId, Date.now());
  const indication = indicationDuTour(userId);
  const r = await reply(history, settings, {
    memory: memoire.stable,
    echos: [memoire.echos, indication].filter(Boolean).join('\n\n---\n\n') || null,
    blocsMemoire: memoire.tailles,
    onText: chunk => send('delta', { text: chunk }),
    onPense: chunk => send('pense', { text: chunk }),
    exhausted: before.exhausted,
    outils: outilsPour(userId, messageId, send),
    // Un soir grave, il réfléchit à fond, quel que soit le réglage d'effort.
    grave: conversationGrave(history)
  });
  /* Même ordre que sur l'autre route : la réponse d'abord, ce qu'elle a coûté
     ensuite — sans quoi la dépense ne peut nommer aucun message. */
  const idPet = addMessage({ ts: new Date().toISOString(), date, source: 'web', role: 'pet',
                             text: r.text, reflexion: r.pensee ?? null, repli: raisonDuRepli(r), userId });
  if (r.usage) recordUsage(userId, r.model, r.usage.input, r.usage.output,
                           r.usage.cacheLu, r.usage.cacheEcrit, 'chat', idPet, r.composition ?? null);
  send('done', {
    messages: recentMessages(80, userId),
    /* LES RELEVÉS REPARTENT AVEC LE FIL.
       La page fait `new Map(data.ressentis ?? [])` sur ces deux événements :
       sans le champ, elle reconstruisait une table VIDE à chaque échange et
       toutes les échelles déjà répondues disparaissaient de l'écran jusqu'au
       rechargement suivant. Le chiffre qu'on vient de poser s'effaçait au
       moment même où le compagnon commençait à répondre. */
    ressentis: ressentisDuFil(userId),
    /* Le coût de CETTE réponse, tout de suite : attendre le prochain
       chargement du fil pour l'afficher, c'est ne jamais le montrer au moment
       où il se rapporte à quelque chose qu'on vient de lire. */
    couts: Object.fromEntries(coutsParMessage([idPet], userId)),
    motifs: motifsDuFil(userId),
    /*
     * LA JOURNEE OU CE MESSAGE EST TOMBE.
     *
     * C'est le serveur qui la decide -- elle commence au lever, pas a minuit --
     * et l'onglet peut etre reste ouvert toute la nuit. Sans ce renvoi, le fil
     * continuerait a ecrire « aujourd'hui » sur la journee d'avant, et la note
     * du soir se poserait sur la mauvaise case.
     */
    jour: date,
    /*
     * LE DECOR CHANGE PENDANT LA CONVERSATION, PAS AU RECHARGEMENT.
     *
     * Il n'etait calcule que dans `/api/state`, c'est-a-dire une seule fois,
     * a l'ouverture de la page. On pouvait donc parler d'un deuil pendant une
     * heure devant le meme fond neutre, et decouvrir la pyramide le lendemain
     * en revenant -- sur une conversation qui n'avait plus rien a voir. Le
     * mecanisme entier existait et ne servait a rien.
     */
    ambiance: ambiance(userId),
    usage: usageFor(userId),
    backend: r.backend,
    model: r.model ?? null,
    degraded: r.degraded ?? null,
    refused: r.refused ?? false,
    exhausted: r.exhausted ?? false
  });
}

/**
 * Les outils, cables sur CE fil et CE message.
 *
 * Chaque geste est diffuse tout de suite (`send`) plutot qu'a la fin : le
 * compagnon pose souvent un repere avant d'ecrire sa phrase, et voir la marque
 * apparaitre pendant qu'il parle rend le geste lisible. Attendre la fin donnerait
 * l'impression que l'interface a change toute seule.
 *
 * La validation est ici et pas dans le prompt. Un modele peut halluciner une
 * date, un identifiant, un libelle de trois cents mots ; le prompt le lui
 * deconseille, le code le lui refuse. Un refus explicite lui permet de
 * corriger -- c'est pour ca qu'il rend une phrase et pas un code d'erreur.
 */
export function outilsPour(userId, messageId, send = () => {}) {
  // Les questions « combien, là ? » des dernières 48 h et les relevés du jour :
  // tout ce dont `peutDemander` a besoin pour trancher.
  const etatDemandes = () => ({
    demandes: demandesDepuis(new Date(Date.now() - 48 * 3600_000).toISOString(), userId),
    releves: relevesDuJour(today(), userId),
    date: today()
  });
  const rappelFormules = () => {
    const f = formulesRecentes(etatDemandes().demandes);
    return f.length ? ` Formule-la autrement que : ${f.map(x => `« ${x} »`).join(', ')}.` : '';
  };
  return {
    poser_repere: ({ date, label }) => {
      const d = String(date ?? '').trim();
      const l = String(label ?? '').trim().replace(/\s+/g, ' ');
      if (!/^\d{4}-\d{2}-\d{2}$/.test(d)) return { erreur: 'Date invalide : il faut AAAA-MM-JJ.' };
      if (d > today()) return { erreur: "Cette date est dans le futur. Un repère marque ce qui a eu lieu." };
      if (l.length < 3) return { erreur: 'Libellé trop court.' };
      if (l.length > 60) return { erreur: 'Libellé trop long : trois à six mots.' };
      const doublon = allEvents(userId).some(e => e.date === d && e.label.toLowerCase() === l.toLowerCase());
      if (doublon) return { erreur: 'Ce repère existe déjà à cette date.' };

      const ev = addEvent({ date: d, label: l, userId });
      const fait = { type: 'repere', ...ev, theme: themeDe(l) };
      send('geste', fait);
      return { message: `Repère posé le ${d} : « ${l} ».`, fait };
    },

    /*
     * CORRIGER, ET PAS EFFACER.
     *
     * Il peut deplacer une date et reecrire un libelle ; il ne peut pas faire
     * disparaitre un fait. Effacer le repere de quelqu'un sur le jugement d'un
     * modele est une autre chose que corriger une faute de frappe -- et la
     * personne a un bouton pour ca dans « Annee ».
     *
     * Les memes verrous qu'a la pose, aux memes valeurs : une correction qui
     * accepterait une date dans le futur ou un libelle de trois cents mots
     * ouvrirait par la porte de derriere ce que la pose refuse par la grande.
     */
    corriger_repere: ({ id, date, label }) => {
      const n = Number(id);
      if (!Number.isInteger(n)) return { erreur: 'Identifiant manquant. Cherche-le avec chercher_repere.' };
      const ev = allEvents(userId).find(e => e.id === n);
      if (!ev) return { erreur: `Aucun repère #${n}. Cherche-le avec chercher_repere.` };

      const patch = {};
      if (date != null) {
        const d = String(date).trim();
        if (!/^\d{4}-\d{2}-\d{2}$/.test(d)) return { erreur: 'Date invalide : il faut AAAA-MM-JJ.' };
        if (d > today()) return { erreur: "Cette date est dans le futur. Un repère marque ce qui a eu lieu." };
        // Une periode dont le debut passerait apres la fin n'existe pas : la
        // barre se dessinerait a l'envers, sur une largeur negative.
        if (ev.fin && d > ev.fin) return { erreur: `Ce repère finit le ${ev.fin} : il ne peut pas commencer après.` };
        patch.date = d;
      }
      if (label != null) {
        const l = String(label).trim().replace(/\s+/g, ' ');
        if (l.length < 3) return { erreur: 'Libellé trop court.' };
        if (l.length > 60) return { erreur: 'Libellé trop long : trois à six mots.' };
        patch.label = l;
        /*
         * ON NE TOUCHE PAS AU THEME, ET C'EST CE QUI LE FAIT SUIVRE.
         *
         * Un repere pose sans theme n'en stocke aucun : il est DEDUIT du
         * libelle a l'affichage, partout. Corriger le libelle suffit donc a
         * corriger l'icone -- « rupture » devient « pause » et le cœur brise
         * s'en va tout seul.
         *
         * Et un theme STOCKE l'a ete par un choix a la main dans Annee : le
         * rededuire ici ecraserait une declaration par une deduction, ce que le
         * produit ne fait nulle part.
         */
      }
      if (!Object.keys(patch).length) return { erreur: 'Rien à corriger : donne une date, un libellé, ou les deux.' };

      const avant = { date: ev.date, label: ev.label };
      const maj = updateEvent(n, patch, userId);
      if (!maj) return { erreur: 'La correction n’a pas abouti.' };
      // Le theme du geste est deduit ici comme partout ailleurs a l'affichage.
      const fait = { type: 'repere', corrige: true, avant, ...maj, theme: maj.theme ?? themeDe(maj.label) };
      send('geste', fait);
      const quoi = [patch.date ? `du ${avant.date} au ${maj.date}` : null,
                    patch.label ? `« ${avant.label} » → « ${maj.label} »` : null].filter(Boolean).join(', ');
      return { message: `Repère #${n} corrigé : ${quoi}.`, fait };
    },

    /*
     * UN NOM DE MOTIF EST UNE HYPOTHESE, ET UNE HYPOTHESE SE CORRIGE.
     *
     * L'identifiant, la teinte et les occurrences ne bougent pas : le motif est
     * le meme objet, il a change de nom, pas de nature. Sans ce chemin, la
     * seule facon de corriger etait d'en declarer un nouveau -- et de perdre
     * les occurrences deja marquees, c'est-a-dire ce qui faisait sa valeur.
     */
    renommer_motif: ({ id, nom, mecanisme }) => {
      const n = Number(id);
      if (!Number.isInteger(n)) return { erreur: 'Identifiant manquant.' };
      if (nom == null && mecanisme == null) {
        return { erreur: 'Rien à changer : donne un nom, une description, ou les deux.' };
      }
      if (nom != null) {
        const v = String(nom).trim().replace(/\s+/g, ' ');
        if (v.length < 3 || v.length > 40) return { erreur: 'Le nom fait deux à quatre mots.' };
      }
      if (mecanisme != null && String(mecanisme).trim().length < 10) {
        return { erreur: 'Décris le mécanisme en une phrase.' };
      }
      const avant = allMotifs(userId).find(x => x.id === n);
      if (!avant) return { erreur: `Aucun motif #${n}.` };

      const r = renommerMotif(n, { nom, mecanisme }, userId);
      if (r.erreur === 'introuvable') return { erreur: `Aucun motif #${n}.` };
      if (r.erreur) return { erreur: `Impossible : ${r.erreur}.` };

      const motif = allMotifs(userId).find(x => x.id === n);
      const fait = { type: 'motif', renomme: true, avant: avant.nom, ...motif };
      send('geste', fait);
      return { message: avant.nom !== motif.nom
        ? `Motif #${n} renommé : « ${avant.nom} » → « ${motif.nom} ». Ses ${motif.vues} occurrences sont gardées.`
        : `Motif #${n} : description réécrite.`, fait };
    },

    suivre_motif: ({ nom, mecanisme }) => {
      const n = String(nom ?? '').trim().replace(/\s+/g, ' ');
      const m = String(mecanisme ?? '').trim().replace(/\s+/g, ' ');
      if (n.length < 3 || n.length > 40) return { erreur: 'Le nom fait deux à quatre mots.' };
      if (m.length < 10) return { erreur: 'Décris le mécanisme en une phrase.' };
      if (allMotifs(userId).length >= 12) {
        return { erreur: 'Douze motifs suivis, c\'est le maximum. Au-delà, plus rien ne ressort.' };
      }
      const { id, existait } = addMotif({ nom: n, mecanisme: m, userId });
      if (existait) return { erreur: `Ce motif existe déjà (identifiant ${id}).` };
      marquerMotif(id, messageId, userId);
      const motif = allMotifs(userId).find(x => x.id === id);
      const fait = { type: 'motif', nouveau: true, ...motif };
      send('geste', fait);
      return { message: `Motif « ${n} » suivi, identifiant ${id}.`, fait };
    },

    /*
     * Ranger : le seul chemin d'ecriture vers le carnet, et il ne prend PAS de
     * texte. Le texte vient de la ligne `messages`, telle qu'elle a ete ecrite.
     * Le compagnon declenche le rangement ; il ne dicte jamais ce qui est
     * range. Du texte genere qui se glisserait ici lui reviendrait ensuite,
     * dans « explorer un theme », comme si la personne l'avait ecrit.
     */
    /*
     * RELEVER OU QUELQU'UN SEMBLE ETRE, SANS RIEN NOTER.
     *
     * Le releve n'est PAS envoye en `geste` : les gestes s'affichent au pied de
     * la conversation (« repere pose », « motif suivi »), et voir apparaitre
     * « il t'a mis a 3 » pendant qu'on raconte sa soiree serait exactement le
     * verdict que ce produit ne pose jamais. Le releve travaille en silence ;
     * ce qui remonte a l'ecran, plus tard, est l'AMPLITUDE de la journee.
     */
    relever_humeur: ({ valeur, quoi }) => {
      const v = Math.round(Number(valeur));
      const q = String(quoi ?? '').trim().replace(/\s+/g, ' ');
      if (!Number.isFinite(v) || v < 0 || v > 10) return { erreur: 'La valeur va de 0 à 10.' };
      if (q.length < 8) return { erreur: 'Dis en une phrase à quoi tu le vois.' };
      // Huit par jour : au-dela, ce n'est plus un basculement qu'on releve,
      // c'est un commentaire continu, et l'ecart perd son sens.
      if (relevesDuJour(today(), userId).length >= 8) {
        return { erreur: 'Assez de relevés pour aujourd\'hui.' };
      }
      const r = addReleve({ messageId, date: today(), valeur: v, quoi: q, userId });
      /*
       * LE RELEVÉ PEUT OUVRIR UNE QUESTION -- PARFOIS.
       *
       * C'est le seul moment où le compagnon apprend qu'il a le droit de
       * demander son chiffre à la personne : juste après une bascule, et
       * seulement si `peutDemander` l'accorde. Le reste du temps, la phrase
       * qu'il reçoit ne dit rien de la question, pour ne pas la lui souffler.
       */
      const verdict = peutDemander(etatDemandes());
      const suite = verdict.ok
        ? ` Tu PEUX, si ça vient naturellement, lui demander où il en est lui-même, de 0 à 10 : appelle d'abord demander_note avec ta question.${rappelFormules()}`
        : '';
      return { message: `Relevé posé (${v}/10). N'en parle pas.${suite}`, fait: null, silencieux: true, r };
    },

    /*
     * DEMANDER SON CHIFFRE, AU LIEU DE LE DEVINER.
     *
     * Le compagnon annonce ici la question qu'il va poser, AVANT de l'écrire.
     * Le code a le dernier mot : sans bascule récente, trop tôt, trop souvent,
     * ou après une question restée sans réponse, c'est non -- et il ne la pose
     * pas. La formule est gardée pour qu'il ne répète jamais la même.
     */
    demander_note: ({ formule }) => {
      const f = String(formule ?? '').trim().replace(/\s+/g, ' ');
      if (f.length < 6) return { erreur: 'Écris la question telle que tu vas la poser.' };
      const verdict = peutDemander(etatDemandes());
      if (!verdict.ok) return { erreur: `Pas maintenant (${verdict.pourquoi}). Ne pose pas la question, continue la conversation.` };
      const recentes = formulesRecentes(etatDemandes().demandes).map(x => x.toLowerCase());
      if (recentes.includes(f.toLowerCase())) return { erreur: `Tu l'as déjà formulée exactement comme ça. Dis-le autrement.${rappelFormules()}` };
      addDemandeNote({ messageId, date: today(), formule: f, userId });
      return { message: 'Tu peux la poser. Une seule fois, en passant ; s\'il ne répond pas, tu laisses.', silencieux: true };
    },

    /*
     * SA RÉPONSE, ET SEULEMENT SA RÉPONSE.
     *
     * N'écrit que si une question est ouverte : le compagnon ne peut pas
     * « enregistrer » un chiffre qu'on ne lui a pas donné. Ce n'est ni sa note
     * du soir ni un relevé -- c'est sa parole à cet instant, rangée à part.
     */
    noter_moment: ({ valeur }) => {
      const v = Number(valeur);
      if (!Number.isInteger(v) || v < 0 || v > 10) return { erreur: 'La valeur est un entier de 0 à 10, celui qu\'il a donné.' };
      const ouverte = demandeOuverte(etatDemandes().demandes, today());
      if (!ouverte) return { erreur: "Aucune question ouverte : n'enregistre que le chiffre qu'il donne en réponse à demander_note." };
      repondreDemandeNote(ouverte.id, v, userId);
      return { message: `Noté (${v}/10), à part de sa note du soir. Ne commente pas le chiffre.`, silencieux: true };
    },

    ranger_notes: ({ jour, quand }) => {
      if (!messageId) return { erreur: "Rien a ranger : aucun message en cours." };
      const j = jour == null ? null : String(jour).trim();
      if (j !== null && !ISO_JOUR.test(j)) return { erreur: 'Date invalide : il faut AAAA-MM-JJ.' };
      if (j !== null && j > today()) return { erreur: 'Cette date est dans le futur.' };
      // « quand » est recopie tel quel et n'est JAMAIS analyse ni trie : ce sont
      // les mots de la personne pour dire qu'elle ne sait plus.
      const q = quand == null ? null : String(quand).trim().slice(0, 60) || null;
      const r = rangerMessage(messageId, { jour: j, quand: q }, userId);
      if (r.erreur) return { erreur: r.erreur };
      invalidate(userId);
      const fait = { type: 'note', id: r.note.id, jour: j, quand: q,
                     taille: r.note.texte.length };
      send('geste', fait);
      return { message: `Rangé dans ses notes${j ? ` (le ${j})` : q ? ` (« ${q} »)` : ''}. `
                      + `Ce texte ne compte plus comme sa journée.`, fait };
    },

    /*
     * Chercher dans ses journees. C'est la meme recherche que les echos, mais
     * declenchee par le compagnon plutot que par le message en cours : elle sert
     * quand la conversation touche a quelque chose d'ancien que le message seul
     * ne peut pas retrouver.
     */
    chercher_journees: ({ mot }) => {
      const m = String(mot ?? '').trim();
      if (m.length < 2 || m.length > 40) return { erreur: 'Donne un ou deux mots, entre 2 et 40 caractères.' };
      const { index, rows, byDate } = series(userId);
      const hits = search(index, m, { limit: 5 });
      const lignes = hits.map(h => {
        const r = rows.find(x => x.date === h.id);
        if (!r?.text?.trim()) return null;
        const t = r.text.length > ECHO_CAR ? r.text.slice(0, ECHO_CAR) + '… (coupée)' : r.text;
        const n = byDate.get(h.id)?.note;
        return `[le ${h.id}${n !== null && n !== undefined ? ` · ${n}/10` : ''}] ${t}`;
      }).filter(Boolean);
      if (!lignes.length) return { message: `Rien dans ses journées sur « ${m} ».` };
      return { message: `${lignes.length} journée(s) sur « ${m} » :\n${lignes.join('\n')}` };
    },

    /*
     * LA PIOCHE.
     *
     * Le pendant de la fenetre courte : le compagnon n'a plus la grille entiere
     * dans le contexte, il vient la lire ici, par morceaux, quand la
     * conversation y va. `chercher_journees` cherchait deja dans le passe, mais
     * par MOT -- « quand est-ce que j'ai arrete de dormir ? » ne se cherche pas
     * par mot, il se lit par date.
     */
    lire_grille: ({ debut, fin }) => {
      const b = bornerPeriode(debut, fin);
      if (b.erreur) return { erreur: b.erreur };
      const { rows } = series(userId);
      const extrait = grilleExtrait(rows, b);
      if (!extrait) return { message: `Aucune journée notée entre le ${b.debut} et le ${b.fin}.` };
      return { message: `Ses notes du ${b.debut} au ${b.fin} :\n${extrait}` };
    },

    /*
     * Sur une frise de quarante reperes, la liste transmise ne suffit plus a
     * voir si celui qu'on allait poser existe deja sous d'autres mots.
     */
    chercher_repere: ({ mot }) => {
      const m = String(mot ?? '').trim();
      if (m.length < 2 || m.length > 40) return { erreur: 'Donne un ou deux mots, entre 2 et 40 caractères.' };
      const mots = m.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').split(/\s+/);
      const norm = t => t.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
      const hits = allEvents(userId)
        .filter(e => mots.some(w => norm(e.label).includes(w)))
        .slice(0, 6);
      if (!hits.length) return { message: `Aucun repère sur « ${m} ».` };
      return { message: `${hits.length} repère(s) sur « ${m} » :\n`
        + hits.map(e => `#${e.id} ${e.date}${e.fin ? ` → ${e.fin}` : ''} · ${e.label}`).join('\n') };
    },

    lire_carnet: ({ mot }) => {
      const m = String(mot ?? '').trim();
      if (m.length < 2 || m.length > 40) return { erreur: 'Donne un seul mot, entre 2 et 40 caractères.' };
      const { indexCarnet, carnet } = series(userId);
      const hits = search(indexCarnet, m, { limit: 5 });
      if (!hits.length) return { message: `Rien dans son carnet sur « ${m} ».` };
      const parId = new Map(carnet.map(c => [`n${c.id}`, c]));
      const lignes = hits.map(h => {
        const c = parId.get(h.id);
        if (!c) return null;
        const etiq = c.jour ? `[le ${c.jour}]` : c.quand ? `[sans date, « ${c.quand} »]` : '[sans date]';
        const t = c.texte.length > CARNET_CAR ? c.texte.slice(0, CARNET_CAR) + '… (coupée)' : c.texte;
        return `${etiq} ${t}`;
      }).filter(Boolean);
      return { message: `${lignes.length} note(s) de son carnet sur « ${m} » :\n${lignes.join('\n')}` };
    },

    /*
     * L'HEURE DE SON LEVER, RANGEE COMME UNE MESURE.
     *
     * Elle rejoint les mesures du quantified self plutot qu'une table a elle :
     * c'est la meme donnee, elle repond a la meme question, et `nuitDe` la
     * relit sans rien savoir d'ou elle vient. Ce que la personne DIT passe
     * devant ce que la machine mesure -- voir `jour-vecu.js`.
     */
    noter_bornes: ({ genre, heure, jour }) => {
      const g = genre === 'coucher' ? 'coucher' : genre === 'lever' ? 'lever' : null;
      if (!g) return { erreur: 'Le genre doit être « lever » ou « coucher ».' };
      if (enMinutes(heure) == null) return { erreur: 'Donne une heure en HH:MM, sur 24 heures.' };
      const d = /^\d{4}-\d{2}-\d{2}$/.test(String(jour ?? '')) ? jour : today();
      poserMesure({ date: d, source: SOURCE_DIT, cle: g === 'lever' ? CLE_LEVER : CLE_COUCHER,
                    texte: String(heure).trim(), userId });
      // Meme recalage que par la phrase : la nuit qu'on vient de fermer rejoint
      // la journee qu'elle terminait.
      const bouges = recalerLaNuit(d, userId);
      return { message: `Noté : ${g} à ${heure} le ${d}.`
        + (bouges ? ` ${bouges} message(s) de cette nuit-là sont rangés sur la veille.` : '') };
    },

    marquer_motif: ({ id }) => {
      const m = marquerMotif(Number(id), messageId, userId);
      if (!m) return { erreur: `Aucun motif d'identifiant ${id}.` };
      const motif = allMotifs(userId).find(x => x.id === m.id);
      const fait = { type: 'motif', nouveau: false, messageId, ...motif };
      send('geste', fait);
      return { message: `Occurrence notée pour « ${m.nom} ».` };
    }
  };
}

/** Les motifs portes par les messages du fil courant, pour les teinter. */
export function motifsDuFil(userId = OWNER) {
  const msgs = recentMessages(80, userId);
  /*
   * LA SERIE D'UN MOTIF, DANS LA MEME ECHELLE QUE CELLE D'UN THEME.
   *
   * Les deux se lisent cote a cote dans « Ma carte », avec les memes petites
   * barres : il faut donc qu'un motif a trois occurrences dans le mois et un
   * theme « dominant » ne se dessinent pas a la meme hauteur par accident.
   *
   * L'echelle des themes est 0-3, decidee par le modele. Celle d'un motif est
   * un COMPTE, sans plafond. On la ramene donc a 0-3 en la divisant par le mois
   * le plus fourni de CE motif : la barre dit « par rapport a ses autres mois »,
   * ce qui est la seule comparaison honnete -- comparer les motifs entre eux
   * ferait dependre la forme de l'un du bavardage de l'autre.
   */
  const series = motifSeries(userId);
  const liste = allMotifs(userId).map(m => {
    const brut = series.get(m.id) ?? [];
    const max = Math.max(1, ...brut.map(p => p.n));
    return {
      ...m,
      /*
       * TOUS LES JOURS, PAS LES VINGT-QUATRE DERNIERS.
       *
       * Le `slice(-24)` datait du regroupement mensuel : vingt-quatre mois de
       * frise. En jours, il coupait a vingt-quatre OCCURRENCES — c'est-a-dire
       * qu'un mecanisme reconnu cent fois n'en montrait que la fin, sans que
       * rien ne le dise. L'ecran, lui, place les jours sur un axe de temps
       * reel : il n'a pas besoin qu'on lui en cache.
       */
      serie: brut.map(p => ({
        periode: p.periode,
        // Jamais zero quand il s'est passe quelque chose : une barre invisible
        // dirait « rien ce jour-la » alors qu'il y a eu une occurrence.
        valeur: Math.max(1, Math.round((p.n / max) * 3))
      }))
    };
  });
  return { liste, parMessage: motifsDesMessages(msgs.map(m => m.id), userId) };
}
