import React from 'react';
import './MentionsLegales.css';

// Ouverte par une ancre : la page se lit sans connexion, se partage par lien
// et le bouton Précédent du navigateur la referme.
export const MENTIONS_HASH = '#mentions-legales';

const CONTACT_EMAIL = 'lavergne.marcel@gmail.com';

function MentionsLegales({ onBack }) {
  const contact = <a href={`mailto:${CONTACT_EMAIL}`}>{CONTACT_EMAIL}</a>;

  return (
    <div className="mentions-overlay">
      <article className="mentions-card">
        <button type="button" className="mentions-back" onClick={onBack}>← Retour</button>

        <h1>Mentions légales et confidentialité</h1>
        <p className="mentions-date">Dernière mise à jour : 17 décembre 2026</p>

        <h2>Qui publie ce site</h2>
        <p>
          Family Game (démo) est un projet personnel et non commercial, publié par Marcel Lavergne.
          <br />Contact : {contact}
        </p>

        <h2>Qui héberge le site</h2>
        <ul>
          <li>
            <strong>Le site</strong> : Netlify, Inc., 512 2nd Street, Suite 200,
            San Francisco, CA 94107, États-Unis.
          </li>
          <li>
            <strong>Les données du jeu et la connexion</strong> : Google Firebase, un service de
            Google Ireland Limited, Gordon House, Barrow Street, Dublin 4, Irlande, et de
            Google LLC, 1600 Amphitheatre Parkway, Mountain View, CA 94043, États-Unis.
          </li>
        </ul>

        <h2>Quelles données sont enregistrées</h2>
        <p>
          Pour jouer, vous n'avez à donner ni nom, ni e-mail, ni mot de passe.
          L'application enregistre :
        </p>
        <ul>
          <li><strong>un compte anonyme</strong> : un identifiant technique créé automatiquement, qui ne dit rien sur vous ;</li>
          <li><strong>votre profil</strong> : le pseudo que vous choisissez et, si vous en choisissez un, votre avatar (une des photos d'animaux de la démo) ;</li>
          <li><strong>votre présence</strong> : si vous êtes en ligne et l'heure de votre dernière activité ;</li>
          <li><strong>vos scores</strong> : le jeu, le niveau, le score, le temps, le nombre de coups ou de bonnes et mauvaises réponses, et la date ;</li>
          <li><strong>vos messages</strong> : le texte que vous écrivez dans le chat général ou privé, avec la date ;</li>
          <li><strong>vos duels</strong> : votre adversaire, le jeu, le niveau, le déroulé de la partie (pour que l'adversaire puisse la suivre en direct), les scores et un éventuel abandon.</li>
        </ul>
        <p>
          Votre pseudo, votre avatar, votre présence, vos scores et vos messages du chat général
          sont visibles par les autres joueurs connectés. Vos messages privés et vos duels ne sont
          visibles que par vous et l'autre joueur.
        </p>
        <p>
          Votre navigateur garde aussi, sur votre appareil, votre session de connexion (effacée à la
          fermeture de l'onglet), ainsi que l'heure de votre connexion et celle de votre dernière
          lecture de chaque conversation (pour signaler les messages non lus). Ces informations ne
          sont envoyées à personne.
        </p>
        <p>
          Comme pour tout site web, les hébergeurs reçoivent des données techniques de connexion,
          comme l'adresse IP et le type de navigateur.
        </p>

        <h2>À quoi servent ces données</h2>
        <p>
          Seulement à faire fonctionner les jeux, les classements, le chat et les duels. Il n'y a pas
          de publicité et aucune donnée n'est vendue ni transmise à d'autres que les hébergeurs.
        </p>

        <h2>Où sont stockées les données</h2>
        <p>
          Les données du jeu (profils, présence, scores, messages et duels) sont stockées par
          Google Firebase en Europe, dans la région « eur3 » (Belgique et Pays-Bas). Le compte
          anonyme de connexion et les données techniques de connexion peuvent être traités aux
          États-Unis par Google et par Netlify. Ce transfert est encadré par les garanties prévues
          par le règlement européen sur la protection des données (RGPD).
        </p>

        <h2>Combien de temps elles sont gardées</h2>
        <p>
          La démo est remise à zéro chaque mois : toutes les données des joueurs (comptes, profils,
          scores, messages et duels) sont alors effacées.
        </p>

        <h2>Vos droits</h2>
        <p>
          Vous pouvez demander à consulter ou à supprimer vos données en écrivant à {contact}.
          Indiquez votre pseudo et l'identifiant affiché dans votre profil. Il change à chaque
          nouvelle session : notez-le avant de fermer l'onglet. Vous pouvez aussi
          adresser une réclamation à la CNIL (
          <a href="https://www.cnil.fr" target="_blank" rel="noreferrer">www.cnil.fr</a>).
        </p>

        <h2>Cookies</h2>
        <p>
          Ce site n'utilise aucun cookie publicitaire ni aucun outil de mesure d'audience. Il
          n'utilise que le stockage du navigateur décrit plus haut, nécessaire au fonctionnement
          du jeu.
        </p>

        <button type="button" className="mentions-back mentions-back--bottom" onClick={onBack}>← Retour</button>
      </article>
    </div>
  );
}

export default MentionsLegales;
