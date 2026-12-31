'use strict';

// The JDKs that Download JDK… offers (docs/desktop-05660-download-jdk.md): the newest build of each vendor for each version of Java, as the Disco API
// of Foojay lists them. Nothing is asked before the dialog opens, and the file itself comes from the vendor.

const path = require('node:path');

const API = 'https://api.foojay.io/disco/v3.0/', LIMIT = 4 * 1024 * 1024, KEEP = 60 * 60 * 1000;
// By the names of Foojay, in the order of the list. folder: how the folder of a new JDK begins. from: where the files of the vendor may come from.
const VENDORS = new Map([
  ['oracle_open_jdk', { name: 'Oracle OpenJDK', folder: 'openjdk', from: ['download.java.net/java/'] }],
  ['corretto', { name: 'Amazon Corretto', folder: 'corretto', from: ['corretto.aws/downloads/'] }],
  ['zulu', { name: 'Azul Zulu', folder: 'azul', from: ['cdn.azul.com/zulu/'] }],
  ['liberica', { name: 'BellSoft Liberica', folder: 'liberica', from: ['github.com/bell-sw/', 'download.bell-sw.com/java/'] }],
  ['temurin', { name: 'Eclipse Temurin', folder: 'temurin', from: ['github.com/adoptium/'] }],
  ['graalvm_community', { name: 'GraalVM Community Edition', folder: 'graalvm-ce', from: ['github.com/graalvm/', 'gds.oracle.com/api/'] }],
  ['semeru', { name: 'IBM Semeru', folder: 'semeru', from: ['github.com/ibmruntimes/'] }],
  ['microsoft', { name: 'Microsoft OpenJDK', folder: 'ms', from: ['aka.ms/download-jdk/'] }],
  ['sap_machine', { name: 'SAP SapMachine', folder: 'sapmachine', from: ['github.com/SAP/SapMachine/'] }]
]);
const numbers = text => String(text).split('+')[0].split(/[._]/u).map(Number);
const compare = (left, right) => { const a = numbers(left), b = numbers(right); for (let i = 0; i < Math.max(a.length, b.length); i++) if ((a[i] || 0) !== (b[i] || 0)) return (a[i] || 0) - (b[i] || 0); return 0; };
const isFrom = (vendor, address) => { let url; try { url = new URL(address); } catch { return false; } return url.protocol === 'https:' && !url.port && !url.username && vendor.from.some(place => (url.host + url.pathname).startsWith(place)); };
const kindOf = sum => ({ 40: 'sha1', 64: 'sha256', 128: 'sha512' })[sum.length];
const fail = (text, cause) => Object.assign(Error(text), { cause });

