package rocketbrain.signature;

import com.sun.source.tree.*;
import com.sun.source.util.JavacTask;
import com.sun.source.util.SourcePositions;
import com.sun.source.util.TreePath;
import com.sun.source.util.TreePathScanner;
import com.sun.source.util.Trees;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.TreeSet;
import javax.lang.model.element.Element;
import javax.lang.model.element.ElementKind;
import javax.lang.model.element.ExecutableElement;
import javax.lang.model.element.Modifier;
import javax.lang.model.element.TypeElement;
import javax.lang.model.element.VariableElement;

import static rocketbrain.signature.SignatureInspector.object;

/** Moves a scalar expression using only attributed constants and relocatable primitive values. */
final class IntroduceParameterInspector {
    private record Substitution(int start, int end, List<Object> parts) {}
    private final CompilationUnitTree unit;
    private final Trees trees;
    private final SourcePositions positions;
    private final String source;

    IntroduceParameterInspector(JavacTask task, CompilationUnitTree unit, String source) {
        this.unit = unit;
        this.trees = Trees.instance(task);
        this.positions = trees.getSourcePositions();
        this.source = source;
    }

    private int start(Tree tree) { return (int)positions.getStartPosition(unit,tree); }
    private int end(Tree tree) { return (int)positions.getEndPosition(unit,tree); }

    Map<String,Object> inspect(int from, int to) {
        var matches = new ArrayList<Map<String,Object>>();
        new TreePathScanner<Void,Void>() {
            @Override public Void visitReturn(ReturnTree returned, Void ignored) {
                var block = getCurrentPath().getParentPath();
                var container = block.getParentPath();
                if (returned.getExpression() == null || !(container.getLeaf() instanceof MethodTree method) ||
                    method.getBody() != block.getLeaf() || !(trees.getElement(container) instanceof ExecutableElement symbol) ||
                    symbol.getKind() != ElementKind.METHOD || !eligible(symbol)) return super.visitReturn(returned,ignored);
                boolean localDelegate=visibleInstance(symbol) && !finalClassInstance(symbol);
                if (localDelegate && method.getBody().getStatements().size()!=1) return super.visitReturn(returned,ignored);
                var expression = returned.getExpression();
                int begin = start(expression), finish = end(expression);
                if (begin < 0 || finish <= begin || finish-begin > 4096 ||
                    (from == to ? from < begin || from > finish : from != begin || to != finish)) return super.visitReturn(returned,ignored);
                var path = new TreePath(getCurrentPath(),expression);
                String type = ConstantInspector.scalar(trees.getTypeMirror(path));
                if (type == null) return super.visitReturn(returned,ignored);
                var parts = portable(path,symbol,writes(block),new HashSet<>(),0);
                if (parts == null) return super.visitReturn(returned,ignored);
                Set<Integer> reads = parameterReads(parts);
                String returnType = symbol.getReturnType().toString();
                if (type.equals("int") && Set.of("byte","char","short").contains(returnType)) {
                    type = returnType;
                    parts = wrapped("(" + type + ")(",parts,")");
                }
                final String argument = render(parts,symbol);
                if (argument.length() > 16000) return super.visitReturn(returned,ignored);
                var owner = (TypeElement)symbol.getEnclosingElement();
                var model = object("start",begin,"end",finish,"type",type,"argument",argument,
                    "literal",expression instanceof LiteralTree,"key",SignatureInspector.key(symbol),
                    "owner",owner.getQualifiedName().toString(),"name",symbol.getSimpleName().toString(),
                    "from",start(method),"to",end(method),"bodyStart",start(method.getBody()),
                    "returnTypeEnd",end(method.getReturnType()),
                    "parameters",symbol.getParameters().stream().map(parameter -> parameter.getSimpleName().toString()).toList());
                if (visibleInstance(symbol)) {
                    if (localDelegate) model.put("localDelegateReturnStart",start(method.getReturnType()));
                    else model.put("finalClassInstance",true);
                    if (!symbol.getAnnotationMirrors().isEmpty()) {
                        var annotations = method.getModifiers().getAnnotations();
                        if (annotations.size()!=1) return super.visitReturn(returned,ignored);
                        var annotation = annotations.getFirst();
                        model.put("overrideAnnotation",object("start",start(annotation),"end",end(annotation)));
                    }
                }
                if (!reads.isEmpty()) {
                    model.put("parts",parts);
                    model.put("parameterReads",reads.stream().toList());
                    model.put("parameterTypes",symbol.getParameters().stream().map(parameter -> parameter.asType().toString()).toList());
                }
                matches.add(model);
                return super.visitReturn(returned,ignored);
            }
        }.scan(unit,null);
        return matches.stream()
            .min(Comparator.comparingInt(row -> (int)row.get("end") - (int)row.get("start")))
            .orElseGet(() -> object("error","Choose one complete scalar expression in a direct return of an unannotated static or private method, or an ordinary Java instance method with a single return."));
    }

