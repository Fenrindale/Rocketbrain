package rocketbrain.signature;

import java.util.ArrayList;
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
import javax.lang.model.type.TypeKind;
import javax.lang.model.type.TypeMirror;
import javax.lang.model.util.Types;
import com.sun.source.tree.*;
import com.sun.source.util.JavacTask;
import com.sun.source.util.SourcePositions;
import com.sun.source.util.TreePath;
import com.sun.source.util.TreePathScanner;
import com.sun.source.util.Trees;

import static rocketbrain.signature.SignatureInspector.object;

/** Attributes one call and checks the argument/parameter bindings of its reviewed replacement. */
final class InlineMethodInspector {
    private static final Set<Modifier> MODIFIERS = Set.of(Modifier.PRIVATE,Modifier.PROTECTED,Modifier.PUBLIC,Modifier.STATIC,Modifier.FINAL);
    private final Trees trees;
    private final Types types;
    private final SourcePositions positions;
    private final CompilationUnitTree unit;
    private final String source;

    InlineMethodInspector(JavacTask task, CompilationUnitTree unit, String source) {
        this.trees = Trees.instance(task);
        this.types = task.getTypes();
        this.positions = trees.getSourcePositions();
        this.unit = unit;
        this.source = source;
    }

    private int start(Tree tree) { return (int)positions.getStartPosition(unit,tree); }
    private int end(Tree tree) { return (int)positions.getEndPosition(unit,tree); }
    private Map<String,Object> range(Tree tree) { return object("start",start(tree),"end",end(tree)); }
    private Map<String,Object> error(String message) { return object("error",message); }

    static String supportedType(TypeMirror type) {
        if (type == null || !type.getAnnotationMirrors().isEmpty()) return null;
        if (type.getKind().isPrimitive()) return type.toString();
        if (type instanceof ArrayType array) {
            String item=supportedType(array.getComponentType());
            return item==null ? null : item+"[]";
        }
        if (type instanceof DeclaredType declared && declared.getTypeArguments().isEmpty() &&
            declared.asElement() instanceof TypeElement owner && !owner.getQualifiedName().isEmpty() &&
            owner.getTypeParameters().isEmpty() && (declared.getEnclosingType().getKind()==TypeKind.NONE ||
                supportedType(declared.getEnclosingType())!=null)) return owner.getQualifiedName().toString();
        return null;
    }

    private TreePath placement(TreePath expression) {
        TreePath statement = expression.getParentPath();
        while (statement != null && statement.getLeaf() instanceof ParenthesizedTree) statement = statement.getParentPath();
        if (statement == null || statement.getParentPath() == null || !(statement.getParentPath().getLeaf() instanceof BlockTree)) return null;
        Tree leaf = statement.getLeaf();
        if (leaf instanceof ReturnTree) return statement;
        if (leaf instanceof VariableTree variable && trees.getElement(statement) instanceof VariableElement local &&
                local.getKind() == ElementKind.LOCAL_VARIABLE && variable.getInitializer() != null) {
            int from=start(variable), to=end(variable);
            if (from<0 || to<=from || source.charAt(to-1)!=';') return null;
            var siblings=((BlockTree)statement.getParentPath().getLeaf()).getStatements();
            for (StatementTree sibling:siblings) {
                if (sibling!=variable && sibling instanceof VariableTree && start(sibling)<to && end(sibling)>from) return null;
            }
            return statement;
        }
        return null;
    }

    private ExecutableElement caller(TreePath path) {
        for (TreePath current=path;current!=null;current=current.getParentPath()) {
            if (current.getLeaf() instanceof LambdaExpressionTree) return null;
            if (current.getLeaf() instanceof MethodTree && trees.getElement(current) instanceof ExecutableElement method) return method;
        }
        return null;
    }

    private String siteType(TreePath statement, ExecutableElement caller) {
        if (statement.getLeaf() instanceof VariableTree) return trees.getElement(statement).asType().toString();
        return caller.getReturnType().toString();
    }

