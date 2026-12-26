'use strict';

// Inspections about calls and values that hardly do what they say (runtime/java-inspections/UseChecks.java).
// The descriptions are Rocketbrain's own.

module.exports = {
  ClassGetClass: 'Finds \'getClass()\' of a value that is a Class already: the result is always \'Class.class\'.',
  ComparatorMethodParameterNotUsed: 'Finds \'compare()\' and \'compareTo()\' that cannot order anything: one element is never looked at, the result is never below or never above 0, or equal elements don\'t give 0.',
  ComparatorResultComparison: 'Finds the result of \'compare()\' or \'compareTo()\' compared with a number other than 0. Only its sign has a meaning.',
  NewStringBufferWithCharArgument: 'Finds a \'StringBuilder\' or \'StringBuffer\' that is made with a char: the number of the char becomes its size, and it holds no text.',
  OptionalOfNullableMisuse: 'Finds \'Optional.ofNullable()\' with an argument that is always null or never null, where \'Optional.empty()\' or \'Optional.of()\' says more.',
  SafeVarargsHasNoEffect: 'Finds methods with \'@SafeVarargs\' that put another array into their \'...\' parameter: the annotation only speaks for the array of the caller.',
  ScheduledThreadPoolExecutorWithZeroCoreThreads: 'Finds a \'ScheduledThreadPoolExecutor\' that is told to keep no threads: its tasks may never run, or it keeps a processor busy while it waits.',
  SortedCollectionWithNonComparableKeys: 'Finds a sorted map or set without a comparator whose elements have no order of their own: adding the first one throws an exception.',
  StringConcatenationInFormatCall: 'Finds a format string that is put together with \'+\' from parts that are not constant. A \'%\' in such a part is read as a part of the format.',
  StringConcatenationInMessageFormatCall: 'Finds a pattern for \'MessageFormat.format()\' that is put together with \'+\' from parts that are not constant. A brace or an apostrophe in such a part changes the message.',
  StringEqualsCharSequence: 'Finds \'equals()\' between a String and another kind of CharSequence. Only another String can be equal; \'contentEquals()\' compares the characters.',
  SuspiciousArrayMethodCall: 'Finds calls of \'Arrays.fill()\', \'binarySearch()\', \'equals()\' and \'mismatch()\' with a value or a second array whose type cannot stand in the first one.',
  SuspiciousDateFormat: 'Finds patterns for dates and times with a letter whose upper and lower case are easily confused: \'YYYY\' for the year, \'DD\' for the day of the month, \'mm\' beside a day, \'MM\' beside an hour, \'SS\' beside minutes.',
  SuspiciousIndentAfterControlStatement: 'Finds a statement behind an \'if\' or a loop without braces that is indented as if it belonged to it, and a body that is not indented.',
  SuspiciousIntegerDivAssignment: 'Finds \'*=\' and \'/=\' with a division of whole numbers on the right side: the rest of the division is lost before the assignment is calculated.',
  SuspiciousInvocationHandlerImplementation: 'Finds an \'InvocationHandler\' that forgets \'toString()\', \'hashCode()\' and \'equals()\' of the proxy: these calls arrive in \'invoke()\' too, and null or a value of another type makes them fail.',
  SuspiciousListRemoveInLoop: 'Finds \'list.remove(i)\' in a loop that counts \'i\' up: the element behind the removed one takes its place and is passed over.',
  SuspiciousNameCombination: 'Finds values for the way across, such as \'x\' or \'width\', that are given to something for the way down, such as \'y\' or \'height\', and the other way round.',
  SuspiciousReturnByteInputStream: 'Finds \'read()\' of an InputStream that returns a byte: values below 0 look like the end of the stream.',
  SuspiciousSystemArraycopy: 'Finds \'System.arraycopy()\' with something that is no array, with arrays whose types don\'t fit, with too many elements for the target, or within one array where the two ranges share elements.',
  SuspiciousTernaryOperatorInVarargsCall: 'Finds \'condition ? value : array\' as the only argument of a parameter like \'Object...\': on one side the array is one element, on the other it is all of them.',
  SuspiciousToArrayCall: 'Finds \'toArray()\' with an array whose type is not that of the elements in the collection or stream.',
  TextLabelInSwitchStatement: 'Finds labels between the statements of a \'switch\', which are easily taken for a \'case\' whose keyword or space was forgotten.',
  ThrowableNotThrown: 'Finds exceptions that are made, or handed out by a method, and then neither thrown nor kept nor given to anything.',
  WriteOnlyObject: 'Finds new objects that only get values: nothing reads them, and nothing else ever sees the object.',
  WrongPackageStatement: 'Finds files whose \'package\' statement says something else than the folder they stand in, or that have none there.',
};
