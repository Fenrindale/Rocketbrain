package rocketbrain.signature;

import com.sun.source.tree.*;
import com.sun.source.util.JavacTask;
import com.sun.source.util.SourcePositions;
import com.sun.source.util.TreePath;
import com.sun.source.util.TreePathScanner;
import com.sun.source.util.TreeScanner;
import com.sun.source.util.Trees;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.List;
import java.util.Map;
import java.util.Set;
import javax.lang.model.element.VariableElement;
import javax.lang.model.type.TypeKind;

import static rocketbrain.signature.SignatureInspector.object;

/** Identifies an attributed selection, with an explicit hoist for a single escaping local. */
final class SurroundInspector {
    private static final Set<Tree.Kind> ABRUPT = Set.of(Tree.Kind.RETURN,Tree.Kind.THROW,Tree.Kind.BREAK,
        Tree.Kind.CONTINUE,Tree.Kind.YIELD);
    private static final Set<Tree.Kind> NON_VALUES = Set.of(Tree.Kind.ASSIGNMENT,Tree.Kind.LAMBDA_EXPRESSION,
        Tree.Kind.MEMBER_REFERENCE,Tree.Kind.ERRONEOUS,Tree.Kind.SWITCH_EXPRESSION);

    private record Expression(int start,int end,String type,boolean reference,boolean compound) {
        Map<String,Object> report() { return object("start",start,"end",end,"type",type,"reference",reference,"compound",compound); }
    }
    private record LocalUse(boolean later,boolean captured) {}

    private final CompilationUnitTree unit;
    private final Trees trees;
    private final SourcePositions positions;
    private final String source;
    private final int from;
    private final int to;
    private final List<Map<String,Object>> statements = new ArrayList<>();
    private final List<Expression> expressions = new ArrayList<>();

    SurroundInspector(JavacTask task,CompilationUnitTree unit,String source,int from,int to) {
        this.unit=unit;
        this.trees=Trees.instance(task);
        this.positions=trees.getSourcePositions();
        this.source=source;
        this.from=from;
        this.to=to;
    }

    private int start(Tree tree) { return (int)positions.getStartPosition(unit,tree); }
    private int end(Tree tree) { return (int)positions.getEndPosition(unit,tree); }

    Map<String,Object> inspect() {
        new TreePathScanner<Void,Void>() {
            @Override public Void visitBlock(BlockTree node,Void unused) {
                inspectStatements(getCurrentPath(),node.getStatements());
                return super.visitBlock(node,unused);
            }

            @Override public Void scan(Tree tree,Void unused) {
                if (tree instanceof ExpressionTree && getCurrentPath()!=null) inspectExpression(new TreePath(getCurrentPath(),tree));
                return super.scan(tree,unused);
            }
        }.scan(unit,null);
        var statement=statements.isEmpty()?null:statements.getLast();
        var expression=expressions.stream().min(Comparator.comparingInt(value -> value.end-value.start)).orElse(null);
        return object("statement",statement,"expression",expression==null?null:expression.report());
    }

    private void inspectStatements(TreePath block,List<? extends StatementTree> items) {
        var selected=new ArrayList<StatementTree>();
        int previous=-1;
        for (var item:items) {
            int begin=start(item),finish=end(item);
            if (begin<0 || finish<=begin) continue;
            boolean intersects=from==to ? begin<=from && from<finish : begin<to && finish>from;
            if (!intersects) continue;
            if (begin<previous || from!=to && (from>begin || finish>to)) return;
            selected.add(item);
            previous=finish;
        }
        if (selected.isEmpty()) return;
        int begin=start(selected.getFirst()),finish=end(selected.getLast());
        if (from!=to && (from!=begin || to!=finish) || abrupt(selected)) return;
        // Explicit constructor invocations cannot leave the constructor body.
        for (var statement:selected) if (statement instanceof ExpressionStatementTree item &&
            item.getExpression() instanceof MethodInvocationTree call && call.getMethodSelect() instanceof IdentifierTree name &&
            Set.of("this","super").contains(name.getName().toString())) return;
        Map<String,Object> hoist=null;
        for (var statement:selected) if (statement instanceof VariableTree declaration) {
            var path=new TreePath(block,declaration);
            if (!(trees.getElement(path) instanceof VariableElement variable)) continue;
            var use=useAfter(block,variable,finish);
            if (!use.later) continue;
            if (selected.size()!=1 || use.captured) return;
            hoist=localHoist(declaration,variable);
            if (hoist==null) return;
        }
        statements.add(object("start",begin,"end",finish,"hoist",hoist));
    }

