# Go to Code Target

In a trusted Java workspace, put the cursor on a symbol and run **Rocketbrain: Go to Code Target**. Choose **Declaration**, **Type Declaration**, **Implementations**, or **Super Method**. For multiple locations, select the file and line to open. **Go to Java Super Method** opens the nearest overridden declaration that JDT resolves. Java targets include workspace sources and available JDK source from the independent JDT server. [JDT super-method lookup](https://github.com/eclipse-jdtls/eclipse.jdt.ls/blob/v1.63.0/org.eclipse.jdt.ls.core/src/org/eclipse/jdt/ls/core/internal/handlers/FindLinksHandler.java)

In a trusted Kotlin Gradle project with the independent Kotlin editor engine configured, the same command opens the declaration selected by Kotlin type resolution. This includes top-level extension functions and same-name extensions for different receiver types. If the source or local destination changes between searching and opening it, search again.

## Find Usages

Place the cursor over a symbol or key and run **Find JVM & Spring Usages** from the editor menu, Command Palette, or **Alt+F7**. The default search covers the containing workspace folder and opens the persistent **Find** panel at the bottom. The **Options** button changes the scope to Current File, Containing Workspace Folder, or Open Workspace and reruns the same symbol query. Results form a tree of files and exact source locations; the **Group By** button can arrange them by directory, package, module, test/production, or reference source. Select a location and use **Jump to Source** to navigate to it.

**Preview Source** opens a selected location beside the editor while keeping focus in Find. **Pin or Unpin Results** protects a result set when a new search starts. **Rerun** refreshes the selected result set in place, and **Close Results** removes it. Unpinned results are replaced by the next search; pinned results remain until closed. Every preview and source jump rechecks the original query and target file before navigation. If either changed, rerun the search.

- Java references come from the independent JDT server's imported projects. Java type uses also include qualified `class` attributes in standard Spring bean XML under `src/main/resources` or `src/test/resources`. Starting from such an attribute searches Java when the enclosing workspace folder has a unique matching source declaration.
- Kotlin references come from the configured open Kotlin Gradle editor server for the active project. Same-name functions remain distinct when the provider resolves different receiver types.
- An application properties or scalar YAML key, a recognized Java `@Value` literal placeholder, or a standard Spring bean XML `value` placeholder can start a search for that exact key. It finds Java `@Value` and Spring XML placeholder uses in scope. The `findUsages` extension API also accepts `includeDeclaration` to include matching application key declarations.

Scope filters locations the providers can resolve. Kotlin and Java providers operate on their imported project models. Spring search covers static qualified class attributes and literal keys. Runtime registration, reflection, dynamic expressions, mixed-language classpath references, and unrelated XML dialects require separate analysis.

## Documentation and call signatures

Run **Rocketbrain: Quick Code Documentation** on a Java or Kotlin symbol to read the documentation returned by its configured language server. Inside a call, **Rocketbrain: Show Call Signatures** opens the available overloads and highlights the active parameter. Expand an overload to read its signature and parameter documentation. The same read-only side panel is reused for both commands.

If the provider supplies a signature for a class from a binary-only library, it appears with any available parameter names. The view distinguishes a missing documentation response. It renders the provider text and code blocks without executing markup or opening external URLs. Editing the source closes the displayed snapshot.

## Code hints and semantic highlighting

Run **Rocketbrain: Configure Code Hints** in a Java or Kotlin source file to hide parameter names, show names at literal arguments, or show every available parameter hint. Control inferred type hints separately. The setting is stored for the current language in the selected workspace or workspace folder. Java includes inferred local and lambda parameter types reported by JDT. Kotlin uses the configured server's inferred types. VS Code's native inlay-hints setting controls whether hints are displayed.

Run **Rocketbrain: Inspect Semantic Token** at an identifier to see the type and modifiers the active semantic-token provider supplied for its exact source range. The current theme applies the corresponding semantic color. Both actions leave the source untouched.

## Expand and shrink semantic selection

Run **Rocketbrain: Expand Semantic Selection** from the Command Palette or press **Ctrl+K, Ctrl+Shift+Right** on Windows and Linux. Use **Ctrl+K, Ctrl+Shift+Left** to reverse the last expansion. On macOS, replace Ctrl with Command.

In Java, selection moves from an identifier segment through the full identifier and its JDT syntax parents. In Kotlin, it uses the configured server's range provider or the declaration ranges available through its symbol provider. In SQL, it selects identifiers, qualified names, parenthesized expressions and supported SELECT clauses within the current statement. SQL selection runs locally and requires an unambiguous source dialect and complete tokens.

Shrink restores the original selection direction and cursor positions. Independent cursors expand together until the next ranges overlap. A source edit or manually changed selection ends the previous expansion sequence.

## File Structure

Open a trusted Java or Kotlin workspace file and run **Rocketbrain: File Structure** from the editor menu or Command Palette. Filter by types, methods and functions, or fields and properties. Search the results by name, signature, or parent. Selecting a result opens its declaration in the current buffer. The current member appears first when it matches the chosen filter.

VS Code Outline and File Structure use the current JDT or configured open Kotlin provider. The bridge checks reported positions against the editor text. If the declaration name is verifiable and its enclosing range is malformed, the bridge retains the exact declaration span. Results reflect the current buffer and must be refreshed after an edit. The bridge accepts files up to 2 MiB and up to 2,500 symbol records from the provider.

In a saved Java production file in an imported classpath project, **Inherited members** shows effective superclass and interface members for the type containing the caret. It displays parameter and return types after generic substitution and opens the exact declaration when its source is available in the analyzed project.

**Nested and anonymous types** lists member and local types and anonymous implementations in the current file. It shows the containing type or method and opens the declared type name or the anonymous creation's type reference. These Java filters use read-only compiler attribution. Save the project sources before opening either filter and refresh results after a source or classpath change. Binary members and declarations without an exact source anchor are marked **source unavailable**.
