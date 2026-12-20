/**
 * L'astronaute : le compagnon, en petite 3D façon PlayStation 2.
 *
 * Gros, court, des proportions de jouet : un casque plus large que les
 * épaules, un ventre rond, des bras et des jambes en moignons. Il est
 * construit en polygones (une centaine de facettes), éclairé à plat, et rendu
 * à 56 × 56 pixels — puis agrandi SANS lissage. C'est ce qui fait la console
 * de 2002 : des facettes qui se voient, une palette réduite tramée, et des
 * sommets accrochés à la grille des pixels qui tremblent d'une image à
 * l'autre quand il bouge.
 *
 * POURQUOI UN RENDU LOGICIEL ET PAS WEBGL
 * Le fond animé tient déjà un contexte WebGL, et c'est lui qui a fait planter
 * Chrome (voir ambiance.js). Une figurine de cent triangles à 56 pixels se
 * rastérise en JavaScript en une milliseconde : aucun contexte de plus, aucun
 * shader à compiler, rien qui puisse tomber avec la carte graphique.
 *
 * POURQUOI UNE PLANCHE ET PAS UNE BOUCLE
 * Les douze images de son balancement sont rendues UNE fois, mises bout à
 * bout dans une seule image, et c'est le CSS qui les fait défiler
 * (`steps()`). Le compagnon s'insère partout en HTML (le rail, les Réglages,
 * deux vues) : une image animée par le CSS marche dans chacun de ces endroits
 * sans script à brancher, et rien ne tourne quand rien n'est affiché.
 *
 * D'OÙ VIENT L'HUMEUR
 * Du DÉCOR, comme pour le chaton avant lui — jamais de la note. Elle ne change
 * pas son visage (il n'en a pas : c'est une visière) mais pose un petit signe
 * en pixels au-dessus de lui, et règle la lumière de son antenne.
 */

/* =============================== la scène =============================== */

export const TAILLE = 56;        // côté d'une image, en pixels
export const IMAGES = 12;        // images d'un balancement

/* La palette, volontairement courte : la console n'avait pas les dégradés. */
const C = {
  combi:   [232, 228, 218],    // la combinaison, blanc cassé
  pli:     [196, 192, 184],    // les manches et les jambes, un ton dessous
  gant:    [150, 156, 166],
  botte:   [92, 98, 110],
  sac:     [176, 180, 186],
  visiere: [28, 40, 72],
  cadre:   [214, 160, 64],     // le cerclage doré du casque
  panneau: [60, 66, 78],
  rouge:   [222, 72, 64], vert: [96, 200, 120], bleu: [84, 150, 230],
  orange:  [236, 136, 52]
};

/* ------------------------- les formes de base ------------------------- */

/**
 * Un ellipsoïde en facettes. Peu de segments EXPRÈS : c'est le nombre de
 * facettes qui dit « 3D d'époque ».
 */
function ellipsoide(cx, cy, cz, rx, ry, rz, couleur, { u = 8, v = 6, brille = 0 } = {}) {
  const pts = [];
  for (let j = 0; j <= v; j++) {
    const phi = Math.PI * j / v;
    const ligne = [];
    for (let i = 0; i < u; i++) {
      const th = 2 * Math.PI * i / u;
      ligne.push([cx + rx * Math.sin(phi) * Math.cos(th), cy + ry * Math.cos(phi), cz + rz * Math.sin(phi) * Math.sin(th)]);
    }
    pts.push(ligne);
  }
  const tris = [];
  for (let j = 0; j < v; j++) for (let i = 0; i < u; i++) {
    const a = pts[j][i], b = pts[j][(i + 1) % u], c = pts[j + 1][(i + 1) % u], d = pts[j + 1][i];
    if (j > 0) tris.push({ p: [a, b, c], c: couleur, brille });
    if (j < v - 1) tris.push({ p: [a, c, d], c: couleur, brille });
  }
  return tris;
}

