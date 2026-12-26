import java.util.*;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import org.eclipse.jdt.core.dom.*;

/** Tags of documentation comments: ones that are wrong where they stand or say nothing, and names in them that lead nowhere. */
final class LanguageTags extends ASTVisitor {
  private static final String TAGS = "JavadocDeclaration", NAMES = "JavadocReference";
  // Where a tag may stand: c class, f field, m method, p package, o module; none for those within a text.
  private static final Map<String, String> KNOWN = new HashMap<>();
  static {
    for (String tag : List.of("since", "see", "deprecated", "hidden", "apiNote", "implNote", "implSpec")) KNOWN.put(tag, "cfmpo"); for (String tag : List.of("throws", "exception", "return", "serialData")) KNOWN.put(tag, "m"); for (String tag : List.of("uses", "provides")) KNOWN.put(tag, "o");
    KNOWN.put("author", "cmpo"); KNOWN.put("version", "cpo"); KNOWN.put("param", "cm"); KNOWN.put("serial", "cf"); KNOWN.put("serialField", "f"); for (String tag : List.of("code", "docRoot", "index", "inheritDoc", "link", "linkplain", "literal", "noinspection", "snippet", "summary", "systemProperty", "value")) KNOWN.put(tag, "");
  }
  private static final Set<String> RAW = Set.of("code", "literal", "snippet"), LINKS = Set.of("link", "linkplain", "value"), TYPES = Set.of("see", "throws", "exception", "uses", "provides");
  private static final Pattern URL = Pattern.compile("(https?)://[^\\s}]*"), PARAMETER = Pattern.compile("<\\s*([^\\s<>]+)\\s*>|[\\w$\\[\\].-]+"), SCHEME = Pattern.compile("(\\w+):");
  private final Report r; private final String text; private final Set<String> more = new HashSet<>();
  LanguageTags(Report report) { r = report; text = report.text; for (String tag : r.value("JavadocDeclaration.ADDITIONAL_TAGS", "").split("[,\\s]+")) more.add(tag); }
  @Override public boolean preVisit2(ASTNode n) {
    if (!r.on(TAGS, NAMES)) return false; if (n instanceof BodyDeclaration d && !(d instanceof Initializer) && !(d.getParent() instanceof TypeDeclarationStatement) && !r.isMade(d)) look(LanguageDocs.of(r, d), d); else if (n instanceof PackageDeclaration p) look(p.getJavadoc(), p); else if (n instanceof ModuleDeclaration m) look(m.getJavadoc(), m); return true;
  }

