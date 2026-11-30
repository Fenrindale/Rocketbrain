package rocketbrain.signature;

import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.regex.Pattern;
import javax.lang.model.element.Element;
import javax.lang.model.element.ElementKind;
import javax.lang.model.element.ExecutableElement;
import javax.lang.model.element.Modifier;
import javax.lang.model.element.TypeElement;
import javax.lang.model.element.VariableElement;
import javax.lang.model.type.ArrayType;
import javax.lang.model.type.DeclaredType;
import javax.lang.model.type.TypeKind;
import javax.lang.model.type.TypeMirror;
import com.sun.source.tree.*;
import com.sun.source.util.JavacTask;
import com.sun.source.util.SourcePositions;
import com.sun.source.util.TreePath;
import com.sun.source.util.TreePathScanner;
import com.sun.source.util.Trees;

import static rocketbrain.signature.SignatureInspector.object;

/** Proves the selected local and the bindings of each reviewed replacement. */
final class InlineLocalInspector {
    private record Selection(VariableElement variable, TreePath declaration, TreePath use) {}
    private static final Set<ElementKind> INLINE_VARIABLES = Set.of(ElementKind.LOCAL_VARIABLE, ElementKind.BINDING_VARIABLE, ElementKind.FIELD);
    private static final Pattern QUALIFIED_NAME = Pattern.compile("[\\p{javaJavaIdentifierStart}][\\p{javaJavaIdentifierPart}]*(?:[ \\t]*\\.[ \\t]*[\\p{javaJavaIdentifierStart}][\\p{javaJavaIdentifierPart}]*)*");
    private final Trees trees;
    private final SourcePositions positions;
    private final CompilationUnitTree unit;
    private final String source;
    private final Map<VariableElement,List<TreePath>> referencesByVariable = new HashMap<>();

    InlineLocalInspector(JavacTask task, CompilationUnitTree unit, String source) {
        this.trees = Trees.instance(task);
        this.positions = trees.getSourcePositions();
        this.unit = unit;
        this.source = source;
    }

    private int start(Tree tree) { return (int) positions.getStartPosition(unit, tree); }
    private int end(Tree tree) { return (int) positions.getEndPosition(unit, tree); }
    private Map<String,Object> range(Tree tree) { return object("start", start(tree), "end", end(tree)); }
    private TypeMirror type(TreePath path) { return trees.getTypeMirror(path); }
    private boolean primitive(TreePath path) { TypeMirror type = type(path); return type != null && type.getKind().isPrimitive(); }
    private static TreePath child(TreePath path, Tree tree) { return new TreePath(path, tree); }
    private static Map<String,Object> error(String reason) { return object("error", reason); }

    private static boolean denotable(TypeMirror mirror) {
        if (mirror == null || !mirror.getAnnotationMirrors().isEmpty()) return false;
        if (mirror.getKind().isPrimitive()) return true;
        if (mirror instanceof ArrayType array) return denotable(array.getComponentType());
        return mirror instanceof DeclaredType declared && declared.getTypeArguments().isEmpty() &&
            declared.asElement() instanceof TypeElement element && element.getQualifiedName().length() > 0 &&
            (declared.getEnclosingType().getKind() == TypeKind.NONE || denotable(declared.getEnclosingType()));
    }

    private boolean exactName(String name, int from, int to, int position, int selectionEnd) {
        return from >= 0 && to > from && to <= source.length() && source.substring(from, to).equals(name) &&
            (position == selectionEnd ? from <= position && position < to : from == position && to == selectionEnd);
    }

