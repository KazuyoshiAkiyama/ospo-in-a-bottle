-- Replace the owner handle in display names. Keep id, email, and roles unchanged.
update users
set name = 'Portal Admin'
where position('マフマフ' in name) > 0;
