import type { ToolExtras } from '@kete/work';

/** Who is here: what an agent needs to name someone in a record. */
export const peopleTools: ToolExtras = {
  list: () => [
    {
      name: 'list_people',
      description:
        'Lists the people and the agents of the organisation, with their ids: what a field that names someone takes.',
      inputSchema: { type: 'object', properties: {} },
    },
  ],
  async call(tx) {
    const { rows } = await tx.query(
      `select a.id::text as id, a.name, 'person' as kind from members m
         join accounts a on a.id = m.account_id where m.company_id = kete_space()
       union all
       select id::text, name, 'agent' from agents where deleted_at is null and space_id = kete_space()
       order by name`,
    );
    return { text: JSON.stringify(rows) };
  },
};
