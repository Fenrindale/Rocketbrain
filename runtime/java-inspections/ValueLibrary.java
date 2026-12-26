import java.util.HashMap;
import java.util.Map;
import java.util.Set;
import org.eclipse.jdt.core.dom.*;

/** What the methods of the JDK do with values, from their documentation: which never give null, which may, and which leave the fields of other classes alone. */
final class ValueLibrary {
  private ValueLibrary() {}
  /** Signs before a name: "+" never gives null, "?" may give null, "=" changes nothing, "~" changes only its own object, "^" gives this object back, "." is not what the classes above say. A method can have two signs. "/1" is the form with one parameter, "!0" says that a null for the first parameter stops the method. */
  private static final String TABLE = """
    java.io.BufferedInputStream new/1!0
    java.io.BufferedReader ~readLine new/1!0
    java.io.ByteArrayInputStream new/1!0
    java.io.ByteArrayOutputStream +=toByteArray =size ~reset ~write/1 ~write/3!0 =toString
    java.io.DataInputStream +readUTF/0 +readUTF/1!0 readFully!0
    java.io.DataOutputStream writeUTF!0 =size
    java.io.File +=getName +=getPath =getParent +=getAbsolutePath +=getAbsoluteFile +getCanonicalFile +toURI +=toPath ?list ?listFiles ~delete ~mkdirs ~mkdir =getParentFile +getCanonicalPath ~renameTo +~createTempFile!0 =isAbsolute ~createNewFile new/1!0 new/2!1 =.compareTo
    java.io.FileInputStream new/1!0
    java.io.FileOutputStream new/1!0
    java.io.FileReader new/1!0
    java.io.FileWriter new/1!0
    java.io.FilterInputStream read/1!0 read/3!0
    java.io.FilterOutputStream write/1!0 write/3!0
    java.io.InputStream ~read/0 ~read/1!0 ~read/3!0 ~close ~skip ~mark ~reset =markSupported +~readAllBytes +~readNBytes/1 ~readNBytes/3!0 ~transferTo
    java.io.InputStreamReader new/1!0 new/2!01
    java.io.OutputStream ~write/1!0 ~write/3!0 ~flush ~close
    java.io.OutputStreamWriter new/1!0
    java.io.PrintStream ~println ~print ~printf/2!0 ~printf/3!1 ~flush ~format/2!0 ~format/3!1 ~write/1 ~write/3!0 ~close new/1!0
    java.io.PrintWriter ~write/1 ~write/3!0 ~flush ~close printf/2!0 printf/3!1 new/1!0
    java.io.Reader ~read/0 ~read/1!0 ~read/3!0 ~close
    java.io.StringReader new/1!0
    java.io.StringWriter =toString +=getBuffer
    java.io.Writer ~write/1!0 ~write/3!0 ~append ~flush ~close
    java.lang.Boolean =booleanValue =equals =.compareTo!0 =hashCode +=toString +valueOf =getBoolean =parseBoolean
    java.lang.Byte =equals =compareTo!0 =hashCode +=toString/0 +toString/1 valueOf!0
    java.lang.CharSequence +toString =length =charAt =isEmpty +=subSequence +=chars
    java.lang.Character =charValue =equals =compareTo!0 =hashCode +=toString/0 +toString/1 +=valueOf +toChars/1 toChars/3!1
    java.lang.Class +=getName +=getSimpleName +=getPackageName ?getResource!0 ?getResourceAsStream!0 =getSuperclass =isInstance =getAnnotation!0 +=getMethods =isInterface =cast =getModule =getClassLoader +=getInterfaces +=getMethod!0 +=getTypeName +=getConstructor +=asSubclass!0 +=getNestHost +forName/1 forName/2!01 +forName/3 =isEnum =isArray =getComponentType +newInstance =isPrimitive +=getDeclaredMethods +=getDeclaredFields =isAssignableFrom!0 +=getDeclaredField!0 =getCanonicalName =getEnclosingClass =getModifiers =isAnnotationPresent!0 +=getDeclaredConstructor =getPackage =getProtectionDomain =desiredAssertionStatus +=getDeclaredMethod!0 =isRecord +getTypeParameters +getConstructors +getAnnotations +arrayType +descriptorString getField!0
    java.lang.ClassLoader ?getResource ?getResourceAsStream ?getSystemResourceAsStream
    java.lang.Comparable =compareTo!0
    java.lang.Double =equals =compareTo!0 =hashCode =toString/0 +=valueOf =compare =isNaN +=valueOf/1!0 parseDouble!0
    java.lang.Enum +=name =ordinal +getDeclaringClass +valueOf!01 =compareTo!0 =equals
    java.lang.Float =equals =compareTo!0 =hashCode =toString/0 +=valueOf =compare =isNaN
    java.lang.Integer =getInteger =equals =compareTo!0 =hashCode +=toString/0 +.toString/1 +toString/2 +=valueOf/1!0 +valueOf/2!0 =compare =parseInt!0 +toHexString =intValue =signum =bitCount +toBinaryString +=decode!0 =sum =max =min new/1!0
    java.lang.Iterable +iterator
    java.lang.Long =getLong =equals =compareTo!0 =hashCode +=toString/0 +toString/1 +toString/2 +=valueOf/1 +valueOf/2!0 =compare =parseLong!0 +toHexString =longValue =intValue =signum
    java.lang.Math =max =min =abs =floorMod =floorDiv =sqrt =pow =round =signum =hypot =log
    java.lang.Module =getName =isNamed =getDescriptor =getLayer getResourceAsStream!0 isExported/1!0 isExported/2!01 isOpen/1!0 isOpen/2!01
    java.lang.Object =equals +=getClass
    java.lang.ProcessBuilder +start =command/0 +command/1!0 =directory/0 +~directory/1 =redirectErrorStream/0 +~redirectErrorStream/1
    java.lang.Record +toString
    java.lang.Runtime +exec!0 =getRuntime addShutdownHook!0
    java.lang.Short =equals =compareTo!0 =hashCode +=toString/0 +toString/1 +=valueOf/1 +valueOf/2!0
    java.lang.StackTraceElement +=getClassName +=getMethodName ?=getFileName
    java.lang.String =transform!0 +=toString =length =charAt +=substring +=subSequence +=trim +=strip +=stripLeading +=stripTrailing +=toLowerCase/0 +=toLowerCase/1!0 +=toUpperCase/0 +=toUpperCase/1!0 =equals =equalsIgnoreCase =contains!0 =startsWith!0 =endsWith!0 +=split!0 +=format/2!0 +=format/3!1 +=formatted =hashCode =compareTo!0 =isEmpty =isBlank +=chars +=getBytes/0 +=getBytes/1!0 getBytes/4!2 +=toCharArray +=replace!01 +=replaceAll!01 +=replaceFirst!01 =matches!0 +=lines +concat!0 +intern +join!01 +repeat +=indent +=describeConstable +=valueOf/1 +=valueOf/3!0 =codePointAt =getChars!2 contentEquals!0 regionMatches/4!1 =regionMatches/5!2 +copyValueOf!0 =compareToIgnoreCase!0 +stripIndent +translateEscapes +codePoints indexOf/1!0 lastIndexOf/1!0 new/1!0 new/2!01
    java.lang.StringBuffer +~^append +^reverse +^insert +^delete +^deleteCharAt +^replace!2 +=toString =length =charAt
    java.lang.StringBuilder +~^append +^reverse +^insert +^delete +^deleteCharAt +^replace!2 +=toString indexOf/2!0 =isEmpty +~^appendCodePoint lastIndexOf/2!0 new/1!0
    java.lang.System =lineSeparator arraycopy!02 getProperty!0 =getenv/0 setProperty!01 =getSecurityManager
    java.lang.Thread =getName =isInterrupted =isAlive +=getState +=getStackTrace +=currentThread =getId setName!0 +startVirtualThread +ofVirtual +ofPlatform +getAllStackTraces new/2!1
    java.lang.ThreadLocal +withInitial!0
    java.lang.Throwable addSuppressed!0
    java.lang.invoke.MethodHandles +lookup
    java.lang.ref.Reference ?get
    java.lang.reflect.AccessibleObject setAccessible/2!0
    java.lang.reflect.AnnotatedElement =isAnnotationPresent!0
    java.lang.reflect.Array +=newInstance
    java.lang.reflect.Constructor +newInstance
    java.lang.reflect.Field +=getName +=getType =get =getModifiers
    java.lang.reflect.Method +=getName +=getReturnType +=getDeclaringClass +=getParameterTypes =getModifiers =getAnnotation!0 =isAnnotationPresent!0
    java.lang.reflect.Proxy +newProxyInstance!12
    java.math.BigDecimal +=add +=subtract +=multiply +=negate +=setScale/1 +=unscaledValue +=divide/1 +=valueOf =equals =signum =.compareTo =intValue =longValue =doubleValue =scale +=stripTrailingZeros +toPlainString +toBigInteger +divide/2 +divide/3 +setScale/2 +abs +round +max +min +remainder +toEngineeringString +movePointLeft +toBigIntegerExact new/1!0
    java.math.BigInteger +=add +=subtract +=multiply =intValue =signum =equals +=valueOf +=divide +=mod +=toString/1 =.compareTo =longValue =bitLength +=pow +=negate +=toByteArray +abs +gcd +max +shiftLeft +remainder +probablePrime new/1!0
    java.net.InetSocketAddress =getAddress =getPort +createUnresolved!0
    java.net.URI =getHost =toString +toURL +resolve!0 +normalize +create!0 =getScheme =getPort =getRawPath new/1!0
    java.net.URL +toURI openConnection/1!0 =getProtocol =getPath =getHost =getPort =getFile new/1!0
    java.net.URLDecoder decode/2!0
    java.net.URLEncoder encode/2!01
    java.net.http.HttpClient +newBuilder
    java.net.http.HttpRequest +newBuilder
    java.net.http.HttpResponse.BodyHandlers +ofString
    java.nio.Buffer =hasRemaining =remaining =position/0 +position/1 =limit/0 +limit/1 =capacity +flip +clear +rewind +mark +reset
    java.nio.ByteBuffer +array +flip +=order/0 +~order/1!0 +allocate +wrap!0 +compact +putInt +allocateDirect =position/0 +position/1 =limit/0 +limit/1 +rewind +clear
    java.nio.CharBuffer +put/1!0 +put/3!0 +wrap!0 +allocate +array +toString +~flip
    java.nio.charset.Charset +=name +encode!0 +decode!0 +forName/1!0 +defaultCharset
    java.nio.file.FileSystem +getPath!0
    java.nio.file.FileVisitor +preVisitDirectory!1 +visitFile!1 +visitFileFailed!1 +postVisitDirectory
    java.nio.file.Files +readString/1!0 +readString/2!01 +list!0 +readAllLines/1!0 +readAllLines/2!01 +newBufferedReader/1!0 +newBufferedReader/2!01 +getOwner!0 +~createDirectories!0 +~createFile!0 exists!0 isDirectory!0 isRegularFile!0 size!0 probeContentType!0 +newInputStream!0 newOutputStream!0 +newBufferedWriter/2!0 +newBufferedWriter/3!01 +readAllBytes!0 +~write/3!01 +~write/4!012 +walk!0 ~delete!0 ~deleteIfExists!0 ~copy/2!01 +~copy/3!01 +~move!01 +getLastModifiedTime!0 ~createTempDirectory/2 ~createTempDirectory/3!0 ~createTempFile/3 ~createTempFile/4!0 notExists!0 +newDirectoryStream/1!0 +newDirectoryStream/2!01 isReadable!0 +~createDirectory!0 +lines/1!0 +writeString!01 +find +readAttributes +walkFileTree +walkFileTree/2!01
    java.nio.file.Path =getParent =getFileName +=getFileSystem +=toAbsolutePath +=normalize +=resolve/1!0 +=relativize!0 +=toFile +=getName +=subpath +=toUri +=toString +=of!0 =getRoot =startsWith!0 =endsWith!0 =getNameCount +toRealPath =isAbsolute +=resolveSibling!0 =equals +=iterator
    java.nio.file.Paths +get!0
    java.nio.file.SimpleFileVisitor +preVisitDirectory!01 +visitFile!01 +visitFileFailed!01 +postVisitDirectory!0
    java.security.MessageDigest getInstance/1!0 getInstance/2!01 update/1!0
    java.sql.Date valueOf!0
    java.sql.Timestamp valueOf!0
    java.text.DecimalFormat new/1!0
    java.text.Format format/3!12 parseObject/2!1
    java.text.MessageFormat +=format/2!0 .+format/3
    java.text.SimpleDateFormat new/1!0
    java.time.Clock +systemDefaultZone +fixed
    java.time.DayOfWeek +getDisplayName
    java.time.Duration =ofSeconds/1 =ofMillis =isNegative =getSeconds +parse!0 +toString plus/1!0 plus/2!1 minus/1!0 between!0
    java.time.Instant +=toString +parse!0 +atZone!0 +atOffset plus/1!0 plus/2!1 =isBefore!0 =isAfter!0 until/1!0 until/2!01 now/1!0
    java.time.LocalDate +plusDays +minusDays +atStartOfDay/0 +atStartOfDay/1!0 +=toString +now/0 +now/1!0 +of +parse/1!0 +parse/2!01 +ofEpochDay +ofYearDay +from +ofInstant +plusWeeks +plusMonths +plusYears +minusWeeks +minusMonths +minusYears +withMonth +withYear +withDayOfYear +withDayOfMonth +plus/1!0 +minus/1 +with/1 +atTime/1!0 +atTime/2 +atTime/3 +format!0 +until/1!0 isEqual!0
    java.time.LocalDateTime +now +of/2!01 +of/5 +of/6 +of/7 +parse/1!0 +parse/2 +ofInstant!01 +from +atZone!0 +atOffset +format!0 +plusDays +plusHours +plusMinutes +plusSeconds +plusWeeks +plusMonths +minusDays +minusHours +withHour +with/1 +truncatedTo +toString
    java.time.LocalTime +now +parse/1!0 +parse/2 +format!0 +toString +atDate
    java.time.OffsetDateTime +now
    java.time.Period +parse between!0
    java.time.Year +now
    java.time.YearMonth +now +of/2 +atDay +atEndOfMonth
    java.time.ZoneId +systemDefault +of/1!0 +getId +getRules
    java.time.ZonedDateTime +now +of/2 +parse/1 +ofInstant/2 +plusDays +withZoneSameInstant +format +toOffsetDateTime
    java.time.format.DateTimeFormatter +ofPattern/1!0 +ofPattern/2 +ofLocalizedDate +withLocale +withZone +format!0 +parse/1!0
    java.time.temporal.ChronoUnit between!0
    java.util.AbstractCollection containsAll!0 addAll!0 removeAll!0 retainAll!0 toArray/1!0
    java.util.AbstractQueue ~remove/0
    java.util.AbstractSet removeAll!0
    java.util.ArrayDeque ~add!0 ~addFirst!0 ~addLast!0 push!0 +pop ?~poll ?=peek +~removeFirst +~removeLast +~remove/0 +=element +=getFirst +=getLast new/1!0
    java.util.ArrayList ~add ~clear ~.addAll ~remove =get ~sort new/1!0
    java.util.Arrays +=asList!0 +=copyOf/2!0 +=copyOf/3!02 +copyOfRange/3!0 +copyOfRange/4!03 +=stream/1!0 +=stream/3 =equals/1 =equals/2 equals/3!2 +=toString/1 ~fill!0 ~sort!0 =hashCode/1 +deepToString ~setAll!01 =deepEquals =binarySearch/2!0 binarySearch/3!0 =binarySearch/4!0
    java.util.BitSet =get/1 +=get/2 =cardinality =isEmpty ~set ~clear ~flip ~or!0 ~and!0 =nextSetBit =nextClearBit =length =size
    java.util.Calendar +getTime setTime!0
    java.util.Collection =contains =containsAll!0 =size =isEmpty +=stream +=parallelStream +iterator +=toArray/0 +toArray/1!0 addAll!0 removeAll!0 retainAll!0 removeIf!0 =equals
    java.util.Collections +=emptyList +=emptySet +=emptyMap +=emptyIterator +=unmodifiableList!0 +=unmodifiableSet!0 +=unmodifiableMap!0 +=unmodifiableCollection!0 +=singletonList +=singleton +=singletonMap +=synchronizedList!0 +=synchronizedMap!0 +=synchronizedSet!0 =max!0 =min!0 addAll!0 reverse!0 sort!0 shuffle!0 swap!0 +=nCopies +=reverseOrder =frequency!0 +=unmodifiableSortedSet!0 +=list!0 +=newSetFromMap!0 +=emptyListIterator +=enumeration!0
    java.util.Comparator +=comparingInt!0 +=nullsFirst =compare +=reversed +=thenComparing/1!0 +=thenComparing/2!01 +=naturalOrder +=reverseOrder +=comparing/1!0 +=comparing/2!01
    java.util.Date +=clone =getTime =before =after new/1!0 =.compareTo
    java.util.Deque ?=peekFirst ?=peekLast ?pollFirst ?pollLast =getFirst =getLast +descendingIterator ?=peek ?poll
    java.util.EnumSet +copyOf!0 +noneOf +allOf +of/1!0 +of/2!01 +of/3!012
    java.util.Enumeration =hasMoreElements
    java.util.HashMap ?~put ~clear ~remove =containsKey ?~putIfAbsent new/1!0
    java.util.HashSet ~add ~remove ~clear new/1!0
    java.util.Iterator =hasNext/0
    java.util.LinkedList ~add ~addFirst ~addLast ~removeFirst ~removeLast ?~poll ?=peek new/1!0
    java.util.List =get =set =getFirst =getLast =equals +listIterator +subList +=reversed +=of/0 +=of/1!0 +=of/2!01 +=of/3!012 +=of/4!0123 +=of/5!01234 +=of/6!012345 +=of/7!0123456 +=of/8!01234567 +=of/9!012345678 =of/10!0123456789 +=copyOf!0 addAll/1!0 addAll/2!1 replaceAll!0 =isEmpty =size =contains
    java.util.Locale +=getLanguage +=getCountry +=toLanguageTag +=getDisplayName/0 +=getDisplayName/1!0 =getDefault/0 getDefault/1!0 +=toString +=getVariant forLanguageTag!0 +=getScript =equals of/1!0 setDefault/1!0
    java.util.Map ?put ?putIfAbsent ?replace/2 +=entrySet +=keySet +=values =getOrDefault =size =isEmpty =containsKey =containsValue +=of/0 +=of/2!01 +=of/4!0123 +=of/6!012345 +=of/8!01234567 =of/10!0123456789 =of/12!0123456789 +=ofEntries +=copyOf!0 +=entry!01 putAll!0 computeIfAbsent!1 ?computeIfPresent!1 compute!1 merge!12 =equals
    java.util.Map.Entry =getKey =getValue
    java.util.NavigableMap +descendingMap =firstEntry =lastEntry
    java.util.NavigableSet ?floor ?ceiling ?higher ?lower ?pollFirst ?pollLast +=descendingSet +=descendingIterator
    java.util.Objects =toString/1 =toString/2 =equals =isNull =nonNull +=requireNonNullElse +=requireNonNullElseGet +=requireNonNull/1 +requireNonNull/2
    java.util.Optional +=get =isPresent =isEmpty =orElse +=orElseThrow/0 +=orElseThrow/1!0 map!0 flatMap!0 filter!0 +=stream +or!0 +=empty +=of!0 +=ofNullable ifPresent!0 ifPresentOrElse!01 orElseGet!0
    java.util.OptionalDouble =getAsDouble =isPresent =isEmpty =orElse =orElseThrow +=empty +=of
    java.util.OptionalInt =getAsInt =isPresent =isEmpty =orElse =orElseThrow +=empty +=of
    java.util.OptionalLong =getAsLong =isPresent =isEmpty =orElse =orElseThrow +=empty +=of
    java.util.Queue ?=peek ?poll =element
    java.util.ResourceBundle +getString!0 +getObject!0 +getKeys +getStringArray!0 containsKey!0 getBundle/1!0 getBundle/2!01 getBundle/3!012
    java.util.Scanner =hasNext/0 hasNext/1!0 ~next/0 next/1!0 +useDelimiter +skip new/1!0
    java.util.ServiceLoader +load/1!0 +load/2!01
    java.util.Set +=of/0 +=of/1!0 +=of/2!01 +=of/3!012 +=of/4!0123 +=of/5!01234 +=of/6!012345 +=of/7!0123456 +=of/8!01234567 +=of/9!012345678 =of/10!0123456789 +=copyOf!0 addAll!0 =contains
    java.util.SortedMap +headMap +tailMap +subMap
    java.util.SortedSet =first =last =getFirst =getLast +=subSet +=headSet +=tailSet
    java.util.StringJoiner +add =toString new/1!0 new/3!01 setEmptyValue!0
    java.util.StringTokenizer new/1!0
    java.util.TreeSet =first =last =getFirst =getLast new/1!0
    java.util.UUID +randomUUID =toString +fromString!0
    java.util.concurrent.BlockingQueue ?poll/0 ?poll/2!1 +take
    java.util.concurrent.CompletableFuture +thenApply!0 +whenComplete!0 +thenCompose!0 +handle!0 +supplyAsync/1!0 +supplyAsync/2!01 +exceptionally!0 +thenAccept!0 +thenRun!0 +failedFuture!0 +runAsync +completedFuture +allOf +thenCombine +orTimeout +toCompletableFuture .get/2
    java.util.concurrent.ConcurrentHashMap ?~put!01 ~remove/1!0 ~remove/2 ?~putIfAbsent computeIfAbsent!1 =containsKey =size +newKeySet new/1!0 .keySet/1
    java.util.concurrent.ConcurrentLinkedQueue ~add ?~poll ~offer ?=peek ~remove =isEmpty
    java.util.concurrent.CopyOnWriteArrayList new/1!0
    java.util.concurrent.CountDownLatch await/2!1
    java.util.concurrent.Executor execute!0
    java.util.concurrent.ExecutorService +submit!0 +invokeAny/1!0 invokeAny/3!02 +shutdownNow awaitTermination!1 +invokeAll/1!0 +invokeAll/3!02
    java.util.concurrent.Executors +newCachedThreadPool/0 +newCachedThreadPool/1!0 +newFixedThreadPool/2!1 +newSingleThreadExecutor/1!0 +newFixedThreadPool/1 +newSingleThreadExecutor/0 +newScheduledThreadPool +newVirtualThreadPerTaskExecutor +defaultThreadFactory +newSingleThreadScheduledExecutor +newWorkStealingPool +newThreadPerTaskExecutor +callable
    java.util.concurrent.Future get/2!1
    java.util.concurrent.ScheduledExecutorService +schedule!02 +scheduleAtFixedRate +scheduleWithFixedDelay
    java.util.concurrent.ThreadFactory newThread!0
    java.util.concurrent.TimeUnit =toMillis =toNanos =convert/1!0 =convert/2
    java.util.concurrent.atomic.AtomicBoolean ~set
    java.util.concurrent.atomic.AtomicInteger =get ~set
    java.util.concurrent.atomic.AtomicLong =get
    java.util.concurrent.atomic.AtomicReference =get ~set
    java.util.concurrent.locks.Lock tryLock/2!1 +newCondition
    java.util.concurrent.locks.ReadWriteLock +readLock +writeLock
    java.util.function.Consumer +=andThen!0
    java.util.function.Function +=identity +=andThen!0 +=compose!0
    java.util.function.Predicate +=negate +=and!0 +=or!0 +not
    java.util.function.UnaryOperator +=identity
    java.util.logging.Logger +getAnonymousLogger
    java.util.regex.Matcher =group ~matches ~find ~lookingAt +toMatchResult +~reset =groupCount =hitEnd +results +appendReplacement +appendTail +usePattern +region =group/1!0 replaceAll/1!0
    java.util.logging.Level =intValue parse!0
    java.util.regex.Pattern =pattern +matcher!0 +compile!0 matches!0 +quote!0 =flags +splitAsStream
    java.util.stream.BaseStream +iterator +=sequential +=parallel +unordered +onClose
    java.util.stream.Collectors +=counting +=toCollection!0 +=reducing +=toList +=toSet +=toMap/2!01 +=toMap/3!012 +=toMap/4!0123 +=joining/0 +=joining/1!0 +=joining/3!012 +groupingBy/1!0 +groupingBy/2!01 +groupingBy/3!012
    java.util.stream.DoubleStream +of
    java.util.stream.IntStream +=range +=of +boxed +max +min +rangeClosed +mapToObj +map +filter +sorted +distinct +limit +findFirst +iterate +empty
    java.util.stream.LongStream +range
    java.util.stream.Stream +=iterate +=generate!0 +=findFirst +=findAny collect/3!012 +=toList +map!0 +filter!0 +=toArray/0 +toArray/1!0 +sorted/0 +sorted/1!0 +max!0 +min!0 =count +flatMap!0 +distinct +limit +skip +peek!0 +mapToInt!0 +=of forEach!0 anyMatch!0 allMatch!0 noneMatch!0 +reduce/1!0 reduce/2!1 +=concat!01 +=empty +mapToLong +mapToDouble +flatMapToInt +takeWhile +dropWhile
    java.util.zip.ZipEntry +=getName =isDirectory =getSize =getTime
    java.util.zip.ZipFile +entries +getName ?getComment getEntry!0 getInputStream!0
    java.util.zip.ZipInputStream ?getNextEntry
    com.sun.jdi.StackFrame ?thisObject
    javax.lang.model.AnnotatedConstruct +getAnnotationMirrors +getAnnotationsByType
    javax.lang.model.element.AnnotationMirror +getAnnotationType +getElementValues
    javax.lang.model.element.Element +getAnnotationsByType +getAnnotationMirrors +getKind +getModifiers +getSimpleName +getEnclosedElements accept!0
    javax.lang.model.element.ExecutableElement +getEnclosingElement +getTypeParameters +getReturnType +getParameters +getReceiverType +getThrownTypes +getSimpleName
    javax.lang.model.element.ModuleElement +getDirectives +getQualifiedName +getEnclosedElements
    javax.lang.model.element.ModuleElement.Directive +getKind
    javax.lang.model.element.PackageElement +getQualifiedName +getSimpleName +getEnclosedElements
    javax.lang.model.element.RecordComponentElement +getEnclosingElement +getSimpleName
    javax.lang.model.element.TypeElement +getNestingKind +getQualifiedName +getSimpleName +getSuperclass +getInterfaces +getTypeParameters +getRecordComponents +getPermittedSubclasses +getEnclosedElements +getEnclosingElement
    javax.lang.model.element.TypeParameterElement +getGenericElement +getBounds
    javax.lang.model.element.VariableElement ?getConstantValue +getSimpleName
    javax.lang.model.type.TypeMirror +getAnnotationsByType +getAnnotationMirrors
    """;
  private static final Map<String, Map<String, String>> BY_CLASS = new HashMap<>();
  static { for (String line : TABLE.lines().toList()) { String[] words = line.strip().split(" "); Map<String, String> own = new HashMap<>(); for (int i = 1; i < words.length; i++) { int at = 0; while (!Character.isJavaIdentifierStart(words[i].charAt(at))) at++; int wants = words[i].indexOf('!'); own.put(words[i].substring(at, wants < 0 ? words[i].length() : wants), words[i].substring(0, at) + (wants < 0 ? "" : words[i].substring(wants))); } BY_CLASS.put(words[0], own); } }
  /** Constants of the library that hold something, though a reader of the class cannot always see it. */
  private static final Map<String, String> CONSTANTS = Map.ofEntries(Map.entry("java.math.BigDecimal", "ZERO|ONE|TEN"), Map.entry("java.math.BigInteger", "ZERO|ONE|TWO"), Map.entry("java.math.MathContext", "\\w+"), Map.entry("java.util.Locale", "\\w+"), Map.entry("java.nio.charset.StandardCharsets", "\\w+"), Map.entry("java.time.Duration", "ZERO"), Map.entry("java.time.Period", "ZERO"), Map.entry("java.time.Instant", "EPOCH"), Map.entry("java.time.LocalDate", "\\w+"), Map.entry("java.time.LocalDateTime", "\\w+"), Map.entry("java.time.format.DateTimeFormatter", "\\w+"), Map.entry("java.util.Collections", "\\w+"), Map.entry("java.util.logging.Level", "\\w+"), Map.entry("java.util.logging.Logger", "global"), Map.entry("java.lang.Character$UnicodeBlock", "\\w+"), Map.entry("java.net.Proxy", "NO_PROXY"), Map.entry("java.net.StandardSocketOptions", "\\w+"), Map.entry("java.lang.String", "CASE_INSENSITIVE_ORDER"), Map.entry("java.time.chrono.IsoChronology", "INSTANCE"));
  static boolean isThere(IVariableBinding v) { return Modifier.isStatic(v.getModifiers()) && Modifier.isFinal(v.getModifiers()) && v.getDeclaringClass() != null && (v.getName().equals("TYPE") && Code.is(v.getType().getErasure(), "java.lang.Class") || v.getName().matches(CONSTANTS.getOrDefault(v.getDeclaringClass().getBinaryName(), ""))); }
  /** New objects of these classes change nothing else. */
  private static final Set<String> MADE = Set.of("java.lang.Object", "java.lang.String", "java.lang.StringBuilder", "java.lang.StringBuffer", "java.io.File", "java.io.StringReader", "java.io.StringWriter", "java.math.BigDecimal", "java.math.BigInteger", "java.util.Date", "java.util.BitSet", "java.lang.Integer", "java.lang.Long", "java.util.concurrent.atomic.AtomicInteger", "java.util.concurrent.atomic.AtomicReference", "java.util.concurrent.atomic.AtomicLong", "java.util.concurrent.atomic.AtomicBoolean", "java.io.InputStream", "java.io.OutputStream", "java.io.FilterInputStream", "java.io.FilterOutputStream");

