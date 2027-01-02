// BEGIN ROCKETBRAIN INLAY HINTS PAGE
// Editor > Inlay Hints as recorded in IntelliJ IDEA and DataGrip 2026.3 (orig-idea and orig-dg/pages-0292/hints, and pages-0293 for
// what a click does). A tree of check boxes, 253 px wide and closed at first, and beside it what the chosen hint shows, its own
// options and an example. The names are the originals'; the texts and the examples are Rocketbrain's own. A row Rocketbrain has no
// hint for keeps the originals' mark and is disabled. What differs from the defaults is kept in rocketbrain.editor.inlayHints
// (src/inlay-hint-settings.js reads it); JavaScript, TypeScript, SQL and code lenses have settings of their own.

export const inlayHintsKey = 'rocketbrain.editor.inlayHints';
export const inlayHintDefaults: Readonly<Record<string, boolean | number | string>> = Object.freeze({
	'vision.usages': true, 'vision.inheritors': true, 'vision.author': true,
	'vision.position': 'right', 'vision.above': 5, 'vision.beside': 5,
	'vision.usages.position': 'default', 'vision.inheritors.position': 'default', 'vision.author.position': 'default',
	'params.java': true, 'params.java.sameName': false, 'params.java.multiple': false, 'params.java.numbered': false,
	'params.java.enum': true, 'params.java.new': true, 'params.java.complex': false, 'params.kotlin': true,
	'types.java.var': false, 'types.java.lambda': true, 'types.java.chains': true, 'types.java.chains.unique': 2,
	'types.kotlin.property': false, 'types.kotlin.local': false, 'types.kotlin.return': false, 'types.kotlin.parameter': false,
});
export const inlayHintExcludeKey = 'params.java.exclude';
export const inlayHintExcluded: readonly string[] = Object.freeze([
	'(begin*, end*)', '(start*, end*)', '(first*, last*)', '(first*, second*)', '(from*, to*)', '(min*, max*)', '(key, value)',
	'(format, arg*)', '(message)', '(message, error)', '*Exception', '*.set*(*)', '*.add(*)', '*.set(*,*)', '*.get(*)', '*.create(*)',
	'*.getProperty(*)', '*.setProperty(*,*)', '*.print(*)', '*.println(*)', '*.append(*)', '*.charAt(*)', '*.indexOf(*)', '*.contains(*)',
	'*.startsWith(*)', '*.endsWith(*)', '*.equals(*)', '*.equal(*)', '*.compareTo(*)', '*.compare(*,*)', 'java.lang.Math.*',
	'org.slf4j.Logger.*', '*.singleton(*)', '*.singletonList(*)', '*.Set.of', '*.ImmutableList.of', '*.ImmutableMultiset.of',
	'*.ImmutableSortedMultiset.of', '*.ImmutableSortedSet.of', '*.Arrays.asList',
]);
export type InlayHintOptions = Readonly<Record<string, unknown>>;
export function inlayHintOptions(stored: unknown): InlayHintOptions {
	const value = stored && typeof stored === 'object' && !Array.isArray(stored) ? stored as Record<string, unknown> : {};
	return { ...inlayHintDefaults, [inlayHintExcludeKey]: inlayHintExcluded, ...Object.fromEntries(Object.entries(value).filter(([key, own]) =>
		key === inlayHintExcludeKey ? Array.isArray(own) : typeof own === typeof inlayHintDefaults[key])) };
}
// Only what differs from the defaults is written.
export function storedInlayHints(stored: unknown, next: InlayHintOptions): Record<string, unknown> {
	const value = { ...inlayHintOptions(stored), ...next };
	return Object.fromEntries(Object.entries(value).filter(([key, own]) => key === inlayHintExcludeKey
		? JSON.stringify(own) !== JSON.stringify(inlayHintExcluded) : key in inlayHintDefaults && own !== inlayHintDefaults[key]));
}

const scriptHints = ['javascript', 'typescript'].flatMap(language => ['parameterNames.enabled', 'parameterTypes.enabled', 'variableTypes.enabled',
	'propertyDeclarationTypes.enabled', 'functionLikeReturnTypes.enabled'].map(name => `${language}.inlayHints.${name}`));
// The settings of Code OSS and of the SQL hints this page writes.
export const inlayHintSettingKeys: Readonly<Record<'java' | 'database', readonly string[]>> = {
	java: [inlayHintsKey, 'editor.codeLens', ...scriptHints, 'typescript.inlayHints.parameterNames.suppressWhenArgumentMatchesName',
		'typescript.inlayHints.variableTypes.suppressWhenTypeMatchesName', 'typescript.inlayHints.enumMemberValues.enabled'],
	database: ['editor.codeLens', 'rocketbrain.sql.inlayHints.enabled', ...['insertValues', 'insertSelect', 'arguments', 'joinInner', 'joinLeft', 'joinRight', 'joinFull'].map(name => `rocketbrain.sql.inlayHints.${name}`)],
};

interface HintDetails {
	// An option of rocketbrain.editor.inlayHints.
	own?: string;
	// Settings that are on together; one that suppresses the hint is turned around.
	keys?: readonly string[]; inverse?: true;
	// Parameter names of JavaScript and TypeScript share one setting: none, literals or all.
	names?: readonly ['javascript' | 'typescript', 'literals' | 'all'];
	// What stands between the description and the example.
	metrics?: true; position?: true; exclude?: true; unique?: true; boxes?: readonly (readonly [string, boolean, string?])[];
	// ‹name:› is a hint in a box, «2 usages» one in plain text. ‹option|name:› follows another option of the page.
	sample?: string;
}
interface HintRow { readonly depth: number; readonly label: string; readonly on: boolean; readonly help: string; readonly details: HintDetails; readonly children: HintRow[]; readonly parent?: HintRow; readonly id: string }
type HintLine = readonly [depth: number, label: string, on: 0 | 1, help: string, details?: HintDetails];

