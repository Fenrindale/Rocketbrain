'use strict';

// Inspections about code that uses a library: tests, logging, Lombok, properties, web (runtime/java-inspections/LibraryChecks.java).
// The descriptions are Rocketbrain's own.

module.exports = {
  MaskedAssertion: 'Finds a check at the end of a \'try\' block whose error an empty \'catch\' swallows: the test passes whatever comes out.',
  MisorderedAssertEqualsArguments: 'Finds checks such as \'assertEquals()\' that get the found value where the expected one belongs, so that a failure is told the wrong way round.',
  SimplifiableAssertion: 'Finds checks that another method of the test library says more clearly, such as \'assertTrue(a.equals(b))\' for \'assertEquals(a, b)\'.',
  AssertBetweenInconvertibleTypes: 'Finds checks that compare two values whose types rule out that they are ever equal.',
  MetaAnnotationWithoutRuntimeRetention: 'Finds annotations that stand for a JUnit annotation such as \'@Test\' but are not kept for the running program, so that JUnit never sees them.',
  DataProviderReturnType: 'Finds data providers of TestNG with a result that TestNG can\'t take the arguments of a test from.',
  DuplicatedDataProviderNames: 'Finds data providers of TestNG that share one name in a class.',
  MalformedDataProvider: 'Finds tests of TestNG with a data provider that doesn\'t exist, exists more than once, or belongs to another class without being \'static\'.',
  dependsOnMethodTestNG: 'Finds names in \'dependsOnMethods\' of TestNG that no test of the class has.',
  StringConcatenationArgumentToLogCall: 'Finds messages for SLF4J and Log4j 2 that are put together with \'+\'. With \'{}\' in the message the text is only made when the level is on.',
  LogStatementNotGuardedByLogCondition: 'Finds log calls of SLF4J and Log4j 2 that no condition such as \'isDebugEnabled()\' stands around.',
  LoggingGuardedByCondition: 'Finds conditions that ask a logger of SLF4J or Log4j 2 for the very level of the log calls inside: the logger does that on its own.',
  LoggingPlaceholderCountMatchesArgumentCount: 'Finds log calls of SLF4J and Log4j 2 with more or fewer arguments than the message has placeholders.',
  LoggingSimilarMessage: 'Finds log calls of a class that write the same message with the same level in different places.',
  SystemGetProperty: 'Finds calls of \'System.getProperty()\' for a value that the JDK also gives through a method or constant of its own, such as \'System.lineSeparator()\'.',
  MissingDeprecatedAnnotationOnScheduledForRemovalApi: 'Finds declarations with \'@ApiStatus.ScheduledForRemoval\' that lack \'@Deprecated\': without it the compiler warns nobody.',
  UsagesOfObsoleteApi: 'Finds the use of classes and members that their author marked with \'@ApiStatus.Obsolete\'.',
  RedundantSlf4jDefinition: 'Finds loggers of SLF4J that \'@Slf4j\' would make, in files that use Lombok already.',
  RedundantModifiersValLombok: 'Finds \'final\' in front of \'val\' of Lombok, which is \'final\' anyway.',
  RedundantModifiersValueLombok: 'Finds \'final\' and \'private\' in classes with \'@Value\' of Lombok, which adds them by itself.',
  DeprecatedLombok: 'Finds annotations that Lombok has moved out of its package \'experimental\'.',
  Lombok: 'Finds annotations of Lombok in places where it can make nothing: on the wrong kind of declaration, next to members of the same name, or with settings that don\'t fit the class.',
  groupsTestNG: 'Finds groups in the annotations of TestNG that are not on the list of this inspection: a misspelled group starts no test.',
  SpringQualifierCopyableLombok: 'Finds \'@Qualifier\' on a field whose constructor Lombok makes: the constructor gets the annotation only when lombok.config lists it as one to copy.',
};