    private LocalUse useAfter(TreePath block,VariableElement variable,int after) {
        boolean[] found={false,false};
        new TreePathScanner<Void,Void>() {
            @Override public Void visitIdentifier(IdentifierTree node,Void unused) {
                if (start(node)>=after && variable.equals(trees.getElement(getCurrentPath()))) {
                    found[0]=true;
                    for (TreePath parent=getCurrentPath().getParentPath();parent!=null && parent.getLeaf()!=block.getLeaf();
                         parent=parent.getParentPath()) {
                        if (parent.getLeaf() instanceof ClassTree || parent.getLeaf() instanceof LambdaExpressionTree) {
                            found[1]=true;
                            break;
                        }
                    }
                }
                return super.visitIdentifier(node,unused);
            }
        }.scan(block,null);
        return new LocalUse(found[0],found[1]);
    }

    private Map<String,Object> localHoist(VariableTree node,VariableElement variable) {
        if (node.getInitializer()==null || node.getType()==null || !node.getModifiers().getFlags().isEmpty() ||
            !node.getModifiers().getAnnotations().isEmpty()) return null;
        int typeStart=start(node.getType()),typeEnd=end(node.getType()),valueStart=start(node.getInitializer());
        if (typeStart<start(node) || typeEnd<=typeStart || valueStart<=typeEnd || source.charAt(end(node)-1)!=';' ||
            source.substring(typeStart,typeEnd).strip().equals("var")) return null;
        String initial=switch(variable.asType().getKind()) {
            case BOOLEAN -> "false";
            case CHAR -> "'\\0'";
            case BYTE,SHORT,INT,LONG,FLOAT,DOUBLE -> "0";
            default -> "null";
        };
        return object("name",variable.getSimpleName().toString(),"typeEnd",typeEnd,"valueStart",valueStart,"initial",initial);
    }

    private static boolean abrupt(List<? extends Tree> statements) {
        boolean[] found={false};
        new TreeScanner<Void,Void>() {
            @Override public Void scan(Tree tree,Void unused) {
                if (tree==null || tree instanceof ClassTree || tree instanceof LambdaExpressionTree) return null;
                if (ABRUPT.contains(tree.getKind())) found[0]=true;
                return found[0]?null:super.scan(tree,unused);
            }
        }.scan(statements,null);
        return found[0];
    }

    private void inspectExpression(TreePath path) {
        var tree=path.getLeaf();
        int begin=start(tree),finish=end(tree);
        if (begin<0 || finish<=begin || (from==to?from<begin||from>=finish:from!=begin||to!=finish) ||
            NON_VALUES.contains(tree.getKind())) return;
        var parent=path.getParentPath().getLeaf();
        if (parent instanceof ExpressionStatementTree || parent instanceof ImportTree ||
            parent instanceof MethodInvocationTree call && call.getMethodSelect()==tree ||
            parent instanceof NewClassTree creation && creation.getIdentifier()==tree ||
            parent instanceof VariableTree declaration && declaration.getType()==tree ||
            parent instanceof AssignmentTree assignment && assignment.getVariable()==tree ||
            parent instanceof CompoundAssignmentTree assignment && assignment.getVariable()==tree) return;
        if ((tree instanceof IdentifierTree || tree instanceof MemberSelectTree) &&
            !(trees.getElement(path) instanceof VariableElement)) return;
        var type=trees.getTypeMirror(path);
        if (type==null) return;
        var kind=type.getKind();
        boolean reference=Set.of(TypeKind.DECLARED,TypeKind.ARRAY,TypeKind.TYPEVAR,TypeKind.NULL).contains(kind);
        if (!kind.isPrimitive()&&!reference) return;
        String name=type.toString();
        if (kind==TypeKind.NULL || name.contains("capture#") || name.contains("<anonymous") || name.contains("&")) name=null;
        boolean compound=tree instanceof BinaryTree || tree instanceof ConditionalExpressionTree || tree instanceof InstanceOfTree ||
            tree instanceof CompoundAssignmentTree;
        expressions.add(new Expression(begin,finish,name,reference,compound));
    }
}