function boite(cx, cy, cz, sx, sy, sz, couleur) {
  const x0 = cx - sx / 2, x1 = cx + sx / 2, y0 = cy - sy / 2, y1 = cy + sy / 2, z0 = cz - sz / 2, z1 = cz + sz / 2;
  const v = [[x0, y0, z0], [x1, y0, z0], [x1, y1, z0], [x0, y1, z0], [x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]];
  const faces = [[0, 1, 2, 3], [5, 4, 7, 6], [4, 0, 3, 7], [1, 5, 6, 2], [3, 2, 6, 7], [4, 5, 1, 0]];
  return faces.flatMap(([a, b, c, d]) => [{ p: [v[a], v[b], v[c]], c: couleur }, { p: [v[a], v[c], v[d]], c: couleur }]);
}

/** Tourne un groupe de triangles autour d'un pivot (axe Z : un bras qui se balance). */
function pivoterZ(tris, px, py, a) {
  const c = Math.cos(a), s = Math.sin(a);
  return tris.map(t => ({ ...t, p: t.p.map(([x, y, z]) => [px + (x - px) * c - (y - py) * s, py + (x - px) * s + (y - py) * c, z]) }));
}

/* ------------------------------ le bonhomme ------------------------------ */

/*
 * Les proportions sont la blague : le casque (rayon 0,8) est plus large que le
 * ventre, le ventre plus large que haut, les jambes font à peine un quart de
 * sa taille. Un astronaute qu'on a envie de pousser du doigt.
 */
function astronaute({ balance = 0, antenne = C.rouge } = {}) {
  const t = [];
  // les jambes, en moignons, et les bottes
  for (const s of [-1, 1]) {
    t.push(...ellipsoide(0.42 * s, -1.02, 0, 0.32, 0.3, 0.32, C.pli, { u: 6, v: 4 }));
    t.push(...ellipsoide(0.44 * s, -1.28, 0.06, 0.36, 0.16, 0.42, C.botte, { u: 6, v: 4 }));
  }
  // le ventre : plus large que haut, c'est tout le personnage
  t.push(...ellipsoide(0, -0.38, 0, 0.98, 0.78, 0.82, C.combi, { u: 9, v: 6 }));
  // la ceinture orange, une bande posée sur le ventre
  t.push(...ellipsoide(0, -0.6, 0, 1.0, 0.12, 0.86, C.orange, { u: 9, v: 2 }));
  // le panneau de poitrine et ses trois boutons
  t.push(...boite(0, -0.22, 0.74, 0.56, 0.36, 0.12, C.panneau));
  [[C.rouge, -0.15], [C.vert, 0], [C.bleu, 0.15]].forEach(([c, x]) => t.push(...boite(x, -0.2, 0.81, 0.09, 0.09, 0.05, c)));
  // le sac à dos
  t.push(...boite(0, -0.18, -0.78, 1.15, 1.05, 0.42, C.sac));
  // les bras : courts, épais, et ils se balancent à contretemps
  for (const s of [-1, 1]) {
    const bras = [
      ...ellipsoide(1.0 * s, -0.26, 0.02, 0.3, 0.46, 0.3, C.pli, { u: 6, v: 4 }),
      ...ellipsoide(1.12 * s, -0.7, 0.06, 0.24, 0.22, 0.24, C.gant, { u: 6, v: 4 })
    ];
    t.push(...pivoterZ(bras, 0.82 * s, 0.05, s * (0.16 + balance * 0.14)));
  }
  // le casque : la tête est un bocal, plus gros que le reste
  t.push(...ellipsoide(0, 0.72, 0, 0.82, 0.78, 0.8, C.combi, { u: 10, v: 7 }));
  t.push(...ellipsoide(0, 0.64, 0.4, 0.68, 0.52, 0.46, C.cadre, { u: 10, v: 5 }));
  t.push(...ellipsoide(0, 0.65, 0.47, 0.6, 0.44, 0.45, C.visiere, { u: 10, v: 5, brille: 1 }));
  // l'antenne et sa lumière
  t.push(...boite(0.38, 1.6, -0.05, 0.06, 0.36, 0.06, C.gant));
  t.push(...ellipsoide(0.38, 1.84, -0.05, 0.13, 0.13, 0.13, antenne, { u: 5, v: 3, brille: 0.6 }));
  return t;
}

/* ============================== le rendu ============================== */

