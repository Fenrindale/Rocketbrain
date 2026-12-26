import java.util.ArrayList;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import org.eclipse.jdt.core.dom.*;

/** Plain numbers where a class of the library has named constants. */
final class BugConstants extends ASTVisitor {
  /** The constants that go together, with their numbers. Flags may be joined with '|'. */
  private record Family(boolean flags, Map<String, Long> names) {}
  // One line for the constants of a family ("+" for flags), and below it what takes them: method/arguments#place, or method= for what gives one of them. "new" is the constructor.
  private static final String KNOWN = """
    java.util.Calendar ERA=0 YEAR=1 MONTH=2 WEEK_OF_YEAR=3 WEEK_OF_MONTH=4 DATE=5 DAY_OF_MONTH=5 DAY_OF_YEAR=6 DAY_OF_WEEK=7 DAY_OF_WEEK_IN_MONTH=8 AM_PM=9 HOUR=10 HOUR_OF_DAY=11 MINUTE=12 SECOND=13 MILLISECOND=14 ZONE_OFFSET=15 DST_OFFSET=16
     java.util.Calendar get/1#0 getActualMaximum/1#0 getActualMinimum/1#0 getGreatestMinimum/1#0 getLeastMaximum/1#0 getMaximum/1#0 getMinimum/1#0 getDisplayName/3#0 getDisplayNames/3#0 isSet/1#0 clear/1#0 add/2#0 roll/2#0 set/2#0
    java.util.Calendar JANUARY=0 FEBRUARY=1 MARCH=2 APRIL=3 MAY=4 JUNE=5 JULY=6 AUGUST=7 SEPTEMBER=8 OCTOBER=9 NOVEMBER=10 DECEMBER=11
     java.util.Calendar set/3#1 set/5#1 set/6#1
     java.util.GregorianCalendar new/3#1 new/5#1 new/6#1
     java.util.Date new/3#1 new/5#1 new/6#1 UTC/6#1 setMonth/1#0 getMonth=
    java.util.Calendar SUNDAY=1 MONDAY=2 TUESDAY=3 WEDNESDAY=4 THURSDAY=5 FRIDAY=6 SATURDAY=7
     java.util.Calendar setFirstDayOfWeek/1#0 setWeekDate/3#2 getFirstDayOfWeek=
    java.util.Calendar AM=0 PM=1
     java.util.Calendar
    java.util.Calendar SHORT=1 LONG=2
     java.util.Calendar getDisplayName/3#1
    java.util.Calendar SHORT=1 LONG=2 ALL_STYLES=0
     java.util.Calendar getDisplayNames/3#1
    + java.util.regex.Pattern UNIX_LINES=1 CASE_INSENSITIVE=2 COMMENTS=4 MULTILINE=8 LITERAL=16 DOTALL=32 UNICODE_CASE=64 CANON_EQ=128 UNICODE_CHARACTER_CLASS=256
     java.util.regex.Pattern compile/2#1 flags=
    + java.util.Spliterator ORDERED=16 DISTINCT=1 SORTED=4 SIZED=64 NONNULL=256 IMMUTABLE=1024 CONCURRENT=4096 SUBSIZED=16384
     java.util.Spliterator hasCharacteristics/1#0 characteristics=
     java.util.Spliterators.AbstractSpliterator new/2#1
     java.util.Spliterators.AbstractIntSpliterator new/2#1
     java.util.Spliterators.AbstractLongSpliterator new/2#1
     java.util.Spliterators.AbstractDoubleSpliterator new/2#1
     java.util.Spliterators spliterator/2#1 spliterator/3#2 spliterator/4#3 spliteratorUnknownSize/2#1
    java.util.zip.ZipEntry STORED=0 DEFLATED=8
     java.util.zip.ZipEntry setMethod/1#0 getMethod=
    + java.lang.reflect.Modifier PUBLIC=1 PRIVATE=2 PROTECTED=4 STATIC=8 FINAL=16 SYNCHRONIZED=32 VOLATILE=64 TRANSIENT=128 NATIVE=256 INTERFACE=512 ABSTRACT=1024 STRICT=2048
     java.lang.Class getModifiers=
     java.lang.reflect.Member getModifiers=
     java.lang.reflect.Executable getModifiers=
    + java.nio.channels.SelectionKey OP_READ=1 OP_WRITE=4 OP_CONNECT=8 OP_ACCEPT=16
     java.nio.channels.SelectionKey interestOps/1#0 interestOps= readyOps=
     java.nio.channels.SelectableChannel register/2#1 register/3#1 validOps=
    java.sql.Connection TRANSACTION_NONE=0 TRANSACTION_READ_UNCOMMITTED=1 TRANSACTION_READ_COMMITTED=2 TRANSACTION_REPEATABLE_READ=4 TRANSACTION_SERIALIZABLE=8
     java.sql.Connection setTransactionIsolation/1#0 getTransactionIsolation=
    java.sql.ResultSet TYPE_FORWARD_ONLY=1003 TYPE_SCROLL_INSENSITIVE=1004 TYPE_SCROLL_SENSITIVE=1005
     java.sql.Connection createStatement/2#0 createStatement/3#0 prepareStatement/3#1 prepareStatement/4#1
     java.sql.ResultSet getType=
     java.sql.Statement getResultSetType=
    java.sql.ResultSet CONCUR_READ_ONLY=1007 CONCUR_UPDATABLE=1008
     java.sql.Connection createStatement/2#1 createStatement/3#1 prepareStatement/3#2 prepareStatement/4#2
     java.sql.ResultSet getConcurrency=
     java.sql.Statement getResultSetConcurrency=
    java.sql.ResultSet HOLD_CURSORS_OVER_COMMIT=1 CLOSE_CURSORS_AT_COMMIT=2
     java.sql.Connection createStatement/3#2 prepareStatement/4#3
     java.sql.ResultSet getHoldability=
    java.sql.ResultSet FETCH_FORWARD=1000 FETCH_REVERSE=1001 FETCH_UNKNOWN=1002
     java.sql.ResultSet setFetchDirection/1#0 getFetchDirection=
     java.sql.Statement setFetchDirection/1#0 getFetchDirection=
    java.sql.Statement RETURN_GENERATED_KEYS=1 NO_GENERATED_KEYS=2
     java.sql.Connection prepareStatement/2#1
     java.sql.Statement execute/2#1 executeUpdate/2#1
    java.sql.Statement CLOSE_CURRENT_RESULT=1 KEEP_CURRENT_RESULT=2 CLOSE_ALL_RESULTS=3
     java.sql.Statement getMoreResults/1#0
    java.sql.DatabaseMetaData sqlStateXOpen=1 sqlStateSQL=2 sqlStateSQL99=2
     java.sql.DatabaseMetaData getSQLStateType=
    java.sql.ParameterMetaData parameterModeIn=1 parameterModeOut=4 parameterModeInOut=2 parameterModeUnknown=0
     java.sql.ParameterMetaData getParameterMode=
    java.sql.ParameterMetaData parameterNoNulls=0 parameterNullable=1 parameterNullableUnknown=2
     java.sql.ParameterMetaData isNullable=
    java.sql.ResultSetMetaData columnNoNulls=0 columnNullable=1 columnNullableUnknown=2
     java.sql.ResultSetMetaData isNullable=
    javax.naming.event.NamingEvent OBJECT_ADDED=0 OBJECT_REMOVED=1 OBJECT_RENAMED=2 OBJECT_CHANGED=3
     javax.naming.event.NamingEvent new/5#1 getType=
    java.awt.Adjustable HORIZONTAL=0 VERTICAL=1
     javax.swing.JScrollBar new/1#0 new/5#0
    java.awt.event.AdjustmentEvent UNIT_INCREMENT=1 UNIT_DECREMENT=2 BLOCK_INCREMENT=4 BLOCK_DECREMENT=3 TRACK=5
     java.awt.event.AdjustmentEvent new/5#2 getAdjustmentType=
    java.awt.geom.Arc2D OPEN=0 CHORD=1 PIE=2
     java.awt.geom.Arc2D new/1#0 setArc/7#6 setArc/5#4 setArc/4#3 setArcByCenter/6#5 setArcType/1#0 getArcType=
     java.awt.geom.Arc2D.Double new/1#0 new/4#3 new/7#6
     java.awt.geom.Arc2D.Float new/1#0 new/4#3 new/7#6
    java.awt.BasicStroke CAP_BUTT=0 CAP_ROUND=1 CAP_SQUARE=2
     java.awt.BasicStroke new/3#1 new/4#1 new/6#1 getEndCap=
    java.awt.BasicStroke JOIN_BEVEL=2 JOIN_MITER=0 JOIN_ROUND=1
     java.awt.BasicStroke new/3#2 new/4#2 new/6#2 getLineJoin=
    java.awt.Cursor DEFAULT_CURSOR=0 CROSSHAIR_CURSOR=1 TEXT_CURSOR=2 WAIT_CURSOR=3 SW_RESIZE_CURSOR=4 SE_RESIZE_CURSOR=5 NW_RESIZE_CURSOR=6 NE_RESIZE_CURSOR=7 N_RESIZE_CURSOR=8 S_RESIZE_CURSOR=9 W_RESIZE_CURSOR=10 E_RESIZE_CURSOR=11 HAND_CURSOR=12 MOVE_CURSOR=13 CUSTOM_CURSOR=-1
     java.awt.Cursor new/1#0 getPredefinedCursor/1#0 getType=
    java.awt.FlowLayout LEFT=0 CENTER=1 RIGHT=2 LEADING=3 TRAILING=4
     java.awt.FlowLayout new/1#0 new/3#0 setAlignment/1#0 getAlignment=
    + java.awt.Font PLAIN=0 BOLD=1 ITALIC=2
     java.awt.Font new/3#1 deriveFont/1#0 deriveFont/2#0 getStyle=
    java.awt.Label LEFT=0 CENTER=1 RIGHT=2
     java.awt.Label setAlignment/1#0 getAlignment=
    + java.awt.event.HierarchyEvent PARENT_CHANGED=1 DISPLAYABILITY_CHANGED=2 SHOWING_CHANGED=4
     java.awt.event.HierarchyEvent new/5#4 getChangeFlags=
    java.awt.event.ItemEvent SELECTED=1 DESELECTED=2
     java.awt.event.ItemEvent new/4#3 getStateChange=
    java.awt.event.MouseWheelEvent WHEEL_UNIT_SCROLL=0 WHEEL_BLOCK_SCROLL=1
     java.awt.event.MouseWheelEvent new/14#10 new/13#10 new/11#8 getScrollType=
    + java.awt.event.InputEvent SHIFT_MASK=1 CTRL_MASK=2 META_MASK=4 ALT_MASK=8 ALT_GRAPH_MASK=32 BUTTON1_MASK=16 BUTTON2_MASK=8 BUTTON3_MASK=4 SHIFT_DOWN_MASK=64 CTRL_DOWN_MASK=128 META_DOWN_MASK=256 ALT_DOWN_MASK=512 BUTTON1_DOWN_MASK=1024 BUTTON2_DOWN_MASK=2048 BUTTON3_DOWN_MASK=4096 ALT_GRAPH_DOWN_MASK=8192
     java.awt.AWTKeyStroke new/4#2 getAWTKeyStroke/2#1 getAWTKeyStroke/3#1 getModifiers=
     javax.swing.KeyStroke getKeyStroke/2#1 getKeyStroke/3#1
     java.awt.Toolkit getMenuShortcutKeyMask= getMenuShortcutKeyMaskEx=
    + java.awt.event.InputEvent SHIFT_DOWN_MASK=64 CTRL_DOWN_MASK=128 META_DOWN_MASK=256 ALT_DOWN_MASK=512 BUTTON1_DOWN_MASK=1024 BUTTON2_DOWN_MASK=2048 BUTTON3_DOWN_MASK=4096 ALT_GRAPH_DOWN_MASK=8192
     java.awt.event.MouseEvent new/9#3 new/8#3 new/11#3
     java.awt.event.InputEvent getModifiersEx=
    + java.awt.Event SHIFT_MASK=1 CTRL_MASK=2 META_MASK=4 ALT_MASK=8 java.awt.event.InputEvent ALT_GRAPH_MASK=32 BUTTON1_MASK=16
     java.awt.event.InputEvent getModifiers=
    + java.awt.Event SHIFT_MASK=1 CTRL_MASK=2 META_MASK=4 ALT_MASK=8 java.awt.event.InputEvent SHIFT_DOWN_MASK=64 CTRL_DOWN_MASK=128 META_DOWN_MASK=256 ALT_DOWN_MASK=512 BUTTON1_DOWN_MASK=1024 BUTTON2_DOWN_MASK=2048 BUTTON3_DOWN_MASK=4096 ALT_GRAPH_DOWN_MASK=8192
     java.awt.event.ActionEvent new/5#4 new/4#3 getModifiers=
     java.awt.event.KeyEvent new/5#3 new/6#3 new/7#3 getKeyModifiersText/1#0 setModifiers/1#0
     java.awt.event.MouseEvent getMouseModifiersText/1#0
     java.awt.event.MouseWheelEvent new/14#3 new/13#3 new/11#3
    javax.swing.BoxLayout X_AXIS=0 Y_AXIS=1 LINE_AXIS=2 PAGE_AXIS=3
     javax.swing.BoxLayout new/2#1 getAxis=
    javax.swing.JComponent WHEN_FOCUSED=0 WHEN_IN_FOCUSED_WINDOW=2 WHEN_ANCESTOR_OF_FOCUSED_COMPONENT=1
     javax.swing.JComponent getInputMap/1#0 setInputMap/2#0 registerKeyboardAction/4#3 registerKeyboardAction/3#2
    javax.swing.JOptionPane DEFAULT_OPTION=-1 YES_NO_OPTION=0 YES_NO_CANCEL_OPTION=1 OK_CANCEL_OPTION=2
     javax.swing.JOptionPane new/3#2 new/4#2 new/5#2 new/6#2 showConfirmDialog/4#3 showConfirmDialog/5#3 showConfirmDialog/6#3 showInternalConfirmDialog/4#3 showInternalConfirmDialog/5#3 showInternalConfirmDialog/6#3 showOptionDialog/8#3 showInternalOptionDialog/8#3 setOptionType/1#0 getOptionType=
    javax.swing.JOptionPane INFORMATION_MESSAGE=1 WARNING_MESSAGE=2 ERROR_MESSAGE=0 QUESTION_MESSAGE=3 PLAIN_MESSAGE=-1
     javax.swing.JOptionPane new/2#1 new/3#1 new/4#1 new/5#1 new/6#1 showConfirmDialog/5#4 showConfirmDialog/6#4 showInternalConfirmDialog/5#4 showInternalConfirmDialog/6#4 showOptionDialog/8#4 showInternalOptionDialog/8#4 showInputDialog/4#3 showInputDialog/7#3 showInternalInputDialog/4#3 showInternalInputDialog/7#3 showMessageDialog/4#3 showMessageDialog/5#3 showInternalMessageDialog/4#3 showInternalMessageDialog/5#3
    javax.swing.JSplitPane HORIZONTAL_SPLIT=1 VERTICAL_SPLIT=0
     javax.swing.JSplitPane new/2#0 new/3#0 new/4#0
    javax.swing.JTabbedPane WRAP_TAB_LAYOUT=0 SCROLL_TAB_LAYOUT=1
     javax.swing.JTabbedPane new/2#1 getTabLayoutPolicy=
    javax.swing.ListSelectionModel SINGLE_SELECTION=0 SINGLE_INTERVAL_SELECTION=1 MULTIPLE_INTERVAL_SELECTION=2
     javax.swing.ListSelectionModel setSelectionMode/1#0 getSelectionMode=
    javax.swing.ScrollPaneConstants VERTICAL_SCROLLBAR_AS_NEEDED=20 VERTICAL_SCROLLBAR_NEVER=21 VERTICAL_SCROLLBAR_ALWAYS=22
     javax.swing.JScrollPane new/2#0 new/3#1 getVerticalScrollBarPolicy=
    javax.swing.ScrollPaneConstants HORIZONTAL_SCROLLBAR_AS_NEEDED=30 HORIZONTAL_SCROLLBAR_NEVER=31 HORIZONTAL_SCROLLBAR_ALWAYS=32
     javax.swing.JScrollPane new/2#1 new/3#2 getHorizontalScrollBarPolicy=
    javax.swing.SwingConstants HORIZONTAL=0 VERTICAL=1
     javax.swing.Scrollable getScrollableUnitIncrement/3#1 getScrollableBlockIncrement/3#1
    javax.swing.SwingConstants LEFT=2 CENTER=0 RIGHT=4 LEADING=10 TRAILING=11
     javax.swing.JLabel new/2#1 new/3#2
    javax.swing.SwingConstants TOP=1 BOTTOM=3 LEFT=2 RIGHT=4
     javax.swing.JTabbedPane new/1#0 new/2#0 getTabPlacement=
    javax.swing.SwingConstants NORTH=1 SOUTH=5 EAST=3 WEST=7
     javax.swing.plaf.basic.BasicArrowButton new/1#0 new/5#0 setDirection/1#0 getDirection=
    javax.swing.WindowConstants DO_NOTHING_ON_CLOSE=0 HIDE_ON_CLOSE=1 DISPOSE_ON_CLOSE=2 EXIT_ON_CLOSE=3
     javax.swing.JFrame setDefaultCloseOperation/1#0
    javax.swing.border.BevelBorder RAISED=0 LOWERED=1
     javax.swing.border.BevelBorder new/1#0 getBevelType=
    javax.swing.border.EtchedBorder RAISED=0 LOWERED=1
     javax.swing.border.EtchedBorder new/1#0 getEtchType=
    javax.swing.border.TitledBorder DEFAULT_JUSTIFICATION=0 LEFT=1 CENTER=2 RIGHT=3 LEADING=4 TRAILING=5
     javax.swing.border.TitledBorder new/4#2 new/5#2 new/6#2 setTitleJustification/1#0 getTitleJustification=
    javax.swing.border.TitledBorder ABOVE_TOP=1 TOP=2 BELOW_TOP=3 ABOVE_BOTTOM=4 BOTTOM=5 BELOW_BOTTOM=6 DEFAULT_POSITION=0
     javax.swing.border.TitledBorder new/4#3 new/5#3 new/6#3 setTitlePosition/1#0 getTitlePosition=
    javax.swing.event.ListDataEvent CONTENTS_CHANGED=0 INTERVAL_ADDED=1 INTERVAL_REMOVED=2
     javax.swing.event.ListDataEvent new/4#1 getType=
    javax.swing.event.TableModelEvent INSERT=1 UPDATE=0 DELETE=-1
     javax.swing.event.TableModelEvent new/5#4 getType=
    javax.swing.tree.TreeSelectionModel SINGLE_TREE_SELECTION=1 CONTIGUOUS_TREE_SELECTION=2 DISCONTIGUOUS_TREE_SELECTION=4
     javax.swing.tree.TreeSelectionModel setSelectionMode/1#0 getSelectionMode=
    """;
  private static final Map<String, Family> TAKES = new HashMap<>(); private static final Family MONTHS, DAYS, HALVES;
  static {
    Family family = null; List<Family> all = new ArrayList<>(); // a line at the edge: constants, the lines below it: the places that take them
    for (String line : KNOWN.split("\n")) {
      String[] words = line.strip().split(" "); if (line.startsWith(" ")) { for (int i = 1; i < words.length; i++) TAKES.put(words[0] + '.' + words[i], family); continue; }
      Map<String, Long> names = new LinkedHashMap<>(); String type = ""; for (String word : words) { int sign = word.indexOf('='); if (sign > 0) names.put(type + '.' + word.substring(0, sign), Long.valueOf(word.substring(sign + 1))); else if (!word.equals("+")) type = word; } all.add(family = new Family(line.startsWith("+"), names));
    }
    MONTHS = all.get(1); DAYS = all.get(2); HALVES = all.get(3);
  }

