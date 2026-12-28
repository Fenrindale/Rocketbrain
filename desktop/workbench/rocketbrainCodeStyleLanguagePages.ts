import { codeStyleHeader, codeStyleTabStrip, optionKeys } from './rocketbrainCodeStylePage.js';
import { createDatabaseMiscPage, type MiscRow } from './rocketbrainDatabaseMiscPages.js';
import { createJavaStyleParts, javaStyleSettings, withJavaStyle, type JavaStyleRow } from './rocketbrainJavaCodeStyle.js';
import { createSqlPreview, sqlChoiceName, sqlCodeStyleTables, sqlEndedBy, sqlRowValue, type SqlPreviewContext } from './rocketbrainSqlCodeStylePage.js';
// BEGIN ROCKETBRAIN CODE STYLE LANGUAGE PAGES
// The language pages under Editor > Code Style as recorded in IntelliJ IDEA 2026.3 and DataGrip 2026.3 (orig-idea and
// orig-dg/code-style-0291: every tab of every page with its picture, its components, its option trees and tables and the choices of each
// option). Scheme with its actions, Set from…, the Indents Detection warning and the tabs stand over the options at the left and a
// preview at the right. The preview code is Rocketbrain's own.
// Tabs and Indents changes the editor settings of the page's languages ("[java]": editor.tabSize and so on). JavaScript, TypeScript, CSS
// and HTML rows that Code OSS's formatters have a setting for change that setting; where one setting stands behind several rows, the rows
// change together. The rows of Java that its formatter knows change one setting (rocketbrainJavaCodeStyle.ts). The other rows show the
// recorded value and are disabled.

