package rocketbrain.signature;

import com.sun.source.tree.CompilationUnitTree;
import com.sun.source.tree.MethodTree;
import com.sun.source.util.JavacTask;
import com.sun.source.util.SourcePositions;
import com.sun.source.util.TreePathScanner;
import com.sun.source.util.Trees;
import java.io.IOException;
import java.util.ArrayDeque;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import javax.lang.model.element.AnnotationMirror;
import javax.lang.model.element.AnnotationValue;
import javax.lang.model.element.Element;
import javax.lang.model.element.ElementKind;
import javax.lang.model.element.ExecutableElement;
import javax.lang.model.element.Modifier;
import javax.lang.model.element.TypeElement;
import javax.lang.model.type.DeclaredType;
import javax.lang.model.type.TypeMirror;
import javax.lang.model.util.Elements;
import javax.lang.model.util.Types;

import static rocketbrain.signature.SignatureInspector.object;

/** Uses the attributed Java hierarchy, including dependency types, to find directly missing annotations. */
final class MissingOverrideInspection {
    private static final Set<String> SUPPRESSIONS=Set.of("all","override","missing-override","MissingOverrideAnnotation");
    private static final Set<String> OBJECT_METHODS=Set.of("equals","hashCode","toString");
    private final Trees trees;
    private final Types types;
    private final Elements elements;
    private final SourcePositions positions;
    private final Map<TypeElement,List<ExecutableElement>> inherited=new HashMap<>();

    MissingOverrideInspection(JavacTask task) {
        trees=Trees.instance(task);
        types=task.getTypes();
        elements=task.getElements();
        positions=trees.getSourcePositions();
    }

    private static boolean named(AnnotationMirror annotation,String name) {
        return annotation.getAnnotationType().asElement() instanceof TypeElement type && type.getQualifiedName().contentEquals(name);
    }

    private static boolean suppressed(Element element) {
        for (Element current=element;current!=null && current.getKind()!=ElementKind.PACKAGE;current=current.getEnclosingElement()) {
            for (var annotation:current.getAnnotationMirrors()) {
                if (!named(annotation,"java.lang.SuppressWarnings")) continue;
                for (AnnotationValue named:annotation.getElementValues().values()) {
                    if (named.getValue() instanceof List<?> entries && entries.stream().anyMatch(value ->
                        value instanceof AnnotationValue entry && SUPPRESSIONS.contains(String.valueOf(entry.getValue())))) return true;
                }
            }
        }
        return false;
    }

    private List<ExecutableElement> inheritedMethods(TypeElement owner) {
        return inherited.computeIfAbsent(owner,key -> {
            var found=new ArrayList<ExecutableElement>();
            var visited=new HashSet<TypeElement>();
            var pending=new ArrayDeque<TypeMirror>(types.directSupertypes(owner.asType()));
            while (!pending.isEmpty() && visited.size()<200) {
                var parent=pending.removeFirst();
                if (!(parent instanceof DeclaredType declared) || !(declared.asElement() instanceof TypeElement type) ||
                    !visited.add(type)) continue;
                for (var member:type.getEnclosedElements()) {
                    if (member instanceof ExecutableElement method && method.getKind()==ElementKind.METHOD) found.add(method);
                }
                pending.addAll(types.directSupertypes(parent));
            }
            return pending.isEmpty()?found:List.of();
        });
    }

    private boolean missing(ExecutableElement method,TypeElement owner) {
        if (method.getModifiers().contains(Modifier.STATIC) || method.getModifiers().contains(Modifier.PRIVATE) ||
            method.getAnnotationMirrors().stream().anyMatch(annotation -> named(annotation,"java.lang.Override")) || suppressed(method)) return false;
        String name=method.getSimpleName().toString();
        boolean matches=false;
        for (var parent:inheritedMethods(owner)) {
            if (!parent.getSimpleName().contentEquals(name) || !elements.overrides(method,parent,owner)) continue;
            if (OBJECT_METHODS.contains(name) && parent.getEnclosingElement() instanceof TypeElement type &&
                type.getQualifiedName().contentEquals("java.lang.Object")) return false;
            matches=true;
        }
        return matches;
    }

    private static int skipTrivia(String source,int from,int limit) {
        int cursor=from;
        while (cursor<limit) {
            if (Character.isWhitespace(source.charAt(cursor))) ++cursor;
            else if (source.startsWith("/*",cursor)) {
                int end=source.indexOf("*/",cursor+2);
                if (end<0 || end+2>=limit) return limit;
                cursor=end+2;
            } else if (source.startsWith("//",cursor)) {
                int end=source.indexOf('\n',cursor+2);
                if (end<0 || end>=limit) return limit;
                cursor=end+1;
            } else break;
        }
        return cursor;
    }

    private Map<String,Object> range(CompilationUnitTree unit,MethodTree tree,ExecutableElement method,String source) {
        if (tree.getReturnType()==null) return Map.of();
        int from=(int)positions.getEndPosition(unit,tree.getReturnType());
        int limit=(int)positions.getEndPosition(unit,tree);
        if (from<0 || limit<=from || limit>source.length()) return Map.of();
        int start=skipTrivia(source,from,limit);
        String name=method.getSimpleName().toString();
        int end=start+name.length();
        if (end>=limit || !source.startsWith(name,start)) return Map.of();
        int parenthesis=skipTrivia(source,end,limit);
        if (parenthesis>=limit || source.charAt(parenthesis)!='(') return Map.of();
        return object("uri",unit.getSourceFile().toUri().toString(),"start",start,"end",end,
            "code","rocketbrain.warn.missing.override","message","Method "+name+" overrides an inherited declaration without @Override.");
    }

    List<Map<String,Object>> findings(List<CompilationUnitTree> units,List<String> invalidSources) throws IOException {
        var result=new ArrayList<Map<String,Object>>();
        for (CompilationUnitTree unit:units) {
            if (invalidSources.contains(unit.getSourceFile().toUri().toString()) || result.size()>=501) continue;
            String source=unit.getSourceFile().getCharContent(true).toString();
            new TreePathScanner<Void,Void>() {
                @Override public Void visitMethod(MethodTree tree,Void unused) {
                    if (result.size()>=501) return null;
                    if (trees.getElement(getCurrentPath()) instanceof ExecutableElement method && method.getKind()==ElementKind.METHOD &&
                        method.getEnclosingElement() instanceof TypeElement owner && missing(method,owner)) {
                        var finding=range(unit,tree,method,source);
                        if (!finding.isEmpty()) result.add(finding);
                    }
                    return super.visitMethod(tree,unused);
                }
            }.scan(unit,null);
        }
        return result;
    }
}