  /** A tag of a comment: where its name begins, what stands behind that, and for one within a text the brace before it. */
  private static final class Tag { String name; int at, from, to, brace = -1; boolean closed; }
  /** One comment: its declaration, its tags in their order, and what the tree made of the names in it. */
  private final class Doc {
    final ASTNode of; final Javadoc doc; final boolean marked; final List<Tag> blocks = new ArrayList<>(), inner = new ArrayList<>(); final Map<Integer, ASTNode> names = new HashMap<>(); final int begin, end;
    Doc(Javadoc d, ASTNode n) {
      doc = d; of = n; begin = d.getStartPosition(); marked = text.startsWith("///", begin); int last = Code.end(d); end = !marked && text.startsWith("*/", last - 2) ? last - 2 : last;
      for (Object item : d.tags()) gather((TagElement) item); read();
    }
    private void gather(TagElement tag) { for (Object part : tag.fragments()) if (part instanceof TagElement inner) gather(inner); else if (part instanceof Name || part instanceof MemberRef || part instanceof MethodRef) names.put(((ASTNode) part).getStartPosition(), (ASTNode) part); }
    /** Goes through the lines. A tag begins a line; braces can hold others, and code is left alone. */
    private void read() {
      Deque<Tag> open = new ArrayDeque<>(); Deque<Integer> depth = new ArrayDeque<>(); Tag block = null; String fence = null; boolean empty = true;
      for (int line = begin; line < end; ) {
        int stop = text.indexOf('\n', line); if (stop < 0 || stop > end) stop = end; int at = line; if (line == begin) at += 3; else { while (at < stop && isBlank(at)) at++; if (marked) at = Math.min(stop, at + 3); else while (at < stop && text.charAt(at) == '*') at++; } boolean fresh = line != begin || at < stop && text.charAt(at) != '*'; int margin = at; while (at < stop && isBlank(at)) at++;
        if (marked) { String own = text.substring(at, stop); if (fence != null) { if (own.startsWith(fence)) fence = null; line = stop + 1; continue; } if (own.startsWith("```") || own.startsWith("~~~")) { fence = own.substring(0, 3); line = stop + 1; continue; } if (at - margin > 4 && empty) { line = stop + 1; continue; } empty = own.isBlank(); }
        if (fresh && open.isEmpty() && at + 1 < stop && text.charAt(at) == '@' && !Character.isWhitespace(text.charAt(at + 1))) { if (block != null) block.to = at; block = tag(at, stop, false); block.to = end; blocks.add(block); at = block.from; }
        for (; at < stop; at++) {
          char c = text.charAt(at); if (marked && c == '`' && open.isEmpty()) { int to = at; while (to < stop && text.charAt(to) == '`') to++; int close = text.indexOf(text.substring(at, to), to); if (close >= 0 && close < stop) at = close + to - at - 1; else at = to - 1; continue; }
          if (c == '{') { boolean raw = !open.isEmpty() && RAW.contains(open.peek().name); if (!raw && at + 2 < stop && text.charAt(at + 1) == '@' && !Character.isWhitespace(text.charAt(at + 2))) { Tag one = tag(at + 1, stop, true); one.brace = at; open.push(one); depth.push(1); at = one.from - 1; } else if (!open.isEmpty()) depth.push(depth.pop() + 1); }
          else if (c == '}' && !open.isEmpty()) { int left = depth.pop() - 1; if (left > 0) depth.push(left); else { Tag one = open.pop(); one.to = at; one.closed = true; inner.add(one); } }
        } line = stop + 1;
      }
      for (Tag one : open) if (!RAW.contains(one.name)) { int stop = text.indexOf('\n', one.from); one.to = stop < 0 || stop > end ? end : stop; inner.add(one); }
    }
    private Tag tag(int at, int stop, boolean inner) { Tag one = new Tag(); one.at = at; int to = at + 1; while (to < stop && !Character.isWhitespace(text.charAt(to)) && !(inner && text.charAt(to) == '}')) to++; one.name = text.substring(at + 1, to); one.from = to; return one; }
    private boolean isBlank(int at) { return text.charAt(at) == ' ' || text.charAt(at) == '\t' || text.charAt(at) == '\r'; }
    /** The next place in a tag that says something; its end when nothing follows. */
    int next(int at, int to) {
      while (at < to) { if (!Character.isWhitespace(text.charAt(at))) return at; if (text.charAt(at++) != '\n') continue; while (at < to && isBlank(at)) at++; if (marked) { if (text.startsWith("///", at)) at += 3; } else while (at < to && text.charAt(at) == '*') at++; } return to;
    }
  }

  private void look(Javadoc javadoc, ASTNode of) {
    if (javadoc == null) return; Doc doc = new Doc(javadoc, of); if (r.on(TAGS) && !isInherited(doc) && !(r.on("JavadocDeclaration.IGNORE_DEPRECATED_ELEMENTS") && of instanceof BodyDeclaration d && LanguageDocs.isDeprecated(d))) { tags(doc); thrown(doc); selves(doc); } if (r.on(NAMES)) names(doc);
  }
  /** Whether the comment of a method is that of the one it overrides. */
  private static boolean isInherited(Doc doc) { return doc.of instanceof MethodDeclaration && doc.inner.stream().anyMatch(tag -> tag.name.equals("inheritDoc") && (doc.blocks.isEmpty() || tag.at < doc.blocks.get(0).at)); }
  private static char kind(ASTNode of) { return of instanceof AbstractTypeDeclaration ? 'c' : of instanceof MethodDeclaration || of instanceof AnnotationTypeMemberDeclaration ? 'm' : of instanceof PackageDeclaration ? 'p' : of instanceof ModuleDeclaration ? 'o' : 'f'; }
  private Report.Problem add(Tag tag, String message) { return r.add(TAGS, tag.at, tag.from, message); }