const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5].map(v => (v / 16 - 0.5));
const LUMIERE = norme([-0.55, 0.7, 0.62]);
const CONTRE = norme([0.7, 0.2, -0.65]);

function norme([x, y, z]) { const l = Math.hypot(x, y, z) || 1; return [x / l, y / l, z / l]; }

/**
 * Une image, en RGBA. Pure : pas de canvas, pas de document — elle tourne
 * telle quelle dans node, et c'est ce qui la rend testable.
 *
 * @param {{rotY?:number, bob?:number, balance?:number, antenne?:number[]}} pose
 * @returns {Uint8ClampedArray} TAILLE × TAILLE × 4
 */
export function rendreImage({ rotY = 0, bob = 0, balance = 0, antenne = C.rouge } = {}, taille = TAILLE) {
  const N = taille;
  const px = new Uint8ClampedArray(N * N * 4);
  const prof = new Float32Array(N * N).fill(Infinity);
  const cy = Math.cos(rotY), sy = Math.sin(rotY);
  // Un léger plongé : on le regarde d'un peu au-dessus, comme une figurine sur une table.
  const pl = 0.16, cp = Math.cos(pl), sp = Math.sin(pl);
  const vers = ([x, y, z]) => {
    const x1 = x * cy + z * sy, z1 = -x * sy + z * cy, y1 = y + bob;
    return [x1, y1 * cp - z1 * sp, y1 * sp + z1 * cp];
  };
  const D = 7.4, F = N * 1.94;                     // distance de la caméra, focale
  const ecran = ([x, y, z]) => {
    const w = D - z;
    // LE TREMBLEMENT DE LA CONSOLE : le sommet est arrondi au pixel près.
    return [Math.round(N / 2 + (x * F) / w), Math.round(N * 0.52 - (y - 0.2) * F / w), w];
  };
  for (const tri of astronaute({ balance, antenne })) {
    const v = tri.p.map(vers);
    // normale de la facette, dans le repère de la caméra
    const e1 = v[1].map((a, i) => a - v[0][i]), e2 = v[2].map((a, i) => a - v[0][i]);
    let n = norme([e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]]);
    if (n[2] < 0) n = n.map(a => -a);              // facettes sans sens d'enroulement : on tourne vers la caméra
    const dif = Math.max(0, n[0] * LUMIERE[0] + n[1] * LUMIERE[1] + n[2] * LUMIERE[2]);
    const bord = Math.max(0, n[0] * CONTRE[0] + n[1] * CONTRE[1] + n[2] * CONTRE[2]);
    const h = norme([LUMIERE[0], LUMIERE[1], LUMIERE[2] + 1]);
    const spec = tri.brille ? Math.pow(Math.max(0, n[0] * h[0] + n[1] * h[1] + n[2] * h[2]), 18) * tri.brille : 0;
    const k = 0.34 + 0.78 * dif + 0.22 * bord;
    const coul = tri.c.map(c => c * k + 255 * spec * 0.9);

    const s = v.map(ecran);
    const [a, b, c] = s;
    const aire = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
    if (aire === 0) continue;
    const x0 = Math.max(0, Math.min(a[0], b[0], c[0])), x1 = Math.min(N - 1, Math.max(a[0], b[0], c[0]));
    const y0 = Math.max(0, Math.min(a[1], b[1], c[1])), y1 = Math.min(N - 1, Math.max(a[1], b[1], c[1]));
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
      const qx = x + 0.5, qy = y + 0.5;
      const w0 = ((b[0] - qx) * (c[1] - qy) - (b[1] - qy) * (c[0] - qx)) / aire;
      const w1 = ((c[0] - qx) * (a[1] - qy) - (c[1] - qy) * (a[0] - qx)) / aire;
      const w2 = 1 - w0 - w1;
      if (w0 < 0 || w1 < 0 || w2 < 0) continue;
      const z = w0 * a[2] + w1 * b[2] + w2 * c[2];
      const i = y * N + x;
      if (z >= prof[i]) continue;
      prof[i] = z;
      // Palette réduite, tramée : 32 niveaux par couleur, comme un tampon 15 bits.
      const d = BAYER[(y & 3) * 4 + (x & 3)] * 8;
      for (let q = 0; q < 3; q++) px[i * 4 + q] = Math.min(248, Math.max(0, Math.round((coul[q] + d) / 8) * 8));
      px[i * 4 + 3] = 255;
    }
  }
  contourner(px, N);
  return px;
}

