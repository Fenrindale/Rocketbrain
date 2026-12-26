import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.Set;
import org.eclipse.jdt.core.dom.*;

/** The names that fixes give to new variables. */
final class StatementNames {
  private StatementNames() {}

  /** The name of one item of a collection or an array: the singular of its name, otherwise one after the type. */
  static String one(Expression all, ITypeBinding type, ASTNode place) {
    all = Code.bare(all); String name = all instanceof SimpleName s ? s.getIdentifier() : all instanceof QualifiedName q ? q.getName().getIdentifier() : all instanceof FieldAccess f ? f.getName().getIdentifier() : "", single = singular(name); List<String> names = new ArrayList<>(after(type)); if (single != null) names.add(0, single); return free(place, names);
  }
  /** The first of some names that nothing else around a place has. */
  static String free(ASTNode place, List<String> names) {
    for (String name : names) if (!isTaken(place, name)) return name; for (int i = 1; ; i++) if (!isTaken(place, names.get(0) + i)) return names.get(0) + i;
  }
  /** Whether a variable known at a place, one that comes later in the method or a field of a class around has the name. */
  static boolean isTaken(ASTNode place, String name) {
    if (Code.isTaken(place, name) || isField(place, name)) return true; boolean[] taken = { false }; ASTNode body = Code.body(place);
    if (body != null) body.accept(new ASTVisitor() { @Override public boolean preVisit2(ASTNode n) { if (n instanceof VariableDeclaration v && v.getStartPosition() > place.getStartPosition() && v.getName().getIdentifier().equals(name)) taken[0] = true; return !taken[0]; } }); return taken[0];
  }
  /** Whether the code behind a place in the same block has a name that this statement declares: then it can't move there. */
  static boolean isAgain(Statement s, Statement place) {
    if (!(s instanceof VariableDeclarationStatement d)) return false; List<?> all = place.getParent() instanceof Block b ? b.statements() : place.getParent() instanceof SwitchStatement w ? w.statements() : List.of(place); boolean[] taken = { false };
    for (Object f : d.fragments()) { String name = ((VariableDeclaration) f).getName().getIdentifier(); for (Object other : all.subList(all.indexOf(place) + 1, all.size())) ((Statement) other).accept(new ASTVisitor() { @Override public boolean visit(SimpleName x) { taken[0] |= x.getIdentifier().equals(name); return false; } }); } return taken[0];
  }

  static boolean isField(ASTNode place, String name) {
    for (ASTNode up = place; up != null; up = up.getParent()) { ITypeBinding in = up instanceof AbstractTypeDeclaration t ? t.resolveBinding() : up instanceof AnonymousClassDeclaration a ? a.resolveBinding() : null; for (ITypeBinding t = in; t != null; t = t.getSuperclass()) for (IVariableBinding f : t.getDeclaredFields()) if (f.getName().equals(name) && (t == in || !Modifier.isPrivate(f.getModifiers()))) return true; } return false;
  }