  private void tags(Doc doc) {
    char kind = kind(doc.of); boolean silent = doc.of instanceof MethodDeclaration m && (m.isConstructor() || m.getReturnType2() instanceof PrimitiveType p && p.getPrimitiveTypeCode() == PrimitiveType.VOID); Set<String> seen = new HashSet<>();
    for (Tag tag : doc.inner) unknown(tag); for (Tag tag : doc.blocks) {
      if (unknown(tag)) continue; String places = KNOWN.getOrDefault(tag.name, ""), own = "@" + tag.name; int at = doc.next(tag.from, tag.to); boolean empty = at == tag.to; if (!places.isEmpty() && (places.indexOf(kind) < 0 || silent && tag.name.equals("return"))) { without(add(tag, "'" + own + "' doesn't belong to such a declaration"), "Remove '" + own + "' tag", doc, tag); continue; }
      switch (tag.name) {
        case "author", "since", "version" -> { if (empty) add(tag, "'" + own + "' says nothing"); }
        case "see" -> { if (empty) add(tag, "'@see' names nothing: a class, a member, a text in quotes or a link is missing"); else see(doc, tag, at); }
        case "deprecated" -> { if (!seen.add(own)) add(tag, "Another '@deprecated' stands before this one"); }
        case "return" -> { if (!seen.add(own)) add(tag, "Another '@return' stands before this one"); else if (empty || doc.marked && isLink(at, tag.to)) without(add(tag, "'@return' says nothing"), "Remove '@return' tag", doc, tag); }
        case "param" -> parameter(doc, tag, at, kind, seen);
        case "throws", "exception" -> { int to = after(doc, at); String name = text.substring(at, to); if (empty || doc.next(to, tag.to) == tag.to) without(add(tag, "'" + own + "' says nothing"), "Remove '" + own + "' tag", doc, tag); else if (!seen.add("@throws " + name) && !r.on("JavadocDeclaration.IGNORE_THROWS_DUPLICATE")) add(tag, "Another '" + own + "' for '" + name + "' stands before this one"); }
        default -> { }
      }
    }
  }
  private boolean unknown(Tag tag) {
    if (KNOWN.containsKey(tag.name) || more.contains(tag.name)) return false; String own = "@" + tag.name; add(tag, "Javadoc doesn't know a tag '" + own + "'").fix("Replace '" + own + "' with '{@code " + own + "}'", tag.at, tag.from, "{@code " + own + "}").other().fix("Replace '" + own + "' with '&#064;" + tag.name + "'", tag.at, tag.from, "&#064;" + tag.name); return true;
  }
  private void parameter(Doc doc, Tag tag, int at, char kind, Set<String> seen) {
    Matcher name = PARAMETER.matcher(text).region(at, tag.to); if (!name.lookingAt()) { if (at == tag.to || text.charAt(at) != '(') without(add(tag, "'@param' names nothing"), "Remove '@param' tag", doc, tag); return; }
    String own = name.group(1) == null ? name.group() : "<" + name.group(1) + ">"; if (!seen.add("@param " + own)) add(tag, "Another '@param' for '" + own + "' stands before this one"); else if (kind == 'm' && doc.next(name.end(), tag.to) == tag.to) without(r.add(TAGS, at, name.end(), "The tag says nothing about '" + own + "'"), "Remove '@param " + own + "' tag", doc, tag);
  }
  /** Whether only names in brackets stand in a text. */
  private boolean isLink(int at, int to) { return text.substring(at, to).replaceAll("(\\s|///)+", " ").strip().matches("(\\[[^\\]]*\\]\\s*)+"); }
  private void see(Doc doc, Tag tag, int at) {
    char c = text.charAt(at); if (Character.isLetterOrDigit(c) || "#(_$".indexOf(c) >= 0 || text.startsWith("<a", at)) return; int stop = text.indexOf('\n', at); if (stop < 0 || stop > tag.to) stop = tag.to; if (c == '{') for (Tag one : doc.inner) if (one.brace == at) stop = one.to + 1; if (c == '"' && text.substring(at + 1, stop).indexOf('"') >= 0) return;
    r.add(TAGS, at, stop, "'@see' takes a class, a member, a text in quotes or a link");
  }
  /** The end of a word. */
  private int after(Doc doc, int at) { while (at < doc.end && (Character.isJavaIdentifierPart(text.charAt(at)) || text.charAt(at) == '.' && at + 1 < doc.end && Character.isJavaIdentifierStart(text.charAt(at + 1)))) at++; return at; }