const parameterNamesHelp = 'Shows the name of a parameter in front of the argument of a call.';
const typesHelp = 'Shows a type where the code does not name it.';
const urlHelp = 'An icon beside a web address in the code opens what can be done with it.';
const ktorHelp = 'A click adds Ktor plugins.';
const scriptTypes = (language: 'javascript' | 'typescript', name: string) => `${language}.inlayHints.${name}.enabled`;

const javaHintLines: readonly HintLine[] = [
	[0, 'Code vision', 1, 'Shows what the project tells about a declaration: who uses it, what inherits from it and who wrote it.', { metrics: true }],
	[1, 'Rename', 1, 'Appears after a name was changed by hand. A click changes its other uses as well.', { position: true,
		sample: 'class Parcel {\n  static void sendTo(String city) { }«rename usages»\n}\n\nclass Office {\n  void close() {\n    Parcel.send("Busan");\n  }\n}' }],
	[1, 'Inheritors', 1, 'How many classes inherit from a class or implement an interface, and how many methods override a method. A click opens them.', { own: 'vision.inheritors', position: true,
		sample: 'interface Vehicle { «2 implementations»\n  int wheels();«2 implementations»\n}\n\nclass Bicycle implements Vehicle { … }\nclass Truck implements Vehicle { … }' }],
	[1, 'Related problems', 1, 'How many errors elsewhere in the project come from a change of this class or member.', { position: true,
		sample: 'class Parcel {\n  void sendTo(String city, int days) { }«1 related problem»\n}' }],
	[1, 'Usages', 1, 'How often the project uses a class, a method or a field. A click lists the places.', { own: 'vision.usages', position: true,
		sample: 'class Parcel {«2 usages»\n  int weight;«1 usage»\n\n  Parcel copy() {«no usages»\n    Parcel next = new Parcel();\n    next.weight = weight;\n    return next;\n  }\n}' }],
	[1, 'LSP Code Lens', 1, 'Shows the code lenses of language servers and extensions.', { keys: ['editor.codeLens'], position: true }],
	[1, 'Java Configuration', 1, 'Tells whether the JDK that a .sdkmanrc or .tool-versions file asks for is set up.', { position: true, sample: '# .sdkmanrc\njava=25-tem«JDK is not configured»' }],
	[1, 'Kotlin Script', 1, 'Names the script definition that applies, in the first line of a Kotlin script.', { position: true }],
	[1, 'Change signature', 1, 'Appears after the parameters of a method were changed by hand. A click updates the calls.', { position: true,
		sample: 'class Parcel {\n  void sendTo(String city, int days) { }«update usages»\n}\n\nclass Office {\n  void close(Parcel parcel) {\n    parcel.sendTo("Busan");\n  }\n}' }],
	[1, 'Code author', 1, 'Who wrote the code, as Git tells it. With several authors, the one with the most lines stands first and the others are counted.\n\nA click shows who wrote every line.',
		{ own: 'vision.author', position: true, sample: 'class Parcel {«@Mina Park +1»\n  void send() { }«@Mina Park»\n}' }],

	[0, 'Parameter names', 0, parameterNamesHelp],
	[1, 'Java', 0, parameterNamesHelp, { own: 'params.java', exclude: true,
		sample: 'class Office {\n  void setCity(String city) { }\n  void open(int hour, boolean weekend) { }\n\n  void start() {\n    setCity(‹params.java.sameName|city:›"Busan");\n    open(‹hour:›9, ‹weekend:›false);\n  }\n}' }],
	[2, 'Parameters reflected in the method name', 0, 'Calls with one argument whose method already says what it is, as setters do.', { own: 'params.java.sameName',
		sample: 'class Office {\n  void setCity(String city) { }\n\n  void start() {\n    setCity(‹city:›"Busan");\n  }\n}' }],
	[2, 'Multiple non-literal arguments with the same type', 0, 'Calls with two or more arguments of one type that are not literals, which are easily swapped.', { own: 'params.java.multiple',
		sample: 'class Route {\n  void connect(String origin, String target) { }\n\n  void plan(String home, String work) {\n    connect(‹origin:›home, ‹target:›work);\n  }\n}' }],
	[2, 'Numbered parameters', 0, 'Calls of methods whose parameters are one letter with a number, as in a1 and a2.', { own: 'params.java.numbered',
		sample: 'class Sum {\n  static int of(int n1, int n2, int n3) {\n    return n1 + n2 + n3;\n  }\n\n  int total = of(‹n1:›4, ‹n2:›8, ‹n3:›15);\n}' }],
	[2, 'Enum constant declarations', 1, 'Constants of an enum whose constructor takes arguments.', { own: 'params.java.enum',
		sample: 'enum Size {\n  SMALL(‹grams:›250), LARGE(‹grams:›900);\n\n  final int grams;\n  Size(int grams) { this.grams = grams; }\n}' }],
	[2, "'new' expressions", 1, 'Constructors that take arguments.', { own: 'params.java.new',
		sample: 'class Parcel {\n  Parcel(String city, int grams) { }\n\n  static Parcel sample() {\n    return new Parcel(‹city:›"Busan", ‹grams:›250);\n  }\n}' }],
	[2, 'Complex expressions as arguments', 0, 'Arguments that take more than a name to write, such as a condition or a switch.', { own: 'params.java.complex',
		sample: 'class Office {\n  void open(int hour) { }\n\n  void start(boolean weekend) {\n    open(‹hour:›weekend ? 11 : 9);\n  }\n}' }],
	[1, 'Kotlin', 0, 'Shows the name of a parameter in front of the argument of a function call.', { own: 'params.kotlin', exclude: true,
		boxes: [['Compiled parameter names', true, 'Show compiled parameter names'], ['Excluded parameter names', false, 'Show excluded parameter names']],
		sample: 'fun send(city: String, grams: Int) {}\n\nfun start() {\n    send(‹city =›"Busan", ‹grams =›250)\n}' }],
	[2, 'Context parameters', 0, 'Shows the context that a call takes from around it.', { sample: 'context(log: Log) fun save() {}\n\ncontext(log: Log)\nfun close() {\n    save(‹log›)\n}' }],
	[1, 'Groovy', 1, 'Shows the name of a parameter in front of the argument of a method call.', { exclude: true, sample: 'def send(city) { println(city) }\n\nsend(‹city:›"Busan")' }],
	[1, 'JavaScript', 0, parameterNamesHelp, { exclude: true, sample: 'function send(city, {grams}) { }\n\nsend(‹city:›"Busan", {grams: 250})' }],
	[2, 'Literal arguments', 1, 'Arguments that are literals: text, numbers, objects and arrays.', { names: ['javascript', 'literals'], sample: 'function send(city, grams) { }\n\nsend(‹city:›"Busan", ‹grams:›250)' }],
	[2, 'Non-literal arguments', 0, 'Other arguments, such as names and expressions. These come together with the literals.', { names: ['javascript', 'all'], sample: 'function send(city) { }\n\nconst home = "Busan"\nsend(‹city:›home)' }],
	[2, 'Tagged template arguments', 1, 'Values inside a tagged template.', { sample: 'function label(parts, city) { }\n\nconst text = label`To ${‹city:›home}`' }],
	[2, 'Pipeline operators', 1, 'Values that a pipeline hands on.', { sample: 'const trim = text => text.trim()\nconst shout = text => text + "!"\n\nconst label = "Busan"\n  |> trim(%)‹text›\n  |> shout(%)‹text›' }],
	[1, 'TypeScript', 0, parameterNamesHelp, { exclude: true, sample: 'function send(city: string, grams: number) { }\n\nsend(‹city:›"Busan", ‹grams:›250)' }],
	[2, 'Literal arguments', 1, 'Arguments that are literals: text, numbers, objects and arrays.\nNote: without them the other arguments have no names either.', { names: ['typescript', 'literals'],
		sample: 'function send(city: string, grams: number) { }\n\nsend(‹city:›"Busan", ‹grams:›250)' }],
	[2, 'Non-literal arguments', 0, 'Other arguments, such as names and expressions. These come together with the literals.', { names: ['typescript', 'all'],
		sample: 'function send(city: string) { }\n\nconst home = "Busan"\nsend(‹city:›home)' }],
	[2, 'Include when argument matches name', 1, 'Also shows the name of a parameter when the argument is a variable of the same name. It needs the names of non-literal arguments.',
		{ keys: ['typescript.inlayHints.parameterNames.suppressWhenArgumentMatchesName'], inverse: true, sample: 'function send(city: string) { }\n\nconst city = "Busan"\nsend(‹city:›city)' }],
	[2, 'Tagged template arguments', 1, 'Values inside a tagged template.', { sample: 'function label(parts: TemplateStringsArray, city: string) { }\n\nconst text = label`To ${‹city:›home}`' }],

	[0, 'Types', 0, typesHelp],
	[1, 'Java', 0, typesHelp, { sample: 'class Office {\n  void start() {\n    var parcels‹types.java.var|: List<Parcel>› = waiting();\n    parcels.forEach(‹Parcel›parcel -> parcel.send());\n  }\n}' }],
	[2, 'Implicit types', 0, 'Local variables declared with var, unless the value already shows the type.', { own: 'types.java.var',
		sample: 'class Office {\n  List<Parcel> waiting() { … }\n\n  void start() {\n    var parcels‹: List<Parcel>› = waiting();\n  }\n}' }],
	[2, 'Lambda parameter types', 1, 'Parameters of a lambda that has no types of its own.', { own: 'types.java.lambda',
		sample: 'void start(List<Parcel> parcels) {\n  parcels.removeIf(‹Parcel›parcel -> parcel.sent());\n}' }],
	[2, 'Method chains', 1, 'What every call returns when a chain of calls stands on several lines.', { own: 'types.java.chains', unique: true,
		sample: 'class Office {\n  String cities(List<Parcel> parcels) {\n    return parcels.stream()‹Stream<Parcel>›\n      .map(Parcel::city)‹Stream<String>›\n      .distinct()‹Stream<String>›\n      .collect(joining(", "));\n  }\n}' }],
	[1, 'Kotlin', 0, 'Shows types in Kotlin.', { sample: 'val cities‹: List<String>› = parcels.map { it.city }' }],
	[2, 'Property types', 0, 'Properties without a type.', { own: 'types.kotlin.property', sample: 'val cities‹: List<String>› = parcels.map { it.city }' }],
	[2, 'Local variable types', 0, 'Variables inside a function.', { own: 'types.kotlin.local', sample: 'fun start() {\n    val parcels‹: List<Parcel>› = waiting()\n}' }],
	[2, 'Function return types', 0, 'Functions that are one expression.', { own: 'types.kotlin.return', sample: 'fun grams(count: Int)‹: Int› = count * 250' }],
	[2, 'Function parameter types', 0, 'Parameters of a lambda.', { own: 'types.kotlin.parameter', sample: 'fun start() {\n    waiting().forEach { parcel‹: Parcel› -> parcel.send() }\n}' }],
	[1, 'Groovy', 1, "Types of local variables declared with 'def' or 'var'.", { sample: 'def start() {\n  def count‹: Integer› = 3\n  var city‹: String› = "Busan"\n}' }],
	[1, 'JavaScript', 1, typesHelp, { sample: 'const grams‹: number› = 250\n\nfunction label()‹: string› { return "Busan" }\n\nparcels.map(parcel‹: Parcel› => parcel.city)' }],
	[2, 'Variables and fields', 1, 'Variables and fields that have no type of their own.', { keys: [scriptTypes('javascript', 'variableTypes'), scriptTypes('javascript', 'propertyDeclarationTypes')],
		sample: 'const grams‹: number› = 250\nlet city‹: string› = label()\n\nclass Parcel {\n  sent‹: boolean› = false\n}' }],
	[2, 'Parameters in parentheses', 1, 'Parameters of a function value written in parentheses. Both rows for parameters change together.', { keys: [scriptTypes('javascript', 'parameterTypes')],
		sample: 'parcels.map((parcel‹: Parcel›) => parcel.city)' }],
	[2, 'Non-parenthesized single parameter', 1, 'A single parameter without parentheses. Both rows for parameters change together.', { keys: [scriptTypes('javascript', 'parameterTypes')],
		sample: 'parcels.map(parcel‹: Parcel› => parcel.city)' }],
	[2, 'Function return types', 1, 'Functions that do not name what they return.', { keys: [scriptTypes('javascript', 'functionLikeReturnTypes')],
		sample: 'function label()‹: string› {\n  return "Busan"\n}\n\nconst sizes = ()‹: number[]› => [250, 900]' }],
	[1, 'TypeScript', 1, typesHelp, { sample: 'const grams‹: number› = 250\n\nfunction label()‹: string› { return "Busan" }\n\nparcels.map(parcel‹: Parcel› => parcel.city)' }],
	[2, 'Variables and fields', 1, 'Variables and fields that have no type of their own.', { keys: [scriptTypes('typescript', 'variableTypes'), scriptTypes('typescript', 'propertyDeclarationTypes')],
		sample: 'const grams‹: number› = 250\nlet city‹: string› = label()\n\nclass Parcel {\n  sent‹: boolean› = false\n}' }],
	[2, 'Include when type matches name', 1, 'Also shows the type of a variable or field that has the name of its type. It needs the types of variables and fields.',
		{ keys: ['typescript.inlayHints.variableTypes.suppressWhenTypeMatchesName'], inverse: true, sample: 'class Parcel { }\n\nconst parcel‹: Parcel› = waiting()[0]' }],
	[2, 'Parameters in parentheses', 1, 'Parameters of a function value written in parentheses. Both rows for parameters change together.', { keys: [scriptTypes('typescript', 'parameterTypes')],
		sample: 'parcels.map((parcel‹: Parcel›) => parcel.city)' }],
	[2, 'Non-parenthesized single parameter', 1, 'A single parameter without parentheses. Both rows for parameters change together.', { keys: [scriptTypes('typescript', 'parameterTypes')],
		sample: 'parcels.map(parcel‹: Parcel› => parcel.city)' }],
	[2, 'Function return types', 1, 'Functions that do not name what they return.', { keys: [scriptTypes('typescript', 'functionLikeReturnTypes')],
		sample: 'function label()‹: string› {\n  return "Busan"\n}\n\nconst sizes = ()‹: number[]› => [250, 900]' }],

	[0, 'Values', 1, 'Shows a value that the code leaves out.'],
	[1, 'Kotlin', 1, 'Shows values in Kotlin.', { sample: 'for (day in 1‹≤›..‹≤›7) {}\nfor (hour in 0‹≤›..<‹<›24) {}' }],
	[2, 'Ranges', 1, 'Whether the ends of a range belong to it.', { sample: 'for (day in 1‹≤›..‹≤›7) {}\nfor (hour in 0‹≤›..<‹<›24) {}\nfor (step in 5‹≥› downTo ‹≥›1) {}' }],
	[2, 'kotlin.time warnings', 1, 'Marks a day counted as 24 hours by kotlin.time.', { sample: 'val week = 7.days‹24 hours each›' }],
	[1, 'Groovy', 1, 'Groovy calls a method that has one parameter without an argument and hands over null. The hint shows that null.', { sample: 'def send(city) { }\nsend(‹null›)' }],
	[1, 'TypeScript', 1, 'Members of an enum that have no value of their own.', { keys: ['typescript.inlayHints.enumMemberValues.enabled'], sample: 'enum Size {\n  Small‹ = 0›,\n  Middle = 5,\n  Large‹ = 6›\n}' }],

	[0, 'Annotations', 0, 'Shows annotations that the code itself does not contain.'],
	[1, 'Java', 0, 'Shows annotations found by analysis and annotations kept in files beside the code.', { boxes: [['Shorten non-null and nullable annotations to !- and ?-suffix respectively', true]],
		sample: 'class Parcel {\n  int length(String‹!› city) {\n    return city.length();\n  }\n}' }],
	[2, 'Inferred annotations', 0, 'Annotations that follow from what a method does, for example that it never returns null or changes nothing.', { sample: '‹@Contract(pure = true)›\nint grams(int count) {\n  return count * 250;\n}' }],
	[2, 'External annotations', 1, 'Annotations that are kept in a file of their own because the code is not to be changed.', { sample: 'class Parcel {\n  ‹@NotNull›\n  final String city;\n}' }],

	[0, 'Method chains', 0, ''],
	[1, 'Kotlin', 0, 'What every call returns when a chain of calls stands on several lines.', { sample: 'fun cities(parcels: List<Parcel>) {\n    parcels.filter { it.sent }‹List<Parcel>›\n        .map { it.city }‹List<String>›\n        .toSet()\n}' }],
	[1, 'JavaScript', 1, '', { sample: 'parcels\n  .filter(parcel => parcel.sent)‹Parcel[]›\n  .map(parcel => parcel.city)‹string[]›\n  .join(", ")' }],
	[1, 'TypeScript', 1, '', { sample: 'parcels\n  .filter(parcel => parcel.sent)‹Parcel[]›\n  .map(parcel => parcel.city)‹string[]›\n  .join(", ")' }],

	[0, 'Lambdas', 0, 'Shows what a lambda takes from around it.'],
	[1, 'Kotlin', 0, 'Shows hints inside Kotlin lambdas.', { sample: 'val grams = { count: Int ->\n    count * 250‹^grams›\n}' }],
	[2, 'Return expressions', 0, 'Marks the expression that a lambda returns.', { sample: 'val grams = { count: Int ->\n    count * 250‹^grams›\n}' }],
	[2, 'Implicit receivers and parameters', 0, "Shows 'this' and 'it' at the start of a lambda.", { sample: 'fun label(city: String) {\n    city.run {‹this: String›\n        println(length)\n    }\n}' }],
	[1, 'Groovy', 1, 'Shows the types of the parameters of a closure.', { sample: 'def each(Consumer<String> action) { }\n\neach { ‹String it ->›\n  println(it)\n}' }],

	[0, 'URL path', 1, urlHelp],
	[1, 'Java', 1, urlHelp], [1, 'Kotlin', 1, urlHelp], [1, 'Gradle Declarative Configuration', 1, urlHelp], [1, 'Groovy', 1, urlHelp],

	[0, 'Other', 1, ''],
	[1, 'Kotlin', 1, ''],
	[2, 'Declarations generated by a Kotlin compiler plugin', 1, 'Shows declarations that a compiler plugin adds.', { boxes: [['Show hidden declarations', false]] }],
	[2, 'Add Ktor plugins', 1, ktorHelp, { sample: 'plugins {\n    id("io.ktor.plugin") version "3.0.0"\n}\n\ndependencies {‹Add Ktor plugins›\n}' }],
	[2, 'Modality changed by a Kotlin compiler plugin', 1, "Shows 'open' where a compiler plugin opens a class."],
	[2, 'Supertype added by a Kotlin compiler plugin', 1, 'Shows a supertype that a compiler plugin adds.'],
	[2, 'Default parameter values', 1, 'Shows the default value of a parameter in a function that overrides another.', { sample: 'open class Office {\n    open fun open(hour: Int = 9) {}\n}\nclass Branch : Office() {\n    override fun open(hour: Int‹ = 9›) {}\n}' }],
	[2, 'Version catalog dependency version', 1, 'Shows which library and version an entry of the version catalog stands for.', { sample: 'dependencies {\n    testImplementation(libs.junit)‹org.junit.jupiter:junit-jupiter:5.11.0›\n}' }],
	[1, 'Dockerfile', 1, ''],
	[2, 'Docker run named stage', 1, 'An icon builds or runs one stage of a Dockerfile.', { sample: 'FROM node:22 AS build\nRUN npm ci\n\nFROM nginx AS site\nCOPY --from=build /app /usr/share/nginx/html' }],
	[1, 'Groovy', 1, ''],
	[2, 'Add Ktor plugins', 1, ktorHelp, { sample: "plugins {\n  id 'io.ktor.plugin' version '3.0.0'\n}\n\ndependencies {‹Add Ktor plugins›\n}" }],
	[1, 'Markdown', 1, ''],
	[2, 'Table inlays', 1, 'Bars beside a table add, move, align and delete its rows and columns.', { sample: '| City  | Parcels |\n|-------|--------:|\n| Busan |      12 |\n| Seoul |      30 |' }],
	[2, 'Workflow cron schedule', 1, 'Says in words when a scheduled workflow runs.'],
	[1, 'XML', 1, ''],
	[2, 'Add Ktor plugins', 1, ktorHelp, { sample: '<dependencies>‹Add Ktor plugins›\n  <dependency>\n    <groupId>io.ktor</groupId>\n    <artifactId>ktor-server-core</artifactId>\n  </dependency>\n</dependencies>' }],
	[2, 'Maven version', 1, 'Shows the version of Maven that a project file belongs to.', { sample: '<project>\n  <modelVersion>4.1.0</modelVersion>‹Maven 4›\n</project>' }],
	[1, 'YAML', 1, ''],
	[2, 'Docker Compose Service Statuses', 1, '', { sample: 'services:\n  site:‹running›\n    image: nginx' }],
	[2, 'Docker Compose Port Actions', 1, '', { sample: 'services:\n  site:\n    image: nginx\n    ports:\n      - "8080:80"‹open in browser›' }],
	[2, 'Inspection descriptions in qodana.yaml', 1, 'Shows what an inspection named in qodana.yaml looks for.'],
];

