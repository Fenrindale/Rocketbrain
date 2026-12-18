'use strict';

// Explain Plan for SQLite as DataGrip 2026.3 shows it (_local/qa-0339/observed.md): the rows of EXPLAIN QUERY PLAN become a tree below
// "Select", each named after what SQLite does (Full Scan, Index Scan, Subquery, Group By …), with the table in Params and SQLite's own
// words in Raw Desc. Raw is the program of EXPLAIN.

const PLAN_WORDS = new Set(['SELECT', 'WITH', 'VALUES', 'INSERT', 'REPLACE', 'UPDATE', 'DELETE']);
const MAX_NODES = 400;

/** The statement to explain: one statement of a kind SQLite explains without running anything. */
function sqlitePlanStatement(sql) {
	const text = String(sql ?? '').trim().replace(/;\s*$/u, '').trim();
	if (!text) throw Error('Place the cursor in a statement to explain it.');
	const bare = text.replace(/'(?:[^']|'')*'|"(?:[^"]|"")*"|`[^`]*`|\[[^\]]*\]|--[^\n]*|\/\*[\s\S]*?\*\//gu, ' ');
	if (bare.includes(';')) throw Error('Explain one statement at a time.');
	const word = /^[\s(]*([A-Za-z]+)/u.exec(bare)?.[1]?.toUpperCase();
	if (!PLAN_WORDS.has(word)) throw Error('Explain Plan reads SELECT, WITH, VALUES, INSERT, REPLACE, UPDATE and DELETE statements.');
	return { text, word };
}

// What a row of EXPLAIN QUERY PLAN is called in the tree, what stands in Params, and its icon.
function operationOf(detail) {
	const text = String(detail ?? '');
	let found;
	if ((found = /^(SCAN|SEARCH)\s+(?:TABLE\s+)?(\S+)(?:\s+AS\s+(\S+))?(.*)$/su.exec(text))) {
		const indexed = /\bUSING\b.*\b(?:INDEX|PRIMARY KEY)\b/u.test(found[4]);
		return { name: indexed ? 'Index Scan' : 'Full Scan', icon: indexed ? 'key' : 'table', params: [['table', found[3] ?? found[2]]] };
	}
	if ((found = /^USE TEMP B-TREE FOR (?:(?:RIGHT PART OF |LAST \d+ TERMS OF )?)(GROUP BY|ORDER BY|DISTINCT)/u.exec(text))) {
		return { name: found[1] === 'GROUP BY' ? 'Group By' : found[1] === 'ORDER BY' ? 'Order By' : 'Unique', icon: found[1] === 'GROUP BY' ? 'group' : undefined, params: [] };
	}
	if ((found = /^(CORRELATED )?(LIST|SCALAR) SUBQUERY\b/u.exec(text))) {
		return { name: 'Subquery', icon: 'subquery', params: [...found[1] ? [['', 'Correlated']] : [], ...found[2] === 'SCALAR' ? [['', 'Scalar']] : []] };
	}
	if ((found = /^(?:MERGE \()?(UNION ALL|UNION|INTERSECT|EXCEPT)\b/u.exec(text))) {
		return { name: { 'UNION ALL': 'Union All', UNION: 'Union', INTERSECT: 'Intersect', EXCEPT: 'Except' }[found[1]], icon: 'union', params: [] };
	}
	const words = /^[A-Z][A-Z-]*(?:\s+[A-Z][A-Z-]*)*(?=\s|$)/u.exec(text)?.[0] ?? (text.split(/\s+/u)[0] || 'STEP');
	return { name: `Operation (${words})`, params: [] };
}
const paramsText = params => params.map(([key, value]) => key ? `${key}: ${value};` : `${value};`).join(' ');

/**
 * The report of a plan for the Query Plan tab. `steps`: the rows of EXPLAIN QUERY PLAN as [id, parent, notused, detail].
 * `program`: { columns, rows } of EXPLAIN.
 */
function sqlitePlanReport({ word, steps, program }) {
	const rows = steps.map(([id, parent, , detail]) => ({ id: String(id), parent: String(parent), detail: String(detail ?? '') }));
	const rootName = { SELECT: 'Select', WITH: 'Select', VALUES: 'Select', INSERT: 'Insert', REPLACE: 'Insert', UPDATE: 'Update', DELETE: 'Delete' }[word] ?? 'Select';
	const nodes = [{ id: 'node-0', parentId: null, depth: 0, kind: 'statement', name: rootName, icon: 'statement', params: '', desc: '', properties: [{ label: 'Operation', value: rootName.toLowerCase() }] }];
	// A compound query holds both sides below the row that says how they are joined, as DataGrip shows it.
	const owner = new Map([['0', 'node-0']]), compound = new Map(), warnings = [];
	const childrenOf = parent => rows.filter(row => row.parent === parent);
	const add = (row, parentId) => {
		if (nodes.length >= MAX_NODES) return undefined;
		const depth = (nodes.find(node => node.id === parentId)?.depth ?? 0) + 1, operation = operationOf(row.detail), id = `node-${nodes.length}`;
		nodes.push({ id, parentId, depth, kind: 'step', name: operation.name, icon: operation.icon, params: paramsText(operation.params), desc: row.detail,
			properties: [{ label: 'Operation', value: operation.name.replace(/^Operation \((.*)\)$/u, '$1').toLowerCase() },
				...operation.params.map(([key, value]) => ({ label: key ? key[0].toUpperCase() + key.slice(1) : value, value: key ? value : '' })), { label: row.detail, value: '' }] });
		return id;
	};
	const walk = (parent, parentId) => {
		for (const row of childrenOf(parent)) {
			// Newer SQLite joins sorted sides with MERGE (UNION) and its LEFT and RIGHT.
			const merge = /^MERGE \((?:UNION ALL|UNION|INTERSECT|EXCEPT)\)$/u.test(row.detail);
			if (row.detail === 'COMPOUND QUERY' || merge) {
				const sides = childrenOf(row.id), joining = merge ? row : sides.find(side => /^(UNION|INTERSECT|EXCEPT)/u.test(side.detail));
				const id = add(joining ?? row, parentId);
				if (!id) break;
				compound.set(row.id, id);
				for (const side of sides) walk(side.id, id);
				continue;
			}
			const id = add(row, parentId);
			if (!id) break;
			owner.set(row.id, id);
			walk(row.id, id);
		}
	};
	walk('0', 'node-0');
	if (nodes.length >= MAX_NODES) warnings.push('The plan shows up to 400 steps.');
	const columns = (program?.columns ?? []).map(column => typeof column === 'string' ? column : column.name);
	const table = { columns, rows: (program?.rows ?? []).map(row => row.map(cell => cell === null || cell === undefined ? null : String(cell))) };
	const raw = [columns.join('\t'), ...table.rows.map(row => row.map(cell => cell ?? '<null>').join('\t'))].join('\n') || 'EXPLAIN gave no rows.';
	return { engine: 'sqlite', format: 'sqlite', raw, rawTable: table, nodes, rootIds: ['node-0'], warnings };
}

module.exports = { sqlitePlanStatement, sqlitePlanReport, sqliteOperation: operationOf };
