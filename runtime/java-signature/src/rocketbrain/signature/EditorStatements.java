package rocketbrain.signature;

import com.sun.source.tree.*;
import com.sun.source.util.JavacTask;
import com.sun.source.util.SourcePositions;
import com.sun.source.util.TreePath;
import com.sun.source.util.TreePathScanner;
import com.sun.source.util.TreeScanner;
import com.sun.source.util.Trees;
import java.io.StringWriter;
import java.util.*;
import java.util.regex.Pattern;
import javax.lang.model.element.ExecutableElement;
import javax.lang.model.element.Modifier;
import javax.lang.model.element.TypeElement;
import javax.lang.model.type.DeclaredType;
import javax.tools.*;

/** Plans one buffer edit using Java syntax and checks reordering with compiler diagnostics. */
final class EditorStatements {
    private static final Pattern INDENT = Pattern.compile("[ \t]*");
    private static final Pattern TRAILING_COMMENT = Pattern.compile("[ \t]*(?://[^\r\n]*|/\\*[^\r\n]*?\\*/[ \t]*)?");
    private static final Pattern UNICODE_ESCAPE = Pattern.compile("\\\\u+[0-9a-fA-F]{4}");
    private static final Pattern COMMA = Pattern.compile("\\s*,\\s*");
    private static final Pattern SAME_LINE = Pattern.compile("[ \t]*");
    private static final Pattern BODY_HEADER = Pattern.compile("\\b(?:class|record|enum|interface|else|try|finally|static|do)\\b");
    private static final Set<Tree.Kind> BLOCK_HEADS = Set.of(Tree.Kind.METHOD, Tree.Kind.IF, Tree.Kind.FOR_LOOP,
        Tree.Kind.ENHANCED_FOR_LOOP, Tree.Kind.WHILE_LOOP, Tree.Kind.DO_WHILE_LOOP, Tree.Kind.SYNCHRONIZED,
        Tree.Kind.TRY, Tree.Kind.CATCH);
    private static final Set<Tree.Kind> ABRUPT = Set.of(Tree.Kind.RETURN, Tree.Kind.THROW, Tree.Kind.BREAK,
        Tree.Kind.CONTINUE, Tree.Kind.YIELD);
    private static final Map<String,String> EMPTY_CONTROL_PROBES = Map.of(
        "if","true", "while","true", "for",";;", "switch","0", "synchronized","this"
    );
    private static final Map<String,String> PUNCTUATION = Map.of(
        "';' expected", ";", "')' expected", ")", "']' expected", "]",
        "'{' or ';' expected", ";", "')' or ',' expected", ")", "'}' or ',' expected", "}"
    );

    private record Parsed(CompilationUnitTree unit, SourcePositions positions, List<Diagnostic<? extends JavaFileObject>> errors) {
        int start(Tree tree) { return (int) positions.getStartPosition(unit, tree); }
        int end(Tree tree) { return (int) positions.getEndPosition(unit, tree); }
    }
    private record Patch(int start, int end, String text, int anchor, int active) {
        Map<String,Object> report() {
            return SignatureInspector.object("start",start,"end",end,"text",text,"anchor",anchor,"active",active);
        }
    }
    private record Statement(int start, int end, List<Tree> trees) {}
    private record Owned(int start, int end) {}
    private enum Scope { STATEMENTS, MEMBERS, TYPES, IMPORTS, RULES }
    private record Move(int floor, Scope scope, List<Statement> statements, int from, int to, int peer) {}
    private record Trivia(int token, int firstComment, int lastCommentEnd, int firstLineComment) {}
    private record SourceToken(String text, int start, int end) {}
    private record Delimiter(char opening, String preceding) {}
    private record HeaderProbe(int position, String text) {
        String apply(String source) { return source.substring(0,position)+text+source.substring(position); }
    }
    private record CallCompletion(boolean resolved, List<String> names) {}
    private record ElementList(List<Owned> elements, boolean fixedLast) {}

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

    private Map<String,Long> errorCounts(String text) throws Exception {
        var diagnostics = new DiagnosticCollector<JavaFileObject>();
        var task = (JavacTask) compiler.getTask(new StringWriter(),files,diagnostics,options,null,
            List.of(new SignatureInspector.Source(uri,text)));
        task.parse();
        task.analyze();
        return diagnostics.getDiagnostics().stream().filter(item -> item.getKind()==Diagnostic.Kind.ERROR)
            .collect(java.util.stream.Collectors.groupingBy(item -> item.getCode()+"\0"+item.getMessage(Locale.ROOT),
                java.util.stream.Collectors.counting()));
    }