/*
 * UN LISERÉ SOMBRE AUTOUR DE LA SILHOUETTE. Le fond de l'application est
 * presque noir et le contour du casque, éclairé de face, s'y perdait par
 * endroits. Un pixel de bord suffit à le décoller, sans dessiner de trait.
 */
function contourner(px, N) {
  const plein = i => px[i * 4 + 3] === 255;
  const bord = [];
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const i = y * N + x;
    if (plein(i)) continue;
    if ((x > 0 && plein(i - 1)) || (x < N - 1 && plein(i + 1)) || (y > 0 && plein(i - N)) || (y < N - 1 && plein(i + N))) bord.push(i);
  }
  for (const i of bord) { px[i * 4] = 12; px[i * 4 + 1] = 14; px[i * 4 + 2] = 22; px[i * 4 + 3] = 230; }
}

/* ============================ les humeurs ============================ */

/*
 * Les mêmes vingt-et-une humeurs que le chaton, pour que le reste de
 * l'application n'ait rien à réapprendre. Une visière n'a pas d'expression :
 * l'humeur devient un SIGNE au-dessus de lui (ou rien), et la couleur de son
 * antenne. Peu de signes, et la plupart des humeurs n'en portent aucun — un
 * compagnon qui affiche un pictogramme à chaque instant devient un voyant.
 */
const SIGNES = {
  // 7 de large, '#' = allumé
  dodo:      ['####...', '...#...', '..#....', '.#.....', '####...', '....###', '.....#.', '....###'],
  question:  ['.###...', '#...#..', '....#..', '...#...', '..#....', '.......', '..#....'],
  exclam:    ['..#....', '..#....', '..#....', '..#....', '..#....', '.......', '..#....'],
  coeur:     ['.......', '.##.##.', '#######', '#######', '.#####.', '..###..', '...#...'],
  etincelle: ['...#...', '...#...', '..###..', '#######', '..###..', '...#...', '...#...'],
  goutte:    ['...#...', '..###..', '..###..', '.#####.', '.#####.', '..###..', '.......']
};

export const HUMEURS = {
  neutre:        { signe: null,        antenne: 'rouge' },
  heureux:       { signe: null,        antenne: 'vert' },
  calme:         { signe: null,        antenne: 'bleu' },
  triste:        { signe: 'goutte',    antenne: 'bleu' },
  reflexion:     { signe: null,        antenne: 'orange' },
  surpris:       { signe: 'exclam',    antenne: 'orange' },
  curieux:       { signe: 'question',  antenne: 'vert' },
  reconnaissant: { signe: 'coeur',     antenne: 'rouge' },
  fatigue:       { signe: null,        antenne: 'pli' },
  inquiet:       { signe: 'goutte',    antenne: 'orange' },
  motive:        { signe: 'etincelle', antenne: 'vert' },
  decu:          { signe: null,        antenne: 'pli' },
  serein:        { signe: null,        antenne: 'bleu' },
  questionnant:  { signe: 'question',  antenne: 'orange' },
  timide:        { signe: null,        antenne: 'rouge' },
  contrarie:     { signe: null,        antenne: 'rouge' },
  pensif:        { signe: null,        antenne: 'bleu' },
  rassure:       { signe: 'coeur',     antenne: 'vert' },
  endormi:       { signe: 'dodo',      antenne: 'pli' },
  inspire:       { signe: 'etincelle', antenne: 'orange' }
};

export const DEFAUT = 'neutre';

function poserSigne(px, N, nom) {
  const m = SIGNES[nom];
  if (!m) return;
  const ox = N - 10, oy = 2;
  for (let y = 0; y < m.length; y++) for (let x = 0; x < m[y].length; x++) {
    if (m[y][x] !== '#') continue;
    const i = ((oy + y) * N + ox + x) * 4;
    px[i] = 244; px[i + 1] = 236; px[i + 2] = 210; px[i + 3] = 255;
  }
}

