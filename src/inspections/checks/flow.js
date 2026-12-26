'use strict';

// Inspections about the way the code takes: conditions, loops, values of variables, numbers and speed (runtime/java-inspections/FlowChecks.java).
// The descriptions are Rocketbrain's own.

module.exports = {
  AssertionCanBeIf: 'Offers to write an \'assert\' as an \'if\' that throws an AssertionError, so that the test also runs without the switch for assertions.',
  IfCanBeAssertion: 'Finds an \'if\' that only throws an exception. It can be an \'assert\' or, for a null check, a call of Objects.requireNonNull().',
  BooleanExpressionMayBeConditional: 'Finds conditions like \'a && b || !a && c\', which say the same as \'a ? b : c\'.',
  SimplifiableBooleanExpression: 'Finds conditions that ask more than they need to, such as \'!(a ^ b)\' or \'a && b || !a\'.',
  ExpressionMayBeFactorized: 'Finds sums and conditions whose two parts share an operand that can be taken out: \'a * b + a * c\' becomes \'a * (b + c)\'.',
  ConditionalCanBePushedInsideExpression: 'Finds \'a ? f(b) : f(c)\', where both values differ only in one part: \'f(a ? b : c)\' says the same with fewer words.',
  SwitchExpressionCanBePushedDown: 'Finds a \'switch\' whose results differ only in one part, so that the \'switch\' can stand in the place of that part.',
  ConditionalExpression: 'Finds uses of \'?:\', for code that is to be written with \'if\' statements instead.',
  ConditionalBreakInInfiniteLoop: 'Finds endless loops whose first or last statement is an \'if\' with a \'break\': the condition can stand in the loop itself.',
  WhileCanBeDoWhile: 'Offers to turn a \'while\' into a \'do while\', and shows the loops whose body also stands once before them.',
  IdempotentLoopBody: 'Finds loops whose body has done everything when it ran once: the next rounds change nothing, so the loop never ends or runs only once.',
  IfStatementMissingBreakInLoop: 'Finds loops that go on although an \'if\' in them has already set all it can set. A \'break\' saves the other rounds.',
  ListRemoveInLoop: 'Finds loops that remove a range of a list one element after the other. \'List.subList().clear()\' removes it at once.',
  ComparisonOfShortAndChar: 'Finds a \'short\' and a \'char\' compared with \'==\' or \'!=\': the same bits can stand for two different numbers.',
  NegativeIntConstantInLongContext: 'Finds hexadecimal \'int\' constants that are negative and become a \'long\': the upper half of the bits is then filled with ones.',
  InsertLiteralUnderscores: 'Finds long numbers without underscores, and offers to group their digits.',
  RemoveLiteralUnderscores: 'Finds numbers with underscores, and offers to write them without.',
  UnnecessaryUnaryMinus: 'Finds minus signs that can go: \'a + -b\' is \'a - b\', and two of them undo each other.',
  LengthOneStringsInConcatenation: 'Finds strings of one character in a concatenation, in \'append()\' or in \'print()\', where a \'char\' does the same.',
  BoxingBoxedValue: 'Finds \'valueOf()\' and constructors of wrapper classes that get a value of that same class.',
  UnnecessaryTemporaryOnConversionFromString: 'Finds wrapper objects made only to read a number from a text.',
  UnnecessaryTemporaryOnConversionToString: 'Finds wrapper objects made only to get the text of a value.',
  SlowListContainsAll: 'Finds \'containsAll()\' on lists that can be long: each element is looked for from the start of the list.',
  SlowAbstractSetRemoveAll: 'Finds \'removeAll()\' of a set with a list, which gets slow when the list is longer than the set.',
  DynamicRegexReplaceableByCompiledPattern: 'Finds string methods that compile the same regular expression each time they run, and offers a constant for it.',
  ObjectEqualsCanBeEquality: 'Finds \'equals()\' between objects that are only equal to themselves, where \'==\' does the same.',
  UnnecessaryEmptyArrayUsage: 'Finds empty arrays of classes that have a constant for one.',
  DoubleBraceInitialization: 'Finds objects that are filled in the initializer of a class of their own, written with two braces.',
  ExplicitArgumentCanBeLambda: 'Finds arguments that take work to make although the call may not need them, and passes a function instead.',
  WrapperTypeMayBePrimitive: 'Finds local variables of a wrapper class that always hold a plain value, and are mostly used as one.',
  TailRecursion: 'Finds methods that call themselves as their very last step, and offers to write them as a loop.',
  SwitchStatementWithConfusingDeclaration: 'Finds variables that one branch of a \'switch\' declares and another branch uses.',
};
