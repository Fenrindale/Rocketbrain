'use strict';

// Inspections about code that hardly does what it says (runtime/java-inspections/BugChecks.java).
// The descriptions are Rocketbrain's own.

module.exports = {
  IncompatibleMask: 'Finds a comparison of bits whose result is known before: \'(x & 4) == 3\' is never true, whatever x is.',
  NotNullParameterReceivesNull: 'Finds a parameter with an annotation such as @NotNull for which a call in the same file passes \'null\'.',
  MathRoundingWithIntArgument: 'Finds \'round()\', \'ceil()\', \'floor()\' and \'rint()\' of an \'int\', where nothing is left to round.',
  UnsupportedChronoFieldUnitCall: 'Finds a field or unit of java.time that the date or time doesn\'t know, such as the hour of a \'LocalDate\': the call throws an exception.',
  CapturingCleaner: 'Finds a clean-up action for a \'Cleaner\' that itself refers to the tracked object, which therefore stays in memory and is never cleaned up.',
  ConfusingMainMethod: 'Finds a method \'main()\' that can\'t start a program because of its modifiers, its parameters, its result or its class.',
  PrimitiveArrayArgumentToVariableArgMethod: 'Finds an array of numbers passed to a method with \'Object...\': the method gets the array as one argument, not its items.',
  Contract: 'Finds an @Contract annotation whose text can\'t be read, doesn\'t fit the method, or has a clause that is never used, and code of the method that breaks a clause.',
  CopyConstructorMissesField: 'Finds a constructor that copies an object of its own class but leaves out some of the fields.',
  StringTokenizerDelimiter: 'Finds a list of delimiters for a \'StringTokenizer\' that names a character twice. Often a whole word was meant as the delimiter.',
  EqualsWhichDoesntCheckParameterClass: 'Finds an \'equals()\' that never asks for the class of its parameter, so that it throws an exception for an object of another class.',
  InconsistentTextBlockIndent: 'Finds a text block whose lines are indented partly with tabs and partly with spaces.',
  IncorrectDateTimeFormat: 'Finds letters, brackets and quotes that a pattern for a \'DateTimeFormatter\' doesn\'t allow.',
  IncorrectMessageFormat: 'Finds a pattern for \'MessageFormat\' that can\'t be read, or that doesn\'t go with the arguments after it.',
  InvalidComparatorMethodReference: 'Finds \'Math::max\' and \'Math::min\' in the place of a comparator: they give one of two numbers, not which of them comes first.',
  IterableUsedAsVararg: 'Finds a list passed to a method that takes any number of items, where the items of the list were probably meant.',
  IteratorHasNextCallsIteratorNext: 'Finds a \'hasNext()\' that calls \'next()\': asking whether there is another item must not take it.',
  MagicConstant: 'Finds a plain number, or a constant of another kind, where a method of the library expects one of its named constants.',
  MeaninglessRecordAnnotationInspection: 'Finds an annotation on a component of a record that goes nowhere, because the record itself has the accessor or constructor that would get it.',
  MismatchedStringCase: 'Finds a comparison of a text in small letters with one that has capitals, or the other way round: it never succeeds.',
  MismatchedArrayReadWrite: 'Finds an array that is filled but never read, or read but never filled.',
  EndlessStream: 'Finds \'count()\', \'collect()\', \'sorted()\' and the like on a stream that never ends: the call never comes back.',
  ObjectEquality: 'Finds \'==\' and \'!=\' between objects, which ask for the same object and not for an equal one.',
  OverwrittenKey: 'Finds the same key of a map, item of a set or place of an array that is set more than once in a row.',
  ReflectionForUnavailableAnnotation: 'Finds a question by reflection for an annotation that isn\'t kept for the running program.',
  UnsatisfiedRange: 'Finds a result outside of the numbers that an @Range annotation of the method allows.',
};
