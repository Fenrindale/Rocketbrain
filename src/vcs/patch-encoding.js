'use strict';

/**
 * The bytes of a patch in an encoding of Code OSS. Git writes the bytes of the files, which have to be UTF-8 for any other encoding than UTF-8,
 * and every character needs a place in the encoding.
 */
async function encodePatch(vscode, patch, encoding) {
  if (!encoding || encoding === 'utf8') return typeof patch === 'string' ? Buffer.from(patch, 'utf8') : patch;
  let text = patch;
  if (typeof patch !== 'string') try { text = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(patch); } catch { throw Error('The files of the patch are not all UTF-8, so the patch keeps their own encodings: choose UTF-8.'); }
  const plain = value => value.replace(/^\uFEFF/u, ''), bytes = await vscode.workspace.encode(text, { encoding });
  if (plain(await vscode.workspace.decode(bytes, { encoding })) !== plain(text)) throw Error('The patch has characters that this encoding does not have.');
  return bytes;
}

module.exports = { encodePatch };
