package rocketbrain.signature;

import com.sun.source.tree.*;
import com.sun.source.util.JavacTask;
import com.sun.source.util.SourcePositions;
import com.sun.source.util.TreePath;
import com.sun.source.util.TreePathScanner;
import com.sun.source.util.Trees;
import java.io.IOException;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import javax.lang.model.element.ElementKind;
import javax.lang.model.element.ExecutableElement;
import javax.lang.model.element.Modifier;
import javax.lang.model.element.NestingKind;
import javax.lang.model.element.TypeElement;
import javax.lang.model.type.DeclaredType;
import javax.lang.model.type.TypeKind;
import javax.lang.model.type.TypeMirror;

import static rocketbrain.signature.SignatureInspector.object;

/** Compresses one explicitly forwarded constructor call using exact Javac constructor bindings. */
final class InlineConstructorInspector {
    private final Trees trees;
    private final SourcePositions positions;
    private final CompilationUnitTree unit;
    private final String source;
    private final InlineMethodInspector evidence;

    InlineConstructorInspector(JavacTask task,CompilationUnitTree unit,String source) {
        trees=Trees.instance(task);
        positions=trees.getSourcePositions();
        this.unit=unit;
        this.source=source;
        evidence=new InlineMethodInspector(task,unit,source);
    }

    private int start(Tree tree) { return (int)positions.getStartPosition(unit,tree); }
    private int end(Tree tree) { return (int)positions.getEndPosition(unit,tree); }
    private static Map<String,Object> error(String message) { return object("error",message); }

    private TreePath selected(int from,int to,boolean verify) {
        var matches=new ArrayList<TreePath>();
        new TreePathScanner<Void,Void>() {
            @Override public Void visitNewClass(NewClassTree node,Void unused) {
                int begin=start(node),finish=end(node);
                if (from==begin && to==finish) matches.add(getCurrentPath());
                else if (!verify && node.getIdentifier()!=null) {
                    int nameEnd=end(node.getIdentifier());
                    var type=trees.getTypeMirror(new TreePath(getCurrentPath(),node.getIdentifier()));
                    if (type instanceof DeclaredType declared) {
                        int nameStart=nameEnd-declared.asElement().getSimpleName().length();
                        if (from==to && from>=nameStart && from<nameEnd || from==nameStart && to==nameEnd) {
                            matches.add(getCurrentPath());
                        }
                    }
                }
                return super.visitNewClass(node,unused);
            }
        }.scan(unit,null);
        return matches.size()==1?matches.getFirst():null;
    }

    private static boolean ordinary(ExecutableElement constructor) {
        return constructor.getKind()==ElementKind.CONSTRUCTOR && constructor.getTypeParameters().isEmpty() &&
            !constructor.isVarArgs() && constructor.getAnnotationMirrors().isEmpty() && constructor.getParameters().size()<=16;
    }

    private boolean literal(TreePath path,TypeMirror parameter) {
        Tree value=path.getLeaf();
        var type=trees.getTypeMirror(path);
        if (type==null) return false;
        if (value instanceof LiteralTree) {
            return type.getKind().isPrimitive() == parameter.getKind().isPrimitive() &&
                (type.getKind().isPrimitive() || type.getKind()==TypeKind.NULL || type.toString().equals("java.lang.String"));
        }
        return parameter.getKind().isPrimitive() && type.getKind().isPrimitive() && value instanceof UnaryTree unary &&
            (value.getKind()==Tree.Kind.UNARY_MINUS || value.getKind()==Tree.Kind.UNARY_PLUS) &&
            unary.getExpression() instanceof LiteralTree;
    }