    private Selection selected(int from, int to) {
        var found = new Selection[1];
        new TreePathScanner<Void,Void>() {
            @Override public Void visitVariable(VariableTree variable, Void unused) {
                if (trees.getElement(getCurrentPath()) instanceof VariableElement local && INLINE_VARIABLES.contains(local.getKind())) {
                    String name = variable.getName().toString();
                    if (local.getKind() == ElementKind.BINDING_VARIABLE && exactName(name, end(variable) - name.length(), end(variable), from, to)) {
                        found[0] = new Selection(local, getCurrentPath(), null);
                    }
                    int after = variable.getInitializer() == null ? -1 : start(variable.getInitializer());
                    if (after > 0) {
                        int equals = after - 1;
                        while (equals >= 0 && Character.isWhitespace(source.charAt(equals))) equals--;
                        if (equals >= 0 && source.charAt(equals) == '=') {
                            int nameEnd = equals;
                            while (nameEnd > 0 && Character.isWhitespace(source.charAt(nameEnd - 1))) nameEnd--;
                            int nameStart = nameEnd - name.length();
                            if (nameStart >= start(variable) && exactName(name, nameStart, nameEnd, from, to)) {
                                found[0] = new Selection(local, getCurrentPath(), null);
                            }
                        }
                    }
                }
                return super.visitVariable(variable, unused);
            }

            private void reference(Tree use, String name) {
                if (exactName(name, end(use) - name.length(), end(use), from, to) &&
                    trees.getElement(getCurrentPath()) instanceof VariableElement local && INLINE_VARIABLES.contains(local.getKind())) {
                    found[0] = new Selection(local, trees.getPath(local), getCurrentPath());
                }
            }

            @Override public Void visitIdentifier(IdentifierTree use, Void unused) {
                reference(use, use.getName().toString());
                return super.visitIdentifier(use, unused);
            }

            @Override public Void visitMemberSelect(MemberSelectTree use, Void unused) {
                reference(use, use.getIdentifier().toString());
                return super.visitMemberSelect(use, unused);
            }
        }.scan(unit, null);
        return found[0];
    }

    private boolean write(TreePath path) {
        TreePath operation = path.getParentPath();
        while (operation != null && operation.getLeaf() instanceof ParenthesizedTree) {
            path = operation;
            operation = operation.getParentPath();
        }
        if (operation == null) return false;
        Tree use = path.getLeaf(), parent = operation.getLeaf();
        if (parent instanceof AssignmentTree assignment) return assignment.getVariable() == use;
        if (parent instanceof CompoundAssignmentTree assignment) return assignment.getVariable() == use;
        return switch (parent.getKind()) {
            case PREFIX_INCREMENT, PREFIX_DECREMENT, POSTFIX_INCREMENT, POSTFIX_DECREMENT -> true;
            default -> false;
        };
    }

    private List<TreePath> uses(VariableElement target) {
        return referencesByVariable.computeIfAbsent(target, variable -> {
            var result = new ArrayList<TreePath>();
            new TreePathScanner<Void,Void>() {
                @Override public Void visitIdentifier(IdentifierTree tree, Void unused) {
                    if (variable.equals(trees.getElement(getCurrentPath()))) result.add(getCurrentPath());
                    return super.visitIdentifier(tree, unused);
                }
                @Override public Void visitMemberSelect(MemberSelectTree tree, Void unused) {
                    if (variable.equals(trees.getElement(getCurrentPath()))) result.add(getCurrentPath());
                    return super.visitMemberSelect(tree, unused);
                }
            }.scan(unit, null);
            return result;
        });
    }

    private boolean primitiveOperation(Tree.Kind kind, boolean constantOnly) {
        return switch (kind) {
            case DIVIDE, REMAINDER -> constantOnly;
            case MULTIPLY, PLUS, MINUS, LEFT_SHIFT, RIGHT_SHIFT, UNSIGNED_RIGHT_SHIFT, LESS_THAN, GREATER_THAN,
                LESS_THAN_EQUAL, GREATER_THAN_EQUAL, EQUAL_TO, NOT_EQUAL_TO, AND, XOR, OR, CONDITIONAL_AND, CONDITIONAL_OR -> true;
            default -> false;
        };
    }

