package rocketbrain.signature;

import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashSet;
import java.util.HashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import javax.lang.model.element.Element;
import javax.lang.model.element.ElementKind;
import javax.lang.model.element.ExecutableElement;
import javax.lang.model.element.Modifier;
import javax.lang.model.element.TypeElement;
import javax.lang.model.element.VariableElement;
import javax.lang.model.type.ArrayType;
import javax.lang.model.type.DeclaredType;
import javax.lang.model.type.ExecutableType;
import javax.lang.model.type.TypeKind;
import javax.lang.model.type.TypeMirror;
import javax.lang.model.util.Elements;
import javax.lang.model.util.Types;
import com.sun.source.tree.*;
import com.sun.source.util.JavacTask;
import com.sun.source.util.SourcePositions;
import com.sun.source.util.TreePath;
import com.sun.source.util.TreePathScanner;
import com.sun.source.util.Trees;

import static rocketbrain.signature.SignatureInspector.object;

/** Observes Java target typing at a simulated expression hole in an in-memory source. */
final class ExpectedCompletion {
    private record Visible(VariableElement variable, TreePath declaration) {}
    private record Target(List<TypeMirror> types, String context, String call) {
        Target(TypeMirror type, String context, String call) {
            this(type == null ? List.of() : List.of(type), context, call);
        }

        String displayName() {
            return String.join(" or ", types.stream().map(TypeMirror::toString).toList());
        }
    }

    private final CompilationUnitTree unit;
    private final Trees trees;
    private final Types types;
    private final Elements elements;
    private final SourcePositions positions;
    private final Map<String,List<TreePath>> declarations=new HashMap<>();
    private final Set<Element> writes=new HashSet<>();

    ExpectedCompletion(JavacTask task, CompilationUnitTree unit) {
        this.unit=unit; trees=Trees.instance(task); types=task.getTypes(); elements=task.getElements(); positions=trees.getSourcePositions();
    }

    private static Map<String,Object> error(String reason) { return object("error",reason); }

    private TypeMirror resultOfLambda(TreePath path) {
        if (!(trees.getTypeMirror(path) instanceof DeclaredType lambda) || !(lambda.asElement() instanceof TypeElement iface) ||
            !elements.isFunctionalInterface(iface)) return null;
        var methods=elements.getAllMembers(iface).stream().filter(member -> member instanceof ExecutableElement &&
                member.getModifiers().contains(Modifier.ABSTRACT)).toList();
        if (methods.size()!=1 || !(types.asMemberOf(lambda,methods.getFirst()) instanceof ExecutableType signature)) return null;
        return signature.getReturnType();
    }

    private static TreePath outsideParentheses(TreePath expression) {
        while (expression.getParentPath()!=null && expression.getParentPath().getLeaf() instanceof ParenthesizedTree) {
            expression=expression.getParentPath();
        }
        return expression;
    }

    private Target lambdaTarget(TreePath lambda) {
        TreePath enclosing=outsideParentheses(lambda).getParentPath();
        String call=enclosing!=null && (enclosing.getLeaf() instanceof MethodInvocationTree || enclosing.getLeaf() instanceof NewClassTree)
                && trees.getElement(enclosing) instanceof ExecutableElement selected ? SignatureInspector.key(selected) : "";
        return new Target(resultOfLambda(lambda),"lambda",call);
    }

    private Target argumentTarget(TreePath call, List<? extends ExpressionTree> arguments, Tree argument, String context) {
        int index=arguments.indexOf(argument);
        if (index<0 || !(trees.getElement(call) instanceof ExecutableElement selected)) return null;
        TypeMirror signature=null;
        if (call.getLeaf() instanceof MethodInvocationTree invocation) {
            signature=trees.getTypeMirror(new TreePath(call,invocation.getMethodSelect()));
        } else if (call.getLeaf() instanceof NewClassTree creation &&
                trees.getTypeMirror(new TreePath(call,creation.getIdentifier())) instanceof DeclaredType constructed) {
            signature=types.asMemberOf(constructed,selected);
        }
        if (!(signature instanceof ExecutableType attributed)) return null;
        var parameters=attributed.getParameterTypes();
        int last=parameters.size()-1;
        String name=SignatureInspector.key(selected);
        if (selected.isVarArgs() && last>=0 && index>=last && parameters.get(last) instanceof ArrayType array) {
            TypeMirror component=array.getComponentType();
            if (arguments.size()==parameters.size()) return new Target(List.of(array,component),context,name);
            return new Target(component,context,name);
        }
        return index<parameters.size() ? new Target(parameters.get(index),context,name) : null;
    }