    private Map<String,Object> plan(TreePath selection,NewClassTree creation,ExecutableElement chosen,TypeElement owner) throws IOException {
        TreePath declaration=trees.getPath(chosen);
        if (declaration==null || !(declaration.getLeaf() instanceof MethodTree method) || method.getBody()==null ||
            method.getBody().getStatements().size()!=1 ||
            !(method.getBody().getStatements().getFirst() instanceof ExpressionStatementTree statement) ||
            !(statement.getExpression() instanceof MethodInvocationTree call) || !call.getTypeArguments().isEmpty() ||
            !(call.getMethodSelect() instanceof IdentifierTree selector) || !selector.getName().contentEquals("this")) {
            return error("Choose a constructor which only delegates to another constructor with this(...).");
        }
        TreePath delegation=TreePath.getPath(declaration,call);
        if (!(trees.getElement(delegation) instanceof ExecutableElement target) || !ordinary(target) ||
            chosen.equals(target) || !owner.equals(target.getEnclosingElement()) ||
            target.getParameters().size()!=call.getArguments().size() || chosen.getParameters().size()!=creation.getArguments().size()) {
            return error("Javac did not resolve a distinct fixed-arity constructor in the same class.");
        }
        var sourceParameters=chosen.getParameters();
        var arguments=new ArrayList<Map<String,Object>>();
        for (int index=0;index<creation.getArguments().size();index++) {
            var actual=creation.getArguments().get(index);
            var type=InlineMethodInspector.supportedType(sourceParameters.get(index).asType());
            if (type==null || !sourceParameters.get(index).getAnnotationMirrors().isEmpty() ||
                actual instanceof LambdaExpressionTree || actual instanceof MemberReferenceTree) {
                return error("This constructor requires an argument whose original conversion cannot be reviewed.");
            }
            arguments.add(object("start",start(actual),"end",end(actual),"type",type,
                "expression",evidence.argument(new TreePath(selection,actual))));
        }
        CompilationUnitTree declarationUnit=declaration.getCompilationUnit();
        String declaringSource=declarationUnit.getSourceFile().getCharContent(true).toString();
        int argumentIndex=0;
        var forward=new ArrayList<Map<String,Object>>();
        for (int index=0;index<call.getArguments().size();index++) {
            var operand=call.getArguments().get(index);
            var path=new TreePath(delegation,operand);
            int sourceParameter=sourceParameters.indexOf(trees.getElement(path));
            if (operand instanceof IdentifierTree && sourceParameter>=0) {
                if (sourceParameter!=argumentIndex++) return error("The constructor must forward each original argument once in its original order.");
                forward.add(object("index",sourceParameter));
                continue;
            }
            int start=(int)positions.getStartPosition(declarationUnit,operand);
            int end=(int)positions.getEndPosition(declarationUnit,operand);
            if (!literal(path,target.getParameters().get(index).asType()) || start<0 || end<=start ||
                end>declaringSource.length() || end-start>1024) {
                return error("Delegated constructor defaults must be plain literals evaluated without boxing effects.");
            }
            forward.add(object("text",declaringSource.substring(start,end)));
        }
        if (argumentIndex!=sourceParameters.size()) return error("The constructor must forward every original argument.");
        return object("owner",owner.getQualifiedName().toString(),"method",owner.getSimpleName().toString(),
            "start",start(creation),"end",end(creation),"typeEnd",end(creation.getIdentifier()),"key",SignatureInspector.key(chosen),
            "target",SignatureInspector.key(target),"arguments",arguments,"forward",forward);
    }

    private Map<String,Object> verify(TreePath selection,NewClassTree creation,ExecutableElement constructor,TypeElement owner) {
        var arguments=new ArrayList<Map<String,Object>>();
        for (var operand:creation.getArguments()) {
            TreePath argument=new TreePath(selection,operand);
            Tree inner=operand;
            while (inner instanceof ParenthesizedTree pair) {
                inner=pair.getExpression();
                argument=new TreePath(argument,inner);
            }
            if (inner instanceof TypeCastTree cast && cast.getExpression() instanceof ParenthesizedTree pair) {
                var castType=trees.getTypeMirror(argument).toString();
                var valuePath=new TreePath(new TreePath(argument,pair),pair.getExpression());
                arguments.add(object("type",castType,"expression",evidence.argument(valuePath)));
            } else {
                arguments.add(object("text",source.substring(start(operand),end(operand))));
            }
        }
        return object("owner",owner.getQualifiedName().toString(),"key",SignatureInspector.key(constructor),"arguments",arguments);
    }

    Map<String,Object> inspect(int from,int to,boolean verify) throws IOException {
        TreePath selection=selected(from,to,verify);
        if (selection==null || !(selection.getLeaf() instanceof NewClassTree creation) ||
            creation.getClassBody()!=null || creation.getEnclosingExpression()!=null || !creation.getTypeArguments().isEmpty() ||
            !(trees.getElement(selection) instanceof ExecutableElement constructor) || !ordinary(constructor) ||
            !(constructor.getEnclosingElement() instanceof TypeElement owner) || owner.getQualifiedName().length()==0 ||
            !owner.getTypeParameters().isEmpty() || !(owner.getNestingKind()==NestingKind.TOP_LEVEL ||
                owner.getNestingKind()==NestingKind.MEMBER && owner.getModifiers().contains(Modifier.STATIC))) {
            return error("Select a direct construction of a named, non-generic Java class.");
        }
        return verify ? verify(selection,creation,constructor,owner) : plan(selection,creation,constructor,owner);
    }
}