    private boolean value(TreePath path, boolean constantOnly, int depth) {
        if (depth > 64) return false;
        Tree tree = path.getLeaf();
        if (tree instanceof LiteralTree) return tree.getKind() != Tree.Kind.NULL_LITERAL || !constantOnly;
        if (tree instanceof IdentifierTree || tree instanceof MemberSelectTree) {
            if (!(trees.getElement(path) instanceof VariableElement variable)) return false;
            if (tree instanceof MemberSelectTree member &&
                !(trees.getElement(child(path, member.getExpression())) instanceof TypeElement)) return false;
            if (variable.getConstantValue() != null) return true;
            return !constantOnly && (variable.getKind() == ElementKind.LOCAL_VARIABLE || variable.getKind() == ElementKind.PARAMETER) &&
                uses(variable).stream().noneMatch(this::write);
        }
        if (tree instanceof ParenthesizedTree wrapped) return value(child(path, wrapped.getExpression()), constantOnly, depth + 1);
        if (tree instanceof TypeCastTree cast) {
            TreePath operand = child(path, cast.getExpression());
            return primitive(path) && primitive(operand) && value(operand, constantOnly, depth + 1);
        }
        if (tree instanceof UnaryTree unary) {
            TreePath operand = child(path, unary.getExpression());
            return switch (tree.getKind()) {
                case UNARY_PLUS, UNARY_MINUS, LOGICAL_COMPLEMENT, BITWISE_COMPLEMENT -> primitive(operand) && value(operand, constantOnly, depth + 1);
                default -> false;
            };
        }
        if (tree instanceof BinaryTree binary && primitiveOperation(tree.getKind(), constantOnly)) {
            TreePath left = child(path, binary.getLeftOperand()), right = child(path, binary.getRightOperand());
            boolean scalar = primitive(path) && primitive(left) && primitive(right);
            boolean constantString = constantOnly && tree.getKind() == Tree.Kind.PLUS && "java.lang.String".equals(type(path).toString());
            return (scalar || constantString) && value(left, constantOnly, depth + 1) && value(right, constantOnly, depth + 1);
        }
        if (tree instanceof ConditionalExpressionTree conditional) {
            TreePath test = child(path, conditional.getCondition());
            TreePath yes = child(path, conditional.getTrueExpression()), no = child(path, conditional.getFalseExpression());
            return primitive(path) && primitive(test) && primitive(yes) && primitive(no) && value(test, constantOnly, depth + 1) &&
                value(yes, constantOnly, depth + 1) && value(no, constantOnly, depth + 1);
        }
        return false;
    }

    private TreePath statement(TreePath path, boolean primitiveOnly) {
        while (path.getParentPath() != null) {
            TreePath parent = path.getParentPath();
            Tree expression = path.getLeaf(), enclosing = parent.getLeaf();
            if (enclosing instanceof ReturnTree || enclosing instanceof VariableTree && parent.getParentPath() != null &&
                parent.getParentPath().getLeaf() instanceof BlockTree) return parent;
            if (enclosing instanceof ParenthesizedTree || enclosing instanceof TypeCastTree cast && cast.getExpression() == expression &&
                (!primitiveOnly || primitive(parent))) {
                path = parent;
                continue;
            }
            if (enclosing instanceof BinaryTree binary && (!primitiveOnly || primitive(parent))) {
                if (binary.getLeftOperand() == expression) { path = parent; continue; }
                TreePath left = child(parent, binary.getLeftOperand());
                if (enclosing.getKind() != Tree.Kind.CONDITIONAL_AND && enclosing.getKind() != Tree.Kind.CONDITIONAL_OR &&
                    primitive(left) && value(left, false, 0)) { path = parent; continue; }
            }
            return null;
        }
        return null;
    }

    private boolean adjacent(TreePath declaration, TreePath use) {
        TreePath next = statement(use, false);
        TreePath enclosing = declaration.getParentPath();
        if (next == null || next.getParentPath() == null || next.getParentPath().getLeaf() != enclosing.getLeaf()) return false;
        List<? extends StatementTree> siblings = ((BlockTree) enclosing.getLeaf()).getStatements();
        int index = siblings.indexOf(declaration.getLeaf());
        return index >= 0 && index + 1 < siblings.size() && siblings.get(index + 1) == next.getLeaf();
    }

    private boolean acceptsConstant(TreePath use) {
        TreePath argument = use;
        while (argument.getParentPath() != null && argument.getParentPath().getLeaf() instanceof ParenthesizedTree) {
            argument = argument.getParentPath();
        }
        TreePath invocation = argument.getParentPath();
        if (invocation != null && trees.getElement(invocation) instanceof ExecutableElement executable && !executable.isVarArgs()) {
            List<? extends ExpressionTree> arguments = switch (invocation.getLeaf()) {
                case MethodInvocationTree method -> method.getArguments();
                case NewClassTree constructor -> constructor.getArguments();
                default -> List.of();
            };
            int index = arguments.indexOf(argument.getLeaf());
            if (index >= 0 && index < executable.getParameters().size()) {
                TypeMirror formal = executable.getParameters().get(index).asType();
                if (formal.getKind().isPrimitive() && primitive(use) ||
                    "java.lang.String".equals(formal.toString()) && "java.lang.String".equals(type(use).toString())) return true;
            }
        }
        TreePath context = statement(use, true);
        if (context == null) return false;
        if (context.getLeaf() instanceof VariableTree && trees.getElement(context) instanceof VariableElement variable) {
            if (variable.getModifiers().contains(Modifier.FINAL)) return false;
            return variable.asType().getKind().isPrimitive() || "java.lang.String".equals(variable.asType().toString());
        }
        for (TreePath parent = context.getParentPath(); parent != null; parent = parent.getParentPath()) {
            if (parent.getLeaf() instanceof LambdaExpressionTree) return false;
            if (parent.getLeaf() instanceof MethodTree && trees.getElement(parent) instanceof ExecutableElement executable) {
                TypeMirror returns = executable.getReturnType();
                return returns.getKind().isPrimitive() || "java.lang.String".equals(returns.toString());
            }
        }
        return false;
    }

