import java.util.Arrays;
import java.util.HashMap;
import java.util.HashSet;
import java.util.Map;
import java.util.Set;
import org.eclipse.jdt.core.dom.*;

/** What is known of the class library: the methods that only give a result. */
final class ExpressionLibrary {
  /**
   * The classes of a package with their methods: "*" stands for all but equals, hashCode and toString, "!" takes a name out again.
   * "of/5" is the one with five parameters, "valueOf/1(int)" the one with one parameter whose last one is an int. A method that isn't named is like the one it overrides.
   */
  private static final String KNOWN = """
    java.io: ByteArrayOutputStream size toByteArray toString; CharArrayWriter size; DataOutputStream size; File getAbsoluteFile getAbsolutePath getName getParent getParentFile getPath isAbsolute toPath; FileDescriptor valid; FilePermission newPermissionCollection; InputStream markSupported nullInputStream
    java.io: LineNumberInputStream getLineNumber; LineNumberReader getLineNumber; ObjectInputStream getObjectInputFilter; ObjectStreamClass getFields getName toString; ObjectStreamField getName getOffset getType isUnshared; OutputStream nullOutputStream; PrintStream charset; RandomAccessFile getFD
    java.io: Reader markSupported nullReader of; StreamTokenizer lineno; StringWriter getBuffer toString; Writer nullWriter
    java.lang: AbstractStringBuilder capacity charAt chars codePointAt indexOf lastIndexOf length subSequence substring; Boolean * equals hashCode toString !valueOf valueOf/1(boolean); Byte * !decode !describeConstable equals hashCode toString/0 !toString/1 !valueOf valueOf/1(byte); CharSequence *
    java.lang: Character charCount charValue compare forDigit hashCode highSurrogate isBmpCodePoint isHighSurrogate isISOControl isLowSurrogate isSpace isSupplementaryCodePoint isSurrogate isSurrogatePair isValidCodePoint lowSurrogate reverseBytes toCodePoint toString/0 valueOf
    java.lang: Character$Subset hashCode toString; Class * !accessFlags !asSubclass !cast !forName !getEnumConstants !getResource !getResourceAsStream !newInstance toString; ClassLoader getName getParent getPlatformClassLoader getUnnamedModule; Comparable compareTo
    java.lang: Double * equals hashCode !toHexString toString/0 !toString/1 !valueOf valueOf/1(double); Enum name ordinal toString; Enum$EnumDesc toString; Float * equals !float16ToFloat !floatToFloat16 hashCode !toHexString toString/0 !toString/1 !valueOf valueOf/1(float)
    java.lang: Integer * equals hashCode !parseUnsignedInt !toBinaryString !toHexString !toOctalString toString/0 !toString/1 !toString/2 !toUnsignedString !valueOf valueOf/1(int)
    java.lang: Long * !decode equals hashCode !parseUnsignedLong !toBinaryString !toHexString !toOctalString toString/0 !toString/1 !toString/2 !toUnsignedString !valueOf valueOf/1(long)
    java.lang: Math * !absExact !addExact !ceil !ceilDivExact !clamp !decrementExact !divideExact !floor !floorDivExact !fma !incrementExact !multiplyExact !negateExact !powExact !random !scalb !subtractExact !toIntExact !ulp !unsignedMultiplyExact !unsignedPowExact clamp/3(long)
    java.lang: Module getClassLoader getDescriptor getLayer getName isNamed toString; ModuleLayer boot configuration empty parents toString; ModuleLayer$Controller layer; Object equals getClass; Package * !getPackage !getPackages toString
    java.lang: ProcessBuilder command/0 directory/0 redirectError/0 redirectErrorStream/0 redirectInput/0 redirectOutput/0; ProcessHandle current equals; Runtime getRuntime; Runtime$Version build optional pre toString version; ScopedValue hashCode where; ScopedValue$Carrier where
    java.lang: Short * !decode !describeConstable equals hashCode toString/0 !toString/1 !valueOf valueOf/1(short); StableValue equals of/0 supplier; StackTraceElement * equals toString; StackWalker getInstance/0
    java.lang: StrictMath IEEEremainder abs acos asin atan atan2 cbrt ceilDiv ceilMod copySign cosh exp expm1 floorDiv floorMod getExponent log log10 log1p max min multiplyFull multiplyHigh nextAfter nextDown nextUp pow rint round signum sinh sqrt tanh toDegrees toRadians unsignedMultiplyHigh
    java.lang: String * !codePointBefore !codePointCount !concat !contentEquals !copyValueOf equals hashCode !indexOf !intern !join !lastIndexOf !offsetByCodePoints !regionMatches/4 !repeat !splitWithDelimiters toString !transform contentEquals/1(StringBuffer); StringBuffer toString
    java.lang: StringBuilder toString; System getProperties getSecurityManager getenv/0 lineSeparator; System$Logger$Level getSeverity; Thread * !activeCount !enumerate !getPriority !getThreadGroup !getUncaughtExceptionHandler !holdsLock !interrupted !isDaemon !join !startVirtualThread
    java.lang: ThreadGroup getMaxPriority getName getParent isDaemon parentOf; Throwable getMessage
    java.lang.reflect: AccessFlag locations/0 mask sourceModifier; AccessFlag$Location flagsMask/0; AccessibleObject isAccessible; AnnotatedArrayType *; AnnotatedElement * !getDeclaredAnnotation; AnnotatedParameterizedType *; AnnotatedType *; AnnotatedTypeVariable getAnnotatedBounds
    java.lang.reflect: AnnotatedWildcardType *; Array newInstance; ClassFileFormatVersion latest major; Constructor * equals !newInstance toString; Executable getAnnotatedParameterTypes getParameterAnnotations; Field * !accessFlags equals toString; GenericArrayType getGenericComponentType
    java.lang.reflect: Member * !accessFlags; Method * equals !invoke toString; Modifier * !toString; Parameter getDeclaredAnnotation getDeclaringExecutable getModifiers getName isImplicit isSynthetic isVarArgs toString; ParameterizedType *; RecordComponent * toString; Type getTypeName; TypeVariable *
    java.lang.reflect: WildcardType *
    java.math: BigDecimal * !divide/2 !divide/3 equals !pow/1 !setScale/2 !valueOf/1 valueOf/1(long) divide/2(MathContext) divide/2(RoundingMode) divide/3(RoundingMode) setScale/2(RoundingMode); BigInteger * equals !parallelMultiply !probablePrime; MathContext getPrecision getRoundingMode toString
    java.net: Authenticator getDefault; CookieHandler getDefault; CookieManager getCookieStore; DatagramPacket * !getSocketAddress; HttpCookie * !clone !domainMatches equals !hasExpired !parse toString; HttpURLConnection getFollowRedirects getInstanceFollowRedirects getRequestMethod
    java.net: Inet6Address getScopeId getScopedInterface; InetSocketAddress getAddress getPort isUnresolved; InterfaceAddress * equals toString; JarURLConnection getEntryName getJarFileURL
    java.net: NetworkInterface getDisplayName getIndex getInetAddresses getInterfaceAddresses getName getParent getSubInterfaces isVirtual toString; PasswordAuthentication getPassword getUserName; Proxy address type; ProxySelector getDefault; ResponseCache getDefault; ServerSocket isBound isClosed
    java.net: SocketPermission newPermissionCollection; URI getHost getPort getRawAuthority getRawFragment getRawPath getRawQuery getRawUserInfo getScheme isAbsolute isOpaque toString; URL getAuthority getFile getHost getPath getPort getProtocol getQuery getRef getUserInfo toString
    java.net: URLConnection getAllowUserInteraction getConnectTimeout getDefaultAllowUserInteraction getDefaultRequestProperty getDoInput getDoOutput getIfModifiedSince getReadTimeout getURL getUseCaches; URLPermission getActions; UnixDomainSocketAddress getPath toString
    java.nio: Buffer capacity hasRemaining limit/0 position/0 remaining; ByteBuffer hasArray order/0; ByteOrder nativeOrder toString; CharBuffer hasArray; DoubleBuffer hasArray; FloatBuffer hasArray; IntBuffer hasArray; LongBuffer hasArray; ShortBuffer hasArray
    java.nio.channels: AsynchronousChannelGroup provider; AsynchronousServerSocketChannel provider; AsynchronousSocketChannel provider; DatagramChannel validOps; FileChannel$MapMode toString; FileLock acquiredBy channel isShared position size toString; Pipe$SinkChannel validOps
    java.nio.channels: Pipe$SourceChannel validOps; SelectionKey attachment; ServerSocketChannel validOps; SocketChannel validOps
    java.nio.charset: Charset displayName/0 hashCode name toString; CharsetDecoder averageCharsPerByte charset malformedInputAction maxCharsPerByte replacement unmappableCharacterAction; CharsetEncoder averageBytesPerChar charset malformedInputAction maxBytesPerChar replacement unmappableCharacterAction
    java.nio.charset: CoderResult isError isMalformed isOverflow isUnderflow isUnmappable toString; CodingErrorAction toString
    java.nio.file: Path * equals hashCode !register !resolve/2 !toRealPath toString
    java.nio.file.attribute: AclEntry principal toString type; FileTime fromMillis toMillis toString
    java.text: Annotation getValue; AttributedCharacterIterator$Attribute hashCode; Bidi toString; ChoiceFormat nextDouble previousDouble; CollationElementIterator getOffset primaryOrder secondaryOrder tertiaryOrder; CollationKey getSourceString
    java.text: Collator !compare getDecomposition getStrength compare/2(Object); CompactNumberFormat getGroupingSize getRoundingMode isParseBigDecimal isStrict toString; DateFormat getCalendar getNumberFormat; DateFormat$Field getCalendarField; DateFormatSymbols getLocalPatternChars
    java.text: DecimalFormat getMultiplier getNegativePrefix getNegativeSuffix getPositivePrefix getPositiveSuffix getRoundingMode isDecimalSeparatorAlwaysShown isParseBigDecimal isStrict
    java.text: DecimalFormatSymbols * !clone equals !getAvailableLocales !getCurrency !getCurrencySymbol !getInstance !getInternationalCurrencySymbol; FieldPosition * equals; ListFormat getLocale getPatterns toString; MessageFormat format/2 getLocale
    java.text: NumberFormat getMaximumFractionDigits getMaximumIntegerDigits getMinimumFractionDigits getMinimumIntegerDigits isGroupingUsed isParseIntegerOnly; ParsePosition getErrorIndex getIndex; SimpleDateFormat toPattern; StringCharacterIterator getBeginIndex getEndIndex getIndex hashCode
    java.time: Clock systemUTC; DayOfWeek getValue minus plus; Duration getNano getSeconds getUnits hashCode isNegative isPositive isZero ofMillis ofNanos ofSeconds/1 parse toDays toDaysPart toHours toHoursPart toMillisPart toMinutes toMinutesPart toNanosPart toSeconds toSecondsPart toString withSeconds
    java.time: Instant getEpochSecond getNano hashCode isAfter isBefore parse toString; InstantSource system
    java.time: LocalDate from get getChronology getDayOfMonth getEra getLong getMonthValue getYear hashCode isAfter isBefore isEqual isLeapYear lengthOfMonth lengthOfYear minus of parse plus range toEpochDay toString until with withDayOfMonth
    java.time: LocalDateTime get getDayOfMonth getHour getLong getMinute getMonthValue getNano getSecond getYear hashCode isAfter isBefore minus of/5 of/6 of/7 ofInstant parse plus range toLocalDate toLocalTime toString truncatedTo until with
    java.time: LocalTime * !adjustInto !atDate !atOffset equals !format hashCode !isSupported !now/1 !of !ofNanoOfDay !ofSecondOfDay !query !toEpochSecond toString !truncatedTo !withHour !withMinute !withNano !withSecond now/1(ZoneId)
    java.time: Month firstDayOfYear firstMonthOfQuarter getValue length maxLength minLength minus plus; MonthDay getDayOfMonth getMonthValue hashCode isAfter isBefore isValidYear parse toString
    java.time: OffsetDateTime from getDayOfMonth getHour getMinute getMonthValue getNano getOffset getSecond getYear hashCode isAfter isBefore isEqual minus of/8 ofInstant parse plus range timeLineOrder toEpochSecond toInstant toLocalDate toLocalDateTime toLocalTime toString until with
    java.time: OffsetTime from get getHour getLong getMinute getNano getOffset getSecond hashCode isAfter isBefore isEqual minus parse plus toLocalTime toString until with
    java.time: Period getChronology getDays getMonths getUnits getYears hashCode isNegative isZero of ofDays ofMonths ofYears parse toString toTotalMonths withDays withMonths withYears; Year getValue hashCode isAfter isBefore isLeap isValidMonthDay length parse toString
    java.time: YearMonth getMonthValue getYear hashCode isAfter isBefore isLeapYear lengthOfYear parse toString; ZoneId * equals; ZoneOffset getTotalSeconds hashCode !normalized toString
    java.time: ZonedDateTime from getDayOfMonth getHour getMinute getMonthValue getNano getOffset getSecond getYear getZone minus minusDays minusHours minusMinutes minusMonths minusNanos minusSeconds minusWeeks minusYears of/8 parse plus plusDays plusHours plusMinutes plusMonths plusNanos plusSeconds plusWeeks plusYears range toLocalDate toLocalDateTime toLocalTime toString until with
    java.time.format: DateTimeFormatter getChronology getDecimalStyle getLocale getResolverFields getResolverStyle getZone parse parseBest parsedExcessDays parsedLeapSecond toFormat/0 toString; DecimalStyle * equals !getAvailableLocales hashCode !of !ofDefaultLocale toString
    java.time.format: TextStyle asNormal asStandalone isStandalone
    java.time.temporal: ChronoField getBaseUnit getRangeUnit isDateBased isTimeBased range; ChronoUnit getDuration; TemporalAdjusters * !dayOfWeekInMonth !firstInMonth !lastInMonth !ofDateAdjuster; TemporalQueries *; ValueRange * !checkValidIntValue !checkValidValue equals hashCode !of toString
    java.time.temporal: WeekFields * equals !of toString
    java.time.zone: ZoneOffsetTransition * equals !getDateTimeAfter !getInstant hashCode !of toString; ZoneOffsetTransitionRule * !createTransition equals !of toString; ZoneRules getStandardOffset getTransitionRules isFixedOffset toString; ZoneRulesProvider getAvailableZoneIds
    java.util: Arrays asList binarySearch/4 binarySearch/5 copyOf deepEquals equals/2 spliterator stream/3 toString binarySearch/2(byte) binarySearch/2(char) binarySearch/2(double) binarySearch/2(float) binarySearch/2(int) binarySearch/2(long) binarySearch/2(short) hashCode/1(boolean[]) hashCode/1(double[]) hashCode/1(float[]) hashCode/1(long[]) stream/1(Object[])
    java.util: Base64 * !getMimeEncoder/2; BitSet * !clone equals !valueOf valueOf/1(byte[]) valueOf/1(ByteBuffer) valueOf/1(LongBuffer); Calendar getAvailableCalendarTypes getFirstDayOfWeek getMinimalDaysInFirstWeek isLenient isSet
    java.util: Collection contains containsAll equals isEmpty parallelStream size spliterator stream toArray/0
    java.util: Collections * !addAll !checkedCollection !checkedList !checkedMap !checkedNavigableMap !checkedNavigableSet !checkedQueue !checkedSet !checkedSortedMap !checkedSortedSet !newSequencedSetFromMap !replaceAll !unmodifiableNavigableMap !unmodifiableNavigableSet !unmodifiableSequencedCollection !unmodifiableSequencedMap !unmodifiableSequencedSet
    java.util: Comparator * equals; Currency getCurrencyCode getDefaultFractionDigits getNumericCode toString; Date * equals !from !getTimezoneOffset !toGMTString !toInstant !toLocaleString; Deque !getFirst !getLast peekFirst peekLast; DoubleSummaryStatistics *; Enumeration hasMoreElements
    java.util: EventListenerProxy getListener; EventObject getSource; Formatter ioException toString; GregorianCalendar getGregorianChange isWeekDateSupported; Hashtable isEmpty size; HexFormat delimiter isHexDigit isUpperCase of prefix suffix toHighHexDigit toLowHexDigit toString; IntSummaryStatistics *
    java.util: Iterator hasNext; LinkedList !getFirst !getLast; List copyOf get of; Locale * !availableLocales !caseFoldLanguageTag !clone equals !filterTags/2 !forLanguageTag !getDefault/1 !getExtension !getISOCountries/0 !getISOLanguages !getUnicodeLocaleType !lookup !lookupTag !of toString
    java.util: Locale$Builder build; Locale$LanguageRange getRange getWeight toString; LongSummaryStatistics *; Map containsKey containsValue copyOf entry entrySet equals isEmpty keySet of ofEntries size values; Map$Entry equals getKey getValue
    java.util: NavigableSet descendingIterator descendingSet headSet subSet tailSet; Objects equals isNull nonNull toString; Observable hasChanged; Optional empty isEmpty isPresent of ofNullable orElse stream toString; OptionalDouble empty hashCode isEmpty isPresent of orElse toString
    java.util: OptionalInt empty hashCode isEmpty isPresent of orElse toString; OptionalLong empty hashCode isEmpty isPresent of orElse toString; PriorityQueue comparator; Queue peek; Random from; ResourceBundle getBaseBundleName getLocale; Scanner delimiter ioException locale radix toString
    java.util: SequencedCollection getFirst getLast reversed; SequencedMap * !pollFirstEntry !pollLastEntry !putFirst !putLast; ServiceLoader toString; Set copyOf of; SimpleTimeZone getRawOffset useDaylightTime; SortedSet comparator headSet subSet tailSet; Spliterators * !spliterator/4
    java.util: Spliterators$AbstractDoubleSpliterator characteristics estimateSize; Spliterators$AbstractIntSpliterator characteristics estimateSize; Spliterators$AbstractLongSpliterator characteristics estimateSize; Spliterators$AbstractSpliterator characteristics estimateSize
    java.util: StringJoiner length toString; TimeZone getID; TreeMap comparator; UUID getLeastSignificantBits getMostSignificantBits hashCode toString variant version
    java.util.concurrent: CompletableFuture delayedExecutor; ConcurrentHashMap newKeySet/0; ConcurrentHashMap$KeySetView getMappedValue !spliterator; ConcurrentSkipListMap comparator; CountedCompleter getCompleter getPendingCount getRoot; CyclicBarrier getParties; Flow defaultBufferSize
    java.util.concurrent: ForkJoinPool commonPool getFactory getUncaughtExceptionHandler; ForkJoinTask adapt; ForkJoinWorkerThread getPool; Phaser getParent getRoot; PriorityBlockingQueue comparator; RecursiveTask getRawResult
    java.util.concurrent: ScheduledThreadPoolExecutor * !getQueue !schedule !scheduleAtFixedRate !scheduleWithFixedDelay !shutdownNow !submit; StructuredTaskScope$Joiner * !onComplete !onFork !result; SubmissionPublisher getClosedException getExecutor getMaxBufferCapacity isClosed
    java.util.concurrent: ThreadPoolExecutor allowsCoreThreadTimeOut getCorePoolSize getMaximumPoolSize getQueue getRejectedExecutionHandler getThreadFactory; TimeUnit * !of !toChronoUnit !valueOf
    java.util.concurrent.atomic: AtomicInteger get; AtomicIntegerArray length; AtomicLong get; AtomicLongArray length; AtomicReference get; AtomicReferenceArray length
    java.util.concurrent.locks: AbstractQueuedLongSynchronizer owns; AbstractQueuedSynchronizer owns; ReentrantLock isFair; ReentrantReadWriteLock isFair readLock writeLock; StampedLock isLockStamp isOptimisticReadStamp isReadLockStamp isWriteLockStamp
    java.util.function: BiConsumer andThen; BiFunction andThen; BiPredicate and negate or; BinaryOperator maxBy minBy; Consumer andThen; DoubleConsumer andThen; DoublePredicate and negate or; DoubleUnaryOperator andThen compose identity; Function andThen compose identity; IntConsumer andThen
    java.util.function: IntPredicate and negate or; IntUnaryOperator andThen compose identity; LongConsumer andThen; LongPredicate and negate or; LongUnaryOperator andThen compose identity; Predicate and isEqual negate not or; UnaryOperator identity
    java.util.jar: Attributes$Name hashCode toString; JarEntry getAttributes; JarFile baseVersion runtimeVersion; JarInputStream getManifest; Manifest getEntries getMainAttributes
    java.util.logging: Handler * !isLoggable; Level getName getResourceBundleName hashCode intValue toString; LogManager getLoggingMXBean; LogRecord * !getMillis !getSourceClassName !getSourceMethodName !setLongThreadID; Logger getName getParent; MemoryHandler getPushLevel
    java.util.regex: Matcher group groupCount hasAnchoringBounds hasMatch hasTransparentBounds hitEnd pattern regionEnd regionStart requireEnd toString end/1(String) start/1(String); Pattern flags pattern toString
    java.util.stream: BaseStream *; Collectors * !collectingAndThen !filtering !flatMapping !groupingBy !groupingByConcurrent !mapping !partitioningBy !teeing !toUnmodifiableMap
    java.util.stream: DoubleStream builder concat distinct dropWhile empty filter flatMap generate iterate/2 limit map mapMulti mapToInt mapToLong mapToObj of peek skip sorted takeWhile; Gatherer defaultCombiner defaultFinisher defaultInitializer of ofSequential
    java.util.stream: IntStream builder concat distinct dropWhile empty filter flatMap generate iterate/2 limit map mapMulti mapToDouble mapToLong mapToObj of peek range rangeClosed skip sorted takeWhile
    java.util.stream: LongStream builder concat distinct dropWhile empty filter flatMap generate iterate/2 limit map mapMulti mapToDouble mapToInt mapToObj of peek range rangeClosed skip sorted takeWhile
    java.util.stream: Stream * !allMatch !anyMatch !builder !collect !count !findAny !findFirst !gather !max !min !noneMatch !ofNullable !reduce !toArray !toList; Stream$Builder build; StreamSupport doubleStream/3 intStream/3 longStream/3 stream/3
    java.util.zip: CRC32C getValue; CheckedInputStream getChecksum; CheckedOutputStream getChecksum; ZipEntry * hashCode !setCreationTime !setLastAccessTime !setLastModifiedTime toString; ZipFile getName
    """;
  /** Methods that give a new object every time. */
  private static final String NEW = """
    java.io: InputStream nullInputStream; OutputStream nullOutputStream; Reader nullReader of; Writer nullWriter
    java.lang: Byte toString/1; Character toChars/1 toString/1; Double valueOf; Float valueOf; Integer toBinaryString toHexString toOctalString toString/1 toUnsignedString/1; Long toBinaryString toHexString toOctalString toString/1; ProcessBuilder start; Runtime exec; Short toString/1; String chars codePoints copyValueOf getBytes/0 join toCharArray; Thread ofPlatform ofVirtual startVirtualThread
    java.net: URI create toURL; URL of toURI
    java.nio: ByteBuffer allocate allocateDirect wrap; CharBuffer allocate wrap; DoubleBuffer allocate wrap; FloatBuffer allocate wrap; IntBuffer allocate wrap; LongBuffer allocate wrap; ShortBuffer allocate wrap
    java.nio.charset: Charset decode encode
    java.nio.file: Files newBufferedReader/1 readAllLines/1
    java.sql: Date valueOf/1(LocalDate); Time valueOf; Timestamp from valueOf
    java.time: Clock fixed systemDefaultZone tickMillis tickMinutes tickSeconds; Instant atOffset atZone; LocalDate atStartOfDay atTime now of/3 ofEpochDay ofYearDay; LocalDateTime atOffset atZone now; LocalTime atDate atOffset; MonthDay atYear now of/2; OffsetDateTime atZoneSimilarLocal now toOffsetTime toZonedDateTime; OffsetTime atDate now
    java.time: Year atDay atMonth atMonthDay now of; YearMonth atDay atEndOfMonth now of/2; ZonedDateTime now toOffsetDateTime truncatedTo withDayOfMonth withDayOfYear withHour withMinute withMonth withNano withSecond withYear
    java.util: Collections enumeration list nCopies singleton singletonList; Date clone from; EnumSet allOf noneOf of/1 of/2 range; HashMap newHashMap; HashSet newHashSet; LinkedHashMap newLinkedHashMap; LinkedHashSet newLinkedHashSet; List of/1(Object) of/2; Locale getAvailableLocales getISOCountries/0 getISOLanguages; Map entry of/2; Optional of; OptionalDouble of; OptionalInt of; OptionalLong of
    java.util: Scanner match; ServiceLoader load/1 loadInstalled; Set of/1(Object) of/2; Spliterators iterator; SplittableRandom split/0; TimeZone getAvailableIDs/0; UUID nameUUIDFromBytes randomUUID; WeakHashMap newWeakHashMap
    java.util.concurrent: Executors defaultThreadFactory newCachedThreadPool/0 newFixedThreadPool/1 newSingleThreadExecutor/0 newWorkStealingPool/0; ThreadLocalRandom doubles ints longs
    java.util.regex: Matcher results toMatchResult; Pattern compile matcher splitAsStream
    java.util.stream: Collectors joining/0 toList toSet toUnmodifiableList toUnmodifiableSet; DoubleStream builder; IntStream builder; LongStream builder; Stream builder
    """;
  /** Methods that never give null. */
  private static final String SURE = """
    java.io: ByteArrayOutputStream toByteArray; DataInput readUTF; DataInputStream readUTF; File * !getParent !getParentFile !list !listFiles !listRoots !toURL; FileOutputStream *; FilePermission newPermissionCollection; InputStream *; ObjectInputFilter * !checkInput; ObjectStreamClass toString
    java.io: OutputStream *; PrintStream append charset; Reader nullReader of; StringWriter *; Writer nullWriter
    java.lang: Boolean describeConstable toString valueOf/1(String); Byte describeConstable toString; CharSequence * toString; Character describeConstable toChars toString
    java.lang: Class * !cast !forName/2 !forPrimitiveName !getAnnotatedSuperclass !getAnnotation !getCanonicalName !getClassLoader !getComponentType !getDeclaredAnnotation !getDeclaringClass !getEnclosingClass !getEnclosingConstructor !getEnclosingMethod !getEnumConstants !getGenericSuperclass !getModule !getPackage !getPermittedSubclasses !getProtectionDomain !getRecordComponents !getResource !getResourceAsStream !getSigners !getSuperclass toString
    java.lang: Double describeConstable resolveConstantDesc valueOf/1(String); Enum getDeclaringClass name valueOf; Enum$EnumDesc of; Float describeConstable resolveConstantDesc valueOf/1(String)
    java.lang: Integer * !getInteger/1 !getInteger/2 getInteger/2(int) toString !toUnsignedString/2 !valueOf/1 valueOf/1(String); Iterable iterator; Long * !getLong/1 !getLong/2 getLong/2(long) toString !toUnsignedString !valueOf/1 valueOf/1(String); Module addExports addOpens addReads addUses toString
    java.lang: ModuleLayer defineModules/3 defineModulesWithOneLoader/3; ModuleLayer$Controller * !layer; Object getClass; Package getName getPackages toString; ProcessBuilder * !command/0 !directory/0 !environment !redirectError/0 !redirectInput/0 !redirectOutput/0
    java.lang: ProcessBuilder$Redirect appendTo from to; Record toString; Runtime exec; Runtime$Version parse toString; ScopedValue newInstance where; ScopedValue$Carrier where; Short * toString !valueOf/1 valueOf/1(String); StableValue function intFunction of supplier
    java.lang: StackTraceElement getClassName getMethodName toString; StackWalker getInstance/2; String * !splitWithDelimiters toString !transform !valueOf/1 valueOf/1(boolean) valueOf/1(char) valueOf/1(char[]) valueOf/1(double) valueOf/1(float) valueOf/1(int) valueOf/1(long); StringBuffer * toString
    java.lang: StringBuilder * toString; Thread currentThread getAllStackTraces getStackTrace getState ofPlatform ofVirtual startVirtualThread; ThreadLocal withInitial
    java.lang.reflect: AccessFlag maskToAccessFlags; AccessFlag$Location flags; AnnotatedArrayType getAnnotatedGenericComponentType; AnnotatedElement * !getAnnotation !getDeclaredAnnotation; AnnotatedParameterizedType getAnnotatedActualTypeArguments; AnnotatedTypeVariable getAnnotatedBounds
    java.lang.reflect: AnnotatedWildcardType * !getAnnotatedOwnerType; Array newInstance; ClassFileFormatVersion latest !valueOf/1 valueOf/1(String); Constructor * !getAnnotatedReceiverType !getAnnotation; Executable getAnnotatedParameterTypes getDeclaringClass getParameterAnnotations
    java.lang.reflect: Field * !get !getAnnotation toString; GenericArrayType *; Method * !getAnnotation !getDefaultValue !invoke; Parameter accessFlags toString; ParameterizedType * !getOwnerType; Proxy newProxyInstance; RecordComponent * !getAnnotation !getGenericSignature toString
    java.lang.reflect: TypeVariable getAnnotatedBounds getBounds; WildcardType *
    java.math: BigDecimal * !divide/2 !divide/3 divide/2(MathContext) divide/2(RoundingMode) divide/3(RoundingMode) !pow/1 !setScale/2 setScale/2(RoundingMode); BigInteger * !nextProbablePrime !parallelMultiply !sqrt; MathContext toString; RoundingMode !valueOf/1 valueOf/1(String)
    java.net: DatagramPacket getSocketAddress; HttpCookie parse toString; IDN *; Inet4Address * !ofLiteral; Inet6Address getAddress getByAddress; InetAddress getByAddress; InetSocketAddress createUnresolved; InterfaceAddress toString
    java.net: NetworkInterface getInetAddresses getNetworkInterfaces getSubInterfaces inetAddresses networkInterfaces subInterfaces toString; ProxySelector of; SocketPermission newPermissionCollection; URI create normalize parseServerAuthority relativize resolve toURL; URL of toURI
    java.net: URLClassLoader newInstance; UnixDomainSocketAddress of
    java.nio: Buffer * !duplicate !slice; ByteBuffer * !alignedSlice !asReadOnlyBuffer !duplicate !get !put !slice; CharBuffer * !append !get/2 !get/4 !order !put/2 !put/4 put/2(char) !slice/2 toString; DoubleBuffer allocate wrap; FloatBuffer allocate wrap; IntBuffer allocate wrap
    java.nio: LongBuffer allocate wrap; MappedByteBuffer force load; ShortBuffer allocate wrap
    java.nio.charset: Charset availableCharsets decode defaultCharset encode forName/1 name; CharsetDecoder decode/1 onMalformedInput onUnmappableCharacter replaceWith reset; CharsetEncoder encode/1 onMalformedInput onUnmappableCharacter replaceWith replacement reset
    java.nio.file: FileSystem getPath; FileVisitor *; Files * !createTempDirectory !createTempFile !getAttribute !getFileAttributeView !getFileStore !newByteChannel/3 !newOutputStream !probeContentType !readSymbolicLink; Path * !getFileName !getParent !getRoot !resolve/2 toString; Paths get
    java.nio.file.attribute: AclEntry flags newBuilder permissions toString; AclEntry$Builder *; FileTime from fromMillis; PosixFilePermissions *
    java.sql: Date valueOf/1(LocalDate); DriverManager getDrivers; JDBCType getVendor !valueOf/1 valueOf/1(String); Time valueOf; Timestamp from valueOf
    java.text: ListFormat getInstance/1 getInstance/3 getPatterns; MessageFormat format/2 getFormats getFormatsByArgumentIndex
    java.time: Clock * !getZone !instant !system !systemUTC !withZone; DayOfWeek getDisplayName; Duration parse toString; Instant atOffset atZone parse toString; InstantSource fixed; LocalDate * !datesUntil !getChronology !getDayOfWeek !getEra !getMonth !query toString
    java.time: LocalDateTime * !adjustInto !getDayOfWeek !getMonth !query !toLocalDate !toLocalTime toString; LocalTime adjustInto atDate atOffset format from minus now ofInstant parse plus range toString with; Month getDisplayName; MonthDay * !adjustInto !getMonth !query !range toString
    java.time: OffsetDateTime * !getDayOfWeek !getMonth !getOffset !query !toLocalDate !toLocalDateTime !toLocalTime toString; OffsetTime * !getOffset !query !range !toLocalTime toString; Period parse toString; Year * !adjustInto !minus !plus !query !range toString !with
    java.time: YearMonth * !adjustInto !getMonth !minus !plus !query !range toString !with; ZoneId *; ZonedDateTime * !getDayOfWeek !getMonth !getOffset !getZone !query !toLocalDate !toLocalDateTime !toLocalTime toString
    java.time.format: DateTimeFormatter * !getChronology !getDecimalStyle !getLocale !getResolverFields !getResolverStyle !getZone !parseUnresolved !parsedExcessDays !parsedLeapSecond toString; DateTimeFormatterBuilder * !getLocalizedDateTimePattern
    java.time.format: DecimalStyle * !getAvailableLocales !of !ofDefaultLocale toString
    java.time.temporal: TemporalAdjusters *; TemporalQueries *; ValueRange of toString; WeekFields toString
    java.util: AbstractCollection toArray; ArrayDeque element getFirst getLast pop remove removeFirst removeLast; Arrays *; BitSet * !clone; Calendar getTime; Collection * !toArray/1 toArray/1(Object[])
    java.util: Collections * !max !min !unmodifiableSequencedCollection !unmodifiableSequencedMap !unmodifiableSequencedSet; Comparator *; Currency getAvailableCurrencies getNumericCodeAsString; Date clone from; Deque descendingIterator; EnumSet allOf noneOf of range; Formatter format toString
    java.util: GregorianCalendar from getGregorianChange; HashMap newHashMap; HashSet newHashSet; HexFormat formatHex/2 formatHex/4 ofDelimiter toHexDigits/2(byte) withDelimiter withLowerCase withPrefix withSuffix; LinkedHashMap newLinkedHashMap; LinkedHashSet newLinkedHashSet
    java.util: List copyOf listIterator of subList toArray; Locale * !caseFoldLanguageTag !clone !filterTags/2 !forLanguageTag !getDefault !getExtension !getUnicodeLocaleType !lookup !lookupTag !of toString; Locale$Builder *; Locale$LanguageRange parse/1
    java.util: Map copyOf entry entrySet keySet of ofEntries values; NavigableMap descendingMap; NavigableSet descendingIterator descendingSet headSet subSet tailSet; Objects * !toString; Optional empty get of ofNullable or orElseThrow stream toString; OptionalDouble * toString; OptionalInt * toString
    java.util: OptionalLong * toString; PropertyPermission newPermissionCollection; Random from; ResourceBundle getKeys getObject getString getStringArray keySet; ResourceBundle$Control toResourceName; Scanner match reset skip toString useDelimiter useLocale useRadix; SequencedCollection reversed
    java.util: SequencedMap sequencedEntrySet sequencedKeySet sequencedValues; ServiceLoader load loadInstalled toString; Set *; SortedMap headMap subMap tailMap; SortedSet headSet subSet tailSet; Spliterators iterator spliterator spliteratorUnknownSize; SplittableRandom split; StringJoiner *; UUID *
    java.util: WeakHashMap newWeakHashMap
    java.util.concurrent: BlockingDeque element remove takeFirst takeLast; BlockingQueue take; CompletableFuture * !anyOf !copy !defaultExecutor !exceptionNow !get !getNow !join !newIncompleteFuture !resultNow !state; CompletionService submit; CompletionStage *; ConcurrentHashMap newKeySet
    java.util.concurrent: ExecutorService * !invokeAny/3; Executors *; ForkJoinPool !submit/1 submit/1(Callable) submit/1(Runnable); ForkJoinTask adapt adaptInterruptible fork invokeAll; LinkedBlockingDeque element remove; ScheduledExecutorService *; StructuredTaskScope open
    java.util.concurrent: StructuredTaskScope$Joiner * !result; ThreadLocalRandom doubles ints longs
    java.util.concurrent.atomic: AtomicIntegerFieldUpdater newUpdater; AtomicLongFieldUpdater newUpdater; AtomicReferenceFieldUpdater newUpdater
    java.util.function: BiConsumer andThen; BiFunction andThen; BiPredicate and negate or; BinaryOperator maxBy minBy; Consumer andThen; DoubleConsumer andThen; DoublePredicate and negate or; DoubleUnaryOperator *; Function * !apply; IntConsumer andThen; IntPredicate and negate or; IntUnaryOperator *
    java.util.function: LongConsumer andThen; LongPredicate and negate or; LongUnaryOperator *; Predicate *; UnaryOperator identity
    java.util.logging: Logger getAnonymousLogger
    java.util.regex: Matcher * !group !namedGroups !pattern !quoteReplacement !replaceAll !replaceFirst toString; Pattern compile matcher quote splitAsStream
    java.util.stream: BaseStream *; Collector of; Collectors *; DoubleStream builder concat empty findAny findFirst generate iterate mapMulti max min of reduce sorted; Gatherer defaultCombiner defaultFinisher defaultInitializer of ofSequential; Gatherers *
    java.util.stream: IntStream builder concat empty findAny findFirst generate iterate mapMulti max min of range rangeClosed reduce sorted; LongStream builder concat empty findAny findFirst generate iterate mapMulti max min of range rangeClosed reduce sorted
    java.util.stream: Stream builder concat empty findAny findFirst generate iterate max min of ofNullable reduce/1 toArray/0 toList; Stream$Builder add build; StreamSupport *
    java.util.zip: ZipEntry clone getName getTimeLocal setCreationTime setLastAccessTime setLastModifiedTime; ZipFile entries getName stream
    """;
  private static final Map<String, Set<String>> PURE = read(KNOWN), FRESH = read(NEW), PRESENT = read(SURE);
  private static final Set<String> SHARED = Set.of("equals/1", "hashCode/0", "toString/0");
  private static Map<String, Set<String>> read(String text) {
    Map<String, Set<String>> all = new HashMap<>(); for (String line : text.split("\n")) { int colon = line.indexOf(':'); for (String one : line.substring(colon + 1).split(";")) { String[] words = one.trim().split(" "); all.put(line.substring(0, colon) + "." + words[0], new HashSet<>(Arrays.asList(words).subList(1, words.length))); } } return all;
  }