    private boolean supportsExpressionNode(Tree tree) {
        return switch (tree.getKind()) {
            case IDENTIFIER, MEMBER_SELECT, PARENTHESIZED, CONDITIONAL_EXPRESSION, TYPE_CAST, PRIMITIVE_TYPE,
                 INT_LITERAL, LONG_LITERAL, FLOAT_LITERAL, DOUBLE_LITERAL, BOOLEAN_LITERAL, CHAR_LITERAL,
                 STRING_LITERAL, NULL_LITERAL, PLUS, MINUS, MULTIPLY, DIVIDE, REMAINDER, LEFT_SHIFT,
                 RIGHT_SHIFT, UNSIGNED_RIGHT_SHIFT, LESS_THAN, LESS_THAN_EQUAL, GREATER_THAN,
                 GREATER_THAN_EQUAL, EQUAL_TO, NOT_EQUAL_TO, AND, OR, XOR, CONDITIONAL_AND,
                 CONDITIONAL_OR, UNARY_PLUS, UNARY_MINUS, BITWISE_COMPLEMENT, LOGICAL_COMPLEMENT -> true;
            default -> false;
        };
    }

    private boolean directField(VariableElement field, TypeElement owner) {
        return owner != null && field.getKind() == ElementKind.FIELD && owner.equals(field.getEnclosingElement()) &&
                !field.getModifiers().contains(Modifier.STATIC) && field.getConstantValue() == null && supportedType(field.asType()) != null;
    }

    private List<Map<String,Object>> bodyReferences(TreePath expression, List<? extends VariableElement> formals,
            TypeElement owner, VariableElement receiverLocal, boolean original,String bodySource) {
        var bodyUnit=expression.getCompilationUnit();
        if (!supportsExpressionNode(expression.getLeaf())) return null;
        var references = new ArrayList<Map<String,Object>>();
        boolean[] valid = {true};
        new TreePathScanner<Void,Void>() {
            @Override public Void scan(Tree tree, Void unused) {
                if (tree == null || !valid[0]) return null;
                if (!supportsExpressionNode(tree)) { valid[0]=false; return null; }
                return super.scan(tree,unused);
            }

            private int from(Tree tree) { return (int)positions.getStartPosition(bodyUnit,tree); }
            private int to(Tree tree) { return (int)positions.getEndPosition(bodyUnit,tree); }

            @Override public Void visitIdentifier(IdentifierTree tree, Void unused) {
                Element binding = trees.getElement(getCurrentPath());
                int ordinal = binding == null ? -1 : formals.indexOf(binding);
                int from=from(tree), to=to(tree);
                if (from<0 || to<=from || to>bodySource.length() || !bodySource.substring(from,to).contentEquals(tree.getName())) {
                    valid[0]=false;
                    return null;
                }
                if (ordinal>=0) references.add(object("index",ordinal,"start",from,"end",to));
                else if (original && binding instanceof VariableElement field && directField(field,owner)) recordField(tree,field);
                else valid[0]=false;
                return null;
            }

            private void recordField(Tree tree, VariableElement field) {
                int from=from(tree), to=to(tree);
                if (from<0 || to<=from || to>bodySource.length()) { valid[0]=false; return; }
                references.add(object("field",binding(field),"name",field.getSimpleName().toString(),"start",from,"end",to));
            }

            @Override public Void visitMemberSelect(MemberSelectTree tree, Void unused) {
                if (!(trees.getElement(getCurrentPath()) instanceof VariableElement field) || !directField(field,owner) ||
                    !(tree.getExpression() instanceof IdentifierTree qualifier)) { valid[0]=false; return null; }
                boolean expected = receiverLocal == null ? qualifier.getName().contentEquals("this") :
                    receiverLocal.equals(trees.getElement(new TreePath(getCurrentPath(),qualifier)));
                if (!expected) { valid[0]=false; return null; }
                recordField(tree,field);
                return null;
            }

            @Override public Void visitTypeCast(TypeCastTree tree, Void unused) {
                if (!(tree.getType() instanceof PrimitiveTypeTree)) { valid[0]=false; return null; }
                return super.visitTypeCast(tree,unused);
            }
        }.scan(expression,null);
        return valid[0] ? references : null;
    }

