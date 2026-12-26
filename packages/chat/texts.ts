import { texts } from '@kete/ui';

const fr = {
  send: 'Envoyer',
  join_file: 'Joindre un fichier',
  drop_here: 'Déposez vos fichiers ici',
  remove_file: 'Retirer {name}',
  file_sending: 'Envoi…',
  file_too_large: 'Trop lourd : {size} au plus',
  file_failed: 'L’envoi a échoué',
  file_try_again: 'Renvoyer {name}',
  files_max: '{n} fichiers au plus par message',
  to_last: 'Aller au dernier message',
  new_below: 'Nouveau message',
  steps_before: '{n} {n|geste|gestes} avant',
  conversation: 'Conversation',
  read_by: 'Lu par {names}',
  whom: 'Qui voulez-vous nommer ?',
};
const en: Record<keyof typeof fr, string> = {
  send: 'Send',
  join_file: 'Attach a file',
  drop_here: 'Drop your files here',
  remove_file: 'Remove {name}',
  file_sending: 'Sending…',
  file_too_large: 'Too large: {size} at most',
  file_failed: 'It could not be sent',
  file_try_again: 'Send {name} again',
  files_max: '{n} files at most in a message',
  to_last: 'Go to the last message',
  new_below: 'New message',
  steps_before: '{n} {n|step|steps} before',
  conversation: 'Conversation',
  read_by: 'Read by {names}',
  whom: 'Who do you want to name?',
};
export const t = texts({ fr, en });
