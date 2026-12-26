'use strict';

// Inspections about code that says something twice (runtime/java-inspections/RedundancyChecks.java).
// The descriptions are Rocketbrain's own.

module.exports = {
  UnnecessaryBreak: 'Finds \'break\' as the last statement of a branch or of a block with a label: the code goes on at the same place without it.',
  UnnecessaryDefault: 'Finds a \'default\' in a \'switch\' whose other branches already take every value of an enum or of a sealed type.',
  UnnecessaryLabelOnBreakStatement: 'Finds \'break\' with the label of the loop or \'switch\' that it would leave anyway.',
  UnnecessaryLabelOnContinueStatement: 'Finds \'continue\' with the label of the loop that it stands in directly.',
  MappingBeforeCount: 'Finds steps of a stream such as \'map()\' right before \'count()\': the number of elements stays the same.',
  RedundantCompareCall: 'Finds \'Integer.compare(a, b)\' and the like whose result is only compared with 0, where the values themselves can be compared.',
  RedundantFileCreation: 'Finds a \'File\' made only to open a stream, a reader or a writer that also takes the name.',
  ReplaceOnLiteralHasNoEffect: 'Finds \'replace()\', \'replaceAll()\' and \'replaceFirst()\' on a text that stands in the source and doesn\'t hold what they look for.',
  RedundantEscapeInRegexReplacement: 'Finds backslashes in the replacement for \'replaceAll()\' and the like before a character that has no meaning of its own there.',
  RedundantUnmodifiable: 'Finds \'Collections.unmodifiableList()\' and the like around a collection that can\'t be changed anyway.',
  SafeVarargsOnNonReifiableType: 'Finds \'@SafeVarargs\' on a method whose variable arguments have a type that is known at run time: there is nothing to be safe from.',
  ExcessiveRangeCheck: 'Finds comparisons such as \'x > 2 && x < 4\' that only one number passes, or all numbers but one.',
  RedundantLengthCheck: 'Finds a question whether an array has elements before a loop over it: the loop does nothing for an empty array.',
  OnlyOneElementUsed: 'Finds arrays, lists and texts that are written out only to take one element from them.',
  FunctionalExpressionCanBeFolded: 'Finds lambdas and method references that only call the one method of a function which could stand there itself: \'how::apply\' is \'how\'.',
  RedundantLambdaParameterType: 'Offers to leave out the types of lambda parameters that the compiler knows by itself.',
  ExcessiveLambdaUsage: 'Finds lambdas that only give back a value which is there already, where another method takes the value: \'orElseGet(() -> "a")\' is \'orElse("a")\'.',
  RedundantComparatorComparing: 'Finds comparators that a shorter one replaces, such as \'max(Comparator.reverseOrder())\' instead of \'min()\'.',
  RedundantStreamOptionalCall: 'Finds steps of a stream or an Optional that change nothing, such as \'map(x -> x)\' or \'sorted()\' before \'count()\'.',
  SimplifyCollector: 'Finds \'groupingBy()\' that keeps only one value of each group, where \'toMap()\' does the same directly.',
  SimplifyOptionalCallChains: 'Finds chains of calls on an Optional that can be shorter: \'!it.isPresent()\' is \'it.isEmpty()\'.',
  TrivialFunctionalExpressionUsage: 'Finds lambdas, method references and anonymous classes that are called at the place where they are written, so that their code can stand there itself.',
  RedundantCollectionOperation: 'Finds calls on collections and maps that are not needed or have a shorter form, such as \'contains()\' before \'remove()\' or \'map.keySet().size()\'.',
  RedundantJavaTimeOperations: 'Finds calls on dates and times that have a direct form: \'a.compareTo(b) > 0\' is \'a.isAfter(b)\', \'plus(1, ChronoUnit.DAYS)\' is \'plusDays(1)\'.',
  StringBufferReplaceableByString: 'Finds string builders that only put a fixed number of pieces together, which a sum of texts does as well.',
  CastCanBeReplacedWithVariable: 'Finds casts of a value that a variable already holds with that type.',
  CastCanBeRemovedNarrowingVariableType: 'Finds casts that go when the local variable is declared with the narrower type that all its values have.',
  DuplicateExpressions: 'Finds long expressions that stand in a method more than once and always give the same. How long one has to be is an option: names, calls and operators count.',
  NonStrictComparisonCanBeEquality: 'Finds "<=" and ">=" where the number is never on the other side of the limit, so that only the equal value passes.',
  RedundantClassCall: 'Finds \'isInstance()\' and \'cast()\' of a class literal, where \'instanceof\' or a cast says the same.',
  LombokGetterMayBeUsed: 'Finds methods that only give back a field, in a project that has Lombok: its \'@Getter\' writes them.',
  LombokSetterMayBeUsed: 'Finds methods that only set a field, in a project that has Lombok: its \'@Setter\' writes them.',
};