    private static boolean eligible(ExecutableElement method) {
        var modifiers = method.getModifiers();
        return (modifiers.contains(Modifier.STATIC) || modifiers.contains(Modifier.PRIVATE) || visibleInstance(method)) &&
            !modifiers.contains(Modifier.SYNCHRONIZED) &&
            !method.isVarArgs() && method.getTypeParameters().isEmpty() && eligibleAnnotations(method) &&
            method.getEnclosingElement() instanceof TypeElement owner && !owner.getQualifiedName().isEmpty();
    }

    private static boolean eligibleAnnotations(ExecutableElement method) {
        var annotations = method.getAnnotationMirrors();
        return annotations.isEmpty() || visibleInstance(method) && annotations.size()==1 &&
            annotations.getFirst().getAnnotationType().toString().equals("java.lang.Override");
    }

    private static boolean visibleInstance(ExecutableElement method) {
        var modifiers = method.getModifiers();
        return !modifiers.contains(Modifier.STATIC) && !modifiers.contains(Modifier.PRIVATE) &&
            method.getEnclosingElement() instanceof TypeElement owner && owner.getKind()==ElementKind.CLASS;
    }

    private static boolean finalClassInstance(ExecutableElement method) {
        return visibleInstance(method) && method.getEnclosingElement().getModifiers().contains(Modifier.FINAL);
    }

    private Set<Element> writes(TreePath scope) {
        var written = new HashSet<Element>();
        new TreePathScanner<Void,Void>() {
            private void record(ExpressionTree left) {
                TreePath path = new TreePath(getCurrentPath(),left);
                while (path.getLeaf() instanceof ParenthesizedTree pair) path = new TreePath(path,pair.getExpression());
                Element variable = trees.getElement(path);
                if (variable != null) written.add(variable);
            }
            @Override public Void visitAssignment(AssignmentTree tree, Void unused) {
                record(tree.getVariable());
                return super.visitAssignment(tree,unused);
            }
            @Override public Void visitCompoundAssignment(CompoundAssignmentTree tree, Void unused) {
                record(tree.getVariable());
                return super.visitCompoundAssignment(tree,unused);
            }
            @Override public Void visitUnary(UnaryTree tree, Void unused) {
                switch (tree.getKind()) {
                    case PREFIX_INCREMENT, PREFIX_DECREMENT, POSTFIX_INCREMENT, POSTFIX_DECREMENT -> record(tree.getExpression());
                    default -> { }
                }
                return super.visitUnary(tree,unused);
            }
        }.scan(scope,null);
        return written;
    }

    private static Set<Integer> parameterReads(List<Object> parts) {
        var reads = new TreeSet<Integer>();
        for (Object part : parts) if (part instanceof Integer index) reads.add(index);
        return reads;
    }

    private static List<Object> wrapped(String prefix, List<Object> parts, String suffix) {
        var answer = new ArrayList<Object>();
        answer.add(prefix);
        answer.addAll(parts);
        answer.add(suffix);
        return answer;
    }

    private static String render(List<Object> parts, ExecutableElement method) {
        var result = new StringBuilder();
        for (Object part : parts) {
            result.append(part instanceof Integer index ? method.getParameters().get(index).getSimpleName() : part);
        }
        return result.toString();
    }

    private static boolean primitiveExpression(TreePath path, Trees trees) {
        if (!trees.getTypeMirror(path).getKind().isPrimitive()) return false;
        boolean[] text = {false};
        new TreePathScanner<Void,Void>() {
            @Override public Void scan(Tree tree, Void unused) {
                if (tree instanceof ExpressionTree && getCurrentPath() != null) {
                    var type = trees.getTypeMirror(new TreePath(getCurrentPath(),tree));
                    if (type != null && type.toString().equals("java.lang.String")) text[0] = true;
                }
                return text[0] ? null : super.scan(tree,unused);
            }
        }.scan(path,null);
        return !text[0];
    }

