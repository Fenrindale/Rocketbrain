import { inspectionFound } from './rocketbrainInspectionsPage.js';

// BEGIN ROCKETBRAIN INTENTIONS PAGE
// Editor > Intentions as recorded in IntelliJ IDEA and DataGrip 2026.3 (orig-idea and orig-dg/pages-0292/editor-intentions, and
// orig-idea/pages-0297/int-*): a search with a tree of check boxes below it, and beside it what the chosen intention does with the
// code before and after. The names are the originals'; the texts and the code are Rocketbrain's own. An intention Rocketbrain has no
// action for keeps the originals' mark and is disabled. What is turned off is kept in rocketbrain.editor.disabledIntentions, and the
// actions of that name are no longer among those of Alt+Enter, whoever offers them.

export const disabledIntentionsKey = 'rocketbrain.editor.disabledIntentions';

// Each group with its intentions, in the recorded order.
const intentionNames: Readonly<Record<'java' | 'database', readonly (readonly [string, string])[]>> = {
	java: [
		['Air', 'Add to agent context'],
		['CSS', 'Apply width and height of background image\nChange color\nConvert color to #-hex\nConvert color to hsl()\nConvert color to hwb()\nConvert color to lch()\nConvert color to oklch()\nConvert color to rgb()\nCreate selector\nExpand shorthand property\nExtract image\nExtract inline CSS\nExtract ruleset\nReplace quotes\nReplace var() with its fallback value\nReplace with color name'],
		['Docker', 'Pull Docker image'],
		['EditorConfig', 'Add declaration part\nInvert option value'],
		['Flow JS', 'Specify variable type explicitly'],
		['Groovy', ''],
		['Groovy > Closures', 'Make closure call explicit\nMake closure call implicit\nReplace each with for-in\nReplace for-in with each'],
		['Groovy > Control flow', 'Add constructor parameter for field\nCreate missing \'switch\' branches\nDeMorgan\'s law\nExpand boolean\nFlip comparison operands\nFlip conditional\nFlip conjunction operands\nFlip if statements\nFlip logical implication operand\nInvert \'if\' condition\nMerge else if\nMerge nested ifs to and-ed condition\nNegate comparison\nRemove redundant \'else\' keyword\nReplace \'?:\' with if else\nReplace if-statement with ternary operator\nSimplify conditional expression\nSplit else if\nSplit into 2 \'if\' statements'],
		['Groovy > Declaration', 'Create field for parameter\nDeclare explicit type\nImplement abstract class or interface\nIntroduce local variable\nMake \'private\'\nMake \'protected\'\nMake \'public\'\nMove class to separate file\nRemove explicit type declaration\nRename class to corresponding file name\nRename file to corresponding class name\nSplit variable declaration'],
		['Groovy > Expression conversions', 'Break string on \'\\n\'\nCast to char\nConvert GString to String\nConvert JUnit assertion to assert statement\nConvert [] form to index method\nConvert cast expression to safe cast expression\nConvert groovy native map to class instances\nConvert indexing method to [] form\nConvert java-style array creation to groovy syntax\nConvert literal to multiline literal\nConvert method to property of closure type\nConvert multiline string to single-line\nConvert property to method\nConvert simple getter to property\nConvert string concatenation to GString\nConvert string literal to dollar-slashy string\nConvert string literal to slashy string\nConvert to @CompileStatic\nConvert to Binary\nConvert to Decimal\nConvert to Hexadecimal\nConvert to Octal\nRemove unnecessary braces in GString\nRemove unnecessary escape characters\nRemove unnecessary parentheses from method call'],
		['Groovy > Groovy-style', 'Add explicit types for all parameters in method declaration\nAdd on demand static import\nAdd return type to method declaration\nAdd single-member static import\nChange anonymous class to dynamic instantiation\nConvert method or closure parameters to map entries\nFormat braces on separate lines\nFormat closing closure braces on one line\nRemove redundant .class\nRemove unnecessary \'return\' keyword'],
		['Groovy > Other', 'Add \'value=\'\nAlias import statically imported member\nCopy string concatenation text to clipboard\nGrab\nReplace with block comment\nSort map entries alphabetically'],
		['HTML', 'Update image size'],
		['HTTP Client', 'Acquire or refresh Auth token\nAdd GraphQL JSON variables block\nClear browser cookies\nConvert to cURL and copy to clipboard\nForce acquire Auth token\nGenerate request in HTTP Client\nMove HTTP Requests\nPut parameters on one line\nPut parameters on separate lines\nSet value for secured value\nSwitch environment'],
		['Java', ''],
		['Java > Annotations', 'Add annotation\nAnnotate externally\nAnnotate overriding methods and their parameters\nDeannotate\nEdit method contract\nEdit range\nMake external annotations explicit\nMake inferred annotations explicit'],
		['Java > Collections', 'Replace with \'Arrays.asList()\'\nReplace with mutable collection\nWrap with unmodifiable collection or map'],
		['Java > Comments', 'Move comment to separate line\nReplace with block comment\nReplace with end-of-line comment'],
		['Java > Concurrency', 'Convert to \'LongAdder\'\nConvert to \'ThreadLocal\'\nConvert to atomic'],
		['Java > Conditions', 'De Morgan\'s laws\nFlip comparison\nFlip conditional\nNegate comparison\nNegate conditional\nReplace conditional expression with boolean expression\nSimplify boolean expression'],
		['Java > Control flow', 'Collapse into loop\nCreate missing switch branches\nCreate switch statement\nExpand boolean\nExpand boolean to multiple ifs\nExtract \'if\' condition\nExtract to method reference\nExtract while loop condition to internal if statement\nInvert \'if\' condition\nIterate\nMerge else if\nMerge nested \'if\' statements\nMerge parallel ifs\nMerge sequential \'if\' statements\nMove up into \'if\' statement branches\nReplace do while loop with while loop\nReplace for-each loop with indexed for loop\nReplace for-each loop with iterator for loop\nReplace for-each loop with optimized indexed for loop\nReplace switch with if\nReverse direction of for loop\nSplit \'if\'\nSplit else if\nSplit switch branch with several case values\nSwap \'if\' statements\nTransform method body to single exit-point form\nUnroll loop\nUnwrap \'else\' branch'],
		['Java > Declaration', 'Add Javadoc\nAdd explicit type arguments\nAdd runtime exception to method signature\nAssign parameter to field\nBind parameters to fields\nChange access modifier\nChange class type parameter\nChange variable type to type of initializer\nConvert Color representation\nConvert compact constructor to canonical\nConvert interface to class\nCopy abstract method implementation\nCreate field for parameter\nCreate local variable from instanceof usage\nCreate test\nGenerate missing test methods\nGenerate overloaded method with default parameter values\nImplement abstract class or interface\nImplement abstract method\nMake method default\nMove initializer to constructor\nRandomly change \'serialVersionUID\' initializer\nReplace adapter extension with listener implementation\nReplace exceptions in throws clause with single more general exception\nReplace implements with static import\nSeal class\nSplit declaration\nSplit declaration and initialization\nUnimplement Interface/Class'],
		['Java > Expressions', 'Compute constant value for subexpression\nConvert \'compareTo()\' expression to \'equals()\' call\nConvert number\nEliminate parentheses\nExtract Set from comparison chain\nFlip binary expression\nFlip commutative method call\nFlip prefix/postfix expression\nFlip setter call\nInsert cast expression\nReplace assignment with postfix expression\nReplace multiply with shift\nReplace operator assignment with assignment\nReplace operator assignment with postfix expression\nReplace postfix expression with assignment\nReplace postfix expression with operator assignment\nReplace shift with multiply\nShow example date time output\nWrap vararg arguments with explicit array creation'],
		['Java > Imports', 'Add on-demand static import\nAdd on-demand static import to auto-import\nAdd single-member static import\nExpand static import\nReplace on demand import with single class imports'],
		['Java > Internationalization', 'Annotate capitalization type\nReplace concatenation with formatted output'],
		['Java > JUnit', 'Convert @DataPoint(s) annotation holder\nCreate JUnit assertion\nFlip assert literal\nMove initializer to setUp method\nReplace assertTrue, assertFalse, or assertNull with assertEquals'],
		['Java > Lombok', 'Add all missing Lombok Builder methods\nAdd required missing Lombok Builder methods\nReplace \'val\' with explicit type (Lombok)\nReplace \'var\' with explicit type (Lombok)\nReplace explicit type with \'val\' (Lombok)\nReplace explicit type with \'var\' (Lombok)\nReplace with Lombok @Synchronized\nReplace with annotations (Lombok)'],
		['Java > Other', 'Expand call chain into call sequence\nExtract increment\nInline increment/decrement\nMerge sequential method calls into call chain\nReplace unicode escape with unescaped character\nSort content\nUse \'java.util.Objects.requireNonNull()\' expression'],
		['Java > Refactorings', 'Encapsulate field\nExtract method\nIntroduce local variable\nReplace constructor with builder\nReplace constructor with factory method\nReplace nested function call with composition'],
		['Java > Streams', 'Extract to separate mapping method\nInline stream mapping method\nMerge filters\nSplit filter'],
		['Java > Strings', 'Break string on \'\\n\'\nCopy string concatenation text to the clipboard\nJoin concatenated string literals\nReplace + with StringBuilder.append()\nReplace String.format() with concatenation\nReplace char with string\nReplace octal escape with unicode escape\nReplace string concatenation with String.format()'],
		['Java > Try statements', 'Detail exceptions\nMerge nested try statements\nReplace catch section with throws declaration\nReplace try-with-resources with try-finally\nSurround with try-with-resources block'],
		['JavaFX', 'Collapse tag to attribute\nConvert to JavaFX property\nExpand attribute to tag'],
		['JavaScript', 'Convert \'for-in\' to \'forEach\' call\nConvert anonymous function to named function\nConvert indexed \'for\' to \'forEach\' call\nConvert parameters to object\nConvert parameters to object and introduce interface\nConvert to function expression\nEdit values of object literal properties\nInfer parameter types from usages\nInstall @types for the package\nIntroduce local variable\nJoin subsequent variable declarations\nRemove quotes from property names\nReplace with indexer access\nReplace with property access\nSplit declarations\nWrap property names in quotes'],
		['JavaScript > Boolean', 'De Morgan\'s laws\nFlip comparison\nFlip conjunction operands\nNegate comparison\nRemove boolean equality'],
		['JavaScript > Comments', 'Move comment to separate line\nReplace with JSDoc comment\nReplace with a multiline comment\nReplace with a single-line comment'],
		['JavaScript > Conditional Operator', 'Flip \'if\'\nFlip conditional\nReplace \'if...else\' with conditional\nReplace conditional with \'if...else\''],
		['JavaScript > Control Flow', 'Add braces\nMerge \'else-if\'\nMerge equivalent \'if\' statements to \'||\' condition\nMerge nested \'if\' statements to \'&&\' condition\nMerge parallel \'if\' statements\nRemove braces\nReplace \'if\' with \'switch\'\nReplace \'switch\' with \'if\'\nSplit \'&&\' condition to nested \'if\' statements\nSplit \'else-if\'\nSplit \'||\' condition to equivalent \'if\' statements\nUnwrap \'else\''],
		['JavaScript > Declaration', 'Split declaration and initialization\nSplit declaration and move to scope start'],
		['JavaScript > ECMAScript 6', 'Add default export\nAdd export\nChange ES6 import path\nConvert arrow function to anonymous function\nConvert default export to named\nConvert function and its member declarations to class\nConvert named export to default export\nConvert template string to use visible line separators\nConvert to async function\nConvert to multi-line string template\nCreate derived class / Implement interface\nCreate getter\nCreate getter and setter\nCreate setter\nDeclare explicit class fields\nExpand optional chaining or nullish coalescing to explicit checks\nGenerate destructuring pattern\nInitialize new fields from parameters\nInsert template string argument\nIntroduce object or array destructuring\nIterate with \'for..of\'\nMake \'public\'\nMake private using \'#\'\nMove to a file with matching name\nPropagate to destructuring declaration\nRemove export\nRemove numeric separators\nRename file to match type name\nReplace \'for..of\' with indexed \'for\' loop\nReplace \'forEach\' with \'for..of\' loop\nReplace \'forEach\' with indexed \'for\' loop\nReplace \'map\' array call with \'for..of\' loop\nReplace destructuring with property and index access\nReplace nested calls with pipeline expression\nReplace pipe expression with nested calls\nReplace with \'await Promise.all\'\nReplace with array destructuring\nReplace with destructuring and short-hand properties\nReplace with object destructuring\nSeparate digits\nUse optional chaining or nullish coalescing'],
		['JavaScript > JSX', 'Unwrap attribute value\nWrap attribute value with {}'],
		['JavaScript > Language Injection', 'Annotate injection with comment\nDisable formatting for injected content'],
		['JavaScript > Numbers', 'Convert to binary\nConvert to decimal\nConvert to hexadecimal\nConvert to octal\nFlip operands of an arithmetic operation'],
		['JavaScript > Other', 'Compute constant value\nCompute constant value of sub-expression\nConvert to operator assignment\nExtract increment\nReplace double-quoted string with single-quoted string\nReplace single-quoted string with double-quoted string\nSort properties alphabetically'],
		['JavaScript > Shift Operation', 'Replace multiply with shift\nReplace shift with multiply'],
		['JSON', 'Evaluate JSONPath Expression\nMissing optional properties\nSort properties alphabetically'],
		['Kotlin', 'Add \'@JvmOverloads\' annotation\nAdd \'@JvmStatic\' annotation\nAdd \'@Throws\' annotation\nAdd \'val\' or \'var\' to a primary constructor parameter\nAdd braces\nAdd braces to all branches\nAdd explicit type arguments\nAdd full qualifier\nAdd getter\nAdd getter and setter\nAdd import for member\nAdd indices to \'for\' loop\nAdd labeled return to the last expression in a lambda\nAdd missing \'class\' keyword\nAdd name to the argument\nAdd names in comment to call arguments\nAdd names to call arguments\nAdd names to this and the following arguments\nAdd parameter name to all callsites\nAdd remaining branches\nAdd setter\nAdd underscores\nAdd use-site target\nChange package\nChange visibility\nConvert @OptIn marker to requirement\nConvert Boolean? == const to elvis\nConvert Collection constructor to function\nConvert anonymous function to a lambda expression\nConvert concatenation to \'buildString\' call\nConvert concatenation to raw string\nConvert concatenation to template\nConvert context parameter to receiver\nConvert context parameter to value parameter\nConvert function to property\nConvert function type parameter to receiver\nConvert function type receiver to parameter\nConvert lambda expression to anonymous function\nConvert member to extension\nConvert object literal to class\nConvert parameter to receiver\nConvert property getter to initializer\nConvert property initializer to getter\nConvert property to function\nConvert receiver to context parameter\nConvert receiver to parameter\nConvert requirement to @OptIn\nConvert template to concatenated string\nConvert to \'buildString\' call\nConvert to \'trimIndent()\' call\nConvert to \'trimMargin()\' call\nConvert to also\nConvert to anonymous object\nConvert to apply\nConvert to array parameter\nConvert to block body\nConvert to companion extension\nConvert to enum class\nConvert to indexed function call\nConvert to lateinit var\nConvert to lazy property\nConvert to multi-dollar string\nConvert to multi-line lambda\nConvert to nullable var\nConvert to object declaration\nConvert to ordinary property\nConvert to ordinary string literal\nConvert to raw string literal\nConvert to run\nConvert to sealed class\nConvert to secondary constructor\nConvert to single-line lambda\nConvert to unsafe cast\nConvert to vararg parameter\nConvert to with\nConvert value parameter to context parameter\nConverts the assignment statement to an expression\nCopy concatenation text to clipboard\nCreate Kotlin subclass\nCreate test\nDeMorgan Law\nEnable/disable a trailing comma in the formatter\nEvaluate compile-time expression\nExpand boolean expression to \'if else\'\nExtract declaration from current file\nFlatten \'when\' expression\nFlip \'equals\'\nFlip binary expression\nGenerate \'copy\' function\nImplement abstract member\nImport members with \'*\'\nIndent raw string\nInline \'when\' argument\nInsert curly braces around variable\nIntroduce backing property\nIntroduce import alias\nIntroduce local variable\nInvert \'if\' condition\nIterate over collection\nLambda can be converted to a reference\nLift function call out of \'if\'\nLift function call out of \'when\'\nMake \'open\'\nMerge \'else if\'\nMerge \'if\'s\nMove lambda argument into parentheses\nMove out of companion object\nMove to \'build\' > \'sourceDirectory\' tag\nMove to \'compile\' execution\nMove to class body\nMove to class…\nMove to companion block\nMove to companion object\nMove to constructor\nMove to top level\nPut arguments on one line\nPut arguments on separate lines\nPut calls on separate lines\nPut expressions on separate lines\nPut parameters on one line\nPut parameters on separate lines\nRemove all argument names\nRemove argument name\nRemove braces\nRemove braces from all branches\nRemove explicit lambda parameter types (may break code)\nRemove explicit type specification\nRemove indices in \'for\' loop\nRemove underscores\nRename class to containing file name\nRename file to match top-level class name\nReplace \'_\' with explicit type\nReplace \'_\' with parameter name\nReplace \'any\' with \'all\' and vice versa\nReplace \'any\' with \'none\' and vice versa\nReplace \'for\' loop with \'repeat\' loop\nReplace \'forEach\' with \'repeat\'\nReplace \'if\' expression with return\nReplace \'if\' with \'when\'\nReplace \'invoke\' with direct call\nReplace \'it\' with explicit parameter\nReplace \'repeat\' with a \'for\' loop\nReplace \'when\' with \'if\'\nReplace assignment with \'if\' expression\nReplace assignment with \'when\' expression\nReplace by reconstructed type\nReplace call with unary operator\nReplace camel-case name with spaces\nReplace elvis expression with \'if\' expression\nReplace explicit lambda parameter with \'it\'\nReplace explicit type with \'_\'\nReplace function call with \'if\'\nReplace function call with \'when\'\nReplace function call with the opposite\nReplace overloaded operator with function call\nReplace property initializer with \'if\' expression\nReplace property initializer with \'when\' expression\nReplace return with \'if\' expression\nReplace return with \'when\' expression\nReplace safe access expression with \'if\' expression\nReplace snake_case name with spaces\nReplace with \'+=\'\nReplace with a \'for\' loop\nReplace with a \'forEach\' function call\nReplace with block comment\nReplace with end of line comment\nReplace with infix function call\nReplace with ordinary assignment\nSpecify all remaining arguments by name\nSpecify all types explicitly in destructuring declaration\nSpecify explicit lambda signature\nSpecify remaining required arguments by name\nSpecify type explicitly\nSplit \'if\' into two\nSplit property declaration'],
		['Ktor', 'Convert Ktor parameter to delegate\nCreate test for Ktor module\nCreate test for Ktor route\nCreate test for Ktor routes\nExtract Route to a Separate Method\nGenerate OpenAPI documentation for current module\nInline Route Extension'],
		['Language injection', 'Edit injected fragment\nEdit injection settings\nInject language or reference\nUninject language or reference'],
		['LightEdit mode', 'Open file in project…'],
		['LSP', 'Apply code action'],
		['Markdown', 'Configure image\nConvert to inline link\nConvert to reference link\nFix cell alignment\nHide problems in code fences\nInsert column\nOmit heading from table of contents\nReformat table\nRemove column\nRemove row\nSet column alignment'],
		['Microservices', 'Open in web browser'],
		['Natural languages', 'Accept all writing suggestions…'],
		['OpenAPI specifications', 'Extract model declaration'],
		['Other', 'Choose template data language\nConvert absolute path to relative\nConvert relative path to absolute\nCreate new scratch file from selection\nFlip comma\nPut elements on multiple lines\nPut elements on one line'],
		['Properties', 'Copy property key to the clipboard\nCopy property value to the clipboard'],
		['Qodana configuration', 'Qodana configuration'],
		['RegExp', 'Check RegExp\nExplain regular expression\nFlip elements'],
		['Shell script', 'Explain shell\nRename all occurrences'],
		['TOML', 'Expand into separate table'],
		['TypeScript', 'Add enum values\nAdd string enum values\nConvert field to parameter property\nConvert import require to import from\nConvert parameter property to field\nConvert to parameter properties\nConvert type alias to enum\nConvert type alias to interface\nDisable coloring of narrowed types\nGenerate reference path comment\nImplement in derived classes\nMake \'private\'\nMake \'protected\''],
		['XML', 'Add \'xsi:schemaLocation\' attribute\nChoose color\nCollapse empty tag\nConvert CDATA to text\nConvert text to CDATA\nFetch external resource\nInsert namespace prefix\nManually set up external resource\nRearrange tag attributes\nRemove attribute\nRemove tag (preserves children)\nReset to default namespace\nSplit current tag'],
		['XSLT', 'Add optional argument(s)\nConvert \'xsl:if\' to \'xsl:choose\'\nInline \'xsl:attribute\'\nReplace with \'xsl:attribute\''],
		['YAML', 'Expand all collections inside\nExpand collection\nInline collection\nMissing optional properties'],
	],
	database: [
		['Air', 'Add to agent context'],
		['Database', 'Run query in console'],
		['JSON', 'Missing optional properties\nSort properties alphabetically'],
		['Language injection', 'Edit injected fragment\nEdit injection settings\nInject language or reference\nUninject language or reference'],
		['LightEdit mode', 'Open file in project…'],
		['LSP', 'Apply code action'],
		['Markdown', 'Configure image\nConvert to inline link\nConvert to reference link\nFix cell alignment\nHide problems in code fences\nInsert column\nOmit heading from table of contents\nReformat table\nRemove column\nRemove row\nSet column alignment'],
		['Microservices', 'Open in web browser'],
		['Natural languages', 'Accept all writing suggestions…'],
		['Other', 'Choose template data language\nConvert absolute path to relative\nConvert relative path to absolute\nCreate new scratch file from selection\nFlip comma\nPut elements on multiple lines\nPut elements on one line'],
		['RegExp', 'Check RegExp\nExplain regular expression\nFlip elements'],
		['SQL', 'Add GROUP BY column to SELECT list\nConvert to subquery\nExpand column list\nExtract subquery as CTE\nFlip expression operands\nInject by Type\nInline CTE\nInline table alias\nIntroduce table alias\nMerge INSERT statements\nPreview delete\nPreview update\nQualify identifier\nQuote identifier\nRemove column from INSERT statement\nReplace BETWEEN expression with comparisons\nReplace DISTINCT with GROUP BY\nReplace GROUP BY with DISTINCT\nReplace IN expression with equality checks\nReplace NATURAL JOIN with ON clause\nReplace NATURAL JOIN with USING clause\nReplace ON with NATURAL JOIN\nReplace ON with USING\nReplace USING with NATURAL JOIN\nReplace USING with ON\nReplace column name with an ordinal number\nReplace column number with a name\nReplace comparison with BETWEEN expression\nReplace equality checks with IN expression\nSplit INSERT statement\nSplit string literal\nStore table relation\nUnqualify identifier\nUnquote identifier'],
		['XML', 'Add \'xsi:schemaLocation\' attribute\nChoose color\nCollapse empty tag\nConvert CDATA to text\nConvert text to CDATA\nFetch external resource\nInsert namespace prefix\nManually set up external resource\nRearrange tag attributes\nRemove attribute\nRemove tag (preserves children)\nReset to default namespace\nSplit current tag'],
		['XSLT', 'Add optional argument(s)\nConvert \'xsl:if\' to \'xsl:choose\'\nInline \'xsl:attribute\'\nReplace with \'xsl:attribute\''],
		['YAML', 'Expand all collections inside\nExpand collection\nInline collection\nMissing optional properties'],
	],
};

