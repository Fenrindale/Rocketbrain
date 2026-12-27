import java.util.ArrayDeque;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.List;
import java.util.TreeSet;

/**
 * Reads a Java file into a tree that holds every token and comment. It never fails: what doesn't fit stands in a part of the kind ERROR, and the reading goes on behind it.
 * The finished parts lie in one list; a rule remembers where its own begin (mark) and folds them into one part (fold).
 */
final class Parser {
  private final String text; private final List<Node> tokens; private final Lexer lexer; private final ArrayList<Node> parts = new ArrayList<>(); private final TreeSet<Integer> lacks = new TreeSet<>(); private int at;

  private Parser(String text) { this.text = text; lexer = new Lexer(text); tokens = lexer.tokens; }
  static Node parse(String text) {
    Parser p = new Parser(text); p.file(); Node file = new Node(Kind.FILE, p.parts.isEmpty() ? List.of(p.tokens.getLast()) : p.parts); if (p.parts.isEmpty()) file.children.clear();
    file.start = 0; file.end = text.length(); new Remarks(text, p.lexer, file).place(); p.number(file); return file;
  }
  private void number(Node node) { Integer lack = lacks.higher(node.start); node.isBroken = lack != null && lack <= node.end; if (node.children != null) for (int i = 0; i < node.children.size(); i++) { Node child = node.children.get(i); child.index = i; number(child); } if (node.children != null) neighbours(node.children); }
  private static void neighbours(List<Node> children) {
    Node code = null; for (Node n : children) { n.previousCode = code; if (!n.kind.isComment()) code = n; }
    code = null; for (Node n : children.reversed()) { n.nextCode = code; if (!n.kind.isComment()) code = n; }
  }

  // The tokens.
  private Kind now() { return tokens.get(at).kind; }
  private Kind peek(int more) { return tokens.get(Math.min(at + more, tokens.size() - 1)).kind; }
  private boolean is(Kind kind) { return tokens.get(at).kind == kind; }
  private boolean isWord(String word) { return isWord(at, word); }
  private boolean isWord(int i, String word) { if (i >= tokens.size()) return false; Node t = tokens.get(i); return t.kind == Kind.IDENTIFIER && t.end - t.start == word.length() && text.startsWith(word, t.start); }
  private boolean isBeside(int i) { return i > 0 && i < tokens.size() && tokens.get(i - 1).end == tokens.get(i).start; }
  private void take() { if (!is(Kind.END)) parts.add(tokens.get(at++)); }
  private void takeAs(Kind kind) { Node t = tokens.get(at++); parts.add(new Node(kind, t.start, t.end)); }
  private void takeAs(Kind kind, int count) { Node from = tokens.get(at), to = tokens.get(at + count - 1); at += count; parts.add(new Node(kind, from.start, to.end)); }
  private boolean take(Kind kind) { if (!is(kind)) return false; take(); return true; }
  /** Something lacks behind the token before. */
  private void lack() { if (at > 0) lacks.add(tokens.get(at - 1).end); }
  /** Takes a token that must stand here. */
  private boolean need(Kind kind) { if (take(kind)) return true; lack(); return false; }
  /** An expression that must stand here. */
  private void needExpression() { int mark = mark(); expression(); if (parts.size() == mark) lack(); }
  /** An expression that may begin with an operator, because its left side isn't typed yet. */
  private void openExpression() { int mark = mark(); expression(); if (parts.size() > mark) return; lack(); binaryRest(mark, 1); conditionalRest(mark); assignmentRest(mark); }

  // The parts.
  private int mark() { return parts.size(); }
  private void fold(int mark, Kind kind) { if (mark == parts.size()) return; List<Node> own = parts.subList(mark, parts.size()); Node node = new Node(kind, own); own.clear(); parts.add(node); }
  /** One token that stands where nothing can; the signs of one operator stay together. */
  private void skip() { int mark = mark(); if (is(Kind.GT)) takeJoined(joined()); else take(); fold(mark, Kind.ERROR); lack(); }

  // The file.
  private void file() {
    int mark = mark();
    if (isPackage()) { modifiers(); take(); if (is(Kind.IDENTIFIER)) reference(false); take(Kind.SEMICOLON); fold(mark, Kind.PACKAGE_STATEMENT); }
    while (is(Kind.SEMICOLON) && isBeforeImport()) take(); mark = mark(); while (is(Kind.IMPORT) || is(Kind.SEMICOLON) && isBeforeImport()) if (is(Kind.IMPORT)) importStatement(); else take(); fold(mark, Kind.IMPORT_LIST);
    if (isModule()) { module(); while (!is(Kind.END)) skip(); return; }
    mark = mark();
    while (!is(Kind.END)) { if (is(Kind.IMPORT)) importStatement(); else if (is(Kind.RBRACE)) skip(); else member(Kind.CLASS); }
    // A file without a class around its members.
    for (int i = mark; i < parts.size(); i++) if (parts.get(i).is(Kind.METHOD, Kind.FIELD, Kind.INITIALIZER)) {
      if (parts.get(i).code().kind == Kind.ERROR) continue; int first = mark; while (first < parts.size() && !parts.get(first).is(Kind.METHOD, Kind.FIELD, Kind.INITIALIZER, Kind.CLASS_DECLARATION)) first++; fold(first, Kind.IMPLICIT_CLASS); break; }
  }
  private boolean isPackage() { int i = at; while (tokens.get(i).kind == Kind.AT) { i = annotationEnd(i); if (i < 0) return false; } return tokens.get(i).kind == Kind.PACKAGE; }
  private boolean isModule() { int i = at; while (tokens.get(i).kind == Kind.AT) { i = annotationEnd(i); if (i < 0) return false; } if (isWord(i, "open") && isWord(i + 1, "module")) i++; return isWord(i, "module") && i + 1 < tokens.size() && tokens.get(i + 1).kind == Kind.IDENTIFIER; }
  private boolean isBeforeImport() { int more = 0; while (peek(more) == Kind.SEMICOLON) more++; return peek(more) == Kind.IMPORT; }
  private void importStatement() {
    int mark = mark(); take(); Kind kind = Kind.IMPORT_STATEMENT;
    if (isWord("module") && peek(1) == Kind.IDENTIFIER) { takeAs(Kind.MODULE); moduleName(); take(Kind.SEMICOLON); fold(mark, Kind.IMPORT_MODULE_STATEMENT); return; }
    if (take(Kind.STATIC)) kind = Kind.IMPORT_STATIC_STATEMENT;
    if (is(Kind.IDENTIFIER)) { int name = mark(); take(); fold(name, Kind.REFERENCE); while (is(Kind.DOT) && peek(1) == Kind.IDENTIFIER) { take(); take(); fold(name, Kind.REFERENCE); } if (take(Kind.DOT)) take(Kind.STAR); if (kind == Kind.IMPORT_STATEMENT && is(Kind.IDENTIFIER) && isNameBefore(Kind.SEMICOLON) && text.substring(tokens.get(at - 1).end, tokens.get(at).start).indexOf('\n') < 0) { int rest = mark(); while (!is(Kind.SEMICOLON)) take(); fold(rest, Kind.ERROR); } }
    take(Kind.SEMICOLON); fold(mark, kind);
  }
  private void moduleName() { int mark = mark(); while (is(Kind.IDENTIFIER) || is(Kind.DOT)) take(); fold(mark, Kind.MODULE_REFERENCE); }
  private void module() {
    int mark = mark(); while (is(Kind.AT)) annotation(); if (isWord("open")) takeAs(Kind.OPEN); fold(mark, Kind.MODIFIER_LIST); takeAs(Kind.MODULE); moduleName(); if (!take(Kind.LBRACE)) { fold(mark, Kind.MODULE_DECLARATION); return; }
    while (!is(Kind.END) && !is(Kind.RBRACE)) {
      int from = mark();
      if (isWord("requires")) { takeAs(Kind.REQUIRES); int own = mark(); while (is(Kind.STATIC) || isWord("transitive") && peek(1) != Kind.SEMICOLON && peek(1) != Kind.DOT) if (is(Kind.STATIC)) take(); else takeAs(Kind.TRANSITIVE); fold(own, Kind.MODIFIER_LIST); moduleName(); take(Kind.SEMICOLON); fold(from, Kind.REQUIRES_STATEMENT); }
      else if (isWord("exports") || isWord("opens")) {
        boolean isExport = isWord("exports"); takeAs(isExport ? Kind.EXPORTS : Kind.OPENS); if (is(Kind.IDENTIFIER)) reference(false); if (isWord("to")) { takeAs(Kind.TO); do moduleName(); while (take(Kind.COMMA)); }
        take(Kind.SEMICOLON); fold(from, isExport ? Kind.EXPORTS_STATEMENT : Kind.OPENS_STATEMENT); }
      else if (isWord("uses")) { takeAs(Kind.USES); if (is(Kind.IDENTIFIER)) reference(false); take(Kind.SEMICOLON); fold(from, Kind.USES_STATEMENT); }
      else if (isWord("provides")) {
        takeAs(Kind.PROVIDES); if (is(Kind.IDENTIFIER)) reference(false); int list = mark(); if (isWord("with")) { takeAs(Kind.WITH); do if (is(Kind.IDENTIFIER)) reference(false); while (take(Kind.COMMA)); } fold(list, Kind.PROVIDES_WITH_LIST);
        take(Kind.SEMICOLON); fold(from, Kind.PROVIDES_STATEMENT); }
      else skip();
    }
    take(Kind.RBRACE); fold(mark, Kind.MODULE_DECLARATION);
  }