  /** Exceptions in the comment of a method that it never throws. */
  private void thrown(Doc doc) {
    if (!(doc.of instanceof MethodDeclaration m)) return; for (Tag tag : doc.blocks) {
      if (!tag.name.equals("throws") && !tag.name.equals("exception")) continue; int at = doc.next(tag.from, tag.to); if (!(doc.names.get(at) instanceof Name name) || !(name.resolveBinding() instanceof ITypeBinding type) || type.isRecovered()) continue; String own = "Remove '@" + tag.name + "' tag"; ITypeBinding above = LanguagePairs.upperBound(type);
      if (!isThrowable(above)) { without(r.add(TAGS, at, Code.end(name), "'" + type.getName() + "' can't be thrown"), own, doc, tag); continue; } if (Code.isA(above, "java.lang.RuntimeException") || Code.isA(above, "java.lang.Error")) continue; boolean told = false;
      for (Object item : m.thrownExceptionTypes()) { ITypeBinding one = ((Type) item).resolveBinding(); if (one == null || one.isRecovered() || type.isSubTypeCompatible(one) || above.isSubTypeCompatible(one)) told = true; } if (!told) without(r.add(TAGS, at, Code.end(name), "The method doesn't declare that it throws '" + type.getName() + "'"), own, doc, tag);
    }
  }
  private static boolean isThrowable(ITypeBinding type) { return Code.isA(type, "java.lang.Throwable"); }
  /** Links of a comment to its own declaration. */
  private void selves(Doc doc) {
    if (r.on("JavadocDeclaration.IGNORE_SELF_REFS")) return; if (doc.of instanceof AbstractTypeDeclaration t && t.resolveBinding() != null) for (Tag tag : doc.inner) if (LINKS.contains(tag.name) && isMade(doc, tag, t.resolveBinding())) add(tag, "The link leads to the comment it stands in");
    List<IBinding> own = own(doc.of); if (own.isEmpty()) return; for (Tag tag : doc.inner) { if (!LINKS.contains(tag.name)) continue; IBinding to = target(doc, tag); if (to != null) for (IBinding one : own) if (one.isEqualTo(to)) { add(tag, "The link leads to the comment it stands in"); break; } }
  }
  private static List<IBinding> own(ASTNode of) {
    List<IBinding> all = new ArrayList<>(); if (of instanceof MethodDeclaration m) all.add(m.resolveBinding()); else if (of instanceof AnnotationTypeMemberDeclaration m) all.add(m.resolveBinding()); else if (of instanceof EnumConstantDeclaration c) all.add(c.resolveVariable()); else if (of instanceof FieldDeclaration f) for (Object item : f.fragments()) all.add(((VariableDeclaration) item).resolveBinding()); all.removeIf(Objects::isNull); return all;
  }
  /** Whether a link names a constructor that a class doesn't have: it leads to the class then. */
  private boolean isMade(Doc doc, Tag tag, ITypeBinding own) {
    ASTNode node = doc.names.get(value(doc, tag)); ITypeBinding in = node instanceof MemberRef || node instanceof MethodRef ? place(doc, node) : null; if (in == null) return false; String name = (node instanceof MemberRef m ? m.getName() : ((MethodRef) node).getName()).getIdentifier();
    if (node instanceof MethodRef m ? !m.parameters().isEmpty() || isWritten(method(in, m)) : field(in, name) != null || methods(in, name).stream().anyMatch(LanguageTags::isWritten)) return false; while (in != null && !in.getErasure().getName().equals(name)) in = in.getDeclaringClass(); return in != null && in.getErasure().isEqualTo(own.getErasure());
  }
  /** Whether a class has a method itself or from one above it, not from one around it. */
  private static boolean isOf(ITypeBinding in, IMethodBinding m) { ITypeBinding by = m.getDeclaringClass(); return in.getErasure().isEqualTo(by.getErasure()) || LanguageScope.isBelow(in, by); }
  private static boolean isWritten(IMethodBinding m) { return m != null && !m.isDefaultConstructor(); }
  /** The member a link leads to, when there is only one. */
  private IBinding target(Doc doc, Tag tag) {
    int at = value(doc, tag); ASTNode node = doc.names.get(at); if (node == null) { if (!tag.name.equals("value")) return null; String word = word(at, tag.to); if (word.startsWith("#")) word = word.substring(1); IVariableBinding f = word.isEmpty() ? null : field(LanguageScope.type(LanguageScope.holder(doc.of)), word); return f == null ? null : f.getVariableDeclaration(); }
    ITypeBinding in = place(doc, node); if (in == null) return null; if (node instanceof MethodRef m) { IMethodBinding found = method(in, m); return found == null ? null : found.getMethodDeclaration(); } if (!(node instanceof MemberRef m)) return null;
    IVariableBinding f = field(in, m.getName().getIdentifier()); if (f != null) return f.getVariableDeclaration(); List<IMethodBinding> all = methods(in, m.getName().getIdentifier()); if (all.stream().anyMatch(one -> isOf(in, one))) all.removeIf(one -> !isOf(in, one)); return all.size() == 1 ? all.get(0).getMethodDeclaration() : null;
  }
  private String word(int at, int to) { int end = at; while (end < to && !Character.isWhitespace(text.charAt(end))) end++; return text.substring(at, end); }
  /** Where the name in a link begins; a format can stand before that of a value. */
  private int value(Doc doc, Tag tag) { int at = doc.next(tag.from, tag.to); if (tag.name.equals("value") && at < tag.to && text.charAt(at) == '%') at = doc.next(at + word(at, tag.to).length(), tag.to); return at; }

