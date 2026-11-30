package rocketbrain.signature;

import java.util.ArrayDeque;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import javax.lang.model.element.TypeElement;
import javax.lang.model.type.ArrayType;
import javax.lang.model.type.DeclaredType;
import javax.lang.model.type.PrimitiveType;
import javax.lang.model.type.TypeKind;
import javax.lang.model.type.TypeMirror;
import javax.lang.model.type.WildcardType;
import javax.lang.model.util.Types;

import static rocketbrain.signature.SignatureInspector.object;

/** Proposes only JDK conversions whose source and target component types were attributed. */
final class ExpectedCollectionConversions {
    private static final String COLLECTION = "java.util.Collection";
    private static final Set<String> LIST_TARGETS = Set.of("java.util.List",COLLECTION,"java.util.ArrayList");
    private static final Set<String> SET_TARGETS = Set.of("java.util.Set","java.util.HashSet","java.util.LinkedHashSet");
    private static final Set<TypeKind> PRIMITIVE_ARRAYS = Set.of(TypeKind.INT,TypeKind.LONG,TypeKind.DOUBLE);
    private final Types types;

    ExpectedCollectionConversions(Types types) { this.types=types; }

    private TypeMirror collectionElement(TypeMirror value) {
        if (!(value instanceof DeclaredType)) return null;
        var pending=new ArrayDeque<TypeMirror>();
        var visited=new HashSet<String>();
        pending.add(value);
        while (!pending.isEmpty() && visited.size()<40) {
            var candidate=pending.removeFirst();
            if (!visited.add(candidate.toString())) continue;
            if (!(candidate instanceof DeclaredType declared)) continue;
            if (types.erasure(declared).toString().equals(COLLECTION)) {
                return declared.getTypeArguments().size()==1 ? declared.getTypeArguments().getFirst() : null;
            }
            pending.addAll(types.directSupertypes(candidate));
        }
        return null;
    }

    private TypeMirror boxed(TypeMirror scalar) {
        return scalar instanceof PrimitiveType primitive && PRIMITIVE_ARRAYS.contains(primitive.getKind())
            ? types.boxedClass(primitive).asType() : scalar;
    }

    private boolean compatibleComponent(TypeMirror from,TypeMirror to) {
        if (from==null || to==null) return false;
        if (to instanceof WildcardType) return types.contains(to,from);
        if (from instanceof WildcardType wildcard) from=wildcard.getExtendsBound();
        return from!=null && (types.isSameType(from,to) || types.isSubtype(from,to));
    }

    private String reifiableArrayComponent(TypeMirror component) {
        if (component instanceof ArrayType array) {
            String inner=reifiableArrayComponent(array.getComponentType());
            return inner==null ? null : inner+"[]";
        }
        if (component.getKind().isPrimitive()) return component.toString();
        if (!(component instanceof DeclaredType declared) || !declared.getTypeArguments().isEmpty() ||
            !types.isSameType(declared,types.erasure(declared)) || !(declared.asElement() instanceof TypeElement owner) ||
            owner.getQualifiedName().length()==0 || !owner.getTypeParameters().isEmpty()) return null;
        return owner.getQualifiedName().toString();
    }

    List<Map<String,Object>> proposals(TypeMirror source,Map<String,Object> binding,List<TypeMirror> expectedTypes) {
        var proposals=new ArrayList<Map<String,Object>>();
        TypeMirror component=source instanceof ArrayType array ? array.getComponentType() : collectionElement(source);
        if (component==null || component.getKind().isPrimitive() && !PRIMITIVE_ARRAYS.contains(component.getKind())) return proposals;
        for (TypeMirror expected:expectedTypes) {
            if (types.isAssignable(source,expected)) continue;
            if (expected instanceof ArrayType array && !(source instanceof ArrayType)) {
                TypeMirror element=array.getComponentType();
                if (element.getKind().isPrimitive()) {
                    if (PRIMITIVE_ARRAYS.contains(element.getKind()) && compatibleComponent(component,boxed(element))) {
                        proposals.add(object("conversion","collection-primitive-array","component",element.toString(),"source",binding));
                    }
                } else if (compatibleComponent(component,element)) {
                    String componentName=reifiableArrayComponent(element);
                    if (componentName!=null) proposals.add(object("conversion","collection-array","component",componentName,"source",binding));
                }
                continue;
            }
            String rawTarget=types.erasure(expected).toString();
            boolean list=LIST_TARGETS.contains(rawTarget),set=SET_TARGETS.contains(rawTarget);
            if (!list && !set || !compatibleComponent(boxed(component),collectionElement(expected))) continue;
            if (!(source instanceof ArrayType)) {
                proposals.add(object("conversion",list?"collection-list":"collection-set","source",binding));
            } else if (component.getKind().isPrimitive()) {
                String action=set ? "primitive-array-set" : rawTarget.equals("java.util.ArrayList")
                    ? "primitive-array-list-copy" : "primitive-array-list";
                proposals.add(object("conversion",action,"source",binding));
            } else {
                String action=set ? "reference-array-set" : rawTarget.equals("java.util.ArrayList")
                    ? "reference-array-list-copy" : "reference-array-list";
                proposals.add(object("conversion",action,"source",binding));
            }
        }
        return proposals;
    }
}
