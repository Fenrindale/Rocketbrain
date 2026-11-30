package rocketbrain.signature;

import com.sun.source.tree.*;
import com.sun.source.util.JavacTask;
import com.sun.source.util.SourcePositions;
import com.sun.source.util.TreePath;
import com.sun.source.util.TreePathScanner;
import com.sun.source.util.Trees;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.Map;
import java.util.Set;
import javax.lang.model.element.ElementKind;
import javax.lang.model.element.ExecutableElement;
import javax.lang.model.element.Modifier;
import javax.lang.model.element.TypeElement;
import javax.lang.model.element.VariableElement;

import static rocketbrain.signature.SignatureInspector.object;

/** Finds a pure scalar expression and carries its attributed constants across caller scopes. */
final class IntroduceParameterInspector {
    private record Substitution(int start, int end, String literal) {}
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
                var expression = returned.getExpression();
                int begin = start(expression), finish = end(expression);
                if (begin < 0 || finish <= begin || finish-begin > 4096 ||
                    (from == to ? from < begin || from > finish : from != begin || to != finish)) return super.visitReturn(returned,ignored);
                var path = new TreePath(getCurrentPath(),expression);
                String type = ConstantInspector.scalar(trees.getTypeMirror(path));
                if (type == null) return super.visitReturn(returned,ignored);
                String argument = portable(path,begin,finish);
                if (argument == null) return super.visitReturn(returned,ignored);
                String returnType = symbol.getReturnType().toString();
                if (type.equals("int") && Set.of("byte","char","short").contains(returnType)) {
                    type = returnType;
                    argument = "(" + type + ")(" + argument + ")";
                }
                var owner = (TypeElement)symbol.getEnclosingElement();
                matches.add(object("start",begin,"end",finish,"type",type,"argument",argument,
                    "literal",expression instanceof LiteralTree,"key",SignatureInspector.key(symbol),
                    "owner",owner.getQualifiedName().toString(),"name",symbol.getSimpleName().toString(),
                    "from",start(method),"to",end(method),"bodyStart",start(method.getBody()),
                    "returnTypeEnd",end(method.getReturnType()),
                    "parameters",symbol.getParameters().stream().map(parameter -> parameter.getSimpleName().toString()).toList()));
                return super.visitReturn(returned,ignored);
            }
        }.scan(unit,null);
        return matches.stream()
            .min(Comparator.comparingInt(row -> (int)row.get("end") - (int)row.get("start")))
            .orElseGet(() -> object("error","Choose one complete scalar expression in a direct return of an unannotated static Java method."));
    }

    private static boolean eligible(ExecutableElement method) {
        return method.getModifiers().contains(Modifier.STATIC) &&
            !method.getModifiers().contains(Modifier.SYNCHRONIZED) &&
            !method.isVarArgs() && method.getTypeParameters().isEmpty() && method.getAnnotationMirrors().isEmpty() &&
            method.getEnclosingElement() instanceof TypeElement owner && !owner.getQualifiedName().isEmpty();
    }

    private String portable(TreePath path, int from, int to) {
        var replacements = new ArrayList<Substitution>();
        boolean pure = ConstantInspector.constantOperands(trees,path,reference -> {
            if (!(trees.getElement(reference) instanceof VariableElement variable) || variable.getConstantValue() == null) return false;
            String literal = literal(variable.getConstantValue());
            if (literal == null) return false;
            var node = reference.getLeaf();
            replacements.add(new Substitution(start(node),end(node),"(" + literal + ")"));
            return true;
        },false,0);
        if (!pure) return null;
        var argument = new StringBuilder(source.substring(from,to));
        replacements.sort(Comparator.comparingInt(Substitution::start).reversed());
        for (var edit : replacements) argument.replace(edit.start-from,edit.end-from,edit.literal);
        return argument.toString();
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