  private void names(Doc doc) {
    for (Tag tag : doc.inner) if (tag.name.equals("value")) constant(doc, tag); else if (LINKS.contains(tag.name)) { int at = doc.next(tag.from, tag.to); if (!address(doc, tag, at)) lead(doc, tag, doc.names.get(at)); }
    for (Tag tag : doc.blocks) { int at = doc.next(tag.from, tag.to); if (tag.name.equals("param")) variable(doc, tag, at); else if (TYPES.contains(tag.name) && !(tag.name.equals("see") && address(doc, tag, at))) lead(doc, tag, doc.names.get(at)); }
    if (doc.marked) for (Object item : doc.doc.tags()) links(doc, (TagElement) item);
  }
  /** The names in brackets of a comment in Markdown. */
  private void links(Doc doc, TagElement in) {
    for (Object part : in.fragments()) if (part instanceof TagElement tag) {
      int from = tag.getStartPosition(), to = Code.end(tag); if (text.charAt(from) != '[') { links(doc, tag); continue; } Object last = tag.fragments().isEmpty() ? null : tag.fragments().get(tag.fragments().size() - 1); if (!(last instanceof Name || last instanceof MemberRef || last instanceof MethodRef)) continue;
      ASTNode node = (ASTNode) last; int begin = text.lastIndexOf('[', node.getStartPosition()), end = text.indexOf(']', Code.end(node)); if (text.substring(from, to).contains("](") || end < 0 || !text.substring(Code.end(node), end).isBlank()) continue; Tag one = new Tag(); one.brace = from; one.to = to - 1; one.closed = true; one.name = text.substring(begin + 1, end); lead(doc, one, node);
    }
  }
  /** Whether an address stands where a name should. */
  private boolean address(Doc doc, Tag tag, int at) {
    Matcher url = URL.matcher(text).region(at, tag.to); if (url.lookingAt()) { int label = doc.next(url.end(), tag.to), to = tag.to; while (to > label && Character.isWhitespace(text.charAt(to - 1))) to--; boolean inner = tag.brace >= 0; if (!inner) { to = text.indexOf('\n', url.end()); if (to < 0 || to > tag.to) to = tag.to; label = Math.min(label, to); }
      String said = text.substring(label, Math.max(label, to)).strip(); r.add(NAMES, at, at + url.group(1).length(), "'" + url.group(1) + "' begins an address and is no name").fix("Replace URL with link", inner ? tag.brace : at, inner ? tag.to + 1 : Math.max(url.end(), label + text.substring(label, Math.max(label, to)).stripTrailing().length()), "<a href=\"" + url.group() + "\">" + (said.isEmpty() ? "..." : said) + "</a>"); return true; }
    Matcher scheme = SCHEME.matcher(text).region(at, tag.to); if (!scheme.lookingAt()) return false; r.add(NAMES, at, at + scheme.group(1).length(), "There is no '" + scheme.group(1) + "'"); return true;
  }

  /** A name that has to be one of the parameters. */
  private void variable(Doc doc, Tag tag, int at) {
    List<String> parameters = new ArrayList<>(), types = new ArrayList<>(); if (doc.of instanceof MethodDeclaration m) { for (Object item : m.isCompactConstructor() && m.getParent() instanceof RecordDeclaration own ? own.recordComponents() : m.parameters()) parameters.add(((VariableDeclaration) item).getName().getIdentifier()); names(m.typeParameters(), types); } else if (doc.of instanceof RecordDeclaration own) { for (Object item : own.recordComponents()) parameters.add(((VariableDeclaration) item).getName().getIdentifier()); names(own.typeParameters(), types); } else if (doc.of instanceof TypeDeclaration own) names(own.typeParameters(), types); else if (!(doc.of instanceof AbstractTypeDeclaration || doc.of instanceof AnnotationTypeMemberDeclaration)) return;
    Matcher name = PARAMETER.matcher(text).region(at, tag.to); if (!name.lookingAt()) return; boolean type = name.group(1) != null; String own = type ? name.group(1) : name.group(); if ((type ? types : parameters).contains(own)) return;
    Report.Problem p = r.add(NAMES, type ? name.start(1) : at, type ? name.end(1) : name.end(), type ? "There is no type parameter '" + own + "'" : "There is no parameter '" + own + "'"); for (Tag one : doc.blocks) if (one.name.equals("param")) { Matcher other = PARAMETER.matcher(text).region(doc.next(one.from, one.to), one.to); if (other.lookingAt()) parameters.remove(other.group()); }
    if (!parameters.isEmpty() && doc.of instanceof MethodDeclaration) { parameters.sort(Comparator.comparingInt(one -> distance(one, own))); p.fix("Change to …", at, name.end(), parameters.get(0)); p = p.other(); } without(p, "Remove @param " + (type ? "<" + own + ">" : own), doc, tag);
  }
  private static void names(List<?> parameters, List<String> all) { for (Object item : parameters) all.add(((TypeParameter) item).getName().getIdentifier()); }
  /** How many letters differ between two names. */
  private static int distance(String a, String b) {
    int[] row = new int[b.length() + 1]; for (int j = 0; j < row.length; j++) row[j] = j; for (int i = 1; i <= a.length(); i++) { int left = row[0]; row[0] = i; for (int j = 1; j < row.length; j++) { int up = row[j]; row[j] = Math.min(Math.min(row[j], row[j - 1]) + 1, left + (a.charAt(i - 1) == b.charAt(j - 1) ? 0 : 1)); left = up; } } return row[b.length()];
  }