const joinHelp = (kind: string) => `Shows how many rows of one table match a row of the other at ${kind}.`;
const sqlHint = (name: string) => ({ keys: ['rocketbrain.sql.inlayHints.enabled', `rocketbrain.sql.inlayHints.${name}`] });
const databaseHintLines: readonly HintLine[] = [
	[0, 'Code vision', 1, 'Shows what the project tells about a declaration: who uses it and what depends on it.', { metrics: true }],
	[1, 'LSP Code Lens', 1, 'Shows the code lenses of language servers and extensions.', { keys: ['editor.codeLens'], position: true }],
	[0, 'Parameter names', 1, 'Shows what an argument or a value belongs to.'],
	[1, 'SQL', 1, 'Shows the columns that values belong to, and the names of the arguments in calls of your own functions and procedures.', sqlHint('arguments')],
	[2, 'In INSERT values', 1, 'In INSERT values', sqlHint('insertValues')],
	[2, 'In SELECT expressions', 1, 'Shows at each expression of INSERT INTO … SELECT the column it fills.', sqlHint('insertSelect')], [2, 'For * references', 1, 'For * references'],
	[2, 'For set operations (UNION, INTERSECT, EXCEPT)', 1, 'For set operations (UNION, INTERSECT, EXCEPT)'],
	[0, 'Other', 1, ''],
	[1, 'SQL', 1, ''],
	[2, 'Join cardinality', 1, 'Shows how many rows of one table match a row of the other: one or many on either side.'],
	[3, 'INNER JOIN', 1, joinHelp('an INNER JOIN'), sqlHint('joinInner')], [3, 'LEFT JOIN', 1, joinHelp('a LEFT JOIN'), sqlHint('joinLeft')], [3, 'RIGHT JOIN', 1, joinHelp('a RIGHT JOIN'), sqlHint('joinRight')], [3, 'FULL JOIN', 1, joinHelp('a FULL JOIN'), sqlHint('joinFull')],
	[1, 'Markdown', 1, ''],
	[2, 'Table inlays', 1, 'Bars beside a table add, move, align and delete its rows and columns.', { sample: '| City  | Parcels |\n|-------|--------:|\n| Busan |      12 |\n| Seoul |      30 |' }],
	[2, 'Workflow cron schedule', 1, 'Says in words when a scheduled workflow runs.'],
];
export function inlayHintRows(java: boolean): HintRow[] {
	const roots: HintRow[] = [], open: HintRow[] = [];
	for (const [depth, label, on, help, details = {}] of java ? javaHintLines : databaseHintLines) {
		const parent = depth ? open[depth - 1] : undefined;
		const row: HintRow = { depth, label, on: on === 1, help, details, children: [], parent, id: `${parent?.id ?? ''}/${label}` };
		open.length = depth; open.push(row);
		(parent?.children ?? roots).push(row);
	}
	return roots;
}
export const inlayHintsText = (java: boolean): string => (java ? javaHintLines : databaseHintLines).map(([, label]) => label).join('\n');