    private Map<String,Object> binding(Element element) {
        TreePath declaration = trees.getPath(element);
        return object("kind", element.getKind().name(), "name", element.toString(), "type", element.asType().toString(),
            "owner", String.valueOf(element.getEnclosingElement()), "start", declaration != null && declaration.getCompilationUnit() == unit
                ? start(declaration.getLeaf()) : -1);
    }

    private Map<String,Object> fingerprint(TreePath expression) {
        List<Map<String,Object>> bindings = new ArrayList<>();
        boolean[] supported = {true};
        new TreePathScanner<Void,Void>() {
            private void record() {
                Element element = trees.getElement(getCurrentPath());
                if (element != null) bindings.add(binding(element));
            }
            @Override public Void visitIdentifier(IdentifierTree tree, Void unused) { record(); return super.visitIdentifier(tree, unused); }
            @Override public Void visitMemberSelect(MemberSelectTree tree, Void unused) { record(); return super.visitMemberSelect(tree, unused); }
            @Override public Void visitMethodInvocation(MethodInvocationTree tree, Void unused) { record(); return super.visitMethodInvocation(tree, unused); }
            @Override public Void visitNewClass(NewClassTree tree, Void unused) {
                if (tree.getClassBody() != null) supported[0] = false;
                record();
                return super.visitNewClass(tree, unused);
            }
            @Override public Void visitMemberReference(MemberReferenceTree tree, Void unused) { supported[0] = false; return null; }
            @Override public Void visitLambdaExpression(LambdaExpressionTree tree, Void unused) { supported[0] = false; return null; }
        }.scan(expression, null);
        return supported[0] ? object("type", type(expression).toString(), "bindings", bindings) : null;
    }

    private List<Map<String,Object>> context(TreePath path) {
        var result = new ArrayList<Map<String,Object>>();
        for (TreePath parent = path.getParentPath(); parent != null; parent = parent.getParentPath()) {
            Tree leaf = parent.getLeaf();
            if (leaf instanceof BlockTree || leaf instanceof LambdaExpressionTree || leaf instanceof ClassTree) break;
            if (leaf instanceof ParenthesizedTree) continue;
            TypeMirror type = type(parent);
            Element element = trees.getElement(parent);
            result.add(object("kind", leaf.getKind().name(), "type", type == null ? "" : type.toString(),
                "binding", element == null ? null : binding(element)));
        }
        return result;
    }

    private Map<String,Object> plan(int from, int to) {
        Selection target = selected(from, to);
        if (target == null) return error("Select an initialized Java local variable, constant field or instanceof pattern variable.");
        if (target.variable().getKind() == ElementKind.FIELD) return constantPlan(target);
        if (target.variable().getKind() == ElementKind.BINDING_VARIABLE) return patternPlan(target);
        TreePath selected = target.declaration();
        if (selected == null || selected.getCompilationUnit() != unit || !(selected.getLeaf() instanceof VariableTree declaration) ||
            !(selected.getParentPath().getLeaf() instanceof BlockTree block) || declaration.getInitializer() == null ||
            !(trees.getElement(selected) instanceof VariableElement variable) || !denotable(variable.asType()) ||
            !List.of(Modifier.FINAL).containsAll(variable.getModifiers()) || !variable.getAnnotationMirrors().isEmpty()) {
            return error("Select an initialized ordinary Java local variable with a directly nameable type.");
        }
        int start = start(declaration), end = end(declaration);
        if (start < 0 || end <= start || source.charAt(end - 1) != ';' || block.getStatements().stream().anyMatch(other ->
            other != declaration && other instanceof VariableTree && start(other) < end && end(other) > start)) {
            return error("Use a standalone local declaration with one variable.");
        }
        List<TreePath> references = uses(variable);
        if (references.isEmpty() || references.size() > 100 || references.stream().anyMatch(this::write)) {
            return error("Choose an initialized local with one to 100 read usages and no later writes.");
        }
        TreePath initializer = child(selected, declaration.getInitializer());
        TypeMirror initialType = type(initializer), declaredType = variable.asType();
        boolean constant = value(initializer, true, 0);
        boolean noConversion = initialType != null && (initialType.getKind().isPrimitive() && declaredType.getKind().isPrimitive() ||
            initialType.getKind() == TypeKind.NULL && !declaredType.getKind().isPrimitive() ||
            initialType.toString().equals(declaredType.toString()));
        boolean stable = noConversion && (variable.getConstantValue() != null || value(initializer, false, 0));
        if (!stable && (references.size() != 1 || !adjacent(selected, references.getFirst()))) {
            return error("An initializer that may change, throw or have side effects needs one unconditional read in the next statement.");
        }
        if (constant && variable.getConstantValue() == null && references.stream().anyMatch(use -> !acceptsConstant(use))) {
            return error("This edit could turn a runtime expression into a compile-time constant.");
        }
        Map<String,Object> fingerprint = fingerprint(initializer);
        if (fingerprint == null) return error("Keep lambda, method-reference and anonymous-class initializers in their original declaration.");
        return object("name", variable.getSimpleName().toString(), "type", declaredType.toString(), "declaration", range(declaration),
            "initializer", range(declaration.getInitializer()), "expression", fingerprint,
            "uses", references.stream().map(use -> object("range", range(use.getLeaf()), "context", context(use))).toList());
    }

