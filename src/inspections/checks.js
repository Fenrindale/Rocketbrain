'use strict';

// Which inspections of the Inspections page Rocketbrain really runs, and where their problems come from. The names and identifiers
// are in catalog.json; the descriptions here are Rocketbrain's own. A problem is known by the tool that reports it and its number:
//   java      the Java engine's problem numbers, under the compiler option that switches them on
//   script    the numbers of the JavaScript and TypeScript service; imports: the same number on an import belongs to another row
//   css, json, markdown, sql, own: the codes those checks give
//   inspector  Rocketbrain's own Java inspector, which runs over the sources of a scope
// An inspection that is not here has no check and keeps the mark the original shows.

const { PROJECT_CHECKS } = require('./project-checks');

const CHECKS = Object.freeze({
  // Those of the Java inspector (project-checks.js). Some inspections below get problems from it too.
  ...Object.fromEntries(Object.entries(PROJECT_CHECKS).map(([id, help]) => [id, { help, inspector: true }])),
  // Java › Declaration redundancy, Imports, Verbose or redundant code constructs
  UNUSED_IMPORT: { help: 'Reports imports that the file does not need.', java: { unusedImport: [268435844] } },
  unused: { help: 'Reports local variables, parameters, type parameters and private members that nothing uses.',
    java: { unusedLocal: [536870973], unusedParameter: [536870974], unusedPrivateMember: [553648135, 570425421, 603979894, 603979910],
      unusedTypeParameter: [16777877], unusedLambdaParameter: [536871193] } },
  UnusedLabel: { help: 'Reports labels that no break or continue refers to.', java: { unusedLabel: [536871111] } },
  AccessStaticViaInstance: { help: 'Reports static fields and methods that are reached through an object. The name of the class says more clearly what is meant.',
    java: { staticAccessReceiver: [570425420, 603979893] } },
  RedundantThrows: { help: 'Reports exceptions in a throws clause that the code never throws. Methods that override another are left out.',
    java: { unusedDeclaredThrownException: [536871097, 536871098] } },
  SillyAssignment: { help: 'Reports assignments that give a variable the value it already has, such as x = x.', java: { noEffectAssignment: [536871090] } },
  RedundantSuppression: { help: 'Reports names in @SuppressWarnings that have nothing to suppress.', java: { unusedWarningToken: [536871547] } },
  RedundantCast: { help: 'Reports casts to a type that the expression already has.', java: { unnecessaryTypeCheck: [553648309] } },
  RedundantTypeArguments: { help: 'Reports type arguments given to a method or constructor that takes none.',
    java: { unusedTypeArgumentsForMethodInvocation: [67109443, 67109524] } },
  UnreachableCatch: { help: 'Reports catch sections that an earlier catch section already covers.', java: { hiddenCatchBlock: [16777381] } },
  // Java › Code style issues, Control flow issues
  UnnecessarySemicolon: { help: 'Reports semicolons that end nothing.', java: { emptyStatement: [536871092] } },
  UnqualifiedFieldAccess: { help: "Reports fields of the same object that are used without 'this.' in front.", java: { unqualifiedFieldAccess: [570425423] } },
  ConfusingElse: { help: "Reports an 'else' after a branch that always leaves the method or the loop. The code under it needs no 'else'.",
    java: { unnecessaryElse: [536871101] } },
  FallthruInSwitchStatement: { help: "Reports branches of a 'switch' that run on into the next one.", java: { fallthroughCase: [536871106] } },
  SwitchStatementsWithoutDefault: { help: "Reports 'switch' statements that have no 'default' branch.", java: { missingDefaultCase: [536871678, 536871679] } },
  EnumSwitchStatementWhichMissesCases: { help: "Reports 'switch' statements over an enum that leave out some of its constants.",
    java: { incompleteEnumSwitch: [33555193, 33555200, 33556157] } },
  // Java › Assignment issues, Data flow, Probable bugs
  AssignmentUsedAsCondition: { help: "Reports an assignment where a condition is expected. Often '==' was meant.",
    java: { possibleAccidentalBooleanAssignment: [536871091] } },
  AssignmentToMethodParameter: { help: 'Reports assignments to the parameters of a method.', java: { parameterAssignment: [536870971] } },
  DataFlowIssue: { help: 'Follows the values through a method and reports where a null value would end in an exception.',
    java: { nullReference: [536871363, 536871373, 536871584],
      potentialNullReference: [33555356, 536871364, 536871371, 536871585, 536871831, 536871863, 536871864] } },
  ConstantValue: { help: 'Follows the values through a method and reports conditions that always have the same result.',
    java: { redundantNullCheck: [2099062, 536871365, 536871366, 536871367, 536871368, 536871369, 536871370, 536871582, 536871583, 536871832, 536871843,
      536871844, 536871848, 536871849, 536871850, 536871853, 536871854, 536871856, 536871857], unnecessaryTypeCheck: [553648311] } },
  ExpressionComparedToItself: { help: 'Reports comparisons whose two sides are the same expression.', java: { comparingIdentical: [536871123] } },
  EmptyStatementBody: { help: "Reports 'if', 'else' and loops with nothing to do in them.", java: { emptyStatement: [553648316] }, own: ['emptyIf'] },
  EqualsBetweenInconvertibleTypes: { help: "Reports 'equals()' between types that can never be equal.", java: { unlikelyEqualsArgumentType: [1201] } },
  SuspiciousMethodCalls: { help: 'Reports calls such as contains() and remove() on a collection with an argument that the collection cannot hold.',
    java: { unlikelyCollectionMethodArgumentType: [1200] } },
  EqualsAndHashcode: { help: "Reports classes that define only one of 'equals()' and 'hashCode()'.", java: { missingHashCodeMethod: [16777548] } },
  ImplicitArrayToString: { help: 'Reports character arrays joined to a text, which shows the address of the array instead of its content.',
    java: { noImplicitStringConversion: [536871063] } },
  NullArgumentToVariableArgMethod: { help: 'Reports a null or an array given to a method with a variable number of arguments, where it is unclear whether one argument or all of them are meant.',
    java: { varargsArgumentNeedCast: [67109665, 134218530] } },
  ResultOfObjectAllocationIgnored: { help: 'Reports objects that are created and never used.', java: { unusedObjectAllocation: [536871060] } },
  StaticFieldReferenceOnSubclass: { help: 'Reports static fields reached through a subclass of the class that declares them.', java: { indirectStaticAccess: [570425422] } },
  StaticCallOnSubclass: { help: 'Reports static methods called through a subclass of the class that declares them.', java: { indirectStaticAccess: [603979895] } },
  InnerClassReferencedViaSubclass: { help: 'Reports inner classes reached through a subclass of the class that declares them.', java: { indirectStaticAccess: [553648146] } },
  UnreachableCode: { help: 'Reports statements that can never run.', java: { deadCode: [536871061] } },
  // Java › Error handling, Resource management
  CatchMayIgnoreException: { help: 'Reports catch sections that are empty, so that the exception goes unnoticed.', own: ['emptyCatch'] },
  EmptyFinallyBlock: { help: "Reports 'finally' sections with nothing in them.", own: ['emptyFinally'] },
  FinallyBlockCannotCompleteNormally: { help: "Reports 'finally' sections that always leave with 'return', 'throw' or a jump. An exception on its way is lost there.",
    java: { finallyBlockNotCompletingNormally: [536871096] } },
  AutoCloseableResource: { help: "Reports resources that are opened outside a 'try' with resources and may stay open.",
    java: { unclosedCloseable: [536871799, 536871800], potentiallyUnclosedCloseable: [536871797, 536871798], explicitlyClosedAutoCloseable: [536871801] } },
  // Java › Code maturity, Compiler issues, language level
  Deprecation: { help: 'Reports the use of classes, methods and fields that are marked as deprecated.',
    java: { deprecation: [8390037, 8390038, 16777221, 16778621, 33554505, 33555840, 67108967, 67109276, 67110270, 67110271, 67110273, 134217861] } },
  MarkedForRemoval: { help: 'Reports the use of classes, methods and fields that a coming version removes.',
    java: { terminalDeprecation: [8390039, 8390040, 16778616, 16778626, 33555835, 33555845, 67110265, 67110266, 67110268, 67110275, 67110276, 67110278] } },
  UNCHECKED_WARNING: { help: 'Reports code where the compiler cannot check generic types.',
    java: { uncheckedTypeOperation: [16777746, 16777747, 16777748, 16777752, 16777761, 16777785, 16777786, 16777801, 67109423, 67109438] } },
  SafeVarargsDetector: { help: 'Reports methods with a variable number of arguments of a generic type, whose callers get an unchecked warning.',
    java: { uncheckedTypeOperation: [67109670] } },
  PreviewFeature: { help: 'Reports the use of language features and classes that Java only offers as a preview.', java: { reportPreviewFeatures: [4195408, 4195412] } },
  RawUseOfParameterizedType: { help: 'Reports generic classes used without their type arguments.', java: { rawTypeReference: [16777788] } },
  Convert2Diamond: { help: "Reports type arguments of 'new' that the compiler can work out, so that <> is enough.",
    java: { redundantSpecificationOfTypeArguments: [16778100] } },
  JavaRequiresAutoModule: { help: 'Reports a module that needs a library whose module name comes from its file name.', java: { unstableAutoModuleName: [8390069] } },
  // Java › Inheritance issues, Abstraction issues, Naming, Visibility
  MissingOverrideAnnotation: { help: 'Reports methods that override or implement another one without @Override.', java: { missingOverrideAnnotation: [67109491, 67109500] } },
  RedundantImplements: { help: 'Reports interfaces that a superclass or another interface already brings along.', java: { redundantSuperinterface: [16777547] } },
  ExtendsAnnotation: { help: 'Reports classes and interfaces that extend or implement an annotation.', java: { annotationSuperInterface: [16777842] } },
  TypeParameterExtendsFinalClass: { help: "Reports type parameters bounded by a 'final' class, which nothing else can stand for.", java: { finalParameterBound: [16777753] } },
  InterfaceMethodClashesWithObject: { help: "Reports interface methods that no class can implement because they clash with a method of 'Object'.",
    java: { incompatibleNonInheritedInterfaceMethod: [67109277, 67109278] } },
  MethodNameSameAsClassName: { help: 'Reports methods with the name of their class, which look like a constructor.', java: { methodWithConstructorName: [67108974] } },
  MethodOverridesInaccessibleMethodOfSuper: { help: 'Reports methods with the signature of a superclass method that is not visible there and so is not overridden.',
    java: { overridingPackageDefaultMethod: [67109274] } },
  LocalVariableHidingMemberVariable: { help: 'Reports local variables with the name of a field.', java: { localVariableHiding: [570425435] } },
  ParameterHidingMemberVariable: { help: 'Reports parameters with the name of a field. Constructors and setters are left out.', java: { localVariableHiding: [536871007] } },
  AnonymousClassVariableHidesContainingMethodVariable: { help: 'Reports variables in an anonymous or local class with the name of a variable of the method around it.',
    java: { localVariableHiding: [536871002, 536871006], fieldHiding: [570425436] } },
  FieldHidesSuperclassField: { help: 'Reports fields with the name of a field of a superclass.', java: { fieldHiding: [570425437] } },
  TypeParameterHidesVisibleType: { help: 'Reports type parameters with the name of a class that is visible there.', java: { typeParameterHiding: [16777249, 16777787, 16777792, 16777793] } },
  // Java › Javadoc, Internationalization, Performance, Serialization, Threading
  MissingDeprecatedAnnotation: { help: 'Reports declarations that only their Javadoc calls deprecated.', java: { missingDeprecatedAnnotation: [536871540, 536871541, 536871542] } },
  MissingJavadoc: { help: 'Reports declarations that can be used from outside and have no Javadoc.', java: { missingJavadocComments: [-1610612250] } },
  JavadocReference: { help: 'Reports names in Javadoc that lead to no class, method or field.',
    java: { invalidJavadoc: [-2130704982, -1610612271, -1610612270, -1610612269, -1610612268, -1610612248, -1610612247, -1610612246, -1610612244, -1610612243, -1610612242,
      -1610612240, -1610612239, -1610612238, -1610612236, -1610612235, -1610612234, -1610612233, -1610612232, -1610612231, -1610612229, -1610612228, -1610612227,
      -1610612226, -1610612225, -1610611886, -1610611885, -1610611884, -1610611883, -1610611882, -1610611881, -1610611880, -1610611879, -1610611878, -1610611877] } },
  JavadocDeclaration: { help: 'Reports tags in Javadoc that are wrong, empty or given twice.',
    java: { invalidJavadoc: [-1610612274, -1610612273, -1610612272, -1610612267, -1610612266, -1610612264, -1610612263, -1610612262, -1610612260, -1610612258, -1610612257,
      -1610612256, -1610612255, -1610612254, -1610612253, -1610612252, -1610612251, -1610612249, -1610612224, -1610612223, -1610612221, -1610612220, -1610612219,
      -1610612218, -1610612217, -1610610935, -1610610934, -1610610933, -1610610932, -1610610930, -1610610929, -1610610928, -1610610927, -1610610926, -1610610924,
      -1610610923, -1610610922, -1610610921, -1610610920, -1610610919] } },
  HardCodedStringLiteral: { help: 'Reports texts written into the code, which cannot be translated there.', java: { nonExternalizedStringLiteral: [536871173, 536871177] } },
  AutoBoxing: { help: 'Reports places where a primitive value becomes an object without a word of it in the code.', java: { autoboxing: [536871632] } },
  AutoUnboxing: { help: 'Reports places where an object becomes a primitive value without a word of it in the code.', java: { autoboxing: [536871633] } },
  MethodMayBeStatic: { help: "Reports private and final methods that use nothing of their object and could be 'static'.", java: { reportMethodCanBeStatic: [603979897] } },
  PrivateMemberAccessBetweenOuterAndInnerClass: { help: 'Reports private members used between a class and its inner class, for which the compiler adds a method of its own.',
    java: { syntheticAccessEmulation: [33554622, 33554623, 67109056, 67109057, 67110854] } },
  SerializableHasSerialVersionUIDField: { help: "Reports serializable classes without a 'serialVersionUID'.", java: { missingSerialVersion: [536871008] } },
  NonSynchronizedMethodOverridesSynchronizedMethod: { help: "Reports methods that override a 'synchronized' method and are not 'synchronized' themselves.",
    java: { missingSynchronizedOnInheritedMethod: [67109281] } },

  // JavaScript and TypeScript
  ES6UnusedImports: { help: 'Reports imported names that the file does not use.', script: [6192], imports: [6133] },
  JSUnusedLocalSymbols: { help: 'Reports variables, parameters, functions and private members that nothing uses.', script: [6133, 6138, 6196, 6198, 6199, 6205] },
  UnreachableCodeJS: { help: 'Reports statements that can never run.', script: [7027] },
  UnnecessaryLabelJS: { help: 'Reports labels that no break or continue refers to.', script: [7028] },
  FallThroughInSwitchStatementJS: { help: "Reports branches of a 'switch' that run on into the next one.", script: [7029] },
  JSDeprecatedSymbols: { help: 'Reports the use of names that are marked as deprecated.', script: [6385, 6387] },
  ES6RedundantAwait: { help: "Reports 'await' in front of a value that is no promise.", script: [80007] },

  // CSS
  CssUnknownProperty: { help: 'Reports properties that CSS does not know.', css: ['unknownProperties'] },
  CssInvalidAtRule: { help: 'Reports at-rules that CSS does not know.', css: ['unknownAtRules'] },
  CssOverwrittenProperties: { help: 'Reports a property that the same block sets again further down.', css: ['duplicateProperties'] },
  CssRedundantUnit: { help: 'Reports units after a zero.', css: ['zeroUnits'] },

  // JSON
  JsonDuplicatePropertyKeys: { help: 'Reports a key that an object has twice.', json: ['520'] },
  JsonStandardCompliance: { help: 'Reports comments and trailing commas, which standard JSON does not allow.', json: ['519', '521'] },
  JsonSchemaDeprecation: { help: 'Reports keys that the schema of the file calls deprecated.', json: ['2'] },
  JsonSchemaCompliance: { help: 'Reports what does not fit the schema of the file.', json: ['0', '1', ''] },
  JsonSchemaRefReference: { help: 'Reports schemas that cannot be found.', json: ['768', '769'] },

  // Markdown
  MarkdownUnresolvedFileReference: { help: 'Reports links to files that do not exist.', markdown: ['link.no-such-file'] },
  MarkdownUnresolvedHeaderReference: { help: 'Reports links to headings that do not exist.', markdown: ['link.no-such-header-in-own-file', 'link.no-such-header-in-file'] },
  MarkdownUnresolvedLinkLabel: { help: 'Reports link labels that nothing defines.', markdown: ['link.no-such-reference'] },
  MarkdownDuplicateLinkDefinition: { help: 'Reports a link label that is defined twice.', markdown: ['link.duplicate-definition'] },
  MarkdownUnusedLinkDefinition: { help: 'Reports link definitions that no link uses.', markdown: ['link.unused-definition'] },

  // SQL
  SqlResolveInspection: { help: 'Reports names of tables, columns and aliases that the database and the statement do not have.',
    sql: ['sql.name.table', 'sql.name.qualifier', 'sql.name.column'] },
  SqlAmbiguousColumnInspection: { help: 'Reports names that more than one table of the statement could give.', sql: ['sql.name.ambiguous', 'sql.name.alias.duplicate'] },
  SqlWithoutWhereInspection: { help: 'Reports UPDATE and DELETE statements that would change every row of a table.', sql: ['sql.dml.noWhere'] },
  SqlSignatureInspection: { help: 'Reports functions called with arguments they do not take.',
    sql: ['sql.function.arity', 'sql.bitwise.arity', 'sql.json.arity', 'sql.json.mode', 'sql.json.key', 'sql.window.arity', 'sql.window.argument'] },
  SqlDuplicateColumnInspection: { help: 'Reports a column name that the result of a SELECT has twice.',
    sql: ['sql.projection.alias.duplicate', 'sql.shape.derived.duplicate', 'sql.shape.cte.duplicate'] },
  SqlMissingColumnAliasesInspection: { help: 'Reports expressions in a SELECT that give their column no name.', sql: ['sql.projection.alias.missing'] },
  SqlDerivedTableAliasInspection: { help: 'Reports subqueries in FROM that have no alias.', sql: ['sql.derived.alias.required'] },
  SqlRedundantOrderingDirectionInspection: { help: 'Reports ASC in an ORDER BY, which sorts that way by itself.', sql: ['sql.order.asc.redundant'] },
  SqlInsertValuesInspection: { help: 'Reports an INSERT whose number of values differs from its number of columns.', sql: ['sql.insert.values.cardinality'] },
  SqlInsertNullIntoNotNullInspection: { help: 'Reports a NULL that an INSERT gives to a column that takes none.', sql: ['sql.insert.null.notNull'] },
  SqlInsertIntoGeneratedColumnInspection: { help: 'Reports values that an INSERT gives to a column whose value the database makes itself.', sql: ['sql.insert.generated'] },
});

