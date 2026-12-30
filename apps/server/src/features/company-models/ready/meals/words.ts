import { inWords, type Locale } from '../kit.ts';

/** The steps and the names its applications read of one another. */
export function words(locale: Locale) {
  const t = inWords(locale);
  const stepName = t('Étape', 'Step');
  const followed = t('Suivi par', 'Followed by');
  const alone = t('Se fait seul', 'Done by itself');
  const [asks, enrolled, pause] = t(
    ['Demande', 'Inscrite', 'En pause'],
    ['Asks', 'Enrolled', 'On hold'],
  );
  const [proposed, chosen, served] = t(
    ['Proposé', 'Choisi', 'Servi'],
    ['Proposed', 'Chosen', 'Served'],
  );
  const [toFind, promised, received] = t(
    ['À trouver', 'Promis', 'Reçu'],
    ['To find', 'Promised', 'Received'],
  );
  const thanked = t('Remercié', 'Thanked');
  const [toPrepare, onWay, delivered] = t(
    ['À préparer', 'En route', 'Livrée'],
    ['To prepare', 'On the way', 'Delivered'],
  );
  const kinds = t(['Régulier', 'De temps en temps'], ['Regular', 'Now and then']);
  const names = {
    people: t('Personnes servies', 'People served'),
    menus: t('Menus', 'Menus'),
    needs: t('Denrées à réunir', 'Food to gather'),
  };

  return {
    stepName,
    followed,
    alone,
    asks,
    enrolled,
    pause,
    proposed,
    chosen,
    served,
    toFind,
    promised,
    received,
    thanked,
    toPrepare,
    onWay,
    delivered,
    kinds,
    names,
  };
}
