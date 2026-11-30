package rocketbrain.signature;

import com.sun.source.tree.*;
import com.sun.source.util.JavacTask;
import com.sun.source.util.SourcePositions;
import com.sun.source.util.TreePathScanner;
import com.sun.source.util.TreeScanner;
import com.sun.source.util.Trees;
import java.io.StringWriter;
import java.util.*;
import java.util.regex.Pattern;
import javax.lang.model.element.Modifier;
import javax.tools.*;

/** Plans and reparses one buffer edit without loading project types or running processors. */
final class EditorStatements {
    private static final Pattern INDENT = Pattern.compile("[ \t]*");
    private static final Pattern TRAILING_COMMENT = Pattern.compile("[ \t]*(?://[^\r\n]*|/\\*[^\r\n]*?\\*/[ \t]*)?");
    private static final Pattern UNICODE_ESCAPE = Pattern.compile("\\\\u+[0-9a-fA-F]{4}");
    private static final Pattern COMMA = Pattern.compile("\\s*,\\s*");
    private static final Set<Tree.Kind> BLOCK_HEADS = Set.of(Tree.Kind.METHOD, Tree.Kind.IF, Tree.Kind.FOR_LOOP,
        Tree.Kind.ENHANCED_FOR_LOOP, Tree.Kind.WHILE_LOOP, Tree.Kind.SYNCHRONIZED);
    private static final Set<Tree.Kind> ABRUPT = Set.of(Tree.Kind.RETURN, Tree.Kind.THROW, Tree.Kind.BREAK,
        Tree.Kind.CONTINUE, Tree.Kind.YIELD);
    private static final Map<String,String> PUNCTUATION = Map.of("';' expected", ";", "')' expected", ")", "']' expected", "]");

    private record Parsed(CompilationUnitTree unit, SourcePositions positions, List<Diagnostic<? extends JavaFileObject>> errors) {
        int start(Tree tree) { return (int) positions.getStartPosition(unit, tree); }
        int end(Tree tree) { return (int) positions.getEndPosition(unit, tree); }
    }
    private record Patch(int start, int end, String text, int anchor, int active) {
        Map<String,Object> report() {
            return SignatureInspector.object("start",start,"end",end,"text",text,"anchor",anchor,"active",active);
        }
    }
    private record Statement(int start, int end, List<StatementTree> trees) {}
    private record Owned(int start, int end) {}
    private record Move(BlockTree block, List<Statement> statements, int from, int to, int peer) {}

    private final JavaCompiler compiler;
    private final JavaFileManager files;
    private final List<String> options;
    private final String uri;

    EditorStatements(JavaCompiler compiler, JavaFileManager files, List<String> options, String uri) {
        this.compiler = compiler;
        this.files = files;
        this.options = options;
        this.uri = uri;
    }

    private Parsed parse(String text) throws Exception {
        var diagnostics = new DiagnosticCollector<JavaFileObject>();
        var task = (JavacTask) compiler.getTask(new StringWriter(), files, diagnostics, options, null,
            List.of(new SignatureInspector.Source(uri, text)));
        var unit = task.parse().iterator().next();
        return new Parsed(unit,Trees.instance(task).getSourcePositions(),diagnostics.getDiagnostics().stream()
            .filter(d -> d.getKind() == Diagnostic.Kind.ERROR).toList());
    }

    Map<String,Object> inspect(String source, String action, int anchor, int active, String indent) throws Exception {
        if (Math.min(anchor,active)<0 || Math.max(anchor,active)>source.length() ||
            UNICODE_ESCAPE.matcher(source).find()) return Map.of();
        var parsed = parse(source);
        Patch patch = switch (action) {
            case "complete" -> complete(source,parsed,active,indent);
            case "up","down" -> parsed.errors.isEmpty() ? move(source,parsed,anchor,active,action.equals("up") ? -1 : 1) : null;
            case "left","right" -> parsed.errors.isEmpty() ? moveElement(source,parsed,anchor,active,action.equals("left") ? -1 : 1) : null;
            default -> null;
        };
        return patch == null ? Map.of() : patch.report();
    }

