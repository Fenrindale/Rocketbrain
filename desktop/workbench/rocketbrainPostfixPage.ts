// BEGIN ROCKETBRAIN POSTFIX COMPLETION PAGE
// The template tree of Editor > General > Postfix Completion as recorded in IntelliJ IDEA and DataGrip 2026.3
// (orig-idea/settings-postfix-0257.png and .json with every tree row in orig-idea/settings-postfix-allrows-0257.json;
// orig-dg/settings-postfix-0257.png, .json and -rows-0257.json, with a template selected in orig-dg/settings-postfix-from-0257.*).
// A bordered list with Add, Remove, Edit and Duplicate over a tree of language groups and their templates, each with a check box,
// its key and an example; beside it a description over Before and After code. Selecting a template shows its code there.
// The implemented Java and SQL templates can be turned off one by one. A complete group can be toggled together.

export type PostfixRow = readonly [key: string, example: string];
export type PostfixGroup = readonly [name: string, rows: readonly PostfixRow[]];

export const postfixTemplateGroups: Record<'java' | 'database', readonly PostfixGroup[]> = {
	java: [
		['TypeScript', [
			['cast', '(<any>value)'],
		]],
		['Java', [
			['!', '!expr'],
			['arg', 'functionCall(expr)'],
			['assert', 'assert expr'],
			['cast', '((SomeType) expr)'],
			['castvar', 'T name = (T)expr'],
			['else', 'if (!expr)'],
			['field', 'myField = expr'],
			['for', 'for (T item : expr)'],
			['fori', 'for (int i = 0; i < expr.length; i++)'],
			['format', 'String.format(expr)'],
			['forr', 'for (int i = expr.length-1; i >= 0; i--)'],
			['if', 'if (expr)'],
			['inst', 'expr instanceof Type ? ((Type) expr). : null'],
			['instanceof', 'expr instanceof Type ? ((Type) expr). : null'],
			['iop', 'IO.println(expr)'],
			['iter', 'for (T item : expr)'],
			['lambda', '() -> expr'],
			['new', 'new T()'],
			['nn', 'if (expr != null)'],
			['not', '!expr'],
			['notnull', 'if (expr != null)'],
			['null', 'if (expr == null)'],
			['opt', 'Optional.ofNullable(expr)'],
			['par', '(expr)'],
			['reqnonnull', 'Objects.requireNonNull(expr)'],
			['return', 'return expr'],
			['serr', 'System.err.println(expr)'],
			['souf', 'System.out.printf("", expr)'],
			['sout', 'System.out.println(expr)'],
			['soutv', 'System.out.println(expr)'],
			['stream', 'Arrays.stream(expr)'],
			['switch', 'switch(expr)'],
			['synchronized', 'synchronized (expr)'],
			['throw', 'throw expr'],
			['toList', 'Arrays.asList(exp)'],
			['toList', 'List.of(exp)'],
			['toList', 'new ArrayList<>(exp)'],
			['toLocalDate', 'LocalDate.ofInstant(exp.toInstant(), zoneId)'],
			['toSet', 'new HashSet<>(exp)'],
			['toSqlDate', 'java.sql.Date.valueOf(exp)'],
			['try', 'try { exp } catch(Exception e)'],
			['twr', 'try(Type f = new Type()) catch (Exception e)'],
			['val', 'lombok.val name = expr'],
			['var', 'T name = expr'],
			['varl', 'lombok.var name = expr'],
			['while', 'while (expr) {}'],
		]],
		['JavaScript', [
			['!', '!expr'],
			['arg', 'functionCall(expr)'],
			['await', 'await expr'],
			['const', 'const name = expr'],
			['destruct', 'let {} = expr'],
			['destructAll', 'let {x: [first, second]} = {x: [1, 2]}'],
			['dforof', 'for (let {p: [first]} of expr)'],
			['else', 'if (!expr)'],
			['fori', 'for (let i = 0; i < expr.length; i++)'],
			['forin', 'for(var obj in expr)'],
			['forof', 'for (let obj of expr)'],
			['forr', 'for (let i = expr.length - 1; i >= 0; i--)'],
			['if', 'if (expr)'],
			['instanceof', 'if(x instanceof X)'],
			['itin', 'for(var obj in expr)'],
			['let', 'let name = expr'],
			['log', 'console.log(expr)'],
			['not', '!expr'],
			['notnull', 'if (expr != null)'],
			['null', 'if (expr == null)'],
			['par', '(expr)'],
			['return', 'return expr'],
			['switch', 'switch (x) {...}'],
			['throw', 'throw expr'],
			['typeof', 'typeof expr'],
			['typeofif', 'if(typeof x==="")'],
			['undef', 'if (expr != "undefined")'],
			['var', 'var name = expr'],
		]],
		['Kotlin', [
			['arg', 'functionCall(expr)'],
			['arrayOf', 'arrayOf(expr)'],
			['assert', 'assert(expr)'],
			['else', 'if (!expr)'],
			['for', 'for (item in expr) {}'],
			['for destructuring', 'for ((key, value) in expr) {}'],
			['fori', 'for (i in 0 until number)'],
			['fori', 'for ((index, name) in expr.withIndex())'],
			['forr', 'for (i in number downTo 0)'],
			['forr', 'for (item in expr.reversed())'],
			['if', 'if (expr) {}'],
			['if', 'if (expr)'],
			['iter', 'for (item in expr) {}'],
			['itor', 'val iterator = expr.iterator(); while (iterator.hasNext()) { val next = iterator.next() }'],
			['listOf', 'listOf(expr)'],
			['nn', 'if (expr != null) {}'],
			['not', '!expr'],
			['notnull', 'if (expr != null) {}'],
			['null', 'if (expr == null) {}'],
			['par', '(expr)'],
			['return', 'return expr'],
			['sequenceOf', 'sequenceOf(expr)'],
			['setOf', 'setOf(expr)'],
			['sout', 'println(expr)'],
			['spread', '*expr'],
			['try', 'try { code } catch (e: Exception) { }'],
			['unless', 'if (!expr) {}'],
			['val', 'val name = expression'],
			['var', 'var name = expression'],
			['when', 'when (expr)'],
			['while', 'while(expr) {}'],
			['with', 'with(expr) {}'],
		]],
		['Groovy', [
			['all', 'expr.every {}'],
			['arg', 'functionCall(expr)'],
			['cast', 'expr as SomeType'],
			['def', 'def name = expr'],
			['else', 'if (!expr)'],
			['filter', 'expr.findAll {}'],
			['flatMap', 'expr.collectMany {}'],
			['foldLeft', 'expr.inject() {}'],
			['for', 'for (final e in expr)'],
			['if', 'if (expr)'],
			['iter', 'for (final e in expr)'],
			['map', 'expr.collect {}'],
			['new', 'new Expr()'],
			['nn', 'if (expr != null)'],
			['not', '!expr'],
			['notnull', 'if (expr != null)'],
			['null', 'if (expr == null)'],
			['par', '(expr)'],
			['reduce', 'expr.inject {}'],
			['reqnonnull', 'Objects.requireNonNull(expr)'],
			['return', 'return expr'],
			['serr', 'System.err.println(expr)'],
			['sout', 'println expr'],
			['throw', 'throw expr'],
			['try', 'try { expr } catch(e) { ... }'],
			['var', 'def name = expr'],
			['while', 'while (expr)'],
		]],
	],
	database: [
		['SQL', [
			['afrom', 'select [c1 as a1, ...] from authors'],
			['cast', 'CAST(\'foo\' as JSON)'],
			['cfrom', 'select [all columns] from authors'],
			['from', 'select | from authors'],
			['join', 'select * from authors join | on |'],
		]],
	],
};