    private Target target(TreePath expression) {
        return target(expression,0);
    }

    private Target target(TreePath expression,int depth) {
        if (depth>=32) return null;
        expression=outsideParentheses(expression);
        TreePath parent=expression.getParentPath();
        if (parent==null) return null;
        Tree value=expression.getLeaf();
        Tree owner=parent.getLeaf();
        if (owner instanceof ConditionalExpressionTree conditional) {
            var surrounding=target(parent,depth+1);
            if (conditional.getCondition()==value) return booleanTarget(surrounding);
            return nestedTarget(surrounding,"conditional-branch");
        }
        if (owner instanceof CaseTree rule && rule.getCaseKind()==CaseTree.CaseKind.RULE && rule.getBody()==value &&
                parent.getParentPath().getLeaf() instanceof SwitchExpressionTree) {
            return nestedTarget(target(parent.getParentPath(),depth+1),"switch-result");
        }
        if (owner instanceof YieldTree yielded && yielded.getValue()==value) {
            for (TreePath path=parent.getParentPath();path!=null;path=path.getParentPath()) {
                if (path.getLeaf() instanceof SwitchExpressionTree) {
                    return nestedTarget(target(path,depth+1),"switch-result");
                }
                if (path.getLeaf() instanceof LambdaExpressionTree || path.getLeaf() instanceof MethodTree ||
                    path.getLeaf() instanceof ClassTree) break;
            }
        }
        if (owner.getKind()==Tree.Kind.CONDITIONAL_AND || owner.getKind()==Tree.Kind.CONDITIONAL_OR ||
            owner.getKind()==Tree.Kind.LOGICAL_COMPLEMENT) return booleanTarget(target(parent,depth+1));
        if (owner instanceof IfTree condition && condition.getCondition()==value ||
            owner instanceof WhileLoopTree loop && loop.getCondition()==value ||
            owner instanceof DoWhileLoopTree repeat && repeat.getCondition()==value ||
            owner instanceof ForLoopTree iteration && iteration.getCondition()==value) return booleanTarget(null);
        if (parent.getLeaf() instanceof VariableTree variableTree && variableTree.getInitializer()==expression.getLeaf() &&
                trees.getElement(parent) instanceof VariableElement variable &&
            (variable.getKind()==ElementKind.LOCAL_VARIABLE || variable.getKind()==ElementKind.FIELD)) {
            return new Target(variable.asType(),"initializer","");
        }
        if (parent.getLeaf() instanceof AssignmentTree assignment && assignment.getExpression()==expression.getLeaf()) {
            return new Target(trees.getTypeMirror(new TreePath(parent,assignment.getVariable())),"assignment","");
        }
        if (parent.getLeaf() instanceof MethodInvocationTree call) {
            return argumentTarget(parent,call.getArguments(),expression.getLeaf(),"argument");
        }
        if (parent.getLeaf() instanceof NewClassTree creation) {
            return argumentTarget(parent,creation.getArguments(),expression.getLeaf(),"constructor-argument");
        }
        if (parent.getLeaf() instanceof NewArrayTree array && array.getInitializers()!=null &&
                array.getInitializers().contains(expression.getLeaf()) && trees.getTypeMirror(parent) instanceof ArrayType arrayType) {
            return new Target(arrayType.getComponentType(),"array-element","");
        }
        if (parent.getLeaf() instanceof ReturnTree) {
            for (TreePath current=parent;current!=null;current=current.getParentPath()) {
                if (current.getLeaf() instanceof LambdaExpressionTree) return lambdaTarget(current);
                if (current.getLeaf() instanceof MethodTree && trees.getElement(current) instanceof ExecutableElement method) {
                    return new Target(method.getReturnType(),"return","");
                }
            }
        }
        if (parent.getLeaf() instanceof LambdaExpressionTree lambda && lambda.getBodyKind()==LambdaExpressionTree.BodyKind.EXPRESSION) {
            return lambdaTarget(parent);
        }
        return null;
    }

    private static Target nestedTarget(Target surrounding,String context) {
        return surrounding==null ? null : new Target(surrounding.types(),context,surrounding.call());
    }

    private Target booleanTarget(Target surrounding) {
        return new Target(types.getPrimitiveType(TypeKind.BOOLEAN),"boolean-condition",surrounding==null?"":surrounding.call());
    }