  // ---- after the type
  static List<String> after(ITypeBinding t) {
    if (t == null) return List.of("value", "item"); if (t.isCapture() || t.isWildcardType()) { ITypeBinding wild = t.isCapture() ? t.getWildcard() : t; return wild.getBound() == null || !wild.isUpperbound() ? List.of("o", "object") : after(wild.getBound()); } if (t.isTypeVariable()) return List.of(whole(t), "value", "item");
    if (t.isPrimitive()) return switch (t.getName()) { case "int" -> List.of("i", "j", "k", "l", "m", "n", "value", "item"); case "long" -> List.of("l", "value", "item"); case "boolean", "byte" -> List.of("b", "value", "item"); case "char" -> List.of("c", "value", "item"); case "double", "float" -> List.of("v", "value", "item"); default -> List.of("value", "item"); };
    if (Code.is(t, "java.lang.String")) return List.of("s", "string"); if (Code.is(t, "java.lang.Object")) return List.of("o", "object"); if (t.isArray()) return List.of(plural(whole(t.getElementType())), "value", "item"); ITypeBinding[] of = t.getTypeArguments();
    if (Code.is(t, "java.util.Optional") && of.length == 1) return after(of[0]); if (of.length == 1 && Code.isA(t, "java.lang.Iterable")) { String one = whole(of[0].isParameterizedType() ? of[0].getErasure() : of[0]); return List.of(plural(one), one + t.getErasure().getName(), "value", "item"); }
    if (Code.isA(t, "java.lang.Throwable") && t.getName().endsWith("Exception")) return List.of("e", whole(t)); return List.of(whole(t), "value", "item");
  }
  /** Names for the variable of a pattern: a boxed number is called like a plain one. */
  static List<String> pattern(ITypeBinding type, ASTNode place) {
    ITypeBinding plain = switch (Code.name(type)) { case "java.lang.Integer" -> place.getAST().resolveWellKnownType("int"); case "java.lang.Character" -> place.getAST().resolveWellKnownType("char"); case "java.lang.Long", "java.lang.Double", "java.lang.Float", "java.lang.Short", "java.lang.Byte", "java.lang.Boolean" -> place.getAST().resolveWellKnownType(type.getName().toLowerCase(java.util.Locale.ROOT)); default -> null; };
    List<String> all = new ArrayList<>(after(type)); all.remove("e"); if (plain != null) all.add(0, after(plain).get(0)); return all;
  }
  /** The whole name of a type, as a name of a variable: Map.Entry<String, Integer> gives stringIntegerEntry. */
  private static String whole(ITypeBinding t) {
    if (t.isCapture() || t.isWildcardType()) { ITypeBinding bound = t.isCapture() ? t.getWildcard().getBound() : t.getBound(); return bound == null ? "object" : whole(bound); } if (t.isArray()) return plural(whole(t.getElementType()));
    StringBuilder out = new StringBuilder(); if (!Code.is(t, "java.lang.Class")) for (ITypeBinding one : t.getTypeArguments()) if (!(one.isWildcardType() && one.getBound() == null) && !one.isCapture()) { String part = whole(one); out.append(out.isEmpty() ? part : Character.toUpperCase(part.charAt(0)) + part.substring(1)); }
    String name = t.getErasure().getName(); if (t.isTypeVariable()) name = t.getName(); else if (name.endsWith("Impl") && name.length() > 4) name = name.substring(0, name.length() - 4); return out.isEmpty() ? t.isPrimitive() ? name : allowed(lower(name)) : out + name;
  }
  private static String lower(String name) { int run = 0; while (run < name.length() && Character.isUpperCase(name.charAt(run))) run++; int low = run <= 1 || run == name.length() ? run : run - 1; return name.substring(0, low).toLowerCase(java.util.Locale.ROOT) + name.substring(low); }
  private static String allowed(String name) { return !javax.lang.model.SourceVersion.isKeyword(name) ? name : ("aeiou".indexOf(name.charAt(0)) < 0 ? "a" : "an") + Character.toUpperCase(name.charAt(0)) + name.substring(1); }
  private static String plural(String name) { return name.endsWith("y") && name.length() > 1 && "aeiou".indexOf(name.charAt(name.length() - 2)) < 0 ? name.substring(0, name.length() - 1) + "ies" : name.matches(".*(?:s|x|z|ch|sh)") ? name + "es" : name + "s"; }