type HintState = 'on' | 'off' | 'some';
interface HintValues { value(key: string): unknown; stage(key: string, value: unknown): void }
const hintIsLive = (row: HintRow): boolean => !!(row.details.own || row.details.keys || row.details.names);
const hintOwnState = (row: HintRow, values: HintValues): boolean => {
	const { own, keys, names, inverse } = row.details;
	if (own) return inlayHintOptions(values.value(inlayHintsKey))[own] === true;
	if (keys) return keys.every(key => (values.value(key) === true) !== !!inverse);
	if (names) { const stored = values.value(`${names[0]}.inlayHints.parameterNames.enabled`); return stored === 'all' || stored === 'literals' && names[1] === 'literals'; }
	return row.on;
};
export function inlayHintState(row: HintRow, values: HintValues): HintState {
	const states: HintState[] = row.children.map(child => inlayHintState(child, values));
	if (!states.length || hintIsLive(row)) states.push(hintOwnState(row, values) ? 'on' : 'off');
	return states.every(state => state === 'on') ? 'on' : states.every(state => state === 'off') ? 'off' : 'some';
}
const hintLeaves = (row: HintRow): HintRow[] => [...hintIsLive(row) ? [row] : [], ...row.children.flatMap(hintLeaves)];
export const inlayHintToggles = (row: HintRow): boolean => hintLeaves(row).length > 0;
// A group turns everything under it off while anything there is on, and on again otherwise.
export function toggleInlayHint(row: HintRow, values: HintValues): void {
	const leaves = hintLeaves(row), next = !leaves.some(leaf => hintOwnState(leaf, values)), options: Record<string, unknown> = {};
	for (const { details } of leaves) {
		if (details.own) options[details.own] = next;
		else if (details.names) {
			const key = `${details.names[0]}.inlayHints.parameterNames.enabled`;
			values.stage(key, details.names[1] === 'all' ? next ? 'all' : values.value(key) === 'all' ? 'literals' : values.value(key) : next ? values.value(key) === 'all' ? 'all' : 'literals' : 'none');
		} else if (details.keys) {
			// Turning the INSERT hints off leaves the switch above them alone.
			for (const key of next || details.keys[0] !== 'rocketbrain.sql.inlayHints.enabled' ? details.keys : details.keys.slice(1)) values.stage(key, next !== !!details.inverse);
		}
	}
	if (Object.keys(options).length) values.stage(inlayHintsKey, storedInlayHints(values.value(inlayHintsKey), options));
}