    private static int lineStart(String source,int at) { return source.lastIndexOf('\n',at-1)+1; }
    private static int lineEnd(String source,int at) {
        int newline=source.indexOf('\n',at);
        if (newline<0) return source.length();
        return newline>0 && source.charAt(newline-1)=='\r' ? newline-1 : newline;
    }
    private static String newline(String source,int at) {
        if (at<source.length()) return source.startsWith("\r\n",at) ? "\r\n" : "\n";
        return source.contains("\r\n") ? "\r\n" : "\n";
    }
    private static String leadingIndent(String source,int at) {
        int start=lineStart(source,at);
        int cursor=start;
        while (cursor<at && (source.charAt(cursor)==' ' || source.charAt(cursor)=='\t')) cursor++;
        return source.substring(start,cursor);
    }

    private static List<Statement> statements(BlockTree block,Parsed parsed) {
        var result=new ArrayList<Statement>();
        for (var tree:block.getStatements()) {
            int start=parsed.start(tree),end=parsed.end(tree);
            if (start<0 || end<=start) continue;
            var previous=result.isEmpty() ? null : result.getLast();
            if (previous!=null && previous.end>start) {
                if (tree.getKind()!=Tree.Kind.VARIABLE || previous.trees.getFirst().getKind()!=Tree.Kind.VARIABLE ||
                    start!=previous.start) return List.of();
                previous.trees.add(tree);
                result.set(result.size()-1,new Statement(start,Math.max(end,previous.end),previous.trees));
            } else {
                var group=new ArrayList<StatementTree>();
                group.add(tree);
                result.add(new Statement(start,end,group));
            }
        }
        return result;
    }

    /** Captures the indentation, adjacent leading comments and a trailing same-line comment. */
    private static Owned owned(String source,Statement statement,int floor) {
        int start=lineStart(source,statement.start),end=lineEnd(source,statement.end);
        if (start<floor || end<statement.end || !INDENT.matcher(source.substring(start,statement.start)).matches() ||
            !TRAILING_COMMENT.matcher(source.substring(statement.end,end)).matches()) return null;
        while (start>floor) {
            int previous=lineStart(source,start-1);
            if (previous<floor) break;
            String line=source.substring(previous,start-1).strip();
            if (line.startsWith("//")) {
                start=previous;
            } else if (line.endsWith("*/")) {
                int open=source.lastIndexOf("/*",start-2);
                if (open<floor || source.indexOf("*/",open+2)>=start ||
                    !INDENT.matcher(source.substring(lineStart(source,open),open)).matches()) break;
                start=lineStart(source,open);
            } else {
                break;
            }
        }
        return new Owned(start,end);
    }

    private static Owned owned(String source,Parsed parsed,BlockTree block,List<Statement> items,int index) {
        int floor=index==0 ? parsed.start(block)+1 : items.get(index-1).end;
        return owned(source,items.get(index),floor);
    }

    private static boolean overlaps(Owned scope,int start,int end) {
        return start==end ? start>=scope.start && start<=scope.end : start<scope.end && end>scope.start;
    }

    private Patch move(String source,Parsed parsed,int anchor,int active,int direction) throws Exception {
        int start=Math.min(anchor,active),end=Math.max(anchor,active);
        var choices=new ArrayList<Move>();
        new TreePathScanner<Void,Void>() {
            @Override public Void visitBlock(BlockTree block,Void unused) {
                if (start<parsed.start(block) || end>parsed.end(block)) return null;
                var siblings=statements(block,parsed);
                int from=-1,to=-1;
                for (int i=0;i<siblings.size();i++) {
                    var resolved=owned(source,parsed,block,siblings,i);
                    var core=siblings.get(i);
                    if (overlaps(resolved==null?new Owned(core.start,core.end):resolved,start,end)) {
                        if (from<0) from=i;
                        to=i;
                    }
                }
                if (from>=0) choices.add(new Move(block,siblings,from,to,direction<0?from-1:to+1));
                return super.visitBlock(block,unused);
            }
        }.scan(parsed.unit,null);
        if (choices.isEmpty()) return null;
        var chosen=choices.getLast();
        if (chosen.peer<0 || chosen.peer>=chosen.statements.size()) return null;
        var moving=chosen.statements.subList(chosen.from,chosen.to+1);
        var peer=chosen.statements.get(chosen.peer);
        if (unsafe(moving,List.of(peer)) || unsafe(List.of(peer),moving)) return null;
        var first=owned(source,parsed,chosen.block,chosen.statements,chosen.from);
        var last=owned(source,parsed,chosen.block,chosen.statements,chosen.to);
        var other=owned(source,parsed,chosen.block,chosen.statements,chosen.peer);
        if (first==null || last==null || other==null || start<first.start || end>last.end) return null;
        var selected=new Owned(first.start,last.end);
        return swap(source,selected,other,direction,anchor,active,null);
    }