  // Declarations.
  /** The modifiers and annotations before a declaration. */
  private boolean modifiers() {
    int mark = mark();
    while (true) {
      if (is(Kind.AT) && peek(1) != Kind.INTERFACE) annotation();
      else if (is(Kind.DEFAULT) && (peek(1) == Kind.COLON || peek(1) == Kind.ARROW)) break;
      else if (now().isModifier() && !(is(Kind.SYNCHRONIZED) && peek(1) == Kind.LPAREN)) take();
      else if (isWord("sealed") && isDeclared(1)) takeAs(Kind.SEALED);
      else if (isWord("non") && peek(1) == Kind.MINUS && isWord(at + 2, "sealed") && isBeside(at + 1) && isBeside(at + 2)) takeAs(Kind.NON_SEALED, 3);
      else break;
    }
    boolean any = parts.size() > mark; fold(mark, Kind.MODIFIER_LIST); return any;
  }
  private boolean isDeclared(int more) { Kind next = peek(more); return next.isModifier() || next == Kind.CLASS || next == Kind.INTERFACE || next == Kind.AT || isWord(at + more, "record") || isWord(at + more, "non"); }
  private void annotation() {
    int mark = mark(); take(); if (is(Kind.IDENTIFIER)) reference(false);
    if (is(Kind.LPAREN)) {
      int list = mark(); take();
      while (!is(Kind.RPAREN) && !is(Kind.END) && !is(Kind.SEMICOLON) && !is(Kind.RBRACE)) {
        int pair = mark(); if (is(Kind.IDENTIFIER) && peek(1) == Kind.EQ) { take(); take(); } int value = mark(); annotationValue(); if (parts.size() == value) { if (now().isKeyword()) { lack(); fold(pair, Kind.NAME_VALUE_PAIR); break; } if (parts.size() == pair) { skip(); continue; } } fold(pair, Kind.NAME_VALUE_PAIR);
        if (!take(Kind.COMMA) && !is(Kind.RPAREN)) { if (isEdge() || now().isKeyword() || is(Kind.AT) && isBroken(at - 1)) break; if (is(Kind.IDENTIFIER)) continue; skip(); }
      }
      need(Kind.RPAREN); fold(list, Kind.ANNOTATION_ARGUMENTS);
    }
    fold(mark, Kind.ANNOTATION);
  }
  private void annotationValue() {
    if (is(Kind.AT)) annotation(); else if (!is(Kind.LBRACE)) conditional();
    else { int mark = mark(); take(); while (!is(Kind.RBRACE) && !is(Kind.END) && !is(Kind.SEMICOLON)) { int own = mark(); annotationValue(); if (parts.size() == own && !is(Kind.COMMA)) { skip(); continue; } take(Kind.COMMA); } take(Kind.RBRACE); fold(mark, Kind.ANNOTATION_ARRAY); }
  }
  /** A token that an unfinished list must not swallow. */
  private boolean isEdge() { return is(Kind.SEMICOLON) || is(Kind.LBRACE) || is(Kind.RBRACE) || is(Kind.END); }