  /** The value of a constant can be told, nothing else. */
  private void constant(Doc doc, Tag tag) {
    int at = value(doc, tag); if (at == tag.to) return; ASTNode node = doc.names.get(at); String word = word(at, tag.to); int end = node == null ? at + word.length() : Code.end(node); if (word.startsWith("#")) word = word.substring(1); IVariableBinding f = null; boolean known = false;
    if (node instanceof MemberRef || node instanceof MethodRef) { Name q = node instanceof MemberRef m ? m.getQualifier() : ((MethodRef) node).getQualifier(); if (!lead(doc, tag, node) && !(q != null && q.resolveBinding() == null)) return; ITypeBinding in = place(doc, node); if (in != null && node instanceof MemberRef m) f = field(in, m.getName().getIdentifier()); known = in != null && (f != null || node instanceof MethodRef || !methods(in, ((MemberRef) node).getName().getIdentifier()).isEmpty()); }
    else { ITypeBinding in = doc.of instanceof AbstractTypeDeclaration t ? t.resolveBinding() : LanguageScope.type(LanguageScope.holder(doc.of)); if (in == null) return; f = field(in, word); known = f != null || word.equals(in.getName()) || !methods(in, word).isEmpty(); if (!known) { remove(r.add(NAMES, at, end, "There is no '" + word + "'"), "Remove @value " + word, tag); return; } }
    if (known && f == null) r.add(NAMES, at, end, "'@value' needs a field"); else if (known && !Modifier.isStatic(f.getModifiers())) r.add(NAMES, at, end, "'@value' needs a static field"); else if (known && !isConstant(f.getVariableDeclaration())) r.add(NAMES, at, end, "'@value' needs a field whose value is a constant");
  }

  /** Whether the value of a field is written as a constant, even where the field can change. */
  private boolean isConstant(IVariableBinding f) { return f.getConstantValue() != null || (r.unit.findDeclaringNode(f) instanceof VariableDeclaration d ? d.getInitializer() != null && d.getInitializer().resolveConstantExpressionValue() != null : !Modifier.isFinal(f.getModifiers())); }