  static boolean isPure(IMethodBinding m) {
    if (m.getDeclaringClass().isEnum() && m.getName().equals("values")) return true;
    // The text of an exception that makes its own is built anew, the others hand theirs out.
    Boolean told = told(PURE, m); if (told != null) return told; IMethodBinding above = m.getName().equals("getMessage") ? null : Code.overridden(m); return above != null && above != m && isPure(above.getMethodDeclaration());
  }
  static boolean isPresent(IMethodBinding m) {
    m = m.getMethodDeclaration(); Boolean told = told(PRESENT, m); if (told != null) return told; if (m.getDeclaringClass().isEnum() && Modifier.isStatic(m.getModifiers()) && (m.getName().equals("values") || m.getName().equals("valueOf"))) return m.getParameterTypes().length < 2; IMethodBinding above = Code.overridden(m); return above != null && above != m && isPresent(above);
  }
  /** What a list says about a method, null when it doesn't name it. */
  private static Boolean told(Map<String, Set<String>> all, IMethodBinding m) {
    String name = m.getName(), type = m.getDeclaringClass().getErasure().getBinaryName(); if (type == null) return false; ITypeBinding[] given = m.getParameterTypes(); Set<String> names = all.getOrDefault(type, Set.of()); String one = name + "/" + given.length; if (isTyped(names, one, given)) return true;
    if (names.contains("!" + name) || names.contains("!" + one)) return false; return names.contains(name) || names.contains(one) || names.contains("*") && !SHARED.contains(one) ? true : null;
  }
  private static boolean isTyped(Set<String> names, String one, ITypeBinding[] given) { return given.length > 0 && names.contains(one + "(" + given[given.length - 1].getErasure().getName() + ")"); }
  /** Whether what a method gives is an object that nobody else has. */
  static boolean isNew(IMethodBinding m) {
    m = m.getMethodDeclaration(); String name = m.getName(), type = m.getDeclaringClass().getErasure().getBinaryName(); ITypeBinding[] given = m.getParameterTypes(); if (type == null) return false; if (m.getDeclaringClass().isEnum() && name.equals("values")) return true;
    if (type.equals("java.util.Arrays")) return name.startsWith("copyOf") && given[given.length - 1].isPrimitive() || (name.equals("stream") && given[0].getComponentType().isPrimitive() || name.equals("spliterator")) && given.length == 1; Set<String> names = FRESH.getOrDefault(type, Set.of()); return names.contains(name) || names.contains(name + "/" + given.length) || isTyped(names, name + "/" + given.length, given);
  }
}
