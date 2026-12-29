'use strict';

// The Java language server owns the signatures and their order. Keep the
// editor's existing request, keyboard navigation and screen reader support.
const methods = String.raw`
	private javaParameterInfo(): boolean {
		return this.editor.getModel()?.getLanguageId() === 'java' &&
			!!this.editor.getDomNode()?.closest('.monaco-workbench.rb-workbench[data-rocketbrain-mode="java"]');
	}

	private renderJavaParameters(code: HTMLElement, hints: languages.SignatureHelp): HTMLElement | undefined {
		let selected: HTMLElement | undefined;
		for (const [index, signature] of hints.signatures.entries()) {
			const row = dom.append(code, $('.rb-parameter-row'));
			if (index === hints.activeSignature) {
				selected = row;
			}
			// Offsets are UTF-16 positions in the provider's label. A string
			// already describes one parameter, even when the same text occurs
			// twice or the type contains a comma.
			const labels = signature.parameters.map(({ label }) => {
				if (typeof label === 'string') {
					return label;
				}
				const [from, to] = label;
				return Number.isInteger(from) && Number.isInteger(to) && from >= 0 && from < to && to <= signature.label.length
					? signature.label.slice(from, to) : '';
			});
			if (!labels.length || labels.some(label => !label)) {
				row.textContent = !labels.length && /\(\s*\)/.test(signature.label) ? '()' : signature.label;
				continue;
			}
			let active = signature.activeParameter ?? hints.activeParameter;
			if (active >= labels.length && labels[labels.length - 1].includes('...')) {
				active = labels.length - 1;
			}
			if (active < 0 || active >= labels.length || !Number.isInteger(active)) {
				row.textContent = labels.join(', ');
				continue;
			}
			if (active > 0) {
				row.append(labels.slice(0, active).join(', ') + ', ');
			}
			dom.append(row, $('span.parameter.active')).textContent = labels[active];
			if (active < labels.length - 1) {
				row.append(', ' + labels.slice(active + 1).join(', '));
			}
		}
		return selected;
	}

	private revealJavaSignature(row: HTMLElement): void {
		const body = this.domNodes?.signature.parentElement;
		if (!body || !this.domNodes || !body.clientHeight) {
			return;
		}
		const { scrollbar } = this.domNodes;
		const { scrollTop } = scrollbar.getScrollPosition();
		const rect = row.getBoundingClientRect();
		const top = rect.top - body.getBoundingClientRect().top;
		const below = top + rect.height - body.clientHeight;
		if (top < 0 || below > 0) {
			scrollbar.setScrollPosition({ scrollTop: scrollTop + Math.min(top, Math.max(0, below)) });
		}
	}
`;

const position = 'getPosition(): IContentWidgetPosition | null {';
const preference = 'preference: [ContentWidgetPositionPreference.ABOVE, ContentWidgetPositionPreference.BELOW]';
const scan = '\t\tthis.domNodes.scrollbar.scanDomNode();';
const widget = {
  sourcePath: 'src/vs/editor/contrib/parameterHints/browser/parameterHintsWidget.ts',
  sourceSha256: '6739f2e8cb7b672aad67fc9b51cd5c3875258d56bcd565ebb3c71454f7d810aa',
  edits: [
    ['\t' + position, methods + '\n\t' + position],
    [preference, `preference: this.javaParameterInfo() ? [ContentWidgetPositionPreference.BELOW, ContentWidgetPositionPreference.ABOVE] : ${preference.slice('preference: '.length)}`],
    ['\t\tif (!hasParameters) {', `\t\tconst java = this.javaParameterInfo();
\t\tthis.domNodes.element.classList.toggle('rb-java-parameters', java);
\t\tlet selected: HTMLElement | undefined;
\t\tif (java) {
\t\t\tselected = this.renderJavaParameters(code, hints);
\t\t} else if (!hasParameters) {`],
    ['if (activeParameter?.documentation) {', 'if (!java && activeParameter?.documentation) {'],
    ['if (signature.documentation === undefined) {', 'if (java || signature.documentation === undefined) {'],
    ['const hasDocs = this.hasDocs(', 'const hasDocs = !java && this.hasDocs('],
    [scan, `${scan}\n\t\tif (selected) {\n\t\t\tthis.revealJavaSignature(selected);\n\t\t}`]
  ]
};

// Only the first automatic request waits. Keyboard invocation supplies its
// own delay and a visible popup follows the caret at the editor's usual pace.
const pending = '\t\tthis._pendingTriggers.push(context);';
const model = {
  sourcePath: 'src/vs/editor/contrib/parameterHints/browser/parameterHintsModel.ts',
  sourceSha256: '4daf55068ffbf5a1fa65878b56c32e3151c96bd5f616a6c9d6f86d180072849c',
  edits: [[pending, `\t\tif (delay === undefined && context.triggerKind !== languages.SignatureHelpTriggerKind.Invoke &&
\t\t\tthis.state.type === ParameterHintState.Type.Default && model.getLanguageId() === 'java') {
\t\t\tconst root = this.editor.getDomNode()?.closest<HTMLElement>('.monaco-workbench.rb-workbench[data-rocketbrain-mode="java"]');
\t\t\tif (root) {
\t\t\t\tconst ms = Number(root.dataset.rocketbrainParameterDelay);
\t\t\t\tdelay = Number.isInteger(ms) && ms >= 0 && ms <= 60000 ? ms : 1000;
\t\t\t}
\t\t}
${pending}`]]
};

module.exports = { files: [widget, model] };