  private boolean isClass() {
    return is(Kind.CLASS) || is(Kind.INTERFACE) || is(Kind.ENUM) || is(Kind.AT) && peek(1) == Kind.INTERFACE || isWord("record") && peek(1) == Kind.IDENTIFIER && (peek(2) == Kind.LPAREN || peek(2) == Kind.LT);
  }
  /** A member of a class of a kind: CLASS, ENUM, RECORD or AT (an annotation). */
  private void member(Kind around) {
    if (is(Kind.SEMICOLON)) { take(); return; }
    int mark = mark(); boolean any = modifiers();
    if (isClass()) { classDeclaration(mark); return; }
    if (is(Kind.LBRACE)) { codeBlock(); fold(mark, Kind.INITIALIZER); return; }
    boolean isGeneric = is(Kind.LT); if (isGeneric) { typeParameters(); if (now().isModifier() || is(Kind.AT) && typeEnd(at) < 0 || isClass()) { fold(mark, Kind.ERROR); return; } }
    if (is(Kind.IDENTIFIER) && (peek(1) == Kind.LPAREN || peek(1) == Kind.LBRACE)) { take(); methodRest(mark, around); return; }
    int typeAt = at; if (!is(Kind.QUEST) && type()) {
      if (is(Kind.IDENTIFIER) && !(isBroken(at - 1) && isTypeOfNext(at))) { if (peek(1) == Kind.LPAREN) { take(); methodRest(mark, around); return; } variables(mark, Kind.FIELD); return; }
      else if (is(Kind.LPAREN) && at == typeAt + 1) { methodRest(mark, around); return; }
      if (parts.size() > mark) { boolean isOpen = !take(Kind.SEMICOLON); fold(mark, Kind.FIELD); if (is(Kind.LPAREN) || is(Kind.EQ)) skip();
        // The annotations below a type without a name are its own.
        if (isOpen && is(Kind.AT) && peek(1) != Kind.INTERFACE && isBroken(at - 1)) { int own = mark(); while (is(Kind.AT) && peek(1) != Kind.INTERFACE) annotation(); fold(own, Kind.MODIFIER_LIST); fold(own, Kind.FIELD); }
        return; }
    }
    if (parts.size() > mark) { fold(mark, Kind.ERROR); if (!any && !isGeneric) return; }
    if (at == typeAt && !is(Kind.RBRACE) && !is(Kind.END)) skip();
  }
  /** An annotation on the next line that no type follows. */
  private boolean isOfNext() { return is(Kind.AT) && isBroken(at - 1) && typeEnd(at) < 0; }
  private boolean isTypeOfNext(int i) { int behind = typeEnd(i); return behind > 0 && tokens.get(behind).kind == Kind.IDENTIFIER; }
  private void methodRest(int mark, Kind around) {
    Kind kind = around == Kind.AT ? Kind.ANNOTATION_METHOD : Kind.METHOD; if (is(Kind.LPAREN)) parameters(true); while (is(Kind.LBRACKET)) { take(); take(Kind.RBRACKET); }
    if (is(Kind.THROWS)) references(Kind.THROWS_LIST);
    if (is(Kind.DEFAULT)) { take(); annotationValue(); }
    if (is(Kind.IDENTIFIER) && !isBroken(at - 1)) { int names = mark(); while (is(Kind.IDENTIFIER) || is(Kind.COMMA) && peek(1) == Kind.IDENTIFIER) take(); fold(names, Kind.ERROR); lack(); }
    if (is(Kind.LBRACE)) codeBlock(); else need(Kind.SEMICOLON);
    fold(mark, kind);
  }
  /** "a, b[] = 1;": a part for each variable, the first holds the modifiers and the type, the last the semicolon. */
  /** Does a new line begin behind this token? */
  private boolean isBroken(int i) { return i + 1 < tokens.size() && text.substring(tokens.get(i).end, tokens.get(i + 1).start).indexOf('\n') >= 0; }
  private void variables(int mark, Kind kind) {
    while (true) {
      take(Kind.IDENTIFIER); while (is(Kind.LBRACKET) || is(Kind.AT) && isDimension()) if (is(Kind.AT)) annotation(); else { take(); need(Kind.RBRACKET); }
      if (take(Kind.EQ)) { if (is(Kind.LBRACE)) arrayInitializer(); else needExpression(); }
      // Behind a new line a type and a name are the next parameter of a method that stands in another one.
      int behind = kind == Kind.LOCAL_VARIABLE && is(Kind.COMMA) && isBroken(at) ? typeEnd(at + 1) : -1; boolean isApart = behind > 0 && (tokens.get(behind).kind == Kind.IDENTIFIER || tokens.get(behind).kind == Kind.ELLIPSIS), isMore = is(Kind.COMMA) && peek(1) == Kind.IDENTIFIER && !isApart; if (!isMore) need(Kind.SEMICOLON); fold(mark, kind); if (!isMore) { if (kind == Kind.LOCAL_VARIABLE && is(Kind.COMMA) && (isApart || peek(1).isPrimitive() || peek(1).isModifier() || peek(1) == Kind.AT)) take(); return; } take(); mark = mark();
    }
  }
  private void classDeclaration(int mark) {
    Kind own = isWord("record") ? Kind.RECORD : is(Kind.INTERFACE) ? Kind.CLASS : now(); boolean isRecord = own == Kind.RECORD; if (is(Kind.AT)) take(); if (isRecord) takeAs(Kind.RECORD); else take(); take(Kind.IDENTIFIER);
    if (is(Kind.LT)) typeParameters(); if (is(Kind.LPAREN) && isRecord) parameters(false);
    while (true) { if (is(Kind.EXTENDS)) references(Kind.EXTENDS_LIST); else if (is(Kind.IMPLEMENTS)) references(Kind.IMPLEMENTS_LIST); else if (isWord("permits")) references(Kind.PERMITS_LIST); else if (is(Kind.IDENTIFIER) && isNameBefore(Kind.LBRACE, Kind.EXTENDS, Kind.IMPLEMENTS)) skip(); else if (is(Kind.COMMA) && parts.getLast().kind == Kind.ERROR) skip(); else break; }
    classBody(own); fold(mark, Kind.CLASS_DECLARATION);
  }
  /** Is a name the next word behind modifiers? In an enum it is a constant, whatever follows; "private" and "protected" begin another member. */
  private boolean isConstant() {
    if (is(Kind.PRIVATE) || is(Kind.PROTECTED)) return false; int i = at;
    while (true) { Kind k = tokens.get(i).kind; if (k == Kind.AT && tokens.get(i + 1).kind != Kind.INTERFACE) i = annotationEnd(i); else if (k.isModifier()) i++; else break; if (i < 0) return false; }
    return tokens.get(i).kind == Kind.IDENTIFIER && !isSealed(i);
  }
  /** A name behind the constants of an enum that begins no member. */
  private boolean isAstray(int i) { return i >= 0 && tokens.get(i).kind == Kind.IDENTIFIER && tokens.get(i + 1).kind != Kind.LPAREN && tokens.get(i + 1).kind != Kind.LBRACE && !isTypeOfNext(i) && !isSealed(i); }
  /** Do "sealed" or "non-sealed" stand before a class here? */
  private boolean isSealed(int i) { Kind behind = tokens.get(i + 1).kind; return isWord(i, "sealed") && (behind.isModifier() || behind == Kind.CLASS || behind == Kind.INTERFACE) || isWord(i, "non") && behind == Kind.MINUS; }
  private void classBody(Kind own) {
    if (!take(Kind.LBRACE)) return;
    if (own == Kind.ENUM) {
      while (is(Kind.COMMA) || isConstant()) {
        if (take(Kind.COMMA)) continue; int mark = mark(); modifiers();
        take(); if (is(Kind.LPAREN)) arguments(); if (is(Kind.LBRACE)) { int body = mark(); classBody(Kind.CLASS); fold(body, Kind.ENUM_CONSTANT_BODY); } fold(mark, Kind.ENUM_CONSTANT); if (!is(Kind.COMMA)) break;
      }
      if (is(Kind.LT) && isAstray(typeArgumentsEnd(at))) { int mark = mark(); typeParameters(); fold(mark, Kind.ERROR); } if (isAstray(at)) skip(); take(Kind.SEMICOLON);
    }
    while (!is(Kind.RBRACE) && !is(Kind.END)) member(own);
    take(Kind.RBRACE);
  }

  /** "extends A, B" and its like. */
  /** Do words follow that belong to nothing, up to this token? */
  private boolean isNameBefore(Kind... ends) { int i = 0; while (peek(i) == Kind.IDENTIFIER || peek(i) == Kind.DOT || peek(i) == Kind.COMMA && ends.length > 1) i++; return List.of(ends).contains(peek(i)); }
  private void references(Kind kind) {
    int mark = mark(); if (kind == Kind.PERMITS_LIST) takeAs(Kind.PERMITS); else take();
    while (is(Kind.IDENTIFIER) || is(Kind.AT) && !isOfNext()) { reference(true); if (!take(Kind.COMMA)) break; } fold(mark, kind);
  }
  private void typeParameters() {
    int mark = mark(); take();
    while (is(Kind.IDENTIFIER) || is(Kind.AT)) {
      int own = mark(); while (is(Kind.AT)) annotation(); take(Kind.IDENTIFIER);
      if (is(Kind.EXTENDS)) { int bound = mark(); take(); while (is(Kind.IDENTIFIER) || is(Kind.AT)) { reference(true); if (!take(Kind.AND)) break; } fold(bound, Kind.EXTENDS_BOUND_LIST); }
      fold(own, Kind.TYPE_PARAMETER); if (!take(Kind.COMMA)) break;
    }
    take(Kind.GT); fold(mark, Kind.TYPE_PARAMETER_LIST);
  }
  /** The parameters of a method, or the components of a record. */
  private void parameters(boolean isMethod) {
    int mark = mark(); take();
    while (!is(Kind.RPAREN) && !isEdge()) {
      if (is(Kind.COMMA)) { take(); continue; }
      int own = mark(); modifiers(); int typeAt = at;
      if (!type()) { if (parts.size() > own) fold(own, Kind.ERROR); else skip(); continue; }
      if (at == typeAt) { skip(); continue; }
      Kind kind = isMethod ? Kind.PARAMETER : Kind.RECORD_COMPONENT;
      if (isMethod && (is(Kind.THIS) || is(Kind.IDENTIFIER) && peek(1) == Kind.DOT)) { int self = mark(); if (is(Kind.IDENTIFIER)) { reference(false); take(Kind.DOT); } take(Kind.THIS); fold(self, Kind.THIS_EXPRESSION); kind = Kind.RECEIVER; }
      else { take(Kind.IDENTIFIER); while (is(Kind.LBRACKET)) { take(); take(Kind.RBRACKET); } }
      boolean isUnnamed = isMethod && kind == Kind.PARAMETER && is(Kind.AT) && isBroken(at - 1) && parts.getLast().kind == Kind.TYPE; fold(own, kind); if (isUnnamed) { while (is(Kind.AT) && peek(1) != Kind.INTERFACE) annotation(); break; } if (!is(Kind.COMMA) && !is(Kind.RPAREN) && isBroken(at - 1)) break;
      if (!is(Kind.COMMA) && !is(Kind.RPAREN) && !isEdge() && !is(Kind.IDENTIFIER) && !is(Kind.FINAL) && !is(Kind.AT) && !now().isPrimitive()) skip();
    }
    take(Kind.RPAREN); fold(mark, isMethod ? Kind.PARAMETER_LIST : Kind.RECORD_HEADER);
  }

