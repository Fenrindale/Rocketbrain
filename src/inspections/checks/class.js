'use strict';

// Inspections about classes and their members: structure, access, threads, serialization, reflection (runtime/java-inspections/ClassChecks.java).
// The descriptions are Rocketbrain's own.

module.exports = {
  ClassMayBeInterface: 'Finds an abstract class without state and without code, which could be an \'interface\' so that other classes keep their own parent.',
  AnonymousInnerClass: 'Finds a class without a name. A named class says what it is for and can be used in more than one place.',
  LimitedScopeInnerClass: 'Finds a class that is declared inside a method and can only be used there.',
  CloneDeclaresCloneNotSupported: 'Finds a \'clone()\' without \'throws CloneNotSupportedException\', so that no class below can refuse to be copied.',
  CloneableImplementsClone: 'Finds a class that is \'Cloneable\' but leaves \'clone()\' as it is in the class above.',
  RefusedBequest: 'Finds a method that replaces another one without calling it, although the other one asks for that call.',
  PublicField: 'Finds a field that is \'public\' and can therefore be changed from everywhere.',
  SystemOutErr: 'Finds output that goes to \'System.out\' or \'System.err\' and not to a logger.',
  JavacQuirks: 'Finds code that makes the compiler slow, such as one call with a great many arguments whose types it has to find out together.',
  RedundantScheduledForRemovalAnnotation: 'Finds \'@ScheduledForRemoval\' beside \'@Deprecated\', which can say the same with \'forRemoval = true\'.',
  SynchronizeOnValueBasedClass: 'Finds \'synchronized\' on an object such as an \'Integer\' or a \'LocalDate\', which other code may share or which may be a new one each time.',
  ThrowableSupplierOnlyThrowException: 'Finds \'orElseThrow()\' with a lambda that throws the exception itself and doesn\'t give it back.',
  UnnecessaryInitCause: 'Finds a call of \'initCause()\' for an exception whose constructor could have taken the cause.',
  WaitWhileHoldingTwoLocks: 'Finds a \'wait()\' inside of two locks. Only one of them is given back, so that nobody else may be able to wake the thread.',
  DoubleCheckedLocking: 'Finds a field that is asked for before and again behind \'synchronized\' without being \'volatile\'.',
  AtomicFieldUpdaterNotStaticFinal: 'Finds a field that holds an updater such as an \'AtomicIntegerFieldUpdater\' and is not \'static final\'.',
  AtomicFieldUpdaterIssues: 'Finds an updater for a field that doesn\'t exist, can\'t be reached, is of another type or is not \'volatile\'.',
  StaticInitializerReferencesSubClass: 'Finds a class that needs one of its own subclasses while it is loaded, so that two threads can wait for each other forever.',
  SerializableRecordContainsIgnoredMembers: 'Finds members of a record, such as \'writeObject()\', that serialization uses for other classes but never for records.',
  SerialAnnotationUsedOnWrongMember: 'Finds \'@Serial\' on a field or method that serialization doesn\'t know.',
  ClassEscapesItsScope: 'Finds a field or method that others can use, while the class in its declaration can\'t be seen by them.',
  PatternVariableHidesField: 'Finds a variable of a pattern, such as \'o instanceof String name\', with the name of a field.',
  NewClassNamingConvention: 'Finds a class of tests whose name doesn\'t look like the name of a test.',
  MismatchedJavadocCode: 'Finds a comment that promises another kind of result than the method gives, such as a list where it gives a set.',
  ConvertToBasicLatin: 'Finds texts and comments with letters that are not part of ASCII.',
  ReplaceWithJavadoc: 'Finds a plain comment above a declaration, where a comment for documentation would be shown in more places.',
  JavaReflectionMemberAccess: 'Finds \'getMethod("name")\' and its sisters where the class has no such method, field or constructor, or where the call can\'t find it.',
  JavaReflectionInvocation: 'Finds \'invoke()\' and \'newInstance()\' with values that don\'t fit the parameters of the method or constructor.',
  JavaLangInvokeHandleSignature: 'Finds \'findVirtual()\' and its sisters where the class has no such method, constructor or field of exactly this type.',
};
