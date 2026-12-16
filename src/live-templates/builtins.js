'use strict';

// Rocketbrain's own live templates under the abbreviations of IntelliJ IDEA's Java group and DataGrip's SQL group. What each one
// writes was rebuilt from what the originals put into an editor (docs/desktop-03240-live-templates.md); descriptions are ours.
// A text is written with four spaces per step. $END$: where the caret ends. $SELECTION$: the code that is surrounded.

const v = (name, expression = '', more = {}) => ({ name, expression, default: '', skip: false, ...more });
const found = { skip: true };
const java = (abbreviation, description, text, contexts, variables = [], more = {}) => ({ group: 'Java', abbreviation, description, text, contexts: contexts.map(item => `java.${item}`), variables, reformat: true, staticImport: false, shorten: true, ...more });
const body = lines => lines.join('\n');
const STATEMENT = ['statement'], BOTH = ['statement', 'expression'], MAIN = 'Instance \'main\' methods for';

const JAVA = [
  java('main', 'A main method', body(['void main() {', '    $END$', '}']), ['main.compact'], [], { group: `Java//${MAIN} implicitly declared classes` }),
  java('maina', 'A main method with the arguments', body(['void main(String[] args) {', '    $END$', '}']), ['main.compact'], [], { group: `Java//${MAIN} implicitly declared classes` }),
  java('psvm', 'A main method', body(['void main() {', '    $END$', '}']), ['main.compact'], [], { group: `Java//${MAIN} implicitly declared classes` }),
  java('psvma', 'A main method with the arguments', body(['void main(String[] args) {', '    $END$', '}']), ['main.compact'], [], { group: `Java//${MAIN} implicitly declared classes` }),
  java('main', 'A static main method', body(['static void main() {', '    $END$', '}']), ['main.instance'], [], { group: `Java//${MAIN} normal classes` }),
  java('maina', 'A static main method with the arguments', body(['static void main(String[] args) {', '    $END$', '}']), ['main.instance'], [], { group: `Java//${MAIN} normal classes` }),
  java('psvm', 'A static main method', body(['static void main() {', '    $END$', '}']), ['main.instance'], [], { group: `Java//${MAIN} normal classes` }),
  java('psvma', 'A static main method with the arguments', body(['static void main(String[] args) {', '    $END$', '}']), ['main.instance'], [], { group: `Java//${MAIN} normal classes` }),
  java('C', 'Put the code into a Callable', body(['java.util.concurrent.Callable<$TYPE$> callable = new java.util.concurrent.Callable<$TYPE$>() {', '    public $TYPE$ call() throws Exception {', '        $SELECTION$', '        $END$', '    }', '};']), STATEMENT,
    [v('TYPE', '', { default: '"Object"' })]),
  java('else-if', 'One more branch of an if', body(['else if ($CONDITION$) {', '    $END$', '}']), ['else'], [v('CONDITION')]),
  java('fori', 'Count with an index', body(['for (int $INDEX$ = 0; $INDEX$ < $LIMIT$; $INDEX$++) {', '    $END$', '}']), STATEMENT, [v('INDEX', 'suggestIndexName()'), v('LIMIT')]),
  java('geti', 'A getInstance method for a singleton', body(['public static $CLASS$ getInstance() {', '    return $VALUE$;', '}$END$']), ['declaration'], [v('CLASS', 'className()', found), v('VALUE')]),
  java('ifn', 'Do something when a value is null', body(['if ($VALUE$ == null) {', '    $END$', '}']), STATEMENT, [v('VALUE', 'variableOfType("Object")')]),
  java('inn', 'Do something when a value is not null', body(['if ($VALUE$ != null) {', '    $END$', '}']), STATEMENT, [v('VALUE', 'variableOfType("Object")')]),
  java('inst', 'Ask for the type of a value and cast it', body(['if ($VALUE$ instanceof $TYPE$) {', '    $TYPE$ $NAME$ = ($TYPE$) $VALUE$;', '    $END$', '}']), STATEMENT,
    [v('VALUE', 'variableOfType("")'), v('TYPE', 'expressionType(VALUE)', { default: '"Object"' }), v('NAME', 'suggestVariableName()')]),
  java('iop', 'Print a line with the class IO', 'IO.println($END$);', ['io']),
  java('ior', 'Read a line with the class IO', 'IO.readln($END$);', ['io']),
  java('itar', 'Loop over an array with an index', body(['for (int $INDEX$ = 0; $INDEX$ < $ARRAY$.length; $INDEX$++) {', '    $TYPE$ $ITEM$ = $ARRAY$[$INDEX$];', '    $END$', '}']), STATEMENT,
    [v('INDEX', 'suggestIndexName()'), v('ARRAY', 'arrayVariable()', { default: '"array"' }), v('TYPE', 'componentTypeOf(ARRAY)', { default: '"Object"', skip: true }), v('ITEM', 'suggestVariableName()')]),
  java('itco', 'Loop over a collection with an iterator', body(['for (java.util.Iterator<$TYPE$> $ITERATOR$ = $ITEMS$.iterator(); $ITERATOR$.hasNext(); ) {', '    $TYPE$ $ITEM$ = $ITERATOR$.next();', '    $END$', '}']), STATEMENT,
    [v('ITERATOR', 'suggestVariableName()', { default: '"iterator"' }), v('ITEMS', 'variableOfType("java.util.Collection")', { default: '"collection"' }), v('TYPE', 'typeParameterOf(ITEMS)', { default: '"Object"' }), v('ITEM', 'suggestVariableName()')]),
  java('iten', 'Loop over an Enumeration', body(['while ($ITEMS$.hasMoreElements()) {', '    $TYPE$ $ITEM$ = $ITEMS$.nextElement();', '    $END$', '}']), STATEMENT,
    [v('ITEMS', 'variableOfType("java.util.Enumeration")', { default: '"enumeration"' }), v('TYPE', 'typeParameterOf(ITEMS)', { default: '"Object"' }), v('ITEM', 'suggestVariableName()')]),
  java('iter', 'Loop over a collection or an array', body(['for ($TYPE$ $ITEM$ : $ITEMS$) {', '    $END$', '}']), STATEMENT,
    [v('ITEMS', 'iterableVariable()'), v('TYPE', 'iterableComponentType(ITEMS)', { default: '"Object"', skip: true }), v('ITEM', 'suggestVariableName()')]),
  java('itit', 'Loop over an Iterator', body(['while ($ITEMS$.hasNext()) {', '    $TYPE$ $ITEM$ = $ITEMS$.next();', '    $END$', '}']), STATEMENT,
    [v('ITEMS', 'variableOfType("java.util.Iterator")', { default: '"iterator"' }), v('TYPE', 'typeParameterOf(ITEMS)', { default: '"Object"' }), v('ITEM', 'suggestVariableName()')]),
  java('itli', 'Loop over a list with an index', body(['for (int $INDEX$ = 0; $INDEX$ < $LIST$.size(); $INDEX$++) {', '    $TYPE$ $ITEM$ = $LIST$.get($INDEX$);', '    $END$', '}']), STATEMENT,
    [v('INDEX', 'suggestIndexName()'), v('LIST', 'variableOfType("java.util.List")', { default: '"list"' }), v('TYPE', 'typeParameterOf(LIST)', { default: '"Object"' }), v('ITEM', 'suggestVariableName()')]),
  java('itm', 'Loop over the keys and values of a map', body(['for (java.util.Map.Entry<$KEY_TYPE$, $VALUE_TYPE$> $ENTRY$ : $MAP$.entrySet()) {', '    $KEY_TYPE$ $KEY$ = $ENTRY$.getKey();', '    $VALUE_TYPE$ $VALUE$ = $ENTRY$.getValue();', '    $END$', '}']), STATEMENT,
    [v('MAP', 'variableOfType("java.util.Map")', { default: '"map"' }), v('KEY_TYPE', 'typeParameterOf(MAP, 0)', { default: '"Object"', skip: true }), v('VALUE_TYPE', 'typeParameterOf(MAP, 1)', { default: '"Object"', skip: true }),
      v('ENTRY', 'suggestVariableName()', { default: '"entry"' }), v('KEY', 'suggestVariableName()', { default: '"key"' }), v('VALUE', 'suggestVariableName()', { default: '"value"' })]),
  java('ittok', 'Loop over the parts of a text', body(['for (java.util.StringTokenizer $PARTS$ = new java.util.StringTokenizer($TEXT$); $PARTS$.hasMoreTokens(); ) {', '    String $ITEM$ = $PARTS$.nextToken();', '    $END$', '}']), STATEMENT,
    [v('PARTS', 'suggestVariableName()', { default: '"tokenizer"' }), v('TEXT', 'variableOfType("String")'), v('ITEM', 'suggestVariableName()')]),
  java('lazy', 'Make a value when it is first needed', body(['if ($VALUE$ == null) {', '    $VALUE$ = new $TYPE$($END$);', '}']), STATEMENT, [v('VALUE', 'variableOfType("")'), v('TYPE', 'expressionType(VALUE)')]),
  java('lst', 'The last element of an array', '$ARRAY$[$ARRAY$.length - 1]$END$', ['expression'], [v('ARRAY', 'arrayVariable()', { default: '"array"' })]),
  java('main', 'A main method', body(['public static void main(String[] args) {', '    $END$', '}']), ['main']),
  java('mn', 'Keep the smaller one of two numbers', '$NUMBER$ = Math.min($NUMBER$, $OTHER$);$END$', STATEMENT, [v('NUMBER', 'variableOfType("double")'), v('OTHER')]),
  java('mx', 'Keep the greater one of two numbers', '$NUMBER$ = Math.max($NUMBER$, $OTHER$);$END$', STATEMENT, [v('NUMBER', 'variableOfType("double")'), v('OTHER')]),
  java('prsf', 'A private constant', 'private static final $END$', ['declaration']),
  java('psf', 'A public constant', 'public static final $END$', ['declaration']),
  java('psfi', 'A public int constant', 'public static final int $END$', ['declaration']),
  java('psfs', 'A public String constant', 'public static final String $END$', ['declaration']),
  java('psvm', 'A main method', body(['public static void main(String[] args) {', '    $END$', '}']), ['main']),
  java('ritar', 'Loop over an array from its end', body(['for (int $INDEX$ = $ARRAY$.length - 1; $INDEX$ >= 0; $INDEX$--) {', '    $TYPE$ $ITEM$ = $ARRAY$[$INDEX$];', '    $END$', '}']), STATEMENT,
    [v('INDEX', 'suggestIndexName()'), v('ARRAY', 'arrayVariable()', { default: '"array"' }), v('TYPE', 'componentTypeOf(ARRAY)', { default: '"Object"', skip: true }), v('ITEM', 'suggestVariableName()')]),
  java('RL', 'Hold the read lock around the code', body(['$LOCK$.readLock().lock();', 'try {', '    $SELECTION$$END$', '} finally {', '    $LOCK$.readLock().unlock();', '}']), STATEMENT, [v('LOCK', 'variableOfType("java.util.concurrent.locks.ReadWriteLock")')]),
  java('serr', 'Print a line to System.err', 'System.err.println($END$);', STATEMENT),
  java('serrc', 'System.err::println as a function', 'System.err::println$END$', ['consumer']),
  java('souf', 'Print a formatted text to System.out', 'System.out.printf("$END$");', STATEMENT),
  java('sout', 'Print a line to System.out', 'System.out.println($END$);', STATEMENT),
  java('soutc', 'System.out::println as a function', 'System.out::println$END$', ['consumer']),
  java('soutm', 'Print the names of the class and the method', 'System.out.println("$CLASS$.$METHOD$");$END$', STATEMENT, [v('CLASS', 'className()', found), v('METHOD', 'methodName()', found)]),
  java('soutp', 'Print the parameters of the method with their values', 'System.out.println($PARAMETERS$);$END$', STATEMENT, [v('PARAMETERS', 'parametersAsText()', found)]),
  java('soutv', 'Print a value with its name', 'System.out.println("$TEXT$ = " + $VALUE$);$END$', STATEMENT, [v('VALUE', 'variableOfType("")', { default: '"expression"' }), v('TEXT', 'escapeString(VALUE)', found)]),
  java('St', 'String', 'String ', ['statement', 'declaration']),
  java('thr', 'Throw a new exception', 'throw new ', STATEMENT),
  java('toar', 'Put a collection into an array', '$ITEMS$.toArray(new $TYPE$[0])$END$', ['expression'], [v('TYPE', 'componentTypeOf(expectedType())', { default: '"Object"' }), v('ITEMS', 'variableOfType("java.util.Collection")', { default: '"collection"' })]),
  java('WL', 'Hold the write lock around the code', body(['$LOCK$.writeLock().lock();', 'try {', '    $SELECTION$$END$', '} finally {', '    $LOCK$.writeLock().unlock();', '}']), STATEMENT, [v('LOCK', 'variableOfType("java.util.concurrent.locks.ReadWriteLock")')]),
  // The popup of Surround with Live Template lists it last.
  java('I', 'Loop over the selected value', body(['for ($TYPE$ $ITEM$ : $SELECTION$) {', '    $END$', '}']), STATEMENT, [v('TYPE', 'iterableComponentType(SELECTION)', { default: '"Object"', skip: true }), v('ITEM', 'suggestVariableName()')]),
];

