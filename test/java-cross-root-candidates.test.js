'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { selectJavaCallCandidates } = require('./helpers/java-cross-root-candidates');

test('cross-root selector proposes imported instance and static calls without comments or strings', t => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'rb-cross-root-calls-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const api = path.join(root, 'api', 'src', 'main', 'java');
  const app = path.join(root, 'app', 'src', 'main', 'java');
  const write = (base, name, text) => {
    const file = path.join(base, 'fixture', name);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, text);
  };
  write(api, 'api/AccountService.java',
    'package fixture.api; public class AccountService {\n' +
    '  public String getName() { return "ok"; }\n' +
    '  public static int lookup() { return 1; }\n' +
    '  private void hidden() {}\n}\n');
  write(app, 'app/App.java',
    'package fixture.app; import fixture.api.AccountService;\n' +
    'class App { private AccountService account;\n' +
    '  String read() { return account.getName(); }\n' +
    '  int id() { return AccountService.lookup(); }\n' +
    '  String local() { AccountService service = new AccountService(); return service.getName(); }\n' +
    '  // account.hidden();\n' +
    '  String ignored() { return "AccountService.lookup()"; }\n}\n');
  const found = selectJavaCallCandidates([{ path: api }, { path: app }]);
  assert.deepEqual(found.map(item => [item.method, item.kind, item.crossSourceRoot]), [
    ['getName', 'instance', true], ['lookup', 'static', true], ['getName', 'instance', true]
  ]);
  for (const item of found) {
    assert.equal(item.caller.text.slice(item.offset, item.offset + item.method.length), item.method);
    assert.equal(path.basename(item.target.file), 'AccountService.java');
  }
});