export interface StyleTab {
	// split: where the preview starts. options: the lines of an option table, boxes: those of a tree of boxes ("- " marks the depth, [x]
	// and [ ] are boxes, "name = value {choices}" is a value with the list of choices it is taken from). above: the height of the rows over
	// the tree. below: rows under both halves. rules and grouping: an Arrangement tab.
	name: string; mode?: 'java' | 'database'; split?: number; options?: string; boxes?: string; height?: number; above?: number;
	rows?: (width: number) => MiscRow[]; below?: (width: number) => MiscRow[];
	rules?: readonly (readonly string[])[]; ruleWidths?: readonly number[]; grouping?: readonly (readonly [text: string, checked: boolean, order?: string])[];
}
export interface StylePage { path: string; mode?: 'java' | 'database'; languages: readonly string[]; tabs: readonly StyleTab[] }
const styleChoices: Record<string, readonly string[]> = {
	wrap: ['Do not wrap', 'Wrap if long', 'Chop down if long', 'Wrap always'],
	wrapKeyword: ['Do not wrap', 'Wrap if long', 'Wrap always'],
	typing: ['No', 'Yes', 'Default'],
	brace: ['End of line', 'Next line if wrapped', 'Next line', 'Next line shifted', 'Next line, each shifted'],
	force: ['Do not force', 'When multiline', 'Always'],
	alignValues: ['Do not align', 'On colon', 'On value'],
	alignOnValue: ['Do not align', 'On value', 'On colon'],
	alignGroups: ['Do not align', 'When multiline', 'When grouped'],
	tableStyle: ['Aligned', 'Compact', 'Tight'],
	delimiter: ['=', ':', 'whitespace symbol'],
};
export const languageStylePages: readonly StylePage[] = [
	{ path: 'Java', mode: 'java', languages: ['java'], tabs: [
		{ name: 'Tabs and Indents', split: 278, height: 342, rows: () => [
			{ kind: 'box', text: 'Use tab character', top: 10, left: 0, checked: false },
			{ kind: 'box', text: 'Smart tabs', top: 39, left: 20, checked: false },
			{ kind: 'field', text: 'Tab size:', nameLeft: 0, top: 68, at: 163, width: 92, nameDy: 8, value: '4' },
			{ kind: 'field', text: 'Indent:', nameLeft: 0, top: 106, at: 163, width: 92, nameDy: 8, value: '4' },
			{ kind: 'field', text: 'Continuation indent:', nameLeft: 0, top: 144, at: 163, width: 92, nameDy: 8, value: '8' },
			{ kind: 'box', text: 'Keep indents on empty lines', top: 182, left: 0, checked: false },
			{ kind: 'field', text: 'Label indent:', nameLeft: 0, top: 211, at: 163, width: 92, nameDy: 8, value: '0' },
			{ kind: 'box', text: 'Absolute label indent', top: 249, left: 20, checked: false },
			{ kind: 'box', text: 'Do not indent top level class members', top: 278, left: 0, checked: false },
			{ kind: 'box', text: 'Use indents relative to expression start', top: 307, left: 0, checked: false },
		] },
		{ name: 'Spaces', split: 281, boxes: `
Before parentheses
- [ ] Method declaration parentheses
- [ ] Method call parentheses
- [x] 'if' parentheses
- [x] 'for' parentheses
- [x] 'while' parentheses
- [x] 'switch' parentheses
- [x] 'try' parentheses
- [x] 'catch' parentheses
- [x] 'synchronized' parentheses
- [ ] Annotation parameters
- [ ] Deconstruction list
Around operators
- [x] Assignment operators (=, +=, ...)
- [x] Logical operators (&&, ||)
- [x] Equality operators (==, !=)
- [x] Relational operators (<, >, <=, >=)
- [x] Bitwise operators (&, |, ^)
- [x] Additive operators (+, -)
- [x] Multiplicative operators (*, /, %)
- [x] Shift operators (<<, >>, >>>)
- [ ] Unary operators (!, -, +, ++, --)
- [x] Lambda arrow
- [ ] Method reference double colon
Before left brace
- [x] Class left brace
- [x] Method left brace
- [x] 'if' left brace
- [x] 'else' left brace
- [x] 'for' left brace
- [x] 'while' left brace
- [x] 'do' left brace
- [x] 'switch' left brace
- [x] 'try' left brace
- [x] 'catch' left brace
- [x] 'finally' left brace
- [x] 'synchronized' left brace
- [ ] Array initializer left brace
- [ ] Annotation array initializer left brace
Before keywords
- [x] 'else' keyword
- [x] 'while' keyword
- [x] 'catch' keyword
- [x] 'finally' keyword
Within
- [ ] Code braces
- [ ] Brackets
- [ ] Array initializer braces
- [ ] Empty array initializer braces
- [ ] Grouping parentheses
- [ ] Method declaration parentheses
- [ ] Empty method declaration parentheses
- [ ] Method call parentheses
- [ ] Empty method call parentheses
- [ ] 'if' parentheses
- [ ] 'for' parentheses
- [ ] 'while' parentheses
- [ ] 'switch' parentheses
- [ ] 'try' parentheses
- [ ] 'catch' parentheses
- [ ] 'synchronized' parentheses
- [ ] Type cast parentheses
- [ ] Annotation parentheses
- [ ] Angle brackets
- [ ] Record header
- [ ] Deconstruction list
- [ ] Inside block braces when body is present
In ternary operator (?:)
- [x] Before '?'
- [x] After '?'
- [x] Before ':'
- [x] After ':'
Type arguments
- [x] After comma
- [ ] Before opening angle bracket
- [ ] After closing angle bracket
Other
- [ ] Before comma
- [x] After comma
- [ ] Before 'for' semicolon
- [x] After 'for' semicolon
- [x] After type cast
- [x] Around '=' in annotation value pair
- [x] Before colon in foreach
- [ ] Strip whitespace from blank lines in text blocks
- [ ] Inside one line enum braces
Type parameters
- [ ] Before opening angle bracket
- [x] Around type bounds` },
		{ name: 'Wrapping and Braces', split: 377, options: `
Hard wrap at: = Default: 120
Wrap on typing = Default: No {typing}
Visual guides = Default: None
Keep when reformatting
- [x] Line breaks
- [x] Comment at first column
- [x] Control statement in one line
- [ ] Multiple expressions in one line
- [ ] Simple blocks in one line
- [ ] Simple methods in one line
- [ ] Simple lambdas in one line
- [ ] Simple classes in one line
[ ] Ensure right margin is not exceeded
Braces placement
- In class declaration = End of line {brace}
- In method declaration = End of line {brace}
- In lambda declaration = End of line {brace}
- Other = End of line {brace}
Extends/implements/permits list = Do not wrap {wrap}
- [ ] Align when multiline
Extends/implements/permits keyword = Do not wrap {wrapKeyword}
Throws list = Do not wrap {wrap}
- [ ] Align when multiline
- [ ] Align 'throws' to method start
Throws keyword = Do not wrap {wrapKeyword}
Method declaration parameters = Do not wrap {wrap}
- [x] Align when multiline
- [ ] New line after '('
- [ ] Place ')' on new line
Method call arguments = Do not wrap {wrap}
- [ ] Align when multiline
- [ ] Take priority over call chain wrapping
- [ ] New line after '('
- [ ] Place ')' on new line
Method parentheses
- [ ] Align when multiline
- [ ] New line when body is presented
Chained method calls = Do not wrap {wrap}
- [ ] Wrap first call
- [ ] Align when multiline
- Builder methods = Method names
- [ ] Keep builder methods indents
- [ ] Place ';' on new line
'if()' statement
- Force braces = Do not force {force}
- [ ] 'else' on new line
- [x] Special 'else if' treatment
'for()' statement = Do not wrap {wrap}
- [x] Align when multiline
- [ ] New line after '('
- [ ] Place ')' on new line
- Force braces = Do not force {force}
'while()' statement
- Force braces = Do not force {force}
'do ... while()' statement
- Force braces = Do not force {force}
- [ ] 'while' on new line
'switch()' statement/expression = Wrap if long {wrap}
- [x] Indent 'case' branches
- [x] Each 'case' on a separate line
'try-with-resources' = Do not wrap {wrap}
- [x] Align when multiline
- [ ] New line after '('
- [ ] Place ')' on new line
'try' statement
- [ ] 'catch' on new line
- [ ] 'finally' on new line
- Types in multi-catch = Wrap if long {wrap}
- [x] Align types in multi-catch
Binary expressions = Do not wrap {wrap}
- [ ] Align when multiline
- [ ] Operation sign on next line
- [ ] Align parenthesised when multiline
- [ ] New line after '('
- [ ] Place ')' on new line
Assignment statement = Do not wrap {wrap}
- [ ] Align when multiline
- [ ] Assignment sign on next line
Group declarations
- [ ] Align fields in columns
- [ ] Align variables in columns
- [ ] Align assignments in columns
- [ ] Align simple methods in columns
Ternary operator (?:) = Do not wrap {wrap}
- [ ] Align when multiline
- [ ] '?' and ':' signs on next line
Array initializer = Do not wrap {wrap}
- [ ] Align when multiline
- [ ] New line after '{'
- [ ] Place '}' on new line
Modifier list
- [ ] Wrap after modifier list
'assert' statement = Do not wrap {wrap}
- [ ] ':' signs on next line
Enum constants = Do not wrap {wrap}
Class annotations = Wrap always {wrap}
Method annotations = Wrap always {wrap}
Field annotations = Wrap always {wrap}
- [ ] Do not wrap after single annotation
Parameter annotations = Do not wrap {wrap}
- [ ] Do not wrap after single annotation
Local variable annotations = Do not wrap {wrap}
Enum field annotations = Do not wrap {wrap}
Annotation parameters = Do not wrap {wrap}
- [ ] Align when multiline
- [ ] New line after '('
- [ ] Place ')' on new line
Text blocks
- [ ] Align when multiline
Record components = Wrap if long {wrap}
- [x] Align when multiline
- [ ] New line after '('
- [ ] Place ')' on new line
- [ ] New line for annotations
Deconstruction patterns = Wrap if long {wrap}
- [x] Align when multiline
- [x] New line after '('
- [x] Place ')' on new line` },
		{ name: 'Blank Lines', split: 313, height: 885, rows: () => [
			{ kind: 'heading', text: 'Keep maximum blank lines', top: 6, width: 277 },
			{ kind: 'field', text: 'In declarations:', nameLeft: 24, top: 32, at: 187, width: 72, nameDy: 8, value: '2' },
			{ kind: 'field', text: 'In code:', nameLeft: 24, top: 72, at: 187, width: 72, nameDy: 8, value: '2' },
			{ kind: 'field', text: 'Before \'}\':', nameLeft: 24, top: 112, at: 187, width: 72, nameDy: 8, value: '2' },
			{ kind: 'field', text: 'Between header and package:', nameLeft: 24, top: 152, at: 187, width: 72, nameDy: 8, value: '2' },
			{ kind: 'heading', text: 'Minimum blank lines', top: 215, width: 277 },
			{ kind: 'field', text: 'Before package statement:', nameLeft: 24, top: 241, at: 203, width: 72, nameDy: 8, value: '0' },
			{ kind: 'field', text: 'After package statement:', nameLeft: 24, top: 281, at: 203, width: 72, nameDy: 8, value: '1' },
			{ kind: 'field', text: 'Before imports:', nameLeft: 24, top: 321, at: 203, width: 72, nameDy: 8, value: '1' },
			{ kind: 'field', text: 'After imports:', nameLeft: 24, top: 361, at: 203, width: 72, nameDy: 8, value: '1' },
			{ kind: 'field', text: 'Around class:', nameLeft: 24, top: 401, at: 203, width: 72, nameDy: 8, value: '1' },
			{ kind: 'field', text: 'After class header:', nameLeft: 24, top: 441, at: 203, width: 72, nameDy: 8, value: '0' },
			{ kind: 'field', text: 'Before class end:', nameLeft: 24, top: 481, at: 203, width: 72, nameDy: 8, value: '0' },
			{ kind: 'field', text: 'After anonymous class header:', nameLeft: 24, top: 521, at: 203, width: 72, nameDy: 8, value: '0' },
			{ kind: 'field', text: 'Before field in interface', nameLeft: 24, top: 561, at: 203, width: 72, nameDy: 8, value: '0' },
			{ kind: 'field', text: 'Before field without annotations:', nameLeft: 24, top: 601, at: 203, width: 72, nameDy: 8, value: '0' },
			{ kind: 'field', text: 'Before field with annotations:', nameLeft: 24, top: 641, at: 203, width: 72, nameDy: 8, value: '0' },
			{ kind: 'field', text: 'Around method in interface:', nameLeft: 24, top: 681, at: 203, width: 72, nameDy: 8, value: '1' },
			{ kind: 'field', text: 'Around method:', nameLeft: 24, top: 721, at: 203, width: 72, nameDy: 8, value: '1' },
			{ kind: 'field', text: 'Before method body:', nameLeft: 24, top: 761, at: 203, width: 72, nameDy: 8, value: '0' },
			{ kind: 'field', text: 'Around initializer:', nameLeft: 24, top: 801, at: 203, width: 72, nameDy: 8, value: '1' },
			{ kind: 'field', text: 'Between record components:', nameLeft: 24, top: 841, at: 203, width: 72, nameDy: 8, value: '0' },
		] },
		{ name: 'JavaDoc', split: 296, above: 26, rows: () => [{ kind: 'box', text: 'Enable JavaDoc formatting', top: 0, left: -10, checked: true }], boxes: `
Alignment
- [x] Align parameter descriptions
- [x] Align thrown exception descriptions
Blank lines
- [x] After description
- [ ] After parameter descriptions
- [ ] After return tag
Invalid tags
- [x] Keep invalid tags
- [x] Keep empty @param tags
- [x] Keep empty @return tags
- [x] Keep empty @throws tags
Other
- [ ] Wrap at right margin
- [x] Enable leading asterisks
- [x] Use @throws rather than @exception
- [x] Generate "<p>" on empty lines
- [x] Keep empty lines
- [ ] Do not wrap one line comments
- [ ] Preserve line feeds
- [ ] Parameter descriptions on new line
- [ ] Indent continuation lines` },
		{ name: 'Imports', height: 900, rows: w => [
			{ kind: 'heading', text: 'General', top: 6, width: w - 8 },
			{ kind: 'box', text: 'Use single class import', top: 31, left: 20, checked: true },
			{ kind: 'box', text: 'Use fully qualified class names', top: 60, left: 20, checked: false },
			{ kind: 'box', text: 'Insert imports for inner classes', top: 89, left: 20, checked: false },
			{ kind: 'table', top: 122, left: 48, width: w - 56, height: 102, columns: ['Exclude inner classes by short name:'], rows: [], tools: ['Add', 'Remove'], empty: 'No inner classes defined', emptyTop: 185 },
			{ kind: 'box', text: 'Do not separate module imports into single or package imports', top: 232, left: 20, checked: true },
			{ kind: 'box', text: 'Delete unused module imports', top: 261, left: 20, checked: false },
			{ kind: 'combo', text: 'Use fully qualified class names in JavaDoc:', nameLeft: 24, top: 293, at: 258, width: 261, value: 'If not already imported' },
			{ kind: 'field', text: 'Class count to use import with \'*\':', nameLeft: 24, top: 335, at: 253, width: 72, nameDy: 8, value: '5' },
			{ kind: 'field', text: 'Names count to use static import with \'*\':', nameLeft: 24, top: 375, at: 253, width: 72, nameDy: 8, value: '3' },
			{ kind: 'text', text: 'Packages to Use Import with \'*\':', top: 438, left: 0 },
			{ kind: 'table', top: 461, left: 0, width: w - 8, height: 136, columns: ['Static', 'Package', 'With Subpackages'], rows: [['[ ]', 'import java.awt.*', '[ ]'], ['[ ]', 'import javax.swing.*', '[ ]']], tools: ['Add', 'Remove'], marks: true, rowHeight: 28, grid: '46px minmax(0, 1fr) 115px' },
			{ kind: 'box', text: 'Place on-demand import before single-class imports from the same package', top: 605, left: 0, checked: true },
			{ kind: 'box', text: 'Keep blank lines between imports', top: 634, left: 0, checked: false },
			{ kind: 'box', text: 'Layout static imports separately', top: 663, left: 0, checked: true },
			{ kind: 'text', text: 'Import layout:', top: 696, left: 4 },
			{ kind: 'table', top: 719, left: 4, width: w - 12, height: 276, columns: ['Static', 'Package', 'With Subpackages'], rows: [['', 'import module all module imports', ''], ['', 'import all imports not matched by other rules', ''], ['', '<blank line>', ''], ['[ ]', 'import javax.*', '[x]'], ['[ ]', 'import java.*', '[x]'], ['', '<blank line>', ''], ['', 'import static all static imports not matched by other rules', '']], tools: ['Add', 'Remove', 'Up', 'Down'], marks: true, rowHeight: 28, grid: '46px minmax(0, 1fr) 115px' },
		] },
		{ name: 'Arrangement', rules: [['field', 'public', 'static', 'final'], ['field', 'protected', 'static', 'final'], ['field', 'package private', 'static', 'final'], ['field', 'private', 'static', 'final'], ['field', 'public', 'static'], ['field', 'protected', 'static'], ['field', 'package private', 'static'], ['field', 'private', 'static'], ['initializer block', 'static'], ['field', 'public', 'final'], ['field', 'protected', 'final'], ['field', 'package private', 'final'], ['field', 'private', 'final'], ['field', 'public'], ['field', 'protected'], ['field', 'package private'], ['field', 'private'], ['field'], ['initializer block'], ['constructor'], ['method', 'static'], ['method'], ['enum'], ['interface'], ['class', 'static'], ['class']], ruleWidths: [134, 137], grouping: [['Keep getters and setters together', true], ['Keep overridden methods together', false, 'keep order'], ['Keep dependent methods together', false, 'breadth-first order']] },
		{ name: 'Code Generation', height: 838, rows: () => [
			{ kind: 'heading', text: 'Naming', top: 9, left: 2, width: 484 },
			{ kind: 'box', text: 'Prefer longer names', top: 35, left: 22, checked: true },
			{ kind: 'radio', text: 'Escalate', top: 35, left: 526, checked: false },
			{ kind: 'radio', text: 'Private', top: 60, left: 526, checked: false },
			{ kind: 'text', text: 'Name prefix:', top: 65, left: 108 },
			{ kind: 'text', text: 'Name suffix:', top: 65, left: 302 },
			{ kind: 'radio', text: 'Package local', top: 85, left: 526, checked: false },
			{ kind: 'field', text: 'Field:', nameLeft: 70, top: 87, at: 108, width: 184, nameDy: 8 },
			{ kind: 'field', text: '', aria: 'Field suffix', top: 87, at: 302, width: 184 },
			{ kind: 'radio', text: 'Protected', top: 110, left: 526, checked: false },
			{ kind: 'field', text: 'Static field:', nameLeft: 38, top: 126, at: 108, width: 184, nameDy: 8 },
			{ kind: 'field', text: '', aria: 'Static field suffix', top: 126, at: 302, width: 184 },
			{ kind: 'radio', text: 'Public', top: 135, left: 526, checked: true },
			{ kind: 'field', text: 'Parameter:', nameLeft: 41, top: 165, at: 108, width: 184, nameDy: 8 },
			{ kind: 'field', text: '', aria: 'Parameter suffix', top: 165, at: 302, width: 184 },
			{ kind: 'field', text: 'Local variable:', nameLeft: 22, top: 204, at: 108, width: 184, nameDy: 8 },
			{ kind: 'field', text: '', aria: 'Local variable suffix', top: 204, at: 302, width: 184 },
			{ kind: 'field', text: 'Subclass:', nameLeft: 49, top: 243, at: 108, width: 184, nameDy: 8 },
			{ kind: 'field', text: '', aria: 'Subclass suffix', top: 243, at: 302, width: 184, value: 'Impl' },
			{ kind: 'field', text: 'Test class:', nameLeft: 45, top: 282, at: 108, width: 184, nameDy: 8 },
			{ kind: 'field', text: '', aria: 'Test class suffix', top: 282, at: 302, width: 184, value: 'Test' },
			{ kind: 'heading', text: 'Variable declaration', top: 338, left: 2, width: 484 },
			{ kind: 'heading', text: 'Comment Code', top: 338, left: 496, width: 364 },
			{ kind: 'box', text: 'Make generated local variables final', top: 364, left: 22, checked: false },
			{ kind: 'box', text: 'Line comment at first column', top: 364, left: 516, checked: true },
			{ kind: 'box', text: 'Make generated parameters final', top: 394, left: 22, checked: false },
			{ kind: 'box', text: 'Add a space at line comment start', top: 394, left: 516, checked: false },
			{ kind: 'box', text: 'Use \'var\' for local variable declaration', top: 424, left: 22, checked: false },
			{ kind: 'box', text: 'Enforce on reformat', top: 424, left: 536, checked: false },
			{ kind: 'box', text: 'Block comment at first column', top: 454, left: 516, checked: true },
			{ kind: 'box', text: 'Add spaces around block comments', top: 484, left: 516, checked: false },
			{ kind: 'box', text: 'Prefer documentation line comments', top: 514, left: 516, checked: true },
			{ kind: 'heading', text: 'Override Method Signature', top: 561, left: 2, width: 484 },
			{ kind: 'heading', text: 'Lambda Body', top: 561, left: 496, width: 364 },
			{ kind: 'box', text: 'Insert @Override annotation', top: 587, left: 22, checked: true },
			{ kind: 'box', text: 'Use Class::isInstance and Class::cast when possible', top: 587, left: 516, checked: false },
			{ kind: 'box', text: 'Repeat synchronized modifier', top: 612, left: 22, checked: true },
			{ kind: 'box', text: 'Replace null-check with Objects::nonNull or Objects::isNull', top: 617, left: 516, checked: true },
			{ kind: 'text', text: 'Annotations to Copy', top: 637, left: 22 },
			{ kind: 'box', text: 'Use Integer::sum, etc. when possible', top: 647, left: 516, checked: true },
			{ kind: 'box', text: 'Use external annotations', top: 773, left: 2, checked: false },
			{ kind: 'box', text: 'Put generated annotations with target TYPE_USE between the modifiers and the type', top: 803, left: 2, checked: true },
			{ kind: 'heading', text: 'Default Visibility', top: 9, left: 506, width: 354 },
			{ kind: 'table', top: 659, left: 22, width: 464, height: 99, columns: [], rows: [], tools: [], divider: 25, empty: 'Nothing to show', emptyTop: 690 },
			{ kind: 'tool', icon: 'add', label: 'Add Annotation Class', top: 660, left: 23 },
			{ kind: 'tool', icon: 'remove', label: 'Remove', top: 685, left: 23 },
		] },
	] },
	{ path: 'Kotlin', mode: 'java', languages: ['kotlin'], tabs: [
		{ name: 'Tabs and Indents', split: 222, height: 217, rows: () => [
			{ kind: 'box', text: 'Use tab character', top: 10, left: 0, checked: false },
			{ kind: 'box', text: 'Smart tabs', top: 39, left: 20, checked: false },
			{ kind: 'field', text: 'Tab size:', nameLeft: 0, top: 68, at: 135, width: 64, nameDy: 8, value: '4' },
			{ kind: 'field', text: 'Indent:', nameLeft: 0, top: 106, at: 135, width: 64, nameDy: 8, value: '4' },
			{ kind: 'field', text: 'Continuation indent:', nameLeft: 0, top: 144, at: 135, width: 64, nameDy: 8, value: '8' },
			{ kind: 'box', text: 'Keep indents on empty lines', top: 182, left: 0, checked: false },
		] },
		{ name: 'Spaces', split: 290, boxes: `
Before parentheses
- [x] 'if' parentheses
- [x] 'for' parentheses
- [x] 'while' parentheses
- [x] 'catch' parentheses
- [x] 'when' parentheses
Around operators
- [x] Assignment operators (=, +=, ...)
- [x] Logical operators (&&, ||)
- [x] Equality operators (==, !=)
- [x] Relational operators (<, >, <=, >=)
- [x] Additive operators (+, -)
- [x] Multiplicative operators (*, /, %)
- [ ] Unary operators (!, -, +, ++, --)
- [ ] Range operators (.., ..<)
- [x] Elvis operator (?:)
Other
- [ ] Before comma
- [x] After comma
- [ ] Before colon, after declaration name
- [x] After colon, before declaration type
- [x] Before colon in new type definition
- [x] After colon in new type definition
- [x] In simple one line methods
- [x] Around arrow in function types
- [x] Around arrow in "when" clause
- [x] Before lambda arrow
- [x] After context parameter list in function type` },
		{ name: 'Wrapping and Braces', split: 435, options: `
Hard wrap at: = Default: 120
Wrap on typing = Default: No {typing}
Visual guides = Default: None
Keep when reformatting
- [x] Line breaks
- [x] Comment at first column
Extends/implements/permits list = Wrap if long {wrap}
- [ ] Align when multiline
- [ ] Use continuation indent
Function declaration parameters = Chop down if long {wrap}
- [x] Align when multiline
- [x] New line after '('
- [x] Place ')' on new line
- [ ] Use continuation indent
- [ ] Use continuation indent in context parameters
Function call arguments = Chop down if long {wrap}
- [ ] Align when multiline
- [x] New line after '('
- [x] Place ')' on new line
- [ ] Use continuation indent
Function parentheses
- [ ] Align when multiline
Chained function calls = Wrap if long {wrap}
- [ ] Wrap first call
- [ ] Use continuation indent
'if()' statement
- [ ] 'else' on new line
- [x] Place ')' on new line
- [ ] Use continuation indent in conditions
'do ... while()' statement
- [ ] 'while' on new line
'try' statement
- [ ] 'catch' on new line
- [ ] 'finally' on new line
Binary expressions
- [ ] Align when multiline
Assignment statement = Wrap if long {wrap}
Enum constants = Do not wrap {wrap}
Class annotations = Wrap always {wrap}
Function annotations = Wrap always {wrap}
Property annotations = Wrap always {wrap}
Parameter annotations = Do not wrap {wrap}
Local variable annotations = Do not wrap {wrap}
Property context parameters = Wrap always {wrap}
Function context parameters = Wrap always {wrap}
'when' statements
- [ ] Align 'when' branches in columns
- [x] New line after multiline entry
- [x] Indent before '->' on new line
Braces placement
- [ ] Put left brace on new line
Expression body functions = Wrap if long {wrapKeyword}
- [ ] Use continuation indent
Elvis expressions = Wrap if long {wrapKeyword}
- [ ] Use continuation indent` },
		{ name: 'Blank Lines', split: 394, height: 325, rows: () => [
			{ kind: 'heading', text: 'Keep maximum blank lines', top: 6, width: 372 },
			{ kind: 'field', text: 'In declarations:', nameLeft: 24, top: 32, at: 108, width: 72, nameDy: 8, value: '2' },
			{ kind: 'field', text: 'In code:', nameLeft: 24, top: 72, at: 108, width: 72, nameDy: 8, value: '2' },
			{ kind: 'field', text: 'Before \'}\':', nameLeft: 24, top: 112, at: 108, width: 72, nameDy: 8, value: '2' },
			{ kind: 'heading', text: 'Minimum blank lines', top: 175, width: 372 },
			{ kind: 'field', text: '', aria: 'After class header', top: 201, at: 284, width: 72, value: '0' },
			{ kind: 'text', text: 'After class header:', top: 209, left: 24 },
			{ kind: 'field', text: 'Around \'when\' branches with {}', nameLeft: 24, top: 241, at: 284, width: 72, nameDy: 8, value: '0' },
			{ kind: 'field', text: 'Before declaration with comment or annotation', nameLeft: 24, top: 281, at: 284, width: 72, nameDy: 8, value: '1' },
		] },
		{ name: 'Imports', height: 705, rows: w => [
			{ kind: 'text', text: 'Top-Level Symbols', top: 7, left: 1 },
			{ kind: 'radio', text: 'Use single name import', top: 28, left: 21, checked: false },
			{ kind: 'radio', text: 'Use import with \'*\'', top: 57, left: 21, checked: false },
			{ kind: 'field', text: '', aria: 'Top-level names used before an import with *', top: 88, at: 231, width: 82, value: '5', spinner: true },
			{ kind: 'radio', text: 'Use import with \'*\' when at least', top: 91, left: 21, checked: true, room: 208 },
			{ kind: 'text', text: 'names used', top: 95, left: 319 },
			{ kind: 'text', text: 'Java Statics and Enum Members', top: 130, left: 1 },
			{ kind: 'radio', text: 'Use single name import', top: 151, left: 21, checked: false },
			{ kind: 'radio', text: 'Use import with \'*\'', top: 180, left: 21, checked: false },
			{ kind: 'field', text: '', aria: 'Static names used before an import with *', top: 211, at: 231, width: 82, value: '3', spinner: true },
			{ kind: 'radio', text: 'Use import with \'*\' when at least', top: 214, left: 21, checked: true, room: 208 },
			{ kind: 'text', text: 'names used', top: 218, left: 319 },
			{ kind: 'heading', text: 'Other', top: 273, left: 1, width: w - 10 },
			{ kind: 'box', text: 'Insert imports for nested classes', top: 298, left: 21, checked: false },
			{ kind: 'table', top: 371, left: 1, width: w - 10, height: 127, columns: ['Package', 'With Subpackages'], rows: [['import java.util.*', '[ ]'], ['import kotlinx.android.synthetic.*', '[x]'], ['import io.ktor.*', '[x]']], tools: ['Add', 'Remove'], marks: true, scroll: true, rowHeight: 28, grid: 'minmax(0, 1fr) 128px' },
			{ kind: 'box', text: 'Import aliases separately', top: 544, left: 1, checked: true },
			{ kind: 'table', top: 569, left: 1, width: w - 10, height: 127, columns: ['Package', 'With Subpackages'], rows: [['import all other imports', ''], ['import java.*', '[x]'], ['import javax.*', '[x]'], ['import kotlin.*', '[x]'], ['import all alias imports', '']], tools: ['Add Package', 'Remove', 'Up', 'Down'], marks: true, scroll: true, rowHeight: 28, grid: 'minmax(0, 1fr) 128px' },
			{ kind: 'heading', text: 'Packages to Use Import with \'*\'', top: 345, left: 1, width: w - 10 },
			{ kind: 'heading', text: 'Import Layout', top: 518, left: 1, width: w - 10 },
		] },
		{ name: 'KDoc', split: 193, above: 26, rows: () => [{ kind: 'box', text: 'Enable KDoc formatting', top: 0, left: -10, checked: true }], boxes: `
Other
- [ ] Wrap at right margin
- [x] Preserve line feeds` },
		{ name: 'Other', height: 356, rows: w => [
			{ kind: 'heading', text: 'Trailing Comma', top: 6, width: w },
			{ kind: 'box', text: 'Use trailing comma', top: 31, left: 20, checked: false },
			{ kind: 'box', text: 'Type parameter list', top: 60, left: 44, checked: true },
			{ kind: 'box', text: 'Destructuring declaration', top: 89, left: 44, checked: true },
			{ kind: 'box', text: 'When entry', top: 118, left: 44, checked: true },
			{ kind: 'box', text: 'Function literal', top: 147, left: 44, checked: true },
			{ kind: 'box', text: 'Value parameter list', top: 176, left: 44, checked: true },
			{ kind: 'box', text: 'Context receiver list', top: 205, left: 44, checked: true },
			{ kind: 'box', text: 'Collection literal expression', top: 234, left: 44, checked: false },
			{ kind: 'box', text: 'Type argument list', top: 263, left: 44, checked: false },
			{ kind: 'box', text: 'Indices', top: 292, left: 44, checked: false },
			{ kind: 'box', text: 'Value argument list', top: 321, left: 44, checked: false },
		] },
		{ name: 'Code Generation', height: 447, rows: w => [
			{ kind: 'heading', text: 'Comment Code', top: 7, width: w },
			{ kind: 'box', text: 'Line comment at first column', top: 33, left: 20, checked: true },
			{ kind: 'box', text: 'Add a space at line comment start', top: 63, left: 20, checked: false },
			{ kind: 'box', text: 'Enforce on reformat', top: 93, left: 40, checked: false },
			{ kind: 'box', text: 'Block comment at first column', top: 123, left: 20, checked: true },
			{ kind: 'box', text: 'Add spaces around block comments', top: 153, left: 20, checked: false },
		] },
		{ name: 'Load/Save', height: 200, rows: () => [
			{ kind: 'combo', text: 'Use defaults from:', nameLeft: 1, top: 1, at: 104, width: 253, value: '<ide defaults>' },
		] },
	] },
	{ path: 'EditorConfig', mode: 'java', languages: [], tabs: [
		{ name: 'Spaces', split: 173, boxes: `
Around operators
- [x] Around separator
- [ ] Before ':'
- [ ] After ':'
Other
- [ ] Before comma
- [x] After comma` },
		{ name: 'Wrapping and Braces', split: 295, options: `
Visual guides = Default: None
Group declarations
- [ ] Align fields in columns` },
	] },
	{ path: 'Gradle Declarative Configuration', mode: 'java', languages: [], tabs: [
		{ name: 'Tabs and Indents', split: 222, height: 217, rows: () => [
			{ kind: 'box', text: 'Use tab character', top: 10, left: 0, checked: false },
			{ kind: 'box', text: 'Smart tabs', top: 39, left: 20, checked: false },
			{ kind: 'field', text: 'Tab size:', nameLeft: 0, top: 68, at: 135, width: 64, nameDy: 8, value: '4' },
			{ kind: 'field', text: 'Indent:', nameLeft: 0, top: 106, at: 135, width: 64, nameDy: 8, value: '4' },
			{ kind: 'field', text: 'Continuation indent:', nameLeft: 0, top: 144, at: 135, width: 64, nameDy: 8, value: '8' },
			{ kind: 'box', text: 'Keep indents on empty lines', top: 182, left: 0, checked: false },
		] },
	] },
	{ path: 'Groovy', mode: 'java', languages: ['groovy'], tabs: [
		{ name: 'Tabs and Indents', split: 364, height: 293, rows: () => [
			{ kind: 'box', text: 'Use tab character', top: 10, left: 0, checked: false },
			{ kind: 'box', text: 'Smart tabs', top: 39, left: 20, checked: false },
			{ kind: 'field', text: 'Tab size:', nameLeft: 0, top: 68, at: 130, width: 211, nameDy: 8, value: '4' },
			{ kind: 'field', text: 'Indent:', nameLeft: 0, top: 106, at: 130, width: 211, nameDy: 8, value: '4' },
			{ kind: 'field', text: 'Continuation indent:', nameLeft: 0, top: 144, at: 130, width: 211, nameDy: 8, value: '8' },
			{ kind: 'box', text: 'Keep indents on empty lines', top: 182, left: 0, checked: false },
			{ kind: 'field', text: 'Label indent:', nameLeft: 0, top: 211, at: 130, width: 211, nameDy: 8, value: '0' },
			{ kind: 'combo', text: 'Label indent style:', nameLeft: 0, top: 249, at: 130, width: 211, value: 'Indent statements after label' },
		] },
		{ name: 'Spaces', split: 312, boxes: `
Before parentheses
- [ ] Method declaration parentheses
- [ ] Method call parentheses
- [x] 'if' parentheses
- [x] 'for' parentheses
- [x] 'while' parentheses
- [x] 'switch' parentheses
- [x] 'try' parentheses
- [x] 'catch' parentheses
- [x] 'synchronized' parentheses
- [ ] Annotation parameters
- [ ] Before record parameter list
Around operators
- [x] Assignment operators (=, +=, ...)
- [x] Logical operators (&&, ||, ==>)
- [x] Equality operators (==, !=)
- [x] Relational operators (<, >, <=, >=, <=>)
- [x] Bitwise operators (&, |, ^)
- [x] Additive operators (+, -)
- [x] Multiplicative operators (*, /, %)
- [x] Shift operators (<<, >>, >>>)
- [x] Lambda arrow
- [x] Regexp expression (==~, =~)
Before left brace
- [x] Class left brace
- [x] Method left brace
- [x] 'if' left brace
- [x] 'else' left brace
- [x] 'for' left brace
- [x] 'while' left brace
- [x] 'do' left brace
- [x] 'switch' left brace
- [x] 'try' left brace
- [x] 'catch' left brace
- [x] 'finally' left brace
- [x] 'synchronized' left brace
- [ ] Array initializer left brace
- [x] Closure left brace in method calls
Before keywords
- [x] 'else' keyword
- [x] 'while' keyword
- [x] 'catch' keyword
- [x] 'finally' keyword
Within
- [x] Code braces
- [ ] Brackets
- [ ] Array initializer braces
- [ ] Empty array initializer braces
- [ ] Grouping parentheses
- [ ] Method declaration parentheses
- [ ] Method call parentheses
- [ ] Empty method call parentheses
- [ ] 'if' parentheses
- [ ] 'for' parentheses
- [ ] 'while' parentheses
- [ ] 'switch' parentheses
- [ ] 'try' parentheses
- [ ] 'catch' parentheses
- [ ] 'synchronized' parentheses
- [ ] Type cast parentheses
- [ ] Annotation parentheses
- [ ] List and maps literals
- [ ] GString injection braces
- [ ] Tuple assignment expression
In ternary operator (?:)
- [x] Before '?'
- [x] After '?'
- [x] Before ':'
- [x] After ':'
Within type arguments
- [x] After comma
Other
- [ ] Before comma
- [x] After comma
- [ ] Before 'for' semicolon
- [x] After 'for' semicolon
- [x] After type cast
- [ ] In named argument before ':'
- [x] In named argument after ':'
- [ ] Before 'assert' separator
- [x] After 'assert' separator` },
		{ name: 'Wrapping and Braces', split: 380, options: `
Hard wrap at: = Default: 120
Wrap on typing = Default: No {typing}
Visual guides = Default: None
Keep when reformatting
- [x] Line breaks
- [x] Comment at first column
- [x] Control statement in one line
- [ ] Multiple expressions in one line
- [ ] Simple blocks in one line
- [x] Simple methods in one line
- [x] Simple lambdas/closures in one line
- [x] Simple classes in one line
[ ] Ensure right margin is not exceeded
Braces placement
- In class declaration = End of line {brace}
- In method declaration = End of line {brace}
- In lambda declaration = End of line {brace}
- Other = End of line {brace}
- [ ] Use flying geese braces
Extends/implements/permits list = Do not wrap {wrap}
- [ ] Align when multiline
Extends/implements/permits keyword = Do not wrap {wrapKeyword}
Throws list = Do not wrap {wrap}
- [ ] Align when multiline
- [ ] Align 'throws' to method start
Throws keyword = Do not wrap {wrapKeyword}
Method declaration parameters = Do not wrap {wrap}
- [x] Align when multiline
- [ ] New line after '('
- [ ] Place ')' on new line
Method call arguments = Do not wrap {wrap}
- [ ] Align when multiline
- [ ] Take priority over call chain wrapping
- [ ] New line after '('
- [ ] Place ')' on new line
Method parentheses
- [ ] Align when multiline
Chained method calls = Do not wrap {wrap}
- [ ] Align when multiline
- [ ] Wrap after dot
'if()' statement
- Force braces = Do not force {force}
- [ ] 'else' on new line
- [x] Special 'else if' treatment
'for()' statement = Do not wrap {wrap}
- [x] Align when multiline
- [ ] New line after '('
- [ ] Place ')' on new line
- Force braces = Do not force {force}
'while()' statement
- Force braces = Do not force {force}
'do ... while()' statement
- Force braces = Do not force {force}
- [ ] 'while' on new line
'switch()' statement
- [x] Indent 'case' branches
'try-with-resources' = Do not wrap {wrap}
- [x] Align when multiline
- [ ] New line after '('
- [ ] Place ')' on new line
'try' statement
- [ ] 'catch' on new line
- [ ] 'finally' on new line
Binary expressions = Do not wrap {wrap}
- [ ] Align when multiline
- [ ] New line after '('
- [ ] Place ')' on new line
Assignment statement = Do not wrap {wrap}
- [ ] Align when multiline
Group declarations
- [ ] Align fields in columns
Ternary operator (?:) = Do not wrap {wrap}
- [ ] Align when multiline
Array initializer = Do not wrap {wrap}
- [ ] Align when multiline
- [ ] New line after '{'
- [ ] Place '}' on new line
Modifier list
- [ ] Wrap after modifier list
'assert' statement = Do not wrap {wrap}
Enum constants = Do not wrap {wrap}
Class annotations = Wrap always {wrap}
Method annotations = Wrap always {wrap}
Field annotations = Wrap always {wrap}
Parameter annotations = Do not wrap {wrap}
Local variable annotations = Do not wrap {wrap}
Import annotations = Wrap always {wrap}
List and map literals
- [x] Align when multiple
- [x] Align multiline named arguments
GINQ clauses = Wrap always {wrapKeyword}
- Wrap 'on' clause = Wrap if long {wrapKeyword}
- [x] Indent 'on' clause
- Wrap 'having' clause = Wrap if long {wrapKeyword}
- [x] Indent 'having' clause
- [x] Put space after keywords` },
		{ name: 'Blank Lines', split: 290, height: 645, rows: () => [
			{ kind: 'heading', text: 'Keep maximum blank lines', top: 6, width: 254 },
			{ kind: 'field', text: 'In declarations:', nameLeft: 24, top: 32, at: 108, width: 72, nameDy: 8, value: '2' },
			{ kind: 'field', text: 'In code:', nameLeft: 24, top: 72, at: 108, width: 72, nameDy: 8, value: '2' },
			{ kind: 'field', text: 'Before \'}\':', nameLeft: 24, top: 112, at: 108, width: 72, nameDy: 8, value: '2' },
			{ kind: 'heading', text: 'Minimum blank lines', top: 175, width: 254 },
			{ kind: 'field', text: 'Before package statement:', nameLeft: 24, top: 201, at: 180, width: 72, nameDy: 8, value: '0' },
			{ kind: 'field', text: 'After package statement:', nameLeft: 24, top: 241, at: 180, width: 72, nameDy: 8, value: '1' },
			{ kind: 'field', text: 'Before imports:', nameLeft: 24, top: 281, at: 180, width: 72, nameDy: 8, value: '1' },
			{ kind: 'field', text: 'After imports:', nameLeft: 24, top: 321, at: 180, width: 72, nameDy: 8, value: '1' },
			{ kind: 'field', text: 'Around class:', nameLeft: 24, top: 361, at: 180, width: 72, nameDy: 8, value: '1' },
			{ kind: 'field', text: 'After class header:', nameLeft: 24, top: 401, at: 180, width: 72, nameDy: 8, value: '0' },
			{ kind: 'field', text: 'Around field in interface:', nameLeft: 24, top: 441, at: 180, width: 72, nameDy: 8, value: '0' },
			{ kind: 'field', text: 'Around field:', nameLeft: 24, top: 481, at: 180, width: 72, nameDy: 8, value: '0' },
			{ kind: 'field', text: 'Around method in interface:', nameLeft: 24, top: 521, at: 180, width: 72, nameDy: 8, value: '1' },
			{ kind: 'field', text: 'Around method:', nameLeft: 24, top: 561, at: 180, width: 72, nameDy: 8, value: '1' },
			{ kind: 'field', text: 'Before method body:', nameLeft: 24, top: 601, at: 180, width: 72, nameDy: 8, value: '0' },
		] },
		{ name: 'GroovyDoc', height: 200, rows: () => [
			{ kind: 'box', text: 'Enable GroovyDoc formatting', top: 2, left: -10, checked: true },
		] },
		{ name: 'Imports', height: 759, rows: w => [
			{ kind: 'heading', text: 'General', top: 6, width: w - 8 },
			{ kind: 'box', text: 'Use single class import', top: 31, left: 20, checked: true },
			{ kind: 'box', text: 'Use fully qualified class names', top: 60, left: 20, checked: false },
			{ kind: 'box', text: 'Insert imports for inner classes', top: 89, left: 20, checked: false },
			{ kind: 'box', text: 'Use fully qualified class names in javadoc', top: 118, left: 20, checked: true },
			{ kind: 'field', text: 'Class count to use import with \'*\':', nameLeft: 24, top: 148, at: 253, width: 72, nameDy: 8, value: '5' },
			{ kind: 'field', text: 'Names count to use static import with \'*\':', nameLeft: 24, top: 188, at: 253, width: 72, nameDy: 8, value: '3' },
			{ kind: 'text', text: 'Packages to Use Import with \'*\':', top: 251, left: 0 },
			{ kind: 'table', top: 274, left: 0, width: w - 8, height: 136, columns: ['Static', 'Package', 'With Subpackages'], rows: [['[ ]', 'import java.awt.*', '[ ]'], ['[ ]', 'import javax.swing.*', '[ ]']], tools: ['Add', 'Remove'], marks: true, rowHeight: 28, grid: '46px minmax(0, 1fr) 115px' },
			{ kind: 'box', text: 'Layout static imports separately', top: 418, left: 0, checked: true },
			{ kind: 'text', text: 'Import layout:', top: 451, left: 4 },
			{ kind: 'table', top: 474, left: 4, width: w - 12, height: 276, columns: ['Static', 'Package', 'With Subpackages'], rows: [['', 'import module all module imports', ''], ['', '<blank line>', ''], ['', 'import all imports not matched by other rules', ''], ['', '<blank line>', ''], ['[ ]', 'import javax.*', '[x]'], ['[ ]', 'import java.*', '[x]'], ['', '<blank line>', ''], ['', 'import static all static imports not matched by other rules', '']], tools: ['Add', 'Remove', 'Up', 'Down'], marks: true, rowHeight: 28, grid: '46px minmax(0, 1fr) 115px' },
		] },
		{ name: 'Code Generation', height: 446, rows: w => [
			{ kind: 'table', top: 32, left: 19, width: 565, height: 205, columns: [], rows: [['Static fields'], ['Instance fields'], ['Constructors'], ['Static methods'], ['Instance methods'], ['Static inner classes'], ['Inner classes']], tools: ['Up', 'Down'], selected: 0 },
			{ kind: 'heading', text: 'Comment Code', top: 253, width: w },
			{ kind: 'box', text: 'Line comment at first column', top: 279, left: 20, checked: true },
			{ kind: 'box', text: 'Add a space at line comment start', top: 309, left: 20, checked: false },
			{ kind: 'box', text: 'Enforce on reformat', top: 339, left: 40, checked: false },
			{ kind: 'box', text: 'Block comment at first column', top: 369, left: 20, checked: true },
			{ kind: 'box', text: 'Add spaces around block comments', top: 399, left: 20, checked: false },
			{ kind: 'heading', text: 'Order of Members', top: 7, width: w },
		] },
	] },
	{ path: 'HTML', languages: ['html'], tabs: [
		{ name: 'Tabs and Indents', split: 347, height: 246, rows: () => [
			{ kind: 'box', text: 'Use tab character', top: 10, left: 0, checked: false },
			{ kind: 'box', text: 'Smart tabs', top: 39, left: 20, checked: false },
			{ kind: 'field', text: 'Tab size:', nameLeft: 0, top: 68, at: 197, width: 127, nameDy: 8, value: '4' },
			{ kind: 'field', text: 'Indent:', nameLeft: 0, top: 106, at: 197, width: 127, nameDy: 8, value: '4' },
			{ kind: 'field', text: 'Continuation indent:', nameLeft: 0, top: 144, at: 197, width: 127, nameDy: 8, value: '8' },
			{ kind: 'box', text: 'Keep indents on empty lines', top: 182, left: 0, checked: false },
			{ kind: 'box', text: 'Use HTML indents within <style> and <script> tags', top: 211, left: 0, checked: false },
		] },
		{ name: 'Other', mode: 'java', split: 472, height: 900, rows: w => [
			{ kind: 'field', text: 'Hard wrap at:', nameLeft: 10, top: 20, at: 98, width: 120, nameDy: 8, placeholder: 'Default: 120' },
			{ kind: 'text', text: 'columns', top: 28, left: 222 },
			{ kind: 'combo', text: 'Wrap on typing', nameLeft: 10, top: 59, at: 98, width: 120, value: 'Default: No' },
			{ kind: 'field', text: 'Visual guides:', nameLeft: 10, top: 98, at: 98, width: 120, nameDy: 8, placeholder: 'Default' },
			{ kind: 'text', text: 'columns', top: 106, left: 222 },
			{ kind: 'comment', text: 'One column (80) or several, separated by commas (80, 120)', top: 137, left: 98, width: w - 98 },
			{ kind: 'box', text: 'Keep line breaks', top: 167, left: 0, checked: true },
			{ kind: 'box', text: 'Keep line breaks in text', top: 197, left: 0, checked: true },
			{ kind: 'field', text: 'Keep blank lines:', nameLeft: 0, top: 227, at: 94, width: 50, nameDy: 8, value: '2' },
			{ kind: 'combo', text: 'Wrap attributes:', nameLeft: 0, top: 266, at: 94, width: 338, value: 'Wrap if long' },
			{ kind: 'box', text: 'Wrap text', top: 305, left: 0, checked: true },
			{ kind: 'heading', text: 'Spaces', top: 312, left: 195, width: 237 },
			{ kind: 'box', text: 'Align attributes', top: 335, left: 0, checked: true },
			{ kind: 'box', text: 'Around "=" in attribute', top: 338, left: 215, checked: false },
			{ kind: 'box', text: 'Align text', top: 365, left: 0, checked: false },
			{ kind: 'box', text: 'After tag name', top: 368, left: 215, checked: false },
			{ kind: 'box', text: 'Keep white spaces', top: 395, left: 0, checked: false },
			{ kind: 'box', text: 'In empty tag', top: 398, left: 215, checked: false },
			{ kind: 'field', text: 'Insert new line before:', nameLeft: 0, top: 438, at: 165, width: 267, nameDy: 8, value: 'body,div,p,form,h1,h2,h3' },
			{ kind: 'field', text: 'Remove new line before:', nameLeft: 0, top: 477, at: 165, width: 267, nameDy: 8, value: 'br' },
			{ kind: 'field', text: 'Do not indent children of:', nameLeft: 0, top: 516, at: 165, width: 267, nameDy: 8, value: 'html,body,thead,tbody,tfoot' },
			{ kind: 'field', text: 'or if tag size more than', nameLeft: 10, top: 555, at: 165, width: 50, nameDy: 8 },
			{ kind: 'text', text: 'lines', top: 563, left: 219 },
			{ kind: 'field', text: 'Inline elements:', nameLeft: 0, top: 594, at: 165, width: 267, nameDy: 8, value: 'a,abbr,acronym,b,basefont,bdo,big,br,cite,code' },
			{ kind: 'field', text: 'Keep white spaces inside:', nameLeft: 0, top: 633, at: 165, width: 267, nameDy: 8, value: 'span,pre,textarea' },
			{ kind: 'field', text: 'Don\'t break if inline content:', nameLeft: 0, top: 672, at: 165, width: 267, nameDy: 8, value: 'title,h1,h2,h3,h4,h5,h6,p' },
			{ kind: 'combo', text: 'New line before first attribute:', nameLeft: 0, top: 711, at: 165, width: 267, value: 'Never' },
			{ kind: 'combo', text: 'New line after last attribute:', nameLeft: 0, top: 750, at: 165, width: 267, value: 'Never' },
			{ kind: 'combo', text: 'Add for JSX attributes:', nameLeft: 0, top: 789, at: 165, width: 267, value: 'Braces' },
			{ kind: 'combo', text: 'Generated quote marks:', nameLeft: 0, top: 828, at: 165, width: 267, value: 'Double' },
			{ kind: 'box', text: 'Enforce on format', top: 867, left: 165, checked: false },
		] },
		{ name: 'Other', mode: 'database', split: 472, height: 863, rows: w => [
			{ kind: 'field', text: 'Hard wrap at:', nameLeft: 10, top: 20, at: 98, width: 120, nameDy: 8, placeholder: 'Default: 120' },
			{ kind: 'text', text: 'columns', top: 28, left: 222 },
			{ kind: 'combo', text: 'Wrap on typing', nameLeft: 10, top: 59, at: 98, width: 120, value: 'Default: No' },
			{ kind: 'field', text: 'Visual guides:', nameLeft: 10, top: 98, at: 98, width: 120, nameDy: 8, placeholder: 'Default' },
			{ kind: 'text', text: 'columns', top: 106, left: 222 },
			{ kind: 'comment', text: 'One column (80) or several, separated by commas (80, 120)', top: 137, left: 98, width: w - 98 },
			{ kind: 'box', text: 'Keep line breaks', top: 167, left: 0, checked: true },
			{ kind: 'box', text: 'Keep line breaks in text', top: 197, left: 0, checked: true },
			{ kind: 'field', text: 'Keep blank lines:', nameLeft: 0, top: 227, at: 94, width: 50, nameDy: 8, value: '2' },
			{ kind: 'combo', text: 'Wrap attributes:', nameLeft: 0, top: 266, at: 94, width: 338, value: 'Wrap if long' },
			{ kind: 'box', text: 'Wrap text', top: 305, left: 0, checked: true },
			{ kind: 'heading', text: 'Spaces', top: 312, left: 195, width: 237 },
			{ kind: 'box', text: 'Align attributes', top: 335, left: 0, checked: true },
			{ kind: 'box', text: 'Around "=" in attribute', top: 338, left: 215, checked: false },
			{ kind: 'box', text: 'Align text', top: 365, left: 0, checked: false },
			{ kind: 'box', text: 'After tag name', top: 368, left: 215, checked: false },
			{ kind: 'box', text: 'Keep white spaces', top: 395, left: 0, checked: false },
			{ kind: 'box', text: 'In empty tag', top: 398, left: 215, checked: false },
			{ kind: 'field', text: 'Insert new line before:', nameLeft: 0, top: 438, at: 165, width: 267, nameDy: 8, value: 'body,div,p,form,h1,h2,h3' },
			{ kind: 'field', text: 'Remove new line before:', nameLeft: 0, top: 477, at: 165, width: 267, nameDy: 8, value: 'br' },
			{ kind: 'field', text: 'Do not indent children of:', nameLeft: 0, top: 516, at: 165, width: 267, nameDy: 8, value: 'html,body,thead,tbody,tfoot' },
			{ kind: 'field', text: 'or if tag size more than', nameLeft: 10, top: 555, at: 165, width: 50, nameDy: 8 },
			{ kind: 'text', text: 'lines', top: 563, left: 219 },
			{ kind: 'field', text: 'Inline elements:', nameLeft: 0, top: 594, at: 165, width: 267, nameDy: 8, value: 'a,abbr,acronym,b,basefont,bdo,big,br,cite,code' },
			{ kind: 'field', text: 'Keep white spaces inside:', nameLeft: 0, top: 633, at: 165, width: 267, nameDy: 8, value: 'span,pre,textarea' },
			{ kind: 'field', text: 'Don\'t break if inline content:', nameLeft: 0, top: 672, at: 165, width: 267, nameDy: 8, value: 'title,h1,h2,h3,h4,h5,h6,p' },
			{ kind: 'combo', text: 'New line before first attribute:', nameLeft: 0, top: 711, at: 165, width: 267, value: 'Never' },
			{ kind: 'combo', text: 'New line after last attribute:', nameLeft: 0, top: 750, at: 165, width: 267, value: 'Never' },
			{ kind: 'combo', text: 'Generated quote marks:', nameLeft: 0, top: 789, at: 165, width: 267, value: 'Double' },
			{ kind: 'box', text: 'Enforce on format', top: 828, left: 165, checked: false },
		] },
		{ name: 'Arrangement', rules: [['attribute']], ruleWidths: [76] },
		{ name: 'Code Generation', height: 457, rows: () => [
			{ kind: 'heading', text: 'Comments', top: 10, left: -10, width: 603 },
			{ kind: 'box', text: 'Line comment at first column', top: 36, left: 20, checked: true },
			{ kind: 'box', text: 'Block comment at first column', top: 66, left: 20, checked: true },
			{ kind: 'box', text: 'Add spaces around block comments', top: 96, left: 20, checked: false },
		] },
	] },
	{ path: 'HTTP Request', mode: 'java', languages: ['rocketbrain-http'], tabs: [
		{ name: 'Tabs and Indents', split: 193, height: 200, rows: () => [
			{ kind: 'field', text: 'Indent:', nameLeft: 0, top: 14, at: 111, width: 59, nameDy: 8, value: '4' },
			{ kind: 'field', text: 'URL parts indent:', nameLeft: 0, top: 52, at: 111, width: 59, nameDy: 8, value: '4' },
		] },
		{ name: 'Wrapping and Braces', split: 360, options: `
Visual guides = Default: None
Form-urlencoded parameters wrap: = Wrap always {wrap}
Query parameters wrap: = Wrap if long {wrap}` },
		{ name: 'Spaces', split: 258, boxes: `
'x-www-form-urlencoded' parameters
- [x] Spaces around '='
- [x] Space before '&'` },
	] },
	{ path: 'JavaScript', mode: 'java', languages: ['javascript', 'javascriptreact'], tabs: [
		{ name: 'Tabs and Indents', split: 252, height: 275, rows: () => [
			{ kind: 'box', text: 'Use tab character', top: 10, left: 0, checked: false },
			{ kind: 'box', text: 'Smart tabs', top: 39, left: 20, checked: false },
			{ kind: 'field', text: 'Tab size:', nameLeft: 0, top: 68, at: 150, width: 79, nameDy: 8, value: '4' },
			{ kind: 'field', text: 'Indent:', nameLeft: 0, top: 106, at: 150, width: 79, nameDy: 8, value: '4' },
			{ kind: 'field', text: 'Continuation indent:', nameLeft: 0, top: 144, at: 150, width: 79, nameDy: 8, value: '4' },
			{ kind: 'box', text: 'Keep indents on empty lines', top: 182, left: 0, checked: false },
			{ kind: 'box', text: 'Indent chained methods', top: 211, left: 0, checked: true },
			{ kind: 'box', text: 'Indent all chained calls in a group', top: 240, left: 0, checked: false },
		] },
		{ name: 'Spaces', split: 285, boxes: `
Before parentheses
- [ ] Function declaration parentheses
- [ ] Function call parentheses
- [x] 'if' parentheses
- [x] 'for' parentheses
- [x] 'while' parentheses
- [x] 'switch' parentheses
- [x] 'catch' parentheses
- [x] In function expression
- [x] In async arrow function
Around operators
- [x] Assignment operators (=, +=, ...)
- [x] Logical operators (&&, ||)
- [x] Equality operators (==, !=)
- [x] Relational operators (<, >, <=, >=)
- [x] Bitwise operators (&, |, ^)
- [x] Additive operators (+, -)
- [x] Multiplicative operators (*, /, %)
- [x] Shift operators (<<, >>, >>>)
- [ ] Unary additive operators (+,-,++,--)
- [x] Arrow function (=>)
- [ ] Before unary 'not' (!) and '!!'
- [ ] After unary 'not' (!) and '!!'
Before left brace
- [x] Function left brace
- [x] 'if' left brace
- [x] 'else' left brace
- [x] 'for' left brace
- [x] 'while' left brace
- [x] 'do' left brace
- [x] 'switch' left brace
- [x] 'try' left brace
- [x] 'catch' left brace
- [x] 'finally' left brace
- [x] Class left brace
Before keywords
- [x] 'else' keyword
- [x] 'while' keyword
- [x] 'catch' keyword
- [x] 'finally' keyword
Within
- [ ] Index access brackets
- [ ] Grouping parentheses
- [ ] Function declaration parentheses
- [ ] Function call parentheses
- [ ] 'if' parentheses
- [ ] 'for' parentheses
- [ ] 'while' parentheses
- [ ] 'switch' parentheses
- [ ] 'catch' parentheses
- [ ] Object literal braces
- [ ] ES6 import/export braces
- [ ] Array brackets
- [ ] Interpolation expressions
In ternary operator (?:)
- [x] Before '?'
- [x] After '?'
- [x] Before ':'
- [x] After ':'
Other
- [ ] Before comma
- [x] After comma
- [ ] Before 'for' semicolon
- [ ] Before property name-value separator ':'
- [x] After property name-value separator ':'
- [ ] After '…' in rest/spread
- [ ] Before '*' in generator
- [x] After '*' in generator
In Flow
- [ ] Before type reference colon ':'
- [x] After type reference colon ':'
- [x] Object literal type braces
- [x] Union and intersection types` },
		{ name: 'Wrapping and Braces', split: 355, options: `
Hard wrap at: = Default: 120
Wrap on typing = Default: No {typing}
Visual guides = Default: None
Keep when reformatting
- [x] Line breaks
- [x] Comment at first column
- [ ] Simple blocks in one line
- [ ] Simple methods in one line
Comments
- [ ] Wrap at right margin
- [ ] Align multiline
Braces placement
- In class declaration = End of line {brace}
- In function declaration = End of line {brace}
- In function expression = End of line {brace}
- Other = End of line {brace}
Extends list = Do not wrap {wrap}
- [ ] Align when multiline
Extends keyword = Do not wrap {wrapKeyword}
Function declaration parameters = Do not wrap {wrap}
- [x] Align when multiline
- [ ] New line after '('
- [ ] Place ')' on new line
Function call arguments = Do not wrap {wrap}
- [ ] Align when multiline
- [ ] Take priority over call chain wrapping
- [ ] New line after '('
- [ ] Place ')' on new line
Chained method calls = Do not wrap {wrap}
- [ ] Align when multiline
- [x] '.' on new line
'if()' statement
- Force braces = Do not force {force}
- [ ] 'else' on new line
- [x] Special 'else if' treatment
'for()' statement = Do not wrap {wrap}
- [x] Align when multiline
- [ ] New line after '('
- [ ] Place ')' on new line
- Force braces = Do not force {force}
'while()' statement
- Force braces = Do not force {force}
'do ... while()' statement
- Force braces = Do not force {force}
- [ ] 'while' on new line
'switch()' statement
- [x] Indent 'case' branches
'try' statement
- [ ] 'catch' on new line
- [ ] 'finally' on new line
Binary expressions = Do not wrap {wrap}
- [ ] Align when multiline
- [ ] Operation sign on next line
- [ ] New line after '('
- [ ] Place ')' on new line
Assignment statement = Do not wrap {wrap}
- [ ] Assignment sign on next line
Ternary operator (?:) = Do not wrap {wrap}
- [ ] Align when multiline
- [ ] '?' and ':' signs on next line
Arrays = Do not wrap {wrap}
- [ ] Align when multiline
- [ ] New line after '['
- [ ] Place ']' on new line
Objects = Chop down if long {wrap}
- Align = Do not align {alignValues}
Variable declarations = Wrap if long {wrap}
- Align = Do not align {alignGroups}
ES6 import/export = Chop down if long {wrap}
- [ ] Align 'from' clauses
Function parameter decorators = Do not wrap {wrap}
Class decorators = Wrap always {wrap}
Class field decorators = Do not wrap {wrap}
Class method decorators = Do not wrap {wrap}` },
		{ name: 'Blank Lines', split: 229, height: 325, rows: () => [
			{ kind: 'heading', text: 'Keep maximum blank lines', top: 6, width: 207 },
			{ kind: 'field', text: 'In code:', nameLeft: 24, top: 32, at: 70, width: 72, nameDy: 8, value: '2' },
			{ kind: 'heading', text: 'Minimum blank lines', top: 95, width: 207 },
			{ kind: 'field', text: 'After imports:', nameLeft: 24, top: 121, at: 119, width: 72, nameDy: 8, value: '1' },
			{ kind: 'field', text: 'Around class:', nameLeft: 24, top: 161, at: 119, width: 72, nameDy: 8, value: '1' },
			{ kind: 'field', text: 'Around field:', nameLeft: 24, top: 201, at: 119, width: 72, nameDy: 8, value: '0' },
			{ kind: 'field', text: 'Around method:', nameLeft: 24, top: 241, at: 119, width: 72, nameDy: 8, value: '1' },
			{ kind: 'field', text: 'Around function:', nameLeft: 24, top: 281, at: 119, width: 72, nameDy: 8, value: '1' },
		] },
		{ name: 'Punctuation', split: 296, height: 200, rows: () => [
			{ kind: 'combo', text: '', aria: 'semicolon', top: 13, at: 0, width: 101, value: 'Use' },
			{ kind: 'combo', text: 'semicolon', nameLeft: 114, top: 13, at: 182, width: 92, value: 'in code generated by IDE' },
			{ kind: 'combo', text: 'Use', nameLeft: 3, top: 53, at: 35, width: 92, value: 'double' },
			{ kind: 'combo', text: 'quotes', nameLeft: 140, top: 53, at: 179, width: 95, value: 'in code generated by IDE' },
			{ kind: 'combo', text: 'Trailing comma:', nameLeft: 3, top: 93, at: 93, width: 155, value: 'Keep' },
		] },
		{ name: 'Code Generation', height: 354, rows: () => [
			{ kind: 'heading', text: 'Naming Conventions', top: 37, left: 1, width: 588 },
			{ kind: 'field', text: 'Field prefix:', nameLeft: 25, top: 63, at: 143, width: 298, nameDy: 8, value: '_' },
			{ kind: 'field', text: 'Property prefix:', nameLeft: 25, top: 103, at: 143, width: 298, nameDy: 8 },
			{ kind: 'combo', text: 'Filename convention:', nameLeft: 25, top: 143, at: 143, width: 298, value: 'Reuse case of current file' },
			{ kind: 'heading', text: 'Comments', top: 206, left: 1, width: 588 },
			{ kind: 'box', text: 'Line comment at first column', top: 229, left: 25, checked: false },
			{ kind: 'box', text: 'Add a space at line comment start', top: 259, left: 25, checked: true },
			{ kind: 'box', text: 'Block comment at first column', top: 289, left: 25, checked: true },
			{ kind: 'box', text: 'Add spaces around block comments', top: 319, left: 25, checked: false },
		] },
		{ name: 'Imports', height: 284, rows: () => [
			{ kind: 'box', text: 'Merge imports for members from the same module', top: 13, left: -3, checked: true },
			{ kind: 'box', text: 'Use paths relative to the project, resource or sources roots', top: 42, left: -3, checked: false },
			{ kind: 'box', text: 'Use directory import when index.js is available (node-style module resolution)', top: 71, left: -3, checked: true },
			{ kind: 'combo', text: 'Use file extension:', nameLeft: 1, top: 101, at: 156, width: 281, value: 'Auto' },
			{ kind: 'combo', text: 'Use path aliases:', nameLeft: 1, top: 141, at: 156, width: 281, value: 'Always' },
			{ kind: 'field', text: 'Do not import exactly from:', nameLeft: 1, top: 181, at: 156, width: 281, nameDy: 7, value: 'rxjs/Rx,node_modules/**,**/node_modules/**,@angular/material,@angular/material/typings/**', icons: ['screen-full'] },
			{ kind: 'box', text: 'Sort imported members', top: 220, left: -3, checked: true },
			{ kind: 'box', text: 'Sort imports by modules', top: 249, left: -3, checked: false },
		] },
		{ name: 'Arrangement', rules: [['field', 'static'], ['field'], ['constructor'], ['property', 'static'], ['property'], ['method', 'static'], ['method']], ruleWidths: [115, 88], grouping: [['Group property field with corresponding getter/setter', true], ['Group fields initialized with arrow functions with methods', true], ['Keep overridden methods together', false, 'keep order']] },
	] },
	{ path: 'JSON', languages: ['json', 'jsonc'], tabs: [
		{ name: 'Tabs and Indents', split: 222, height: 217, rows: () => [
			{ kind: 'box', text: 'Use tab character', top: 10, left: 0, checked: false },
			{ kind: 'box', text: 'Smart tabs', top: 39, left: 20, checked: false },
			{ kind: 'field', text: 'Tab size:', nameLeft: 0, top: 68, at: 135, width: 64, nameDy: 8, value: '4' },
			{ kind: 'field', text: 'Indent:', nameLeft: 0, top: 106, at: 135, width: 64, nameDy: 8, value: '2' },
			{ kind: 'field', text: 'Continuation indent:', nameLeft: 0, top: 144, at: 135, width: 64, nameDy: 8, value: '8' },
			{ kind: 'box', text: 'Keep indents on empty lines', top: 182, left: 0, checked: false },
		] },
		{ name: 'Spaces', split: 159, boxes: `
Within
- [ ] Braces
- [ ] Brackets
Other
- [ ] Before comma
- [x] After comma
- [ ] Before ':'
- [x] After ':'` },
		{ name: 'Blank Lines', split: 193, height: 200, rows: () => [
			{ kind: 'heading', text: 'Keep maximum blank lines', top: 6, width: 171 },
			{ kind: 'field', text: 'In code:', nameLeft: 24, top: 32, at: 70, width: 72, nameDy: 8, value: '0' },
		] },
		{ name: 'Wrapping and Braces', split: 363, options: `
Hard wrap at: = Default: 120
Wrap on typing = Default: No {typing}
Visual guides = Default: None
Keep when reformatting
- [x] Line breaks
- [ ] Trailing comma
[ ] Ensure right margin is not exceeded
Arrays = Wrap always {wrap}
Objects = Wrap always {wrap}
- Align = Do not align {alignOnValue}` },
	] },
	{ path: 'Markdown', languages: ['markdown'], tabs: [
		{ name: 'Wrapping and Braces', split: 355, options: `
Hard wrap at: = Default: 120
Wrap on typing = Default: No {typing}
[x] Wrap long text
[x] Wrap text inside block quotes
Visual guides = Default: None
When reformatting
- [x] Keep line breaks inside text blocks
- [x] Insert block quote arrows
- [x] Format tables
- Table style = Aligned {tableStyle}` },
		{ name: 'Tabs and Indents', split: 223, height: 246, rows: () => [
			{ kind: 'box', text: 'Use tab character', top: 10, left: 0, checked: false },
			{ kind: 'box', text: 'Smart tabs', top: 39, left: 20, checked: false },
			{ kind: 'field', text: 'Tab size:', nameLeft: 0, top: 68, at: 135, width: 65, nameDy: 8, value: '4' },
			{ kind: 'field', text: 'Indent:', nameLeft: 0, top: 106, at: 135, width: 65, nameDy: 8, value: '4' },
			{ kind: 'field', text: 'Continuation indent:', nameLeft: 0, top: 144, at: 135, width: 65, nameDy: 8, value: '8' },
			{ kind: 'box', text: 'Keep indents on empty lines', top: 182, left: 0, checked: false },
			{ kind: 'box', text: 'Use fixed indents for sublists', top: 211, left: 0, checked: true },
		] },
		{ name: 'Blank Lines', split: 262, height: 325, rows: () => [
			{ kind: 'heading', text: 'Keep maximum blank lines', top: 6, width: 240 },
			{ kind: 'field', text: 'Around header', nameLeft: 24, top: 32, at: 152, width: 72, nameDy: 8, value: '1' },
			{ kind: 'field', text: 'Around block elements', nameLeft: 24, top: 72, at: 152, width: 72, nameDy: 8, value: '1' },
			{ kind: 'field', text: 'Between paragraphs', nameLeft: 24, top: 112, at: 152, width: 72, nameDy: 8, value: '1' },
			{ kind: 'heading', text: 'Minimum blank lines', top: 175, width: 240 },
			{ kind: 'field', text: 'Around header', nameLeft: 24, top: 201, at: 152, width: 72, nameDy: 8, value: '1' },
			{ kind: 'field', text: 'Around block elements', nameLeft: 24, top: 241, at: 152, width: 72, nameDy: 8, value: '1' },
			{ kind: 'field', text: 'Between paragraphs', nameLeft: 24, top: 281, at: 152, width: 72, nameDy: 8, value: '1' },
		] },
		{ name: 'Spaces', split: 211, boxes: `
Force one space
- [x] Between words
- [x] After header symbol
- [x] After list marker
- [x] After blockquote marker` },
	] },
	{ path: 'Mermaid', languages: [], tabs: [
		{ name: 'Tabs and Indents', split: 222, height: 217, rows: () => [
			{ kind: 'box', text: 'Use tab character', top: 10, left: 0, checked: false },
			{ kind: 'box', text: 'Smart tabs', top: 39, left: 20, checked: false },
			{ kind: 'field', text: 'Tab size:', nameLeft: 0, top: 68, at: 135, width: 64, nameDy: 8, value: '4' },
			{ kind: 'field', text: 'Indent:', nameLeft: 0, top: 106, at: 135, width: 64, nameDy: 8, value: '4' },
			{ kind: 'field', text: 'Continuation indent:', nameLeft: 0, top: 144, at: 135, width: 64, nameDy: 8, value: '8' },
			{ kind: 'box', text: 'Keep indents on empty lines', top: 182, left: 0, checked: false },
		] },
		{ name: 'Blank Lines', split: 302, height: 405, rows: () => [
			{ kind: 'heading', text: 'Keep maximum blank lines', top: 6, width: 280 },
			{ kind: 'field', text: 'Around structured statements', nameLeft: 24, top: 32, at: 192, width: 72, nameDy: 8, value: '1' },
			{ kind: 'field', text: 'Between structured statements', nameLeft: 24, top: 72, at: 192, width: 72, nameDy: 8, value: '1' },
			{ kind: 'field', text: 'Between other statements', nameLeft: 24, top: 112, at: 192, width: 72, nameDy: 8, value: '0' },
			{ kind: 'field', text: 'Within structures', nameLeft: 24, top: 152, at: 192, width: 72, nameDy: 8, value: '0' },
			{ kind: 'heading', text: 'Minimum blank lines', top: 215, width: 280 },
			{ kind: 'field', text: 'Around structured statements', nameLeft: 24, top: 241, at: 192, width: 72, nameDy: 8, value: '0' },
			{ kind: 'field', text: 'Between structured statements', nameLeft: 24, top: 281, at: 192, width: 72, nameDy: 8, value: '0' },
			{ kind: 'field', text: 'Between other statements', nameLeft: 24, top: 321, at: 192, width: 72, nameDy: 8, value: '0' },
			{ kind: 'field', text: 'Within structures', nameLeft: 24, top: 361, at: 192, width: 72, nameDy: 8, value: '0' },
		] },
		{ name: 'Spaces', split: 353, boxes: `
Flowchart link text
- [x] Around link text inside arrow
- [ ] Within link text separators after arrow
- [ ] Before link text within separators after arrow
- [ ] After link text within separators after arrow
Punctuation
- [ ] Around equality
- [ ] Before comma
- [x] After comma
- [ ] Before colon
- [x] After colon
- [ ] Before semicolon
Force one space
- [x] Between words
Node shapes
- [ ] Within node shapes
- [ ] Between node identifier and node shape
Arrows
- [x] Around arrow
- [ ] Between line and relation types in class diagram
Annotation
- [ ] Within annotation braces
- [x] Between state identifier and annotation
Parentheses
- [x] Before open curly
- [ ] Before open round
- [x] Within curly
- [ ] Within round
- [ ] Within square
Other
- [ ] Around style separator
- [ ] Before generic` },
	] },
	{ path: 'Properties', mode: 'java', languages: ['properties'], tabs: [
		{ name: '', split: 384, options: `
[ ] Align properties in column
[ ] Insert space around key-value delimiter
Key-value delimiter = = {delimiter}
[ ] Keep blank lines` },
	] },
	{ path: 'Shell Script', mode: 'java', languages: ['shellscript'], tabs: [
		{ name: '', split: 270, height: 347, rows: () => [
			{ kind: 'box', text: 'Allow line breaks after binary operators', top: 10, left: 0, checked: false },
			{ kind: 'box', text: 'Indent case statements', top: 40, left: 0, checked: false },
			{ kind: 'box', text: 'Add space after redirect operators', top: 70, left: 0, checked: false },
			{ kind: 'box', text: 'Keep column alignment padding', top: 100, left: 0, checked: false },
			{ kind: 'box', text: 'Minify program to reduce its size', top: 130, left: 0, checked: false },
			{ kind: 'box', text: 'Use Unix line separators (\\n)', top: 160, left: 0, checked: true },
			{ kind: 'heading', text: 'Indent', top: 207, width: 238 },
			{ kind: 'box', text: 'Use tab character', top: 234, left: 0, checked: false },
			{ kind: 'field', text: 'Tab size:', nameLeft: 0, top: 264, at: 76, width: 162, nameDy: 8, value: '2' },
			{ kind: 'field', text: 'Indent:', nameLeft: 0, top: 303, at: 76, width: 162, nameDy: 8, value: '2' },
		], below: w => [
			{ kind: 'heading', text: 'Shfmt formatter', top: 3, width: w },
			{ kind: 'field', text: 'Path:', nameLeft: 0, top: 30, at: 57, width: w - 57, nameDy: 8, icons: ['folder'] },
			{ kind: 'note', text: 'No formatter at this path.', top: 74, left: 62, width: w - 62, icon: 'warning' },
		] },
	] },
	{ path: 'Style Sheets > CSS', mode: 'java', languages: ['css'], tabs: [
		{ name: 'Tabs and Indents', split: 222, height: 217, rows: () => [
			{ kind: 'box', text: 'Use tab character', top: 10, left: 0, checked: false },
			{ kind: 'box', text: 'Smart tabs', top: 39, left: 20, checked: false },
			{ kind: 'field', text: 'Tab size:', nameLeft: 0, top: 68, at: 135, width: 64, nameDy: 8, value: '4' },
			{ kind: 'field', text: 'Indent:', nameLeft: 0, top: 106, at: 135, width: 64, nameDy: 8, value: '4' },
			{ kind: 'field', text: 'Continuation indent:', nameLeft: 0, top: 144, at: 135, width: 64, nameDy: 8, value: '8' },
			{ kind: 'box', text: 'Keep indents on empty lines', top: 182, left: 0, checked: false },
		] },
		{ name: 'Blank Lines', split: 264, height: 205, rows: () => [
			{ kind: 'heading', text: 'Keep maximum blank lines', top: 6, width: 242 },
			{ kind: 'field', text: 'In code:', nameLeft: 24, top: 32, at: 70, width: 72, nameDy: 8, value: '2' },
			{ kind: 'heading', text: 'Minimum blank lines', top: 95, width: 242 },
			{ kind: 'field', text: 'Around top-level block:', nameLeft: 24, top: 121, at: 154, width: 72, nameDy: 8, value: '1' },
			{ kind: 'field', text: 'Around nested selector:', nameLeft: 24, top: 161, at: 154, width: 72, nameDy: 8, value: '1' },
		] },
		{ name: 'Other', split: 281, height: 572, rows: () => [
			{ kind: 'combo', text: 'Braces placement:', nameLeft: 1, top: 14, at: 101, width: 152, value: 'End of line' },
			{ kind: 'combo', text: 'Align values:', nameLeft: 1, top: 54, at: 101, width: 152, value: 'Do not align' },
			{ kind: 'combo', text: 'Quote marks:', nameLeft: 1, top: 94, at: 101, width: 152, value: 'Double' },
			{ kind: 'box', text: 'Enforce on format', top: 133, left: 100, checked: false },
			{ kind: 'box', text: 'Align closing brace with properties', top: 162, left: -3, checked: false },
			{ kind: 'box', text: 'Keep single-line blocks', top: 191, left: -3, checked: false },
			{ kind: 'heading', text: 'Spaces', top: 244, left: 1, width: 249 },
			{ kind: 'box', text: 'After colon', top: 269, left: 21, checked: true },
			{ kind: 'box', text: 'Before opening brace', top: 298, left: 21, checked: true },
			{ kind: 'heading', text: 'Comments', top: 351, left: 1, width: 249 },
			{ kind: 'box', text: 'Add spaces around block comments', top: 374, left: 25, checked: false },
			{ kind: 'heading', text: 'Hex Colors', top: 425, left: 1, width: 249 },
			{ kind: 'box', text: 'Convert hex colors to:', top: 450, left: 21, checked: false },
			{ kind: 'radio', text: 'Lower case', top: 479, left: 45, checked: true },
			{ kind: 'radio', text: 'Upper case', top: 479, left: 144, checked: false },
			{ kind: 'box', text: 'Convert hex colors format to:', top: 508, left: 21, checked: false },
			{ kind: 'radio', text: 'Long format', top: 537, left: 45, checked: true },
			{ kind: 'radio', text: 'Short format', top: 537, left: 152, checked: false },
		] },
		{ name: 'Arrangement', height: 200, rows: w => [
			{ kind: 'box', text: 'Sort CSS properties', top: 12, left: -4, checked: false },
			{ kind: 'radio', text: 'By name', top: 41, left: -4, checked: true },
			{ kind: 'field', text: '', aria: 'Custom order', top: 71, at: 114, width: 472, value: 'font, font-family, font-size, font-weight, font-style', icons: ['screen-full'] },
			{ kind: 'radio', text: 'Custom order:', top: 74, left: -4, checked: false },
			{ kind: 'comment', text: 'CSS properties without vendor prefixes, separated by commas', top: 108, left: 117, width: w - 117 },
		] },
	] },
	{ path: 'TOML', mode: 'java', languages: [], tabs: [
		{ name: 'Tabs and Indents', split: 222, height: 217, rows: () => [
			{ kind: 'box', text: 'Use tab character', top: 10, left: 0, checked: false },
			{ kind: 'box', text: 'Smart tabs', top: 39, left: 20, checked: false },
			{ kind: 'field', text: 'Tab size:', nameLeft: 0, top: 68, at: 135, width: 64, nameDy: 8, value: '4' },
			{ kind: 'field', text: 'Indent:', nameLeft: 0, top: 106, at: 135, width: 64, nameDy: 8, value: '4' },
			{ kind: 'field', text: 'Continuation indent:', nameLeft: 0, top: 144, at: 135, width: 64, nameDy: 8, value: '8' },
			{ kind: 'box', text: 'Keep indents on empty lines', top: 182, left: 0, checked: false },
		] },
	] },
	{ path: 'TypeScript', mode: 'java', languages: ['typescript', 'typescriptreact'], tabs: [
		{ name: 'Tabs and Indents', split: 252, height: 275, rows: () => [
			{ kind: 'box', text: 'Use tab character', top: 10, left: 0, checked: false },
			{ kind: 'box', text: 'Smart tabs', top: 39, left: 20, checked: false },
			{ kind: 'field', text: 'Tab size:', nameLeft: 0, top: 68, at: 150, width: 79, nameDy: 8, value: '4' },
			{ kind: 'field', text: 'Indent:', nameLeft: 0, top: 106, at: 150, width: 79, nameDy: 8, value: '4' },
			{ kind: 'field', text: 'Continuation indent:', nameLeft: 0, top: 144, at: 150, width: 79, nameDy: 8, value: '4' },
			{ kind: 'box', text: 'Keep indents on empty lines', top: 182, left: 0, checked: false },
			{ kind: 'box', text: 'Indent chained methods', top: 211, left: 0, checked: true },
			{ kind: 'box', text: 'Indent all chained calls in a group', top: 240, left: 0, checked: false },
		] },
		{ name: 'Spaces', split: 285, boxes: `
Before parentheses
- [ ] Function declaration parentheses
- [ ] Function call parentheses
- [x] 'if' parentheses
- [x] 'for' parentheses
- [x] 'while' parentheses
- [x] 'switch' parentheses
- [x] 'catch' parentheses
- [x] In function expression
- [x] In async arrow function
Around operators
- [x] Assignment operators (=, +=, ...)
- [x] Logical operators (&&, ||)
- [x] Equality operators (==, !=)
- [x] Relational operators (<, >, <=, >=)
- [x] Bitwise operators (&, |, ^)
- [x] Additive operators (+, -)
- [x] Multiplicative operators (*, /, %)
- [x] Shift operators (<<, >>, >>>)
- [ ] Unary additive operators (+,-,++,--)
- [x] Arrow function (=>)
- [ ] Before unary 'not' (!) and '!!'
- [ ] After unary 'not' (!) and '!!'
Before left brace
- [x] Function left brace
- [x] 'if' left brace
- [x] 'else' left brace
- [x] 'for' left brace
- [x] 'while' left brace
- [x] 'do' left brace
- [x] 'switch' left brace
- [x] 'try' left brace
- [x] 'catch' left brace
- [x] 'finally' left brace
- [x] class/interface/module left brace
Before keywords
- [x] 'else' keyword
- [x] 'while' keyword
- [x] 'catch' keyword
- [x] 'finally' keyword
Within
- [ ] Index access brackets
- [ ] Grouping parentheses
- [ ] Function declaration parentheses
- [ ] Function call parentheses
- [ ] 'if' parentheses
- [ ] 'for' parentheses
- [ ] 'while' parentheses
- [ ] 'switch' parentheses
- [ ] 'catch' parentheses
- [ ] Object literal braces
- [ ] ES6 import/export braces
- [ ] Array brackets
- [ ] Interpolation expressions
- [x] Object literal type braces
- [x] Union and intersection types
- [ ] Type assertions
In ternary operator (?:)
- [x] Before '?'
- [x] After '?'
- [x] Before ':'
- [x] After ':'
Other
- [ ] Before comma
- [x] After comma
- [ ] Before 'for' semicolon
- [ ] Before property name-value separator ':'
- [x] After property name-value separator ':'
- [ ] After '…' in rest/spread
- [ ] Before '*' in generator
- [x] After '*' in generator
- [ ] Before type reference colon ':'
- [x] After type reference colon ':'` },
		{ name: 'Wrapping and Braces', split: 355, options: `
Hard wrap at: = Default: 120
Wrap on typing = Default: No {typing}
Visual guides = Default: None
Keep when reformatting
- [x] Line breaks
- [x] Comment at first column
- [ ] Simple blocks in one line
- [ ] Simple methods in one line
Comments
- [ ] Wrap at right margin
- [ ] Align multiline
Braces placement
- In class declaration = End of line {brace}
- In function declaration = End of line {brace}
- In function expression = End of line {brace}
- Other = End of line {brace}
Extends list = Do not wrap {wrap}
- [ ] Align when multiline
Extends keyword = Do not wrap {wrapKeyword}
Function declaration parameters = Do not wrap {wrap}
- [x] Align when multiline
- [ ] New line after '('
- [ ] Place ')' on new line
Function call arguments = Do not wrap {wrap}
- [ ] Align when multiline
- [ ] Take priority over call chain wrapping
- [ ] New line after '('
- [ ] Place ')' on new line
Chained method calls = Do not wrap {wrap}
- [ ] Align when multiline
- [x] '.' on new line
'if()' statement
- Force braces = Do not force {force}
- [ ] 'else' on new line
- [x] Special 'else if' treatment
'for()' statement = Do not wrap {wrap}
- [x] Align when multiline
- [ ] New line after '('
- [ ] Place ')' on new line
- Force braces = Do not force {force}
'while()' statement
- Force braces = Do not force {force}
'do ... while()' statement
- Force braces = Do not force {force}
- [ ] 'while' on new line
'switch()' statement
- [x] Indent 'case' branches
'try' statement
- [ ] 'catch' on new line
- [ ] 'finally' on new line
Binary expressions = Do not wrap {wrap}
- [ ] Align when multiline
- [ ] Operation sign on next line
- [ ] New line after '('
- [ ] Place ')' on new line
Assignment statement = Do not wrap {wrap}
- [ ] Assignment sign on next line
Ternary operator (?:) = Do not wrap {wrap}
- [ ] Align when multiline
- [ ] '?' and ':' signs on next line
Arrays = Do not wrap {wrap}
- [ ] Align when multiline
- [ ] New line after '['
- [ ] Place ']' on new line
Enum constants = Chop down if long {wrap}
Objects = Chop down if long {wrap}
- Align = Do not align {alignValues}
Variable declarations = Wrap if long {wrap}
- Align = Do not align {alignGroups}
ES6 import/export = Chop down if long {wrap}
- [ ] Align 'from' clauses
Function parameter decorators = Do not wrap {wrap}
Class decorators = Wrap always {wrap}
Class field decorators = Do not wrap {wrap}
Class method decorators = Do not wrap {wrap}
Union and intersection types = Chop down if long {wrap}
- [ ] Align
Object types = Chop down if long {wrap}` },
		{ name: 'Blank Lines', split: 290, height: 405, rows: () => [
			{ kind: 'heading', text: 'Keep maximum blank lines', top: 6, width: 268 },
			{ kind: 'field', text: 'In code:', nameLeft: 24, top: 32, at: 70, width: 72, nameDy: 8, value: '2' },
			{ kind: 'heading', text: 'Minimum blank lines', top: 95, width: 268 },
			{ kind: 'field', text: 'After imports:', nameLeft: 24, top: 121, at: 180, width: 72, nameDy: 8, value: '1' },
			{ kind: 'field', text: 'Around class:', nameLeft: 24, top: 161, at: 180, width: 72, nameDy: 8, value: '1' },
			{ kind: 'field', text: 'Around field in interface:', nameLeft: 24, top: 201, at: 180, width: 72, nameDy: 8, value: '0' },
			{ kind: 'field', text: 'Around field:', nameLeft: 24, top: 241, at: 180, width: 72, nameDy: 8, value: '0' },
			{ kind: 'field', text: 'Around method in interface:', nameLeft: 24, top: 281, at: 180, width: 72, nameDy: 8, value: '1' },
			{ kind: 'field', text: 'Around method:', nameLeft: 24, top: 321, at: 180, width: 72, nameDy: 8, value: '1' },
			{ kind: 'field', text: 'Around function:', nameLeft: 24, top: 361, at: 180, width: 72, nameDy: 8, value: '1' },
		] },
		{ name: 'Punctuation', split: 296, height: 200, rows: () => [
			{ kind: 'combo', text: '', aria: 'semicolon', top: 13, at: 0, width: 101, value: 'Use' },
			{ kind: 'combo', text: 'semicolon', nameLeft: 114, top: 13, at: 182, width: 92, value: 'in code generated by IDE' },
			{ kind: 'combo', text: 'Use', nameLeft: 3, top: 53, at: 35, width: 92, value: 'double' },
			{ kind: 'combo', text: 'quotes', nameLeft: 140, top: 53, at: 179, width: 95, value: 'in code generated by IDE' },
			{ kind: 'combo', text: 'Trailing comma:', nameLeft: 3, top: 93, at: 93, width: 155, value: 'Keep' },
		] },
		{ name: 'Code Generation', height: 610, rows: w => [
			{ kind: 'box', text: 'Use \'public\' modifier', top: 13, left: -3, checked: false },
			{ kind: 'box', text: 'Prefer \'as\' type casts', top: 42, left: -3, checked: false },
			{ kind: 'heading', text: 'Types', top: 95, left: 1, width: w - 1 },
			{ kind: 'text', text: 'Prefer explicit types for:', top: 124, left: 25 },
			{ kind: 'box', text: 'Variables and fields', top: 145, left: 45, checked: false },
			{ kind: 'box', text: 'Function declaration returns', top: 174, left: 45, checked: false },
			{ kind: 'box', text: 'Function expression returns', top: 203, left: 45, checked: false },
			{ kind: 'heading', text: 'Naming Conventions', top: 256, left: 1, width: w - 1 },
			{ kind: 'field', text: 'Field prefix:', nameLeft: 25, top: 282, at: 143, width: 298, nameDy: 8, value: '_' },
			{ kind: 'field', text: 'Property prefix:', nameLeft: 25, top: 322, at: 143, width: 298, nameDy: 8 },
			{ kind: 'combo', text: 'Filename convention:', nameLeft: 25, top: 362, at: 143, width: 298, value: 'Reuse case of current file' },
			{ kind: 'heading', text: 'Comments', top: 425, left: 1, width: w - 1 },
			{ kind: 'box', text: 'Include types in JSDoc', top: 454, left: 25, checked: false },
			{ kind: 'box', text: 'Line comment at first column', top: 485, left: 25, checked: false },
			{ kind: 'box', text: 'Add a space at line comment start', top: 515, left: 25, checked: true },
			{ kind: 'box', text: 'Block comment at first column', top: 545, left: 25, checked: true },
			{ kind: 'box', text: 'Add spaces around block comments', top: 575, left: 25, checked: false },
		] },
		{ name: 'Imports', height: 324, rows: () => [
			{ kind: 'box', text: 'Merge imports for members from the same module', top: 13, left: -3, checked: true },
			{ kind: 'box', text: 'Use paths relative to tsconfig.json', top: 42, left: -3, checked: false },
			{ kind: 'box', text: 'Use directory import when index.js is available (node-style module resolution)', top: 71, left: -3, checked: true },
			{ kind: 'combo', text: 'Use file extension:', nameLeft: 1, top: 101, at: 213, width: 281, value: 'Auto' },
			{ kind: 'combo', text: 'Use type modifier in imports:', nameLeft: 1, top: 141, at: 213, width: 281, value: 'Auto' },
			{ kind: 'combo', text: 'Use path mappings from tsconfig.json:', nameLeft: 1, top: 181, at: 213, width: 281, value: 'Always' },
			{ kind: 'field', text: 'Do not import exactly from:', nameLeft: 1, top: 221, at: 213, width: 281, nameDy: 7, value: 'rxjs/Rx,node_modules/**,**/node_modules/**,@angular/material,@angular/material/typings/**', icons: ['screen-full'] },
			{ kind: 'box', text: 'Sort imported members', top: 260, left: -3, checked: true },
			{ kind: 'box', text: 'Sort imports by modules', top: 289, left: -3, checked: false },
		] },
		{ name: 'Arrangement', rules: [['field', 'public', 'static'], ['field', 'protected', 'static'], ['field', 'private', 'static'], ['field', 'public'], ['field', 'protected'], ['field', 'private'], ['constructor'], ['property', 'public', 'static'], ['property', 'protected', 'static'], ['property', 'private', 'static'], ['property', 'public'], ['property', 'protected'], ['property', 'private'], ['method', 'public', 'static'], ['method', 'protected', 'static'], ['method', 'private', 'static'], ['method', 'public'], ['method', 'protected'], ['method', 'private']], ruleWidths: [115, 105], grouping: [['Group property field with corresponding getter/setter', true], ['Group fields initialized with arrow functions with methods', true], ['Keep overridden methods together', false, 'keep order']] },
	] },
	{ path: 'XML', languages: ['xml'], tabs: [
		{ name: 'Tabs and Indents', split: 222, height: 217, rows: () => [
			{ kind: 'box', text: 'Use tab character', top: 10, left: 0, checked: false },
			{ kind: 'box', text: 'Smart tabs', top: 39, left: 20, checked: false },
			{ kind: 'field', text: 'Tab size:', nameLeft: 0, top: 68, at: 135, width: 64, nameDy: 8, value: '4' },
			{ kind: 'field', text: 'Indent:', nameLeft: 0, top: 106, at: 135, width: 64, nameDy: 8, value: '4' },
			{ kind: 'field', text: 'Continuation indent:', nameLeft: 0, top: 144, at: 135, width: 64, nameDy: 8, value: '8' },
			{ kind: 'box', text: 'Keep indents on empty lines', top: 182, left: 0, checked: false },
		] },
		{ name: 'Other', split: 362, height: 645, rows: w => [
			{ kind: 'field', text: 'Hard wrap at:', nameLeft: 10, top: 20, at: 98, width: 120, nameDy: 8, placeholder: 'Default: 120' },
			{ kind: 'text', text: 'columns', top: 28, left: 222 },
			{ kind: 'combo', text: 'Wrap on typing', nameLeft: 10, top: 59, at: 98, width: 120, value: 'Default: No' },
			{ kind: 'field', text: 'Visual guides:', nameLeft: 10, top: 98, at: 98, width: 120, nameDy: 8, placeholder: 'Default' },
			{ kind: 'text', text: 'columns', top: 106, left: 222 },
			{ kind: 'comment', text: 'One column (80) or several, separated by commas (80, 120)', top: 137, left: 98, width: w - 98 },
			{ kind: 'box', text: 'Keep line breaks', top: 167, left: 0, checked: true },
			{ kind: 'box', text: 'Keep line breaks in text', top: 197, left: 0, checked: true },
			{ kind: 'field', text: 'Keep blank lines:', nameLeft: 0, top: 227, at: 94, width: 50, nameDy: 8, value: '2' },
			{ kind: 'combo', text: 'Wrap attributes:', nameLeft: 0, top: 266, at: 94, width: 228, value: 'Wrap if long' },
			{ kind: 'box', text: 'Wrap text', top: 305, left: 0, checked: true },
			{ kind: 'box', text: 'Align attributes', top: 335, left: 0, checked: true },
			{ kind: 'box', text: 'Keep white spaces', top: 365, left: 0, checked: false },
			{ kind: 'heading', text: 'Spaces', top: 402, width: 322 },
			{ kind: 'box', text: 'Around "=" in attribute', top: 428, left: 20, checked: false },
			{ kind: 'box', text: 'After tag name', top: 458, left: 20, checked: false },
			{ kind: 'box', text: 'In empty tag', top: 488, left: 20, checked: false },
			{ kind: 'heading', text: 'CDATA', top: 535, width: 322 },
			{ kind: 'combo', text: 'Whitespace around:', nameLeft: 20, top: 561, at: 130, width: 192, value: 'Preserve' },
			{ kind: 'box', text: 'Keep whitespace inside', top: 600, left: 20, checked: false },
		] },
		{ name: 'Arrangement', rules: [['name: xmlns:.*']], ruleWidths: [113], height: 80, below: w => [{ kind: 'heading', text: 'Additional Settings', top: 7, width: w }, { kind: 'combo', text: 'Force rearrange:', nameLeft: 24, top: 33, at: 113, width: 379, value: 'Use the current mode (toggled in the Reformat Code dialog)' }] },
		{ name: 'Code Generation', height: 457, rows: () => [
			{ kind: 'heading', text: 'Comments', top: 10, left: -10, width: 603 },
			{ kind: 'box', text: 'Line comment at first column', top: 36, left: 20, checked: true },
			{ kind: 'box', text: 'Block comment at first column', top: 66, left: 20, checked: true },
			{ kind: 'box', text: 'Add spaces around block comments', top: 96, left: 20, checked: false },
		] },
	] },
	{ path: 'YAML', languages: ['yaml'], tabs: [
		{ name: 'Tabs and Indents', split: 222, height: 200, rows: () => [
			{ kind: 'field', text: 'Indent:', nameLeft: 0, top: 14, at: 98, width: 101, nameDy: 8, value: '2' },
			{ kind: 'box', text: 'Keep indents on empty lines', top: 52, left: 0, checked: false },
			{ kind: 'box', text: 'Indent sequence value', top: 81, left: 0, checked: true },
		] },
		{ name: 'Spaces', split: 146, boxes: `
Within
- [x] Code braces
- [x] Brackets
Other
- [ ] Before ':'` },
		{ name: 'Wrapping and Braces', split: 371, options: `
Visual guides = Default: None
Keep when reformatting
- [x] Line breaks
Align values in maps = Do not align {alignValues}
Sequence value
- [ ] Sequence on new line
- [ ] Block mapping on new line
- [x] Automatically insert hyphen on enter` },
		{ name: 'Code Generation', height: 457, rows: () => [
			{ kind: 'heading', text: 'Comments', top: 10, left: -10, width: 603 },
			{ kind: 'box', text: 'Line comment at first column', top: 36, left: 20, checked: true },
			{ kind: 'box', text: 'Add a space at line comment start', top: 66, left: 20, checked: false },
			{ kind: 'box', text: 'Enforce on reformat', top: 96, left: 40, checked: false },
		] },
	] },
];
// DataGrip's dialect pages: each takes over the General page's options until Inherit is cleared, so they stay on the Case tab, disabled.
// quotes: whether the dialect chooses its quotation character. end: what ends a statement in the preview. reads: the dialect
// that the preview is read in, where it isn't the name.
const sqlDialectPages: readonly { name: string; quotes?: boolean; end?: string; reads?: string }[] = [
	{ name: 'SQL:2016, Generic' }, { name: 'Apache Derby' }, { name: 'Db2' }, { name: 'H2', quotes: true }, { name: 'HSQLDB' },
	{ name: 'MS SQL Server, MS Azure', quotes: true, end: 'go', reads: 'Microsoft SQL Server' }, { name: 'MySQL, MariaDB', quotes: true, reads: 'MySQL' }, { name: 'Oracle', end: '/' },
	{ name: 'PostgreSQL, Greenplum, Redshift', reads: 'PostgreSQL' }, { name: 'SQLite' }, { name: 'Sybase ASE', quotes: true, end: 'go' },
];
export const languageStyleId = (path: string): string => `code-style:${path}`;
export const languageStyleCatalog = () => [
	...languageStylePages.map(page => ({ id: languageStyleId(page.path), path: ['Editor', 'Code Style', ...page.path.split(' > ')], ...page.mode ? { mode: page.mode } : {}, language: page.languages[0],
		text: page.tabs.map(tab => [tab.name, tab.options ?? '', tab.boxes ?? '', ...[...tab.rows?.(600) ?? [], ...tab.below?.(600) ?? []].map(row => 'text' in row ? row.text : '')].join(' ')).join(' '),
		settings: page.path === 'Java' ? [{ key: javaCodeStyleKey, label: 'Code style of Java' }] : Object.entries(styleSettings[page.path] ?? {}).map(([row, setting]) => ({ key: setting.key, label: row.split('|').at(-1)! }))
			.filter((item, at, all) => all.findIndex(other => other.key === item.key) === at) })),
	...sqlDialectPages.map(page => ({ id: languageStyleId(`SQL > ${page.name}`), path: ['Editor', 'Code Style', 'SQL', page.name], mode: 'database' as const, language: undefined, text: '', settings: [] as { key: string; label: string }[] })),
];