interface InlayHintsContext extends HintValues { content: HTMLElement; java: boolean; layer(): HTMLElement }

export function createInlayHintsPage(host: any, ctx: InlayHintsContext) {
	const element = <K extends keyof HTMLElementTagNameMap>(tag: K, className: string, text?: string): HTMLElementTagNameMap[K] => {
		const item = host.element(tag, className); if (text !== undefined) item.textContent = text; return item;
	};
	const roots = inlayHintRows(ctx.java), open = new Set<string>();
	let selected: string | undefined, scroll = 0, closeChild: (() => void) | undefined;
	const options = () => inlayHintOptions(ctx.value(inlayHintsKey));
	const setOption = (key: string, value: unknown) => ctx.stage(inlayHintsKey, storedInlayHints(ctx.value(inlayHintsKey), { [key]: value }));

	// One pattern in a line; what is empty is left out.
	const excludeDialog = (focus: HTMLElement) => {
		closeChild?.();
		const backdrop = element('div', 'rb-clone-backdrop rb-issue-backdrop'), box = element('div', 'rb-clone-dialog rb-hints-exclude');
		box.setAttribute('role', 'dialog'); box.setAttribute('aria-modal', 'true'); box.setAttribute('aria-label', 'Parameter Name Hints Exclude List');
		const text = element('textarea', 'rb-hints-exclude-text'); text.spellcheck = false; text.setAttribute('aria-label', 'Patterns');
		text.value = (options()[inlayHintExcludeKey] as readonly string[]).join('\n');
		const reset = element('button', 'rb-hints-link rb-hints-exclude-reset', 'Reset'); reset.type = 'button';
		const same = () => { reset.hidden = text.value.trim() === inlayHintExcluded.join('\n'); };
		reset.addEventListener('click', () => { text.value = inlayHintExcluded.join('\n'); same(); text.focus(); });
		text.addEventListener('input', same); same();
		const help = element('div', 'rb-hints-exclude-help');
		for (const line of ['Calls that match a line get no parameter names.', 'A line names a method, its parameters in brackets, or both: *.copy(*, *), (width, height) or demo.Parcel.*',
			'* stands for any text. A constructor has the name of its class.']) help.append(element('div', '', line));
		const status = element('div', 'rb-settings-status rb-hints-exclude-status'); status.setAttribute('role', 'status');
		const ok = element('button', 'rb-clone-button rb-clone-primary', 'OK'), cancel = element('button', 'rb-clone-button', 'Cancel'), buttons = element('div', 'rb-hints-exclude-buttons');
		ok.type = cancel.type = 'button'; buttons.append(ok, cancel);
		const close = () => { backdrop.remove(); closeChild = undefined; if (focus.isConnected) focus.focus(); };
		ok.addEventListener('click', () => {
			const lines = text.value.split('\n').map(line => line.trim()).filter(Boolean);
			const wrong = lines.find(line => line.length > 500 || (line.match(/[()]/g) ?? []).join('') !== (line.includes('(') || line.includes(')') ? '()' : '') || line.includes('(') && !line.endsWith(')'));
			if (wrong !== undefined || lines.length > 1000) { status.textContent = wrong === undefined ? 'The list can have 1,000 lines.' : `This line is not a pattern: ${wrong.slice(0, 80)}`; return; }
			setOption(inlayHintExcludeKey, lines); close();
		});
		cancel.addEventListener('click', close);
		box.addEventListener('keydown', event => { if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); close(); } });
		box.append(element('h3', 'rb-hints-exclude-title', 'Parameter Name Hints Exclude List'), reset, text, help, status, buttons);
		backdrop.append(box); ctx.layer().append(backdrop);
		closeChild = close; text.focus(); text.setSelectionRange(0, 0); text.scrollTop = 0;
	};

	const page = {
		controls: new Map<string, HTMLElement>(), render: () => render(),
		reset: () => { closeChild?.(); selected = undefined; scroll = 0; open.clear(); },
		// The tree stays as it is when the changes are taken back.
		revert: () => closeChild?.(),
	};
	function render() {
		ctx.content.replaceChildren(); page.controls.clear();
		const root = element('div', 'rb-hints'), tree = element('div', 'rb-hints-tree'), side = element('div', 'rb-hints-side');
		tree.setAttribute('role', 'tree'); tree.setAttribute('aria-label', 'Inlay Hints'); tree.tabIndex = 0;
		page.controls.set(inlayHintsKey, tree);
		let visible: { row: HintRow; node: HTMLElement; box: HTMLInputElement }[] = [];

		const position = (key: string | undefined, label: string, value: string, withDefault: boolean) => {
			const select = element('select', 'rb-clone-select rb-hints-select'); select.setAttribute('aria-label', label);
			for (const [name, id] of [...withDefault ? [['Default', 'default']] : [], ['Top', 'top'], ['Right', 'right']]) {
				const option = element('option', '', name); option.value = id; select.append(option);
			}
			select.value = value; select.disabled = !key;
			select.addEventListener('change', () => setOption(key!, select.value));
			return select;
		};
		const spinner = (key: string | undefined, label: string, value: number, lowest: number, highest: number) => {
			const input = element('input', 'rb-settings-input rb-hints-number'); input.type = 'number'; input.min = String(lowest); input.max = String(highest);
			input.value = String(value); input.setAttribute('aria-label', label); input.disabled = !key;
			input.addEventListener('input', () => { const next = Number(input.value); if (input.value && Number.isInteger(next) && next >= lowest && next <= highest) setOption(key!, next); });
			input.addEventListener('change', () => { input.value = String(options()[key!]); });
			return input;
		};
		const line = (className: string, label: string, control: HTMLElement) => { const item = element('div', `rb-hints-line ${className}`); item.append(element('span', 'rb-hints-label', label), control); return item; };
		const sample = (row: HintRow) => {
			const box = element('div', 'rb-hints-sample'), on = inlayHintState(row, ctx) !== 'off';
			box.setAttribute('role', 'textbox'); box.setAttribute('aria-readonly', 'true'); box.setAttribute('aria-label', 'Example'); box.tabIndex = 0;
			const current = options();
			for (const text of row.details.sample!.split('\n')) {
				const code = element('div', 'rb-hints-sample-line');
				for (const part of text.split(/(‹[^›]*›|«[^»]*»)/)) {
					const boxed = /^‹(?:([\w.]+)\|)?(.*)›$/.exec(part), plain = /^«(@?)(.*)»$/.exec(part);
					if (!boxed && !plain) { code.append(part); continue; }
					const hint = element('span', boxed ? 'rb-hints-sample-hint' : 'rb-hints-sample-vision', boxed ? boxed[2] : plain![2]);
					if (plain?.[1]) hint.prepend(element('span', 'codicon codicon-person'));
					// A hint that is off is struck through.
					hint.classList.toggle('rb-hints-sample-off', !(on && (!boxed?.[1] || current[boxed[1]] === true)));
					code.append(hint);
				}
				box.append(code);
			}
			return box;
		};
		const showSide = () => {
			const row = visible.find(item => item.row.id === selected)?.row;
			side.replaceChildren();
			if (!row) return;
			const { details } = row, current = options(), key = details.own;
			const help = element('div', 'rb-hints-help', row.help);
			side.append(help);
			if (details.metrics) {
				const live = ctx.java;
				side.append(line('rb-hints-metric', 'Default position for metrics:', position(live ? 'vision.position' : undefined, 'Default position for metrics:', live ? String(current['vision.position']) : 'top', false)),
					line('rb-hints-metric', 'Visible metrics above declaration:', spinner(live ? 'vision.above' : undefined, 'Visible metrics above declaration:', live ? Number(current['vision.above']) : 5, 0, 100)),
					line('rb-hints-metric', 'Visible metrics next to declaration:', spinner(live ? 'vision.beside' : undefined, 'Visible metrics next to declaration:', live ? Number(current['vision.beside']) : 5, 0, 100)));
			}
			if (details.position) {
				const own = key?.startsWith('vision.') ? `${key}.position` : undefined;
				side.append(line('rb-hints-position', 'Position', position(own, 'Position', own ? String(current[own]) : 'default', true)));
			}
			if (details.unique) side.append(line('rb-hints-unique', 'Minimum number of unique types to show hints:', spinner('types.java.chains.unique', 'Minimum number of unique types to show hints:', Number(current['types.java.chains.unique']), 1, 100)));
			for (const [name, on, title] of details.boxes ?? []) {
				const label = element('label', 'rb-hints-box-line'), box = element('input', 'rb-postfix-box'); box.type = 'checkbox'; box.checked = on; box.disabled = true;
				if (title) label.title = title;
				label.append(box, element('span', '', name)); side.append(label);
			}
			if (details.exclude) {
				const link = element('button', 'rb-hints-link rb-hints-exclude-link', 'Exclude list…'); link.type = 'button'; link.disabled = key !== 'params.java';
				link.addEventListener('click', () => excludeDialog(link));
				side.append(link);
			}
			if (details.sample) side.append(sample(row));
		};
		const select = (id: string | undefined) => {
			selected = id;
			for (const item of visible) item.node.setAttribute('aria-selected', String(item.row.id === id));
			showSide();
		};
		const toggle = (row: HintRow) => { if (inlayHintToggles(row)) toggleInlayHint(row, ctx); renderTree(); };
		const renderTree = () => {
			tree.replaceChildren(); visible = [];
			const add = (row: HintRow) => {
				const node = element('div', 'rb-hints-row'), shown = open.has(row.id), state = inlayHintState(row, ctx);
				node.setAttribute('role', 'treeitem'); node.setAttribute('aria-level', String(row.depth + 1)); node.setAttribute('aria-label', row.label); node.title = row.label;
				node.style.paddingLeft = `${12 + row.depth * 19}px`;
				const twisty = element('span', `rb-hints-twisty${row.children.length ? ` codicon codicon-chevron-${shown ? 'down' : 'right'}` : ''}`); twisty.setAttribute('aria-hidden', 'true');
				if (row.children.length) {
					node.setAttribute('aria-expanded', String(shown));
					twisty.addEventListener('click', () => { if (shown) open.delete(row.id); else open.add(row.id); renderTree(); });
				}
				const box = element('input', 'rb-postfix-box'); box.type = 'checkbox'; box.tabIndex = -1; box.setAttribute('aria-label', row.label);
				box.checked = state === 'on'; box.indeterminate = state === 'some'; box.disabled = !inlayHintToggles(row);
				box.addEventListener('change', () => toggle(row));
				node.append(twisty, box, element('span', 'rb-hints-name', row.label));
				node.addEventListener('mousedown', () => select(row.id));
				node.addEventListener('dblclick', event => { if (row.children.length && event.target !== box && event.target !== twisty) twisty.click(); });
				tree.append(node); visible.push({ row, node, box });
				if (shown) row.children.forEach(add);
			};
			roots.forEach(add);
			tree.scrollTop = scroll;
			select(visible.some(item => item.row.id === selected) ? selected : undefined);
		};
		const reveal = (node: HTMLElement) => {
			const view = tree.getBoundingClientRect(), box = node.getBoundingClientRect();
			if (box.top < view.top) tree.scrollTop -= view.top - box.top;
			else if (box.bottom > view.top + tree.clientHeight) tree.scrollTop += box.bottom - view.top - tree.clientHeight;
		};
		tree.addEventListener('keydown', event => {
			const at = visible.findIndex(item => item.row.id === selected), current = visible[at];
			const go = (index: number) => { const next = visible[Math.max(0, Math.min(visible.length - 1, index))]; if (next) { select(next.row.id); reveal(next.node); } };
			if (event.key === ' ' && current) toggle(current.row);
			else if (event.key === 'ArrowDown') go(at + 1);
			else if (event.key === 'ArrowUp') go(at < 0 ? 0 : at - 1);
			else if (event.key === 'Home') go(0);
			else if (event.key === 'End') go(visible.length - 1);
			else if (event.key === 'ArrowRight' && current) {
				if (current.row.children.length && !open.has(current.row.id)) { open.add(current.row.id); renderTree(); } else if (current.row.children.length) go(at + 1);
			} else if (event.key === 'ArrowLeft' && current) {
				if (open.has(current.row.id)) { open.delete(current.row.id); renderTree(); } else if (current.row.parent) go(visible.findIndex(item => item.row === current.row.parent));
			} else return;
			event.preventDefault();
		});
		tree.addEventListener('scroll', () => { scroll = tree.scrollTop; });
		root.append(tree, side); ctx.content.append(element('h3', 'rb-settings-heading', 'Editor › Inlay Hints'), root);
		renderTree();
	}
	return page;
}
// END ROCKETBRAIN INLAY HINTS PAGE