    private Patch swap(String source,Owned selected,Owned other,int direction,int anchor,int active,Pattern separator) throws Exception {
        var left=direction<0 ? other : selected;
        var right=direction<0 ? selected : other;
        if (left.end>right.start) return null;
        String middle=source.substring(left.end,right.start);
        if (separator==null ? !middle.isBlank() : !separator.matcher(middle).matches()) return null;
        String replacement=source.substring(right.start,right.end)+middle+source.substring(left.start,left.end);
        if (replacement.equals(source.substring(left.start,right.end))) return null;
        int delta=direction<0?left.start-right.start:right.end-right.start+middle.length();
        var patch=new Patch(left.start,right.end,replacement,anchor+delta,active+delta);
        return parse(apply(source,patch)).errors.isEmpty() ? patch : null;
    }

    private Patch moveElement(String source,Parsed parsed,int anchor,int active,int direction) throws Exception {
        int start=Math.min(anchor,active),end=Math.max(anchor,active);
        var lists=new ArrayList<List<Owned>>();
        new TreeScanner<Void,Void>() {
            private void consider(List<? extends Tree> items) {
                if (items==null || items.isEmpty()) return;
                var spans=new ArrayList<Owned>();
                int lastEnd=-1;
                for (Tree item:items) {
                    var span=new Owned(parsed.start(item),parsed.end(item));
                    if (span.start<0 || span.start<lastEnd || span.end<=span.start || span.end>source.length()) return;
                    spans.add(span);
                    lastEnd=span.end;
                }
                if (start>=spans.getFirst().start && end<=spans.getLast().end &&
                    spans.stream().anyMatch(span -> overlaps(span,start,end))) lists.add(spans);
            }

            @Override public Void visitMethodInvocation(MethodInvocationTree node,Void unused) {
                consider(node.getArguments());
                return super.visitMethodInvocation(node,unused);
            }

            @Override public Void visitNewClass(NewClassTree node,Void unused) {
                consider(node.getArguments());
                return super.visitNewClass(node,unused);
            }

            @Override public Void visitMethod(MethodTree node,Void unused) {
                consider(node.getParameters());
                return super.visitMethod(node,unused);
            }

            @Override public Void visitLambdaExpression(LambdaExpressionTree node,Void unused) {
                consider(node.getParameters());
                return super.visitLambdaExpression(node,unused);
            }

            @Override public Void visitNewArray(NewArrayTree node,Void unused) {
                consider(node.getInitializers());
                return super.visitNewArray(node,unused);
            }

            @Override public Void visitClass(ClassTree node,Void unused) {
                if (node.getKind()==Tree.Kind.ENUM) {
                    var constants=new ArrayList<VariableTree>();
                    for (Tree member:node.getMembers()) {
                        if (!(member instanceof VariableTree variable) || !(variable.getInitializer() instanceof NewClassTree) ||
                            parsed.start(member)<0 || !source.startsWith(variable.getName().toString(),parsed.start(member))) break;
                        constants.add(variable);
                    }
                    consider(constants);
                }
                return super.visitClass(node,unused);
            }
        }.scan(parsed.unit,null);
        if (lists.isEmpty()) return null;
        var list=lists.getLast();
        var matching=list.stream().filter(span -> overlaps(span,start,end)).toList();
        var first=matching.getFirst();
        var last=matching.getLast();
        if (start<first.start || end>last.end) return null;
        int peer=direction<0 ? list.indexOf(first)-1 : list.indexOf(last)+1;
        if (peer<0 || peer>=list.size()) return null;
        return swap(source,new Owned(first.start,last.end),list.get(peer),direction,anchor,active,COMMA);
    }

    private static boolean unsafe(List<Statement> owner,List<Statement> other) {
        var declared=new HashSet<String>();
        for (Statement row:owner) for (StatementTree tree:row.trees) {
            if (ABRUPT.contains(tree.getKind())) return true;
            if (tree instanceof VariableTree variable) declared.add(variable.getName().toString());
            if (tree instanceof ClassTree type) declared.add(type.getSimpleName().toString());
        }
        if (declared.isEmpty()) return false;
        var referenced=new HashSet<String>();
        var reader=new TreeScanner<Void,Void>() {
            @Override public Void visitIdentifier(IdentifierTree tree,Void unused) {
                referenced.add(tree.getName().toString());
                return null;
            }
        };
        for (Statement row:other) reader.scan(row.trees,null);
        return !Collections.disjoint(declared,referenced);
    }