    private boolean constantUse(TreePath path) {
        Tree leaf = path.getLeaf();
        if (leaf instanceof MemberSelectTree member &&
            !(trees.getElement(child(path, member.getExpression())) instanceof TypeElement)) return false;
        for (TreePath parent = path.getParentPath(); parent != null; parent = parent.getParentPath()) {
            if (parent.getLeaf() instanceof ImportTree) return false;
        }
        int from = start(leaf), to = end(leaf);
        return !write(path) && from >= 0 && from < to && to <= source.length() &&
            QUALIFIED_NAME.matcher(source.substring(from, to)).matches();
    }

    private static String stringLiteral(String value) {
        StringBuilder literal = new StringBuilder("\"");
        for (int index = 0; index < value.length(); index++) {
            char ch = value.charAt(index);
            if (ch == '\\' || ch == '"') literal.append('\\').append(ch);
            else if (ch < 32 || ch == 127) literal.append(String.format("\\%03o", (int) ch));
            else if (ch > 126) literal.append(String.format("\\u%04x", (int) ch));
            else literal.append(ch);
        }
        return literal.append('"').toString();
    }

    private static String floatingLiteral(double value, boolean single) {
        String suffix = single ? "f" : "d";
        String one = "1.0" + suffix, zero = "0.0" + suffix;
        if (Double.isNaN(value)) return zero + " / " + zero;
        if (Double.isInfinite(value)) return (value < 0 ? "-" : "") + one + " / " + zero;
        return (single ? Float.toHexString((float) value) : Double.toHexString(value)) + suffix;
    }

    private static String constantLiteral(Object value, TypeKind kind) {
        return switch (kind) {
            case BOOLEAN, INT -> value.toString();
            case BYTE, SHORT -> "(" + kind.name().toLowerCase(java.util.Locale.ROOT) + ")" + value;
            case CHAR -> "(char)" + (int) (Character) value;
            case LONG -> value + "L";
            case FLOAT -> floatingLiteral(((Number) value).doubleValue(), true);
            case DOUBLE -> floatingLiteral(((Number) value).doubleValue(), false);
            default -> value instanceof String string ? stringLiteral(string) : null;
        };
    }

    private Map<String,Object> usage(TreePath reference) {
        Tree leaf = reference.getLeaf();
        return object("range", range(leaf), "spelling", source.substring(start(leaf), end(leaf)), "context", context(reference));
    }

    private Map<String,Object> constantPlan(Selection selection) {
        VariableElement target = selection.variable();
        Object value = target.getConstantValue();
        if (value == null || !target.getModifiers().containsAll(Set.of(Modifier.STATIC, Modifier.FINAL))) {
            return error("Only static final Java compile-time constants can be inlined without changing initialization or identity.");
        }
        List<TreePath> references = uses(target).stream().filter(this::constantUse)
            .sorted(java.util.Comparator.comparingInt(use -> start(use.getLeaf()))).toList();
        int selectedIndex = -1;
        if (selection.use() != null) {
            for (int index = 0; index < references.size(); index++) {
                if (references.get(index).getLeaf() == selection.use().getLeaf()) selectedIndex = index;
            }
            if (selectedIndex < 0) return error("Select a constant read without an evaluated instance receiver.");
        }
        TypeMirror type = target.asType();
        String literal = constantLiteral(value, type.getKind());
        if (literal == null || literal.length() > 8192 || references.isEmpty() || references.size() > 100) {
            return error("No bounded, compiler-verified constant reads were found in this file.");
        }
        return object("variant", "constant", "name", target.getSimpleName().toString(), "type", type.toString(),
            "literal", literal, "selectedIndex", selectedIndex, "expression", object("type", type.toString(), "bindings", List.of()),
            "uses", references.stream().map(this::usage).toList());
    }