  private static String own(String type, String name, int count) { Map<String, String> all = BY_CLASS.get(type); if (all == null) return ""; String found = all.get(name + "/" + count); return found != null ? found : all.getOrDefault(name, ""); }
  private static String signs(IMethodBinding m) { int count = m.getParameterTypes().length; if (m.getName().equals("toArray") && count == 1 && !m.getParameterTypes()[0].isArray() && Code.isA(m.getDeclaringClass(), "java.util.Collection")) return "!0"; return Modifier.isStatic(m.getModifiers()) ? own(Code.name(m.getDeclaringClass()), m.getName(), count) : signs(m.getDeclaringClass(), m.getName(), count, Code.name(m.getDeclaringClass()).startsWith("java.")); }
  /** The signs of a class and of those above it, the nearest first. Another class can have methods that only share the name. */
  private static String signs(ITypeBinding t, String name, int count, boolean isSure) {
    if (t == null) return ""; t = t.getErasure(); String found = own(Code.name(t), name, count); if (!found.isEmpty() && !isSure && !declares(t, name, count)) found = ""; if (found.indexOf('.') >= 0) return found; found += signs(t.getSuperclass(), name, count, isSure); for (ITypeBinding i : t.getInterfaces()) found += signs(i, name, count, isSure); return found;
  }
  private static boolean declares(ITypeBinding t, String name, int count) { for (IMethodBinding m : t.getDeclaredMethods()) if (m.getName().equals(name) && m.getParameterTypes().length == count) return true; return false; }
  /** The same for a class that is only known by its short name. */
  private static String named(String type, String name, int count) { return own("java.util." + type, name, count) + own("java.lang." + type, name, count); }
  static ValueFact.There gives(String type, String name, int count) { return gives(named(type, name, count)); }
  static boolean isPure(String type, String name, int count) { return first(named(type, name, count), '=', '~') == '='; }
  /** Which of two signs comes first: the nearest class decides. */
  private static char first(String s, char a, char b) { int i = s.indexOf(a), k = s.indexOf(b); return i < 0 && k < 0 ? ' ' : k < 0 || i >= 0 && i < k ? a : b; }
  static ValueFact.There gives(IMethodBinding m) {
    // The old forms of BigDecimal that take the rounding as a number promise nothing.
    ITypeBinding[] all = m.getParameterTypes(); return m.getName().equals("valueOf") && all.length == 1 && Code.is(all[0], "java.lang.Object") || all.length > 1 && !m.getName().equals("valueOf") && Code.isPrimitive(all[all.length - 1], "int") && Code.is(m.getDeclaringClass(), "java.math.BigDecimal") ? ValueFact.There.OPEN : gives(signs(m));
  }
  private static ValueFact.There gives(String signs) { char c = first(signs, '+', '?'); return c == '+' ? ValueFact.There.YES : c == '?' ? ValueFact.There.MAYBE : ValueFact.There.OPEN; }
  static boolean isPure(IMethodBinding m) { if (m.getName().equals("stream") && m.getParameterTypes().length > 0 && m.getParameterTypes()[0].isArray() && m.getParameterTypes()[0].getComponentType().isPrimitive()) return false; return m.isConstructor() ? MADE.contains(Code.name(m.getDeclaringClass())) || Code.name(m.getDeclaringClass()).startsWith("java.util.") && !Code.is(m.getDeclaringClass(), "java.util.Properties", "java.util.EnumMap") && (Code.isA(m.getDeclaringClass(), "java.util.Collection") || Code.isA(m.getDeclaringClass(), "java.util.Map")) : first(signs(m), '=', '~') == '='; }
  /** Calls that look at more than their object says, or that another thread can answer in another way. */
  private static final Set<String> OPEN = Set.of("getOrDefault", "getFirst", "getLast", "getName", "isInterrupted", "hashCode", "orElse", "orElseThrow", "stream", "iterator", "element", "getId", "ordinal");
  /** Whether a call only looks at its object: "n.isEmpty()". */
  static boolean isLook(IMethodBinding m) { String name = m.getName(), in = Code.name(m.getDeclaringClass()); return name.equals("get") ? in.equals("java.util.List") || in.equals("java.util.BitSet") : isPure(m) && !OPEN.contains(name) && !(name.equals("toString") && in.equals("java.lang.Object")); }
  /** Calls that have nothing to do when their object is empty. */
  static boolean walks(IMethodBinding m) { String name = m.getName(); return Code.isA(m.getDeclaringClass(), "java.util.Collection") ? name.matches("clear|remove(If|All)|retainAll|iterator|spliterator|stream|parallelStream|forEach|sort|replaceAll") || name.equals("remove") && m.getParameterTypes().length == 1 : Code.isA(m.getDeclaringClass(), "java.util.Map") ? name.matches("clear|get|forEach|replace(All)?") || name.equals("remove") && m.getParameterTypes().length == 1 : Code.is(m.getDeclaringClass(), "java.lang.Iterable") && name.matches("iterator|forEach"); }
  /** The same for methods that take an array first. */
  static boolean walksArray(IMethodBinding m) { return Code.is(m.getDeclaringClass(), "java.util.Arrays") && m.getName().matches("sort|parallelSort|fill|stream|setAll|binarySearch"); }
  static boolean isOwn(IMethodBinding m) { return first(signs(m), '=', '~') == '~'; }
  /** Whether a new collection or map of this class has nothing in it. isSized: it was told how much room to take. */
  static boolean isEmpty(ITypeBinding type, boolean isSized) { return Code.name(type).startsWith("java.util.") && (Code.isA(type, "java.util.Collection") || Code.isA(type, "java.util.Map")) && !type.getName().matches("(Priority|\\w+Blocking)(Que|Deq)ue.*|Properties") && !(isSized && type.getName().startsWith("ConcurrentHashMap")); }
  static boolean isSelf(IMethodBinding m) { return signs(m).contains("^"); }
  /** What a method of a library itself promises to those who override it, without those above it. */
  static boolean promises(IMethodBinding m) { return self(m).indexOf('+') >= 0; }
  static boolean asks(IMethodBinding m, int at) { return wants(self(m), at); }
  private static String self(IMethodBinding m) { return own(Code.name(m.getDeclaringClass().getErasure()), m.getName(), m.getParameterTypes().length); }
  static boolean wants(IMethodBinding m, int at) {
    ITypeBinding[] all = m.getParameterTypes(); if (all.length == 0) return false; ITypeBinding t = all[Math.min(at, all.length - 1)]; if (t.isPrimitive()) return false; if (t.isArray() && Code.isPrimitive(t.getComponentType(), "char") && m.getName().matches("append|valueOf|print(ln)?") || t.isArray() && m.getName().equals("of") && Code.is(m.getDeclaringClass(), "java.util.stream.Stream")) return Code.name(m.getDeclaringClass()).startsWith("java.");
    return m.isConstructor() ? !Code.is(t.getErasure(), "java.util.Comparator", "java.lang.Runnable") && wants(own(Code.name(m.getDeclaringClass().getErasure()), "new", all.length), at) : wants(signs(m), at);
  }
  private static boolean wants(String signs, int at) { boolean isList = false; for (int i = 0; i < signs.length(); i++) { char c = signs.charAt(i); if (c == '!') isList = true; else if (!Character.isDigit(c)) isList = false; else if (isList && c - '0' == at) return true; } return false; }
}