// A setting behind a row, found by the tab, the group the row stands in and its name. A box shows true; a choice shows the name the value
// has here (names), and the choices without a value are listed and cannot be picked. Rows of a form read and write their text.
export interface StyleSetting {
	key: string; names?: Readonly<Record<string, unknown>>; choices?: readonly string[]; unavailable?: readonly string[];
	read?: (value: unknown) => string; write?: (text: string, current: unknown) => unknown;
}
const scriptStyle = (section: 'javascript' | 'typescript'): Record<string, StyleSetting> => {
	const format = (name: string): StyleSetting => ({ key: `${section}.format.${name}` });
	const each = (tab: string, group: string, names: readonly string[], setting: StyleSetting) => Object.fromEntries(names.map(name => [`${tab}|${group}|${name}`, setting]));
	const keywords = ['if', 'for', 'while', 'switch', 'catch'].map(word => `'${word}' parentheses`);
	const braceNames = { 'End of line': false, 'Next line': true };
	const semicolons = format('semicolons');
	return {
		...each('Spaces', 'Before parentheses', ['Function declaration parentheses'], format('insertSpaceBeforeFunctionParenthesis')),
		...each('Spaces', 'Before parentheses', ['In function expression'], format('insertSpaceAfterFunctionKeywordForAnonymousFunctions')),
		...each('Spaces', 'Before parentheses', keywords, format('insertSpaceAfterKeywordsInControlFlowStatements')),
		...each('Spaces', 'Around operators', ['Assignment operators (=, +=, ...)', 'Logical operators (&&, ||)', 'Equality operators (==, !=)',
			'Relational operators (<, >, <=, >=)', 'Bitwise operators (&, |, ^)', 'Additive operators (+, -)', 'Multiplicative operators (*, /, %)',
			'Shift operators (<<, >>, >>>)'], format('insertSpaceBeforeAndAfterBinaryOperators')),
		...each('Spaces', 'Within', ['Index access brackets', 'Array brackets'], format('insertSpaceAfterOpeningAndBeforeClosingNonemptyBrackets')),
		...each('Spaces', 'Within', ['Grouping parentheses', 'Function declaration parentheses', 'Function call parentheses', ...keywords],
			format('insertSpaceAfterOpeningAndBeforeClosingNonemptyParenthesis')),
		...each('Spaces', 'Within', ['Object literal braces', 'ES6 import/export braces'], format('insertSpaceAfterOpeningAndBeforeClosingNonemptyBraces')),
		...each('Spaces', 'Within', ['Interpolation expressions'], format('insertSpaceAfterOpeningAndBeforeClosingTemplateStringBraces')),
		...each('Spaces', 'Other', ['After comma'], format('insertSpaceAfterCommaDelimiter')),
		...section === 'typescript' ? each('Spaces', 'Other', ['Type assertions'], format('insertSpaceAfterTypeAssertion')) : {},
		...each('Wrapping and Braces', 'Braces placement', ['In function declaration', 'In function expression'], { ...format('placeOpenBraceOnNewLineForFunctions'), names: braceNames }),
		...each('Wrapping and Braces', 'Braces placement', ['Other'], { ...format('placeOpenBraceOnNewLineForControlBlocks'), names: braceNames }),
		...each('Wrapping and Braces', '\'switch()\' statement', ['Indent \'case\' branches'], format('indentSwitchCase')),
		// Use or Don't use, then in new code or always: the formatter leaves semicolons alone, adds them or takes them out.
		'Punctuation||use semicolon': { ...semicolons, choices: ['Use', 'Don\'t use'], read: value => value === 'remove' ? 'Don\'t use' : 'Use',
			write: (text, current) => text === 'Don\'t use' ? 'remove' : current === 'remove' ? 'insert' : current },
		'Punctuation||semicolon': { ...semicolons, choices: ['in code generated by IDE', 'always'],
			read: value => value === 'insert' || value === 'remove' ? 'always' : 'in code generated by IDE',
			write: (text, current) => text !== 'always' ? 'ignore' : current === 'remove' ? 'remove' : 'insert' },
		'Punctuation||Use': { key: `${section}.preferences.quoteStyle`, choices: ['double', 'single'], read: value => value === 'single' ? 'single' : 'double', write: text => text },
	};
};
// Wrap attributes and Align attributes are one setting of the HTML formatter.
const attributeWraps: readonly (readonly [name: string, plain: string, aligned: string])[] = [['Do not wrap', 'preserve', 'preserve-aligned'],
	['Wrap if long', 'auto', 'aligned-multiple'], ['Chop down if long', '', ''], ['Wrap always', 'force', 'force-aligned']];