  private final Report r; private final Map<IVariableBinding, List<Expression>> values = new HashMap<>(); private final Set<IVariableBinding> busy = new HashSet<>();
  BugConstants(Report report) { r = report; }
  @Override public boolean visit(CompilationUnit n) { return r.on("MagicConstant"); }

  // ---- what a place asks for
  private static Family family(IMethodBinding m, String behind) {
    if (m == null) return null; m = m.getMethodDeclaration(); Family own = TAKES.get(m.getDeclaringClass().getErasure().getQualifiedName() + '.' + (m.isConstructor() ? "new" : m.getName()) + behind); if (own != null || m.isConstructor()) return own;
    for (IMethodBinding up = Code.overridden(m); up != null; up = Code.overridden(up)) if ((own = TAKES.get(up.getDeclaringClass().getErasure().getQualifiedName() + '.' + up.getName() + behind)) != null) return own;
    return m.getDeclaringClass().isInterface() || Modifier.isStatic(m.getModifiers()) ? null : inherited(m.getDeclaringClass(), m, behind);
  }
  /** An abstract method that several types above declare may have its constants in only one of them. */
  private static Family inherited(ITypeBinding t, IMethodBinding m, String behind) {
    if (t == null) return null; for (ITypeBinding i : t.getInterfaces()) for (IMethodBinding other : i.getDeclaredMethods()) if (m.getName().equals(other.getName()) && m.overrides(other)) { Family own = TAKES.get(i.getErasure().getQualifiedName() + '.' + m.getName() + behind); if (own != null) return own; }
    return inherited(t.getSuperclass(), m, behind);
  }
  private static boolean isNumber(ITypeBinding t) { return Code.isPrimitive(t, "int") || Code.isPrimitive(t, "long"); }
  /** The constants that a call gives back. */
  private static Family given(Expression e) {
    e = Code.bare(e); if (!(e instanceof MethodInvocation) && !(e instanceof SuperMethodInvocation)) return null; IMethodBinding m = Code.method(e); if (m == null || !isNumber(m.getReturnType())) return null; Family own = family(m, "="); if (own != null) return own;
    if (!(e instanceof MethodInvocation c) || c.arguments().size() != 1 || !Code.calls(c, "java.util.Calendar", "get")) return null; Long field = Code.whole((Expression) c.arguments().get(0)); if (field == null) return null;
    return field == java.util.Calendar.MONTH ? MONTHS : field == java.util.Calendar.DAY_OF_WEEK ? DAYS : field == java.util.Calendar.AM_PM ? HALVES : null;
  }
  /** The constants a parameter stands for, in a method that overrides one of the library. */
  private Family taken(Expression e) {
    if (!(e instanceof SimpleName) || !(Code.variable(e) instanceof IVariableBinding v) || !v.isParameter()) return null; VariableDeclaration d = BugCode.declaration(r, v);
    if (d == null || !(d.getParent() instanceof MethodDeclaration m) || m.isConstructor() || !isNumber(v.getType())) return null; return family(Code.method(m), "/" + m.parameters().size() + "#" + m.parameters().indexOf(d));
  }
  /** The constants that an expression is compared with: those of a call, such a parameter, or a variable that never has another value than one of them. */
  private Family compared(Expression e) {
    Family own = given(e instanceof ParenthesizedExpression ? null : e); if (own == null) own = taken(e); if (own != null || !(e instanceof SimpleName) || !BugCode.isSettled(r, Code.variable(e))) return own;
    VariableDeclaration made = BugCode.declaration(r, Code.variable(e)); if (made == null || made.getInitializer() == null) return null; Expression from = Code.bare(made.getInitializer()); IMethodBinding m = Code.method(from); own = m == null ? taken(from) : family(m, "="); return own;
  }