  // ---- after a plural
  private static final Set<String> SAME = Set.of("series", "species", "news", "headquarters", "scissors", "jeans", "gas", "alias", "atlas", "tos", "ofs");
  private static final Map<String, String> ODD = Map.ofEntries(Map.entry("people", "person"), Map.entry("oxen", "ox"), Map.entry("pies", "pie"), Map.entry("ties", "tie"), Map.entry("lies", "lie"), Map.entry("movies", "movie"), Map.entry("cookies", "cookie"), Map.entry("zombies", "zombie"), Map.entry("axes", "axe"), Map.entry("bases", "basis"), Map.entry("quizzes", "quiz"),
    Map.entry("heroes", "hero"), Map.entry("echoes", "echo"), Map.entry("cargoes", "cargo"), Map.entry("torpedoes", "torpedo"), Map.entry("volcanoes", "volcano"), Map.entry("embargoes", "embargo"), Map.entry("genera", "genus"), Map.entry("lives", "life"), Map.entry("knives", "knife"), Map.entry("wives", "wife"), Map.entry("leaves", "leaf"), Map.entry("loaves", "loaf"), Map.entry("wolves", "wolf"), Map.entry("calves", "calf"), Map.entry("halves", "half"), Map.entry("scarves", "scarf"), Map.entry("shelves", "shelf"), Map.entry("selves", "self"), Map.entry("thieves", "thief"), Map.entry("hooves", "hoof"), Map.entry("wharves", "wharf"), Map.entry("dwarves", "dwarf"), Map.entry("elves", "elf"));
  private static final String[][] ENDS = { { "children", "child" }, { "data", "datum" }, { "men", "man" }, { "feet", "foot" }, { "teeth", "tooth" }, { "geese", "goose" }, { "mice", "mouse" }, { "criteria", "criterion" }, { "bacteria", "bacterium" }, { "errata", "erratum" }, { "strata", "stratum" }, { "addenda", "addendum" }, { "indices", "index" }, { "vertices", "vertex" }, { "matrices", "matrix" }, { "appendices", "appendix" }, { "codices", "codex" },
    { "radii", "radius" }, { "stimuli", "stimulus" }, { "cacti", "cactus" }, { "fungi", "fungus" }, { "foci", "focus" }, { "nuclei", "nucleus" }, { "alumni", "alumnus" }, { "octopi", "octopus" }, { "syllabi", "syllabus" }, { "analyses", "analysis" }, { "crises", "crisis" }, { "theses", "thesis" }, { "hypotheses", "hypothesis" }, { "synopses", "synopsis" }, { "emphases", "emphasis" }, { "tatoes", "tato" }, { "matoes", "mato" }, { "ss", null }, { "us", null }, { "is", null }, { "ies", "y" }, { "ches", "ch" }, { "shes", "sh" }, { "sses", "ss" }, { "xes", "x" },
    { "nses", "ns" }, { "rses", "rs" }, { "lses", "ls" }, { "gases", "gas" }, { "aliases", "alias" }, { "statuses", "status" }, { "buses", "bus" }, { "viruses", "virus" }, { "s", "" } };
  /** The singular of the last word of a name, or null. */
  private static String singular(String name) {
    if (name.isEmpty() || !Character.isLetter(name.charAt(name.length() - 1))) return null; if (name.contains("_") || name.equals(name.toUpperCase(java.util.Locale.ROOT))) { StringBuilder out = new StringBuilder(); for (String part : name.split("_+")) if (!part.isEmpty()) { String word = part.equals(part.toUpperCase(java.util.Locale.ROOT)) ? part.toLowerCase(java.util.Locale.ROOT) : part; out.append(out.isEmpty() ? word : Character.toUpperCase(word.charAt(0)) + word.substring(1)); } name = out.toString(); }
    int at = name.length(); while (at > 0 && !Character.isUpperCase(name.charAt(at - 1))) at--; if (at > 0) at--; String word = name.substring(at), low = word.toLowerCase(java.util.Locale.ROOT), one = null; if (SAME.contains(low)) return null;
    if (ODD.containsKey(low)) one = ODD.get(low); else for (String[] end : ENDS) if (low.endsWith(end[0]) && (end[1] != null || low.length() > 2)) { if (end[1] == null) return null; one = low.substring(0, low.length() - end[0].length()) + end[1]; break; } if (one == null || at + one.length() == 0) return null;
    if (at > 0 || Character.isUpperCase(word.charAt(0))) one = one.isEmpty() ? "" : Character.toUpperCase(one.charAt(0)) + one.substring(1); String single = lower(name.substring(0, at) + one); return single.isEmpty() || !Character.isJavaIdentifierStart(single.charAt(0)) ? null : allowed(single);
  }
}
