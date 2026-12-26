'use strict';

// Which inspections of the Inspections page Rocketbrain really runs, and where their problems come from. The names and identifiers
// are in catalog.json; the descriptions here are Rocketbrain's own. A problem is known by the tool that reports it and its number:
//   java      the Java engine's problem numbers, under the compiler option that switches them on
//   script    the numbers of the JavaScript and TypeScript service; imports: the same number on an import belongs to another row
//   css, json, markdown, sql, own: the codes those checks give
//   inspector  Rocketbrain's own Java inspector, which runs over the sources of a scope
// An inspection that is not here has no check and keeps the mark the original shows.

const { PROJECT_CHECKS } = require('./project-checks');
const { SQL_CHECKS } = require('./sql-checks');

const CHECKS = Object.freeze({
  // Those of the Java inspector (project-checks.js). Some inspections below get problems from it too.
  ...Object.fromEntries(Object.entries(PROJECT_CHECKS).map(([id, help]) => [id, { help, inspector: true }])),
  // Java › Declaration redundancy, Imports, Verbose or redundant code constructs
  UNUSED_IMPORT: { help: 'Reports imports that the file does not need.', java: { unusedImport: [268435844] } },
  unused: { help: 'Reports local variables, parameters, type parameters and private members that nothing uses, and members that no file of the project uses.', inspector: true },
  UnusedLabel: { help: 'Reports labels that no break or continue refers to.', inspector: true },
  AccessStaticViaInstance: { help: 'Reports static fields and methods that are reached through an object. The name of the class says more clearly what is meant.', inspector: true },
  RedundantThrows: { help: 'Reports exceptions in a throws clause that nothing in the method throws.', inspector: true },
  SillyAssignment: { help: 'Reports assignments that give a variable the value it already has, such as x = x.', inspector: true },
  RedundantSuppression: { help: 'Reports names in @SuppressWarnings that have nothing to suppress.', java: { unusedWarningToken: [536871547] } },
  RedundantCast: { help: 'Reports casts to a type that the expression already has.', inspector: true },
  RedundantTypeArguments: { help: 'Reports type arguments given to a method or constructor that takes none.', inspector: true },
  UnreachableCatch: { help: 'Reports catch sections that an earlier catch section already covers.', inspector: true },
  // Java › Code style issues, Control flow issues
  UnnecessarySemicolon: { help: 'Reports semicolons that end nothing.', inspector: true },
  UnqualifiedFieldAccess: { help: "Reports fields of the same object that are used without 'this.' in front.", inspector: true },
  ConfusingElse: { help: "Reports an 'else' after a branch that always leaves the method or the loop. The code under it needs no 'else'.", inspector: true },
  FallthruInSwitchStatement: { help: "Reports branches of a 'switch' that run on into the next one.", inspector: true },
  SwitchStatementsWithoutDefault: { help: "Reports 'switch' statements that have no 'default' branch.", inspector: true },
  EnumSwitchStatementWhichMissesCases: { help: "Reports 'switch' statements over an enum that leave out some of its constants.", inspector: true },
  // Java › Assignment issues, Probable bugs
  AssignmentUsedAsCondition: { help: "Reports an assignment where a condition is expected. Often '==' was meant.", inspector: true },
  AssignmentToMethodParameter: { help: 'Reports assignments to the parameters of a method.', inspector: true },
  EmptyStatementBody: { help: "Reports 'if', 'else' and loops with nothing to do in them.", inspector: true, own: ['emptyIf'] },
  EqualsBetweenInconvertibleTypes: { help: "Reports 'equals()' between types that can never be equal.", inspector: true },
  SuspiciousMethodCalls: { help: 'Reports calls such as contains() and remove() on a collection with an argument that the collection cannot hold.', inspector: true },
  EqualsAndHashcode: { help: "Reports classes that define only one of 'equals()' and 'hashCode()'.", inspector: true },
  ImplicitArrayToString: { help: 'Reports character arrays joined to a text, which shows the address of the array instead of its content.', inspector: true },
  NullArgumentToVariableArgMethod: { help: 'Reports a null or an array given to a method with a variable number of arguments, where it is unclear whether one argument or all of them are meant.', inspector: true },
  ResultOfObjectAllocationIgnored: { help: 'Reports objects that are created and never used.', inspector: true },
  StaticFieldReferenceOnSubclass: { help: 'Reports static fields reached through a subclass of the class that declares them.', inspector: true },
  StaticCallOnSubclass: { help: 'Reports static methods called through a subclass of the class that declares them.', inspector: true },
  InnerClassReferencedViaSubclass: { help: 'Reports inner classes reached through a subclass of the class that declares them.', inspector: true },
  // Java › Error handling, Resource management
  CatchMayIgnoreException: { help: 'Reports catch sections that are empty, so that the exception goes unnoticed.', own: ['emptyCatch'] },
  EmptyFinallyBlock: { help: "Reports 'finally' sections with nothing in them.", own: ['emptyFinally'] },
  FinallyBlockCannotCompleteNormally: { help: "Reports 'finally' sections that always leave with 'return', 'throw' or a jump. An exception on its way is lost there.", inspector: true },
  AutoCloseableResource: { help: "Reports resources that are opened outside a 'try' with resources and may stay open.", inspector: true },
  // Java › Code maturity, Compiler issues, language level
  Deprecation: { help: 'Reports the use of classes, methods and fields that are marked as deprecated.', inspector: true },
  MarkedForRemoval: { help: 'Reports the use of classes, methods and fields that a coming version removes.', inspector: true },
  UNCHECKED_WARNING: { help: 'Reports code where the compiler cannot check generic types.', inspector: true },
  SafeVarargsDetector: { help: 'Reports methods with a variable number of arguments of a generic type, whose callers get an unchecked warning.', inspector: true },
  PreviewFeature: { help: 'Reports the use of language features and classes that Java only offers as a preview.', java: { reportPreviewFeatures: [4195408, 4195412] } },
  RawUseOfParameterizedType: { help: 'Reports generic classes used without their type arguments.', inspector: true },
  Convert2Diamond: { help: "Reports type arguments of 'new' that the compiler can work out, so that <> is enough.", inspector: true },
  JavaRequiresAutoModule: { help: 'Reports a module that needs a library whose module name comes from its file name.', java: { unstableAutoModuleName: [8390069] } },
  // Java › Inheritance issues, Abstraction issues, Naming, Visibility
  MissingOverrideAnnotation: { help: 'Reports methods that override or implement another one without @Override.', inspector: true },
  RedundantImplements: { help: 'Reports interfaces that a superclass or another interface already brings along.', inspector: true },
  ExtendsAnnotation: { help: 'Reports classes and interfaces that extend or implement an annotation.', inspector: true },
  TypeParameterExtendsFinalClass: { help: "Reports type parameters bounded by a 'final' class, which nothing else can stand for.", inspector: true },
  InterfaceMethodClashesWithObject: { help: "Reports interface methods that no class can implement because they clash with a method of 'Object'.", inspector: true },
  MethodNameSameAsClassName: { help: 'Reports methods with the name of their class, which look like a constructor.', inspector: true },
  MethodOverridesInaccessibleMethodOfSuper: { help: 'Reports methods with the signature of a superclass method that is not visible there and so is not overridden.', inspector: true },
  LocalVariableHidingMemberVariable: { help: 'Reports local variables with the name of a field.', inspector: true },
  ParameterHidingMemberVariable: { help: 'Reports parameters with the name of a field. Constructors and setters are left out.', inspector: true },
  AnonymousClassVariableHidesContainingMethodVariable: { help: 'Reports variables in an anonymous or local class with the name of a variable of the method around it.', inspector: true },
  FieldHidesSuperclassField: { help: 'Reports fields with the name of a field of a superclass.', inspector: true },
  TypeParameterHidesVisibleType: { help: 'Reports type parameters with the name of a class that is visible there.', java: { typeParameterHiding: [16777249, 16777787, 16777792, 16777793] } },
  // Java › Javadoc, Internationalization, Performance, Serialization, Threading
  MissingDeprecatedAnnotation: { help: 'Reports declarations that only their Javadoc calls deprecated.', inspector: true },
  MissingJavadoc: { help: 'Reports declarations that can be used from outside and have no Javadoc.', inspector: true },
  JavadocReference: { help: 'Reports names in Javadoc that lead to no class, method or field.', inspector: true },
  JavadocDeclaration: { help: 'Reports tags in Javadoc that are wrong, empty or given twice.', inspector: true },
  HardCodedStringLiteral: { help: 'Reports texts written into the code, which cannot be translated there.', inspector: true },
  AutoBoxing: { help: 'Reports places where a primitive value becomes an object without a word of it in the code.', inspector: true },
  AutoUnboxing: { help: 'Reports places where an object becomes a primitive value without a word of it in the code.', inspector: true },
  MethodMayBeStatic: { help: "Reports private and final methods that use nothing of their object and could be 'static'.", inspector: true },
  PrivateMemberAccessBetweenOuterAndInnerClass: { help: 'Reports private members used between a class and its inner class, for which the compiler adds a method of its own.',
    java: { syntheticAccessEmulation: [33554622, 33554623, 67109056, 67109057, 67110854] } },
  SerializableHasSerialVersionUIDField: { help: "Reports serializable classes without a 'serialVersionUID'.", inspector: true },
  NonSynchronizedMethodOverridesSynchronizedMethod: { help: "Reports methods that override a 'synchronized' method and are not 'synchronized' themselves.", inspector: true },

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

  ...SQL_CHECKS
});