const attributeWrap = (value: unknown) => attributeWraps.find(([, plain, aligned]) => value && (value === plain || value === aligned)) ?? attributeWraps[1];
const attributesAligned = (value: unknown) => attributeWraps.some(([, , aligned]) => aligned && aligned === value);
const wholeNumber = (text: string, current: unknown) => /^\d{1,4}$/.test(text.trim()) ? Number(text) : current;
const javaCodeStyleKey = 'rocketbrain.java.codeStyle';
const styleSettings: Record<string, Record<string, StyleSetting>> = {
	'JavaScript': scriptStyle('javascript'), 'TypeScript': scriptStyle('typescript'),
	'HTML': {
		'Other||Hard wrap at:': { key: 'html.format.wrapLineLength', read: value => value === 120 || value === undefined ? '' : String(value),
			write: (text, current) => text.trim() ? wholeNumber(text, current) : 120 },
		'Other||Keep line breaks': { key: 'html.format.preserveNewLines' },
		'Other||Keep blank lines:': { key: 'html.format.maxPreserveNewLines', read: value => String(value ?? ''), write: wholeNumber },
		'Other||Wrap attributes:': { key: 'html.format.wrapAttributes', choices: attributeWraps.map(([name]) => name), unavailable: ['Chop down if long'],
			read: value => attributeWrap(value)[0], write: (text, current) => (attributeWraps.find(([name]) => name === text) ?? attributeWraps[1])[attributesAligned(current) ? 2 : 1] },
		'Other||Align attributes': { key: 'html.format.wrapAttributes', read: value => attributesAligned(value) ? 'on' : '', write: (text, current) => attributeWrap(current)[text ? 2 : 1] },
		'Other||Keep white spaces inside:': { key: 'html.format.contentUnformatted', read: value => typeof value === 'string' ? value : '', write: text => text.trim() },
	},
	'Style Sheets > CSS': {
		'Other||Braces placement:': { key: 'css.format.braceStyle', choices: ['End of line', 'Next line'], read: value => value === 'expand' ? 'Next line' : 'End of line',
			write: text => text === 'Next line' ? 'expand' : 'collapse' },
	},
};
export const languageStyleLanguages = languageStylePages.flatMap(page => page.languages);
export const languageStyleKeys = [javaCodeStyleKey, ...new Set(Object.values(styleSettings).flatMap(page => Object.values(page).map(setting => setting.key)))];
let javaRows: ReturnType<typeof javaStyleSettings> | undefined;
const javaSettings = () => javaRows ??= javaStyleSettings(languageStylePages.find(page => page.path === 'Java')!.tabs.map(({ name, rows, options, boxes }) => ({ name, rows: [
	...(rows?.(600) ?? []).flatMap((row): JavaStyleRow[] => row.kind === 'box' ? [{ group: '', label: row.text, box: row.checked }] : row.kind === 'field' || row.kind === 'combo' ? [{ group: '', label: row.text, value: row.value }] : []),
	...styleOptions(options ?? boxes ?? '').filter(option => option.box !== undefined || option.value !== undefined).map((option): JavaStyleRow => ({ ...option, group: option.parent })),
] })));
const settingsOf = (path: string): Record<string, StyleSetting> => path === 'Java' ? javaSettings() : styleSettings[path] ?? {};

