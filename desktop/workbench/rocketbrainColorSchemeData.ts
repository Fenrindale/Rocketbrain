// BEGIN ROCKETBRAIN COLOR SCHEME DATA
// The attributes of Editor > Color Scheme as recorded row by row in IntelliJ IDEA and DataGrip 2026.3 (orig-idea/color-scheme-0288.json,
// orig-dg/color-scheme-0288.json). One line is one row: its depth and name, then for an attribute its option marks, its effect type
// and the attribute it inherits from (* is Language Defaults, + is General). < is a row of IntelliJ IDEA only, > of DataGrip only.
// Marks, in the order Bold, Italic, Foreground, Background, Error stripe mark, Effects: an upper-case letter is checked, a lower-case
// one is clear, ! is checked and disabled, - is clear and disabled.
export const colorSchemeMarks: readonly string[] = ['bifGEx', 'bifGex', '--F---', 'BifGex', 'bIFgEx', 'biFgex', 'bifgEx', '---g!--', 'biFGex', '---G--', '---g--', '--f---', 'bifgex', 'biFgeX', 'bifgeX', 'BiFgex', 'bifGEX', 'biFGeX', '--f!---', 'bifgEX', 'bIFgex', 'bifGeX', '--f!--x!', '-i!f!---', '-----x!', '-i!----', 'bIfgex', '--f!g!--', '----e!x!', '------', 'Bifgex', 'BIfgex', 'BIFgex', '---g!e!-', '---g!e!x!'];
export const colorSchemeEffects: readonly string[] = ['Bordered', 'Underscored', 'Bold Underscored', 'Underwaved', 'Strikeout', 'Dotted Line'];
export const colorSchemePageOrder: Record<'java' | 'database', readonly string[]> = {
	java: ['General', 'Language Defaults', 'Color Scheme Font', 'Console Font', 'Code Review', 'Console Colors', 'Debugger', 'Diff & Merge', 'JVM Logging', 'Next Edit Suggestions', 'User-Defined File Types', 'VCS', 'Java', 'CSS', 'Data Editor and Viewer', 'Diagrams', 'Dockerfile', 'EditorConfig', 'Gradle Declarative Configuration', 'Groovy', 'HTML', 'HTTP Request', 'JavaScript', 'JPA/Hibernate QL', 'JSON', 'JSONPath', 'Kotlin', 'Lombok Config', 'Markdown', 'Mermaid', 'Properties', 'RegExp', 'Shell Script', 'TOML', 'TypeScript', 'XML', 'XPath', 'XSLT', 'YAML', 'By Scope', 'Images'],
	database: ['General', 'Language Defaults', 'Color Scheme Font', 'Console Font', 'Code Review', 'Console Colors', 'Debugger', 'Diff & Merge', 'Next Edit Suggestions', 'User-Defined File Types', 'VCS', 'Data Editor and Viewer', 'Database', 'Diagrams', 'HTML', 'JSON', 'Markdown', 'Mermaid', 'RegExp', 'SQL', 'Table Diff', 'XML', 'XPath', 'XSLT', 'YAML', 'By Scope', 'Images'],
};
export const colorSchemeRows: Record<string, string> = {
	'General': `0Code
1Identifier under caret|01
1Identifier under caret (write)|01
1Injected language fragment|1
1Line number|21
1Line number on caret row|21
1Matched brace|3
1Method separator color|21
1TODO defaults|4
1Unmatched brace|5
0Editor
1Bookmarks|6
1Breadcrumbs
2Border|71|+Editor > Guides > Indent guide
2Current|8
2Default|5
2Hovered|8
2Inactive|5
1Caret|21
1Caret row|91
1Guides
2Hard wrap guide|21
2Indent guide|91
2Indent guide selected|91
2Matched brace guide|91
2Visual guides|21
1Gutter background|a1
1Notification background|91
1Selection background|91
1Selection background inactive|91
1Selection foreground|b1
1Sticky Lines
2Background|a1
2Border|71|+Editor > Guides > Hard wrap guide
2Hovered|71|+Editor > Caret row
1Tabs
2Modified icon color|21
2Selected Tab|c
2Selected Tab inactive|c
2Underline|a1
2Underline inactive|a1
1Tear line|21
1Tear line selection|21
1Vertical Scrollbar
2Thumb|91
2Thumb while scrolling|91
>0Errors and Warnings
>1Deprecated symbol|e4
>1Deprecated symbol marked for removal|e4
>1Duplicate from server|1
>1Error|j3
>1Grammar error|e3
>1Problem from server|j1
>1Runtime problem|j5
>1Spec agent suggestion attributes|c
>1Text style suggestion|e5
>1Typo|e3
>1Unknown symbol|5
>1Unused code|5
>1Warning|j3
>1Weak Warning|e3
0Hyperlinks
1Followed|d1
1Inactive|e1
1Reference|d1
1Unfollowed|d1
>0Identifiers
>1Reassigned local variable|c
0Line Coverage
1Full|f
1Partial|f
1Uncovered|f
0Live Templates
1Active Segment|e
1Inactive Segment|e
1Template Variable|5
0Popups and Hints
1Code lens|e
1Completion|91
1Documentation|91
1Error hint|91
1Hint border|91
1Information hint|91
1Promotion pane|91
1Question hint|91
1Recent locations selection|91
1Tooltip|a1
1Warning hint|91
0Preview
1Background|a1
1Border|71|+Editor > Guides > Indent guide
0Search Results
1Search result|0
1Search result (write access)|0
1Text search result|g
0Text
1Background in read-only files|a1
1Default text|8
1Deleted text|h4
1Folded text|8
1Folded text with highlighting|91
1Read-only fragment background|a1
1Soft wrap sign|b1
1Tabs|i1|+Text > Whitespaces
1Whitespaces|21`,
	'Language Defaults': `0Bad character|53
0Braces and Operators
1Braces|5
1Brackets|5
1Comma|5
1Dot|5
1Operation sign|5
1Parentheses|5
1Semicolon|5
0Classes
1Class name|i|*Identifiers > Default
1Class reference|5|*Identifiers > Default
1Instance field|5|*Identifiers > Default
1Instance method|5|*Identifiers > Function declaration
1Interface name|i|*Identifiers > Default
1Static field|k|*Identifiers > Default
1Static method|k|*Identifiers > Function declaration
0Comments
1Block comment|5
1Doc comment
2Code block|h
2Inline code fragment|8
2Link in rendered view|21
2Markup|5
2Shortcut|d
2Tag|51
2Tag value|5
2Text|k
2Vertical guide for rendered view|21
1Line comment|5
0Identifiers
1Constant|k|*Identifiers > Default
1Default|5|+Text > Default text
1Function call|i|*Identifiers > Default
1Function declaration|5|*Identifiers > Default
1Global variable|i|*Identifiers > Default
1Label|i|*Identifiers > Default
1Local variable|i|*Identifiers > Default
1Parameter|i|*Identifiers > Default
1Predefined symbol|i|*Identifiers > Default
1Reassigned local variable|d1|*Identifiers > Local variable
1Reassigned parameter|d1|*Identifiers > Parameter
0Inline hints
1Default|8
1Inlay Button
2Default|d
2Focused|d
2Hovered|d
1Parameters
2Current|8
2Default|8
2Highlighted|8
1Refactoring options
2Default|91
2Focused|91
2Hovered|91
1Text without background|5
0Keyword|5
0Markup
1Attribute|i|*Identifiers > Default
1Entity|i|*Identifiers > Default
1Tag|5|+Text > Default text
0Metadata|5|+Text > Default text
0Number|5
0Semantic highlighting|?
0String
1Escape sequence
2Invalid|d3
2Valid|5
1Highlighted reference|e1|*String > String text
1String text|5
0Template language|1|+Text > Default text`,
	'Code Review': `0Editor Gutter
1Lines changed in code review|91`,
	'Console Colors': `0ANSI colors
1Black|8|Console Colors: Console > Standard output
1Blue|8|Console Colors: Console > Standard output
1Bright Black|8|Console Colors: ANSI colors > White (Gray)
1Bright Blue|8|Console Colors: ANSI colors > Blue
1Bright Cyan|8|Console Colors: ANSI colors > Cyan
1Bright Green|8|Console Colors: ANSI colors > Green
1Bright Magenta|8|Console Colors: ANSI colors > Magenta
1Bright Red|8|Console Colors: ANSI colors > Red
1Bright White|8|Console Colors: Console > Standard output
1Bright Yellow|8|Console Colors: ANSI colors > Yellow
1Cyan|8|Console Colors: Console > Standard output
1Green|8|Console Colors: Console > Standard output
1Magenta|8|Console Colors: Console > Standard output
1Red|8|Console Colors: Console > Standard output
1White (Gray)|8|Console Colors: Console > Standard output
1Yellow|8|Console Colors: Console > Standard output
0Console
1Background|91
1Error output|5
1Standard output|5
1System output|5
1User input|k
0Log console
1Debug|5
1Error|5
1Expired entry|5
1Info|5
1Verbose|5
1Warning|c
0Reworked terminal
1Black|8
1Block background gradient end|91
1Block background gradient start|91
1Block hovered background gradient end|91
1Block hovered background gradient start|91
1Blue|8
1Bright Black|8
1Bright Blue|8
1Bright Cyan|8
1Bright Green|8
1Bright Magenta|8
1Bright Red|8
1Bright White|8
1Bright Yellow|8
1Command|f
1Current search entry|8
1Cyan|8
1Default background|a1
1Default foreground|b1
1Error block border|21
1Generate command caret color|21
1Generate command placeholder foreground|21
1Generate command prompt text|5
1Green|8
1Inactive selected block background|91
1Inactive selected block border|21
1Magenta|8
1Prompt separator color|21
1Red|8
1Search entry|8
1Selected block background|91
1Selected block border|21
1White|8
1Yellow|8
0Terminal
1Command to run using IDE|1`,
	'Debugger': `0Breakpoint line|0
0Evaluated expression text|1
0Evaluated expression text for execution line|1
0Execution point|1
0Inline stack frames|1
0Inlined modified values|k
0Inlined values|k
0Inlined values for execution line|k
0Not top frame|1
0Smart step into selection|l|+Live Templates > Active Segment
0Smart step into target|1|+Search Results > Search result`,
	'Diff & Merge': `0Changed lines
1Changed|?
1Conflict|?
1Deleted|?
1Inserted|?
0Folded unchanged fragments
1Wave|21`,
	'JVM Logging': `0Classes
1Class name|e5
0Log string
1Placeholder|i|*String > Escape sequence > Valid`,
	'Next Edit Suggestions': `0Comparison panel border|21
0Comparison view background|91
0Gutter indicator background|91
0Suggested addition background|91
0Suggested deletion background|91
0Suggested refactoring highlight background|91
0Suggestion area background|91
0Suggestion hint background|91`,
	'User-Defined File Types': `0Block comment|i|*Comments > Block comment
0Invalid string escape|m3|*String > Escape sequence > Invalid
0Keyword1|5|*Keyword
0Keyword2|5
0Keyword3|5
0Keyword4|51
0Line comment|i|*Comments > Line comment
0Number|i|*Number
0String|i|*String > String text
0Valid string escape|i|*String > Escape sequence > Valid`,
	'VCS': `0Editor Gutter
1Added ignored lines border|91
1Added lines|91
1Border|a1
1Changed lines popup|a1
1Deleted ignored lines border|91
1Deleted lines|91
1Modified ignored lines border|91
1Modified lines|91
1Whitespace-modified lines|91
0VCS Annotations
1Background color #1|91
1Background color #2|91
1Background color #3|91
1Background color #4|91
1Background color #5|91
1Foreground|21
1Foreground for last commit|21|VCS: VCS Annotations > Foreground`,
	'Java': `0Annotations
1Annotation attribute name|c1|*Metadata
1Annotation name|i|*Metadata
0Braces and Operators
1Braces|i|*Braces and Operators > Braces
1Brackets|i|*Braces and Operators > Brackets
1Comma|i|*Braces and Operators > Comma
1Dot|i|*Braces and Operators > Dot
1Operator sign|i|*Braces and Operators > Operation sign
1Parentheses|i|*Braces and Operators > Parentheses
1Semicolon|i|*Braces and Operators > Semicolon
0Class Fields
1Constant (static final field)|n|Java: Class Fields > Static field
1Constant (static final imported field)|n|Java: Class Fields > Constant (static final field)
1Instance field|i|*Classes > Instance field
1Instance final field|i|Java: Class Fields > Instance field
1Record component|i|Java: Class Fields > Instance final field
1Static field|n|*Classes > Static field
1Static imported field|n|Java: Class Fields > Static field
0Classes and Interfaces
1Abstract class|i|Java: Classes and Interfaces > Class
1Anonymous class|i|Java: Classes and Interfaces > Class
1Class|i|*Classes > Class name
1Enum|i|Java: Classes and Interfaces > Class
1Interface|i|*Classes > Interface name
1Record|i|Java: Classes and Interfaces > Class
0Comments
1Block comment|i|*Comments > Block comment
1JavaDoc
2Markup|i|*Comments > Doc comment > Markup
2Tag|i1|*Comments > Doc comment > Tag
2Tag value|i|*Comments > Doc comment > Tag value
2Text|n|*Comments > Doc comment > Text
1Line comment|i|*Comments > Line comment
0Errors and Warnings
1Debugger suggestion attributes|o3|Java: Errors and Warnings > Weak Warning
1Deprecated symbol|e4
1Deprecated symbol marked for removal|e4
1Duplicate from server|1
1Error|j3
1Grammar error|e3
1Problem from server|j1
1Runtime problem|j5
1Spec agent suggestion attributes|c
1Text style suggestion|e5
1Typo|e3
1Unknown symbol|5
1Unused code|5
1Warning|j3
1Weak Warning|e3
0Identifiers
1Reassigned local variable|m1|*Identifiers > Reassigned local variable
0Keyword|i|*Keyword
0Methods
1Abstract method|i|Java: Methods > Method call
1Constructor call|i|*Identifiers > Function call
1Constructor declaration|i|*Identifiers > Function declaration
1Inherited method|i|Java: Methods > Method call
1Method call|i|*Identifiers > Function call
1Method declaration|i|*Identifiers > Function declaration
1Static imported method call|p|Java: Methods > Static method
1Static method|q|*Classes > Static method
0Number|i|*Number
0Parameters
1Implicit anonymous class parameter|d1|Java: Classes and Interfaces > Class
1Lambda parameter|i|Java: Parameters > Parameter
1Parameter|i|*Identifiers > Parameter
1Reassigned parameter|m1|*Identifiers > Reassigned parameter
1Type parameter|5|*Identifiers > Parameter
0Semantic highlighting|?|*Semantic highlighting
0String
1Escape Sequence
2Invalid|m3|*String > Escape sequence > Invalid
2Valid|i|*String > Escape sequence > Valid
1String text|i|*String > String text
0Variables
1Local variable|i|*Identifiers > Local variable
1Reassigned local variable|m1|*Identifiers > Reassigned local variable
0Visibility
1Package-private|c
1Private|c
1Protected|c
1Public|c`,
	'CSS': `0Ampersand selector|i|CSS: Identifier
0At-keyword|i|*Keyword
0Attribute name|i|CSS: Identifier
0Bad character|i3|*Bad character
0Braces|i|*Braces and Operators > Braces
0Brackets|i|*Braces and Operators > Brackets
0Class name|i|CSS: Identifier
0Colon|r|+Text > Default text
0Comma|i|*Braces and Operators > Comma
0Comment|i|HTML: Comment
0Dot|i|*Braces and Operators > Dot
0Function|i|HTML: Tag name
0Hex color|5|CSS: Identifier
0Id selector|i|CSS: Identifier
0Identifier|i|HTML: Tag name
0Important|f|*Keyword
0Number|i|*Number
0Operation sign|i|*Braces and Operators > Operation sign
0Parenthesis|i|*Braces and Operators > Parentheses
0Property name|i|HTML: Attribute name
0Property value|i|HTML: Attribute value
0Pseudo selector|i|CSS: Identifier
0Semicolon|i|*Braces and Operators > Semicolon
0String|i|*String > String text
0Tag name|i|HTML: Tag name
0Unicode range|i|CSS: Identifier
0Unit|i|CSS: Property value
0URL|5|HTML: Attribute value`,
	'Data Editor and Viewer': `0Data Grid
1Alternating row color|a1
>1Error data|s3|+Errors and Warnings > Error
<1Error data|s3|Java: Errors and Warnings > Error
1Image data|r|+Text > Folded text
1Null data|i|*Comments > Line comment`,
	'Diagrams': `0Bends
1Bend|21
1Bend selection|21
0Coarse grid|21
0Edges
1Annotation edge|21
1Bad edge|21
1Default edge|21
1Edge selection|21
1Generalization edge|21
1Inner class edge|21
1Realization edge|21
0Fine grid|21
0Hot spots|21
0Nodes
1Highlighted node border|21
1Node background|91
1Node border|21
1Node header|91
1Overview node background|91
1Selected node border|21
0Notes
1Note background|91
1Note border|21
1Overview note background|91
0Port|21
0Selection Box
1Selection box background|91
1Selection box border|21
0Snapping lines|21`,
	'Dockerfile': `0Brackets|i|*Braces and Operators > Brackets
0Comma|i|*Braces and Operators > Comma
0Comments|i|*Comments > Line comment
0Dot|i|*Braces and Operators > Dot
0Keyword|i|*Keyword
0Number|i|*Number
0Parenthesis|i|*Braces and Operators > Parentheses
0String|i|*String > String text
0Variable|n|*Identifiers > Constant`,
	'EditorConfig': `0Brace|i|*Braces and Operators > Braces
0Bracket|i|*Braces and Operators > Brackets
0Comma|i|*Braces and Operators > Comma
0Comment|i|*Comments > Line comment
0Identifier|i|*Identifiers > Default
0Invalid char escape|m3|*String > Escape sequence > Invalid
0Pattern|i|*Keyword
0Property key|i|*Classes > Instance field
0Property value|i|*String > String text
0Qualified key part|i|*Classes > Class reference
0Separator|i|*Braces and Operators > Operation sign
0Special symbol|i|*Braces and Operators > Operation sign
0Valid char escape|i|*String > Escape sequence > Valid`,
	'Gradle Declarative Configuration': `0Block comments|i|*Comments > Block comment
0Boolean|i|*Keyword
0Comments|i|*Comments > Line comment
0Invalid Escape String|m3|*String > Escape sequence > Invalid
0Null|i|*Keyword
0Number|i|*Number
0String
1String text|i|*String > String text
0Valid Escape String|i|*String > Escape sequence > Valid`,
	'Groovy': `0Annotations
1Annotation attribute name|t1|Java: Annotations > Annotation attribute name
1Annotation name|i|Java: Annotations > Annotation name
0Bad character|i3|*Bad character
0Braces and Operators
1Braces|i|Java: Braces and Operators > Braces
1Brackets|i|Java: Braces and Operators > Brackets
1Closure expression braces and arrow|u|Groovy: Braces and Operators > Braces
1Lambda expression braces and arrow|i|Groovy: Braces and Operators > Braces
1Operator sign|i|Java: Braces and Operators > Operator sign
1Parentheses|i|Java: Braces and Operators > Parentheses
0Classes and Interfaces
1Abstract class|t|Groovy: Classes and Interfaces > Class
1Anonymous class|t|Groovy: Classes and Interfaces > Class
1Class|c|Java: Classes and Interfaces > Class
1Enum|t|Groovy: Classes and Interfaces > Class
1Interface|i|Java: Classes and Interfaces > Interface
1Trait|i|Groovy: Classes and Interfaces > Interface
1Type parameter|i|Java: Parameters > Type parameter
0Comments
1Block comment|i|Java: Comments > Block comment
1Groovydoc
2Tag|i1|Java: Comments > JavaDoc > Tag
2Text|n|Java: Comments > JavaDoc > Text
1Line comment|i|*Comments > Line comment
0Fields
1Instance field|i|Java: Class Fields > Instance field
1Static field|n|Java: Class Fields > Constant (static final field)
0Keyword|i|Java: Keyword
0Label|i|*Identifiers > Label
0List/Map to object conversion|f|Java: Number
0Map key/Named argument|i|Java: String > String text
0Methods
1Constructor call|i|Java: Methods > Constructor call
1Constructor declaration|i|Java: Methods > Constructor declaration
1Instance method call|i|Java: Methods > Method call
1Method declaration|c|Java: Methods > Method declaration
1Static method call|k|Java: Methods > Static method
0Number|i|Java: Number
0References
1Instance property reference|i|Java: Class Fields > Instance field
1Static property reference|k|Java: Class Fields > Constant (static final field)
1Unresolved reference|d5|*Identifiers > Default
0Strings
1GString|i|Java: String > String text
1Invalid string escape|m3|Java: String > Escape Sequence > Invalid
1String|i|Java: String > String text
1Valid string escape|i|Java: String > Escape Sequence > Valid
0Variables and Parameters
1Local variable|i|Java: Variables > Local variable
1Parameter|i|Java: Parameters > Parameter
1Reassigned local variable|m1|Java: Variables > Reassigned local variable
1Reassigned parameter|m1|Java: Parameters > Reassigned parameter`,
	'HTML': `0Attribute name|5|*Markup > Attribute
0Attribute value|i|*String > String text
0Comment|i|*Comments > Line comment
0Custom Tag Name|5|HTML: Tag name
0Entity reference|5|*Markup > Entity
0HTML code|r|+Text > Default text
0Injected Language Fragment|7|XML: Injected Language Fragment
0Tag|5|*Markup > Tag
0Tag name|5|*Keyword
0Tag tree (level 1)|91
0Tag tree (level 2)|91
0Tag tree (level 3)|91
0Tag tree (level 4)|91
0Tag tree (level 5)|91
0Tag tree (level 6)|91`,
	'HTTP Request': `0Comment|n|*Comments > Doc comment > Text
0Comment tag|i1|*Comments > Doc comment > Tag
0Dynamic Variable
1Number arguments|i|*Number
1String arguments|i|*String > String text
0Environment Variable|i|*Identifiers > Global variable
0Escaped Value|i|*String > Escape sequence > Valid
0Header Field Key|n|*Classes > Static field
0Header Field Value|i|*Identifiers > Default
0HTTP protocol|i|*Keyword
0Import|i|*Keyword
0In-Place Variable
1Variable begin|i|*Keyword
1Variable name|m1|*Identifiers > Reassigned local variable
1Variable value|i|*String > String text
0Input File Path|c
0Input File Sign|i|*Braces and Operators > Operation sign
0Method Type|i|*Keyword
0Multipart Boundary|i|*Comments > Doc comment > Tag value
0Request Body|c
0Request Name|i|*Metadata
0Request Parameter Name|c
0Request Parameter Value|c
0Request Port|c
0Requests Separator|i|*Comments > Line comment
0Response Handler and Pre-Request scripts|7|+Code > Injected language fragment
0Response History Path|n|*Classes > Static method
0Response History Sign|i|*Braces and Operators > Operation sign
0Semantic highlighting|?|*Semantic highlighting
0Variable Braces|i|*Braces and Operators > Braces`,
	'JavaScript': `0Bad character|i3|*Bad character
0Braces and Operators
1Arrow function|i|*Braces and Operators > Operation sign
1Braces|i|*Braces and Operators > Braces
1Brackets|i|*Braces and Operators > Brackets
1Comma|i|*Braces and Operators > Comma
1Dot|i|*Braces and Operators > Dot
1Operation|i|*Braces and Operators > Operation sign
1Parenthesis|i|*Braces and Operators > Parentheses
1Semicolon|i|*Braces and Operators > Semicolon
0Classes
1Class name|i|*Classes > Class name
1Exported class|i|JavaScript: Classes > Class name
1Static method|n|*Classes > Static method
1Static property|n|*Classes > Static field
0Comments
1Block comment|i|*Comments > Block comment
1JSDoc
2Tag|i1|*Comments > Doc comment > Tag
2Tag namepath|i|*Comments > Doc comment > Tag value
2Text|n|*Comments > Doc comment > Text
2Type|i|JavaScript: Comments > JSDoc > Tag namepath
1Line comment|i|*Comments > Line comment
0Decorator|i|*Metadata
0Identifiers
1Exported function|i|JavaScript: Identifiers > Global function
1Exported variable|n|JavaScript: Identifiers > Global variable
1Global function|i|*Identifiers > Function declaration
1Global variable|k|*Identifiers > Global variable
1Label|i|*Identifiers > Label
1Local function|i|*Identifiers > Function declaration
1Local variable|5|*Identifiers > Local variable
1Parameter|i|*Identifiers > Parameter
0Injected Language Fragment|c|+Code > Injected language fragment
0JSX client component|5|XML: Custom Tag Name
0Keyword|i|*Keyword
0Number|i|*Number
0Object
1Method|5|*Classes > Instance method
1Property|i|*Classes > Instance field
0Regular expression|5|*String > String text
0Semantic highlighting|?|*Semantic highlighting
0String
1Escape Sequence
2Invalid|m3|*String > Escape sequence > Invalid
2Valid|i|*String > Escape sequence > Valid
1String text|i|*String > String text
0Template literal
1Placeholder delimiters|i|*Braces and Operators > Braces`,
	'JPA/Hibernate QL': `0Attribute|i|*Classes > Instance field
0Bad token|i3|*Bad character
0Comma|i|*Braces and Operators > Comma
0Date and time|i|*Number
0Dot|i|*Braces and Operators > Dot
0Entity|i|*Classes > Class name
0Function|n|*Classes > Static method
0Identification variable|i|*Identifiers > Local variable
0Keyword|i|*Keyword
0Number|i|*Number
0Operator sign|i|*Braces and Operators > Operation sign
0Parameter|i|*Identifiers > Parameter
0Parenthesis|i|*Braces and Operators > Parentheses
0String|i|*String > String text`,
	'JSON': `0Block comment|i|*Comments > Block comment
0Braces|i|*Braces and Operators > Braces
0Brackets|i|*Braces and Operators > Brackets
0Colon|i|*Braces and Operators > Semicolon
0Comma|i|*Braces and Operators > Comma
0Invalid escape sequence|m3|*String > Escape sequence > Invalid
0Keyword|i|*Keyword
0Line comment|i|*Comments > Line comment
0Number|i|*Number
0Parameter|i|*Keyword
0Property key|i|*Classes > Instance field
0Semantic highlighting|?|*Semantic highlighting
0String|i|*String > String text
0Valid escape sequence|i|*String > Escape sequence > Valid`,
	'JSONPath': `0Boolean|i|*Number
0Braces and Operators
1Braces|i|*Braces and Operators > Braces
1Brackets|i|*Braces and Operators > Brackets
1Colon|i|*Braces and Operators > Comma
1Comma|i|*Braces and Operators > Comma
1Dot|i|*Braces and Operators > Dot
1Operation sign|i|*Braces and Operators > Operation sign
1Parentheses|i|*Braces and Operators > Parentheses
0Context variable|n|*Classes > Static field
0Function call|i|*Classes > Instance method
0Identifier|i|*Classes > Instance field
0Keyword|i|*Keyword
0Number|i|*Number
0String|i|*String > String text`,
	'Kotlin': `0Annotation
1Annotation attribute name|t1|Java: Annotations > Annotation attribute name
1Annotation name|i|Java: Annotations > Annotation name
0Arguments
1Context argument|5|Kotlin: Arguments > Named argument
1Named argument|5
0Braces and Operators
1Ampersand|i|Kotlin: Braces and Operators > Operator sign
1Arrow|i|Kotlin: Braces and Operators > Parentheses
1Braces|i|*Braces and Operators > Braces
1Brackets|i|*Braces and Operators > Brackets
1Colon|c
1Comma|i|*Braces and Operators > Comma
1Dot|i|*Braces and Operators > Dot
1Double colon|c
1Lambda expression braces and arrow|u
1Non-null assertion|c
1Operator sign|i|*Braces and Operators > Operation sign
1Parentheses|i|*Braces and Operators > Parentheses
1Safe access dot|i|*Braces and Operators > Dot
1Semicolon|i|*Braces and Operators > Semicolon
1Type nullability marker|c
0Classes and Interfaces
1Abstract class|i|*Classes > Class name
1Class|i|*Classes > Class name
1Data class|i|Kotlin: Classes and Interfaces > Class
1Data object|i|Kotlin: Classes and Interfaces > Class
1Enum|i|Java: Classes and Interfaces > Enum
1Enum entry|n|*Classes > Static field
1Interface|i|*Classes > Interface name
1Object|i|Kotlin: Classes and Interfaces > Class
1Type alias|i|Kotlin: Classes and Interfaces > Class
0Comments
1Block comment|i|*Comments > Block comment
1KDoc
2KDoc comment|n|*Comments > Doc comment > Text
2KDoc tag|i1|*Comments > Doc comment > Tag
2Link in KDoc tag|i|*Comments > Doc comment > Tag value
1Line comment|i|*Comments > Line comment
0Dsl
1Style 1|i|User-Defined File Types: Keyword1
1Style 2|i|User-Defined File Types: Keyword2
1Style 3|i|User-Defined File Types: Keyword3
1Style 4|i1|User-Defined File Types: Keyword4
0Functions
1Constructor call|i|*Identifiers > Function call
1Dynamic function call|v
1Extension function call|n|*Classes > Static method
1Function call|i|*Identifiers > Function call
1Function declaration|i|*Identifiers > Function declaration
1Package-level function call|q|*Classes > Static method
1Suspend function call|i|Kotlin: Functions > Function call
0Keywords
1'val'|i|Kotlin: Keywords > Keyword
1'var'|i|Kotlin: Keywords > Keyword
1Keyword|i|Java: Keyword
1Modifier|i|Kotlin: Keywords > Keyword
0Label|5|*Identifiers > Label
0Number|i|*Number
0Parameters
1Lambda expression default parameter|u|Kotlin: Parameters > Parameter
1Parameter|i|*Identifiers > Parameter
1Type parameter|i|Java: Parameters > Type parameter
0Properties and Variables
1Android Extensions synthetic properties|c
1Backing field variable|u
1Dynamic property|v
1Extension property|n|*Classes > Static field
1Instance property|i|*Classes > Instance field
1Instance property with custom property declarations|i|Kotlin: Properties and Variables > Instance property
1Local variable or value|i|*Identifiers > Local variable
1Package-level property|n|*Classes > Static field
1Package-level property with custom property declarations|n|Kotlin: Properties and Variables > Package-level property
1Synthetic extension property|n|Kotlin: Properties and Variables > Extension property
1Var (mutable variable, parameter or property)|e1
1Variable as function-like call|c
1Variable as function call|c
1Variables and values captured in a closure|i|*Classes > Class name
0Semantic highlighting|?|*Semantic highlighting
0Smart-casts
1Smart-cast implicit receiver|1
1Smart-cast value|1
1Smart constant|1
0String
1Escape in string and template braces|i|*String > Escape sequence > Valid
1Escape Sequence
2Invalid|m3|*String > Escape sequence > Invalid
1String text|i|*String > String text`,
	'Lombok Config': `0Clear|n|*Identifiers > Constant
0Comment|i|*Comments > Line comment
0Key|i|*Keyword
0Separator|i|*Braces and Operators > Operation sign
0Value|i|*String > String text`,
	'Markdown': `0Alerts
1Caution badge|r|Console Colors: ANSI colors > Red
1Important badge|r|Console Colors: ANSI colors > Magenta
1Note badge|r|Console Colors: ANSI colors > Blue
1Tip badge|r|Console Colors: ANSI colors > Green
1Warning badge|r|Console Colors: ANSI colors > Yellow
0Blockquote
1Blockquote|1|*String > String text
1Blockquote marker|5|*Keyword
0Code
1Code block|8|*String > String text
1Code fence|8|*String > String text
1Code span|8|*String > String text
1Code span marker|i|*Keyword
0Definition list
1Definition|t|Markdown: Lists > List item
1Definition list|t|Markdown: Lists > Unordered list
1Definition marker|i|Markdown: Lists > List marker
1Term|n|Markdown: Header > 1st level header
0Footnotes
1Footnote definition|r|Markdown: Code > Code block
1Inline footnote|i|*String > String text
0Header
11st level header|n|*Identifiers > Constant
12nd level header|n|*Identifiers > Constant
13rd level header|n|*Identifiers > Constant
14th level header|n|*Identifiers > Constant
15th level header|n|*Identifiers > Constant
16th level header|n|*Identifiers > Constant
1Header marker|i|*Keyword
0Horizontal rule|i|*Keyword
0HTML
1HTML block|c
1Inline HTML|c
0Links
1Auto link|d1|+Hyperlinks > Unfollowed
1Citation|n|*Identifiers > Constant
1Explicit link|i|*String > String text
1Image|c|+Code > Injected language fragment
1Link definition|c
1Link destination|n|*Classes > Static method
1Link label|i|*Keyword
1Link text|d1|+Hyperlinks > Unfollowed
1Link title|i|*String > String text
1Reference link|c
0Lists
1List item|c
1List marker|i|*Keyword
1Ordered list|c
1Unordered list|c
0Style
1Bold marker|i|*Keyword
1Bold text|u
1Italic marker|i|*Keyword
1Italic text|q
>1Strikethrough|o4|+Errors and Warnings > Deprecated symbol
<1Strikethrough|o4|Java: Errors and Warnings > Deprecated symbol
0Table separator|i|*Keyword
0Text|r|+Text > Default text`,
	'Mermaid': `0Arrow|5|Mermaid: Operator
0Comment|i|*Comments > Line comment
0Constant|n|*Identifiers > Constant
0Diagram name|w|Mermaid: Keyword
0Frontmatter delimiter|5|Mermaid: String
0Generic type|5|*Identifiers > Default
0Identifier|5|*Identifiers > Default
0Keyword|k|*Keyword
0Note|1|Mermaid: String
0Operator|i|*Braces and Operators > Operation sign
0String|i|*String > String text
0Title value|5|Mermaid: String`,
	'Properties': `0Comment|i|*Comments > Line comment
0Invalid unicode code points|d3|*String > Escape sequence > Invalid
0Key/value separator|5|*Braces and Operators > Operation sign
0Property key|51|*Keyword
0Property value|i|*String > String text
0Valid string escape|c|*String > Escape sequence > Valid`,
	'RegExp': `0Bad character|i3|*Bad character
0Brace|i|*Braces and Operators > Braces
0Bracket|i|*Braces and Operators > Brackets
0Character class|f|*Markup > Entity
0Comma|i|*Braces and Operators > Comma
0Comment|i|*Comments > Line comment
0Dot|i|*Braces and Operators > Dot
0Escaped character|i|*String > Escape sequence > Valid
0Inline option|i|*Identifiers > Predefined symbol
0Invalid escape sequence|m3|*String > Escape sequence > Invalid
0Matched groups|1
0Name|i|*Identifiers > Default
0Operator character|i|*Keyword
0Parenthesis|i|*Braces and Operators > Parentheses
0Plain character|i|*String > String text
0Quantifier|i|*Number
0Quote escape|i|*String > Escape sequence > Valid
0Redundant escape sequence|f|*String > Escape sequence > Valid`,
	'Shell Script': `0Backquotes|i|Shell Script: Commands > generic command
0Braces
1curly brackets|i|*Braces and Operators > Braces
1Parentheses|i|*Braces and Operators > Parentheses
1square brackets|i|*Braces and Operators > Brackets
0Commands
1generic command|5|*Identifiers > Default
1subshell command|i|Shell Script: Commands > generic command
0Conditional operators|i|*Keyword
0Function declaration|i|*Identifiers > Function declaration
0Here documents|7|*Template language
0Here documents end|u|*Keyword
0Here documents start|u|*Keyword
0Keyword|i|*Keyword
0Line comment|i|*Comments > Line comment
0Number|i|*Number
0Raw string|i|*String > String text
0Redirection|i|*Braces and Operators > Operation sign
0Shebang comment|u|Shell Script: Line comment
0String|i|*String > String text
0Variables
1composed variable|i|Shell Script: Variables > variable usage
1variable declaration|i|Shell Script: Variables > variable usage
1variable usage|i|*Identifiers > Global variable`,
	'TOML': `0Boolean|i|*Identifiers > Predefined symbol
0Comments|i|*Comments > Line comment
0Date|i|*Identifiers > Predefined symbol
0Keys|i|*Keyword
0Number|i|*Number
0String
1Escape sequence
2Invalid|m3|*String > Escape sequence > Invalid
2Valid|i|*String > Escape sequence > Valid
1String text|i|*String > String text`,
	'TypeScript': `0Bad character|i3|JavaScript: Bad character
0Braces and Operators
1Arrow function|i|JavaScript: Braces and Operators > Arrow function
1Braces|i|JavaScript: Braces and Operators > Braces
1Brackets|i|JavaScript: Braces and Operators > Brackets
1Comma|i|JavaScript: Braces and Operators > Comma
1Dot|i|JavaScript: Braces and Operators > Dot
1Operation|i|JavaScript: Braces and Operators > Operation
1Parenthesis|i|JavaScript: Braces and Operators > Parenthesis
1Semicolon|i|JavaScript: Braces and Operators > Semicolon
0Classes
1Class name|i|JavaScript: Classes > Class name
1Exported class|i|TypeScript: Classes > Class name
1Static method|n|JavaScript: Classes > Static method
1Static property|n|JavaScript: Classes > Static property
0Comments
1Block comment|i|JavaScript: Comments > Block comment
1Documentation
2Tag|i1|JavaScript: Comments > JSDoc > Tag
2Text|n|JavaScript: Comments > JSDoc > Text
2Value|i|JavaScript: Comments > JSDoc > Tag namepath
1JSDoc type|i|TypeScript: Comments > Documentation > Value
1Line comment|i|JavaScript: Comments > Line comment
0Decorator|i|JavaScript: Decorator
0Enum
1Enum name|i|TypeScript: Classes > Class name
1Member|n|TypeScript: Classes > Static property
0Identifiers
1Exported function|i|TypeScript: Identifiers > Global function
1Exported variable|n|TypeScript: Identifiers > Global variable
1Global function|i|JavaScript: Identifiers > Global function
1Global variable|n|JavaScript: Identifiers > Global variable
1Label|i|JavaScript: Identifiers > Label
1Local function|i|JavaScript: Identifiers > Local function
1Local variable|i|JavaScript: Identifiers > Local variable
1Parameter|i|JavaScript: Identifiers > Parameter
0Injected Language Fragment|t|JavaScript: Injected Language Fragment
0Interface|i|*Classes > Interface name
0Keyword|i|JavaScript: Keyword
0Module name|i|*Identifiers > Default
0Number|i|JavaScript: Number
0Object
1Method|i|JavaScript: Object > Method
1Property|i|JavaScript: Object > Property
0Regular expression|i|JavaScript: Regular expression
0Semantic highlighting|?|*Semantic highlighting
0String
1Escape Sequence
2Invalid|m3|JavaScript: String > Escape Sequence > Invalid
2Valid|i|JavaScript: String > Escape Sequence > Valid
1String text|i|JavaScript: String > String text
0Template literal
1Placeholder delimiters|i|JavaScript: Template literal > Placeholder delimiters
0Types
1Narrowed by a type guard|1
1Primitive type|i|TypeScript: Keyword
1Type alias|i|TypeScript: Interface
1Type parameter|5`,
	'XML': `0Attribute Name|5|*Markup > Attribute
0Attribute Value|i|*String > String text
0Comment|i|*Comments > Line comment
0Custom Tag Name|5|XML: Tag Name
0Entity Reference|5|*Markup > Entity
0Injected Language Fragment|7|+Code > Injected language fragment
0Matched Tag|1|+Code > Matched brace
0Namespace Prefix|i|*Classes > Instance field
0Prologue|5|+Text > Default text
0Tag|5|*Markup > Tag
0Tag Data|c|+Text > Default text
0Tag Name|5|*Keyword`,
	'XPath': `0Brackets|i|*Braces and Operators > Brackets
0Extension Prefix|r|+Text > Default text
0Function|5|*Identifiers > Function call
0Keyword|5|*Keyword
0Name|5|+Text > Default text
0Number|i|*Number
0Operator|i|*Braces and Operators > Operation sign
0Other|r|+Text > Default text
0Parentheses|i|*Braces and Operators > Parentheses
0String|i|*String > String text
0Variable|f|*Identifiers > Local variable`,
	'XSLT': `0XSLT Directive|7|*Template language`,
	'YAML': `0'>' block|r|+Text > Default text
0'|' block|r|+Text > Default text
0Anchor/Alias|5|*Identifiers > Default
0Comment|n|*Comments > Doc comment > Text
0Double quoted string|i|*String > String text
0Key|i|*Keyword
0Sign: brace, comma, etc|i|*Braces and Operators > Operation sign
0String|i|*String > String text
0Text|r|+Text > Default text`,
	'By Scope': `0All|c
0Markdown|c
0Non-Project Files|c
0Open Files|c
<0Production|c
<0Project Files|c
0Scratches and Consoles|c
<0Tests|c`,
	'Images': `0'Black' cell|91
0'White' cell|91
0Background|91
0Grid line|91`,
	'Database': `0Console
1Statement to execute|e
0Parameters
1Parameter|i|SQL: Parameter
1Parameter usage|x|+Search Results > Search result`,
	'SQL': `0Bad token|i3|*Bad character
0Braces|i|*Braces and Operators > Braces
0Brackets|i|*Braces and Operators > Brackets
0Column|i|*Classes > Instance field
0Comma|i|*Braces and Operators > Comma
0Comment|i|*Comments > Line comment
0Database object|i|*Classes > Class name
0Dot|i|*Braces and Operators > Dot
0External command|7|+Code > Injected language fragment
0Keyword|i|*Keyword
0Label|i|*Identifiers > Label
0Number token|i|*Number
0Outer query column|d1|SQL: Column
0Parameter|i|*Identifiers > Parameter
0Parentheses|i|*Braces and Operators > Parentheses
0Procedure or function|n|*Classes > Static method
0Schema|i|*Classes > Class name
0Semicolon|i|*Braces and Operators > Semicolon
0String token|i|*String > String text
0Synthetic entity|5|*Identifiers > Predefined symbol
0Table|i|*Classes > Class name
0Table or column alias|i|*Identifiers > Local variable
0Type|i|SQL: Keyword
0Variable|i|*Identifiers > Global variable`,
	'Table Diff': `0Excluded from diff|7|+Code > Injected language fragment
0Fuzzy match - matched|r|+Text > Folded text
0Fuzzy match - mismatched|y|+Search Results > Text search result`,
};
// END ROCKETBRAIN COLOR SCHEME DATA