// The Java templates completed after an expression and a dot (src/java/postfix-templates.js).
export const rocketbrainJavaPostfix: ReadonlySet<string> = new Set(['arg', 'assert', 'cast', 'castvar', 'else', 'field', 'for', 'fori', 'format', 'forr', 'if', 'inst', 'instanceof', 'iter', 'lambda', 'nn', 'not', 'notnull', 'null',
	'opt', 'par', 'reqnonnull', 'return', 'serr', 'souf', 'sout', 'soutv', 'stream', 'switch', 'synchronized', 'throw', 'toList', 'toSet', 'try', 'var', 'while']);
export const postfixDisabledKey = 'rocketbrain.java.postfixDisabled';

// What the list shows while no template is selected, and the code of a selected template.
const postfixGroupHelp = 'Each language has its own group of templates, and the group\'s check box turns all of them on or off. ' +
	'Select a template to see the code before and after it is used.';
const postfixBefore = (group: string, key: string) => group === 'SQL' ? `${key === 'cast' ? '\'foo\'' : 'authors'}.${key}` : `expr.${key}`;

export interface PostfixTemplatesContext {
	mode: 'java' | 'database';
	// The staged list of Rocketbrain templates turned off, and the place to stage a change.
	disabled(): readonly string[];
	stage(next: string[]): void;
	// False while a policy sets the list.
	usable: boolean;
	// Kept while the page is drawn again: the selected row, the folded groups and the tree's scroll position.
	state: { selected?: string; folded: Set<string>; scroll: number };
}