    private String binding(Element element) {
        if (element == null) return "";
        var parts = new ArrayList<String>();
        for (Element current=element; current!=null; current=current.getEnclosingElement()) {
            if (current instanceof TypeElement type) {
                parts.add(type.getQualifiedName().toString());
                break;
            }
            parts.add(current.getKind()+":"+current.toString()+":"+current.asType().toString());
        }
        return String.join("|",parts);
    }

    Map<String,Object> argument(TreePath expression) {
        var references=new ArrayList<String>();
        new TreePathScanner<Void,Void>() {
            private void record() { references.add(binding(trees.getElement(getCurrentPath()))); }
            @Override public Void visitIdentifier(IdentifierTree tree,Void unused) { record(); return super.visitIdentifier(tree,unused); }
            @Override public Void visitMemberSelect(MemberSelectTree tree,Void unused) { record(); return super.visitMemberSelect(tree,unused); }
            @Override public Void visitNewClass(NewClassTree tree,Void unused) { record(); return super.visitNewClass(tree,unused); }
            @Override public Void visitMemberReference(MemberReferenceTree tree,Void unused) { record(); return super.visitMemberReference(tree,unused); }
        }.scan(expression,null);
        return object("type",trees.getTypeMirror(expression).toString(),"bindings",references,
                "text",source.substring(start(expression.getLeaf()),end(expression.getLeaf())));
    }

    private Set<String> usedNames() {
        var names = new LinkedHashSet<String>();
        new TreePathScanner<Void,Void>() {
            @Override public Void visitVariable(VariableTree tree,Void unused) {
                names.add(tree.getName().toString()); return super.visitVariable(tree,unused);
            }
            @Override public Void visitIdentifier(IdentifierTree tree,Void unused) {
                names.add(tree.getName().toString()); return super.visitIdentifier(tree,unused);
            }
        }.scan(unit,null);
        return names;
    }

    private boolean newReceiver(TreePath receiver, TypeElement owner) {
        return owner.getTypeParameters().isEmpty() && receiver.getLeaf() instanceof NewClassTree created &&
                created.getClassBody() == null && created.getEnclosingExpression() == null &&
                types.isSameType(trees.getTypeMirror(receiver),owner.asType());
    }

    private boolean exactReceiver(TreePath receiver,TypeElement owner) {
        return owner.getTypeParameters().isEmpty() && types.isSameType(trees.getTypeMirror(receiver),owner.asType()) &&
            !(receiver.getLeaf() instanceof IdentifierTree name && name.getName().contentEquals("super"));
    }

    private static boolean exactDispatch(ExecutableElement target,TypeElement owner) {
        var flags=target.getModifiers();
        return flags.contains(Modifier.PRIVATE) || flags.contains(Modifier.STATIC) || flags.contains(Modifier.FINAL) ||
            owner.getModifiers().contains(Modifier.FINAL);
    }

    private Map<String,Object> receiver(TreePath invocation, MethodInvocationTree call, ExecutableElement target, TypeElement owner) {
        Tree select=call.getMethodSelect();
        if (target.getModifiers().contains(Modifier.STATIC)) {
            return select instanceof IdentifierTree ? object("kind","static") : null;
        }
        if (select instanceof IdentifierTree) return object("kind","this");
        if (!(select instanceof MemberSelectTree member)) return null;
        TreePath expression=new TreePath(new TreePath(invocation,member),member.getExpression());
        if (expression.getLeaf() instanceof IdentifierTree identifier && identifier.getName().contentEquals("this")) return object("kind","this");
        if (!exactReceiver(expression,owner)) return null;
        return object("kind",newReceiver(expression,owner)?"new":"evaluated","type",owner.getQualifiedName().toString(),
            "range",range(expression.getLeaf()),"expression",argument(expression));
    }

