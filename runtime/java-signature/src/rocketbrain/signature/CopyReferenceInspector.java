package rocketbrain.signature;

import com.sun.source.tree.*;
import com.sun.source.util.JavacTask;
import com.sun.source.util.SourcePositions;
import com.sun.source.util.TreePathScanner;
import com.sun.source.util.Trees;
import java.util.LinkedHashSet;
import java.util.Set;
import java.util.regex.Pattern;
import javax.lang.model.element.*;

/** Formats the declaration bound to the selected Java source token. */
final class CopyReferenceInspector extends TreePathScanner<Void,Void> {
    private static final String TRIVIA = "(?:\\s|/\\*[\\s\\S]*?\\*/|//[^\\r\\n]*(?:\\R|$))*";
    private static final Pattern TYPE_HEADER = Pattern.compile("\\b(?:class|interface|enum|record)\\b" + TRIVIA + "$");
    private static final Pattern CALL = Pattern.compile(TRIVIA + "\\(");

    private final Trees trees;
    private final SourcePositions positions;
    private final CompilationUnitTree unit;
    private final String text;
    private final int from;
    private final int to;
    private final String name;
    private final Set<String> references = new LinkedHashSet<>();
    private final Set<String> declarations = new LinkedHashSet<>();

    CopyReferenceInspector(JavacTask task, CompilationUnitTree unit, String text, int from, int to) {
        this.trees = Trees.instance(task);
        this.positions = trees.getSourcePositions();
        this.unit = unit;
        this.text = text;
        this.from = from;
        this.to = to;
        this.name = text.substring(from,to);
    }

    String inspect() {
        scan(unit,null);
        Set<String> candidates = references.isEmpty() ? declarations : references;
        return candidates.size() == 1 ? candidates.iterator().next() : null;
    }

    private int start(Tree tree) { return tree == null ? -1 : (int)positions.getStartPosition(unit,tree); }
    private int end(Tree tree) { return tree == null ? -1 : (int)positions.getEndPosition(unit,tree); }

    private void record(Set<String> destination) {
        String result = format(trees.getElement(getCurrentPath()));
        if (result != null) destination.add(result);
    }

    private boolean terminal(Tree node, CharSequence token) {
        return end(node) == to && from >= start(node) && name.contentEquals(token);
    }

    @Override public Void visitIdentifier(IdentifierTree node,Void unused) {
        if (start(node) == from && terminal(node,node.getName())) record(references);
        return super.visitIdentifier(node,unused);
    }

    @Override public Void visitMemberSelect(MemberSelectTree node,Void unused) {
        if (terminal(node,node.getIdentifier())) record(references);
        return super.visitMemberSelect(node,unused);
    }

    @Override public Void visitMemberReference(MemberReferenceTree node,Void unused) {
        CharSequence token = node.getMode() == MemberReferenceTree.ReferenceMode.NEW ? "new" : node.getName();
        if (terminal(node,token)) record(references);
        return super.visitMemberReference(node,unused);
    }

    @Override public Void visitClass(ClassTree node,Void unused) {
        int begin = start(node);
        if (begin >= 0 && begin < from && to <= end(node) && name.contentEquals(node.getSimpleName()) &&
            TYPE_HEADER.matcher(text.substring(begin,from)).find()) record(declarations);
        return super.visitClass(node,unused);
    }

    @Override public Void visitMethod(MethodTree node,Void unused) {
        Element found = trees.getElement(getCurrentPath());
        if (found instanceof ExecutableElement method && method.getEnclosingElement() instanceof TypeElement owner) {
            boolean constructor = method.getKind() == ElementKind.CONSTRUCTOR;
            CharSequence declaredName = constructor ? owner.getSimpleName() : node.getName();
            int begin = constructor ? start(node) : end(node.getReturnType());
            int headerEnd = node.getParameters().isEmpty() ? start(node.getBody()) : start(node.getParameters().getFirst());
            if (headerEnd < 0) headerEnd = end(node);
            if (begin >= 0 && begin <= from && to < headerEnd && name.contentEquals(declaredName) &&
                CALL.matcher(text.substring(to,headerEnd)).lookingAt()) record(declarations);
        }
        return super.visitMethod(node,unused);
    }

    @Override public Void visitVariable(VariableTree node,Void unused) {
        int begin = end(node.getType());
        int headerEnd = node.getInitializer() == null ? end(node) : start(node.getInitializer());
        if (begin >= 0 && begin <= from && to <= headerEnd && name.contentEquals(node.getName())) record(declarations);
        return super.visitVariable(node,unused);
    }

    private static String qualified(TypeElement type) {
        return type.getQualifiedName().isEmpty() ? null : type.getQualifiedName().toString();
    }

    private static String format(Element element) {
        if (element instanceof TypeElement type) return qualified(type);
        if (element instanceof PackageElement pack && !pack.isUnnamed()) return pack.getQualifiedName().toString();
        if (element == null || !(element.getEnclosingElement() instanceof TypeElement owner)) return null;
        String ownerName = qualified(owner);
        if (ownerName == null) return null;
        if (element instanceof ExecutableElement method) {
            if (method.getKind() != ElementKind.METHOD && method.getKind() != ElementKind.CONSTRUCTOR) return null;
            String name = method.getKind() == ElementKind.CONSTRUCTOR ? owner.getSimpleName().toString() : method.getSimpleName().toString();
            var parameters = method.getParameters().stream().map(parameter -> parameter.asType().toString()).toList();
            String signature = String.join(",",parameters);
            if (method.isVarArgs() && signature.endsWith("[]")) signature = signature.substring(0,signature.length()-2) + "...";
            return ownerName + "#" + name + "(" + signature + ")";
        }
        if (Set.of(ElementKind.FIELD,ElementKind.ENUM_CONSTANT,ElementKind.RECORD_COMPONENT).contains(element.getKind())) {
            return ownerName + "#" + element.getSimpleName();
        }
        return null;
    }
}