// The preview of a script: the code the formatter would leave with the settings above.
const scriptLines = (types: boolean) => (value: (key: string) => unknown): string[] => {
	const section = types ? 'typescript' : 'javascript';
	const is = (name: string, plain = true) => { const set = value(`${section}.format.${name}`); return set === undefined ? plain : set === true; };
	const gap = (name: string, plain = true) => is(name, plain) ? ' ' : '';
	const f = gap('insertSpaceBeforeFunctionParenthesis', false), a = gap('insertSpaceAfterFunctionKeywordForAnonymousFunctions');
	const k = gap('insertSpaceAfterKeywordsInControlFlowStatements'), o = gap('insertSpaceBeforeAndAfterBinaryOperators');
	const b = gap('insertSpaceAfterOpeningAndBeforeClosingNonemptyBrackets', false), p = gap('insertSpaceAfterOpeningAndBeforeClosingNonemptyParenthesis', false);
	const r = gap('insertSpaceAfterOpeningAndBeforeClosingNonemptyBraces', false), t = gap('insertSpaceAfterOpeningAndBeforeClosingTemplateStringBraces', false);
	const c = gap('insertSpaceAfterCommaDelimiter'), cases = is('indentSwitchCase') ? '\t' : '';
	const onFunction = is('placeOpenBraceOnNewLineForFunctions', false), onBlock = is('placeOpenBraceOnNewLineForControlBlocks', false);
	const q = value(`${section}.preferences.quoteStyle`) === 'single' ? '\'' : '"', s = value(`${section}.format.semicolons`) === 'remove' ? '' : ';';
	const brace = (line: string, next: boolean) => next ? [line, `${/^\t*/.exec(line)![0]}{`] : [`${line} {`];
	const typed = (name: string, type: string) => types ? `${name}: ${type}` : name;
	return [
		`import {${r}readFile${r}} from ${q}node:fs/promises${q}${s}`, '',
		...types ? ['interface Shelf {', `\tname: string${s}`, `\tsizes: number[]${s}`, '}', ''] : [],
		...brace(`function widest${f}(${p}${typed('sizes', 'number[]')},${c}${typed('limit', 'number')}${p})`, onFunction),
		`\tlet best${o}=${o}sizes[${b}0${b}]${s}`,
		...brace(`\tfor${k}(${p}const size of sizes${p})`, onBlock),
		...brace(`\t\tif${k}(${p}size${o}>${o}best${o}&&${o}size${o}<=${o}limit${p})`, onBlock), `\t\t\tbest${o}=${o}size${o}*${o}2${o}-${o}1${s}`, '\t\t}', '\t}',
		`\treturn best${s}`, '}', '',
		`const ${typed('shelf', 'Shelf')}${o}=${o}{${r}name: ${q}top${q},${c}sizes: [${b}4,${c}8,${c}15${b}]${r}}${s}`,
		...brace(`const label${o}=${o}function${a}(${p}${typed('item', 'Shelf')}${p})`, onFunction),
		...brace(`\tswitch${k}(${p}item.name${p})`, onBlock), `${cases}\tcase ${q}top${q}:`,
		`${cases}\t\treturn \`\${${t}item.name${t}} of \${${t}item.sizes.length${t}}\`${s}`, `${cases}\tdefault:`, `${cases}\t\treturn item.name${s}`, '\t}', `}${s}`, '',
		`console.log(${p}label(${p}shelf${p}),${c}widest(${p}shelf.sizes,${c}10${p})${p})${s}`,
	];
};
const sheetLines = (value: (key: string) => unknown): string[] => {
	const open = (line: string) => value('css.format.braceStyle') === 'expand' ? [line, `${/^\t*/.exec(line)![0]}{`] : [`${line} {`];
	return ['@import "colors.css";', '', ...open('.shelf'), '\tbackground: #2b2d30;', '\tcolor: #dfe1e5;', '\tmargin: 4px 8px;', '}', '', ...open('.shelf > .book:hover'),
		'\ttext-decoration: underline;', '}', '', '/* Narrow windows */', ...open('@media (max-width: 600px)'), ...open('\t.shelf'), '\t\tmargin: 0;', '\t}', '}'];
};
// The other previews: a tab at the start of a line is one Indent.
const styleSamples: Record<string, readonly string[] | ((value: (key: string) => unknown) => string[])> = {
	'Kotlin': ['package shelves', '', 'import kotlin.math.max', '', 'class Shelf<T : Book>(private val limit: Int) {', '\tprivate val books = mutableListOf<T>()', '',
		'\t/** Adds a book unless the shelf is full. */', '\tfun add(book: T, copies: Int = 1): Boolean {', '\t\tif (books.size + copies > limit) return false', '\t\trepeat(copies) { books += book }',
		'\t\treturn true', '\t}', '', '\tfun widest(sizes: List<Int>) = sizes.fold(0) { best, size -> max(best, size) }', '', '\tfun describe() = when (books.size) {', '\t\t0 -> "empty"',
		'\t\tin 1..10 -> "some books"', '\t\telse -> "full"', '\t}', '}'],
	'EditorConfig': ['root = true', '', '[*]', 'charset = utf-8', 'insert_final_newline = true', '', '[*.{java,kt}]', 'indent_style = space', 'indent_size = 4'],
	'Gradle Declarative Configuration': ['javaLibrary {', '\tjavaVersion = 21', '\tdependencies {', '\t\timplementation("shelves:core:1.2")', '\t}', '}'],
	'Groovy': ['package shelves', '', 'class Shelf {', '\tString name', '\tList<Integer> sizes = [3, 5, 8]', '', '\tdef widest(int limit) {', '\t\tsizes.findAll { it <= limit }.max()', '\t}', '}', '',
		'def shelf = new Shelf(name: \'top\')', 'if (shelf.widest(6) > 4) {', '\tprintln "${shelf.name} is wide"', '}'],
	'HTML': ['<!DOCTYPE html>', '<html lang="en">', '<head>', '\t<title>Shelf list</title>', '\t<link rel="stylesheet" href="shelves.css">', '</head>', '<body>', '<!-- One row for each shelf -->', '<table>',
		'\t<tr>', '\t\t<td>Top</td>', '\t\t<td align="right">15</td>', '\t</tr>', '</table>', '<form action="/shelves" method="post">', '\t<input type="text" name="shelf" required>',
		'\t<button type="submit">Add</button>', '</form>', '</body>', '</html>'],
	'HTTP Request': ['# List the shelves of one room', 'GET https://localhost:8080/rooms/2/shelves', '\t?order=name', '\t&limit=20', 'Accept: application/json', '', '###',
		'POST https://localhost:8080/shelves', 'Content-Type: application/x-www-form-urlencoded', '', 'name = top &', 'limit = 40'],
	'JavaScript': scriptLines(false), 'TypeScript': scriptLines(true),
	'JSON': ['{', '\t"room": "Reading room",', '\t"open": true,', '\t"shelves": [', '\t\t{', '\t\t\t"name": "top",', '\t\t\t"sizes": [', '\t\t\t\t4,', '\t\t\t\t8,', '\t\t\t\t15', '\t\t\t]', '\t\t},',
		'\t\t{', '\t\t\t"name": "bottom",', '\t\t\t"sizes": null', '\t\t}', '\t]', '}'],
	'Markdown': ['# Shelves', '', 'Every room has its own shelves.', 'The top one is for small books.', '', '## What goes where', '', '* Top shelf', '\t* Poems', '\t* Short stories', '* Bottom shelf',
		'\t* Atlases', '', '> Heavy books stay low.', '', '| Shelf | Books |', '|-------|-------|', '| Top   | 40    |'],
	'Mermaid': ['flowchart LR', '\tdesk[Desk] --> cart{Cart full?}', '\tcart -->|yes| shelf[Shelf]', '\tcart -->|no| desk', '\tsubgraph room', '\t\tshelf --> reader((Reader))', '\tend'],
	'Properties': ['# Shelves of the reading room', 'room.name=Reading room', 'room.shelves=12', 'shelf.limit=40', 'open=true'],
	'Shell Script': ['#!/usr/bin/env sh', '', 'count_books() {', '\tif [ -d "$1" ]; then', '\t\tls "$1" | wc -l', '\telse', '\t\techo "No shelf: $1" >&2', '\t\treturn 1', '\tfi', '}', '',
		'for shelf in top middle bottom; do', '\tcount_books "$shelf"', 'done'],
	'Style Sheets > CSS': sheetLines,
	'TOML': ['title = "Shelves"', '', '[room]', 'name = "Reading room"', 'shelves = [', '\t"top",', '\t"bottom"', ']'],
	'XML': ['<?xml version="1.0" encoding="UTF-8"?>', '<!-- The shelves of one room -->', '<room name="Reading room" open="true">', '\t<shelf id="top" limit="40">', '\t\t<book lang="en">Small poems</book>',
		'\t\t<book lang="ko">Short stories</book>', '\t</shelf>', '\t<shelf id="bottom" limit="20"/>', '\t<note><![CDATA[Heavy books < 5 kg]]></note>', '</room>'],
	'YAML': ['# The shelves of one room', 'room: Reading room', 'open: true', 'shelves:', '\t- name: top', '\t  limit: 40', '\t- name: bottom', '\t  limit: 20', 'sizes: { small: 3, large: 8 }'],
};
const quotedText = '"(?:[^"\\\\]|\\\\.)*"|\'(?:[^\'\\\\]|\\\\.)*\'|`[^`]*`', numberText = '(?<![\\w.#])\\d[\\w.]*';
const plainCode = (words: string, comment = '//.*|/\\*.*|^\\s*\\*(?: .*|/)?$') =>
	new RegExp(`(?<comment>${comment})|(?<string>${quotedText})|(?<number>${numberText})|(?<word>(?<![\\w.-])(?:${words})(?![\\w-]))|(?<note>@\\w[\\w.]*)`, 'g');
