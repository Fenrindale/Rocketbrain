'use strict';

// The service behind the Structure window of a Java file (src/java/structure-members-vscode.js) with the answers that the real engine gave
// for three small files (test/fixtures/java-structure.json).

const { registerStructureMembers } = require('../../src/java/structure-members-vscode');
const fixture = require('../fixtures/java-structure.json');

function startStructure(t, { state = 'running', extended = async () => structuredClone(fixture.symbols) } = {}) {
  const uriOf = value => ({ scheme: value.split(':')[0], fsPath: value, path: value.replace(/^\w+:\/+/u, '/'), toString: () => value }), commands = new Map(), asked = [], shown = [], messages = [];
  const document = (uri, text) => ({ uri: uriOf(uri), languageId: 'java', version: 1, isClosed: false, text, getText() { return this.text; } });
  const documents = Object.entries(fixture.files).map(([name, text]) => document(`file:///shop/${name}`, text)), java = { state, getState: () => ({ state: java.state }) };
  const vscode = { Uri: { parse: uriOf }, Position: class { constructor(line, character) { Object.assign(this, { line, character }); } }, Range: class { constructor(start, end) { Object.assign(this, { start, end }); } },
    workspace: { textDocuments: documents, openTextDocument: async uri => document(uri.toString(), '') }, window: { activeTextEditor: { document: documents[0] }, showTextDocument: async (document, options) => { shown.push([document.uri.toString(), options.selection.start.line, options.selection.start.character, options.preserveFocus]); }, showInformationMessage: text => { messages.push(text); } },
    commands: { registerCommand: (id, run) => { commands.set(id, run); return { dispose() { commands.delete(id); } }; }, executeCommand: async (id, ...args) => { asked.push(id); return commands.get(id)?.(...args); } } };
  const service = registerStructureMembers(vscode, { java, extended: async document => { asked.push('extended'); return extended(document); }, symbols: async () => [{ name: 'Object', containerName: 'java.lang', location: { uri: 'jdt://contents/java.base/java.lang/Object.class' } }],
    content: async uri => { asked.push(uri.split('/').at(-1)); return uri.endsWith('Object.class') ? 'package java.lang;\npublic class Object {\n    public boolean equals(Object other) { return true; }\n}\n' : fixture.library[uri]; },
    hover: async (_, { line }) => ({ contents: [{ language: 'java', value: line === 29 ? 'void java.util.function.Consumer.accept(Integer arg0)' : 'String java.util.function.Function.apply(Lamp arg0)' }, `Source: *[Java](jdt://contents/java.base/java.util.function/${line === 29 ? 'Consumer' : 'Function'}.class)*`] }) });
  t.after(() => service.dispose()); return { service, commands, documents, java, asked, shown, messages };
}

module.exports = { fixture, startStructure };