    private Map<String,Object> patternPlan(Selection selection) {
        VariableElement target = selection.variable();
        TreePath declaration = selection.declaration();
        if (declaration == null || declaration.getCompilationUnit() != unit || !(declaration.getLeaf() instanceof VariableTree variable) ||
            !(declaration.getParentPath().getLeaf() instanceof BindingPatternTree pattern) ||
            !(declaration.getParentPath().getParentPath().getLeaf() instanceof InstanceOfTree test) || test.getPattern() != pattern ||
            !target.getModifiers().isEmpty() || !target.getAnnotationMirrors().isEmpty() || !denotable(target.asType())) {
            return error("Select a direct instanceof pattern variable with a nameable type.");
        }
        TreePath receiver = child(declaration.getParentPath().getParentPath(), test.getExpression());
        while (receiver.getLeaf() instanceof ParenthesizedTree parentheses) receiver = child(receiver, parentheses.getExpression());
        if (!(receiver.getLeaf() instanceof IdentifierTree) || !(trees.getElement(receiver) instanceof VariableElement value) ||
            !Set.of(ElementKind.LOCAL_VARIABLE, ElementKind.PARAMETER).contains(value.getKind()) || uses(value).stream().anyMatch(this::write)) {
            return error("The instanceof receiver must be a stable local variable or parameter with no writes.");
        }
        List<TreePath> references = uses(target).stream().sorted(java.util.Comparator.comparingInt(use -> start(use.getLeaf()))).toList();
        if (references.isEmpty() || references.size() > 100 || references.stream().anyMatch(this::write)) {
            return error("The pattern needs one to 100 read usages and no writes.");
        }
        String name = target.getSimpleName().toString();
        int to = end(variable), from = to - name.length();
        if (!exactName(name, from, to, from, to)) return error("The Java pattern binding has an unsupported source spelling.");
        int boundary = end(variable.getType());
        while (from > boundary && (source.charAt(from - 1) == ' ' || source.charAt(from - 1) == '\t')) from--;
        return object("variant", "pattern", "name", name, "type", target.asType().toString(), "bindingRange", object("start", from, "end", to),
            "initializer", range(receiver.getLeaf()), "expression", fingerprint(receiver), "uses", references.stream().map(this::usage).toList());
    }

    private Map<String,Object> verify(List<int[]> ranges) {
        var verified = new ArrayList<Map<String,Object>>();
        for (int[] range : ranges) {
            var selected = new TreePath[1];
            new TreePathScanner<Void,Void>() {
                @Override public Void visitParenthesized(ParenthesizedTree tree, Void unused) {
                    if (start(tree) == range[0] && end(tree) == range[1]) selected[0] = getCurrentPath();
                    return super.visitParenthesized(tree, unused);
                }
            }.scan(unit, null);
            TreePath outer = selected[0];
            if (outer == null || !(((ParenthesizedTree) outer.getLeaf()).getExpression() instanceof TypeCastTree cast) ||
                !(cast.getExpression() instanceof ParenthesizedTree operand)) return error("A replacement is missing its reviewed local type.");
            TreePath castPath = child(outer, cast);
            TreePath original = child(child(castPath, operand), operand.getExpression());
            Map<String,Object> value = fingerprint(original);
            if (value == null) return error("An inline expression could not be re-attributed.");
            verified.add(object("type", type(outer).toString(), "expression", value, "context", context(outer)));
        }
        return object("checked", verified);
    }

    Map<String,Object> inspect(String mode, List<String> args) {
        if (mode.equals("plan")) return plan(Integer.parseInt(args.get(0)), Integer.parseInt(args.get(1)));
        return verify(args.stream().map(arg -> java.util.Arrays.stream(arg.split(":", -1)).mapToInt(Integer::parseInt).toArray()).toList());
    }
}
