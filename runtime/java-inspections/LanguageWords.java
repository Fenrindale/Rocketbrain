import java.util.*;
import org.eclipse.jdt.core.dom.*;

/** Methods of the JDK that take or give names of the program, of files and of formats, and no words for people. */
final class LanguageWords {
  private LanguageWords() {}
  /** Class and method, then the places of such parameters; "*" for all and "=" for what the method gives. A constructor is called "new". A method whose other forms take words has the types of its parameters. */
  private static final String KNOWN = """
    java.awt.AWTPermission new(String) 0
    java.awt.CardLayout show 1
    java.awt.Component setName 0 firePropertyChange 0
    java.awt.Container addPropertyChangeListener 0
    java.awt.Cursor getSystemCustomCursor 0 getName =
    java.awt.Font new 0
    java.awt.KeyboardFocusManager addPropertyChangeListener 0 removePropertyChangeListener 0
    java.awt.Toolkit getDesktopProperty 0
    java.awt.Window addPropertyChangeListener 0
    java.awt.datatransfer.DataFlavor new(String) 0 new(String,String,ClassLoader) 0
    java.awt.event.ActionEvent new(Object,int,String,int) 2
    java.beans.PropertyChangeEvent getPropertyName =
    java.io.File new * createTempFile *
    java.io.FilenameFilter accept 1
    java.io.RandomAccessFile new(File,String) 1
    java.lang.Boolean getBoolean 0
    java.lang.Class getDeclaredField 0 getField 0 getDeclaredMethod 0 getMethod 0 getResource 0 forName 0 getName =
    java.lang.ClassLoader getResourceAsStream 0 getResource 0
    java.lang.ProcessBuilder command 0
    java.lang.Runtime exec(String[]) 0
    java.lang.StackTraceElement getClassName = getMethodName =
    java.lang.String matches 0 getBytes 0 new 1
    java.lang.System getProperty(String) 0 getenv 0 setProperty * getProperty =
    java.lang.Thread new(Runnable,String) 1
    java.lang.invoke.ConstantBootstraps primitiveClass 1 enumConstant 1 explicitCast 1 getStaticFinal 1 invoke 1 nullConstant 1 arrayVarHandle 1 fieldVarHandle 1 staticFieldVarHandle 1
    java.lang.invoke.LambdaMetafactory altMetafactory 1 metafactory 1
    java.lang.invoke.MethodHandleInfo toString 2 getName = referenceKindToString =
    java.lang.invoke.MethodHandles classData 1 classDataAt 1
    java.lang.invoke.MethodHandles$Lookup findClass 0 bind 1 findGetter 1 findSetter 1 findSpecial 1 findStatic 1 findStaticGetter 1 findStaticSetter 1 findVirtual 1 findStaticVarHandle 1 findVarHandle 1
    java.lang.invoke.MethodHandles$Lookup$ClassOption valueOf 0
    java.lang.invoke.MethodType fromMethodDescriptorString 0 descriptorString = toMethodDescriptorString =
    java.lang.invoke.SerializedLambda new * getInstantiatedMethodType = getCapturingClass = getFunctionalInterfaceClass = getFunctionalInterfaceMethodName = getFunctionalInterfaceMethodSignature = getImplClass = getImplMethodName = getImplMethodSignature =
    java.lang.invoke.StringConcatFactory makeConcat 1 makeConcatWithConstants *
    java.lang.invoke.TypeDescriptor descriptorString =
    java.lang.invoke.VarHandle$AccessMode valueFromMethodName 0 valueOf 0 methodName =
    java.lang.invoke.VarHandle$VarHandleDesc ofField 1 ofStaticField 1
    java.math.BigDecimal toEngineeringString = toPlainString =
    java.math.BigInteger new(String) 0
    java.net.URL new(String) 0 new(String,String,String) 0 new(URL,String) 1
    java.net.URLClassLoader getResourceAsStream 0
    java.net.URLConnection getHeaderField 0 setRequestProperty *
    java.net.URLEncoder encode 1
    java.nio.charset.Charset forName(String) 0
    java.nio.file.FileSystem getPath *
    java.nio.file.Path endsWith 0 startsWith 0 resolve(String) 0 resolveSibling 0 of *
    java.nio.file.Paths get *
    java.security.MessageDigest getInstance(String) 0
    java.security.Provider getProperty 0
    java.text.SimpleDateFormat new 0 applyLocalizedPattern 0 applyPattern 0
    java.time.format.DateTimeFormatter ofPattern 0
    java.time.format.DateTimeFormatterBuilder appendPattern 0
    java.util.Objects requireNonNull 1
    java.util.Properties getProperty *
    java.util.ResourceBundle getString 0
    java.util.Scanner hasNext 0 findInLine 0 findWithinHorizon 0 next 0 skip 0
    java.util.TimeZone getTimeZone 0
    java.util.UUID fromString 0
    java.util.jar.Attributes getValue 0 putValue 0
    java.util.jar.Attributes$Name new 0
    java.util.regex.Matcher group 0
    java.util.regex.Pattern matches 0 compile 0
    java.util.zip.ZipFile new 0
    javax.swing.AbstractAction getValue 0 putValue 0
    javax.swing.AbstractButton setActionCommand 0 getActionCommand =
    javax.swing.Action getValue 0 putValue 0
    javax.swing.ActionMap put 0
    javax.swing.ButtonModel setActionCommand 0 getActionCommand =
    javax.swing.DefaultButtonModel setActionCommand 0 getActionCommand =
    javax.swing.DefaultListCellRenderer firePropertyChange(String,boolean,boolean) 0 firePropertyChange(String,int,int) 0
    javax.swing.ImageIcon new 0
    javax.swing.JComponent firePropertyChange(String,boolean,boolean) 0 firePropertyChange(String,int,int) 0 registerKeyboardAction 1 putClientProperty * getClientProperty 0
    javax.swing.JEditorPane setContentType 0 new(String,String) 0 scrollToReference 0
    javax.swing.JFormattedTextField$AbstractFormatter stringToValue 0 valueToString =
    javax.swing.JPasswordField setText 0
    javax.swing.JScrollPane getCorner 0 setCorner 0 getUIClassID =
    javax.swing.KeyStroke getKeyStroke 0
    javax.swing.LookAndFeel installBorder 1 installColorsAndFont * installProperty 1 getID =
    javax.swing.ScrollPaneLayout getCorner 0 addLayoutComponent 0
    javax.swing.UIDefaults getUIClass 0 addResourceBundle 0 removeResourceBundle 0 getString =
    javax.swing.UIDefaults$ProxyLazyValue new *
    javax.swing.UIManager createLookAndFeel 0 installLookAndFeel * setLookAndFeel 0 getCrossPlatformLookAndFeelClassName = getString = getSystemLookAndFeelClassName = get 0 getColor 0 getFont 0 put *
    javax.swing.UIManager$LookAndFeelInfo new * getClassName =
    javax.swing.event.HyperlinkEvent getDescription =
    javax.swing.plaf.FontUIResource new 0
    javax.swing.plaf.metal.MetalLookAndFeel getID =
    javax.swing.plaf.multi.MultiLookAndFeel getID =
    javax.swing.plaf.nimbus.NimbusLookAndFeel getID =
    javax.swing.plaf.synth.SynthLookAndFeel getID =
    javax.swing.table.DefaultTableCellRenderer firePropertyChange 0
    javax.swing.text.DefaultFormatter stringToValue 0 valueToString =
    javax.swing.text.InternationalFormatter stringToValue 0 valueToString =
    javax.swing.text.MaskFormatter stringToValue 0 valueToString =
    javax.swing.text.html.StyleSheet addRule 0
    javax.swing.tree.DefaultTreeCellRenderer firePropertyChange(String,boolean,boolean) 0 firePropertyChange(String,int,int) 0
    org.w3c.dom.Document getElementsByTagName 0
    org.w3c.dom.Node getNodeName =
    """;
  private static final Map<String, Set<String>> PLACES = new HashMap<>();
  static { for (String line : KNOWN.split("\n")) { String[] parts = line.split(" "); for (int i = 1; i + 1 < parts.length; i += 2) PLACES.computeIfAbsent(parts[0] + "." + parts[i], key -> new HashSet<>()).add(parts[i + 1]); } }
  /** Whether a parameter of a method takes such a name, or with -1 whether the method gives one. */
  static boolean isName(IMethodBinding m, int place) {
    if (m == null || m.getDeclaringClass() == null) return false; String name = m.getDeclaringClass().getErasure().getBinaryName() + "." + (m.isConstructor() ? "new" : m.getName()); StringJoiner types = new StringJoiner(",", "(", ")"); for (ITypeBinding type : m.getMethodDeclaration().getParameterTypes()) types.add(type.getErasure().getName());
    return isPlace(PLACES.get(name), place) || isPlace(PLACES.get(name + types), place);
  }
  private static boolean isPlace(Set<String> places, int place) { return places != null && (place < 0 ? places.contains("=") : places.contains("*") || places.contains(String.valueOf(place))); }
}
