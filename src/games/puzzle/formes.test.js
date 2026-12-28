import { hasardDepuis } from './hasard.testutil';
import { CREUX, PLAT, TENON, tirerFormes } from './formes';

// Les tailles du jeu (DIFFICULTY_CONFIG de PuzzleGame, les mêmes en duel), puis des cas limites.
const TAILLES_DU_JEU = [[3, 3], [4, 4], [5, 5], [6, 6]];
const TAILLES_LIMITES = [[1, 1], [1, 5], [5, 1], [2, 2], [4, 3], [3, 4]];
const TOUTES = [...TAILLES_DU_JEU, ...TAILLES_LIMITES];
const COTES = ['haut', 'droite', 'bas', 'gauche'];
const OPPOSE = { [TENON]: CREUX, [CREUX]: TENON };

const piece = (formes, colonnes, c, l) => formes[l * colonnes + c];

describe.each(TOUTES)('%i colonnes × %i lignes', (colonnes, lignes) => {
  const formes = tirerFormes(colonnes, lignes, hasardDepuis(`essai-${colonnes}x${lignes}`));

  it('une pièce par case, chaque côté plat, tenon ou creux', () => {
    expect(formes).toHaveLength(colonnes * lignes);
    formes.forEach((p) => {
      expect(Object.keys(p).sort()).toEqual([...COTES].sort());
      COTES.forEach((cote) => expect([PLAT, TENON, CREUX]).toContain(p[cote]));
    });
  });

  it('le bord est plat, l’intérieur jamais', () => {
    for (let l = 0; l < lignes; l++) {
      for (let c = 0; c < colonnes; c++) {
        const p = piece(formes, colonnes, c, l);
        expect(p.haut === PLAT).toBe(l === 0);
        expect(p.bas === PLAT).toBe(l === lignes - 1);
        expect(p.gauche === PLAT).toBe(c === 0);
        expect(p.droite === PLAT).toBe(c === colonnes - 1);
      }
    }
  });

  it('deux voisines s’emboîtent : un tenon face à un creux', () => {
    // [côté de la voisine, côté attendu], comparés ensemble (pas d'expect conditionnel).
    const paires = [];
    for (let l = 0; l < lignes; l++) {
      for (let c = 0; c < colonnes; c++) {
        const p = piece(formes, colonnes, c, l);
        if (c + 1 < colonnes) paires.push([piece(formes, colonnes, c + 1, l).gauche, OPPOSE[p.droite]]);
        if (l + 1 < lignes) paires.push([piece(formes, colonnes, c, l + 1).haut, OPPOSE[p.bas]]);
      }
    }
    expect(paires).toHaveLength((colonnes - 1) * lignes + colonnes * (lignes - 1));
    expect(paires.map(([v]) => v)).toEqual(paires.map(([, attendu]) => attendu));
  });
});

it.each(TAILLES_DU_JEU.concat([[2, 2], [4, 3]]))('%i × %i : les 4 coins ont exactement deux côtés plats', (colonnes, lignes) => {
  const formes = tirerFormes(colonnes, lignes, hasardDepuis('coins'));
  const plats = (p) => COTES.filter((cote) => p[cote] === PLAT).length;
  const coins = [[0, 0], [colonnes - 1, 0], [0, lignes - 1], [colonnes - 1, lignes - 1]];
  coins.forEach(([c, l]) => expect(plats(piece(formes, colonnes, c, l))).toBe(2));
  // Les autres pièces du bord en ont un, celles du milieu aucun.
  const autres = formes.filter((_, i) => !coins.some(([c, l]) => l * colonnes + c === i));
  autres.forEach((p) => expect(plats(p)).toBeLessThanOrEqual(1));
});

it('1 × 1, 1 × N, N × 1 : rien ne plante, les côtés sans voisine sont plats', () => {
  expect(tirerFormes(1, 1, hasardDepuis('x'))).toEqual([{ haut: PLAT, droite: PLAT, bas: PLAT, gauche: PLAT }]);
  tirerFormes(1, 4, hasardDepuis('x')).forEach((p) => {
    expect(p.gauche).toBe(PLAT);
    expect(p.droite).toBe(PLAT);
  });
  tirerFormes(4, 1, hasardDepuis('x')).forEach((p) => {
    expect(p.haut).toBe(PLAT);
    expect(p.bas).toBe(PLAT);
  });
});

it('la même graine donne les mêmes formes, une autre graine d’autres formes', () => {
  TAILLES_DU_JEU.forEach(([colonnes, lignes]) => {
    const a = tirerFormes(colonnes, lignes, hasardDepuis('duelA'));
    expect(tirerFormes(colonnes, lignes, hasardDepuis('duelA'))).toEqual(a);
    expect(tirerFormes(colonnes, lignes, hasardDepuis('duelB'))).not.toEqual(a);
  });
});

it('les formes ne dépendent que du hasard reçu : valeurs fixées', () => {
  // Calculées une fois : si elles changent, deux appareils qui partent d'une même graine n'auraient plus le même puzzle.
  // Pour chaque pièce, la première lettre de son côté droit puis de son côté bas.
  const droiteEtBas = tirerFormes(3, 3, hasardDepuis('duel')).map((p) => p.droite[0] + p.bas[0]);
  expect(droiteEtBas.join(' ')).toBe('tt tt pt ct tc pc cp cp pp');
});

it('un tirage par côté intérieur, et sans graine le tirage change d’une partie à l’autre', () => {
  const hasard = jest.fn(() => 0.3);
  tirerFormes(6, 6, hasard);
  expect(hasard).toHaveBeenCalledTimes(5 * 6 + 6 * 5);
  expect(tirerFormes(6, 6)).not.toEqual(tirerFormes(6, 6)); // Math.random : une chance sur 2^60 d'échouer
});

it('les deux formes sortent : tenon sous 0,5, creux au-dessus', () => {
  expect(tirerFormes(2, 1, () => 0.2)[0].droite).toBe(TENON);
  expect(tirerFormes(2, 1, () => 0.7)[0].droite).toBe(CREUX);
});

it('la frontière : 0,5 donne un creux', () => {
  expect(tirerFormes(2, 1, () => 0.5)[0].droite).toBe(CREUX);
});

it('les valeurs des côtés, celles que PZ2b lira', () => {
  expect(PLAT).toBe('plat');
  expect(TENON).toBe('tenon');
  expect(CREUX).toBe('creux');
});
