'use strict';

// Inspections about expressions, annotations and names that can be written another way (runtime/java-inspections/WordingChecks.java).
// The descriptions are Rocketbrain's own.

module.exports = {
  ArrayCanBeReplacedWithEnumValues: 'Finds arrays that list all constants of an enum in their order, which is what values() gives.',
  ConstantExpression: 'Finds expressions whose value is known before the program runs, which could be written as that value.',
  DiamondCanBeReplacedWithExplicitTypeArguments: "Finds '<>' behind 'new', for those who want to see the types written out.",
  EscapedSpace: "Finds the escape '\\s' where a plain space does the same.",
  FillPermitsList: 'Finds sealed classes and interfaces whose permits clause does not name every subclass of the file.',
  MissortedModifiers: 'Finds modifiers that do not stand in the usual order: annotations first, then public, abstract, static, final and so on.',
  ObjectsEqualsCanBeSimplified: "Finds 'Objects.equals()' where nothing can be null, so that 'equals()' or '==' is enough.",
  PatternVariablesCanBeReplacedWithCast: "Finds 'instanceof' with a pattern variable, for code that has to do without: a cast takes its place.",
  RecordCanBeClass: 'Finds records that can be written as classes with fields, accessors, equals, hashCode and toString of their own.',
  SimplifiableAnnotation: "Finds annotations with parentheses, braces or a 'value =' that they do not need.",
  SingleElementAnnotation: "Finds annotations with one value whose name, 'value', is left out.",
  TrailingWhitespacesInTextBlock: 'Finds spaces and tabs at the end of the lines of a text block, which the compiler takes away.',
  UnclearBinaryExpression: 'Finds expressions that mix operators of different strength without parentheses, such as a + b * c or a < b && c.',
  UnnecessarilyQualifiedInnerClassAccess: 'Finds nested classes that are named with the class around them where their own name is enough or an import would do.',
  UnnecessaryToStringCall: "Finds calls of 'toString()' where a text is made of the object anyway.",
  UnnecessaryFullyQualifiedName: 'Finds classes that are named with their package where the short name means the same or an import would do.',
  UnnecessaryParentheses: 'Finds parentheses that change nothing.',
};