    private List<Object> portable(TreePath path, ExecutableElement method, Set<Element> written,
                                 Set<Element> visited, int depth) {
        if (depth > 12) return null;
        int from = start(path.getLeaf()), to = end(path.getLeaf());
        if (from < 0 || to <= from || to-from > 4096) return null;
        var replacements = new ArrayList<Substitution>();
        boolean pure = ConstantInspector.constantOperands(trees,path,reference -> {
            if (!(trees.getElement(reference) instanceof VariableElement variable)) return false;
            var node = reference.getLeaf();
            List<Object> replacement;
            if (variable.getConstantValue() != null) {
                String literal = literal(variable.getConstantValue());
                if (literal == null) return false;
                replacement = List.of("(" + literal + ")");
            } else if (node instanceof IdentifierTree && variable.asType().getKind().isPrimitive() && !written.contains(variable)) {
                int index = method.getParameters().indexOf(variable);
                if (index >= 0) replacement = List.of(index);
                else {
                    TreePath declaration = trees.getPath(variable);
                    if (variable.getKind() != ElementKind.LOCAL_VARIABLE || !variable.getModifiers().contains(Modifier.FINAL) ||
                        declaration == null || declaration.getCompilationUnit() != unit ||
                        !(declaration.getLeaf() instanceof VariableTree local) || local.getInitializer() == null ||
                        declaration.getParentPath().getParentPath().getLeaf() != trees.getTree(method) ||
                        !visited.add(variable)) return false;
                    var value = new TreePath(declaration,local.getInitializer());
                    if (!primitiveExpression(value,trees)) return false;
                    var expression = portable(value,method,written,visited,depth+1);
                    visited.remove(variable);
                    if (expression == null) return false;
                    replacement = wrapped("((" + variable.asType() + ")(",expression,"))");
                }
            } else return false;
            replacements.add(new Substitution(start(node),end(node),replacement));
            return true;
        },false,0);
        if (!pure) return null;
        var parts = new ArrayList<Object>();
        int offset = from;
        replacements.sort(Comparator.comparingInt(Substitution::start));
        for (var edit : replacements) {
            if (edit.start < offset || edit.end > to || edit.end <= edit.start || parts.size() + edit.parts.size() > 200) return null;
            if (edit.start > offset) parts.add(source.substring(offset,edit.start));
            parts.addAll(edit.parts);
            offset = edit.end;
        }
        if (offset < to) parts.add(source.substring(offset,to));
        if (!parameterReads(parts).isEmpty() && !primitiveExpression(path,trees)) return null;
        return parts;
    }

    static Map<String,Object> callArguments(TreePath invocation, List<? extends ExpressionTree> arguments,
                                            List<?> reads, Trees trees, SourcePositions positions) {
        boolean inert = arguments.stream().allMatch(value -> SignatureInspector.safeArgument(invocation,value,trees));
        Map<String,Object> spans = new LinkedHashMap<>();
        for (Object item : reads) {
            if (!(item instanceof Integer index) || index < 0 || index >= arguments.size()) return Map.of();
            var actual = arguments.get(index);
            var path = new TreePath(invocation,actual);
            if (!primitiveExpression(path,trees) ||
                !ConstantInspector.constantOperands(trees,path,reference -> {
                    if (!(trees.getElement(reference) instanceof VariableElement variable) || !variable.asType().getKind().isPrimitive()) return false;
                    return variable.getConstantValue() != null ||
                        Set.of(ElementKind.LOCAL_VARIABLE,ElementKind.PARAMETER).contains(variable.getKind()) &&
                        (inert || variable.getModifiers().contains(Modifier.FINAL));
                },false,0)) return Map.of();
            long from = positions.getStartPosition(invocation.getCompilationUnit(),actual);
            long to = positions.getEndPosition(invocation.getCompilationUnit(),actual);
            if (from < 0 || to <= from || to-from > 2048) return Map.of();
            spans.put(index.toString(),object("start",from,"end",to));
        }
        return spans;
    }

    private static String literal(Object value) {
        return switch (value) {
            case String text -> quote(text,'"');
            case Character item -> quote(item.toString(),'\'');
            case Boolean item -> item.toString();
            case Byte item -> "(byte)" + item;
            case Short item -> "(short)" + item;
            case Integer item -> item.toString();
            case Long item -> item + "L";
            case Float item -> Float.isFinite(item) ? item + "f" : floating(item,"f");
            case Double item -> Double.isFinite(item) ? item.toString() : floating(item,"");
            default -> null;
        };
    }

    private static String floating(double value, String suffix) {
        String numerator = Double.isNaN(value) ? "0.0" : value < 0 ? "-1.0" : "1.0";
        return numerator + suffix + " / 0.0" + suffix;
    }

    private static String quote(String text, char quote) {
        var escaped = new StringBuilder().append(quote);
        for (int index = 0; index < text.length(); index++) {
            char ch = text.charAt(index);
            if (ch == quote || ch == '\\') escaped.append('\\').append(ch);
            else if (ch < 32 || ch == 127) escaped.append('\\').append(String.format("%03o",(int)ch));
            else escaped.append(ch);
        }
        return escaped.append(quote).toString();
    }
}
