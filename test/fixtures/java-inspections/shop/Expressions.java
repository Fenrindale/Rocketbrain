package shop;

import java.io.File;
import java.io.FileInputStream;
import java.io.IOException;
import java.io.InputStream;
import java.math.BigDecimal;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Collection;
import java.util.Collections;
import java.util.Comparator;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.function.Function;
import java.util.function.Supplier;

/** Every line that ends in "// !" names what the inspector has to find there; it must find nothing else. */
public class Expressions {
    static final double HALF = 0.5;

    static boolean compared(String a, String b, Integer c, Integer d, int[] e, int[] f, double g) {
        boolean all = a == b; // ! StringEquality
        all ^= c == d; // ! NumberEquality
        all ^= c == 5;
        all ^= a == null;
        all ^= e.equals(f); // ! ArrayEquals
        all ^= a.equals(a); // ! EqualsWithItself DataFlowIssue
        all ^= g == Double.NaN; // ! ComparisonToNaN DataFlowIssue
        all ^= all == true; // ! PointlessBooleanExpression
        all ^= !(c > 3 && true); // ! PointlessBooleanExpression ConstantValue
        all ^= !!all; // ! DoubleNegation
        all ^= !(c != 3); // ! DoubleNegation ConstantValue
        all ^= a != null; // ! ConstantValue
        all ^= a == b || a != null && a.equals(b); // ! StringEquality EqualsReplaceableByObjectsCall ConstantValue
        all ^= a.equals(""); // ! StringEqualsEmptyString
        all ^= new Object() == (Object) a; // ! NewObjectEquality RedundantCast ConstantValue DataFlowIssue
        return all;
    }

    static int counted(int x, long y, double z, List<String> names, String text, Map<String, Integer> amounts) {
        int sum = x + 0; // ! PointlessArithmeticExpression
        sum += x * 1; // ! PointlessArithmeticExpression
        sum += x << 0; // ! PointlessBitwiseExpression
        sum += x | 0; // ! PointlessBitwiseExpression
        sum += x << 40; // ! ShiftOutOfRange
        sum += +x; // ! UnaryPlus
        sum += x > 2 ? x : 2; // ! ManualMinMaxCalculation
        sum += x < 3 ? -1 : x > 3 ? 1 : 0; // ! UseCompareMethod
        sum += x > 1 ? 7 : 7; // ! ConditionalExpressionWithIdenticalBranches
        sum += y; // ! LossyConversionCompoundAssignment
        sum += (int) Math.random(); // ! MathRandomCastToInt ConstantValue DataFlowIssue
        sum += 017; // ! OctalLiteral
        sum += amounts.containsKey(text) ? amounts.get(text) : 0; // ! Java8MapApi
        sum += names.get(0).length(); // ! SequencedCollectionMethodCanBeUsed
        sum += names.get(names.size() - 1).length(); // ! SequencedCollectionMethodCanBeUsed
        long big = x * 3; // ! IntegerMultiplicationImplicitCastToLong
        long one = 1l; // ! LongLiteralsEndingWithLowercaseL
        double part = x / 2; // ! IntegerDivisionInFloatingPointContext
        double exact = 10 / 5 + z; // ! IntegerDivisionInFloatingPointContext
        boolean none = names.size() == 0; // ! SizeReplaceableByIsEmpty ConstantValue
        none |= text.length() > 0; // ! SizeReplaceableByIsEmpty ConstantValue
        none |= names.size() > 1;
        none |= text.indexOf("a") >= 0; // ! IndexOfReplaceableByContains DataFlowIssue
        none |= names.indexOf("a") != -1; // ! ListIndexOfReplaceableByContains
        none |= x > 2 ? true : false; // ! SimplifiableConditionalExpression
        none |= true ? none : x == 1; // ! ConstantConditionalExpression DataFlowIssue
        return none ? sum : (int) (big + one + part + exact + HALF);
    }