  // Types.
  /** The place behind an annotation that begins at a token. */
  private int annotationEnd(int i) {
    i++; if (tokens.get(i).kind != Kind.IDENTIFIER) return -1; i++; while (tokens.get(i).kind == Kind.DOT && tokens.get(i + 1).kind == Kind.IDENTIFIER) i += 2;
    return tokens.get(i).kind == Kind.LPAREN ? closeOf(i, Kind.LPAREN, Kind.RPAREN) : i;
  }
  private int closeOf(int i, Kind open, Kind close) { int depth = 0; for (; i < tokens.size(); i++) { Kind k = tokens.get(i).kind; if (k == open) depth++; else if (k == close && --depth == 0) return i + 1; } return -1; }
  /** The place behind a type that begins at a token, -1: there is none. */
  private int typeEnd(int i) {
    while (tokens.get(i).kind == Kind.AT) { i = annotationEnd(i); if (i < 0) return -1; }
    Kind k = tokens.get(i).kind;
    if (k.isPrimitive()) i++;
    else {
      while (true) {
        while (tokens.get(i).kind == Kind.AT) { i = annotationEnd(i); if (i < 0) return -1; }
        if (tokens.get(i).kind != Kind.IDENTIFIER) return -1; i++; if (tokens.get(i).kind == Kind.LT) { i = typeArgumentsEnd(i); if (i < 0) return -1; }
        if (tokens.get(i).kind == Kind.DOT && (tokens.get(i + 1).kind == Kind.IDENTIFIER || tokens.get(i + 1).kind == Kind.AT)) i++; else break;
      }
    }
    while (true) { int next = i; while (tokens.get(next).kind == Kind.AT) { next = annotationEnd(next); if (next < 0) return i; } if (tokens.get(next).kind == Kind.LBRACKET && tokens.get(next + 1).kind == Kind.RBRACKET) i = next + 2; else return i; }
  }
  private int typeArgumentsEnd(int i) {
    i++; if (tokens.get(i).kind == Kind.GT) return i + 1;
    while (true) {
      while (tokens.get(i).kind == Kind.AT) { i = annotationEnd(i); if (i < 0) return -1; }
      if (tokens.get(i).kind == Kind.QUEST) { i++; if (tokens.get(i).kind == Kind.EXTENDS || tokens.get(i).kind == Kind.SUPER) i = typeEnd(i + 1); } else i = typeEnd(i);
      if (i < 0) return -1; while (tokens.get(i).kind == Kind.AND) { i = typeEnd(i + 1); if (i < 0) return -1; } Kind k = tokens.get(i).kind; if (k == Kind.COMMA) i++; else return k == Kind.GT ? i + 1 : -1;
    }
  }
  /** Reads a type; false: none begins here. */
  private boolean type() {
    int mark = mark(); while (is(Kind.AT)) annotation();
    if (now().isPrimitive()) take(); else if (is(Kind.IDENTIFIER)) { if (isWord("var") && peek(1) != Kind.DOT && peek(1) != Kind.LT) takeAs(Kind.VAR); else reference(true); }
    else if (is(Kind.QUEST)) { take(); if (is(Kind.EXTENDS) || is(Kind.SUPER)) { take(); type(); } } else { fold(mark, Kind.ERROR); return parts.size() > mark; }
    fold(mark, Kind.TYPE);
    if (isDimension() || is(Kind.ELLIPSIS)) {
      while (isDimension()) { while (is(Kind.AT)) annotation(); take(); take(Kind.RBRACKET); } if (is(Kind.AT) && beforeEllipsis()) while (is(Kind.AT)) annotation(); take(Kind.ELLIPSIS); fold(mark, Kind.TYPE); }
    else if (is(Kind.AT) && beforeEllipsis()) { while (is(Kind.AT)) annotation(); take(Kind.ELLIPSIS); fold(mark, Kind.TYPE); }
    return true;
  }
  private boolean beforeEllipsis() { int i = at; while (tokens.get(i).kind == Kind.AT) { i = annotationEnd(i); if (i < 0) return false; } return tokens.get(i).kind == Kind.ELLIPSIS; }
  private boolean isDimension() { int i = at; while (tokens.get(i).kind == Kind.AT) { i = annotationEnd(i); if (i < 0) return false; } return tokens.get(i).kind == Kind.LBRACKET && tokens.get(i + 1).kind == Kind.RBRACKET; }
  /** "a.b.C&lt;D>.E" */
  private void reference(boolean isType) {
    int mark = mark(); while (is(Kind.AT)) annotation(); take(Kind.IDENTIFIER); if (isType && is(Kind.LT)) typeArguments(); fold(mark, Kind.REFERENCE);
    while (is(Kind.DOT) && (peek(1) == Kind.IDENTIFIER || isType && peek(1) == Kind.AT)) { take(); while (is(Kind.AT)) annotation(); take(Kind.IDENTIFIER); if (isType && is(Kind.LT)) typeArguments(); fold(mark, Kind.REFERENCE); }
  }
  private void typeArguments() {
    int mark = mark(); take();
    while (!is(Kind.GT) && !isEdge() && !is(Kind.RPAREN) && !isOfNext()) { int own = at; if (!type() && at == own) break; int bound = mark() - 1; if (is(Kind.AND)) { while (take(Kind.AND)) type(); fold(bound, Kind.TYPE); } if (!take(Kind.COMMA)) break; }
    need(Kind.GT); fold(mark, Kind.TYPE_ARGUMENTS);
  }