  @Override public boolean visit(MethodInvocation n) { arguments(n); return true; }
  @Override public boolean visit(SuperMethodInvocation n) { arguments(n); return true; }
  @Override public boolean visit(ClassInstanceCreation n) { arguments(n); return true; }
  @Override public boolean visit(ConstructorInvocation n) { arguments(n); return true; }
  @Override public boolean visit(SuperConstructorInvocation n) { arguments(n); return true; }
  private void arguments(ASTNode call) {
    List<Expression> all = BugCode.arguments(call); if (all.isEmpty()) return; IMethodBinding m = Code.method(call); if (m == null || m.isVarargs() || m.getParameterTypes().length != all.size()) return; if (m.isConstructor() && m.getDeclaringClass().isAnonymous()) m = above(m); if (m == null) return;
    for (int i = 0; i < all.size(); i++) if (isNumber(m.getParameterTypes()[i])) { if (m.getName().equals("spliterator") && m.getParameterTypes()[0].isArray() && !Code.isPrimitive(m.getParameterTypes()[0].getElementType(), "double")) return; ask(all.get(i), family(m, "/" + all.size() + "#" + i), m.getParameterTypes()[i].getName()); }
  }
  private static IMethodBinding above(IMethodBinding m) { for (IMethodBinding up : m.getDeclaringClass().getSuperclass().getDeclaredMethods()) if (up.isConstructor() && java.util.Arrays.equals(java.util.Arrays.stream(up.getParameterTypes()).map(Code::name).toArray(), java.util.Arrays.stream(m.getParameterTypes()).map(Code::name).toArray())) return up; return null; }
  @Override public boolean visit(InfixExpression n) {
    if (n.hasExtendedOperands() || n.getOperator() != InfixExpression.Operator.EQUALS && n.getOperator() != InfixExpression.Operator.NOT_EQUALS) return true;
    ask(n.getRightOperand(), compared(n.getLeftOperand())); ask(n.getLeftOperand(), compared(n.getRightOperand())); return true;
  }
  @Override public boolean visit(Assignment n) { Family own = taken(n.getLeftHandSide()); if (own != null) ask(n.getRightHandSide(), own); return true; }
  @Override public boolean visit(ReturnStatement n) { if (n.getExpression() != null && Code.body(n) instanceof MethodDeclaration m && m.resolveBinding() != null && isNumber(m.resolveBinding().getReturnType())) ask(n.getExpression(), family(m.resolveBinding(), "=")); return true; }
  @Override public boolean visit(SwitchStatement n) { labels(n.getExpression(), n.statements()); return true; }
  @Override public boolean visit(SwitchExpression n) { labels(n.getExpression(), n.statements()); return true; }
  private void labels(Expression on, List<?> statements) {
    IMethodBinding m = Code.method(Code.bare(on)); Family own = m == null ? compared(on) : family(m, "="); if (own == null) return;
    for (Object item : statements) if (item instanceof SwitchCase c) for (Object label : c.expressions()) if (label instanceof Expression e) ask(e, own);
  }

