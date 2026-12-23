'use strict';

// What becomes of a command on its way from an extension to the editor. The extension host of Code OSS 1.143.1 keeps the arguments to
// itself (CommandsConverter in src/vs/workbench/api/common/extHostCommands.ts): the editor gets one command of the host for all of them,
// "<command> /<number>" as its only argument and as $ident. That command looks at its first argument alone. A command without arguments
// keeps its name.

const { randomUUID } = require('node:crypto');

class ConvertedCommands {
  /** run: what runs a command by its own name. */
  constructor(run) { this.run = run; this.id = `__vsc${randomUUID()}`; this.kept = new Map(); this.count = 0; }

  /** A command as the editor has it. */
  command(command) {
    if (!command) return undefined;
    const { command: id, title, tooltip } = command; if (!command.arguments?.length) return { $ident: undefined, id, title, tooltip };
    const ident = `${id} /${++this.count}`; this.kept.set(ident, command); return { $ident: ident, id: this.id, title, tooltip, arguments: [ident] };
  }

  /** A completion as the editor has it: of its command neither the title nor the tooltip comes along. */
  completion(item) {
    const command = this.command(item.command), { label, detail, sortText, filterText, insertText, range } = item;
    return { label, detail, sortText, filterText, insertText, range, ...command && { command: { $ident: command.$ident, id: command.id, title: '', arguments: command.arguments } } };
  }

  /** What the command service of the editor does with a command: the one of the host runs what it stands for. */
  async execute(id, ...args) {
    if (id !== this.id) return this.run(id, ...args);
    const own = this.kept.get(args[0]); if (!own) throw Error(`Actual command not found, wanted to execute ${args[0]}`);
    return this.run(own.command, ...own.arguments ?? []);
  }
}

module.exports = { ConvertedCommands };