  /** Reports a name that leads nowhere, or to something that can't be used from here. True when it leads somewhere. */
  private boolean lead(Doc doc, Tag tag, ASTNode node) {
    if (node instanceof Name n) return type(doc, tag, n, n); Name q = node instanceof MemberRef m ? m.getQualifier() : node instanceof MethodRef m ? m.getQualifier() : null; if (node == null || q instanceof ModuleQualifiedName) return false; SimpleName name = node instanceof MemberRef m ? m.getName() : ((MethodRef) node).getName(); boolean known = q == null || type(doc, tag, q, node); String own = name.getIdentifier();
    if (node instanceof MethodRef m) for (Object item : m.parameters()) written(((MethodRefParameter) item).getType(), doc.of);
    ITypeBinding in = known ? place(doc, node) : null; if (known && in == null && q == null) return false; boolean open = true; if (!known && q.resolveBinding() instanceof ITypeBinding t && !t.isRecovered()) return false; IBinding found = null; boolean self = false;
    if (in != null) { if (node instanceof MethodRef m) { found = method(in, m); self = found == null && m.parameters().isEmpty() && isClass(in, own); } else { found = field(in, own); if (found == null) { List<IMethodBinding> all = methods(in, own); if (!all.isEmpty()) { found = all.get(0); for (IMethodBinding one : all) open &= isOpen(one.getModifiers(), one.getDeclaringClass(), doc.of); } else self = isClass(in, own); } } }
    String title = tag.at == 0 ? "Remove '" + tag.name + "' reference" : "Remove @" + tag.name + " " + text.substring(name.getStartPosition(), Code.end(node)).replaceAll("\\s*\\n[\\s*]*", " ");
    if (found == null && !self) { gone(r.add(NAMES, name, node instanceof MethodRef ? "There is no such '" + own + "()'" : "There is no '" + own + "'"), title, doc, tag); return false; }
    if (found != null && r.on("JavadocReference.REPORT_INACCESSIBLE")) { ITypeBinding declaring = found instanceof IMethodBinding m ? m.getDeclaringClass() : ((IVariableBinding) found).getDeclaringClass(); if (!open || declaring != null && !isOpen(found.getModifiers(), declaring, doc.of)) gone(r.add(NAMES, name, "'" + own + "' can't be used from here"), title, doc, tag); } return true;
  }
  private boolean type(Doc doc, Tag tag, Name name, ASTNode whole) {
    IBinding found = name.resolveBinding(); if (found instanceof IPackageBinding || found instanceof IModuleBinding || name instanceof ModuleQualifiedName) return true; SimpleName last = name instanceof QualifiedName q ? q.getName() : (SimpleName) name; Report.Problem p;
    if (found == null && isKnown(name, doc.of)) return true; if (!(found instanceof ITypeBinding t) || t.isRecovered() && !PACKAGES.contains(name.getFullyQualifiedName())) p = r.add(NAMES, last, "There is no class '" + name.getFullyQualifiedName() + "'"); else { ITypeBinding declaring = t.isMember() ? t.getDeclaringClass() : t; if (t.isPrimitive() || t.isTypeVariable() || !r.on("JavadocReference.REPORT_INACCESSIBLE") || isOpen(t.getErasure().getModifiers(), declaring, doc.of)) return true; p = r.add(NAMES, last, "'" + name.getFullyQualifiedName() + "' can't be used from here"); }
    if (tag.at == 0 && whole == name) gone(p, "Remove '" + tag.name + "' reference", doc, tag); return false;
  }
  /** Whether the type of a parameter is known; a name that isn't is reported. */
  private boolean written(Type type, ASTNode from) {
    while (type instanceof ArrayType a) type = a.getElementType(); if (!(type instanceof SimpleType s)) return true; Name name = s.getName(); if (s.resolveBinding() == null ? isKnown(name, from) : !s.resolveBinding().isRecovered()) return true; r.add(NAMES, name instanceof QualifiedName q ? q.getName() : name, "There is no class '" + name.getFullyQualifiedName() + "'"); return false;
  }
  /** The tree says nothing about the classes in a reference it can't follow: the names are looked up where a class usually comes from. */
  private boolean isKnown(Name name, ASTNode from) {
    String own = name.getFullyQualifiedName(); if (name instanceof QualifiedName q) return isClass(own) || PACKAGES.contains(own) || types().contains(q.getName().getIdentifier()) || isKnown(q.getQualifier(), from) && q.getQualifier().isSimpleName();
    if (isClass("java.lang." + own) || types().contains(own)) return true; for (ASTNode at = from; at != null; at = LanguageScope.holder(at)) { ITypeBinding in = LanguageScope.type(at); if (in != null && LanguageScope.member(in, own, new HashSet<>()) != null) return true; List<String> names = new ArrayList<>(); if (at instanceof TypeDeclaration t) names(t.typeParameters(), names); else if (at instanceof MethodDeclaration m) names(m.typeParameters(), names); if (names.contains(own)) return true; }
    for (Object item : r.unit.imports()) { ImportDeclaration one = (ImportDeclaration) item; if (one.isOnDemand() && !one.isStatic() && isClass(one.getName().getFullyQualifiedName() + "." + own)) return true; } return false;
  }
  private static final Set<String> PACKAGES = new HashSet<>(); static { for (java.lang.module.ModuleReference one : java.lang.module.ModuleFinder.ofSystem().findAll()) PACKAGES.addAll(one.descriptor().packages()); }
  private static boolean isClass(String name) { try { Class.forName(name, false, ClassLoader.getPlatformClassLoader()); return true; } catch (ClassNotFoundException | LinkageError e) { return false; } }
  private Set<String> types;
  /** The simple names of all classes this file uses or declares. */
  private Set<String> types() {
    if (types == null) { types = new HashSet<>(); r.unit.accept(new ASTVisitor() {
      @Override public boolean visit(SimpleName n) { if (n.resolveBinding() instanceof ITypeBinding t && !t.isRecovered() && !t.isTypeVariable()) types.add(n.getIdentifier()); return false; }
    }); } return types;
  }
  private void gone(Report.Problem p, String title, Doc doc, Tag tag) { if (tag.brace >= 0) remove(p, title, tag); else without(p, title, doc, tag); }
  private static void remove(Report.Problem p, String title, Tag tag) { if (tag.closed) p.fix(title, tag.brace, tag.to + 1, ""); }
  /** Takes out a tag that stands on lines of its own. */
  private void without(Report.Problem p, String title, Doc doc, Tag tag) {
    int next = doc.blocks.indexOf(tag) + 1; if (next < doc.blocks.size()) { p.fix(title, tag.at, tag.to, ""); return; } int to = tag.to, from = tag.at; while (to > tag.from && (Character.isWhitespace(text.charAt(to - 1)) || !doc.marked && text.charAt(to - 1) == '*' && text.substring(text.lastIndexOf('\n', to - 1) + 1, to - 1).isBlank())) to--;
    int line = text.lastIndexOf('\n', from - 1) + 1; if (line > doc.begin) { from = line - 1; if (from > 0 && text.charAt(from - 1) == '\r') from--; } p.fix(title, from, to, "");
  }