const sql = (abbreviation, description, text, contexts, variables) => ({ group: 'SQL', abbreviation, description, text, contexts, variables, reformat: true, staticImport: false, shorten: true });
const table = v('table', 'complete()'), ANY = ['sql.statement'], WITH_MONGO = [...ANY, 'sql.statement:MongoDB'], QUERY = ['sql.query'], dialects = names => names.map(name => `sql.query:${name}`);
const SQL = [
  sql('col', 'A column of a table', '$col$ $type$ $null$$END$', ['sql'], [v('col', '', { default: '"col"' }), v('type', '', { default: '"int"' }), v('null', '', { default: '"not null"' })]),
  sql('del', 'Delete rows', body(['delete', 'from $table$', 'where $END$;']), ANY, [table]),
  sql('first', 'The first rows of a table', body(['select *', 'from $table$', 'fetch first $size$ rows only$END$;']), dialects(['Apache Derby', 'IBM Db2']), [table, v('size')]),
  sql('ins', 'Insert a row', body(['insert into $table$ ($columns$)', 'values ($END$);']), ANY, [table, v('columns', 'complete()')]),
  sql('joinab', 'Two tables joined', 'select * from $left$ a join $right$ b on $condition$$END$;', QUERY, [v('left', 'complete()'), v('right', 'complete()'), v('condition', 'complete()')]),
  sql('lim', 'The first rows of a table', body(['select *', 'from $table$', 'limit $size$$END$;']), QUERY, [table, v('size')]),
  sql('sel', 'All rows of a table', body(['select *', 'from $table$$END$;']), QUERY, [table]),
  sql('selc', 'Count the rows that meet a condition', body(['select count(*)', 'from $table$ $alias$', 'where $alias$.$END$;']), QUERY, [table, v('alias', 'aliasOf(table)', { default: '"alias"' })]),
  sql('selw', 'The rows that meet a condition', body(['select *', 'from $table$ $alias$', 'where $alias$.$END$;']), QUERY, [table, v('alias', 'aliasOf(table)', { default: '"alias"' })]),
  sql('tab', 'A new table', body(['create table $table$', '(', '    $col$ $type$ $null$$END$', ');']), WITH_MONGO, [v('table', '', { default: '"new_table"' }), v('col', '', { default: '"col"' }), v('type', '', { default: '"int"' }), v('null', '', { default: '"not null"' })]),
  sql('top', 'The first rows of a table', body(['select top $size$ *', 'from $table$$END$;']), dialects(['Azure SQL Database', 'Azure Synapse Analytics', 'Microsoft SQL Server']), [v('size'), table]),
  sql('toprow', 'The first rows of a table', body(['select *', 'from $table$', 'where rownum <= $size$$END$;']), dialects(['Oracle']), [table, v('size')]),
  sql('upd', 'Change values in a table', body(['update $table$', 'set $col$ = $value$', 'where $END$;']), WITH_MONGO, [table, v('col', 'complete()'), v('value')]),
  sql('view', 'A new view', body(['create view $view$ as', 'select *', 'from $table$$END$;']), ANY, [v('view', '', { default: '"new_view"' }), table]),
];

const BUILTINS = [...JAVA, ...SQL].map(item => Object.freeze({ ...item, expandWith: 'default', isBuiltin: true }));
/** A template is known by its group and its abbreviation. */
const keyOf = template => `${template.group}/${template.abbreviation}`;

module.exports = { BUILTINS, keyOf };