  // Statements.
  /** The brace that belongs to each opening one, counted without looking at what stands between them. */
  private int[] closings;
  private int closeOfBrace(int i) {
    if (closings == null) {
      closings = new int[tokens.size()]; Arrays.fill(closings, tokens.size() - 1); ArrayDeque<Integer> open = new ArrayDeque<>();
      for (int k = 0; k < closings.length; k++) if (tokens.get(k).kind == Kind.LBRACE) open.push(k); else if (tokens.get(k).kind == Kind.RBRACE && !open.isEmpty()) closings[open.pop()] = k;
    }
    return closings[i];
  }
  private void codeBlock() { boolean label = isLabel; isLabel = false; int mark = mark(), end = closeOfBrace(at); take(); while (at < end) if (is(Kind.RBRACE)) skip(); else statement(); take(Kind.RBRACE); fold(mark, Kind.CODE_BLOCK); isLabel = label; }
  /** false: its closing parenthesis lacks. What stands on the lines below is a statement of its own then. */
  private boolean condition() {
    if (!need(Kind.LPAREN)) return false; int from = at, size = parts.size(); needExpression(); if (need(Kind.RPAREN)) return true;
    int behind = tokens.get(from).kind == Kind.IDENTIFIER ? typeEnd(from) : -1; if (isBroken(from - 1) && (behind < 0 || tokens.get(behind).kind != Kind.IDENTIFIER)) { while (parts.size() > size) parts.removeLast(); at = from; lacks.tailSet(tokens.get(at).start).clear(); lack(); } return false;
  }
  /** The statement that a loop or a branch holds. */
  private void body() { if (!is(Kind.RBRACE) && !is(Kind.END) && !is(Kind.CASE) && !is(Kind.ELSE)) statement(); }
  private void statement() {
    int mark = mark();
    switch (now()) {
      case SEMICOLON -> { take(); fold(mark, Kind.EMPTY_STATEMENT); return; }
      case LBRACE -> { codeBlock(); fold(mark, Kind.BLOCK_STATEMENT); return; }
      case IF -> { take(); if (condition()) { body(); if (is(Kind.ELSE)) { take(); body(); } } else take(Kind.SEMICOLON); fold(mark, Kind.IF_STATEMENT); return; }
      case WHILE -> { take(); if (condition()) body(); else take(Kind.SEMICOLON); fold(mark, Kind.WHILE_STATEMENT); return; }
      case DO -> { take(); body(); if (need(Kind.WHILE)) { condition(); need(Kind.SEMICOLON); } fold(mark, Kind.DO_STATEMENT); return; }
      case FOR -> { loop(mark); return; }
      case SWITCH -> {
        switchRest(); fold(mark, Kind.SWITCH_EXPRESSION);
        if (is(Kind.DOT) || now().strength() > 0) { expressionRest(mark); need(Kind.SEMICOLON); fold(mark, Kind.EXPRESSION_STATEMENT); } else { Node made = parts.removeLast(); parts.add(new Node(Kind.SWITCH_STATEMENT, made.children)); }
        return; }
      case CASE -> { label(mark); return; }
      case DEFAULT -> { if (peek(1) == Kind.COLON || peek(1) == Kind.ARROW) label(mark); else { take(); fold(mark, Kind.EMPTY_STATEMENT); } return; }
      case TRY -> { tryStatement(mark); return; }
      case SYNCHRONIZED -> { if (peek(1) == Kind.LPAREN) { take(); condition(); if (is(Kind.LBRACE)) codeBlock(); fold(mark, Kind.SYNCHRONIZED_STATEMENT); return; } }
      case RETURN -> { take(); value(); fold(mark, Kind.RETURN_STATEMENT); return; }
      case THROW -> { take(); if (is(Kind.SEMICOLON)) lack(); else value(); fold(mark, Kind.THROW_STATEMENT); return; }
      case BREAK, CONTINUE -> { Kind kind = is(Kind.BREAK) ? Kind.BREAK_STATEMENT : Kind.CONTINUE_STATEMENT; take(); take(Kind.IDENTIFIER); need(Kind.SEMICOLON); fold(mark, kind); return; }
      case ASSERT -> { take(); if (is(Kind.SEMICOLON)) { lack(); fold(mark, Kind.ASSERT_STATEMENT); return; } needExpression(); if (take(Kind.COLON)) needExpression(); need(Kind.SEMICOLON); fold(mark, Kind.ASSERT_STATEMENT); return; }
      case CLASS, INTERFACE, ENUM -> { classDeclaration(mark); fold(mark, Kind.DECLARATION_STATEMENT); return; }
      default -> { }
    }
    if (is(Kind.IDENTIFIER)) {
      if (peek(1) == Kind.COLON) { take(); take(); body(); fold(mark, Kind.LABELED_STATEMENT); return; }
      if (isWord("yield") && isYield()) { takeAs(Kind.YIELD); value(); fold(mark, Kind.YIELD_STATEMENT); return; }
      if (isClass()) { classDeclaration(mark); fold(mark, Kind.DECLARATION_STATEMENT); return; }
    }
    if (now().isModifier() || is(Kind.AT) || isWord("sealed") && isDeclared(1) || isWord("non") && isWord(at + 2, "sealed")) {
      modifiers(); if (isClass()) { classDeclaration(mark); fold(mark, Kind.DECLARATION_STATEMENT); return; }
      // A constructor or type parameters.
      if (parts.size() > mark && (is(Kind.LT) || is(Kind.LBRACE) || is(Kind.IDENTIFIER) && peek(1) == Kind.LPAREN && tokens.get(at - 1).kind.isModifier())) {
        if (is(Kind.IDENTIFIER) && tokens.get(at - 1).kind.isModifier()) { fold(mark, Kind.ERROR); return; } if (is(Kind.IDENTIFIER)) type(); fold(mark, Kind.LOCAL_VARIABLE); fold(mark, Kind.DECLARATION_STATEMENT); return; }
      // An annotation before an expression.
      if (tokens.get(at - 1).kind != Kind.AT && !tokens.get(at - 1).kind.isModifier() && (is(Kind.LPAREN) || is(Kind.IDENTIFIER) && !isDeclaration() && !isTypeOfNext(at))) { expression(); need(Kind.SEMICOLON); fold(mark, Kind.EXPRESSION_STATEMENT); return; }
      if (type() && is(Kind.IDENTIFIER) && isNameOf(at)) { declaration(mark); return; }
      if (parts.size() > mark && (is(Kind.EQ) || is(Kind.SEMICOLON))) { declaration(mark); return; } if (parts.size() > mark) { lack(); fold(mark, Kind.LOCAL_VARIABLE); fold(mark, Kind.DECLARATION_STATEMENT); return; }
    }
    if (isDeclaration()) { type(); if (is(Kind.IDENTIFIER) && !isNameOf(at) || is(Kind.GT)) { lack(); fold(mark, Kind.LOCAL_VARIABLE); fold(mark, Kind.DECLARATION_STATEMENT); } else declaration(mark); return; }
    // The type parameters of a method that stands in another one.
    if (is(Kind.LT)) { int behind = typeArgumentsEnd(at); if (behind < 0 || !tokens.get(behind).is(Kind.THIS, Kind.SUPER)) { skip(); return; } }
    expression(); if (parts.size() == mark) { skip(); return; }
    if (is(Kind.COMMA)) { while (take(Kind.COMMA) && (!is(Kind.AT) || isNameBehind(at))) expression(); fold(mark, Kind.EXPRESSION_LIST); need(Kind.SEMICOLON); fold(mark, Kind.EXPRESSION_LIST_STATEMENT); return; }
    need(Kind.SEMICOLON); fold(mark, Kind.EXPRESSION_STATEMENT);
  }
  private void value() { if (!is(Kind.SEMICOLON) && !is(Kind.RBRACE)) expression(); need(Kind.SEMICOLON); }
  private boolean isDeclaration() {
    if (!is(Kind.IDENTIFIER) && !now().isPrimitive()) return false; int behind = typeEnd(at); if (behind < 0) behind = openTypeEnd(at); if (behind < 0) return false; Kind k = tokens.get(behind).kind;
    // Its name isn't typed yet.
    return k == Kind.IDENTIFIER && (isNameOf(behind) || now().isPrimitive() || tokens.get(behind - 1).is(Kind.GT, Kind.RBRACKET)) || (k == Kind.SEMICOLON || k == Kind.EQ) && now().isPrimitive() || Spaces.is(k, Kind.SEMICOLON, Kind.RBRACE, Kind.EQ, Kind.GT) && tokens.get(behind - 1).kind == Kind.GT;
  }
  /** Does this name belong to the type before it? On the next line only when nothing else can begin with it. */
  private boolean isNameOf(int i) {
    if (!isBroken(i - 1)) return true;
    return switch (tokens.get(i + 1).kind) { case EQ, SEMICOLON, COMMA, RPAREN -> true; case LBRACKET -> tokens.get(i + 2).kind == Kind.RBRACKET && tokens.get(i + 3).kind != Kind.IDENTIFIER; case IDENTIFIER -> isBroken(i); default -> false; };
  }
  /** The name behind "A&lt;B", whose bracket lacks; -1: that isn't what stands here. */
  private int openTypeEnd(int i) {
    if (tokens.get(i).kind != Kind.IDENTIFIER || tokens.get(i + 1).kind != Kind.LT) return -1; i++;
    do { i = typeEnd(i + 1); if (i < 0) return -1; } while (tokens.get(i).kind == Kind.COMMA); return tokens.get(i).kind == Kind.IDENTIFIER ? i : -1;
  }
  private void declaration(int mark) { int own = mark; if (parts.size() > mark) own = mark; variables(own, Kind.LOCAL_VARIABLE); fold(mark, Kind.DECLARATION_STATEMENT); }
  private boolean isYield() {
    return switch (peek(1)) { case EQ, DOT, LBRACKET, COLONS, SEMICOLON, RPAREN, COMMA, COLON, PLUS_EQ, MINUS_EQ, STAR_EQ, SLASH_EQ -> false; case PLUS_PLUS, MINUS_MINUS -> peek(2) != Kind.SEMICOLON; default -> true; };
  }
  private void loop(int mark) {
    take(); if (!need(Kind.LPAREN)) { fold(mark, Kind.FOR_STATEMENT); return; }
    int i = at; while (tokens.get(i).kind == Kind.FINAL || tokens.get(i).kind == Kind.AT) { i = tokens.get(i).kind == Kind.AT ? annotationEnd(i) : i + 1; if (i < 0) break; }
    int behind = i < 0 ? -1 : typeEnd(i);
    if (behind > 0 && tokens.get(behind).kind == Kind.IDENTIFIER && tokens.get(behind + 1).kind == Kind.COLON) {
      int own = mark(); modifiers(); type(); take(); fold(own, Kind.PARAMETER); take(); needExpression(); if (need(Kind.RPAREN)) body(); fold(mark, Kind.FOREACH_STATEMENT); return; }
    if (behind > 0 && tokens.get(behind).kind == Kind.LPAREN) { int close = closeOf(behind, Kind.LPAREN, Kind.RPAREN); if (close > 0 && tokens.get(close).kind == Kind.COLON) { pattern(); take(); expression(); take(Kind.RPAREN); body(); fold(mark, Kind.FOREACH_PATTERN_STATEMENT); return; } }
    if (!is(Kind.RPAREN)) statement();
    if (!is(Kind.SEMICOLON) && !is(Kind.RPAREN)) expression(); need(Kind.SEMICOLON);
    if (!is(Kind.RPAREN) && !isEdge()) {
      int step = mark(); expression(); if (is(Kind.COMMA)) { while (take(Kind.COMMA)) expression(); fold(step, Kind.EXPRESSION_LIST); fold(step, Kind.EXPRESSION_LIST_STATEMENT); } else fold(step, Kind.EXPRESSION_STATEMENT); }
    if (need(Kind.RPAREN)) body(); fold(mark, Kind.FOR_STATEMENT);
  }
  private void switchRest() { take(); condition(); if (is(Kind.LBRACE)) codeBlock(); }
  private void label(int mark) {
    if (is(Kind.DEFAULT)) take();
    else {
      take(); int list = mark(); isLabel = true;
      while (!is(Kind.COLON) && !is(Kind.ARROW) && !isEdge() && !isWord("when")) {
        int own = mark();
        if (is(Kind.DEFAULT)) { take(); fold(own, Kind.DEFAULT_LABEL); } else if (isPattern()) pattern(); else conditional();
        if (parts.size() == own && !is(Kind.COMMA)) break; if (!take(Kind.COMMA)) break;
      }
      fold(list, Kind.CASE_LABELS); if (isWord("when")) { takeAs(Kind.WHEN); expression(); } isLabel = false;
    }
    if (take(Kind.COLON)) { fold(mark, Kind.SWITCH_LABEL); return; }
    if (!need(Kind.ARROW)) { fold(mark, Kind.SWITCH_LABEL); return; }
    if (is(Kind.LBRACE) || is(Kind.THROW)) statement(); else if (!is(Kind.RBRACE) && !is(Kind.CASE) && !is(Kind.DEFAULT) && !is(Kind.END)) { int own = mark(); expression(); if (parts.size() > own) { need(Kind.SEMICOLON); fold(own, Kind.EXPRESSION_STATEMENT); } }
    fold(mark, Kind.SWITCH_RULE);
  }
  private void tryStatement(int mark) {
    take();
    if (is(Kind.LPAREN)) {
      int list = mark(); take();
      while (!is(Kind.RPAREN) && !isBraceOrEnd()) {
        int own = mark(), from = at; boolean isNew = now().isModifier() || is(Kind.AT) || isDeclaration();
        if (isNew) { modifiers(); type(); take(Kind.IDENTIFIER); if (take(Kind.EQ)) expression(); fold(own, Kind.RESOURCE_VARIABLE); } else { expression(); fold(own, Kind.RESOURCE_EXPRESSION); }
        if (!take(Kind.SEMICOLON) && (at == from || !is(Kind.RPAREN))) { if (isBraceOrEnd() || at > from && isBroken(at - 1)) break; if (at == from) skip(); }
      }
      need(Kind.RPAREN); fold(list, Kind.RESOURCE_LIST);
    }
    if (is(Kind.LBRACE)) codeBlock(); else lack();
    while (is(Kind.CATCH)) {
      int own = mark(); take();
      if (take(Kind.LPAREN)) { int one = mark(); modifiers(); int types = mark(); if (type() && is(Kind.OR)) { while (take(Kind.OR)) type(); fold(types, Kind.TYPE); } need(Kind.IDENTIFIER); fold(one, Kind.PARAMETER); need(Kind.RPAREN); }
      if (is(Kind.LBRACE)) codeBlock(); else lack(); fold(own, Kind.CATCH_SECTION);
    }
    if (take(Kind.FINALLY) && is(Kind.LBRACE)) codeBlock(); fold(mark, Kind.TRY_STATEMENT);
  }
  private boolean isBraceOrEnd() { return is(Kind.LBRACE) || is(Kind.RBRACE) || is(Kind.END); }