/**
 * Les douze images d'un balancement, bout à bout : TAILLE*IMAGES × TAILLE.
 * Un endormi bouge moins, un motivé un peu plus — c'est tout ce que l'humeur
 * change au mouvement.
 */
export function planche(humeur = DEFAUT, taille = TAILLE) {
  const h = HUMEURS[humeur] ?? HUMEURS[DEFAUT];
  const N = taille, L = N * IMAGES;
  const out = new Uint8ClampedArray(L * N * 4);
  const ampleur = h.signe === 'dodo' ? 0.45 : h.signe === 'etincelle' ? 1.25 : 1;
  for (let f = 0; f < IMAGES; f++) {
    const t = (f / IMAGES) * Math.PI * 2;
    // L'antenne clignote une image sur six : assez pour vivre, pas assez pour alerter.
    const allumee = f % 6 !== 5;
    const img = rendreImage({
      rotY: Math.sin(t) * 0.42 * ampleur,
      bob: Math.abs(Math.sin(t)) * 0.07 * ampleur,
      balance: Math.sin(t + 0.8) * ampleur,
      antenne: allumee ? C[h.antenne] : C.panneau
    }, N);
    poserSigne(img, N, h.signe);
    for (let y = 0; y < N; y++) out.set(img.subarray(y * N * 4, (y + 1) * N * 4), (y * L + f * N) * 4);
  }
  return out;
}

/* ============================ dans la page ============================ */

const URLS = new Map();

/**
 * L'adresse de la planche d'une humeur, fabriquée au premier besoin puis
 * gardée. Une adresse `blob:` et pas une `data:` : le balisage du compagnon est
 * recopié dans plusieurs vues, et vingt kilo-octets de base64 dans chaque
 * copie alourdiraient chaque rendu pour rien.
 */
function urlDe(humeur) {
  if (URLS.has(humeur)) return URLS.get(humeur);
  if (typeof document === 'undefined') return null;
  const N = TAILLE, px = planche(humeur, N);
  const cv = document.createElement('canvas');
  cv.width = N * IMAGES; cv.height = N;
  cv.getContext('2d').putImageData(new ImageData(px, N * IMAGES, N), 0, 0);
  const data = cv.toDataURL('image/png');
  const octets = Uint8Array.from(atob(data.split(',')[1]), c => c.charCodeAt(0));
  const url = URL.createObjectURL(new Blob([octets], { type: 'image/png' }));
  URLS.set(humeur, url);
  return url;
}

/**
 * Le balisage du compagnon. Une seule balise, animée par le CSS (`.astro`).
 * @param {string} humeur  une clé de HUMEURS
 */
export function astronauteMarkup(humeur = DEFAUT) {
  const h = HUMEURS[humeur] ? humeur : DEFAUT;
  const url = urlDe(h);
  return `<span class="astro" role="img" aria-label="l’astronaute" data-humeur="${h}"${
    url ? ` style="background-image:url(${url})"` : ''}></span>`;
}

/* ------------------- du décor à l'humeur ------------------- */

/*
 * Chaque scène donne DEUX humeurs : la seconde quand l'énergie est basse.
 * L'énergie vaut 0,35 sans note du jour : le seuil est posé sous cette valeur,
 * pour qu'il ne s'endorme pas tous les matins avant qu'on ait noté.
 */
const PAR_SCENE = {
  drift:    ['neutre',    'pensif'],
  brume:    ['pensif',    'fatigue'],
  abyss:    ['triste',    'triste'],
  eclipse:  ['inquiet',   'inquiet'],
  voidwell: ['fatigue',   'endormi'],
  monolith: ['serein',    'contrarie'],
  grain:    ['curieux',   'surpris'],
  mandel:   ['reflexion', 'inspire'],
  aube:     ['motive',    'serein'],
  pluie:    ['pensif',    'calme']
};

const SEUIL_BAS = 0.3;

export function humeurDe(scene, energie = 0.35) {
  const paire = PAR_SCENE[scene] ?? PAR_SCENE.drift;
  return energie < SEUIL_BAS ? paire[1] : paire[0];
}
