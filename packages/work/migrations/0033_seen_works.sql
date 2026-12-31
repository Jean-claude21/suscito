-- What was asked about a work is looked for by that work: without this, every request of the company was read
-- again for each of its works.
create index requests_run on requests (run_id) where run_id is not null;

-- The last works of an agent in a step, by when they were done and not by when they were asked.
create index runs_attribution_done
  on runs (attribution_id, agent_id, (coalesce(started_at, created_at)) desc)
  where attribution_id is not null;