    private Map<String,Object> declaration(int from,int to) {
        var declarations=new ArrayList<Map<String,Object>>();
        new TreePathScanner<Void,Void>() {
            @Override public Void visitMethod(MethodTree method,Void unused) {
                if (method.getBody()!=null && trees.getElement(getCurrentPath()) instanceof ExecutableElement target &&
                    target.getKind()==ElementKind.METHOD && target.getEnclosingElement() instanceof TypeElement owner &&
                    !owner.getQualifiedName().isEmpty()) {
                    String name=target.getSimpleName().toString();
                    int start=SignatureInspector.methodNameStart(source,positions,unit,method,name),end=start+name.length();
                    if (start>=0 && (from==to ? start<=from && from<=end : from==start && to==end)) {
                        declarations.add(object("key",SignatureInspector.key(target),"name",name,"start",start,"end",end));
                    }
                }
                return super.visitMethod(method,unused);
            }
        }.scan(unit,null);
        return declarations.size()==1 ? object("declaration",declarations.getFirst(),
            "error","Choose one direct caller to inline from the Java method declaration.") :
            error("Select one complete Java method call or put the cursor on its name.");
    }

    private Map<String,Object> plan(int from,int to) {
        var matches=new ArrayList<TreePath>();
        new TreePathScanner<Void,Void>() {
            @Override public Void visitMethodInvocation(MethodInvocationTree call,Void unused) {
                Tree select=call.getMethodSelect();
                int end=end(select), nameStart=select instanceof MemberSelectTree member ? end-member.getIdentifier().length() : start(select);
                boolean atName=from==to && nameStart<=from && from<end ||
                    (from==nameStart || from==start(select)) && to==end;
                if (atName || from==start(call) && to==end(call)) matches.add(getCurrentPath());
                return super.visitMethodInvocation(call,unused);
            }
        }.scan(unit,null);
        if (matches.isEmpty()) return declaration(from,to);
        if (matches.size()!=1) return error("Select one complete Java method call or put the cursor on its name.");
        TreePath selected=matches.get(0), statement=placement(selected);
        ExecutableElement caller=caller(selected);
        if (statement==null || caller==null) return error("Select the whole return expression or a local initializer in an ordinary Java method block.");
        MethodInvocationTree call=(MethodInvocationTree)selected.getLeaf();
        if (!call.getTypeArguments().isEmpty() ||
                !(trees.getElement(selected) instanceof ExecutableElement target) ||
                !(target.getEnclosingElement() instanceof TypeElement owner) || owner.getQualifiedName().length()==0 ||
                !MODIFIERS.containsAll(target.getModifiers()) || target.isVarArgs() || !target.getTypeParameters().isEmpty() ||
                !target.getThrownTypes().isEmpty() || !target.getAnnotationMirrors().isEmpty() || target.equals(caller)) {
            return error("Inline a non-recursive, unsynchronized method from the attributed Java project.");
        }
        boolean otherClass=!caller.getEnclosingElement().equals(owner);
        if (otherClass && target.getModifiers().contains(Modifier.STATIC)) {
            return error("A static call in another class can trigger class initialization.");
        }
        var receiver=receiver(selected,call,target,owner);
        if (otherClass && receiver!=null && receiver.get("kind").equals("this")) {
            return error("Choose an explicit receiver with a provable implementation.");
        }
        if (receiver==null) return error("Use an unqualified static call or an instance receiver with the exact same class as its method declaration.");
        if (!exactDispatch(target,owner) && !receiver.get("kind").equals("new")) {
            return error("The selected call may dispatch to an override at runtime.");
        }
        TreePath declaration=trees.getPath(target);
        if (declaration==null || !(declaration.getLeaf() instanceof MethodTree method) ||
                method.getBody()==null || method.getBody().getStatements().size()!=1 ||
                !(method.getBody().getStatements().get(0) instanceof ReturnTree returned) || returned.getExpression()==null) {
            return error("The selected method must have one return expression in an available Java source file.");
        }
        var formals=target.getParameters();
        String resultType=supportedType(target.getReturnType());
        if (resultType==null || formals.size()>16 || formals.size()!=call.getArguments().size()) {
            return error("Use a primitive or directly nameable reference return type and up to sixteen arguments.");
        }
        TreePath body=TreePath.getPath(declaration,returned.getExpression());
        var bodyUnit=declaration.getCompilationUnit();
        var sourceFile=bodyUnit.getSourceFile();
        String bodySource=source;
        if (bodyUnit!=unit) {
            try { bodySource=sourceFile.getCharContent(true).toString(); }
            catch (java.io.IOException error) { return error("The exact declaration source is unavailable."); }
        }
        int bodyStart=(int)positions.getStartPosition(bodyUnit,returned.getExpression());
        int bodyEnd=(int)positions.getEndPosition(bodyUnit,returned.getExpression());
        if (bodyStart<0 || bodyEnd<=bodyStart || bodyEnd>bodySource.length()) return error("The exact return expression is unavailable.");
        var references=bodyReferences(body,formals,receiver.get("kind").equals("static")?null:owner,null,true,bodySource);
        if (references==null) return error("Inline return expressions made from literals, parameters, direct nonconstant instance fields and supported Java operators.");
        var arguments=new ArrayList<Map<String,Object>>();
        for (int index=0;index<formals.size();index++) {
            VariableElement parameter=formals.get(index);
            String type=supportedType(parameter.asType());
            if (type==null || !parameter.getAnnotationMirrors().isEmpty()) return error("Use primitive or directly nameable reference parameters without annotations.");
            ExpressionTree expression=call.getArguments().get(index);
            arguments.add(object("type",type,"range",range(expression),"expression",argument(new TreePath(selected,expression))));
        }
        return object("method",target.getSimpleName().toString(),"methodKey",SignatureInspector.key(target),
                "owner",owner.getQualifiedName().toString(),"type",resultType,
                "siteType",siteType(statement,caller),"caller",binding(caller),"call",range(call),"statement",range(statement.getLeaf()),
                "body",object("start",bodyStart,"end",bodyEnd),"bodyUri",sourceFile.toUri().toString(),
                "arguments",arguments,"references",references,"usedNames",usedNames(),"receiver",receiver);
    }