  // Patterns.
  private boolean isPattern() {
    if (is(Kind.FINAL) || is(Kind.AT)) return true; if (isWord("_") && (peek(1) == Kind.COMMA || peek(1) == Kind.RPAREN || peek(1) == Kind.COLON || peek(1) == Kind.ARROW)) return true;
    int behind = typeEnd(at); if (behind < 0) return false; Kind k = tokens.get(behind).kind; return k == Kind.LPAREN || k == Kind.IDENTIFIER && !(isWord(behind, "when") && !isPatternName(behind));
  }
  /** "when" is the name of the variable when another "when" or the end of the label follows it. */
  private boolean isPatternName(int i) { Kind next = tokens.get(i + 1).kind; return next == Kind.ARROW || next == Kind.COLON || next == Kind.COMMA || next == Kind.RPAREN || isWord(i + 1, "when"); }
  private void pattern() {
    int mark = mark(); if (isWord("_") && peek(1) != Kind.IDENTIFIER) { take(); fold(mark, Kind.UNNAMED_PATTERN); return; }
    boolean any = modifiers(); type();
    if (is(Kind.LPAREN)) {
      int list = mark(); take(); while (!is(Kind.RPAREN) && !isEdge()) { int from = at; if (is(Kind.COMMA)) { take(); continue; } pattern(); if (at == from) skip(); } take(Kind.RPAREN); fold(list, Kind.RECORD_PATTERN_LIST);
      if (is(Kind.IDENTIFIER) && !isWord("when")) take(); fold(mark, Kind.RECORD_PATTERN); return;
    }
    if (is(Kind.IDENTIFIER)) { take(); fold(mark, Kind.PATTERN_VARIABLE); fold(mark, Kind.TYPE_PATTERN); } else if (any) fold(mark, Kind.ERROR);
  }

