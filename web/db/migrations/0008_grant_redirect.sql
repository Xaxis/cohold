-- Each connected app's grant keeps the redirect URI the person consented to, so /key names the
-- host they actually connected, not the first one the app registered.
alter table cohold.oauth_grants add column redirect_uri text;