  // ---- whether a value is one of them
  private void ask(Expression e, Family family) { ask(e, family, "int"); }
  private void ask(Expression e, Family family, String type) {
    if (family == null || isOne(e, family)) return; Expression at = e; if (!(e.getParent() instanceof InfixExpression) && !(e.getParent() instanceof ReturnStatement) && !(e.getParent() instanceof Assignment)) at = BugCode.inner(e);
    List<String> shown = family.names.keySet().stream().map(name -> name.substring(name.lastIndexOf('.', name.lastIndexOf('.') - 1) + 1)).toList();
    Report.Problem p = r.add("MagicConstant", at, "A plain value where a constant is expected: " + String.join(", ", shown.subList(0, Math.min(4, shown.size()))) + (shown.size() > 4 ? " …" : "") + (family.flags ? ", also joined with '|'" : ""));
    String name = Code.isPrimitive(Code.type(at), type) ? replacement(at, family) : null; if (name != null) p.fix("Replace with magic constant", at, name.contains("|") && at.getParent() instanceof InfixExpression ? "(" + name + ")" : name);
  }
  private boolean isOne(Expression e, Family family) {
    e = Code.bare(e); if (e instanceof CastExpression c) return isOne(c.getExpression(), family);
    if (e instanceof ConditionalExpression c) return isOne(c.getThenExpression(), family) && isOne(c.getElseExpression(), family);
    if (family.flags) {
      if (e instanceof InfixExpression x && (x.getOperator() == InfixExpression.Operator.OR || x.getOperator() == InfixExpression.Operator.AND || x.getOperator() == InfixExpression.Operator.XOR || x.getOperator() == InfixExpression.Operator.PLUS)) { for (Expression part : BugCode.operands(x)) if (!isOne(part, family)) return false; return true; }
      if (e instanceof PrefixExpression p && p.getOperator() == PrefixExpression.Operator.COMPLEMENT) return isOne(p.getOperand(), family);
      if (e instanceof NumberLiteral || e instanceof PrefixExpression p && Code.bare(p.getOperand()) instanceof NumberLiteral) { Long value = Code.whole(e); return value != null && (value == -1 || value == 0 && !family.names.containsValue(0L)); }
    }
    if (given(e) == family || taken(e) == family) return true; IVariableBinding v = Code.variable(e); if (v == null) return false; if (v.isField()) return v.getDeclaringClass() != null && family.names.containsKey(v.getDeclaringClass().getErasure().getQualifiedName() + '.' + v.getName());
    List<Expression> all = values(v); if (all == null) return false; if (!busy.add(v)) return true; // flags = flags | MORE
    boolean good = true; for (Expression value : all) { Expression from = value instanceof CastExpression c ? c.getExpression() : value; good &= from instanceof Name && BugCode.isLocal(Code.variable(from)) ? isPassed(from, family, 0) : isOne(value, family); } busy.remove(v); return good;
  }
  /** A variable that only gets its value from another one: that one has to have it from a call. */
  private boolean isPassed(Expression e, Family family, int depth) {
    if (given(e) == family || taken(e) == family) return true; IVariableBinding v = Code.variable(e); List<Expression> all = v == null || v.isField() || depth > 5 ? null : values(v); if (all == null || all.isEmpty()) return false;
    for (Expression value : all) if (!isPassed(value, family, depth + 1)) return false; return true;
  }
  /** Every value that a local variable ever gets. Null when one comes from elsewhere. */
  private List<Expression> values(IVariableBinding v) {
    if (values.containsKey(v)) return values.get(v); values.put(v, null); VariableDeclaration d = BugCode.declaration(r, v); if (d == null || v.isParameter() || d.getParent() instanceof LambdaExpression || d.getParent() instanceof EnhancedForStatement || !(d instanceof VariableDeclarationFragment)) return null;
    List<Expression> all = new ArrayList<>(); if (d.getInitializer() != null) all.add(d.getInitializer()); ASTNode in = d; while (!(in instanceof BodyDeclaration) && in.getParent() != null) in = in.getParent();
    for (SimpleName use : Code.uses(in, v)) if (Code.isWritten(use)) { if (!(Code.outmost(use).getParent() instanceof Assignment a)) return null; if (a.getOperator() == Assignment.Operator.PLUS_ASSIGN || a.getOperator() == Assignment.Operator.MINUS_ASSIGN) return null; all.add(a.getRightHandSide()); }
    values.put(v, all); return all;
  }

  // ---- the name of a number
  private String replacement(Expression e, Family family) {
    IVariableBinding v = Code.variable(e); if (BugCode.isLocal(v) && !(Modifier.isFinal(v.getModifiers()) && Code.whole(e) != null)) return null; Long value = Code.whole(e); if (value == null) return null;
    String only = null; List<String> several = new ArrayList<>(); long left = value;
    for (Map.Entry<String, Long> one : family.names.entrySet()) { long own = one.getValue(); if (own == value && only == null) only = "~" + one.getKey(); if (own != 0 && (left & own) == own) { several.add("~" + one.getKey()); left &= ~own; } }
    return only != null ? only : !family.flags || left != 0 || several.isEmpty() ? null : String.join(" | ", several);
  }
}