    private boolean safeDiagnostics(String original,String changed) throws Exception {
        var before=errorCounts(original);
        if (before.values().stream().mapToLong(Long::longValue).sum()>=100) return false;
        return errorCounts(changed).entrySet().stream().allMatch(item -> item.getValue()<=before.getOrDefault(item.getKey(),0L));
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
        if (patch!=null && (action.equals("up") || action.equals("down")) && !safeDiagnostics(source,apply(source,patch))) return Map.of();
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

    private static List<Statement> statements(List<? extends Tree> siblings,Parsed parsed) {
        var result=new ArrayList<Statement>();
        for (var tree:siblings) {
            int start=parsed.start(tree),end=parsed.end(tree);
            if (start<0 || end<=start) continue;
            var previous=result.isEmpty() ? null : result.getLast();
            if (previous!=null && previous.end>start) {
                if (tree.getKind()!=Tree.Kind.VARIABLE || previous.trees.getFirst().getKind()!=Tree.Kind.VARIABLE ||
                    start!=previous.start) return List.of();
                previous.trees.add(tree);
                result.set(result.size()-1,new Statement(start,Math.max(end,previous.end),previous.trees));
            } else {
                var group=new ArrayList<Tree>();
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

    private static Owned owned(String source,int boundary,List<Statement> items,int index) {
        int floor=index==0 ? boundary : items.get(index-1).end;
        return owned(source,items.get(index),floor);
    }

    private static boolean overlaps(Owned scope,int start,int end) {
        return start==end ? start>=scope.start && start<=scope.end : start<scope.end && end>scope.start;
    }

    private Patch move(String source,Parsed parsed,int anchor,int active,int direction) throws Exception {
        int start=Math.min(anchor,active),end=Math.max(anchor,active);
        var choices=new ArrayList<Move>();
        new TreePathScanner<Void,Void>() {
            private void consider(Tree parent,List<? extends Tree> children,Scope scope) {
                consider(children,scope,parsed.start(parent)+1,parsed.end(parent));
            }

            private void consider(List<? extends Tree> children,Scope scope,int floor,int ceiling) {
                if (children==null || start<floor || end>ceiling) return;
                var siblings=statements(children,parsed);
                int from=-1,to=-1;
                for (int i=0;i<siblings.size();i++) {
                    var resolved=owned(source,floor,siblings,i);
                    var core=siblings.get(i);
                    if (overlaps(resolved==null?new Owned(core.start,core.end):resolved,start,end)) {
                        if (from<0) from=i;
                        to=i;
                    }
                }
                if (from>=0) choices.add(new Move(floor,scope,siblings,from,to,direction<0?from-1:to+1));
            }

            @Override public Void visitCompilationUnit(CompilationUnitTree node,Void unused) {
                int floor=node.getPackage()==null ? 0 : parsed.end(node.getPackage());
                consider(node.getImports(),Scope.IMPORTS,floor,source.length());
                if (!node.getImports().isEmpty()) floor=parsed.end(node.getImports().getLast());
                consider(node.getTypeDecls(),Scope.TYPES,floor,source.length());
                return super.visitCompilationUnit(node,unused);
            }

            @Override public Void visitBlock(BlockTree block,Void unused) {
                consider(block,block.getStatements(),Scope.STATEMENTS);
                return super.visitBlock(block,unused);
            }

            @Override public Void visitCase(CaseTree node,Void unused) {
                consider(node,node.getStatements(),Scope.STATEMENTS);
                return super.visitCase(node,unused);
            }

            @Override public Void visitSwitch(SwitchTree node,Void unused) {
                consider(node,node.getCases(),Scope.RULES);
                return super.visitSwitch(node,unused);
            }

            @Override public Void visitSwitchExpression(SwitchExpressionTree node,Void unused) {
                consider(node,node.getCases(),Scope.RULES);
                return super.visitSwitchExpression(node,unused);
            }

            @Override public Void visitClass(ClassTree node,Void unused) {
                int opening=classBody(source,parsed.start(node),parsed.end(node));
                int boundary=opening+1;
                var members=new ArrayList<Tree>();
                for (Tree row:node.getMembers()) {
                    if (row instanceof VariableTree variable && (parsed.start(row)<opening ||
                        node.getKind()==Tree.Kind.ENUM && variable.getInitializer() instanceof NewClassTree &&
                        variable.getType()!=null && parsed.end(variable.getType())<0)) {
                        boundary=Math.max(boundary,parsed.end(row));
                    } else members.add(row);
                }
                if (opening>=0) consider(members,Scope.MEMBERS,boundary,parsed.end(node));
                return super.visitClass(node,unused);
            }
        }.scan(parsed.unit,null);
        if (choices.isEmpty()) return null;
        var chosen=choices.getLast();
        if (chosen.peer<0 || chosen.peer>=chosen.statements.size()) return null;
        var moving=chosen.statements.subList(chosen.from,chosen.to+1);
        var peer=chosen.statements.get(chosen.peer);
        if (chosen.scope==Scope.MEMBERS && !canSwapMembers(moving,peer)) return null;
        if (chosen.scope==Scope.STATEMENTS && (unsafe(moving,List.of(peer)) || unsafe(List.of(peer),moving))) return null;
        if (chosen.scope==Scope.RULES && chosen.statements.stream().anyMatch(row ->
            !(row.trees.getFirst() instanceof CaseTree rule) || !constantRule(rule))) return null;
        var first=owned(source,chosen.floor,chosen.statements,chosen.from);
        var last=owned(source,chosen.floor,chosen.statements,chosen.to);
        var other=owned(source,chosen.floor,chosen.statements,chosen.peer);
        if (first!=null && last!=null && other!=null && start>=first.start && end<=last.end) {
            return swap(source,new Owned(first.start,last.end),other,direction,anchor,active,null);
        }
        var content=new Owned(moving.getFirst().start,moving.getLast().end);
        var adjacent=new Owned(peer.start,peer.end);
        int sharedStart=Math.min(content.start,adjacent.start),sharedEnd=Math.max(content.end,adjacent.end);
        if (start<content.start || end>content.end || lineEnd(source,sharedStart)<sharedEnd) return null;
        String tail=source.substring(sharedEnd,lineEnd(source,sharedEnd));
        if (tail.contains("//") || tail.contains("/*")) return null;
        return swap(source,content,adjacent,direction,anchor,active,SAME_LINE);
    }

    private static boolean constantRule(CaseTree rule) {
        return rule.getCaseKind()==CaseTree.CaseKind.RULE && rule.getGuard()==null &&
            rule.getLabels().stream().noneMatch(PatternCaseLabelTree.class::isInstance);
    }

    private static boolean canSwapMembers(List<Statement> moving,Statement peer) {
        return moving.stream().allMatch(member -> {
            if (!ordinaryMember(member) || !ordinaryMember(peer)) return false;
            if (initializer(member) && initializer(peer)) return false;
            if (member.trees.stream().anyMatch(VariableTree.class::isInstance) &&
                peer.trees.stream().anyMatch(VariableTree.class::isInstance)) {
                return !unsafe(List.of(member),List.of(peer)) && !unsafe(List.of(peer),List.of(member));
            }
            return true;
        });
    }

    private static boolean ordinaryMember(Statement member) {
        return member.trees.stream().allMatch(tree -> tree instanceof MethodTree || tree instanceof ClassTree ||
            tree instanceof VariableTree || tree instanceof BlockTree);
    }

    private static boolean initializer(Statement member) {
        return member.trees.stream().anyMatch(tree -> tree instanceof BlockTree ||
            tree instanceof VariableTree variable && variable.getInitializer()!=null);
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
        var lists=new ArrayList<ElementList>();
        new TreeScanner<Void,Void>() {
            private void consider(Tree owner,List<? extends Tree> items,String opening,String closing,boolean parameters) {
                consider(owner,parsed.start(owner),items,opening,closing,parameters);
            }

            private void consider(Tree owner,int floor,List<? extends Tree> items,String opening,String closing,boolean parameters) {
                int ceiling=parsed.end(owner);
                if (items==null || items.isEmpty() || floor<0 || start<floor || ceiling<end) return;
                var spans=new ArrayList<Owned>();
                int lastEnd=-1;
                for (Tree item:items) {
                    var span=new Owned(parsed.start(item),parsed.end(item));
                    if (span.start<0 || span.start<lastEnd || span.end<=span.start || span.end>source.length()) return;
                    spans.add(span);
                    lastEnd=span.end;
                }
                var owned=elementsWithComments(source,spans,floor,ceiling,opening,closing);
                var area=owned==null ? spans : owned;
                if (start>=area.getFirst().start && end<=area.getLast().end &&
                    area.stream().anyMatch(span -> overlaps(span,start,end))) {
                    boolean fixedLast=parameters && items.getLast() instanceof VariableTree variable && variable.getType()!=null &&
                        variadic(source,parsed,variable.getType());
                    lists.add(new ElementList(owned,fixedLast));
                }
            }

            @Override public Void visitMethodInvocation(MethodInvocationTree node,Void unused) {
                consider(node,parsed.end(node.getMethodSelect()),node.getArguments(),"(",")",false);
                consider(node,node.getTypeArguments(),"<",">",false);
                return super.visitMethodInvocation(node,unused);
            }

            @Override public Void visitNewClass(NewClassTree node,Void unused) {
                int identifierEnd=parsed.end(node.getIdentifier());
                consider(node,identifierEnd<0 ? parsed.start(node) : identifierEnd,node.getArguments(),"(",")",false);
                consider(node,node.getTypeArguments(),"<",">",false);
                return super.visitNewClass(node,unused);
            }

            @Override public Void visitMethod(MethodTree node,Void unused) {
                var receiver=node.getReceiverParameter();
                consider(node,receiver==null ? parsed.start(node) : parsed.end(receiver),node.getParameters(),
                    receiver==null ? "(" : ",",")",true);
                consider(node,node.getTypeParameters(),"<",">",false);
                consider(node,node.getThrows(),"throws","{;",false);
                return super.visitMethod(node,unused);
            }

            @Override public Void visitLambdaExpression(LambdaExpressionTree node,Void unused) {
                consider(node,node.getParameters(),"(",")",true);
                return super.visitLambdaExpression(node,unused);
            }

            @Override public Void visitNewArray(NewArrayTree node,Void unused) {
                consider(node,node.getInitializers(),"{",",}",false);
                return super.visitNewArray(node,unused);
            }

            @Override public Void visitAnnotation(AnnotationTree node,Void unused) {
                consider(node,parsed.end(node.getAnnotationType()),node.getArguments(),"(",")",false);
                return super.visitAnnotation(node,unused);
            }

            @Override public Void visitParameterizedType(ParameterizedTypeTree node,Void unused) {
                consider(node,parsed.end(node.getType()),node.getTypeArguments(),"<",">",false);
                return super.visitParameterizedType(node,unused);
            }

            @Override public Void visitMemberReference(MemberReferenceTree node,Void unused) {
                consider(node,node.getTypeArguments(),"<",">",false);
                return super.visitMemberReference(node,unused);
            }

            @Override public Void visitCase(CaseTree node,Void unused) {
                consider(node,node.getLabels(),"case",":-",false);
                return super.visitCase(node,unused);
            }

            @Override public Void visitClass(ClassTree node,Void unused) {
                consider(node,node.getTypeParameters(),"<",">",false);
                if (node.getKind()==Tree.Kind.ENUM) {
                    var constants=new ArrayList<VariableTree>();
                    for (Tree member:node.getMembers()) {
                        if (!(member instanceof VariableTree variable) || !(variable.getInitializer() instanceof NewClassTree) ||
                            variable.getType()==null || parsed.end(variable.getType())>=0) break;
                        constants.add(variable);
                    }
                    consider(node,constants,"{",",;}",false);
                } else if (node.getKind()==Tree.Kind.RECORD && start>=parsed.start(node) && end<=parsed.end(node)) {
                    int opening=classBody(source,parsed.start(node),parsed.end(node));
                    var components=node.getMembers().stream()
                        .filter(member -> member instanceof VariableTree && parsed.start(member)>=0 && parsed.end(member)<=opening)
                        .toList();
                    consider(node,components,"(",")",true);
                }
                return super.visitClass(node,unused);
            }
        }.scan(parsed.unit,null);
        if (lists.isEmpty()) return null;
        var chosen=lists.getLast();
        var list=chosen.elements;
        if (list==null) return null;
        var matching=list.stream().filter(span -> overlaps(span,start,end)).toList();
        var first=matching.getFirst();
        var last=matching.getLast();
        if (start<first.start || end>last.end) return null;
        int peer=direction<0 ? list.indexOf(first)-1 : list.indexOf(last)+1;
        if (peer<0 || peer>=list.size() || chosen.fixedLast &&
            (peer==list.size()-1 || last.equals(list.getLast()))) return null;
        return swap(source,new Owned(first.start,last.end),list.get(peer),direction,anchor,active,COMMA);
    }

    private static boolean variadic(String source,Parsed parsed,Tree type) {
        int start=parsed.start(type),end=parsed.end(type);
        return start>=0 && end>start && end<=source.length() && source.substring(start,end).stripTrailing().endsWith("...");
    }

    private static List<Owned> elementsWithComments(String source,List<Owned> elements,int floor,int ceiling,
                                                     String opening,String closing) {
        var first=elements.getFirst();
        SourceToken previous=null;
        for (int at=floor;at<first.start;) {
            var token=sourceToken(source,at,first.start);
            if (token==null) break;
            previous=token;
            at=token.end;
        }
        if (previous==null || !previous.text.equals(opening)) return null;
        var leading=trivia(source,previous.end,first.start);
        int start=leading.firstComment<0 ? first.start : leading.firstComment;
        var spans=new ArrayList<Owned>();
        for (int index=0;index<elements.size()-1;index++) {
            var element=elements.get(index);
            var next=elements.get(index+1);
            var before=trivia(source,element.end,next.start);
            if (before.token>=next.start || source.charAt(before.token)!=',' || before.firstLineComment>=0) return null;
            var after=trivia(source,before.token+1,next.start);
            if (after.token!=next.start || after.firstLineComment>=0 &&
                after.firstLineComment<lineEnd(source,before.token+1)) return null;
            spans.add(new Owned(start,before.lastCommentEnd<0 ? element.end : before.lastCommentEnd));
            start=after.firstComment<0 ? next.start : after.firstComment;
        }
        var last=elements.getLast();
        var trailing=trivia(source,last.end,ceiling);
        if (trailing.token>=ceiling || closing.indexOf(source.charAt(trailing.token))<0 ||
            trailing.firstLineComment>=0) return null;
        spans.add(new Owned(start,trailing.lastCommentEnd<0 ? last.end : trailing.lastCommentEnd));
        return spans;
    }

    private static Trivia trivia(String source,int at,int end) {
        int first=-1,last=-1,line=-1;
        while (at<end) {
            char token=source.charAt(at);
            if (Character.isWhitespace(token)) {
                at++;
            } else if (at+1<end && source.startsWith("/*",at)) {
                int close=source.indexOf("*/",at+2);
                if (close<0 || close+2>end) break;
                if (first<0) first=at;
                at=close+2;
                last=at;
            } else if (at+1<end && source.startsWith("//",at)) {
                if (first<0) first=at;
                if (line<0) line=at;
                at=Math.min(lineEnd(source,at),end);
                last=at;
            } else break;
        }
        return new Trivia(at,first,last,line);
    }

    private static SourceToken sourceToken(String source,int at,int limit) {
        int start=trivia(source,at,limit).token;
        if (start>=limit) return null;
        char first=source.charAt(start);
        int end=start+1;
        if (Character.isJavaIdentifierStart(first)) {
            while (end<limit && Character.isJavaIdentifierPart(source.charAt(end))) end++;
        } else if (first=='"' || first=='\'') {
            String quote=source.startsWith("\"\"\"",start) ? "\"\"\"" : String.valueOf(first);
            end=start+quote.length();
            while (end<limit && !source.startsWith(quote,end)) end+=source.charAt(end)=='\\' ? 2 : 1;
            end=Math.min(end+quote.length(),limit);
        }
        return new SourceToken(source.substring(start,end),start,end);
    }

    private static int classBody(String source,int start,int limit) {
        int parentheses=0;
        for (int at=start;at<limit;) {
            var token=sourceToken(source,at,limit);
            if (token==null) break;
            if (token.text.equals("(")) parentheses++;
            if (token.text.equals(")")) parentheses--;
            if (parentheses==0 && token.text.equals("{")) return token.start;
            at=token.end;
        }
        return -1;
    }

    private static boolean unsafe(List<Statement> owner,List<Statement> other) {
        var declared=new HashSet<String>();
        for (Statement row:owner) for (Tree tree:row.trees) {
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

    private CallCompletion wrappedCall(String candidate,int nameStart,int nameEnd,int argumentStart,
                                       int argumentEnd,String prefix) throws Exception {
        var diagnostics=new DiagnosticCollector<JavaFileObject>();
        var task=(JavacTask)compiler.getTask(new StringWriter(),files,diagnostics,options,null,
            List.of(new SignatureInspector.Source(uri,candidate)));
        var root=task.parse().iterator().next();
        if (diagnostics.getDiagnostics().stream().anyMatch(d -> d.getKind()==Diagnostic.Kind.ERROR)) return null;
        var trees=Trees.instance(task);
        var positions=trees.getSourcePositions();
        task.analyze();
        var paths=new ArrayList<TreePath>();
        new TreePathScanner<Void,Void>() {
            @Override public Void visitMethodInvocation(MethodInvocationTree call,Void unused) {
                if (positions.getEndPosition(root,call.getMethodSelect())==nameEnd && call.getArguments().size()==1) {
                    var argument=call.getArguments().getFirst();
                    var parent=getCurrentPath().getParentPath();
                    if (positions.getStartPosition(root,argument)==argumentStart &&
                        positions.getEndPosition(root,argument)==argumentEnd &&
                        parent.getLeaf() instanceof ExpressionStatementTree statement && statement.getExpression()==call &&
                        parent.getParentPath().getLeaf() instanceof BlockTree) paths.add(getCurrentPath());
                }
                return super.visitMethodInvocation(call,unused);
            }
        }.scan(root,null);
        if (paths.size()!=1) return null;
        var path=paths.getFirst();
        var call=(MethodInvocationTree)path.getLeaf();
        long start=positions.getStartPosition(root,call);
        if (trees.getElement(path) instanceof ExecutableElement &&
            diagnostics.getDiagnostics().stream().noneMatch(d -> d.getKind()==Diagnostic.Kind.ERROR &&
                d.getPosition()>=start && d.getPosition()<=argumentEnd+2)) return new CallCompletion(true,List.of());
        if (!(call.getMethodSelect() instanceof MemberSelectTree select)) return null;
        var receiver=trees.getTypeMirror(new TreePath(new TreePath(path,select),select.getExpression()));
        if (!(receiver instanceof DeclaredType declared) || !(declared.asElement() instanceof TypeElement type) ||
            nameStart>=nameEnd) return null;
        var names=task.getElements().getAllMembers(type).stream().filter(ExecutableElement.class::isInstance)
            .map(element -> element.getSimpleName().toString())
            .filter(name -> !name.equals(prefix) && name.startsWith(prefix)).distinct().limit(13).toList();
        return names.size()>12 ? null : new CallCompletion(false,names);
    }

    private Patch wrapCallArgument(String source,Parsed parsed,int caret) throws Exception {
        int floor=lineStart(source,caret),limit=lineEnd(source,caret);
        if (parsed.errors.isEmpty() || parsed.errors.stream().noneMatch(error ->
                error.getPosition()>=floor && error.getPosition()<=limit)) return null;
        int nameStart=caret;
        while (nameStart>floor && Character.isJavaIdentifierPart(source.charAt(nameStart-1))) nameStart--;
        if (nameStart==caret || !Character.isJavaIdentifierStart(source.charAt(nameStart))) return null;
        String prefix=source.substring(nameStart,caret);
        SourceToken first=sourceToken(source,caret,limit),last=first;
        if (first==null || first.text.equals("(") || first.text.equals(";") || first.text.equals("{")) return null;
        for (int at=first.end;at<limit;) {
            var token=sourceToken(source,at,limit);
            if (token==null) break;
            last=token;
            at=token.end;
        }
        boolean semicolon=last.text.equals(";");
        int end=last.end,expressionEnd=semicolon ? last.start : end;
        while (expressionEnd>first.start && Character.isWhitespace(source.charAt(expressionEnd-1))) expressionEnd--;
        if (expressionEnd<=first.start ||
            trivia(source,caret,first.start).firstComment>=0 ||
            !TRAILING_COMMENT.matcher(source.substring(end,limit)).matches()) return null;
        // An ordinary declaration/assignment missing only its terminator follows the original completion path.
        if (!semicolon && parse(source.substring(0,end)+";"+source.substring(end)).errors.isEmpty()) return null;
        String argument=source.substring(first.start,expressionEnd);
        String suffix=source.substring(expressionEnd,semicolon ? end-1 : end);
        String replacement=prefix+"("+argument+")"+suffix+";";
        var patch=new Patch(nameStart,end,replacement,nameStart+replacement.length(),nameStart+replacement.length());
        int argumentStart=caret+1;
        var plan=wrappedCall(apply(source,patch),nameStart,caret,argumentStart,argumentStart+argument.length(),prefix);
        if (plan==null) return null;
        if (plan.resolved) return patch;
        Patch winner=null;
        for (String name : plan.names) {
            replacement=name+"("+argument+")"+suffix+";";
            var option=new Patch(nameStart,end,replacement,nameStart+replacement.length(),nameStart+replacement.length());
            int nameEnd=nameStart+name.length();
            var checked=wrappedCall(apply(source,option),nameStart,nameEnd,nameEnd+1,nameEnd+1+argument.length(),name);
            if (checked!=null && checked.resolved) {
                if (winner!=null) return null;
                winner=option;
            }
        }
        return winner;
    }

    private Patch complete(String original,Parsed parsed,int caret,String indent) throws Exception {
        if (!completionCodePosition(original,caret)) return null;
        var wrapped=wrapCallArgument(original,parsed,caret);
        if (wrapped!=null) return wrapped;
        String source=original;
        int active=caret;
        if (parsed.errors.isEmpty() && swallowedLambdaStatement(source,parsed,caret)) {
            var block=completeBlock(source,caret,lineStart(source,caret),lineEnd(source,caret),indent);
            if (block!=null) return block;
        }
        var initial=parsed;
        for (int round=0;!parsed.errors.isEmpty() && round<4;round++) {
            int start=lineStart(source,active),end=lineEnd(source,active);
            var block=completeBlock(source,active,start,end,indent);
            if (block!=null) return minimal(original,apply(source,block),block.active);
            int position=-1;
            String token=null;
            for (var error:parsed.errors) {
                long offset=error.getPosition();
                if (offset<start || offset>source.length() || !Set.of("compiler.err.expected","compiler.err.expected2").contains(error.getCode())) continue;
                String candidate=PUNCTUATION.get(error.getMessage(Locale.ROOT));
                if (candidate==null || offset>end && !sameCompletionExpression(parsed,active,(int)offset)) continue;
                if (position==offset && !token.equals(candidate)) return null;
                if (position>=0 && position<offset) continue;
                position=(int) offset;
                token=candidate;
            }
            if (position<0) return null;
            if (!token.equals(";")) {
                int next=position;
                while (next<source.length() && Character.isWhitespace(source.charAt(next))) next++;
                if (next>position && next<source.length() && source.charAt(next)==';' &&
                    (next<=end || sameCompletionExpression(parsed,active,next))) position=next;
            }
            source=source.substring(0,position)+token+source.substring(position);
            if (active>=position) active++;
            parsed=parse(source);
        }
        if (!parsed.errors.isEmpty()) return null;
        int[] target={-1,-1};
        var checked=parsed;
        var buffer=source;
        int where=active;
        new TreePathScanner<Void,Void>() {
            @Override public Void scan(Tree tree,Void unused) {
                if (tree==null) return null;
                var parent=getCurrentPath()==null ? null : getCurrentPath().getLeaf();
                int begin=checked.start(tree),end=checked.end(tree);
                if (begin>=0 && end>begin && begin<=where && where<=end && end<=buffer.length() &&
                    buffer.charAt(end-1)==';' && hasTerminator(tree,parent) &&
                    (target[0]<0 || end-begin<=target[1]-target[0])) {
                    target[0]=begin;
                    target[1]=end;
                }
                return super.scan(tree,unused);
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

    private static boolean completionCodePosition(String source,int caret) {
        for (int at=0;at<caret;) {
            if (source.startsWith("//",at)) {
                int end=lineEnd(source,at);
                if (caret<=end) return false;
                at=end+1;
            } else if (source.startsWith("/*",at)) {
                int close=source.indexOf("*/",at+2);
                if (close<0 || caret<close+2) return false;
                at=close+2;
            } else if (source.charAt(at)=='"' || source.charAt(at)=='\'') {
                var token=sourceToken(source,at,source.length());
                if (caret<token.end) return false;
                at=token.end;
            } else at++;
        }
        return true;
    }

    private static boolean swallowedLambdaStatement(String source,Parsed parsed,int caret) {
        boolean[] matched={false};
        int headerEnd=lineEnd(source,caret);
        new TreePathScanner<Void,Void>() {
            @Override public Void visitLambdaExpression(LambdaExpressionTree node,Void unused) {
                var parent=getCurrentPath().getParentPath();
                int bodyStart=parsed.start(node.getBody());
                if (parent.getLeaf() instanceof VariableTree local && local.getInitializer()==node &&
                    parent.getParentPath().getLeaf() instanceof BlockTree && parsed.start(local)<=caret &&
                    parsed.start(node)<=headerEnd && bodyStart>headerEnd &&
                    node.getBody() instanceof MethodInvocationTree call && call.getMethodSelect() instanceof MemberSelectTree select &&
                    select.getExpression() instanceof IdentifierTree receiver && receiver.getName().contentEquals(local.getName()) &&
                    leadingIndent(source,caret).equals(leadingIndent(source,bodyStart))) {
                    // A same-indent call on the local itself cannot be its lambda initializer.
                    matched[0]=true;
                }
                return matched[0] ? null : super.visitLambdaExpression(node,unused);
            }
        }.scan(parsed.unit,null);
        return matched[0];
    }

    private static boolean hasTerminator(Tree node,Tree parent) {
        if (node instanceof PackageTree || node instanceof ImportTree || node instanceof DirectiveTree) return true;
        if (node instanceof MethodTree method && parent instanceof ClassTree) return method.getBody()==null;
        if (node instanceof VariableTree && parent instanceof ClassTree) return true;
        return node instanceof StatementTree && node.getKind()!=Tree.Kind.EMPTY_STATEMENT &&
                (parent instanceof BlockTree || parent instanceof CaseTree row && row.getStatements()!=null);
    }

    private static boolean sameCompletionExpression(Parsed parsed,int caret,int diagnostic) {
        boolean[] matches={false};
        new TreeScanner<Void,Void>() {
            @Override public Void scan(Tree tree,Void unused) {
                if (tree==null || matches[0]) return null;
                int start=parsed.start(tree),end=parsed.end(tree);
                if ((tree instanceof ReturnTree || tree instanceof ThrowTree || tree instanceof VariableTree || tree instanceof DirectiveTree ||
                        tree instanceof ExpressionStatementTree || tree instanceof AssertTree || tree instanceof YieldTree) &&
                        start>=0 && start<=caret && diagnostic<=end) matches[0]=true;
                return super.scan(tree,unused);
            }
        }.scan(parsed.unit,null);
        return matches[0];
    }

    private Patch completeBlock(String source,int caret,int start,int end,String indent) throws Exception {
        if (caret<start || caret>end) return null;
        var headEnds=new LinkedHashSet<Integer>();
        headEnds.add(end);
        for (int index=start;index+1<end;index++) {
            if (source.charAt(index)=='/' && (source.charAt(index+1)=='/' || source.charAt(index+1)=='*') &&
                    TRAILING_COMMENT.matcher(source.substring(index,end)).matches()) headEnds.add(index);
        }
        for (int stop:headEnds) {
            String head=source.substring(start,stop).stripTrailing();
            int at=start+head.length();
            if (caret>at || head.isBlank()) continue;
            var header=completeHeader(source,start,at,end,indent);
            if (header!=null) return header;
            if (head.endsWith(")") || head.endsWith("->") || BODY_HEADER.matcher(head).find()) {
                Patch patch=insertBody(source,at,end,indent,"","",false);
                if (patch!=null) return patch;
                if (head.endsWith("->") || head.stripLeading().matches(".*\\bswitch\\s*\\(.*")) {
                    patch=insertBody(source,at,end,indent,"",";",false);
                    if (patch!=null) return patch;
                }
            }
            var first=sourceToken(source,start,at);
            if (first==null || !Set.of("case","default").contains(first.text) || head.endsWith(":") || head.endsWith("->")) continue;
            Patch patch=insertLabel(source,at,end,indent);
            if (patch!=null) return patch;
            patch=insertBody(source,at,end,indent," ->","",true);
            if (patch!=null) return patch;
        }
        return null;
    }

    private Patch completeHeader(String source,int start,int at,int end,String indent) throws Exception {
        var tokens=new ArrayList<SourceToken>();
        for (int index=start;index<at;) {
            var token=sourceToken(source,index,at);
            if (token==null) break;
            tokens.add(token);
            index=token.end;
        }
        if (tokens.isEmpty() || tokens.getLast().end!=at) return null;
        var empty=completeEmptyControl(source,tokens,at,end,indent);
        if (empty!=null) return empty;

        var opener=unfinishedParenthesis(source,at);
        if (opener==null) return null;
        var next=sourceToken(source,end,source.length());
        if (next!=null && next.text.equals(";")) return null;
        if (next!=null && !next.text.equals("}")) {
            var close=new Patch(at,at,")",at+1,at+1);
            // Inserting a body could turn existing code into a sibling rather than preserve the attached statement.
            if (parse(apply(source,close)).errors.isEmpty()) return close;
        }
        var body=insertBody(source,at,end,indent,")","",false);
        if (body==null && opener.preceding.equals("switch")) {
            body=insertBody(source,at,end,indent,")",";",false);
        }
        return body;
    }

    private static Delimiter unfinishedParenthesis(String source,int limit) {
        var open=new ArrayDeque<Delimiter>();
        String previous="";
        for (int at=0;at<limit;) {
            var token=sourceToken(source,at,limit);
            if (token==null) break;
            String text=token.text;
            if (text.length()==1) {
                char symbol=text.charAt(0);
                if ("([{".indexOf(symbol)>=0) open.addLast(new Delimiter(symbol,previous));
                int closing=")]}".indexOf(symbol);
                if (closing>=0 && (open.isEmpty() || open.removeLast().opening!="([{".charAt(closing))) return null;
            }
            previous=text;
            at=token.end;
        }
        var last=open.peekLast();
        return last!=null && last.opening=='('?last:null;
    }

    private Patch completeEmptyControl(String source,List<SourceToken> tokens,int at,int end,String indent) throws Exception {
        int first=tokens.getFirst().text.equals("}")?1:0;
        if (first<tokens.size() && tokens.get(first).text.equals("else")) first++;
        if (first>=tokens.size()) return null;
        var remaining=tokens.subList(first,tokens.size());
        String probe=EMPTY_CONTROL_PROBES.get(remaining.getFirst().text);
        if (probe==null) return null;
        String delimiters;
        int condition;
        if (remaining.size()==1) {
            delimiters=" ()";
            condition=at+2;
        } else if (remaining.size()==2 && remaining.get(1).text.equals("(")) {
            delimiters=")";
            condition=at;
        } else if (remaining.size()==3 && remaining.get(1).text.equals("(") && remaining.get(2).text.equals(")")) {
            delimiters="";
            condition=remaining.get(2).start;
        } else return null;
        var conditionProbe=new HeaderProbe(condition,probe);
        var existing=new Patch(at,at,delimiters,condition,condition);
        var next=sourceToken(source,end,source.length());
        if (next!=null && !next.text.equals("}")) {
            String headerIndent=leadingIndent(source,at), nextIndent=leadingIndent(source,next.start);
            boolean explicitBody=Set.of("{",";").contains(next.text) ||
                nextIndent.startsWith(headerIndent) && nextIndent.length()>headerIndent.length();
            if (explicitBody && parse(conditionProbe.apply(apply(source,existing))).errors.isEmpty()) {
                return delimiters.isEmpty()?null:existing;
            }
        }
        var body=insertBody(source,at,end,indent,delimiters,"",false,conditionProbe);
        if (body!=null || delimiters.isEmpty()) return body;
        return parse(conditionProbe.apply(apply(source,existing))).errors.isEmpty()?existing:null;
    }

    private Patch insertLabel(String source,int at,int end,String indent) throws Exception {
        String nextLine=newline(source,end)+leadingIndent(source,at)+indent;
        String text=":"+source.substring(at,end)+nextLine;
        int cursor=at+text.length();
        int labelEnd=at+1;
        var patch=new Patch(at,end,text,cursor,cursor);
        var edited=apply(source,patch);
        var checked=parse(edited);
        if (!checked.errors.isEmpty()) return null;
        boolean[] verified={false};
        new TreePathScanner<Void,Void>() {
            @Override public Void visitCase(CaseTree node,Void unused) {
                if (node.getCaseKind()==CaseTree.CaseKind.STATEMENT && sameCaseStyle(getCurrentPath()) &&
                    !node.getLabels().isEmpty() && checked.end(node.getLabels().getLast())==at &&
                    checked.start(node)<at && checked.end(node)>=labelEnd) verified[0]=true;
                return super.visitCase(node,unused);
            }
        }.scan(checked.unit,null);
        return verified[0]?patch:null;
    }

    private static boolean sameCaseStyle(TreePath path) {
        var kind=((CaseTree) path.getLeaf()).getCaseKind();
        var cases=switch (path.getParentPath().getLeaf()) {
            case SwitchTree statement -> statement.getCases();
            case SwitchExpressionTree expression -> expression.getCases();
            default -> List.<CaseTree>of();
        };
        return !cases.isEmpty() && cases.stream().allMatch(item -> item.getCaseKind()==kind);
    }

    private Patch insertBody(String source,int at,int end,String indent,String beforeBrace,String terminator,
                             boolean switchRule) throws Exception {
        return insertBody(source,at,end,indent,beforeBrace,terminator,switchRule,null);
    }

    private Patch insertBody(String source,int at,int end,String indent,String beforeBrace,String terminator,
                             boolean switchRule,HeaderProbe probe) throws Exception {
        String prefix=leadingIndent(source,at);
        var patch=bodyPatch(source,at,end,indent,beforeBrace,terminator,prefix,probe);
        int probeLength=probe==null ? 0 : probe.text.length();
        int opening=at+beforeBrace.length()+1+probeLength;
        int close=at+patch.text.length()-terminator.length()+probeLength;
        String candidate=apply(source,patch);
        if (probe!=null) {
            // Verify an empty condition's structure without writing a fabricated expression into the document.
            candidate=probe.apply(candidate);
        }
        var checked=parse(candidate);
        if (!checked.errors.isEmpty()) return null;
        int[] ownerStart={-1};
        new TreePathScanner<Void,Void>() {
            @Override public Void visitBlock(BlockTree node,Void unused) {
                var owner=getCurrentPath().getParentPath();
                var parent=owner.getLeaf();
                int nodeStart=checked.start(node);
                if (checked.end(node)==close && nodeStart==opening) {
                    if (parent instanceof CaseTree rule && terminator.isEmpty() && rule.getCaseKind()==CaseTree.CaseKind.RULE &&
                        rule.getBody()==node && sameCaseStyle(owner)) ownerStart[0]=checked.start(parent);
                    if (!switchRule && parent instanceof LambdaExpressionTree lambda && lambda.getBody()==node) {
                        ownerStart[0]=checked.start(parent);
                    }
                }
                if (switchRule || ownerStart[0]>=0) return super.visitBlock(node,unused);
                if (terminator.isEmpty() && checked.end(node)==close && nodeStart>=0) {
                    boolean staticBody=parent instanceof ClassTree && node.isStatic() && nodeStart<at &&
                        source.substring(nodeStart,at).strip().equals("static");
                    boolean compatible=nodeStart==opening && BLOCK_HEADS.contains(parent.getKind());
                    if (parent instanceof MethodTree method) {
                        var modifiers=method.getModifiers().getFlags();
                        var declaring=owner.getParentPath().getLeaf().getKind();
                        compatible=compatible && !modifiers.contains(Modifier.ABSTRACT) && !modifiers.contains(Modifier.NATIVE) &&
                            declaring!=Tree.Kind.ANNOTATION_TYPE && (declaring!=Tree.Kind.INTERFACE ||
                            modifiers.contains(Modifier.DEFAULT) || modifiers.contains(Modifier.STATIC) || modifiers.contains(Modifier.PRIVATE));
                    }
                    if (staticBody) ownerStart[0]=nodeStart;
                    if (compatible) ownerStart[0]=checked.start(parent);
                }
                return super.visitBlock(node,unused);
            }

            @Override public Void visitClass(ClassTree node,Void unused) {
                if (!switchRule && terminator.isEmpty() && node.getSimpleName().length()>0 && checked.start(node)<at && checked.end(node)==close &&
                        node.getMembers().stream().allMatch(member -> checked.end(member)<=at)) ownerStart[0]=checked.start(node);
                return super.visitClass(node,unused);
            }

            @Override public Void visitSwitch(SwitchTree node,Void unused) {
                if (!switchRule && terminator.isEmpty() && checked.start(node)<at && checked.end(node)==close && node.getCases().isEmpty()) {
                    ownerStart[0]=checked.start(node);
                }
                return super.visitSwitch(node,unused);
            }

            @Override public Void visitSwitchExpression(SwitchExpressionTree node,Void unused) {
                if (!switchRule && checked.start(node)<at && checked.end(node)==close && node.getCases().isEmpty()) {
                    ownerStart[0]=checked.start(node);
                }
                return super.visitSwitchExpression(node,unused);
            }
        }.scan(checked.unit,null);
        if (ownerStart[0]<0 || ownerStart[0]>=at) return null;
        String ownerIndent=leadingIndent(source,ownerStart[0]);
        return ownerIndent.equals(prefix)?patch:bodyPatch(source,at,end,indent,beforeBrace,terminator,ownerIndent,probe);
    }

    private static Patch bodyPatch(String source,int at,int end,String indent,String beforeBrace,String terminator,
                                   String prefix,HeaderProbe probe) {
        String eol=newline(source,end), trailing=source.substring(at,end);
        String head=beforeBrace+" {"+trailing+eol+prefix+indent;
        String body=head+eol+prefix+"}"+terminator;
        int cursor=probe==null ? at+head.length() : probe.position;
        return new Patch(at,end,body,cursor,cursor);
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
