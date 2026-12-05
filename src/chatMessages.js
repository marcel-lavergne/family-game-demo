import { collection, addDoc } from 'firebase/firestore';
import { db, demoExpiresAt } from './firebase';

export const GLOBAL_CHAT_ID = 'global';

// Les uid Firebase ne contiennent pas de « _ » : les règles peuvent retrouver
// les deux participants d'une conversation privée à partir de son identifiant.
export function privateChatId(uidA, uidB) {
  return [uidA, uidB].sort().join('_');
}

// Toutes les écritures de messages passent par ici, pour que chaque message ait
// exactement les champs attendus par les règles Firestore. Le pseudo est recopié
// pour l'affichage : le document joueurs de l'auteur peut avoir expiré.
export function sendChatMessage(chatId, player, text, type = 'text') {
  return addDoc(collection(db, 'chats', chatId, 'messages'), {
    from:      player.uid,
    pseudo:    player.pseudo,
    text,
    type,
    date:      Date.now(),
    expiresAt: demoExpiresAt(),
  });
}
