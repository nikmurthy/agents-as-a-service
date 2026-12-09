-- Learning from the owner's decisions. Each reply draft keeps what the drafting agent was given (the masked view
-- agents already see: no contact details or identifiers) and which agent version wrote it, so a new version can be
-- replayed against real enquiries and graded against what the owner actually sent. Rejections can carry a reason.
alter table drafts add column agent_input jsonb;          -- the drafting agent's input, as sent to the model
alter table drafts add column agent_version text;         -- drafting agent version that wrote original_body
alter table drafts add column reject_reason text
  check (reject_reason in ('wrong_facts', 'wrong_tone', 'too_long', 'should_not_reply', 'other'));
create index on drafts (tenant_id, kind, status, decided_at desc) where agent_input is not null;