export function createPostfixTemplates(host: any, ctx: PostfixTemplatesContext) {
	const element = <K extends keyof HTMLElementTagNameMap>(tag: K, className: string): HTMLElementTagNameMap[K] =>
		host.element(tag, className);
	const groups = postfixTemplateGroups[ctx.mode];
	const live = (group: string, key: string) => ctx.mode === 'database' ? group === 'SQL' : group === 'Java' && rocketbrainJavaPostfix.has(key);
	const checked = (group: string, key: string) => !live(group, key) || !ctx.disabled().includes(key);

	const root = element('div', 'rb-postfix');
	// The original splits its 442 px (DataGrip 471 px) into two equal halves around a 20 px gap.
	root.style.height = `${ctx.mode === 'java' ? 442 : 471}px`;
	const templates = element('div', 'rb-postfix-templates');
	const tools = element('div', 'rb-settings-list-tools'); tools.setAttribute('role', 'toolbar');
	for (const [label, icon] of [['Add', 'add'], ['Remove', 'remove'], ['Edit', 'edit'], ['Duplicate', 'copy']]) {
		const button = element('button', `rb-file-colors-tool codicon codicon-${icon}`); button.type = 'button';
		button.title = label; button.setAttribute('aria-label', label); button.disabled = true; tools.append(button);
	}
	const tree = element('div', 'rb-postfix-tree'); tree.setAttribute('role', 'tree'); tree.setAttribute('aria-label', 'Postfix templates');
	tree.tabIndex = 0;
	templates.append(tools, tree);

	const details = element('div', 'rb-postfix-details');
	const top = element('div', 'rb-postfix-description-pane');
	const description = element('div', 'rb-postfix-description');
	top.append(description);
	const examples = element('div', 'rb-postfix-examples');
	const code = (label: string) => {
		const pane = element('div', 'rb-postfix-example');
		const name = element('span', 'rb-postfix-example-name'); name.textContent = label;
		const lines = element('div', 'rb-postfix-code'); lines.setAttribute('role', 'textbox'); lines.setAttribute('aria-readonly', 'true');
		lines.setAttribute('aria-label', label.replace(/:$/, ''));
		pane.append(name, lines); examples.append(pane);
		return (text: readonly string[]) => {
			lines.replaceChildren();
			text.forEach((line, index) => {
				const row = element('div', 'rb-postfix-code-line');
				const number = element('span', 'rb-postfix-code-number'); number.textContent = String(index + 1);
				const value = element('span', 'rb-postfix-code-text'); value.textContent = line;
				row.append(number, value); lines.append(row);
			});
		};
	};
	const showBefore = code('Before:'), showAfter = code('After:');
	details.append(top, examples);
	root.append(templates, details);

	// Rows in the order shown, so that Up and Down move through the open groups.
	let visible: { id: string; row: HTMLElement; group: string; key?: string; box: HTMLInputElement }[] = [];
	const showDetails = () => {
		const [group, index] = (ctx.state.selected ?? '').split('\u0000');
		const template = index === undefined ? undefined : groups.find(([name]) => name === group)?.[1][Number(index)];
		if (!template) {
			description.textContent = postfixGroupHelp;
			showBefore(['The code where the template is typed', 'appears here.']);
			showAfter(['The code the template turns it into', 'appears here.']);
			return;
		}
		const [key, example] = template;
		description.textContent = `Type .${key} after an expression to turn it into ${example}.`;
		showBefore([postfixBefore(group, key)]); showAfter([example]);
	};
	const select = (id: string | undefined) => {
		ctx.state.selected = id;
		for (const item of visible) item.row.setAttribute('aria-selected', String(item.id === id));
		showDetails();
	};
	const reveal = (row: HTMLElement) => {
		const view = tree.getBoundingClientRect?.(), box = row.getBoundingClientRect?.();
		if (!view || !box) return;
		if (box.top < view.top) tree.scrollTop -= view.top - box.top;
		else if (box.bottom > view.top + tree.clientHeight) tree.scrollTop += box.bottom - view.top - tree.clientHeight;
	};
	const toggle = (group: string, key: string | undefined, box: HTMLInputElement) => {
		if (box.disabled) return;
		const off = new Set(ctx.disabled());
		for (const [name] of groups.find(([title]) => title === group)?.[1] ?? []) {
			if (!live(group, name) || key !== undefined && name !== key) continue;
			if (box.checked) off.delete(name); else off.add(name);
		}
		ctx.stage([...off].sort());
		renderTree();
	};
	const renderTree = () => {
		tree.replaceChildren(); visible = [];
		for (const [group, rows] of groups) {
			const folded = ctx.state.folded.has(group);
			const states = rows.map(([key]) => checked(group, key));
			const head = element('div', 'rb-postfix-row rb-postfix-group'); head.setAttribute('role', 'treeitem');
			head.setAttribute('aria-level', '1'); head.setAttribute('aria-expanded', String(!folded)); head.setAttribute('aria-label', group);
			const twisty = element('span', `rb-postfix-twisty codicon codicon-chevron-${folded ? 'right' : 'down'}`);
			twisty.setAttribute('aria-hidden', 'true');
			twisty.addEventListener('click', () => { if (folded) ctx.state.folded.delete(group); else ctx.state.folded.add(group); renderTree(); });
			const groupBox = element('input', 'rb-postfix-box'); groupBox.type = 'checkbox'; groupBox.tabIndex = -1;
			groupBox.checked = states.every(Boolean); groupBox.indeterminate = !groupBox.checked && states.some(Boolean);
			groupBox.disabled = !ctx.usable || !rows.every(([key]) => live(group, key)); groupBox.setAttribute('aria-label', group);
			groupBox.addEventListener('change', () => toggle(group, undefined, groupBox));
			const name = element('span', 'rb-postfix-group-name'); name.textContent = group;
			head.append(twisty, groupBox, name); tree.append(head);
			visible.push({ id: group, row: head, group, box: groupBox });
			head.addEventListener('mousedown', () => select(group));
			if (folded) continue;
			rows.forEach(([key, example], index) => {
				const id = `${group}\u0000${index}`;
				const row = element('div', 'rb-postfix-row rb-postfix-template'); row.setAttribute('role', 'treeitem');
				row.setAttribute('aria-level', '2'); row.setAttribute('aria-label', `${key} ${example}`);
				const box = element('input', 'rb-postfix-box'); box.type = 'checkbox'; box.tabIndex = -1;
				box.checked = checked(group, key); box.disabled = !live(group, key) || !ctx.usable;
				box.setAttribute('aria-label', key);
				box.addEventListener('change', () => toggle(group, key, box));
				const keyText = element('span', 'rb-postfix-key'); keyText.textContent = key;
				const exampleText = element('span', 'rb-postfix-example-text'); exampleText.textContent = example;
				row.append(box, keyText, exampleText); tree.append(row);
				visible.push({ id, row, group, key, box });
				row.addEventListener('mousedown', () => select(id));
			});
		}
		select(visible.some(item => item.id === ctx.state.selected) ? ctx.state.selected : undefined);
	};
	tree.addEventListener('keydown', event => {
		const at = visible.findIndex(item => item.id === ctx.state.selected);
		const current = visible[at];
		if (event.key === ' ' && current) {
			event.preventDefault();
			if (!current.box.disabled) { current.box.checked = !current.box.checked; toggle(current.group, current.key, current.box); }
			return;
		}
		if ((event.key === 'ArrowLeft' || event.key === 'ArrowRight') && current) {
			event.preventDefault();
			const open = !ctx.state.folded.has(current.group);
			if (current.key !== undefined) { if (event.key === 'ArrowLeft') select(current.group); return; }
			if (event.key === 'ArrowLeft' && open) ctx.state.folded.add(current.group);
			else if (event.key === 'ArrowRight' && !open) ctx.state.folded.delete(current.group);
			else return;
			renderTree();
			return;
		}
		const next = event.key === 'ArrowDown' ? at + 1 : event.key === 'ArrowUp' ? Math.max(at - 1, 0) : -1;
		if (next < 0 || next >= visible.length || next === at) return;
		event.preventDefault(); select(visible[next].id); reveal(visible[next].row);
	});
	tree.addEventListener('scroll', () => { ctx.state.scroll = tree.scrollTop; });
	renderTree();
	return {
		element: root, tree,
		// Called once the page is in the dialog: the tree scrolls back to where it was.
		attached: () => { tree.scrollTop = ctx.state.scroll; },
	};
}
// END ROCKETBRAIN POSTFIX COMPLETION PAGE