interface IntentionRule {
	// The languages it works in, and the title of the action in the list of Alt+Enter.
	languages: readonly string[]; title: RegExp;
	help: string;
	// ‹…› stands around the place where the action is offered.
	before: string; after: string;
}
const scriptLanguages = ['javascript', 'javascriptreact', 'typescript', 'typescriptreact'];
const javaIntention = (title: RegExp, help: string, before: string, after: string): IntentionRule => ({ languages: ['java'], title, help, before, after });
const scriptIntention = (title: RegExp, help: string, before: string, after: string): IntentionRule => ({ languages: scriptLanguages, title, help, before, after });
const sqlIntention = (title: RegExp, help: string, before: string, after: string): IntentionRule => ({ languages: ['sql', 'rocketbrain-sqlite', 'duckdb-sql', 'rocketbrain-jdbc'], title, help, before, after });
export const intentionRules: Readonly<Record<string, IntentionRule>> = {
	'Java > Collections > Wrap with unmodifiable collection or map': javaIntention(/^Wrap with unmodifiable /u, 'Hands out a collection that nobody can change.',
		'List<String> names = Arrays.‹asList›("Ada", "Grace");', 'List<String> names = Collections.unmodifiableList(Arrays.asList("Ada", "Grace"));'),
	'Java > Comments > Move comment to separate line': javaIntention(/^Move comment to separate line$/u, 'Puts a comment that stands behind code on a line of its own above it.',
		'open(); ‹// before anyone comes›', '// before anyone comes\nopen();'),
	'Java > Comments > Replace with block comment': javaIntention(/^Replace with block comment$/u, 'Writes an end-of-line comment as a block comment.',
		'‹// Counts the crates.›\nopen();', '/* Counts the crates. */\nopen();'),
	'Java > Comments > Replace with end-of-line comment': javaIntention(/^Replace with end-of-line comment$/u, 'Writes a block comment as an end-of-line comment.',
		'‹/* Counts the crates. */›\nopen();', '// Counts the crates.\nopen();'),
	'Java > Concurrency > Convert to \'ThreadLocal\'': javaIntention(/^Convert to 'ThreadLocal'$/u, 'Gives every thread a value of its own and changes all uses of the field to match.',
		'private int ‹turns› = 1;\n\nvoid next() {\n    turns = turns + 1;\n}', 'private final ThreadLocal<Integer> turns = ThreadLocal.withInitial(() -> 1);\n\nvoid next() {\n    turns.set(turns.get() + 1);\n}'),
	'Java > Concurrency > Convert to atomic': javaIntention(/^Convert to atomic$/u, 'Keeps the value in a class of java.util.concurrent.atomic and changes all uses to match.',
		'private int ‹turns›;\n\nvoid next() {\n    turns++;\n}', 'private final AtomicInteger turns = new AtomicInteger();\n\nvoid next() {\n    turns.getAndIncrement();\n}'),
	'Java > Conditions > De Morgan\'s laws': javaIntention(/^Replace '(?:&&|\|\|)' with '(?:&&|\|\|)'$/u, 'Writes a condition with && as one with ||, or the other way round, and negates its parts.',
		'boolean stay = wet ‹||› cold;', 'boolean stay = !(!wet && !cold);'),
	'Java > Conditions > Flip comparison': javaIntention(/^Flip '(?:[=!]=|[<>]=?)'(?: to '[<>]=?')?$/u, 'Lets the two sides of a comparison change places.',
		'if (age ‹>› limit) {\n    stop();\n}', 'if (limit < age) {\n    stop();\n}'),
	'Java > Conditions > Flip conditional': javaIntention(/^Flip '\?:'$/u, 'Negates the condition of ?: and lets the two values change places.',
		'int wait = age > limit ‹?› 3 : 5;', 'int wait = age <= limit ? 5 : 3;'),
	'Java > Conditions > Negate comparison': javaIntention(/^Negate '(?:[=!]=|[<>]=?)' to '(?:[=!]=|[<>]=?)'$/u, 'Writes a comparison as the opposite of its opposite.',
		'if (age ‹==› limit) {\n    stop();\n}', 'if (!(age != limit)) {\n    stop();\n}'),
	'Java > Conditions > Negate conditional': javaIntention(/^Negate '\?:'$/u, 'Negates a whole ?: and both of its values.',
		'boolean stay = wet ‹?› cold : late;', 'boolean stay = !(wet ? !cold : !late);'),
	'Java > Conditions > Replace conditional expression with boolean expression': javaIntention(/^Replace '\?:' with boolean expression$/u, 'Writes a ?: between two boolean values with && and ||.',
		'boolean stay = wet ‹?› true : cold;', 'boolean stay = wet || cold;'),
	'Java > Control flow > Collapse into loop': javaIntention(/^Collapse into loop$/u, 'Turns statements that differ only in one value into a loop over the values.',
		'‹names.add("Ada");\nnames.add("Grace");›', 'for (String s : Arrays.asList("Ada", "Grace")) {\n    names.add(s);\n}'),
	'Java > Control flow > Create missing switch branches': javaIntention(/^Create missing branch(?:es)? /u, 'Adds a branch for every constant of the enum that has none.',
		'‹switch› (size) {\n    case SMALL:\n        stop();\n        break;\n}', 'switch (size) {\n    case SMALL:\n        stop();\n        break;\n    case LARGE:\n        break;\n}'),
	'Java > Control flow > Create switch statement': javaIntention(/^Create switch statement$/u, 'Starts a switch over the value of an expression.',
		'‹names.size()›;', 'switch (names.size()) {\n}'),
	'Java > Control flow > Expand boolean': javaIntention(/^Expand boolean (?:return|assignment|declaration) to 'if else'$/u, 'Writes a boolean value as an if with true and false.',
		'boolean isOld(int age) {\n    ‹return› age > 70;\n}', 'boolean isOld(int age) {\n    if (age > 70) return true;\n    else return false;\n}'),
	'Java > Control flow > Extract to method reference': javaIntention(/^Extract to method reference$/u, 'Moves the code of a lambda to a method and names that method instead.',
		'void show(List<String> names) {\n    names.forEach(‹name› -> System.out.println("- " + name));\n}', 'private static void accept(String name) {\n    System.out.println("- " + name);\n}\n\nvoid show(List<String> names) {\n    names.forEach(Box::accept);\n}'),
	'Java > Control flow > Extract while loop condition to internal if statement': javaIntention(/^Extract condition to internal 'if' statement$/u, 'Moves the condition of a while loop into its body, where it leaves the loop.',
		'‹while› (age < limit) {\n    age += 2;\n}', 'while (true) {\n    if (age >= limit) break;\n    age += 2;\n}'),
	'Java > Control flow > Invert \'if\' condition': javaIntention(/^Invert 'if'(?: statement| condition)$/u, 'Negates the condition of an if and lets its branches change places.',
		'‹if› (age < limit) {\n    open();\n} else {\n    stop();\n}', 'if (age >= limit) {\n    stop();\n} else {\n    open();\n}'),
	'Java > Control flow > Merge else if': javaIntention(/^Merge 'else if'$/u, 'Joins an else with the only if in it.',
		'if (wet) {\n    stop();\n} ‹else› {\n    if (cold) {\n        open();\n    }\n}', 'if (wet) {\n    stop();\n} else if (cold) {\n    open();\n}'),
	'Java > Control flow > Merge nested \'if\' statements': javaIntention(/^Merge nested 'if' statements$/u, 'Joins two nested if statements with &&.',
		'‹if› (wet) {\n    if (cold) {\n        stop();\n    }\n}', 'if (wet && cold) {\n    stop();\n}'),
	'Java > Control flow > Merge parallel ifs': javaIntention(/^Merge 'if's$/u, 'Joins two if statements in a row that ask for the same.',
		'‹if› (wet) {\n    stop();\n}\nif (wet) {\n    open();\n}', 'if (wet) {\n    stop();\n    open();\n}'),
	'Java > Control flow > Merge sequential \'if\' statements': javaIntention(/^Merge sequential 'if' statements$/u, 'Joins two if statements in a row that do the same with ||.',
		'‹if› (wet) {\n    return;\n}\nif (cold) {\n    return;\n}\nopen();', 'if (wet || cold) {\n    return;\n}\nopen();'),
	'Java > Control flow > Move up into \'if\' statement branches': javaIntention(/^Move up into 'if' statement branches$/u, 'Moves a statement to the end of both branches of the if before it.',
		'if (wet) {\n    stop();\n} else {\n    open();\n}\n‹close›();', 'if (wet) {\n    stop();\n    close();\n} else {\n    open();\n    close();\n}'),
	'Java > Control flow > Replace do while loop with while loop': javaIntention(/^Replace 'do while' loop with 'while' loop$/u, 'Runs the body once and then goes on with a while loop.',
		'‹do› {\n    age += 2;\n} while (age < limit);', 'age += 2;\nwhile (age < limit) {\n    age += 2;\n}'),
	'Java > Control flow > Replace for-each loop with indexed for loop': javaIntention(/^Replace for-each loop with indexed 'for' loop$/u, 'Goes through a list or an array with an index.',
		'‹for› (String name : names) {\n    System.out.println(name);\n}', 'for (int i = 0; i < names.size(); i++) {\n    String name = names.get(i);\n    System.out.println(name);\n}'),
	'Java > Control flow > Replace for-each loop with iterator for loop': javaIntention(/^Replace for-each loop with iterator 'for' loop$/u, 'Goes through a collection with its iterator.',
		'‹for› (String name : names) {\n    System.out.println(name);\n}', 'for (Iterator<String> iterator = names.iterator(); iterator.hasNext(); ) {\n    String name = iterator.next();\n    System.out.println(name);\n}'),
	'Java > Control flow > Replace for-each loop with optimized indexed for loop': javaIntention(/^Replace for-each loop with optimized indexed 'for' loop$/u, 'Goes through a list or an array with an index and asks for its length only once.',
		'‹for› (int size : sizes) {\n    System.out.println(size);\n}', 'for (int i = 0, sizesLength = sizes.length; i < sizesLength; i++) {\n    int size = sizes[i];\n    System.out.println(size);\n}'),
	'Java > Control flow > Replace switch with if': javaIntention(/^Replace 'switch' with 'if'$/u, 'Writes a switch as a chain of if statements.',
		'‹switch› (age) {\n    case 1:\n        open();\n        break;\n    default:\n        stop();\n}', 'if (age == 1) {\n    open();\n} else {\n    stop();\n}'),
	'Java > Control flow > Reverse direction of for loop': javaIntention(/^Reverse direction of for loop$/u, 'Lets a counting loop run from its end to its start.',
		'‹for› (int k = 0; k < sizes.length; k++) {\n    System.out.println(sizes[k]);\n}', 'for (int k = sizes.length - 1; k >= 0; k--) {\n    System.out.println(sizes[k]);\n}'),
	'Java > Control flow > Split \'if\'': javaIntention(/^Split into 2 'if' statements$/u, 'Takes an if with && or || apart into two.',
		'if (wet ‹&&› cold) {\n    stop();\n}', 'if (wet)\n    if (cold) {\n        stop();\n    }'),
	'Java > Control flow > Split else if': javaIntention(/^Split 'else if'$/u, 'Puts the if behind an else into a block of its own.',
		'if (wet) {\n    stop();\n} ‹else› if (cold) {\n    open();\n}', 'if (wet) {\n    stop();\n} else {\n    if (cold) {\n        open();\n    }\n}'),
	'Java > Control flow > Split switch branch with several case values': javaIntention(/^Split values of 'switch' branch$/u, 'Gives each value of a case a branch of its own.',
		'switch (age) {\n    ‹case› 1, 2 -> open();\n    default -> stop();\n}', 'switch (age) {\n    case 1 -> open();\n    case 2 -> open();\n    default -> stop();\n}'),
	'Java > Control flow > Swap \'if\' statements': javaIntention(/^Swap 'if' statements$/u, 'Lets two questions of an if and its else if change places.',
		'if (wet) {\n    stop();\n} ‹else› if (cold) {\n    open();\n}', 'if (cold) {\n    open();\n} else if (wet) {\n    stop();\n}'),
	'Java > Control flow > Transform method body to single exit-point form': javaIntention(/^Transform method body to single exit-point form$/u, 'Keeps the answer in a variable so that the method has only one return.',
		'String ‹grade›(int points) {\n    if (points > 90) return "gold";\n    open();\n    return "none";\n}', 'String grade(int points) {\n    String result = "none";\n    if (points > 90) {\n        result = "gold";\n    } else {\n        open();\n    }\n    return result;\n}'),
	'Java > Control flow > Unroll loop': javaIntention(/^Unroll loop$/u, 'Writes out every round of a loop whose count is known.',
		'‹for› (int k = 1; k < 4; k++) {\n    steps.add(k);\n}', 'steps.add(1);\nsteps.add(2);\nsteps.add(3);'),
	'Java > Control flow > Unwrap \'else\' branch': javaIntention(/^(?:Unwrap 'else' branch(?: \(changes semantics\))?|Remove redundant 'else')$/u, 'Moves the code of an else behind the if.',
		'if (wet) {\n    return;\n} ‹else› {\n    open();\n}', 'if (wet) {\n    return;\n}\nopen();'),
	'Java > Declaration > Add Javadoc': javaIntention(/^Add Javadoc/u, 'Puts an empty Javadoc comment with the matching tags above a class, a method or a field.',
		'int ‹area›(int side) {\n    return side * side;\n}', '/**\n * @param side\n * @return\n */\nint area(int side) {\n    return side * side;\n}'),
	'Java > Declaration > Add explicit type arguments': javaIntention(/^Add explicit type arguments$/u, 'Writes the type arguments that the compiler finds for a call.',
		'List<String> names = Collections.‹emptyList›();', 'List<String> names = Collections.<String>emptyList();'),
	'Java > Declaration > Assign parameter to field': javaIntention(/^Assign parameter to field '/u, 'Stores a parameter in a field that is there already.',
		'private String title;\n\nvoid rename(String ‹text›) {\n}', 'private String title;\n\nvoid rename(String text) {\n    title = text;\n}'),
	'Java > Declaration > Bind parameters to fields': javaIntention(/^(?:Assign all parameters to new fields|Bind (?:method|constructor) parameters to fields)$/u, 'Makes a field for every parameter and stores the parameters in them.',
		'void ‹place›(int x, int y) {\n}', 'private int x;\nprivate int y;\n\nvoid place(int x, int y) {\n    this.x = x;\n    this.y = y;\n}'),
	'Java > Declaration > Change access modifier': javaIntention(/^(?:Change access modifier|Make '[^']*' (?:public|protected|package-private))$/u, 'Makes a member public, protected, private or visible in its package.',
		'public int ‹total›;', 'private int total;'),
	'Java > Declaration > Convert compact constructor to canonical': javaIntention(/^Convert compact constructor to canonical$/u, 'Writes the parameters and the assignments of a record constructor that leaves them out.',
		'record Point(int x, int y) {\n    ‹Point› {\n        if (x < 0) throw new IllegalArgumentException();\n    }\n}', 'record Point(int x, int y) {\n    Point(int x, int y) {\n        if (x < 0) throw new IllegalArgumentException();\n        this.x = x;\n        this.y = y;\n    }\n}'),
	'Java > Declaration > Create field for parameter': javaIntention(/^(?:Assign parameter to new field$|Create field for parameter ')/u, 'Makes a field and stores the parameter in it.',
		'void weigh(int ‹weight›) {\n}', 'private int weight;\n\nvoid weigh(int weight) {\n    this.weight = weight;\n}'),
	'Java > Declaration > Create local variable from instanceof usage': javaIntention(/^Insert '\(.*\).*' declaration$/u, 'Keeps the value that instanceof asked about in a variable of that type.',
		'if (item ‹instanceof› String) {\n    open();\n}', 'if (item instanceof String) {\n    String s = (String) item;\n    open();\n}'),
	'Java > Declaration > Create test': javaIntention(/^Create Test\b/iu, 'Makes a test class for the class, with a method for each one you choose.',
		'public class ‹Parcel› {\n    int weight() {\n        return 3;\n    }\n}', 'class ParcelTest {\n    @Test\n    void weight() {\n    }\n}'),
	'Java > Declaration > Generate overloaded method with default parameter values': javaIntention(/^Generate overloaded (?:method|constructor) with default parameter values$/u, 'Makes the same method with fewer parameters; it calls the first one with plain values.',
		'int ‹price›(int count, int discount) {\n    return count * 12 - discount;\n}', 'int price() {\n    return price(0, 0);\n}\n\nint price(int count, int discount) {\n    return count * 12 - discount;\n}'),
	'Java > Declaration > Make method default': javaIntention(/^Make '.*\(\)' default$/u, 'Gives a method of an interface a body.',
		'interface Parcel {\n    int ‹weight›();\n}', 'interface Parcel {\n    default int weight() {\n        return 0;\n    }\n}'),
	'Java > Declaration > Move initializer to constructor': javaIntention(/^Move initializer to constructor$/u, 'Sets the first value of a field in the constructors.',
		'private int ‹limit› = 12;', 'private int limit;\n\nBox() {\n    limit = 12;\n}'),
	'Java > Declaration > Replace exceptions in throws clause with single more general exception': javaIntention(/^Replace with 'throws /u, 'Names only the class that all declared exceptions have in common.',
		'void read() throws ‹FileNotFoundException›, EOFException {\n}', 'void read() throws IOException {\n}'),
	'Java > Declaration > Split declaration': javaIntention(/^(?:Split variable declaration|Split into declaration and assignment|Split into separate declarations)$/u, 'Separates the declaration of a local variable from its first value.',
		'int ‹count› = items.size();', 'int count;\ncount = items.size();'),
	'Java > Declaration > Split declaration and initialization': javaIntention(/^Split into declaration and initialization$/u, 'Sets the first value of a field in a block behind it.',
		'private int ‹limit› = 12;', 'private int limit;\n\n{\n    limit = 12;\n}'),
	'Java > Declaration > Unimplement Interface/Class': javaIntention(/^Unimplement (?:Interface|Class)$/u, 'Takes an interface or a class out of the head of a class. The methods made for the interface go with it.',
		'static class Crate implements ‹Runnable› {\n    @Override\n    public void run() {\n    }\n\n    int size() {\n        return 4;\n    }\n}', 'static class Crate {\n\n    int size() {\n        return 4;\n    }\n}'),
	'Java > Expressions > Compute constant value for subexpression': javaIntention(/^Compute constant value of '/u, 'Writes the value in place of a calculation with constants.',
		'int seconds = 60 ‹*› 60;', 'int seconds = 3600;'),
	'Java > Expressions > Convert \'compareTo()\' expression to \'equals()\' call': javaIntention(/^Convert 'compareTo\(\)' expression to 'equals\(\)' call/u, 'Asks with equals instead of comparing the result of compareTo with zero.',
		'if (name.compareTo(other) ‹==› 0) {\n    stop();\n}', 'if (name.equals(other)) {\n    stop();\n}'),
	'Java > Expressions > Eliminate parentheses': javaIntention(/^Eliminate parentheses$/u, 'Multiplies out a sum in parentheses.',
		'int area = 2 * ‹(width + height)›;', 'int area = 2 * width + 2 * height;'),
	'Java > Expressions > Extract Set from comparison chain': javaIntention(/^Extract Set from comparison chain$/u, 'Keeps the texts that a value is compared with in a constant Set and asks that.',
		'boolean isWarm(String season) {\n    return season.equals("spring") ‹||› season.equals("summer");\n}', 'private static final Set<String> SEASONS = Set.of("spring", "summer");\n\nboolean isWarm(String season) {\n    return SEASONS.contains(season);\n}'),
	'Java > Expressions > Flip binary expression': javaIntention(/^Flip '(?:[-+*\/%&|^]|&&|\|\||<<|>>>?)'(?: \(changes semantics\))?$/u, 'Lets the two sides of an operator change places.',
		'int sum = width ‹+› height;', 'int sum = height + width;'),
	'Java > Expressions > Flip commutative method call': javaIntention(/^(?:Invert equals|Flip '\..*\(\)'(?: \(may change semantics\))?)$/u, 'Lets the object and the argument of equals or compareTo change places.',
		'if (name.‹equals›(other)) {\n    stop();\n}', 'if (other.equals(name)) {\n    stop();\n}'),
	'Java > Expressions > Flip prefix/postfix expression': javaIntention(/^Replace with '(?:(?:\+\+|--).*|.*(?:\+\+|--))'$/u, 'Writes ++ or -- on the other side of the variable.',
		'‹age++›;', '++age;'),
	'Java > Expressions > Replace assignment with postfix expression': javaIntention(/^Replace '=' with '(?:\+\+|--)'$/u, 'Writes an assignment that adds or takes away one with ++ or --.',
		'age ‹=› age + 1;', 'age++;'),
	'Java > Expressions > Replace multiply with shift': javaIntention(/^Replace '[*\/]' with '(?:<<|>>)'$/u, 'Writes a multiplication by a power of two as a shift.',
		'int wide = width ‹*› 8;', 'int wide = width << 3;'),
	'Java > Expressions > Replace operator assignment with assignment': javaIntention(/^Replace '[^='\w]+=' with '='$/u, 'Writes out the calculation of an operator assignment.',
		'width ‹+=› 4;', 'width = width + 4;'),
	'Java > Expressions > Replace operator assignment with postfix expression': javaIntention(/^Replace '[-+]=' with '(?:\+\+|--)'$/u, 'Writes an operator assignment by one with ++ or --.',
		'width ‹+=› 1;', 'width++;'),
	'Java > Expressions > Replace postfix expression with assignment': javaIntention(/^Replace '(?:\+\+|--)' with '='$/u, 'Writes ++ or -- as an assignment.',
		'‹age++›;', 'age = age + 1;'),
	'Java > Expressions > Replace postfix expression with operator assignment': javaIntention(/^Replace '(?:\+\+|--)' with '[-+]='$/u, 'Writes ++ or -- as an operator assignment.',
		'‹age--›;', 'age -= 1;'),
	'Java > Expressions > Replace shift with multiply': javaIntention(/^Replace '(?:<<|>>)' with '[*\/]'(?: \(may change semantics\))?$/u, 'Writes a shift as a multiplication or a division by a power of two.',
		'int wide = width ‹<<› 3;', 'int wide = width * 8;'),
	'Java > Expressions > Wrap vararg arguments with explicit array creation': javaIntention(/^Wrap vararg arguments with explicit array creation$/u, 'Writes the array that the compiler makes for a variable number of arguments.',
		'List<String> names = Arrays.asList(‹"Ada"›, "Grace");', 'List<String> names = Arrays.asList(new String[]{"Ada", "Grace"});'),
	'Java > Imports > Add on-demand static import': javaIntention(/^Add on-demand static import for '/u, 'Imports all static members of a class, so that the class need not be written.',
		'class Circle {\n    double size = ‹Math›.PI * Math.abs(-4);\n}', 'import static java.lang.Math.*;\n\nclass Circle {\n    double size = PI * abs(-4);\n}'),
	'Java > Imports > Add single-member static import': javaIntention(/^(?:Convert to static import\b|Add static import for ')/u, 'Imports a static member by its own name, so that its class need not be written.',
		'class Square {\n    double side = Math.‹sqrt›(16);\n}', 'import static java.lang.Math.sqrt;\n\nclass Square {\n    double side = sqrt(16);\n}'),
	'Java > Imports > Expand static import': javaIntention(/^Replace static import with qualified access to /u, 'Writes the class in front of its members again and takes the static import away.',
		'import static java.lang.Math.sqrt;\n\nclass Square {\n    double side = ‹sqrt›(16);\n}', 'class Square {\n    double side = Math.sqrt(16);\n}'),
	'Java > Imports > Replace on demand import with single class imports': javaIntention(/^Replace with single class imports$/u, 'Names each class that the file uses from a package.',
		'import ‹java.util.*›;\n\nclass Names {\n    List<String> all = new ArrayList<>();\n}', 'import java.util.ArrayList;\nimport java.util.List;\n\nclass Names {\n    List<String> all = new ArrayList<>();\n}'),
	'Java > Internationalization > Replace concatenation with formatted output': javaIntention(/^(?:Use 'MessageFormat' for string concatenation|Replace '\+' with 'java\.text\.MessageFormat\.format\(\)')$/u, 'Turns joined text into one pattern for MessageFormat.',
		'String line = "Sent to " ‹+› city;', 'String line = MessageFormat.format("Sent to {0}", city);'),
	'Java > Other > Expand call chain into call sequence': javaIntention(/^Expand method call chain into call sequence$/u, 'Writes the calls of a chain as statements of their own.',
		'text.‹append›("a").append("b");', 'text.append("a");\ntext.append("b");'),
	'Java > Other > Extract increment': javaIntention(/^Extract '(?:\+\+|--)'$/u, 'Moves ++ or -- out of an expression to a statement of its own.',
		'System.out.println(‹age++›);', 'System.out.println(age);\nage++;'),
	'Java > Other > Merge sequential method calls into call chain': javaIntention(/^Merge sequential method calls into call chain$/u, 'Joins calls on the same object that stand one below the other.',
		'text.‹append›("a");\ntext.append("b");', 'text.append("a").append("b");'),
	'Java > Other > Replace unicode escape with unescaped character': javaIntention(/^Replace Unicode escape with character$/u, 'Writes the character itself instead of its number.',
		'String word = "caf‹\\u00e9›";', 'String word = "café";'),
	'Java > Other > Sort content': javaIntention(/^Sort content$/u, 'Sorts the constants of an enum by their names.',
		'enum ‹Season› { WINTER, SPRING, SUMMER }', 'enum Season { SPRING, SUMMER, WINTER }'),
	'Java > Refactorings > Extract method': javaIntention(/^Extract (?:Java |to )?method\b/iu, 'Moves the selected code to a method of its own and calls it.',
		'‹int sum = 0;\nfor (int part : parts) {\n    sum += part;\n}›\nshow(sum);', 'int sum = sumOf(parts);\nshow(sum);'),
	'Java > Refactorings > Introduce local variable': javaIntention(/^(?:Assign statement to new|Extract to) local variable\b/u, 'Keeps the value of an expression in a new variable.',
		'‹list.size()›;', 'int size = list.size();'),
	'Java > Streams > Merge filters': javaIntention(/^Merge filter chain$/u, 'Joins two filter calls in a row with &&.',
		'names.stream().‹filter›(n -> !n.isEmpty()).filter(n -> n.length() < 9).count();', 'names.stream().filter(n -> !n.isEmpty() && n.length() < 9).count();'),
	'Java > Streams > Split filter': javaIntention(/^Split into filter chain$/u, 'Takes a filter with && apart into two.',
		'names.stream().filter(n -> !n.isEmpty() ‹&&› n.length() < 9).count();', 'names.stream().filter(n -> !n.isEmpty()).filter(n -> n.length() < 9).count();'),
	'Java > Strings > Break string on \'\\n\'': javaIntention(/^Break string on '\\n'$/u, 'Takes a string apart behind each line break in it.',
		'String card = "‹Ada\\nLondon›";', 'String card = "Ada\\n" +\n        "London";'),
	'Java > Strings > Copy string concatenation text to the clipboard': javaIntention(/^Copy string concatenation text to the clipboard$/u, 'Copies the joined text. A question mark stands for each value that is not known.',
		'String line = "Sent to " ‹+› city;', '// Sent to ?'),
	'Java > Strings > Join concatenated string literals': javaIntention(/^Join concatenated string literals$/u, 'Makes one string of two that are joined with +.',
		'String line = "Sent " ‹+› "today";', 'String line = "Sent today";'),
	'Java > Strings > Replace + with StringBuilder.append()': javaIntention(/^(?:Use 'String(?:Builder|Buffer)' for string concatenation|Replace '\+' with 'StringBuilder\.append\(\)')$/u, 'Puts joined text together with a StringBuilder.',
		'String key = city ‹+› ":" + street;', 'String key = new StringBuilder().append(city).append(":").append(street).toString();'),
	'Java > Strings > Replace String.format() with concatenation': javaIntention(/^Replace 'String\.format\(\)' with concatenation$/u, 'Joins the parts of a pattern with +.',
		'String line = String.‹format›("Sent to %s.", city);', 'String line = "Sent to " + city + ".";'),
	'Java > Strings > Replace char with string': javaIntention(/^Replace character literal with string$/u, 'Writes a character as a string with one character.',
		'String line = city + ‹\'.\'›;', 'String line = city + ".";'),
	'Java > Strings > Replace octal escape with unicode escape': javaIntention(/^Replace octal escape with unicode escape$/u, 'Writes a character that stands as an octal number with a Unicode number.',
		'String bell = "‹\\7›";', 'String bell = "\\u0007";'),
	'Java > Strings > Replace string concatenation with String.format()': javaIntention(/^(?:Use 'String\.format' for string concatenation|Replace '\+' with '(?:String\.format|formatted)\(\)')$/u, 'Turns joined text into one pattern with the values behind it.',
		'String size = width ‹+› " by " + height;', 'String size = "%d by %d".formatted(width, height);'),
	'Java > Try statements > Detail exceptions': javaIntention(/^Detail exceptions$/u, 'Writes a catch section of its own for each exception that can come.',
		'void load(File file) {\n    try {\n        new FileReader(file).read();\n    } ‹catch› (Exception e) {\n        stop();\n    }\n}', 'void load(File file) {\n    try {\n        new FileReader(file).read();\n    } catch (FileNotFoundException e) {\n        stop();\n    } catch (IOException e) {\n        stop();\n    }\n}'),
	'Java > Try statements > Merge nested try statements': javaIntention(/^Merge nested 'try' statements$/u, 'Puts the resources and the catch sections of two try statements into one.',
		'void copy(File file) throws IOException {\n    ‹try› (Reader from = new FileReader(file)) {\n        try (Writer to = new StringWriter()) {\n            from.transferTo(to);\n        }\n    }\n}', 'void copy(File file) throws IOException {\n    try (Reader from = new FileReader(file); Writer to = new StringWriter()) {\n        from.transferTo(to);\n    }\n}'),
	'Java > Try statements > Replace catch section with throws declaration': javaIntention(/^Replace 'catch' section with 'throws' declaration$/u, 'Lets the caller deal with an exception instead of catching it.',
		'void load(File file) {\n    try {\n        new FileReader(file).close();\n    } ‹catch› (IOException e) {\n        stop();\n    }\n}', 'void load(File file) throws IOException {\n    new FileReader(file).close();\n}'),
	'Java > Try statements > Replace try-with-resources with try-finally': javaIntention(/^Replace 'try-with-resources' with 'try finally'$/u, 'Closes a resource in a finally section instead of naming it behind try.',
		'void load(File file) throws IOException {\n    ‹try› (Reader reader = new FileReader(file)) {\n        reader.read();\n    }\n}', 'void load(File file) throws IOException {\n    Reader reader = new FileReader(file);\n    try {\n        reader.read();\n    } finally {\n        reader.close();\n    }\n}'),
	'Java > Try statements > Surround with try-with-resources block': javaIntention(/^Surround with try-with-resources$/u, 'Closes what a variable holds at the end of a try block.',
		'Reader ‹reader› = open(file);', 'try (Reader reader = open(file)) {\n}'),
	'JavaScript > Convert anonymous function to named function': scriptIntention(/^Convert to named function$/u, 'Turns a function that a variable holds into a function with that name.',
		'const ‹double› = function (value) {\n    return value * 2;\n};', 'function double(value) {\n    return value * 2;\n}'),
	'JavaScript > Convert parameters to object': scriptIntention(/^Convert parameters to destructured object$/u, 'Passes the parameters as one object and changes the calls with them.',
		'function place(‹left, top›) {\n}\n\nplace(4, 8);', 'function place({ left, top }) {\n}\n\nplace({ left: 4, top: 8 });'),
	'JavaScript > Infer parameter types from usages': scriptIntention(/^Infer parameter types from usage$/u, 'Reads the types of the parameters from the calls and writes them down.',
		'function repeat(‹text, times›) {\n}\n\nrepeat("ab", 3);', 'function repeat(text: string, times: number) {\n}\n\nrepeat("ab", 3);'),
	'JavaScript > Install @types for the package': scriptIntention(/^Install '@types\//u, 'Adds the package that describes the types of an imported one.',
		"import table from ‹'table'›;", "import table from 'table';\n// @types/table is in package.json now"),
	'JavaScript > ECMAScript 6 > Convert arrow function to anonymous function': scriptIntention(/^Convert to anonymous function$/u, 'Writes an arrow function with the word function.',
		'names.map(‹name => name.trim()›);', 'names.map(function (name) {\n    return name.trim();\n});'),
	'JavaScript > ECMAScript 6 > Convert default export to named': scriptIntention(/^Convert default export to named export$/u, 'Exports by name what was the default of the file, and changes the imports.',
		'export ‹default› function load() {\n}', 'export function load() {\n}'),
	'JavaScript > ECMAScript 6 > Convert function and its member declarations to class': scriptIntention(/^Convert function to an ES2015 class$/u, 'Makes a class of a constructor function and what is set on its prototype.',
		'function ‹Lamp›() {\n}\nLamp.prototype.on = function () {\n};', 'class Lamp {\n    constructor() {\n    }\n    on() {\n    }\n}'),
	'JavaScript > ECMAScript 6 > Convert named export to default export': scriptIntention(/^Convert named export to default export$/u, 'Makes an exported name the default of the file, and changes the imports.',
		'export function ‹load›() {\n}', 'export default function load() {\n}'),
	'JavaScript > ECMAScript 6 > Convert to async function': scriptIntention(/^Convert to async function$/u, 'Waits for promises with await instead of then.',
		'function ‹read›() {\n    return fetch(url).then(show);\n}', 'async function read() {\n    const answer = await fetch(url);\n    return show(answer);\n}'),
	'JavaScript > ECMAScript 6 > Create getter and setter': scriptIntention(/^Generate 'get' and 'set' accessors$/u, 'Hides a field of a class behind a getter and a setter.',
		'class Lamp {\n    ‹power› = 40;\n}', 'class Lamp {\n    _power = 40;\n    get power() {\n        return this._power;\n    }\n    set power(value) {\n        this._power = value;\n    }\n}'),
	'JavaScript > ECMAScript 6 > Use optional chaining or nullish coalescing': scriptIntention(/^Convert to optional chain expression$/u, 'Writes a chain of checks with ?. instead.',
		'return ‹user && user.address›;', 'return user?.address;'),
	'Database > Run query in console': sqlIntention(/^Run query in console$/u, 'Runs the statement at the caret in the console of its data source.',
		'select ‹name›\nfrom towns;', 'name\n----\nAston\nBrook'),
	'SQL > Add GROUP BY column to SELECT list': sqlIntention(/^Add '.*' column to SELECT list$/u, 'Shows a column that the rows are grouped by.',
		'select count(*)\nfrom trips\ngroup by ‹town›;', 'select town, count(*)\nfrom trips\ngroup by town;'),
	'SQL > Convert to subquery': sqlIntention(/^Convert to subquery$/u, 'Puts a query into the FROM clause of a new one.',
		'select town\n‹from› trips;', 'select *\nfrom (select town\n      from trips) tt;'),
	'SQL > Expand column list': sqlIntention(/^Expand column list$/u, 'Writes the names of the columns in place of the star.',
		'select ‹*›\nfrom towns;', 'select id, name, region\nfrom towns;'),
	'SQL > Extract subquery as CTE': sqlIntention(/^Extract subquery as CTE$/u, 'Moves a subquery into the WITH clause under a name.',
		'select *\nfrom (‹select› town from trips) t;', 'with t as (select town from trips)\nselect *\nfrom t;'),
	'SQL > Flip expression operands': sqlIntention(/^Flip '/u, 'Lets the two sides of an operator, a join or a comma change places.',
		'select name\nfrom towns\nwhere size ‹>› 100;', 'select name\nfrom towns\nwhere 100 < size;'),
	'SQL > Inline CTE': sqlIntention(/^Inline CTE$/u, 'Puts a query of the WITH clause where it is used.',
		'with ‹far› as (select * from trips where km > 90)\nselect town\nfrom far;', 'select town\nfrom (select * from trips where km > 90) far;'),
	'SQL > Inline table alias': sqlIntention(/^Inline table alias$/u, 'Writes the name of the table in place of its alias.',
		'select t.name\nfrom towns ‹t›;', 'select name\nfrom towns;'),
	'SQL > Introduce table alias': sqlIntention(/^Introduce table alias$/u, 'Gives a table a short name and uses it in the query.',
		'select towns.name\nfrom ‹towns›;', 'select t.name\nfrom towns t;'),
	'SQL > Merge INSERT statements': sqlIntention(/^Merge successive INSERT statements$/u, 'Makes one INSERT of several that fill the same columns.',
		"‹insert› into towns (name) values ('Aston');\ninsert into towns (name) values ('Brook');", "insert into towns (name)\nvalues ('Aston'),\n       ('Brook');"),
	'SQL > Preview delete': sqlIntention(/^Preview delete$/u, 'Shows the rows that a DELETE would take away, without taking them away.',
		'delete\nfrom trips\n‹where› km < 2;', 'select trips.id, trips.town, trips.km\nfrom trips\nwhere km < 2;'),
	'SQL > Preview update': sqlIntention(/^Preview update$/u, 'Shows the rows that an UPDATE would change, with the new values next to the old ones.',
		"‹update› trips\nset km = km + 1\nwhere town = 'Aston';", "select id, town, km, km + 1 as `new km`\nfrom trips\nwhere town = 'Aston';"),
	'SQL > Qualify identifier': sqlIntention(/^Qualify identifier$/u, 'Writes the table or the schema in front of a name.',
		'select ‹name›\nfrom towns;', 'select towns.name\nfrom towns;'),
	'SQL > Quote identifier': sqlIntention(/^Quote identifier$/u, 'Puts a name in the quotation marks of the database.',
		'select ‹name›\nfrom towns;', 'select `name`\nfrom towns;'),
	'SQL > Remove column from INSERT statement': sqlIntention(/^Remove column from INSERT statement$/u, 'Takes a column out of an INSERT together with its values.',
		"insert into towns (name, ‹region›)\nvalues ('Aston', 'north');", "insert into towns (name)\nvalues ('Aston');"),
	'SQL > Replace BETWEEN expression with comparisons': sqlIntention(/^Replace BETWEEN expression with comparisons$/u, 'Writes the two comparisons that BETWEEN stands for.',
		'select town\nfrom trips\nwhere km ‹between› 5 and 9;', 'select town\nfrom trips\nwhere km >= 5 and km <= 9;'),
	'SQL > Replace DISTINCT with GROUP BY': sqlIntention(/^Replace DISTINCT with GROUP BY$/u, 'Groups the rows by the selected columns, which also leaves one of each.',
		'select ‹distinct› town\nfrom trips;', 'select town\nfrom trips\ngroup by town;'),
	'SQL > Replace GROUP BY with DISTINCT': sqlIntention(/^Replace GROUP BY with DISTINCT$/u, 'Uses DISTINCT when a query is grouped by all that it selects.',
		'select town\nfrom trips\n‹group by› town;', 'select distinct town\nfrom trips;'),
	'SQL > Replace IN expression with equality checks': sqlIntention(/^Replace IN expression with equality checks$/u, 'Compares with each value of the list.',
		"select km\nfrom trips\nwhere town ‹in› ('Aston', 'Brook');", "select km\nfrom trips\nwhere town = 'Aston' or town = 'Brook';"),
	'SQL > Replace NATURAL JOIN with ON clause': sqlIntention(/^Replace NATURAL JOIN with ON clause$/u, 'Writes down which columns a natural join compares.',
		'select *\nfrom trips\n     ‹natural› join fares;', 'select *\nfrom trips\n     join fares on trips.town = fares.town;'),
	'SQL > Replace NATURAL JOIN with USING clause': sqlIntention(/^Replace NATURAL JOIN with USING clause$/u, 'Lists the columns that a natural join compares.',
		'select *\nfrom trips\n     ‹natural› join fares;', 'select *\nfrom trips\n     join fares using (town);'),
	'SQL > Replace ON with NATURAL JOIN': sqlIntention(/^Replace ON with NATURAL JOIN$/u, 'Leaves the condition out when it compares just the columns that both tables have.',
		'select *\nfrom trips\n     join fares ‹on› trips.town = fares.town;', 'select *\nfrom trips\n     natural join fares;'),
	'SQL > Replace ON with USING': sqlIntention(/^Replace ON with USING$/u, 'Names the columns once when they are called the same in both tables.',
		'select *\nfrom trips\n     join fares ‹on› trips.town = fares.town;', 'select *\nfrom trips\n     join fares using (town);'),
	'SQL > Replace USING with NATURAL JOIN': sqlIntention(/^Replace USING with NATURAL JOIN$/u, 'Leaves the list of columns out when it holds all that both tables have.',
		'select *\nfrom trips\n     join fares ‹using› (town);', 'select *\nfrom trips\n     natural join fares;'),
	'SQL > Replace USING with ON': sqlIntention(/^Replace USING with ON$/u, 'Writes the condition that a list of columns stands for.',
		'select *\nfrom trips\n     join fares ‹using› (town);', 'select *\nfrom trips\n     join fares on trips.town = fares.town;'),
	'SQL > Replace column name with an ordinal number': sqlIntention(/^Replace column name with an ordinal number$/u, 'Orders or groups by the place of a column in the select list.',
		'select name, region\nfrom towns\norder by ‹region›;', 'select name, region\nfrom towns\norder by 2;'),
	'SQL > Replace column number with a name': sqlIntention(/^Replace column number with a name$/u, 'Writes the column that a number in ORDER BY or GROUP BY stands for.',
		'select name, region\nfrom towns\norder by ‹2›;', 'select name, region\nfrom towns\norder by region;'),
	'SQL > Replace comparison with BETWEEN expression': sqlIntention(/^Replace comparison with BETWEEN expression$/u, 'Joins two comparisons of the same column into one range.',
		'select town\nfrom trips\nwhere km ‹>=› 5 and km <= 9;', 'select town\nfrom trips\nwhere km between 5 and 9;'),
	'SQL > Replace equality checks with IN expression': sqlIntention(/^Replace equality checks with IN expression$/u, 'Collects the values that a column is compared with in one list.',
		"select km\nfrom trips\nwhere town ‹=› 'Aston' or town = 'Brook';", "select km\nfrom trips\nwhere town in ('Aston', 'Brook');"),
	'SQL > Split INSERT statement': sqlIntention(/^Split INSERT statement$/u, 'Makes one INSERT for each row.',
		"insert into towns (name)\n‹values› ('Aston'), ('Brook');", "insert into towns (name)\nvalues ('Aston');\ninsert into towns (name)\nvalues ('Brook');"),
	'SQL > Split string literal': sqlIntention(/^Split string literal$/u, 'Cuts a text in two at the caret and joins the parts again.',
		"select 'Aston‹ town›';", "select concat('Aston', , ' town');"),
	'SQL > Unqualify identifier': sqlIntention(/^Unqualify identifier$/u, 'Takes away the table or the schema in front of a name.',
		'select ‹towns.name›\nfrom towns;', 'select name\nfrom towns;'),
	'SQL > Unquote identifier': sqlIntention(/^Unquote identifier$/u, 'Takes the quotation marks off a name that does not need them.',
		'select ‹`name`›\nfrom towns;', 'select name\nfrom towns;'),
};

export interface IntentionNode { id: string; label: string; depth: number; children: IntentionNode[]; parent?: IntentionNode; leaf: boolean }
export function intentionTree(java: boolean, words: readonly string[] = []): IntentionNode[] {
	const roots: IntentionNode[] = [], groups = new Map<string, IntentionNode>();
	const group = (path: string): IntentionNode => {
		const known = groups.get(path); if (known) return known;
		const cut = path.lastIndexOf(' > '), parent = cut < 0 ? undefined : group(path.slice(0, cut));
		const node: IntentionNode = { id: path, label: cut < 0 ? path : path.slice(cut + 3), depth: parent ? parent.depth + 1 : 0, children: [], parent, leaf: false };
		groups.set(path, node); (parent?.children ?? roots).push(node);
		return node;
	};
	for (const [path, names] of intentionNames[java ? 'java' : 'database']) for (const label of names ? names.split('\n') : []) {
		const id = `${path} > ${label}`, text = `${id} ${intentionRules[id]?.help ?? ''}`.toLowerCase();
		if (!words.every(word => text.includes(word))) continue;
		const parent = group(path);
		parent.children.push({ id, label, depth: parent.depth + 1, children: [], parent, leaf: true });
	}
	return roots;
}
const intentionLeaves = (node: IntentionNode): string[] => node.leaf ? [node.id] : node.children.flatMap(intentionLeaves);
export const intentionsText = (java: boolean): string => intentionNames[java ? 'java' : 'database'].map(([path, names]) => `${path} ${names}`).join(' ').replaceAll('\n', ' ');
export const disabledIntentions = (stored: unknown): ReadonlySet<string> => new Set(Array.isArray(stored) ? stored.filter(id => typeof id === 'string' && id in intentionRules) : []);

// The actions that are left for a file of this language.
export function intentionFilter(stored: unknown): (language: string, title: string) => boolean {
	const rules = [...disabledIntentions(stored)].map(id => intentionRules[id]);
	return (language, title) => !rules.some(rule => rule.languages.includes(language) && rule.title.test(title));
}

// The intention that an action belongs to.
export const intentionOf = (language: string, title: string): string | undefined => Object.keys(intentionRules).find(id => intentionRules[id].languages.includes(language) && intentionRules[id].title.test(title));

interface IntentionsContext {
	content: HTMLElement; java: boolean;
	// The intention to begin with.
	first?: string;
	value(key: string): unknown; stage(key: string, value: unknown): void;
}
export function createIntentionsPage(host: any, ctx: IntentionsContext) {
	const element = <K extends keyof HTMLElementTagNameMap>(tag: K, className: string, text?: string): HTMLElementTagNameMap[K] => {
		const item = host.element(tag, className); if (text !== undefined) item.textContent = text; return item;
	};
	const closed = new Set<string>();
	let selected: string | undefined = ctx.first, isFirst = Boolean(ctx.first), scroll = 0, text = '';
	const page = { controls: new Map<string, HTMLElement>(), render: () => render(), reset: () => { closed.clear(); selected = undefined; scroll = 0; text = ''; } };

	const code = (label: string, lines: string) => {
		const pane = element('div', 'rb-intent-example'), box = element('div', 'rb-intent-code');
		box.setAttribute('role', 'textbox'); box.setAttribute('aria-readonly', 'true'); box.setAttribute('aria-label', label.replace(/:$/u, ''));
		let framed = false;
		lines.split('\n').forEach((line, index) => {
			const row = element('div', 'rb-intent-line'), value = element('span', 'rb-intent-text');
			// A frame can go on over several lines.
			for (const part of line.split(/(?=‹)|(?<=›)/u)) {
				if (part.startsWith('‹')) framed = true;
				const plain = part.replace(/[‹›]/gu, '');
				if (plain) value.append(framed ? element('span', 'rb-intent-frame', plain) : plain);
				if (part.endsWith('›')) framed = false;
			}
			row.append(element('span', 'rb-intent-number', String(index + 1)), value); box.append(row);
		});
		pane.append(element('div', 'rb-intent-label', label), box);
		return pane;
	};

	function render(): void {
		const off = () => disabledIntentions(ctx.value(disabledIntentionsKey));
		const root = element('div', 'rb-intent'), left = element('div', 'rb-intent-left'), bar = element('div', 'rb-intent-bar'), side = element('div', 'rb-intent-side');
		const tree = element('div', 'rb-intent-tree'); tree.setAttribute('role', 'tree'); tree.setAttribute('aria-label', 'Intentions'); tree.tabIndex = 0;
		const button = (className: string, label: string, icon: string, run: () => void) => {
			const item = element('button', `rb-insp-tool ${className}`); item.type = 'button'; item.title = label; item.setAttribute('aria-label', label);
			item.append(element('span', `codicon codicon-${icon}`)); item.addEventListener('click', run);
			return item;
		};
		let words: string[] = [], roots: IntentionNode[] = [], visible: { node: IntentionNode; line: HTMLElement }[] = [];
		const marked = (label: string) => inspectionFound(label, words).map(([part, found]) => found ? element('mark', 'rb-insp-found', part) : part);
		const markOf = (node: IntentionNode): 'on' | 'off' | 'some' => {
			const leaves = intentionLeaves(node), gone = off(), away = leaves.filter(id => gone.has(id)).length;
			return !away ? 'on' : away === leaves.length ? 'off' : 'some';
		};
		const toggle = (node: IntentionNode) => {
			const own = intentionLeaves(node).filter(id => intentionRules[id]), gone = new Set(off());
			if (!own.length) return;
			const on = own.some(id => gone.has(id));
			for (const id of own) if (on) gone.delete(id); else gone.add(id);
			ctx.stage(disabledIntentionsKey, [...gone].sort());
			const top = tree.scrollTop; draw(); tree.scrollTop = top;
		};
		const showSide = () => {
			const node = visible.find(item => item.node.id === selected)?.node, about = element('div', 'rb-intent-about');
			side.replaceChildren(about);
			if (!node) return;
			if (node.leaf) {
				const rule = intentionRules[node.id];
				about.append(...marked(rule?.help ?? 'Rocketbrain does not have this action yet.'));
				if (rule) side.append(code('Before:', rule.before), code('After:', rule.after));
				return;
			}
			const first = element('div', ''); first.append(element('strong', '', node.label), ' is a group of intentions.');
			about.append(first, element('div', '', 'Its check box turns all of them on or off.'), element('div', '', 'Select one of them to see what it does.'));
			side.append(code('Before:', 'Code that the selected\nintention can change.\nA ‹frame› shows where\nAlt+Enter offers it.'), code('After:', 'The same code\nafterwards.'));
		};
		const select = (id: string | undefined) => {
			selected = id;
			for (const { node, line } of visible) line.setAttribute('aria-selected', String(node.id === id));
			showSide();
		};
		const draw = () => {
			visible = []; const lines: HTMLElement[] = [];
			const add = (node: IntentionNode) => {
				const line = element('div', `rb-hints-row${node.leaf ? '' : ' rb-intent-group'}`), shown = words.length > 0 || !closed.has(node.id), mark = markOf(node);
				line.setAttribute('role', 'treeitem'); line.setAttribute('aria-level', String(node.depth + 1)); line.setAttribute('aria-label', node.label); line.style.paddingLeft = `${2 + node.depth * 19}px`;
				const twisty = element('span', `rb-hints-twisty${node.leaf ? '' : ` codicon codicon-chevron-${shown ? 'down' : 'right'}`}`); twisty.setAttribute('aria-hidden', 'true');
				if (!node.leaf) {
					line.setAttribute('aria-expanded', String(shown));
					twisty.addEventListener('click', () => { if (closed.has(node.id)) closed.delete(node.id); else closed.add(node.id); const top = tree.scrollTop; draw(); tree.scrollTop = top; });
				}
				const box = element('input', 'rb-postfix-box'); box.type = 'checkbox'; box.tabIndex = -1; box.setAttribute('aria-label', node.label);
				box.checked = mark === 'on'; box.indeterminate = mark === 'some'; box.disabled = !intentionLeaves(node).some(id => intentionRules[id]);
				box.addEventListener('change', () => { selected = node.id; toggle(node); });
				const name = element('span', 'rb-hints-name'); name.append(...marked(node.label));
				line.append(twisty, box, name);
				line.addEventListener('mousedown', () => select(node.id));
				line.addEventListener('dblclick', event => { if (!node.leaf && event.target !== box && event.target !== twisty) twisty.click(); });
				lines.push(line); visible.push({ node, line });
				if (shown) node.children.forEach(add);
			};
			roots.forEach(add); tree.replaceChildren(...lines);
			if (!visible.some(item => item.node.id === selected)) selected = visible[0]?.node.id;
			select(selected);
		};
		const build = () => { words = text.toLowerCase().split(/\s+/u).filter(Boolean); roots = intentionTree(ctx.java, words); draw(); };
		const everyGroup = (nodes: IntentionNode[]): string[] => nodes.flatMap(node => node.leaf ? [] : [node.id, ...everyGroup(node.children)]);

		const find = element('span', 'rb-intent-find'), search = element('input', 'rb-settings-input rb-insp-search'); search.type = 'text'; search.value = text; search.setAttribute('aria-label', 'Search intentions');
		const look = () => { text = search.value; clear.hidden = !text; selected = undefined; build(); tree.scrollTop = 0; };
		const clear = button('rb-insp-clear', 'Clear search', 'close', () => { search.value = ''; look(); search.focus(); }); clear.hidden = !text;
		search.addEventListener('input', look);
		search.addEventListener('keydown', event => {
			if (event.key === 'Escape' && search.value) { clear.click(); event.preventDefault(); event.stopPropagation(); }
			else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') { tree.focus(); tree.dispatchEvent(new KeyboardEvent('keydown', { key: event.key })); event.preventDefault(); }
		});
		find.append(element('span', 'codicon codicon-search'), search, clear);
		bar.append(button('', 'Expand All', 'unfold', () => { closed.clear(); draw(); }), button('', 'Collapse All', 'fold', () => { for (const id of everyGroup(roots)) closed.add(id); draw(); tree.scrollTop = 0; }), find);

		tree.addEventListener('keydown', event => {
			const at = visible.findIndex(item => item.node.id === selected), node = visible[at]?.node;
			const go = (place: number) => { const next = visible[Math.max(0, Math.min(visible.length - 1, place))]; if (next) { select(next.node.id); next.line.scrollIntoView({ block: 'nearest' }); } };
			const page = Math.max(1, Math.floor(tree.clientHeight / 24) - 1);
			if (event.key === ' ' && node) toggle(node);
			else if (event.key === 'ArrowDown') go(at + 1); else if (event.key === 'ArrowUp') go(at - 1);
			else if (event.key === 'PageDown') go(at + page); else if (event.key === 'PageUp') go(at - page);
			else if (event.key === 'Home') go(0); else if (event.key === 'End') go(visible.length - 1);
			else if (event.key === 'ArrowRight' && node && !node.leaf) { if (closed.delete(node.id)) draw(); else go(at + 1); }
			else if (event.key === 'ArrowLeft' && node) { if (!node.leaf && !closed.has(node.id) && !words.length) { closed.add(node.id); draw(); } else if (node.parent) go(visible.findIndex(item => item.node === node.parent)); }
			else return;
			event.preventDefault();
		});
		tree.addEventListener('scroll', () => { scroll = tree.scrollTop; });
		left.append(bar, tree); root.append(left, side);
		ctx.content.append(element('h3', 'rb-settings-heading', 'Editor › Intentions'), root);
		const top = scroll; build(); tree.scrollTop = top;
		if (isFirst) { isFirst = false; visible.find(item => item.node.id === selected)?.line.scrollIntoView({ block: 'center' }); }
		page.controls.set(disabledIntentionsKey, search);
		// The page is also drawn while someone types into the search of the Settings window.
		if (selected === visible[0]?.node.id && !top && !root.ownerDocument.activeElement?.matches('.rb-settings-dialog input')) search.focus({ preventScroll: true });
	}
	return page;
}
// END ROCKETBRAIN INTENTIONS PAGE