    private boolean checkedReceiver(TreePath block,StatementTree guard,VariableElement receiver) {
        if (!(guard instanceof ExpressionStatementTree statement) ||
            !(statement.getExpression() instanceof MethodInvocationTree invocation) || invocation.getArguments().size()!=1 ||
            !(invocation.getArguments().getFirst() instanceof IdentifierTree argument)) return false;
        TreePath scope=new TreePath(new TreePath(block,statement),invocation);
        return trees.getElement(scope) instanceof ExecutableElement method &&
            method.getSimpleName().contentEquals("requireNonNull") &&
            method.getEnclosingElement() instanceof TypeElement owner && owner.getQualifiedName().contentEquals("java.util.Objects") &&
            receiver.equals(trees.getElement(new TreePath(scope,argument)));
    }

    private Map<String,Object> check(int from,int to,int count,String receiverKind) {
        var matches=new ArrayList<TreePath>();
        new TreePathScanner<Void,Void>() {
            @Override public Void visitTypeCast(TypeCastTree tree,Void unused) {
                if (from==start(tree) && to==end(tree)) matches.add(getCurrentPath());
                return super.visitTypeCast(tree,unused);
            }
        }.scan(unit,null);
        if (matches.size()!=1) return error("Javac could not verify the replacement's return conversion.");
        TreePath selected=matches.get(0), statement=placement(selected);
        ExecutableElement caller=caller(selected);
        if (statement==null || caller==null) return error("The replacement left the reviewed Java statement.");
        if (statement.getLeaf() instanceof VariableTree && trees.getElement(statement) instanceof VariableElement variable && variable.getConstantValue()!=null) {
            return error("This inline edit would change the original local into a compile-time constant.");
        }
        var siblings=((BlockTree)statement.getParentPath().getLeaf()).getStatements();
        int index=siblings.indexOf(statement.getLeaf());
        boolean nullable=receiverKind.equals("evaluated");
        int argumentsEnd=nullable?index-1:index;
        if (argumentsEnd<count) return error("The evaluated arguments are missing from the reviewed Java statement.");
        TypeElement owner=caller.getEnclosingElement() instanceof TypeElement type?type:null;
        VariableElement receiverLocal=null;
        Map<String,Object> receiver=object("kind",receiverKind);
        if (receiverKind.equals("new") || nullable) {
            int at=argumentsEnd-count-1;
            if (at<0 || !(siblings.get(at) instanceof VariableTree variable) || variable.getInitializer()==null) {
                return error("The receiver must be evaluated before the arguments.");
            }
            TreePath local=new TreePath(statement.getParentPath(),variable), initializer=new TreePath(local,variable.getInitializer());
            if (!(trees.getElement(local) instanceof VariableElement element) ||
                    !(types.asElement(element.asType()) instanceof TypeElement receiverType) ||
                    !(nullable?exactReceiver(initializer,receiverType):newReceiver(initializer,receiverType))) {
                return error("The receiver changed its Java type or binding.");
            }
            owner=receiverType;
            receiverLocal=element;
            if (nullable && !checkedReceiver(statement.getParentPath(),siblings.get(argumentsEnd),element)) {
                return error("The original receiver null check must occur after all arguments and before the replacement.");
            }
            receiver=object("kind",receiverKind,"name",element.getSimpleName().toString(),"type",owner.getQualifiedName().toString(),
                    "expression",argument(initializer));
        }
        var locals=new ArrayList<VariableElement>();
        var arguments=new ArrayList<Map<String,Object>>();
        for (int i=argumentsEnd-count;i<argumentsEnd;i++) {
            if (!(siblings.get(i) instanceof VariableTree variable) || variable.getInitializer()==null) return error("An argument is not evaluated immediately before the replacement.");
            TreePath local=new TreePath(statement.getParentPath(),variable);
            if (!(trees.getElement(local) instanceof VariableElement element) || element.getKind()!=ElementKind.LOCAL_VARIABLE ||
                    element.getModifiers().contains(Modifier.FINAL)) return error("The argument must retain an independent, nonconstant Java binding.");
            locals.add(element);
            arguments.add(object("name",element.getSimpleName().toString(),"type",supportedType(element.asType()),
                    "expression",argument(new TreePath(local,variable.getInitializer()))));
        }
        var expression=((TypeCastTree)selected.getLeaf()).getExpression();
        var references=bodyReferences(new TreePath(selected,expression),locals,receiverKind.equals("static")?null:owner,receiverLocal,false,source);
        if (references==null) return error("The replacement expression does not bind to its exact evaluated arguments.");
        return object("type",supportedType(trees.getTypeMirror(selected)),"siteType",siteType(statement,caller),"caller",binding(caller),
                "arguments",arguments,"references",references.stream().map(record->record.getOrDefault("index",record.get("field"))).toList(),"receiver",receiver);
    }

    Map<String,Object> inspect(int from,int to,int argumentCount,String receiverKind) {
        return argumentCount<0 ? plan(from,to) : check(from,to,argumentCount,receiverKind);
    }
}
