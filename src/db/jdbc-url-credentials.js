'use strict';

function credentialFreeJdbcUrl(value) {
  let decoded;
  try { decoded = decodeURIComponent(value); } catch { return false; }
  // Oracle's thin:@//host form is an endpoint; every other @ is userinfo.
  if (/@/u.test(decoded) && !/^jdbc:oracle:thin:@[^@]+$/iu.test(decoded)) return false;
  for (const match of decoded.matchAll(/[?;&#(:]([^=;?#():]+)=/gu)) {
    const key = match[1].toLowerCase().replace(/[^a-z0-9]/gu, '');
    if (/password|passwd|pwd|token|secret|apikey|credential|username|^user$|authorization/u.test(key))
      return false;
  }
  return true;
}

module.exports = { credentialFreeJdbcUrl };
