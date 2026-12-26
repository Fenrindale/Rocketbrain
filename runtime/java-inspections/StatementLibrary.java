import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import org.eclipse.jdt.core.dom.*;

/** Methods and constructors ("new") of the Java library that only ask. "*" stands for all of a class, "!" before a name takes it out again. */
final class StatementLibrary {
  private StatementLibrary() {}
  private static final Map<String, Set<String>> KNOWN = new HashMap<>();
  static {
    for (String line : List.of(
      "java.lang.Object: new",
      "java.lang.String: * !codePointBefore !codePointCount !concat !contentEquals(CharSequence) !copyValueOf !indexOf !intern !new(char[]) !new(char[],int,int) !join !lastIndexOf !new(byte[],int) !new(byte[],int,int,int) !offsetByCodePoints !regionMatches(int,String,int,int) !repeat !splitWithDelimiters !transform !getChars",
      "java.lang.CharSequence: * !toString",
      "java.lang.StringBuilder: compareTo isEmpty new toString",
      "java.lang.StringBuffer: compareTo isEmpty new toString",
      "java.lang.Integer: * !parseUnsignedInt !toBinaryString !toHexString !toOctalString !toString(int) !toString(int,int) !toUnsignedString !valueOf(String) !valueOf(String,int)",
      "java.lang.Long: * !decode !parseUnsignedLong !toBinaryString !toHexString !toOctalString !toString(long) !toString(long,int) !toUnsignedString !valueOf(String) !valueOf(String,int)",
      "java.lang.Double: * !toHexString !toString(double) !valueOf(String)",
      "java.lang.Character: charCount charValue codePointAt(char[],int) codePointBefore(char[],int) compare compareTo forDigit hashCode highSurrogate isBmpCodePoint isHighSurrogate isISOControl isLowSurrogate isSpace isSupplementaryCodePoint isSurrogate isSurrogatePair isValidCodePoint new lowSurrogate reverseBytes toCodePoint toString() valueOf",
      "java.lang.Boolean: * !valueOf(String)",
      "java.lang.Math: IEEEremainder abs acos asin atan atan2 cbrt ceilDiv ceilMod clamp(long,long,long) copySign cos cosh exp expm1 floorDiv floorMod getExponent hypot log log10 log1p max min multiplyFull multiplyHigh nextAfter nextDown nextUp pow rint round scalb(double,int) signum sin sinh sqrt tan tanh toDegrees toRadians unsignedMultiplyHigh",
      "java.lang.Class: * !accessFlags !forName !getEnumConstants !getResource !getResourceAsStream !hashCode !newInstance",
      "java.lang.Thread: currentThread getAllStackTraces getId getStackTrace getState isAlive isVirtual ofPlatform ofVirtual threadId",
      "java.lang.System: getProperties getSecurityManager getenv() lineSeparator",
      "java.lang.Runtime: getRuntime",
      "java.lang.Throwable: getMessage",
      "java.lang.Enum: compareTo name ordinal toString",
      "java.lang.Comparable: *",
      "java.util.Collection: contains containsAll isEmpty parallelStream size spliterator stream toArray()",
      "java.util.List: copyOf get getFirst getLast of reversed",
      "java.util.Set: copyOf of",
      "java.util.Queue: peek",
      "java.util.Deque: peekFirst peekLast reversed",
      "java.util.Map: containsKey containsValue copyOf entry entrySet isEmpty keySet of ofEntries size values",
      "java.util.Map.Entry: getKey getValue",
      "java.util.Iterator: hasNext",
      "java.util.SequencedMap: firstEntry lastEntry reversed sequencedEntrySet sequencedKeySet sequencedValues",
      "java.util.NavigableMap: reversed",
      "java.util.ArrayList: new",
      "java.util.LinkedList: new !getFirst !getLast",
      "java.util.ArrayDeque: new",
      "java.util.HashMap: new",
      "java.util.LinkedHashMap: new reversed sequencedEntrySet sequencedKeySet sequencedValues",
      "java.util.TreeMap: new comparator firstEntry lastEntry",
      "java.util.HashSet: new",
      "java.util.LinkedHashSet: new",
      "java.util.TreeSet: new",
      "java.util.concurrent.ConcurrentHashMap: keySet() new() newKeySet() !keySet(Object)",
      "java.util.concurrent.atomic.AtomicInteger: new",
      "java.util.concurrent.atomic.AtomicBoolean: new",
      "java.util.concurrent.atomic.AtomicReference: new",
      "java.util.BitSet: * !clone !hashCode !new(int) !toString !valueOf(long[])",
      "java.util.Date: UTC after before clone compareTo getDate getDay getHours getMinutes getMonth getSeconds getTime getYear new parse",
      "java.util.Locale: filter filterTags(List,Collection,FilteringMode) getAvailableLocales getCountry getDisplayCountry getDisplayLanguage getDisplayName getDisplayScript getDisplayVariant getExtensionKeys getISO3Country getISO3Language getISOCountries(IsoCountryCode) getLanguage getScript getUnicodeLocaleAttributes getUnicodeLocaleKeys getVariant hasExtensions stripExtensions toLanguageTag toString",
      "java.util.UUID: compareTo getLeastSignificantBits getMostSignificantBits hashCode new toString variant version",
      "java.util.StringJoiner: length toString",
      "java.util.Objects: isNull nonNull toString(Object) toString(Object,String)",
      "java.util.Optional: empty isEmpty isPresent of ofNullable orElse stream toString",
      "java.util.OptionalInt: empty hashCode isEmpty isPresent of orElse toString",
      "java.util.Collections: * !addAll !checkedCollection !checkedList !checkedMap !checkedNavigableMap !checkedNavigableSet !checkedQueue !checkedSet !checkedSortedMap !checkedSortedSet !fill !newSequencedSetFromMap !replaceAll !reverse !rotate !shuffle !sort !swap !unmodifiableNavigableMap !unmodifiableNavigableSet !unmodifiableSequencedCollection !unmodifiableSequencedMap !unmodifiableSequencedSet",
      "java.util.Arrays: * !equals !binarySearch(Object[],Object) !binarySearch(Object[],Object,Comparator) !compare !compareUnsigned !copyOfRange !deepHashCode !deepToString !fill !hashCode(byte[]) !hashCode(char[]) !hashCode(int[]) !hashCode(short[]) !hashCode(Object[]) !mismatch !parallelPrefix !parallelSetAll !parallelSort !setAll !sort !stream(double[]) !stream(int[]) !stream(long[])",
      "java.util.Scanner: delimiter hasNext() ioException locale radix toString !hasNext(String) !hasNext(Pattern)",
      "java.util.Comparator: *",
      "java.util.regex.Pattern: flags pattern toString",
      "java.util.regex.Matcher: end(String) group groupCount hasAnchoringBounds hasMatch hasTransparentBounds hitEnd pattern regionEnd regionStart requireEnd start(String) toString",
      "java.math.BigDecimal: * !byteValue !divide(BigDecimal,int) !divide(BigDecimal,int,int) !hashCode !new(BigInteger) !new(BigInteger,int) !pow(int) !setScale(int,int) !shortValue !toString !valueOf(double)",
      "java.math.BigInteger: * !byteValue !hashCode !new(int,int,Random) !new(int,Random) !new(String,int) !parallelMultiply !probablePrime !shortValue !toString()",
      "java.io.File: compareTo getAbsoluteFile getAbsolutePath getName getParent getParentFile getPath isAbsolute new toPath",
      "java.io.StringReader: new",
      "java.nio.file.Path: * !register !resolve(String,String[]) !resolve(Path,Path[]) !spliterator !toRealPath",
      "java.time.LocalDate: compareTo from get getChronology getDayOfMonth getEra getLong getMonthValue getYear hashCode isAfter isBefore isEqual isLeapYear lengthOfMonth lengthOfYear minus of parse plus range toEpochDay toString until with withDayOfMonth",
      "java.time.LocalDateTime: compareTo get getDayOfMonth getHour getLong getMinute getMonthValue getNano getSecond getYear hashCode isAfter isBefore minus of ofInstant parse plus range toLocalDate toLocalTime toString truncatedTo until with !of(LocalDate,LocalTime)",
      "java.time.Duration: compareTo getNano getSeconds getUnits hashCode isNegative isPositive isZero ofMillis ofNanos ofSeconds(long) parse toDays toDaysPart toHours toHoursPart toMillisPart toMinutes toMinutesPart toNanosPart toSeconds toSecondsPart toString withSeconds",
      "java.time.Instant: compareTo getEpochSecond getNano hashCode isAfter isBefore parse toString",
      "java.util.stream.BaseStream: *",
      "java.util.stream.Stream: * !allMatch !anyMatch !builder !collect !count !findAny !findFirst !forEach !forEachOrdered !gather !max !min !noneMatch !ofNullable !reduce !toArray !toList",
      "java.util.stream.IntStream: range rangeClosed of",
      "java.util.stream.Collectors: * !collectingAndThen !filtering !flatMapping !groupingBy !groupingByConcurrent !mapping !partitioningBy !teeing !toUnmodifiableMap",
      "java.util.function.Function: andThen compose identity",
      "java.util.function.Predicate: and isEqual negate not or",
      "java.util.concurrent.TimeUnit: convert toDays toHours toMicros toMillis toMinutes toNanos toSeconds values")) { int at = line.indexOf(": "); KNOWN.put(line.substring(0, at), new HashSet<>(List.of(line.substring(at + 2).split(" ")))); }
    for (String[] as : new String[][] { { "java.lang.Short", "java.lang.Integer" }, { "java.lang.Byte", "java.lang.Integer" }, { "java.lang.Float", "java.lang.Double" }, { "java.lang.StrictMath", "java.lang.Math" }, { "java.util.OptionalLong", "java.util.OptionalInt" }, { "java.util.OptionalDouble", "java.util.OptionalInt" }, { "java.time.LocalTime", "java.time.LocalDateTime" }, { "java.time.ZonedDateTime", "java.time.LocalDateTime" } }) KNOWN.put(as[0], KNOWN.get(as[1]));
  }
  static boolean isPure(IMethodBinding m) {
    String name = m.isConstructor() ? "new" : m.getName(); if (name.equals("equals") && m.getParameterTypes().length < 3 || name.equals("getClass")) return true;
    StringBuilder sign = new StringBuilder(name).append('('); for (ITypeBinding p : m.getParameterTypes()) sign.append(sign.charAt(sign.length() - 1) == '(' ? "" : ",").append(p.getErasure().getName()); return Boolean.TRUE.equals(known(m.getDeclaringClass(), name, sign.append(')').toString()));
  }
  /** What the class says, or else the first type above it that knows the name. */
  private static Boolean known(ITypeBinding t, String name, String sign) {
    if (t == null) return null; Set<String> own = KNOWN.get(Code.name(t)); if (own != null && (own.contains("!" + name) || own.contains("!" + sign))) return false; if (own != null && (own.contains(name) || own.contains(sign) || own.contains("*") && has(t, name))) return true; if (name.equals("new")) return false;
    for (ITypeBinding up : t.getInterfaces()) { Boolean known = known(up, name, sign); if (known != null) return known; } return known(t.getSuperclass(), name, sign);
  }
  private static boolean has(ITypeBinding t, String name) { if (name.equals("new")) return true; for (IMethodBinding m : t.getErasure().getDeclaredMethods()) if (m.getName().equals(name)) return true; return false; }
}