    private boolean meaningful(TypeMirror target) {
        return target.getKind().isPrimitive() || (target.getKind()==TypeKind.DECLARED || target.getKind()==TypeKind.ARRAY ||
                target.getKind()==TypeKind.TYPEVAR) &&
                !types.isSameType(target,elements.getTypeElement("java.lang.Object").asType());
    }

    private void indexBindings() {
        new TreePathScanner<Void,Void>() {
            private void written(ExpressionTree expression) {
                Element element=trees.getElement(new TreePath(getCurrentPath(),expression));
                if (element instanceof VariableElement) writes.add(element);
            }
            @Override public Void visitVariable(VariableTree node, Void p) {
                declarations.computeIfAbsent(node.getName().toString(),name->new ArrayList<>()).add(getCurrentPath());
                return super.visitVariable(node,p);
            }
            @Override public Void visitAssignment(AssignmentTree node, Void p) {
                written(node.getVariable());
                return super.visitAssignment(node,p);
            }
            @Override public Void visitCompoundAssignment(CompoundAssignmentTree node, Void p) {
                written(node.getVariable());
                return super.visitCompoundAssignment(node,p);
            }
            @Override public Void visitUnary(UnaryTree node, Void p) {
                switch (node.getKind()) {
                    case PREFIX_INCREMENT, PREFIX_DECREMENT, POSTFIX_INCREMENT, POSTFIX_DECREMENT -> written(node.getExpression());
                    default -> { }
                }
                return super.visitUnary(node,p);
            }
        }.scan(unit,null);
    }

    private boolean visibleDeclaration(TreePath declaration, TreePath site, int offset) {
        if (declaration==null || declaration.getCompilationUnit()!=unit || !(declaration.getLeaf() instanceof VariableTree tree)) return false;
        long start=positions.getStartPosition(unit,tree);
        if (start<0 || start>=offset) return false;
        if (!(trees.getElement(declaration) instanceof VariableElement original) || !local(original)) return false;
        if (original.getKind()==ElementKind.LOCAL_VARIABLE && (tree.getInitializer()==null ||
                positions.getEndPosition(unit,tree.getInitializer())<0 || positions.getEndPosition(unit,tree.getInitializer())>offset)) return false;
        Tree scope=declaration.getParentPath().getLeaf();
        boolean captured=false;
        for (TreePath current=site;current!=null;current=current.getParentPath()) {
            if (current.getLeaf()==scope) return !captured || !writes.contains(original);
            if (current.getLeaf() instanceof LambdaExpressionTree || current.getLeaf() instanceof ClassTree) captured=true;
        }
        return false;
    }

    private TreePath declaration(VariableElement variable, TreePath site, int offset) {
        TreePath direct=trees.getPath(variable);
        if (direct!=null) return visibleDeclaration(direct,site,offset)?direct:null;
        // getScope can reattribute a block and return fresh symbols for its locals.
        var found=declarations.getOrDefault(variable.getSimpleName().toString(),List.of()).stream()
            .filter(path->visibleDeclaration(path,site,offset) && trees.getElement(path) instanceof VariableElement original &&
                original.getKind()==variable.getKind() && types.isSameType(original.asType(),variable.asType())).toList();
        return found.size()==1?found.getFirst():null;
    }

    private static boolean raw(TypeMirror from) {
        if (from instanceof ArrayType array) return raw(array.getComponentType());
        return from instanceof DeclaredType declared && declared.getTypeArguments().isEmpty() &&
                declared.asElement() instanceof TypeElement type && !type.getTypeParameters().isEmpty();
    }

    private boolean compatibleValue(TypeMirror from,Target target) {
        return from!=null && from.getKind()!=TypeKind.VOID && !raw(from) &&
            target.types().stream().anyMatch(expected -> types.isAssignable(from,expected));
    }

    private boolean compatible(VariableElement variable, Target target) {
        return compatibleValue(variable.asType(),target);
    }

    private Map<String,Object> variable(VariableElement variable, TreePath declaration) {
        return object("name",variable.getSimpleName().toString(),"type",variable.asType().toString(),
                "kind",variable.getKind().name(),"declarationStart",positions.getStartPosition(unit,declaration.getLeaf()));
    }

    private boolean local(VariableElement variable) {
        return variable.getKind()==ElementKind.LOCAL_VARIABLE || variable.getKind()==ElementKind.PARAMETER ||
               variable.getKind()==ElementKind.EXCEPTION_PARAMETER;
    }