    static String joined(Object value, int number, List<String> names) throws IOException {
        String text = value != null && value instanceof String ? "n" : ""; // ! ConditionCoveredByFurtherCondition
        text += "n: " + String.valueOf(number); // ! UnnecessaryCallToStringValueOf
        text = text + Integer.toString(number); // ! UnnecessaryCallToStringValueOf
        text += new String("copy"); // ! StringOperationCanBeSimplified
        text += text.toString(); // ! StringOperationCanBeSimplified
        text += text.substring(0); // ! StringOperationCanBeSimplified
        text += text.substring(2, text.length()); // ! StringOperationCanBeSimplified
        text += text.replaceAll("ab", "c"); // ! ReplaceAllNonRegex
        text += text.replaceAll("a.b", "c");
        text += text.split(".").length; // ! ReplaceAllDot
        text += String.format("plain"); // ! RedundantStringFormatCall
        text += String.format("%d of %s", number); // ! MalformedFormatString
        text += String.format("%d", "one"); // ! MalformedFormatString
        text += String.format("%-5s %05.2f%%%n", value, 1.5);
        text += new String(text.getBytes("UTF-8")).length(); // ! CharsetObjectCanBeUsed
        text += "one\n" + "two\n"; // ! TextBlockMigration
        text += "don\'t"; // ! UnnecessaryStringEscape
        text += '\u0041'; // ! UnnecessaryUnicodeEscape
        text += new Expressions().getClass(); // ! InstantiatingObjectToGetClassObject InstantiationOfUtilityClass
        text += new BigDecimal(0.1); // ! UnpredictableBigDecimalConstructorCall
        text += new BigDecimal("1").divide(new BigDecimal("3")); // ! BigDecimalMethodWithoutRoundingCalled
        StringBuilder all = new StringBuilder();
        all.append("a" + number); // ! StringConcatenationInsideStringBufferAppend
        for (String name : names) {
            text += name; // ! StringConcatenationInLoops
            String own = "x";
            own += name;
            all.append(own);
        }
        try (InputStream in = new FileInputStream(new File(text))) { // ! RedundantFileCreation
            all.append(in.read());
        }
        return all.toString();
    }

    static void called(List<String> names, String text, Optional<String> first, Object[] values, Collection<Object> all, Throwable bad) { // ! OptionalUsedAsFieldOrParameterType
        text.trim(); // ! IgnoreResultOfCall
        new File(text).delete(); // ! IgnoreResultOfCall
        bad.printStackTrace(); // ! ThrowablePrintStackTrace
        System.out.println(bad); // ! ThrowablePrintedToSystemOut
        names.stream().forEach(System.out::println); // ! SimplifyStreamApiCallChains
        System.out.println(names.stream().count()); // ! ReplaceInefficientStreamCount
        System.out.println(names.stream().filter(String::isEmpty).findFirst().isPresent()); // ! SimplifyStreamApiCallChains
        System.out.println(names.toArray(new String[names.size()]).length); // ! ToArrayCallWithZeroLengthArrayArgument
        System.out.println(values.hashCode()); // ! ArrayHashCode
        all.add(all); // ! CollectionAddedToSelf
        Collections.sort(names, Comparator.reverseOrder()); // ! Java8ListSort
        System.out.println(Collections.unmodifiableList(Arrays.asList("a", "b"))); // ! Java9CollectionFactory
        System.out.println(Arrays.asList("a")); // ! ArraysAsListWithZeroOrOneArgument
        System.out.println(names.stream().findFirst().get()); // ! OptionalGetWithoutIsPresent
        if (first.isPresent()) System.out.println(first.get()); // ! OptionalIsPresent
        listed(new Object[] { "a", 1 }); // ! RedundantArrayCreation
        new Thread(text); // ! ThreadWithDefaultRunMethod
        new Thread(() -> System.out.println("x")).run(); // ! ThreadRun
    }
    static void listed(Object... all) { System.out.println(all.length); }

    static void numbers(Integer boxed, int plain) {
        Integer made = Integer.valueOf(plain); // ! UnnecessaryBoxing
        int back = boxed.intValue(); // ! UnnecessaryUnboxing
        System.out.println(made + back);
        Optional<String> none = null; // ! OptionalAssignedToNull
        System.out.println(none); // ! ConstantValue
    }

    static void functions(List<String> names) {
        Function<String, Integer> length = name -> name.length(); // ! Convert2MethodRef
        Supplier<List<String>> list = () -> new ArrayList<>(); // ! Convert2MethodRef
        Function<String, String> twice = name -> {
            return name + name;
        }; // !^ CodeBlock2Expr
        Function<Integer, String> text = number -> number.toString() + "!";
        Runnable run = new Runnable() { // ! Convert2Lambda
            @Override
            public void run() {
                System.out.println("a");
                System.out.println("b");
            }
        };
        Runnable self = new Runnable() {
            @Override
            public void run() {
                System.out.println(this);
            }
        };
        Thread thread = new Thread() { // ! AnonymousHasLambdaAlternative
            @Override
            public void run() {
                System.out.println("c");
            }
        };
        Function<String, Integer> parsed = new Function<String, Integer>() { // ! Anonymous2MethodRef Convert2Diamond Convert2Lambda
            @Override
            public Integer apply(String value) {
                return Integer.parseInt(value);
            }
        };
        names.sort((a, b) -> Integer.compare(a.length(), b.length())); // ! ComparatorCombinators
        Map<String, Integer> all = new HashMap<>(Map.of("a", length.apply("a") + parsed.apply("1")));
        System.out.println(all + twice.apply("b") + text.apply(1) + list.get());
        run.run();
        self.run();
        thread.start();
    }
}
