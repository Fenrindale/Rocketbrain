'use strict';

/**
 * Whether no option of the URL is a user name, a password or another secret. `everywhere` also looks behind a comma and a slash, where some
 * drivers take options: for what is written now. What older versions wrote is read without it.
 */
function credentialFreeJdbcUrl(value, everywhere = false) {
  let decoded;
  try { decoded = decodeURIComponent(value); } catch { return false; }
  // Oracle's thin:@//host form is an endpoint; every other @ is userinfo.
  if (/@/u.test(decoded) && !/^jdbc:oracle:thin:@[^@]+$/iu.test(decoded)) return false;
  for (const match of decoded.matchAll(everywhere ? /[?;&#(:,/]([^=;?&#(:,/)]+)=/gu : /[?;&#(:]([^=;?#():]+)=/gu)) {
    const key = match[1].toLowerCase().replace(/[^a-z0-9]/gu, '');
    if (/password|passwd|pwd|token|secret|apikey|credential|username|^user$|authorization/u.test(key))
      return false;
  }
  return true;
}

module.exports = { credentialFreeJdbcUrl };