    private Patch complete(String original,Parsed parsed,int caret,String indent) throws Exception {
        String source=original;
        int active=caret;
        var initial=parsed;
        for (int round=0;!parsed.errors.isEmpty() && round<3;round++) {
            int start=lineStart(source,active),end=lineEnd(source,active);
            var block=completeBlock(source,active,start,end,indent);
            if (block!=null) return minimal(original,apply(source,block),block.active);
            int position=-1;
            String token=null;
            for (var error:parsed.errors) {
                long offset=error.getPosition();
                if (offset<start || offset>end || !error.getCode().equals("compiler.err.expected")) continue;
                String candidate=PUNCTUATION.get(error.getMessage(Locale.ROOT));
                if (candidate==null || position>=0) return null;
                position=(int) offset;
                token=candidate;
            }
            if (position<0) return null;
            source=source.substring(0,position)+token+source.substring(position);
            if (active>=position) active++;
            parsed=parse(source);
        }
        if (!parsed.errors.isEmpty()) return null;
        int[] target={-1,-1};
        var checked=parsed;
        var buffer=source;
        int where=active;
        new TreeScanner<Void,Void>() {
            @Override public Void visitBlock(BlockTree block,Void unused) {
                for (var statement:statements(block,checked)) {
                    var last=statement.trees.getLast();
                    if (where>=statement.start && where<=statement.end && statement.end<=buffer.length() &&
                        buffer.charAt(statement.end-1)==';' && last.getKind()!=Tree.Kind.EMPTY_STATEMENT) {
                        target[0]=statement.start;
                        target[1]=statement.end;
                    }
                }
                return super.visitBlock(block,unused);
            }
        }.scan(parsed.unit,null);
        if (target[0]<0) return null;
        int at=lineEnd(source,target[1]);
        if (!TRAILING_COMMENT.matcher(source.substring(target[1],at)).matches()) {
            return parsed==initial ? null : minimal(original,source,target[1]);
        }
        String line=newline(source,at)+leadingIndent(source,target[0]);
        String completed=source.substring(0,at)+line+source.substring(at);
        return minimal(original,completed,at+line.length());
    }

    private Patch completeBlock(String source,int caret,int start,int end,String indent) throws Exception {
        String head=source.substring(start,end).stripTrailing();
        if (!head.endsWith(")") || caret<start || caret>end) return null;
        int at=start+head.length();
        String eol=newline(source,end), prefix=leadingIndent(source,at);
        String body=" {"+eol+prefix+indent+eol+prefix+"}";
        int cursor=at+2+eol.length()+prefix.length()+indent.length();
        var patch=new Patch(at,at,body,cursor,cursor);
        var checked=parse(apply(source,patch));
        if (!checked.errors.isEmpty()) return null;
        boolean[] verified={false};
        new TreePathScanner<Void,Void>() {
            @Override public Void visitBlock(BlockTree node,Void unused) {
                var owner=getCurrentPath().getParentPath();
                var parent=owner.getLeaf();
                if (checked.start(node)==at+1 && BLOCK_HEADS.contains(parent.getKind())) {
                    verified[0]=true;
                    if (parent instanceof MethodTree method) {
                        var modifiers=method.getModifiers().getFlags();
                        var declaring=owner.getParentPath().getLeaf().getKind();
                        verified[0]=!modifiers.contains(Modifier.ABSTRACT) && !modifiers.contains(Modifier.NATIVE) &&
                            declaring!=Tree.Kind.ANNOTATION_TYPE && (declaring!=Tree.Kind.INTERFACE ||
                            modifiers.contains(Modifier.DEFAULT) || modifiers.contains(Modifier.STATIC) || modifiers.contains(Modifier.PRIVATE));
                    }
                }
                return super.visitBlock(node,unused);
            }
        }.scan(checked.unit,null);
        return verified[0]?patch:null;
    }

    private static String apply(String source,Patch patch) {
        return source.substring(0,patch.start)+patch.text+source.substring(patch.end);
    }

    private static Patch minimal(String before,String after,int caret) {
        int start=0,end=before.length(),tail=after.length();
        while (start<end && start<tail && before.charAt(start)==after.charAt(start)) start++;
        while (end>start && tail>start && before.charAt(end-1)==after.charAt(tail-1)) {
            end--;
            tail--;
        }
        return new Patch(start,end,after.substring(start,tail),caret,caret);
    }
}
