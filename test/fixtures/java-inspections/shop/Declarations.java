package shop;

import java.io.Serializable;
import java.util.Optional;

/**
 * The first paragraph, see https://example.invalid/help. // ! JavadocLinkAsPlainText
 *
 * The second one has no tag in front. // !^ JavadocBlankLines
 */
public class Declarations {
    interface Shape {
        public abstract double area(); // ! UnnecessaryModifier UnnecessaryModifier
        double width();
    }
    static enum Kind { ONE; int amount = 1; } // ! UnnecessaryModifier NonFinalFieldInEnum
    static class Plain extends Object { } // ! ExtendsObject
    static class Typed<T extends Object> { T value; } // ! TypeParameterExtendsObject
    static final class Closed {
        final void last() { System.out.println("last"); } // ! FinalMethodInFinalClass
        protected int shared; // ! ProtectedMemberInFinalClass
    }
    private final void own() { System.out.println("own"); } // ! FinalPrivateMethod
    static final void general() { System.out.println("general"); } // ! FinalStaticMethod

    class Inner { int size; } // ! InnerClassMayBeStatic
    class Tied { int size = held; }
    private int held = 1; // ! FieldMayBeFinal
    private int set; // ! FieldMayBeFinal
    private int temporary; // ! FieldCanBeLocal
    Optional<String> perhaps; // ! OptionalUsedAsFieldOrParameterType
    int numbers[]; // ! CStyleArrayDeclaration
    { } // ! EmptyInitializer

    Declarations(int set) { this.set = set; own(); }
    int worked() {
        temporary = 3;
        return temporary + set;
    }
    void thrown() throws java.io.FileNotFoundException, java.io.IOException { // ! DuplicateThrows RedundantThrows
        throw new java.io.IOException("a");
    }
    @Override
    public String toString() {
        return super.toString();
    }
    @Override
    public void finalize() { System.out.println("gone"); } // ! FinalizeNotProtected MarkedForRemoval

    @interface Marked { int value() default 1; String name() default ""; }
    @Marked(value = 2, name = "") // ! DefaultAnnotationParam
    void marked() { System.out.println(Kind.ONE); }

    record Point(int x, int y) {
        Point(int x, int y) { // ! RedundantRecordConstructor
            this.x = x;
            this.y = y;
        }
    }
    static class Kept implements Serializable {
        private static final long serialVersionUID = 1; // ! MissingSerialAnnotation
    }
    static class Wrong { private static final long serialVersionUID = 1; } // ! NonSerializableWithSerialVersionUIDField

    void text() {
        // int a = 1;
        // a++;
        // System.out.println(a);
        System.out.println("code"); // !^^^ CommentedOutCode
        /** nobody's */ // ! DanglingJavadoc
        System.out.println("text");
    }
}
