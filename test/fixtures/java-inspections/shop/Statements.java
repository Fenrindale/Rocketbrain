package shop;

import java.io.IOException;
import java.io.StringReader;
import java.util.ArrayList;
import java.util.Collection;
import java.util.Iterator;
import java.util.List;
import java.util.Map;

public class Statements {
    enum Size { SMALL, LARGE }

    static boolean trivial(int a, boolean b) {
        if (a > 3) {
            return true;
        } else {
            return false;
        }
    } // !^^^^^ TrivialIf

    static int branches(int a, Size size, String text) {
        int result = 1; // ! UnusedAssignment
        result = a;
        if (a == 1) { // ! IfStatementWithIdenticalBranches
            result++;
        } else {
            result++;
        }
        if (a == 4) result = 2; // ! DuplicateCondition
        else if (a == 5) result = 3;
        else if (a == 4) result = 4; // ! DuplicateCondition ConstantValue
        if (text.equals("a")) result += 1; // ! IfCanBeSwitch
        else if (text.equals("b")) result += 2;
        else if (text.equals("c")) result += 3;
        switch (size) {
            case SMALL:
                result += 4;
                break;
            case LARGE:
                result += 5;
                result += 6;
                break;
        }
        switch (a) { // ! SwitchStatementWithTooFewBranches
            case 1 -> result += 8;
            default -> result += 9;
        }
        switch (a) {
            default -> result += 1; // ! DefaultNotLastCaseInSwitch
            case 2 -> result += 2;
            case 3 -> result += 2;
            case 4 -> { // !^ DuplicateBranchesInSwitch
                result += 5;
            } // !^^ RedundantLabeledSwitchRuleCodeBlock
        } // !^ RedundantLabeledSwitchRuleCodeBlock
        return result;
    }

    static int patterned(Object value) {
        if (value instanceof String) {
            String text = (String) value; // ! PatternVariableCanBeUsed
            return text.length();
        }
        if (!(value instanceof Integer)) return 0;
        Integer number = (Integer) value; // ! PatternVariableCanBeUsed
        return number + number;
    }

    static int looped(List<String> names, String[] array, int[] copy, int[] from, Map<String, List<String>> map, Collection<String> all) {
        int sum = 0;
        for (int i = 0; i < array.length; i++) { // ! ForCanBeForeach
            sum += array[i].length();
        }
        for (int i = 0; i < names.size(); i++) { // ! ForCanBeForeach
            String name = names.get(i);
            sum += name.length();
        }
        for (int i = 0; i < array.length; i++) sum += i + array[i].length();
        Iterator<String> it = names.iterator();
        while (it.hasNext()) { // ! WhileCanBeForeach
            String name = it.next();
            sum += name.length();
        }
        for (int i = 0; i < copy.length; i++) copy[i] = from[i]; // ! ManualArrayCopy
        for (int i = 0; i < copy.length; i++) copy[i] = 7; // ! ExplicitArrayFilling
        for (String name : array) names.add(name); // ! ManualArrayToCollectionCopy UseBulkOperation
        for (String name : all) names.add(name); // ! UseBulkOperation
        for (; sum < 100;) { // ! ForLoopReplaceableByWhile
            sum += 10;
        }
        while (sum > 200) { // ! LoopStatementsThatDontLoop
            sum--;
            break;
        }
        for (String name : names) {
            sum += name.length();
            continue; // ! UnnecessaryContinue
        }
        if (!map.containsKey("a")) map.put("a", new ArrayList<>());
        return sum;
    }

    static void endless() {
        while (true) { // ! InfiniteLoopStatement
            System.out.println("again");
        }
    }

    static int tried(StringReader in) {
        try { // ! EmptyTryBlock
        } finally {
            System.out.println("a");
        }
        try {
            return in.read();
        } catch (IllegalStateException e) {
            System.out.println(e.getMessage());
        } catch (IllegalArgumentException e) {
            System.out.println(e.getMessage());
        } catch (IOException e) { // !^^ TryWithIdenticalCatches
            e = new IOException(e); // ! AssignmentToCatchBlockParameter
            System.out.println(e.getMessage());
        }
        try {
            return in.read();
        } catch (IOException e) {
            throw new IllegalStateException(e);
        } catch (RuntimeException e) { // ! CaughtExceptionImmediatelyRethrown
            throw e;
        }
    }

    @SuppressWarnings("finally")
    static int closed(String text) throws IOException { // ! SameReturnValue
        StringReader in = new StringReader(text);
        try { // ! TryFinallyCanBeTryWithResources
            System.out.println(in.read());
        } finally {
            in.close();
        }
        try (StringReader other = new StringReader(text)) {
            System.out.println(other.read());
            other.close(); // ! RedundantExplicitClose
        }
        try {
            System.out.println(text);
        } finally {
            return 1; // ! ReturnFromFinallyBlock
        }
    }

    static int local(int a) {
        int twice = a * 2;
        return twice; // !^ UnnecessaryLocalVariable
    }
    static void back(int a) {
        System.out.println(a);
        return; // ! UnnecessaryReturn
    }
    static int given(int a) { // ! ParameterCanBeLocal
        a = 3; // ! AssignmentToMethodParameter
        return a;
    }
    static int again(int a) { // ! InfiniteRecursion
        return again(a + 1);
    }
    static int down(int a) {
        return a <= 0 ? 0 : down(a - 1);
    }

    private Object lock = new Object(); // ! FieldMayBeFinal
    private Object other; // ! FieldCanBeLocal
    private volatile int count;
    void locked(Object given) throws InterruptedException {
        other = given;
        synchronized (other) { // ! SynchronizeOnNonFinalField
            System.out.println("a");
        }
        synchronized (given) { // ! SynchronizationOnLocalVariableOrMethodParameter
            System.out.println("b");
        }
        synchronized (getClass()) { // ! SynchronizationOnGetClass
            System.out.println("c");
        }
        synchronized (lock) { // ! EmptySynchronizedStatement SynchronizeOnNonFinalField
        }
        count++; // ! NonAtomicOperationOnVolatileField
        for (int i = 0; i < count; i++) {
            Thread.sleep(10); // ! BusyWait
        }
    }

    static void contents(String text) {
        List<String> filled = new ArrayList<>(); // ! MismatchedCollectionQueryUpdate
        filled.add(text);
        List<String> asked = new ArrayList<>(); // ! MismatchedCollectionQueryUpdate
        System.out.println(asked.size()); // ! ConstantValue
        List<String> both = new ArrayList<>();
        both.add(text);
        System.out.println(both.size());
        StringBuilder out = new StringBuilder(); // ! MismatchedStringBuilderQueryUpdate
        out.append(text).append(1);
        StringBuffer slow = new StringBuffer(); // ! StringBufferReplaceableByStringBuilder StringBufferReplaceableByString
        slow.append(text);
        System.out.println(slow.toString()); // ! UnnecessaryToStringCall
        List<String> made = new ArrayList<>();
        made.addAll(both); // ! CollectionAddAllCanBeReplacedWithConstructor
        System.out.println(made);
    }
}