function createJdkCatalog({ fetch = (...args) => globalThis.fetch(...args), platform = process.platform, arch = process.arch, now = Date.now } = {}) {
  const system = { win32: 'windows', darwin: 'macos', linux: 'linux' }[platform], machine = { x64: 'x64', arm64: 'aarch64' }[arch];
  let kept; const known = new Map();

  async function text(address, signal) {
    const limit = AbortSignal.timeout(30_000), response = await fetch(address, { signal: signal ? AbortSignal.any([signal, limit]) : limit, redirect: 'follow' });
    if (!response.ok) throw fail(`${new URL(address).host} answered ${response.status}.`);
    const own = await response.text(); if (own.length > LIMIT) throw fail('The answer is too long.');
    return own;
  }
  async function ask(route, signal) {
    const { result } = JSON.parse(await text(API + route, signal));
    if (!Array.isArray(result)) throw fail('The list of JDKs cannot be read.');
    return result;
  }
  async function packages(major, signal) {
    const query = new URLSearchParams({ version: String(major), operating_system: system, architecture: machine, archive_type: platform === 'win32' ? 'zip' : 'tar.gz', package_type: 'jdk', latest: 'available',
      directly_downloadable: 'true', javafx_bundled: 'false', release_status: 'ga', ...(platform === 'linux' && { lib_c_type: 'glibc' }) });
    const best = new Map();
    for (const one of await ask('packages?' + query, signal)) {
      if (!VENDORS.has(one?.distribution) || one.jdk_version !== major && one.major_version !== major || !/^[a-f0-9]{16,64}$/u.test(one.id ?? '') || !/^\d+(?:[._]\d+)*(?:\+[\w.-]+)?$/u.test(one.java_version ?? '') || !(one.size > 0)) continue;
      const before = best.get(one.distribution), isNewer = !before || (one.latest_build_available === true) !== (before.latest_build_available === true) ? !before || one.latest_build_available === true : compare(one.java_version, before.java_version) > 0;
      if (isNewer) best.set(one.distribution, one);
    }
    return [...VENDORS].flatMap(([id, vendor]) => { const one = best.get(id); if (!one) return []; const version = one.java_version.split('+')[0]; return [{ id: one.id, vendor: vendor.name, distribution: id, major, version, size: one.size, folder: `${vendor.folder}-${version}` }]; });
  }

  return {
    /** Every version that is still maintained, the newest first, with the build of each vendor: [{ major, isLts, jdks }]. */
    async list(signal) {
      if (!system || !machine) throw fail('JDKs can be downloaded for Windows, macOS and Linux on x64 and ARM64.');
      if (kept && now() - kept.at < KEEP) return kept.versions;
      try {
        const majors = (await ask('major_versions?ea=false&ga=true&maintained=true&include_versions=false', signal)).filter(one => Number.isInteger(one?.major_version) && one.major_version >= 8 && one.major_version < 1000)
          .sort((a, b) => b.major_version - a.major_version).slice(0, 12);
        const versions = (await Promise.all(majors.map(async one => ({ major: one.major_version, isLts: one.term_of_support === 'LTS', jdks: await packages(one.major_version, signal) })))).filter(one => one.jdks.length);
        if (!versions.length) throw fail('The list of JDKs is empty.');
        known.clear(); for (const jdk of versions.flatMap(one => one.jdks)) known.set(jdk.id, jdk);
        kept = { at: now(), versions }; return versions;
      } catch (error) { signal?.throwIfAborted(); throw fail(`The list of JDKs could not be loaded. ${error.cause?.code ?? error.message}`, error); }
    },
    /** Where the file of a JDK of the list is, and its checksum. A file without a checksum is not taken. */
    async resolve(id, signal) {
      const jdk = known.get(id); if (!jdk) throw fail('Choose a JDK of the list.');
      const vendor = VENDORS.get(jdk.distribution), [one] = await ask('ids/' + id, signal), url = one?.direct_download_uri;
      if (!isFrom(vendor, url)) throw fail(`The list names an address that is not one of ${vendor.name}.`);
      let sum = String(one.checksum ?? '').trim().toLowerCase();
      if (!sum) {
        // Two vendors have the checksum at an address that the list does not know.
        const place = one.checksum_uri || (jdk.distribution === 'corretto' ? `https://corretto.aws/downloads/latest_sha256/amazon-corretto-${jdk.major}-${machine}-${platform === 'darwin' ? 'macos' : system}-jdk.${platform === 'win32' ? 'zip' : 'tar.gz'}`
          : jdk.distribution === 'sap_machine' ? url.replace(/\.(?:zip|tar\.gz)$/u, '.sha256.txt') : '');
        if (!isFrom(vendor, place)) throw fail(`${vendor.name} has no checksum for this build.`);
        sum = /^[\da-f]+/u.exec((await text(place, signal)).trim().toLowerCase())?.[0] ?? '';
      }
      const kind = kindOf(sum); if (!kind || !/^[\da-f]+$/u.test(sum)) throw fail(`The checksum of ${vendor.name} cannot be read.`);
      return { ...jdk, url, checksum: sum, kind };
    }
  };
}

/** The folder that is offered for a JDK: its own below .jdks, with a number behind it where that is taken. */
function jdkFolder(home, folder, exists) {
  const whole = path.join(home, '.jdks', folder); if (!exists(whole)) return whole;
  for (let i = 1; ; i++) if (!exists(`${whole}-${i}`)) return `${whole}-${i}`;
}

module.exports = { createJdkCatalog, jdkFolder };
