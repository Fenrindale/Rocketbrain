package rocketbrain.signature;

import com.sun.source.tree.*;
import com.sun.source.util.SourcePositions;
import com.sun.source.util.TreePathScanner;
import java.util.ArrayList;
import java.util.Map;

import static rocketbrain.signature.SignatureInspector.object;

/** Binds a lexical completion token to the complete Java expression it terminates. */
final class ExpectedCompletionSite {
    static Map<String,Object> inspect(CompilationUnitTree unit, SourcePositions positions,int start,int end) {
        var sites=new ArrayList<Map<String,Object>>();
        new TreePathScanner<Void,Void>() {
            int start(Tree tree) { return (int)positions.getStartPosition(unit,tree); }
            int end(Tree tree) { return (int)positions.getEndPosition(unit,tree); }

            @Override public Void visitNewClass(NewClassTree node,Void unused) {
                Tree name=node.getIdentifier();
                boolean explicit=name instanceof ParameterizedTypeTree;
                if (name instanceof ParameterizedTypeTree generic) name=generic.getType();
                if (node.getEnclosingExpression()==null && node.getClassBody()==null &&
                    name instanceof IdentifierTree && start(name)==start && end(name)==end) {
                    sites.add(object("kind","new","start",start(node),"end",end(node),
                        "argumentCount",node.getArguments().size(),"explicitTypeArguments",explicit));
                }
                return super.visitNewClass(node,unused);
            }

            @Override public Void visitMethodInvocation(MethodInvocationTree node,Void unused) {
                if (node.getMethodSelect() instanceof IdentifierTree name && start(name)==start && end(name)==end) {
                    sites.add(object("kind","unqualified-call","start",start(node),"end",end(node),
                        "argumentCount",node.getArguments().size()));
                }
                return super.visitMethodInvocation(node,unused);
            }

            @Override public Void visitMemberSelect(MemberSelectTree node,Void unused) {
                Tree parent=getCurrentPath().getParentPath().getLeaf();
                if (end(node)==end && end-start==node.getIdentifier().length() && start>=end(node.getExpression()) &&
                    !(parent instanceof NewClassTree || parent instanceof ParameterizedTypeTree)) {
                    Tree outer=node;
                    int argumentCount=-1;
                    if (parent instanceof MethodInvocationTree call && call.getMethodSelect()==node) {
                        outer=call;
                        argumentCount=call.getArguments().size();
                    }
                    sites.add(object("kind","member","start",start(outer),"end",end(outer),"argumentCount",argumentCount));
                }
                return super.visitMemberSelect(node,unused);
            }
        }.scan(unit,null);
        return sites.size()==1?sites.getFirst():Map.of();
    }
}