// Compiler options that would add problems the original never shows, or that the Java inspector looks for itself. A name in
// @SuppressWarnings that the engine does not know may well be one that IntelliJ IDEA knows.
const SILENT_OPTIONS = Object.freeze(['unhandledWarningToken', 'suppressWarningsNotFullyAnalysed', 'memberOfDeprecatedTypeNotDeprecated', 'unusedLabel', 'noEffectAssignment',
  'emptyStatement', 'unnecessaryElse', 'fallthroughCase', 'missingDefaultCase', 'incompleteEnumSwitch', 'possibleAccidentalBooleanAssignment',
  'parameterAssignment', 'finallyBlockNotCompletingNormally', 'hiddenCatchBlock', 'unqualifiedFieldAccess', 'staticAccessReceiver',
  'indirectStaticAccess', 'localVariableHiding', 'fieldHiding', 'missingOverrideAnnotation', 'redundantSuperinterface', 'annotationSuperInterface',
  'finalParameterBound', 'incompatibleNonInheritedInterfaceMethod', 'methodWithConstructorName', 'overridingPackageDefaultMethod',
  'missingSynchronizedOnInheritedMethod', 'missingDeprecatedAnnotation', 'reportMethodCanBeStatic', 'missingSerialVersion', 'missingHashCodeMethod',
  'unlikelyEqualsArgumentType', 'unlikelyCollectionMethodArgumentType', 'noImplicitStringConversion', 'varargsArgumentNeedCast',
  'unusedObjectAllocation', 'autoboxing', 'unusedTypeArgumentsForMethodInvocation', 'unclosedCloseable', 'potentiallyUnclosedCloseable',
  'explicitlyClosedAutoCloseable', 'nullReference', 'potentialNullReference', 'redundantNullCheck', 'unnecessaryTypeCheck', 'comparingIdentical', 'deadCode', 'deprecation', 'terminalDeprecation', 'uncheckedTypeOperation', 'rawTypeReference',
  'redundantSpecificationOfTypeArguments', 'missingJavadocComments', 'invalidJavadoc', 'nonExternalizedStringLiteral', 'unusedLocal', 'unusedParameter',
  'unusedPrivateMember', 'unusedTypeParameter', 'unusedLambdaParameter']);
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
    // Those of the SQL inspections too.
    if (SQL_CHECKS[id]) table[`sql:${id}`] = id;
  }
  return table;
}

module.exports = { CHECKS, SILENT_OPTIONS, problemTable };