// Compiler options that belong to no inspection of the original and would add problems it never shows. A name in @SuppressWarnings that
// the engine does not know may well be one that IntelliJ IDEA knows.
const SILENT_OPTIONS = Object.freeze(['unhandledWarningToken', 'suppressWarningsNotFullyAnalysed', 'memberOfDeprecatedTypeNotDeprecated']);
// What an option needs besides its level, so that it looks at the same code as the inspection does.
const OPTION_DETAILS = Object.freeze({
  invalidJavadoc: { invalidJavadocTags: 'enabled', invalidJavadocTagsVisibility: 'private', invalidJavadocTagsDeprecatedRef: 'disabled', invalidJavadocTagsNotVisibleRef: 'disabled' },
  missingJavadocComments: { missingJavadocCommentsVisibility: 'public' },
  missingOverrideAnnotation: { missingOverrideAnnotationForInterfaceMethodImplementation: 'enabled' },
});

const FAMILIES = Object.freeze(['script', 'css', 'json', 'markdown', 'sql', 'own']);

// Where each problem belongs: "java:268435844" is UNUSED_IMPORT. A script number on an import line is under "import:".
function problemTable() {
  const table = {};
  for (const [id, check] of Object.entries(CHECKS)) {
    for (const codes of Object.values(check.java || {})) for (const code of codes) table[`java:${code}`] = id;
    for (const family of FAMILIES) for (const code of check[family] || []) table[`${family}:${code}`] = id;
    for (const code of check.imports || []) table[`import:${code}`] = id;
    // The problems of the live Java inspections have the name of their inspection.
    table[`own:${id}`] ??= id;
  }
  return table;
}

module.exports = { CHECKS, SILENT_OPTIONS, OPTION_DETAILS, problemTable };
