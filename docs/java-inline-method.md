# Inline a Java Method Call

In saved Java source in an imported project, press **Ctrl+Alt+N** on a method declaration or call. At a declaration, choose a verified direct caller from the picker. At a call, use its name or select the full expression. Review the diff before applying the edit. One Undo restores the caller.

The call must be the whole return expression or the whole initializer of one local variable. Java must resolve the exact implementation in the imported project. Use an unqualified same-class static call or an instance call whose receiver and dispatch can be verified. The available declaration must have one return expression built from parameters, literals, supported operators, or direct nonconstant instance fields.

Generated typed locals evaluate a constructed receiver once before its arguments and each argument once in call order, including unused parameters. The copied expression reads the same fields on the selected receiver after argument evaluation. Javac checks the constructor, arguments, exact field bindings, selected overload's return conversion, inferred site type and whether a local would become a compile-time constant. The review applies to one selected invocation. Changes to the source or observed classpath require a new review. [Java invocation evaluation order](https://docs.oracle.com/javase/specs/jls/se25/html/jls-15.html#jls-15.12.4)
