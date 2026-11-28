-- Only for an existing restricted broker_local_sender role; run after db/011.
REVOKE ALL PRIVILEGES ON campaign_queue FROM broker_local_sender;
GRANT SELECT ON campaign_queue TO broker_local_sender;
GRANT UPDATE(status,activated_date,issue,next_attempt_at,version,updated_at) ON campaign_queue TO broker_local_sender;
