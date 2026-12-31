-- Inside a company, the accounts of its members can be named.
create policy accounts_space on accounts for select using (
  exists (select 1 from members m where m.account_id = accounts.id and m.company_id = kete_space()));