  /** The class whose members a reference means. */
  private static ITypeBinding place(Doc doc, ASTNode node) {
    Name q = node instanceof MemberRef m ? m.getQualifier() : node instanceof MethodRef m ? m.getQualifier() : null; if (q != null) return q.resolveBinding() instanceof ITypeBinding t && !t.isRecovered() ? t : null; if (doc.of instanceof AbstractTypeDeclaration t) return t.resolveBinding(); ASTNode in = LanguageScope.holder(doc.of); return in == null ? null : LanguageScope.type(in);
  }
  /** The class itself and those above it, then the ones around them. */
  private static List<ITypeBinding> all(ITypeBinding in) { List<ITypeBinding> all = new ArrayList<>(); for (ITypeBinding at = in; at != null; at = at.isMember() ? at.getDeclaringClass() : null) gather(at, all, new HashSet<>()); return all; }
  private static void gather(ITypeBinding type, List<ITypeBinding> all, Set<String> seen) { if (type == null || !seen.add(type.getErasure().getKey())) return; all.add(type); gather(type.getSuperclass(), all, seen); for (ITypeBinding one : type.getInterfaces()) gather(one, all, seen); }
  private static IVariableBinding field(ITypeBinding in, String name) { for (ITypeBinding type : all(in)) for (IVariableBinding f : type.getDeclaredFields()) if (f.getName().equals(name)) return f; return null; }
  private static boolean isClass(ITypeBinding in, String name) { for (ITypeBinding at = in; at != null; at = at.getDeclaringClass()) if (at.getErasure().getName().equals(name)) return true; return false; }
  private static List<IMethodBinding> methods(ITypeBinding in, String name) {
    List<IMethodBinding> all = new ArrayList<>(); for (ITypeBinding type : all(in)) { for (IMethodBinding m : type.getDeclaredMethods()) if (m.getName().equals(name) && (!m.isConstructor() || isClass(in, name)) && all.stream().noneMatch(one -> one.overrides(m) || one.isSubsignature(m))) all.add(m); } return all;
  }
  private static IMethodBinding method(ITypeBinding in, MethodRef ref) {
    String name = ref.getName().getIdentifier(); List<?> given = ref.parameters(); for (ITypeBinding type : all(in)) for (IMethodBinding m : type.getDeclaredMethods()) {
      if (!m.getName().equals(name) || m.getParameterTypes().length != given.size()) continue; boolean same = true; for (int i = 0; i < given.size() && same; i++) { MethodRefParameter one = (MethodRefParameter) given.get(i); ITypeBinding own = one.getType().resolveBinding(), wanted = m.getParameterTypes()[i]; if (own == null) { same = false; break; } if (one.isVarargs()) own = own.createArrayType(1); same = own.getErasure().getQualifiedName().equals(wanted.getErasure().getQualifiedName()); } if (same) return m;
    } return null;
  }
  /** Whether what has these modifiers in a class can be used where a comment stands. */
  private static boolean isOpen(int modifiers, ITypeBinding declaring, ASTNode from) {
    if (Modifier.isPublic(modifiers) || declaring.isInterface() && !Modifier.isPrivate(modifiers)) return true; ITypeBinding here = from instanceof AbstractTypeDeclaration t ? t.resolveBinding() : LanguageScope.holder(from) == null ? null : LanguageScope.type(LanguageScope.holder(from)); if (here == null) return true; if (Modifier.isPrivate(modifiers)) return outmost(here).getErasure().isEqualTo(outmost(declaring).getErasure());
    if (LanguageScope.isSamePackage(here, declaring)) return true; if (Modifier.isProtected(modifiers)) for (ITypeBinding at = here; at != null; at = at.getDeclaringClass()) if (LanguageScope.isBelow(at, declaring)) return true; return false;
  }
  private static ITypeBinding outmost(ITypeBinding type) { while (type.getDeclaringClass() != null) type = type.getDeclaringClass(); return type; }
}