    private List<Visible> visibleLocals(TreePath site, int offset) {
        var result=new ArrayList<Visible>();
        var names=new HashSet<String>();
        for (Scope scope=trees.getScope(site);scope!=null;scope=scope.getEnclosingScope()) {
            for (Element element:scope.getLocalElements()) {
                if (!(element instanceof VariableElement variable) || !local(variable) || !names.add(variable.getSimpleName().toString())) continue;
                TreePath declaration=declaration(variable,site,offset);
                if (declaration==null) continue;
                result.add(new Visible(variable,declaration));
            }
        }
        return result;
    }

    private List<Map<String,Object>> candidates(TreePath site, int offset, Target match) {
        var result=new ArrayList<Map<String,Object>>();
        for (var binding:visibleLocals(site,offset)) {
            if (!compatible(binding.variable,match)) continue;
            result.add(variable(binding.variable,binding.declaration));
            if (result.size()>160) throw new IllegalArgumentException("Too many type-compatible bindings in this Java expression.");
        }
        result.sort(Comparator.comparing(item -> item.get("name").toString()));
        return result;
    }

    private List<Map<String,Object>> instanceCandidates(TreePath site,Target target) {
        var scope=trees.getScope(site);
        var owner=scope.getEnclosingClass();
        if (owner==null || !(owner.asType() instanceof DeclaredType receiver)) return List.of();
        Element enclosing=null;
        for (TreePath path=site;path!=null && !(path.getLeaf() instanceof ClassTree);path=path.getParentPath()) {
            if (path.getLeaf() instanceof BlockTree block && block.isStatic()) return List.of();
            if (path.getLeaf() instanceof MethodTree || path.getLeaf() instanceof VariableTree) {
                var declaration=trees.getElement(path);
                if (declaration instanceof ExecutableElement ||
                    declaration instanceof VariableElement variable && variable.getKind().isField()) {
                    if (declaration.getModifiers().contains(Modifier.STATIC)) return List.of();
                    enclosing=declaration;
                    break;
                }
            }
        }

        var shadowed=new HashSet<String>();
        for (Scope layer=scope;layer!=null && owner.equals(layer.getEnclosingClass());layer=layer.getEnclosingScope()) {
            for (Element element:layer.getLocalElements()) {
                if (element instanceof VariableElement variable && !variable.getKind().isField()) {
                    shadowed.add(variable.getSimpleName().toString());
                }
            }
        }
        var candidates=new ArrayList<Map<String,Object>>();
        for (Element member:elements.getAllMembers(owner)) {
            if (member.equals(enclosing) || member.getModifiers().contains(Modifier.STATIC) ||
                !(member.getEnclosingElement() instanceof TypeElement declaring) || declaring.getQualifiedName().isEmpty() ||
                !trees.isAccessible(scope,member,receiver)) continue;
            String kind,name=member.getSimpleName().toString(),fqn=declaring.getQualifiedName().toString(),binding;
            TypeMirror result;
            if (member instanceof VariableElement field && field.getKind()==ElementKind.FIELD) {
                kind="field";
                result=types.asMemberOf(receiver,field);
                binding=fqn+"#"+name;
            } else if (member instanceof ExecutableElement method && method.getKind()==ElementKind.METHOD &&
                !method.isVarArgs() && method.getParameters().isEmpty() && method.getTypeParameters().isEmpty() &&
                types.asMemberOf(receiver,method) instanceof ExecutableType signature) {
                kind="method";
                result=signature.getReturnType();
                binding=SignatureInspector.key(method);
            } else continue;
            if (!compatibleValue(result,target)) continue;
            candidates.add(object("name",name,"kind",kind,"owner",fqn,"declaredBinding",binding,
                "qualify",kind.equals("field") && shadowed.contains(name)));
            if (candidates.size()>=160) break;
        }
        return candidates;
    }

    private List<Map<String,Object>> collectionCandidates(TreePath site,int offset,Target target) {
        var conversions=new ExpectedCollectionConversions(types);
        var result=new ArrayList<Map<String,Object>>();
        for (var local:visibleLocals(site,offset)) {
            if (raw(local.variable.asType())) continue;
            var model=variable(local.variable,local.declaration);
            result.addAll(conversions.proposals(local.variable.asType(),model,target.types()));
            if (result.size()>=160) break;
        }
        return result.stream().limit(160).toList();
    }

