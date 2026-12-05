// Données de la « famille » de démo : 8 animaux, 4 photos chacun.
// Les photos sont servies depuis public/demo-photos/ (crédits dans CREDITS.md).
// Les alias sont comparés après normalisation (minuscules, sans accents).

const photos = (id) => [1, 2, 3, 4].map((n) => `/demo-photos/${id}-${n}.jpg`);

export const FAMILY_MEMBERS = [
  { id: 'caramel', name: 'Caramel', species: 'chat roux',          photos: photos('caramel'), aliases: ['caramel', 'chat'] },
  { id: 'pixel',   name: 'Pixel',   species: 'dalmatien',          photos: photos('pixel'),   aliases: ['pixel', 'dalmatien', 'chien'] },
  { id: 'choupi',  name: 'Choupi',  species: 'hérisson',           photos: photos('choupi'),  aliases: ['choupi', 'herisson'] },
  { id: 'roxy',    name: 'Roxy',    species: 'renard roux',        photos: photos('roxy'),    aliases: ['roxy', 'renard'] },
  { id: 'bambou',  name: 'Bambou',  species: 'panda',              photos: photos('bambou'),  aliases: ['bambou', 'panda'] },
  { id: 'flocon',  name: 'Flocon',  species: 'harfang des neiges', photos: photos('flocon'),  aliases: ['flocon', 'chouette', 'hibou', 'harfang'] },
  { id: 'kiwi',    name: 'Kiwi',    species: 'ara rouge',          photos: photos('kiwi'),    aliases: ['kiwi', 'perroquet', 'ara'] },
  { id: 'pompon',  name: 'Pompon',  species: 'lama',               photos: photos('pompon'),  aliases: ['pompon', 'lama', 'alpaga'] },
];

// Toutes les photos à plat (pour Memory et Puzzle).
export const ALL_PHOTOS = FAMILY_MEMBERS.flatMap((m) => m.photos);

// Forme : { caramel: ['caramel', 'chat'], ... }
export const ALIASES = Object.fromEntries(FAMILY_MEMBERS.map((m) => [m.id, m.aliases]));
