package shop;

/** What only the whole project shows. */
class Members {
    int once = 1; // ! CanBeFinal
    int changed = 1;
    static int nobody; // ! unused
    static int written; // ! unused

    static int same(boolean a) { // ! SameReturnValue
        if (a) return 1; // ! IfStatementWithIdenticalBranches
        return 1;
    }
    static int thrownAway(int a) { // ! UnusedReturnValue
        System.out.println(a);
        return a + 1;
    }
    static void always(int a, int b) { System.out.println(a + b); } // ! SameParameterValue
    static boolean isOpen(int a) { return a > 1; } // ! BooleanMethodIsAlwaysInverted
    static void empty() { } // ! EmptyMethod
    void never() { System.out.println("never"); } // ! unused
    /** @deprecated use {@link #same} */
    @Deprecated
    static void old() { System.out.println("old"); } // ! DeprecatedIsStillUsed

    static class Pair { // ! ClassCanBeRecord
        private final int left;
        private final String right;
        Pair(int left, String right) {
            this.left = left;
            this.right = right;
        }
        int left() { return left; }
        String right() { return right; }
    }
    static class Alone { } // ! unused
    @SuppressWarnings("unused") static class Quiet { }
    //noinspection unused
    static class Silent { } // ! unused

    public static void main(String[] args) {
        Members all = new Members();
        all.changed = args.length;
        written = same(args.length > 1);
        thrownAway(all.once + all.changed);
        thrownAway(2);
        always(1, 5);
        always(2, 5);
        if (!isOpen(1) && !isOpen(args.length)) empty();
        old();
        Pair pair = new Pair(args.length, args[0]);
        System.out.println(pair.left() + pair.right());
    }
}
