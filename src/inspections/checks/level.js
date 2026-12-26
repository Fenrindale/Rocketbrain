"use strict";

/** What a newer Java offers instead, and the way back for an older one. */
module.exports = {
  BigDecimalLegacyMethod: "Reports 'BigDecimal.setScale()' and 'BigDecimal.divide()' with a number for the rounding mode, where 'RoundingMode' has names.",
  MethodCanBeVariableArityMethod: "Reports a method whose last parameter is an array: as a varargs parameter it takes the values themselves too.",
  VarargParameter: "Reports a method with a varargs parameter, for code that should only have plain arrays.",
  LambdaCanBeMethodCall: "Reports a lambda that a method of the library gives ready-made, such as 'Function.identity()' or 'Pattern.asPredicate()'.",
  UseHashCodeMethodInspection: "Reports a hash code that is computed by hand from the bits of a 'long' or 'double' although 'Long.hashCode()' or 'Double.hashCode()' does it.",
  ReadWriteStringCanBeUsed: "Reports a text that goes through an array of bytes on its way from or to a file: 'Files.readString()' and 'Files.writeString()' do it directly.",
  MathClampMigration: "Reports 'Math.max()' around 'Math.min()', and the other way round, where 'Math.clamp()' keeps a number between two bounds.",
  ReplaceNullCheck: "Reports a check for null that only picks another value: 'Objects.requireNonNullElse()' and 'Objects.requireNonNullElseGet()' do that.",
  StringRepeatCanBeUsed: "Reports a loop that appends the same text again and again, for which 'repeat()' exists.",
  Java8CollectionRemoveIf: "Reports a loop over an iterator that only removes what meets a condition, for which 'Collection.removeIf()' exists.",
  Java8ListReplaceAll: "Reports a loop that puts a new value in place of every item of a list, for which 'List.replaceAll()' exists.",
  RedundantExplicitVariableType: "Reports the type of a local variable whose value has exactly that type, so that 'var' says the same.",
  VariableTypeCanBeExplicit: "Reports 'var' where the type itself could stand.",
  TextBlockBackwardMigration: "Reports a text block, which an ordinary string literal can replace for an older Java.",
  MigrateToJavaLangIo: "Reports 'System.out.print()' and 'System.out.println()', for which 'IO' has shorter calls.",
  MigrateFromJavaLangIo: "Reports 'IO.print()' and 'IO.println()', which 'System.out' can replace for an older Java.",
  EnhancedSwitchBackwardMigration: "Reports a 'switch' with arrows, which one with colons can replace for an older Java.",
  DeconstructionCanBeUsed: "Reports 'instanceof' with a variable of a record type that is only there for its parts: a record pattern names them directly.",
  Java8MapForEach: "Reports 'forEach()' on the entries of a map that only asks them for their key and value, which 'Map.forEach()' gives directly.",
  SimplifyForEach: "Reports 'forEach()' whose code filters, converts or collects: steps of the stream do that.",
  Convert2streamapi: "Reports a loop that counts, sums up, searches or collects: a stream says that in one chain.",
  FoldExpressionIntoStream: "Reports the same code several times in a row with one other value each time, joined by '||', '&&' or '+': a stream of the values says it once.",
  MarkdownDocumentationCommentsMigration: "Reports documentation comments of the old kind, '/** */': Java 23 also reads '///' with Markdown in it.",
  ExplicitToImplicitClassMigration: "Reports a class that is only there for its 'main()' method: Java 25 runs the members without a class around them.",
  ImplicitToExplicitClassBackwardMigration: "Reports a file whose 'main()' method stands in no class: only Java 25 and later take that."
};
