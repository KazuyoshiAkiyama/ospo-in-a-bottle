-- Keep the signed-in account separate from a demo role an administrator is testing.
alter table sessions add column if not exists real_user_id text references users (id);
update sessions set real_user_id = user_id where real_user_id is null;

alter table viewer_actors add column if not exists acting_user_id text references users (id);