    private List<Map<String,Object>> conversionReads(TreePath site,int offset) {
        var reads=new ArrayList<Map<String,Object>>();
        new TreePathScanner<Void,Void>() {
            @Override public Void visitIdentifier(IdentifierTree node, Void p) {
                if (trees.getElement(getCurrentPath()) instanceof VariableElement binding && local(binding)) {
                    TreePath declared=declaration(binding,site,offset);
                    if (declared!=null) reads.add(variable(binding,declared));
                }
                return super.visitIdentifier(node,p);
            }
        }.scan(site,null);
        return reads;
    }

    private List<String> staticArguments(ExecutableElement method,List<Visible> locals) {
        var parameters=method.getParameters();
        if (parameters.isEmpty()) return List.of();
        if (parameters.size()>3 || method.isVarArgs() || !method.getTypeParameters().isEmpty()) return null;
        var names=new ArrayList<String>();
        for (var parameter:parameters) {
            var formal=parameter.asType();
            if (raw(formal)) return null;
            var available=locals.stream().map(Visible::variable)
                .filter(variable->!raw(variable.asType()) && types.isAssignable(variable.asType(),formal)).toList();
            var exact=available.stream().filter(variable->types.isSameType(variable.asType(),formal)).toList();
            var best=exact.isEmpty()?available:exact;
            if (best.size()!=1) return null;
            names.add(best.getFirst().getSimpleName().toString());
        }
        return names;
    }

    private List<Map<String,Object>> staticCandidates(TreePath site,int offset,Target target) {
        var scope=trees.getScope(site);
        var locals=visibleLocals(site,offset);
        var owners=new LinkedHashSet<TypeElement>();
        for (var type:target.types()) {
            if (type instanceof DeclaredType declared && declared.asElement() instanceof TypeElement owner) owners.add(owner);
        }
        for (Scope layer=scope;layer!=null;layer=layer.getEnclosingScope()) {
            if (layer.getEnclosingClass()!=null) owners.add(layer.getEnclosingClass());
        }
        for (ImportTree imported:unit.getImports()) {
            String name=imported.getQualifiedIdentifier().toString();
            if (imported.isStatic()) name=name.substring(0,name.lastIndexOf('.'));
            else if (name.endsWith(".*")) continue;
            var owner=elements.getTypeElement(name);
            if (owner!=null) owners.add(owner);
            if (owners.size()>=36) break;
        }
        var visible=new ArrayList<Map<String,Object>>();
        var keys=new HashSet<String>();
        for (var owner:owners) {
            if (!trees.isAccessible(scope,owner) || !(owner.asType() instanceof DeclaredType receiver)) continue;
            for (var member:owner.getEnclosedElements()) {
                if (!member.getModifiers().contains(Modifier.STATIC) ||
                    !trees.isAccessible(scope,member,receiver)) continue;
                String kind;
                TypeMirror result;
                List<String> arguments=List.of();
                String binding=null;
                if (member instanceof VariableElement variable && member.getKind().isField() &&
                    member.getModifiers().contains(Modifier.FINAL)) {
                    kind="field";
                    result=variable.asType();
                } else if (member instanceof ExecutableElement executable && member.getKind()==ElementKind.METHOD) {
                    kind="method";
                    result=executable.getReturnType();
                    arguments=staticArguments(executable,locals);
                    if (arguments==null) continue;
                    binding=SignatureInspector.key(executable);
                } else continue;
                if (result.getKind()==TypeKind.VOID || raw(result) ||
                    target.types().stream().noneMatch(expected->types.isAssignable(result,expected) ||
                        types.isAssignable(types.erasure(result),types.erasure(expected)))) continue;
                String fqn=owner.getQualifiedName().toString(), name=member.getSimpleName().toString();
                if (fqn.isEmpty() || !keys.add(binding==null?kind+":"+fqn+"#"+name:binding)) continue;
                visible.add(object("name",name,"kind",kind,"owner",fqn,"arguments",arguments,"declaredBinding",binding));
                if (visible.size()>=160) return visible;
            }
        }
        return visible;
    }

