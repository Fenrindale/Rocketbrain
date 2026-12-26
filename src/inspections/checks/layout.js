'use strict';

// Inspections about statements, blocks, lambdas and declarations that can be written another way (runtime/java-inspections/LayoutChecks.java).
// The descriptions are Rocketbrain's own.

module.exports = {
  ReplaceAssignmentWithOperatorAssignment: "Offers to write 'x = x + y' as 'x += y', for every operator that has such a form.",
  ArrayCreationWithoutNewKeyword: "Offers to write 'new' and the type in front of an array that is given only by its values.",
  SingleStatementInBlock: "Offers to remove the braces of an 'if', an 'else' or a loop that holds one statement.",
  ControlFlowStatementWithoutBraces: "Offers to put braces around the only statement of an 'if', an 'else' or a loop.",
  SwitchLabeledRuleCanBeCodeBlock: "Offers to put the code behind the arrow of a 'switch' rule into a block.",
  LambdaBodyCanBeCodeBlock: 'Offers to turn the expression of a lambda into a block.',
  MultiCatchCanBeSplit: "Offers to give every type of a 'catch' with several types a section of its own.",
  MultipleVariablesInDeclaration: 'Offers to give every variable of a declaration with several variables a declaration of its own.',
  UnnecessaryBlockStatement: 'Offers to remove braces that only hold statements inside of other braces.',
  LambdaCanBeReplacedWithAnonymous: 'Offers to write a lambda as an anonymous class.',
  LambdaParameterTypeCanBeSpecified: 'Offers to write the types of the parameters of a lambda.',
  MethodRefCanBeReplacedWithLambda: 'Offers to write a method reference as a lambda.',
  TryStatementWithMultipleResources: "Offers to split a 'try' with several resources into one 'try' for each of them.",
  JoinDeclarationAndAssignmentJava: 'Offers to declare a local variable where it gets its value.',
  SimplifiableIfStatement: "Offers to write an 'if' that only chooses between two values as one expression with '&&', '||' or '?:'.",
  ConditionalCanBeOptional: "Offers to write a conditional expression that asks for null as a chain of calls of 'Optional'.",
  OptionalIsPresent: "Reports a test with 'Optional.isPresent()' or 'isEmpty()' in front of code that a method such as 'ifPresent()', 'map()' or 'orElse()' can do.",
  MoveFieldAssignmentToInitializer: 'Offers to give a field its value where it is declared instead of a constructor, an initializer or a method.',
  ReturnSeparatedFromComputation: "Offers to put the 'return' of a variable where the value of the variable is computed.",
  OptionalToIf: "Offers to write a chain that starts with 'Optional.of()' or 'ofNullable()' as 'if' statements.",
  FuseStreamOperations: "Reports a collected list or set that is only sorted, copied, made unmodifiable or turned into an array: the end of the stream can do that.",
  StreamToLoop: "Offers to write a chain of stream calls, or a call of 'forEach()', as a loop.",
};
