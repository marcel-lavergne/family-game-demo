# Family Game — démo

> Trois jeux photo en temps réel (Memory, puzzle et blind test), avec classement, chat et duels entre joueurs.

**[▶ Jouer à la démo]([LIEN DE LA DÉMO])** · pas de compte à créer : choisissez un pseudo et c'est parti.
Pour tester le chat et les duels seul, ouvrez la démo dans **deux onglets** : chaque onglet est un joueur différent.

![Aperçu du Memory](docs/apercu-memory.gif)

## À l'origine

J'ai d'abord développé Family Game pour ma famille : nos photos, nos prénoms, nos records. Cette version est une démo publique de la même application. Les photos de famille sont remplacées par des animaux, et la connexion se fait de façon anonyme.

## Fonctionnalités

- **Memory** : 4 niveaux (de 8 à 30 paires), aperçu des cartes au départ, combos et paire bonus qui révèle une partie du plateau.
- **Puzzle** : de 9 à 36 pièces à glisser-déposer, à la souris comme au doigt, avec aimantation et échange de pièces.
- **Blind test** : une photo floue qui se dévoile en 15 secondes. Plus on répond vite, plus on marque de points.
- **Classements** par jeu et par niveau, avec record personnel.
- **Chat** global et privé en temps réel, avec la présence des joueurs (en ligne, absent).
- **Duels** en direct (on suit la partie de l'adversaire pendant qu'il joue) ou en différé, avec gestion de l'abandon.
- **Connexion anonyme** avec un pseudo, sans mot de passe.
- **Responsive** : jouable sur ordinateur et sur mobile.

| Memory | Duel en direct | Classement |
|---|---|---|
| ![Memory](docs/memory.png) | ![Duel](docs/duel.png) | ![Classement](docs/scores.png) |

## Stack technique

- **React** (Create React App)
- **Firebase** : Authentication (connexion anonyme) et Cloud Firestore (données en temps réel)
- **Règles de sécurité Firestore**, testées avec l'émulateur Firebase (26 tests)
- **Netlify** pour l'hébergement et le déploiement continu

## Difficultés techniques résolues

<!-- À RÉÉCRIRE AVEC MES MOTS : ce sont mes notes de départ -->

- **Le système de score du Memory.** Chaque paire rapporte des points selon le niveau (×1 à ×4), les combos ajoutent un bonus plafonné, une erreur coûte des points, et le temps est déduit à la fin. Il fallait aussi éviter qu'une victoire soit enregistrée deux fois à cause des rendus de React.
- **La paire bonus.** Aux niveaux Difficile et Expert, trouver la paire bonus met le chrono en pause et dévoile une à une certaines cartes, puis les recache. Si elle est trouvée en dernier, la pénalité de temps est réduite.
- **La synchronisation Firestore.** Le chat, la présence et les duels utilisent des écoutes en temps réel. En duel, chaque joueur publie sa progression pour que l'autre la suive en direct.
- **La sécurité sans mot de passe.** Chaque joueur est identifié par un identifiant anonyme. Les règles Firestore vérifient que chacun n'écrit que ses propres données (scores, messages, sa partie du duel) et valident le format de chaque document. Les cas autorisés et interdits sont couverts par des tests.
- **Le puzzle tactile.** Un seul code pour la souris et le doigt (Pointer Events), avec capture du pointeur pour ne pas perdre la pièce quand le doigt glisse.

## Lancer le projet en local

Prérequis : [Node.js](https://nodejs.org) (version LTS) et un projet Firebase gratuit.

1. Clonez le dépôt et installez les dépendances :
   ```bash
   git clone https://github.com/marcel-lavergne/family-game-demo.git
   cd family-game-demo
   npm install
   ```
2. Dans la console Firebase : activez **Authentication → Anonyme**, créez une base **Firestore**, puis ajoutez une application Web.
3. Copiez `.env.example` en `.env.local` et remplissez-le avec la configuration de votre application Firebase.
4. Déployez les règles de sécurité :
   ```bash
   npm install -g firebase-tools
   firebase login
   firebase deploy --only firestore:rules --project VOTRE_PROJET
   ```
5. Lancez l'application :
   ```bash
   npm start
   ```

### Tester les règles de sécurité

Les tests utilisent l'émulateur Firestore (Java 21 et la CLI Firebase sont nécessaires) :

```bash
cd rules-tests
npm install
npm test
```

## Crédits et licence

- Photos d'animaux : [Unsplash](https://unsplash.com), voir [CREDITS.md](CREDITS.md).
- Code sous licence [MIT](LICENSE).
- Développé avec l'assistance de Claude Code (Anthropic). Architecture, choix techniques, tests et relecture par moi.