    Map<String,Object> inspect(int start, int end, String stage) {
        boolean staticPlan=stage.equals("static-plan"),plan=stage.equals("plan")||staticPlan;
        boolean conversion=stage.equals("collection-verify"),derived=stage.equals("derived")||conversion;
        var exact=new ArrayList<TreePath>();
        new TreePathScanner<Void,Void>() {
            private void record(Tree tree) {
                if (positions.getStartPosition(unit,tree)==start && positions.getEndPosition(unit,tree)==end) exact.add(getCurrentPath());
            }
            @Override public Void visitLiteral(LiteralTree tree, Void p) {
                if (plan && (tree.getKind()==Tree.Kind.NULL_LITERAL || tree.getKind()==Tree.Kind.INT_LITERAL ||
                        tree.getKind()==Tree.Kind.BOOLEAN_LITERAL || tree.getKind()==Tree.Kind.CHAR_LITERAL)) record(tree);
                return super.visitLiteral(tree,p);
            }
            @Override public Void visitTypeCast(TypeCastTree tree, Void p) {
                if (plan) record(tree);
                return super.visitTypeCast(tree,p);
            }
            @Override public Void visitIdentifier(IdentifierTree tree, Void p) {
                if (!plan && !conversion) record(tree);
                return super.visitIdentifier(tree,p);
            }
            @Override public Void visitNewClass(NewClassTree tree,Void p) {
                if (derived && tree.getClassBody()==null) record(tree);
                return super.visitNewClass(tree,p);
            }
            @Override public Void visitMethodInvocation(MethodInvocationTree tree,Void p) {
                if (derived && (tree.getMethodSelect() instanceof MemberSelectTree ||
                    !conversion && tree.getMethodSelect() instanceof IdentifierTree)) record(tree);
                return super.visitMethodInvocation(tree,p);
            }
            @Override public Void visitMemberSelect(MemberSelectTree tree,Void p) {
                if (derived) record(tree);
                return super.visitMemberSelect(tree,p);
            }
        }.scan(unit,null);
        if (exact.size()!=1) return error("Place the cursor on a standalone unfinished Java value.");
        TreePath site=exact.getFirst();
        Target target=target(site);
        if (target!=null) target=new Target(target.types().stream().filter(this::meaningful).toList(),target.context(),target.call());
        if (target==null || target.types().isEmpty()) return error("No concrete Java value type was identified at this expression.");
        var report=object("expectedType",target.displayName(),"context",target.context(),"call",target.call());
        if (derived) {
            var selected=derivedValue(site,target);
            if (selected==null) return error("The completed Java expression is not a type-compatible constructor or member.");
            if (conversion) {
                indexBindings();
                selected.put("reads",conversionReads(site,start));
            }
            report.put("selected",selected);
            return report;
        }
        indexBindings();
        if (staticPlan) {
            report.put("staticCandidates",staticCandidates(site,start,target));
            report.put("collectionCandidates",collectionCandidates(site,start,target));
            return report;
        }
        if (plan) {
            report.put("candidates",candidates(site,start,target));
            report.put("instanceCandidates",instanceCandidates(site,target));
        } else {
            if (!(trees.getElement(site) instanceof VariableElement binding) || !compatible(binding,target)) {
                return error("The completed Java value does not bind to the selected visible declaration.");
            }
            TreePath declaration=declaration(binding,site,start);
            if (declaration==null) return error("The completed Java value does not bind to the selected visible declaration.");
            report.put("selected",variable(binding,declaration));
        }
        return report;
    }

    private Map<String,Object> derivedValue(TreePath site,Target target) {
        var value=trees.getTypeMirror(site);
        if (!compatibleValue(value,target)) return null;
        var element=trees.getElement(site);
        if (element==null || !(element.getEnclosingElement() instanceof TypeElement owner) || owner.getQualifiedName().isEmpty()) return null;
        if (element instanceof ExecutableElement exec) {
            boolean constructor=site.getLeaf() instanceof NewClassTree && exec.getKind()==ElementKind.CONSTRUCTOR;
            if (!constructor && !(site.getLeaf() instanceof MethodInvocationTree call && exec.getKind()==ElementKind.METHOD &&
                (call.getMethodSelect() instanceof MemberSelectTree || !exec.getModifiers().contains(Modifier.STATIC)))) return null;
            return object("kind",constructor?"constructor":"method","owner",owner.getQualifiedName().toString(),
                "name",constructor?owner.getSimpleName().toString():exec.getSimpleName().toString(),
                "binding",SignatureInspector.key(exec),"type",value.toString());
        }
        if (element instanceof VariableElement field && field.getKind().isField() &&
            (site.getLeaf() instanceof MemberSelectTree || site.getLeaf() instanceof IdentifierTree &&
                !field.getModifiers().contains(Modifier.STATIC))) {
            return object("kind","field","owner",owner.getQualifiedName().toString(),"name",field.getSimpleName().toString(),
                "binding",owner.getQualifiedName()+"#"+field.getSimpleName(),"type",value.toString());
        }
        return null;
    }
}