const keyedText = (key: string, comment: string) => new RegExp(`(?<comment>${comment})|(?<word>${key})|(?<string>${quotedText})|(?<number>${numberText})|(?<note>^\\[.*\\]$)`, 'g');
const markupText = /(?<comment><!--.*?-->|<!\[CDATA\[.*?\]\]>)|(?<word><[!?/]?[\w:-]+|\??\/?>)|(?<string>"[^"]*")|(?<note>[\w:-]+(?==))/g;
const scriptWords = 'import|from|export|const|let|var|function|return|for|of|in|if|else|switch|case|default|interface|class|new|string|number|true|false|null';
const styleSyntax: Record<string, RegExp> = {
	'Java': plainCode('package|import|public|private|final|class|extends|return|int|throws|throw|new|if|else|for'),
	'Kotlin': plainCode('package|import|class|private|val|var|fun|if|else|return|when|in|true|false'),
	'Groovy': plainCode('package|class|def|int|new|if'), 'Gradle Declarative Configuration': plainCode('javaLibrary|dependencies'),
	'JavaScript': plainCode(scriptWords), 'TypeScript': plainCode(scriptWords),
	'EditorConfig': keyedText('^[\\w.]+(?= ?=)', '^#.*'), 'Properties': keyedText('^[\\w.]+(?=\\s*=)', '^#.*'), 'TOML': keyedText('^\\w+(?= ?=)', '#.*'),
	'YAML': keyedText('(?<=^[\\s-]*|[{,] )\\w+(?=:)', '#.*'),
	'JSON': /(?<word>"[^"]*"(?=:)|\b(?:true|false|null)\b)|(?<string>"[^"]*")|(?<number>\b\d+)/g, 'HTML': markupText, 'XML': markupText,
	'HTTP Request': /(?<comment>^#.*)|(?<word>^(?:GET|POST|PUT|DELETE)\b)|(?<note>^[\w-]+(?=: ))|(?<string>(?<== )\w+)/g,
	'Markdown': /(?<word>^#+ .*|^\s*[*>|](?= )|^\|[-|]+$)/g, 'Mermaid': plainCode('flowchart|LR|subgraph|end', '%%.*'),
	'Shell Script': plainCode('if|then|else|fi|for|in|do|done|return|echo', '#.*'),
	'Style Sheets > CSS': /(?<comment>\/\*.*)|(?<string>"[^"]*")|(?<note>@[\w-]+)|(?<number>#[0-9a-f]{3,8}\b|\b\d+\w*)|(?<word>^\s*[\w-]+(?=:))/g,
};

interface StyleOption { id: string; parent: string; parentId: string; level: number; label: string; box?: boolean; value?: string; choices?: readonly string[]; children: boolean }
export function styleOptions(text: string): StyleOption[] {
	const out: StyleOption[] = [];
	for (const line of text.trim().split('\n')) {
		const level = /^(?:- )*/.exec(line)![0].length / 2, box = /^\[(x| )\] /.exec(line.slice(level * 2));
		const rest = line.slice(level * 2 + (box ? 4 : 0)), at = box ? -1 : rest.indexOf(' = '), list = at < 0 ? undefined : / \{(\w+)\}$/.exec(rest);
		const label = at < 0 ? rest : rest.slice(0, at), above = out.findLast(option => option.level < level);
		if (above) above.children = true;
		out.push({ id: `${above ? `${above.id}/` : ''}${label}`, parent: above?.label ?? '', parentId: above?.id ?? '', level, label, children: false, ...box ? { box: box[1] === 'x' } : {},
			...at < 0 ? {} : { value: rest.slice(at + 3, list ? rest.length - list[0].length : undefined) }, ...list ? { choices: styleChoices[list[1]] ?? [] } : {} });
	}
	return out;
}

interface LanguageStyleContext extends SqlPreviewContext {
	content: HTMLElement; java: boolean;
	value(key: string): unknown; stage(key: string, value: unknown): void;
	available(key: string): boolean;
	// The same for an editor setting of one language of the page.
	stageLanguage(page: string, language: string, key: string, value: unknown): void;
	openPage(path: string): void;
	detectIndentation(): boolean; disableDetection(): void; schemeModified(): boolean;
}
interface StyleState { tab: string; folded: Set<string>; selected: Map<string, string> }
interface StyleEntry { id: string; group: string; folds: boolean; element: HTMLElement; control?: HTMLElement }

export function createLanguageStylePages(host: any, given: LanguageStyleContext) {
	const ctx = withJavaStyle(given, javaSettings()), javaParts = createJavaStyleParts(host, ctx);
	const element = <K extends keyof HTMLElementTagNameMap>(tag: K, className: string): HTMLElementTagNameMap[K] => host.element(tag, className);
	const said = (tag: 'span' | 'div', className: string, text: string) => { const item = element(tag, className); item.textContent = text; return item; };
	const fixedBox = (label: string, checked: boolean, className: string) => {
		const box = element('input', className); box.type = 'checkbox'; box.checked = checked; box.disabled = true; box.setAttribute('aria-label', label);
		return box;
	};
	const preview = (className = '') => {
		const pane = element('div', `rb-sql-preview${className}`); pane.setAttribute('aria-label', 'Preview'); pane.setAttribute('role', 'document');
		return pane;
	};
	// Each page keeps its tab, its closed groups and its chosen row while Settings is open.
	const states = new Map<string, StyleState>();
	const controls = new Map<string, HTMLElement>();
	let focusTab = false;

	const tabsOf = (page: StylePage) => page.tabs.filter(tab => !tab.mode || tab.mode === (ctx.java ? 'java' : 'database'));
	const stateOf = (page: StylePage) => {
		let state = states.get(page.path);
		if (!state) states.set(page.path, state = { tab: tabsOf(page)[0].name, folded: new Set(), selected: new Map() });
		return state;
	};
	// Draws the page with this id; a setting to show picks the tab it stands on.
	const open = (id: string, settingKey?: string): boolean => {
		const dialect = sqlDialectPages.find(page => id === languageStyleId(`SQL > ${page.name}`));
		if (dialect) { renderDialect(dialect); return true; }
		const page = languageStylePages.find(item => id === languageStyleId(item.path));
		if (!page) return false;
		const row = Object.entries(settingsOf(page.path)).find(([, setting]) => setting.key === settingKey)?.[0];
		if (row) stateOf(page).tab = row.split('|')[0];
		render(page);
		return true;
	};

	const frame = (title: string, setFrom: boolean) => {
		const content = ctx.content; content.replaceChildren(); controls.clear();
		const heading = element('h3', 'rb-settings-heading'); heading.textContent = `Editor › Code Style › ${title}`;
		const root = element('div', 'rb-sql-code-style rb-style-page');
		const header = codeStyleHeader(host, ctx);
		root.append(header.schemeRow);
		if (setFrom) {
			const link = element('button', 'rb-sql-set-from rb-settings-link'); link.type = 'button'; link.disabled = true; link.textContent = 'Set from…';
			root.append(link);
		}
		if (header.warning) root.append(header.warning);
		content.append(heading, root);
		return { root, header };
	};

	const render = (page: StylePage) => {
		const state = stateOf(page), tabs = tabsOf(page), tab = tabs.find(item => item.name === state.tab) ?? tabs[0];
		const { root, header } = frame(page.path.replaceAll(' > ', ' › '), Boolean(tab.name));
		const language = page.languages[0], settings = Object.fromEntries(Object.entries(settingsOf(page.path)).filter(([, setting]) => ctx.available(setting.key)));
		const tabSize = () => Number(language ? ctx.languageValue(language, 'editor.tabSize') : undefined) || 4;
		// Indent follows Tab size until it has a value of its own.
		const indentSize = () => { const own = language ? ctx.languageValue(language, 'editor.indentSize') : undefined; return typeof own === 'number' ? own : tabSize(); };
		const spaces = () => !language || ctx.languageValue(language, 'editor.insertSpaces') !== false;
		const value = (key: string): unknown => key === 'editor.indentSize' ? indentSize() : key === 'editor.tabSize' ? tabSize() : key === 'editor.insertSpaces' ? spaces() : ctx.value(key);
		const synced: (() => void)[] = [];
		const stage = (key: string, next: unknown) => {
			if (!key.startsWith('editor.')) ctx.stage(key, next);
			else {
				const indent = indentSize();
				for (const item of page.languages) {
					ctx.stageLanguage(languageStyleId(page.path), item, key, next);
					// A new Tab size leaves Indent as it was.
					if (key === 'editor.tabSize') ctx.stageLanguage(languageStyleId(page.path), item, 'editor.indentSize', indent);
				}
			}
			for (const sync of synced) sync();
			header.refresh();
		};
		const body = element('div', ['rb-sql-tab-body', tab.name ? '' : 'rb-style-single'].filter(Boolean).join(' '));
		if (tab.name) {
			const strip = codeStyleTabStrip(host, { names: tabs.map(item => item.name), selected: tab.name, label: page.path,
				select: name => { state.tab = name; focusTab = true; render(page); } });
			root.append(strip.element, body);
			body.setAttribute('role', 'tabpanel'); body.setAttribute('aria-label', tab.name);
			strip.settle();
			if (focusTab) { focusTab = false; strip.current.focus(); }
		} else root.append(body);

		// The room a form without a preview has for its rows.
		const width = (body.clientWidth || 603) - 26;
		// The rows of a form with the settings behind them.
		const bind = (row: MiscRow): MiscRow => {
			if (row.kind === 'table' && page.path === 'Java' && ctx.available(javaCodeStyleKey)) return javaParts.importTable(row, stage) ?? row;
			if (row.kind !== 'box' && row.kind !== 'field' && row.kind !== 'combo') return row;
			if (language && row.kind === 'box' && row.text === 'Use tab character') return { ...row, setting: { key: 'editor.insertSpaces', invert: true } };
			if (language && row.kind === 'field' && (row.text === 'Tab size:' || row.text === 'Indent:')) return { ...row, setting: { key: row.text === 'Indent:' ? 'editor.indentSize' : 'editor.tabSize',
				read: size => String(size), write: (text, current) => /^\d{1,2}$/.test(text.trim()) && Number(text) > 0 ? Number(text) : current } };
			const found = settings[`${tab.name}||${row.text || `use ${row.aria}`}`];
			if (!found) return row;
			const { key, read, write } = found;
			if (row.kind === 'box') return { ...row, setting: read && write ? { key, test: now => read(now) === 'on', change: (now, checked) => write(checked ? 'on' : '', now) } : { key } };
			if (!read || !write) return row;
			if (row.kind === 'field') return { ...row, setting: { key, read, write } };
			return { ...row, setting: { key, choices: [...found.choices ?? []], unavailable: [...found.unavailable ?? []], read, write: (choice: string) => write(choice, ctx.value(key)) } };
		};
		// The form is on the page before its rows are drawn: names too long for their place are fitted to it.
		const form = (parent: HTMLElement, rows: MiscRow[], height: number, className: string) => {
			const holder = element('div', `rb-style-form ${className}`); parent.append(holder);
			const drawn = createDatabaseMiscPage(host, { content: holder, title: '', rows: rows.map(bind), className: 'rb-style-rows', height, value, stage });
			const draw = () => { drawn.render(); for (const [key, control] of drawn.controls) controls.set(key, control); };
			draw();
			// Two choices can stand for one setting (Punctuation, Wrap attributes with Align attributes), so a choice draws the form again.
			if (rows.some(row => 'text' in row && settings[`${tab.name}||${row.text}`])) synced.push(() => {
				const held = holder.ownerDocument?.activeElement as HTMLInputElement | null | undefined;
				if (held?.type === 'text' && holder.contains(held)) return;
				const name = held && holder.contains(held) ? held.getAttribute('aria-label') : undefined, top = holder.scrollTop;
				draw(); holder.scrollTop = top;
				if (name) [...holder.querySelectorAll<HTMLElement>('input, select')].find(item => item.getAttribute('aria-label') === name)?.focus();
			});
			return holder;
		};
		if (tab.rules) {
			const rules = arrangement(tab, language === 'java'); body.append(rules);
			if (tab.below) { body.classList.add('rb-style-stacked'); form(body, tab.below(width), tab.height ?? 80, 'rb-style-below'); }
			return;
		}
		const upper = tab.below ? element('div', 'rb-style-upper') : body;
		if (tab.below) { body.classList.add('rb-style-stacked'); body.append(upper); form(body, tab.below(width), 110, 'rb-style-below'); }
		const text = tab.options ?? tab.boxes;
		if (text !== undefined) {
			const side = element('div', 'rb-style-side'); side.style.flexBasis = `${tab.split ?? 300}px`;
			side.append(optionList(page, tab, text, state, settings, value, stage, synced));
			if (tab.rows) {
				const lower = element('div', 'rb-style-upper'); body.classList.add('rb-style-stacked');
				form(body, tab.rows(width), tab.above ?? 26, 'rb-style-above'); body.append(lower); lower.append(side);
				if (tab.split) lower.append(codePreview());
				return;
			}
			upper.append(side);
		} else if (tab.rows) {
			const rows = form(upper, tab.rows(width), tab.height ?? 200, tab.split ? 'rb-style-side' : 'rb-style-wide');
			if (tab.split) rows.style.flexBasis = `${tab.split}px`;
		}
		if (tab.split) upper.append(codePreview());

		function codePreview() {
			const pane = preview(' rb-style-preview');
			const { [page.path]: sample = [] } = styleSamples, fill = page.path === 'Java' ? () => javaParts.fillPreview(tab.name, { tabSize: tabSize(), indentSize: indentSize(), spaces: spaces() },
				(lines, { indentSize, tabSize, spaces }) => fillPreview(pane, page.path, lines, indentSize, tabSize, spaces))
				: () => fillPreview(pane, page.path, typeof sample === 'function' ? sample(value) : sample, indentSize(), tabSize(), spaces());
			fill(); synced.push(fill);
			return pane;
		}
	};

	const fillPreview = (pane: HTMLElement, path: string, lines: readonly string[], indent: number, tabSize: number, spaces: boolean) => {
		const syntax = styleSyntax[path];
		pane.replaceChildren(...lines.map((line, at) => {
			const row = element('div', 'rb-sql-preview-line'); row.setAttribute('data-line', String(at + 1));
			const levels = /^\t*/.exec(line)![0].length, columns = levels * indent, code = line.slice(levels);
			const put = (text: string, name: string) => { if (text) row.append(said('span', name, text)); };
			// Spaces show as dots, as in the originals' previews, and a tab character as an arrow as wide as a tab.
			const write = (text: string, name = '') => { for (const piece of text.split(/( +)/)) put(piece.startsWith(' ') ? '·'.repeat(piece.length) : piece, piece.startsWith(' ') ? 'rb-sql-preview-space' : name); };
			if (!spaces) put(`→${' '.repeat(Math.max(0, tabSize - 1))}`.repeat(Math.floor(columns / tabSize)), 'rb-sql-preview-space');
			put('·'.repeat(spaces ? columns : columns % tabSize), 'rb-sql-preview-space');
			let from = 0;
			for (const match of syntax ? code.matchAll(syntax) : []) {
				const kind = Object.entries(match.groups ?? {}).find(([, text]) => text !== undefined)?.[0];
				write(code.slice(from, match.index)); write(match[0], `rb-style-${kind}`); from = match.index + match[0].length;
			}
			write(code.slice(from));
			if (!line) row.textContent = ' ';
			return row;
		}));
	};

	const optionList = (page: StylePage, tab: StyleTab, text: string, state: StyleState, settings: Record<string, StyleSetting>, value: (key: string) => unknown,
		stage: (key: string, value: unknown) => void, synced: (() => void)[]) => {
		const options = styleOptions(text), boxes = tab.boxes !== undefined;
		const list = element('div', ['rb-sql-options rb-style-options', boxes ? 'rb-style-boxes' : '', options.some(option => option.children) ? '' : 'rb-style-flat'].filter(Boolean).join(' '));
		list.setAttribute('role', 'treegrid'); list.setAttribute('aria-label', `${tab.name || page.path} options`);
		let entries: StyleEntry[] = [], shown: (() => void)[] = [];
		synced.push(() => { for (const show of shown) show(); });
		const keyOf = (id: string) => `${tab.name}/${id}`;
		const mark = (entry: StyleEntry, chosen: boolean) => {
			entry.element.classList.toggle('rb-sql-option-selected', chosen); entry.element.setAttribute('aria-selected', String(chosen)); entry.element.tabIndex = chosen ? 0 : -1;
		};
		const choose = (id: string, focus = true) => {
			state.selected.set(tab.name, id);
			for (const entry of entries) { mark(entry, entry.id === id); if (entry.id === id && focus) entry.element.focus(); }
		};
		const draw = (focus = false) => {
			const top = list.scrollTop; list.replaceChildren(); entries = []; shown = [];
			let closed = Infinity;
			for (const option of options) {
				if (option.level > closed) continue;
				const id = keyOf(option.id), shut = option.children && state.folded.has(id); closed = shut ? option.level : Infinity;
				const found = settings[`${tab.name}|${option.parent}|${option.label}`], plain = option.box === undefined && option.value === undefined;
				const row = element('div', ['rb-sql-option-row rb-style-option', option.level ? '' : 'rb-style-top', found || plain ? '' : 'rb-sql-option-fixed'].filter(Boolean).join(' '));
				row.setAttribute('role', 'row'); row.setAttribute('aria-level', String(option.level + 1)); row.style.setProperty?.('--rb-level', String(option.level));
				const name = element('span', 'rb-sql-option-name');
				let control: HTMLElement | undefined, cell: HTMLElement | undefined;
				if (option.children) {
					row.setAttribute('aria-expanded', String(!shut));
					const twisty = element('span', `rb-sql-option-twisty codicon codicon-chevron-${shut ? 'right' : 'down'}`); twisty.setAttribute('aria-hidden', 'true');
					twisty.addEventListener('click', event => {
						event.stopPropagation();
						if (shut) state.folded.delete(id); else state.folded.add(id);
						state.selected.set(tab.name, id); draw(true);
					});
					name.append(twisty);
				}
				if (option.box !== undefined) {
					const recorded = option.box, box = fixedBox(option.label, recorded, 'rb-sql-option-check'); box.tabIndex = -1;
					if (found) {
						const show = () => { box.checked = (value(found.key) ?? recorded) === true; };
						show(); shown.push(show); box.disabled = false; box.addEventListener('change', () => stage(found.key, box.checked)); controls.set(found.key, box);
					}
					control = box; if (boxes) name.append(box); else cell = box;
				} else if (found?.names && option.choices) {
					const names = found.names, recorded = option.value ?? '', select = element('select', 'rb-sql-option-select'); select.setAttribute('aria-label', option.label); select.tabIndex = -1;
					for (const choice of option.choices) {
						const item = element('option', ''); item.value = choice; item.textContent = choice; item.disabled = !Object.hasOwn(names, choice); select.append(item);
					}
					const show = () => { const now = value(found.key); select.value = Object.keys(names).find(choice => names[choice] === now) ?? recorded; };
					show(); shown.push(show); controls.set(found.key, select);
					select.addEventListener('change', () => stage(found.key, names[select.value])); select.addEventListener('keydown', event => event.stopPropagation());
					control = cell = select;
				} else if (found?.read && found.write) {
					const { key, read, write } = found, input = element('input', 'rb-sql-option-select rb-style-option-input'); input.type = 'text'; input.setAttribute('aria-label', option.label); input.tabIndex = -1;
					const show = () => { if (input.ownerDocument?.activeElement !== input) { input.value = read(value(key)); input.setAttribute('aria-invalid', 'false'); } };
					show(); shown.push(show); controls.set(key, input);
					// Without a value of its own a margin is that of the page Code Style.
					input.placeholder = option.label === 'Hard wrap at:' ? `Default: ${value('editor.wordWrapColumn') ?? 120}` : option.value ?? '';
					input.addEventListener('input', () => { const text = input.value.trim(), next = write(text, value(key)); stage(key, next); input.setAttribute('aria-invalid', String(read(next) !== text)); });
					input.addEventListener('blur', show); input.addEventListener('keydown', event => event.stopPropagation());
					control = cell = input;
				} else if (option.value !== undefined) {
					cell = said('span', 'rb-sql-option-value', option.value); cell.setAttribute('aria-disabled', 'true');
					if (option.choices) cell.title = option.choices.join(', ');
				}
				name.append(said('span', 'rb-style-label', option.label)); row.append(name); if (cell) row.append(cell);
				const entry: StyleEntry = { id, group: option.parentId ? keyOf(option.parentId) : '', folds: option.children, element: row, ...control ? { control } : {} };
				row.addEventListener('click', event => choose(id, !(event?.target && control?.contains(event.target as Node))));
				entries.push(entry); list.append(row);
			}
			// A table opens with its first row chosen, a tree of boxes with none.
			const selected = entries.find(entry => entry.id === state.selected.get(tab.name)) ?? (boxes ? undefined : entries[0]);
			for (const entry of entries) mark(entry, entry === selected);
			if (!selected && entries.length) entries[0].element.tabIndex = 0;
			list.scrollTop = top; if (focus) selected?.element.focus();
		};
		list.addEventListener('keydown', event => {
			const at = entries.find(entry => entry.id === state.selected.get(tab.name)) ?? entries[0], box = at?.control as HTMLInputElement | undefined;
			// Space changes the box of the chosen row, as in the originals.
			if (event.key === ' ' && box?.type === 'checkbox') {
				event.preventDefault(); event.stopPropagation();
				if (!box.disabled) box.click();
				return;
			}
			optionKeys(event, entries, at?.id ?? '', state.folded, choose, id => { state.selected.set(tab.name, id); draw(true); });
		});
		draw();
		return list;
	};

	const arrangement = (tab: StyleTab, aliases: boolean) => {
		const page = element('div', 'rb-style-rules');
		const head = (name: string, tools: readonly (readonly [icon: string, label: string])[]) => {
			const row = element('div', 'rb-style-rules-head'), bar = element('span', 'rb-style-rules-tools'); bar.setAttribute('role', 'toolbar');
			for (const [icon, label] of tools) {
				const tool = element('button', `rb-dbmisc-icon-button codicon codicon-${icon}`); tool.type = 'button'; tool.disabled = true; tool.title = label; tool.setAttribute('aria-label', label);
				bar.append(tool);
			}
			row.append(said('span', '', name), bar); page.append(row);
		};
		const list = (name: string, className: string) => {
			const box = element('div', `rb-style-rule-list ${className}`); box.setAttribute('role', 'list'); box.setAttribute('aria-label', name); page.append(box);
			return (at: number) => { const row = element('div', 'rb-style-rule'); row.setAttribute('role', 'listitem'); row.append(said('span', 'rb-style-rule-number', String(at + 1))); box.append(row); return row; };
		};
		const move = [['arrow-up', 'Move Rule Up'], ['arrow-down', 'Move Rule Down']] as const;
		if (tab.grouping) {
			head('Grouping rules:', move);
			const line = list('Grouping rules', 'rb-style-grouping');
			tab.grouping.forEach(([text, checked, order], at) => {
				const row = line(at), label = element('label', 'rb-style-rule-box');
				label.append(fixedBox(text, checked, ''), said('span', '', text)); row.append(label);
				if (order) { const kind = said('span', 'rb-style-rule-order', order); kind.style.width = order === 'keep order' ? '160px' : '191px'; kind.append(element('span', 'codicon codicon-chevron-down')); row.append(kind); }
			});
		}
		head('Matching rules:', [['add', 'Add Rule'], ...tab.grouping ? [['list-ordered', 'Add Section Rule']] as const : [], ['remove', 'Remove Rule'], ...move, ...aliases ? [['gear', 'Configure Matching Rules Aliases']] as const : []]);
		const line = list('Matching rules', 'rb-style-matching');
		(tab.rules ?? []).forEach((rule, at) => {
			const row = line(at);
			const sort = element('span', 'rb-style-rule-sort');
			if (rule[0] === 'attribute') { sort.className += ' codicon codicon-sort-precedence'; sort.title = 'In order of name'; }
			row.append(sort);
			rule.forEach((token, index) => { const box = said('span', 'rb-style-rule-token', token); box.style.width = `${tab.ruleWidths?.[index ? 1 : 0] ?? 110}px`; row.append(box); });
		});
		return page;
	};

	const renderDialect = (dialect: typeof sqlDialectPages[number]) => {
		const { root } = frame(`SQL › ${dialect.name}`, true);
		const row = element('div', 'rb-sql-format-row rb-style-inherit');
		const inherit = element('label', 'rb-sql-disable-formatting'); inherit.append(fixedBox('Inherit General SQL Style', true, ''), said('span', '', 'Inherit'));
		const link = element('button', 'rb-settings-link'); link.type = 'button'; link.textContent = 'General SQL Style';
		link.addEventListener('click', () => ctx.openPage('Editor > Code Style > SQL > General'));
		const off = element('label', 'rb-sql-disable-formatting'); off.append(fixedBox('Disable formatting', false, ''), said('span', '', 'Disable formatting'));
		row.append(inherit, link, off);
		const strip = codeStyleTabStrip(host, { names: ['Case', 'Queries', 'DDL', 'Code', 'Expressions', 'Tabs and Indents', 'Wrapping', 'Code Generation'], selected: 'Case', label: dialect.name, disabled: true, select: () => { } });
		const body = element('div', 'rb-sql-tab-body'); body.setAttribute('role', 'tabpanel'); body.setAttribute('aria-label', 'Case');
		const list = element('div', 'rb-sql-options rb-style-inheriting'); list.setAttribute('role', 'treegrid'); list.setAttribute('aria-label', 'Case options'); list.setAttribute('aria-disabled', 'true');
		const style = ctx.sqlStyle();
		for (const [group, rows] of sqlCodeStyleTables['Case']) {
			const head = element('div', `rb-sql-option-row rb-sql-option-group${list.childElementCount ? '' : ' rb-sql-option-selected'}`); head.setAttribute('role', 'row'); head.setAttribute('aria-level', '1'); head.setAttribute('aria-expanded', 'true');
			head.append(element('span', 'rb-sql-option-twisty codicon codicon-chevron-down'), said('span', 'rb-sql-option-name', group)); list.append(head);
			for (const row of rows) {
				const [label, , , choices] = row; if (label === 'Quotation character' && !dialect.quotes) continue;
				const option = element('div', 'rb-sql-option-row rb-sql-option-fixed'); option.setAttribute('role', 'row'); option.setAttribute('aria-level', '2');
				// The page shows what the General page has.
				option.append(said('span', 'rb-sql-option-name', label), choices ? said('span', 'rb-sql-option-value', sqlChoiceName(row, style)) : fixedBox(label, sqlRowValue(row, style) === true, 'rb-sql-option-check')); list.append(option);
			}
		}
		// What ends a statement stands in a line of its own where the dialect has no semicolon for it.
		const { end } = dialect, pane = createSqlPreview(host, ctx); pane.fill('Case', dialect.reads ?? dialect.name, end ? shown => sqlEndedBy(shown, end) : undefined);
		body.append(list, pane.pane); root.append(row, strip.element, body); strip.settle();
	};
	return { open, controls };
}
// END ROCKETBRAIN CODE STYLE LANGUAGE PAGES