  // Expressions. A rule that finds nothing leaves nothing behind.
  private void expression() { int mark = mark(); conditional(); if (parts.size() > mark) assignmentRest(mark); }
  private void assignmentRest(int mark) {
    Kind op = now() == Kind.GT ? joined() : now(); if (!op.isAssignment()) return;
    if (is(Kind.GT)) takeJoined(op); else take(); openExpression(); fold(mark, Kind.ASSIGNMENT);
  }
  private void conditional() { int mark = mark(); binary(1); if (parts.size() > mark) conditionalRest(mark); }
  private void conditionalRest(int mark) { if (!is(Kind.QUEST)) return; take(); int then = mark(); needExpression(); if (parts.size() == then && now().strength() > 0) { fold(mark, Kind.CONDITIONAL); binaryRest(mark, 1); return; } if (need(Kind.COLON)) { int own = mark(); if (isLambda()) lambda(); else conditional(); if (parts.size() == own) { lack(); binaryRest(own, 1); } } fold(mark, Kind.CONDITIONAL); }
  /** Goes on with an expression whose beginning was read already. */
  private void expressionRest(int mark) { postfix(mark); binaryRest(mark, 1); conditionalRest(mark); assignmentRest(mark); }

  /** The operator that begins with ">" here, whose signs stand side by side. */
  private Kind joined() {
    int count = 1; while (count < 3 && peek(count) == Kind.GT && isBeside(at + count)) count++;
    boolean isEqual = peek(count) == Kind.EQ && isBeside(at + count);
    return isEqual ? count == 1 ? Kind.GE : count == 2 ? Kind.SHR_EQ : Kind.USHR_EQ : count == 1 ? Kind.GT : count == 2 ? Kind.SHR : Kind.USHR;
  }
  private void takeJoined(Kind op) { takeAs(op, op.word.length()); }
  private void binary(int least) { int mark = mark(); unary(); if (parts.size() > mark) binaryRest(mark, least); }
  private void binaryRest(int mark, int least) {
    while (true) {
      Kind op = is(Kind.GT) ? joined() : now(); int strength = op.strength(); if (strength < least || strength == 0) return;
      if (op == Kind.INSTANCEOF) { take(); if (isPattern() || is(Kind.FINAL) || is(Kind.AT)) pattern(); else type(); fold(mark, Kind.INSTANCE_OF); continue; }
      int count = 1; do { if (op.word.charAt(0) == '>') takeJoined(op); else take(); int own = mark(); binary(strength + 1); if (parts.size() == own) lack(); count++; } while ((is(Kind.GT) ? joined() : now()) == op);
      fold(mark, count == 2 ? Kind.BINARY : Kind.POLYADIC);
    }
  }
  private void unary() {
    int mark = mark();
    switch (now()) {
      case PLUS, MINUS, PLUS_PLUS, MINUS_MINUS, NOT, TILDE -> { take(); int own = mark(); unary(); if (parts.size() == own) lack(); fold(mark, Kind.PREFIX); }
      case LPAREN -> { if (isLambda()) lambda(); else if (isCast()) { take(); int types = mark(); type(); if (is(Kind.AND)) { while (take(Kind.AND)) type(); fold(types, Kind.TYPE); } take(Kind.RPAREN); if (isLambda()) lambda(); else unary(); fold(mark, Kind.CAST); } else primary(); }
      default -> primary();
    }
  }
  /** Behind "case" an arrow ends the label. */
  private boolean isLabel;
  private boolean isLambda() {
    if (isLabel) return false; if (is(Kind.IDENTIFIER)) return peek(1) == Kind.ARROW; if (!is(Kind.LPAREN)) return false;
    int close = closeOf(at, Kind.LPAREN, Kind.RPAREN); return close > 0 && tokens.get(close).kind == Kind.ARROW;
  }
  private void lambda() {
    int mark = mark();
    if (is(Kind.IDENTIFIER)) { take(); fold(mark, Kind.PARAMETER); fold(mark, Kind.PARAMETER_LIST); }
    else {
      take(); while (!is(Kind.RPAREN) && !isEdge()) {
        if (is(Kind.COMMA)) { take(); continue; } int own = mark(), from = at; modifiers(); if (!(is(Kind.IDENTIFIER) && (peek(1) == Kind.COMMA || peek(1) == Kind.RPAREN))) type(); take(Kind.IDENTIFIER); while (is(Kind.LBRACKET)) { take(); take(Kind.RBRACKET); }
        fold(own, Kind.PARAMETER); if (at == from) skip(); }
      need(Kind.RPAREN); fold(mark, Kind.PARAMETER_LIST);
    }
    take(Kind.ARROW); if (is(Kind.LBRACE)) codeBlock(); else needExpression(); fold(mark, Kind.LAMBDA);
  }
  private boolean isCast() {
    int behind = typeEnd(at + 1); if (behind < 0) return false; while (tokens.get(behind).kind == Kind.AND) { behind = typeEnd(behind + 1); if (behind < 0) return false; }
    if (tokens.get(behind).kind != Kind.RPAREN) return false;
    int i = at + 1; while (tokens.get(i).kind == Kind.AT) i = annotationEnd(i); if (tokens.get(i).kind.isPrimitive() && behind == i + 1) return true;
    return switch (tokens.get(behind + 1).kind) {
      case IDENTIFIER, NUMBER, TEXT, CHARACTER, TEXT_BLOCK, TRUE, FALSE, NULL, LPAREN, NOT, TILDE, THIS, SUPER, NEW, SWITCH, BOOLEAN, BYTE, CHAR, DOUBLE, FLOAT, INT, LONG, SHORT, VOID, AT -> true; default -> false; };
  }
  /** Does a name follow the annotations that begin at this token? */
  private boolean isNameBehind(int i) { while (i >= 0 && tokens.get(i).kind == Kind.AT) i = annotationEnd(i); return i >= 0 && tokens.get(i).kind == Kind.IDENTIFIER; }
  private void primary() {
    int mark = mark();
    switch (now()) {
      case NUMBER, TEXT, CHARACTER, TEXT_BLOCK, TRUE, FALSE, NULL -> { take(); fold(mark, Kind.LITERAL); }
      case LPAREN -> { take(); while (is(Kind.AT) && isNameBehind(at)) annotation(); needExpression(); need(Kind.RPAREN); fold(mark, Kind.PARENTHESES); }
      case QUEST -> { if (tokens.get(at - 1).kind == Kind.LT && peek(1) == Kind.GT) { take(); fold(mark, Kind.NAME); } }
      case THIS -> { take(); fold(mark, is(Kind.LPAREN) ? Kind.NAME : Kind.THIS_EXPRESSION); }
      case SUPER -> { take(); fold(mark, is(Kind.LPAREN) ? Kind.NAME : Kind.SUPER_EXPRESSION); }
      case NEW -> creation(mark);
      case SWITCH -> { switchRest(); fold(mark, Kind.SWITCH_EXPRESSION); }
      case LBRACE -> arrayInitializer();
      case AT -> { int behind = typeEnd(at); if (behind > 0 && tokens.get(behind).kind == Kind.COLONS) type(); else if (isBroken(at - 1)) return; else annotation(); }
      default -> {
        if (is(Kind.LT)) { typeArguments(); if (is(Kind.THIS) || is(Kind.SUPER) || is(Kind.IDENTIFIER)) take(); fold(mark, Kind.NAME); }
        else if (now().isPrimitive()) { int behind = typeEnd(at); if (behind > 0 && tokens.get(behind).kind != Kind.IDENTIFIER) { type(); if (take(Kind.DOT)) { take(Kind.CLASS); fold(mark, Kind.CLASS_OBJECT); } } }
        else if (is(Kind.IDENTIFIER)) {
          if (isLambda()) { lambda(); return; }
          // "A<B>::c", "A[]::new" and "A[].class" begin with a type.
          int behind = isTypeAhead() ? typeEnd(at) : -1;
          if (behind > 0 && tokens.get(behind).kind == Kind.COLONS) type();
          else if (behind > 0 && tokens.get(behind).kind == Kind.DOT && tokens.get(behind + 1).kind == Kind.CLASS) { type(); take(); take(); fold(mark, Kind.CLASS_OBJECT); }
          else { take(); fold(mark, Kind.NAME); }
        } else return;
      }
    }
    postfix(mark);
  }
  /** Whether a name with type arguments or an array of it stands here. */
  private boolean isTypeAhead() { int i = at + 1; while (tokens.get(i).kind == Kind.DOT && tokens.get(i + 1).kind == Kind.IDENTIFIER) i += 2; return tokens.get(i).kind == Kind.LT || tokens.get(i).kind == Kind.LBRACKET && tokens.get(i + 1).kind == Kind.RBRACKET || tokens.get(i).kind == Kind.AT; }
  private void postfix(int mark) {
    while (parts.size() > mark) switch (now()) {
      case DOT -> {
        Kind next = peek(1);
        if (next == Kind.NEW) { take(); creation(mark); }
        else if (next == Kind.CLASS) { retype(mark); take(); take(); fold(mark, Kind.CLASS_OBJECT); }
        else if (next == Kind.THIS || next == Kind.SUPER && peek(2) != Kind.LPAREN) { rename(mark); take(); take(); fold(mark, next == Kind.THIS ? Kind.THIS_EXPRESSION : Kind.SUPER_EXPRESSION); }
        else { take(); if (is(Kind.LT)) typeArguments(); boolean isNamed = take(Kind.IDENTIFIER) || take(Kind.SUPER) || take(Kind.THIS); if (!isNamed && is(Kind.DOT) && peek(1) == Kind.IDENTIFIER) { int dot = mark(); take(); fold(dot, Kind.ERROR); take(); isNamed = true; } if (!isNamed) lack(); fold(mark, Kind.NAME); if (!isNamed) return; }
      }
      case LPAREN -> { if (!parts.getLast().is(Kind.NAME)) return; arguments(); fold(mark, Kind.CALL); }
      case LBRACKET -> { take(); needExpression(); need(Kind.RBRACKET); fold(mark, Kind.ARRAY_ACCESS); }
      case PLUS_PLUS, MINUS_MINUS -> { take(); fold(mark, Kind.POSTFIX); }
      case COLONS -> { take(); if (is(Kind.LT)) typeArguments(); if (is(Kind.IDENTIFIER) || is(Kind.NEW)) take(); else lack(); fold(mark, Kind.METHOD_REFERENCE); }
      default -> { return; }
    }
  }
  /** A name that turned out to be that of a class. */
  private void rename(int mark) { if (parts.size() == mark + 1 && parts.get(mark).kind == Kind.NAME) parts.set(mark, asReference(parts.get(mark))); }
  private void retype(int mark) { rename(mark); if (parts.get(mark).kind == Kind.REFERENCE) fold(mark, Kind.TYPE); }
  private static Node asReference(Node name) { ArrayList<Node> own = new ArrayList<>(); for (Node n : name.children) own.add(n.kind == Kind.NAME ? asReference(n) : n); return new Node(Kind.REFERENCE, own); }
  private void creation(int mark) {
    take(); if (is(Kind.LT)) typeArguments(); int type = mark(); while (is(Kind.AT)) annotation();
    if (now().isPrimitive()) take(); else if (is(Kind.IDENTIFIER)) reference(true);
    if (is(Kind.LBRACKET) || is(Kind.AT)) {
      while (is(Kind.LBRACKET) || is(Kind.AT)) if (is(Kind.AT)) annotation(); else { take(); if (!is(Kind.RBRACKET)) expression(); need(Kind.RBRACKET); } if (is(Kind.LBRACE)) arrayInitializer(); fold(mark, Kind.NEW_EXPRESSION); return; }
    if (is(Kind.LPAREN)) { arguments(); if (is(Kind.LBRACE)) { classBody(Kind.CLASS); fold(type, Kind.ANONYMOUS_CLASS); } } else lack();
    fold(mark, Kind.NEW_EXPRESSION);
  }
  private void arguments() {
    boolean label = isLabel; isLabel = false; int mark = mark(); take();
    while (!is(Kind.RPAREN) && !is(Kind.END) && !is(Kind.SEMICOLON) && !is(Kind.RBRACE)) { int own = mark(); expression(); if (parts.size() == own && !is(Kind.COMMA)) { if (now().isKeyword() || now().strength() > 0 || now().isAssignment() || Spaces.is(now(), Kind.RBRACKET, Kind.AT, Kind.QUEST, Kind.COLONS)) break; skip(); } else if (parts.size() == own) lack();
      // The parameters "A[] b" and "A... b" of a constructor that stands in a method end it.
      if (is(Kind.ELLIPSIS) || is(Kind.IDENTIFIER) && tokens.get(at - 1).kind == Kind.RBRACKET && tokens.get(at - 2).kind == Kind.LBRACKET) break; if (take(Kind.COMMA)) { if (is(Kind.RPAREN)) lack(); } else { if (!is(Kind.RPAREN)) lack(); if (!is(Kind.IDENTIFIER) && !is(Kind.TEXT) && !is(Kind.NUMBER)) break; } }
    need(Kind.RPAREN); fold(mark, Kind.ARGUMENT_LIST); isLabel = label;
  }
  private void arrayInitializer() {
    int mark = mark(); take();
    while (!is(Kind.RBRACE) && !is(Kind.END) && !is(Kind.SEMICOLON)) { int own = mark(); if (is(Kind.LBRACE)) arrayInitializer(); else if (!is(Kind.AT) && !is(Kind.COMMA)) openExpression(); if (parts.size() == own && !is(Kind.COMMA)) { if (now().isKeyword() || is(Kind.AT)) break; skip(); } if (!take(Kind.COMMA) && !is(Kind.RBRACE)) lack(); }
    need(Kind.RBRACE); fold(mark, Kind.ARRAY_INITIALIZER);
  }
}
