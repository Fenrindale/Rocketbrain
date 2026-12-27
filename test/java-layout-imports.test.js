'use strict';

// The import lines in the layout of Java (runtime/java-layout/Imports.java): the blank lines of the table of the tab Imports. What is expected was seen in IntelliJ IDEA 2026.3; the code
// is Rocketbrain's own.

const { layoutCases } = require('./helpers/java-layout-cases');

layoutCases('imports are laid out by their table', [
  { name: 'every import on a line, with the groups of the usual table', code: "package demo;\n\nimport module java.base;import org.w3c.dom.Node;import javax.swing.JButton;import java.io.File;import java.util.List;import java.util.concurrent.Future;import static java.lang.Math.max;import static java.util.Map.entry;\n\nclass A {\n}\n", to: `
package demo;

import module java.base;
import org.w3c.dom.Node;

import javax.swing.JButton;
import java.io.File;
import java.util.List;
import java.util.concurrent.Future;

import static java.lang.Math.max;
import static java.util.Map.entry;

class A {
}
` },
  { name: 'blank lines within a group go', code: "package demo;\n\nimport module java.base;\n\n\nimport org.w3c.dom.Node;\n\n\nimport javax.swing.JButton;\n\n\nimport java.io.File;\n\n\nimport java.util.List;\n\n\nimport java.util.concurrent.Future;\n\n\nimport static java.lang.Math.max;\n\n\nimport static java.util.Map.entry;\n\n\n\n\nclass A {\n}\n", to: `
package demo;

import module java.base;
import org.w3c.dom.Node;

import javax.swing.JButton;
import java.io.File;
import java.util.List;
import java.util.concurrent.Future;

import static java.lang.Math.max;
import static java.util.Map.entry;


class A {
}
` },
  { name: 'they stay where the setting says so', style: { KEEP_BLANK_LINES_BETWEEN_IMPORTS: true }, code: "package demo;\n\nimport module java.base;\n\n\nimport org.w3c.dom.Node;\n\n\nimport javax.swing.JButton;\n\n\nimport java.io.File;\n\n\nimport java.util.List;\n\n\nimport java.util.concurrent.Future;\n\n\nimport static java.lang.Math.max;\n\n\nimport static java.util.Map.entry;\n\n\n\n\nclass A {\n}\n", to: `
package demo;

import module java.base;


import org.w3c.dom.Node;


import javax.swing.JButton;


import java.io.File;


import java.util.List;


import java.util.concurrent.Future;


import static java.lang.Math.max;


import static java.util.Map.entry;


class A {
}
` },
  { name: 'no more of them than elsewhere', style: { KEEP_BLANK_LINES_BETWEEN_IMPORTS: true, KEEP_BLANK_LINES_IN_DECLARATIONS: 1 }, code: "package demo;\n\nimport module java.base;\n\n\nimport org.w3c.dom.Node;\n\n\nimport javax.swing.JButton;\n\n\nimport java.io.File;\n\n\nimport java.util.List;\n\n\nimport java.util.concurrent.Future;\n\n\nimport static java.lang.Math.max;\n\n\nimport static java.util.Map.entry;\n\n\n\n\nclass A {\n}\n", to: `
package demo;

import module java.base;

import org.w3c.dom.Node;

import javax.swing.JButton;

import java.io.File;

import java.util.List;

import java.util.concurrent.Future;

import static java.lang.Math.max;

import static java.util.Map.entry;

class A {
}
` },
  { name: 'a table with several blank rows', style: { IMPORT_LAYOUT_TABLE: 'java.util.*|||java.**||||*||static *' }, code: "package demo;\n\nimport module java.base;import org.w3c.dom.Node;import javax.swing.JButton;import java.io.File;import java.util.List;import java.util.concurrent.Future;import static java.lang.Math.max;import static java.util.Map.entry;\n\nclass A {\n}\n", to: `
package demo;

import module java.base;



import org.w3c.dom.Node;
import javax.swing.JButton;



import java.io.File;


import java.util.List;


import java.util.concurrent.Future;



import static java.lang.Math.max;
import static java.util.Map.entry;

class A {
}
` },
  { name: 'the most blank rows that stand together count', style: { IMPORT_LAYOUT_TABLE: 'module *||java.io.*|||javax.**||*|java.util.**||static *' }, code: "package demo;\n\nimport module java.base;import org.w3c.dom.Node;import javax.swing.JButton;import java.io.File;import java.util.List;import java.util.concurrent.Future;import static java.lang.Math.max;import static java.util.Map.entry;\n\nclass A {\n}\n", to: `
package demo;

import module java.base;


import org.w3c.dom.Node;

import javax.swing.JButton;


import java.io.File;


import java.util.List;
import java.util.concurrent.Future;

import static java.lang.Math.max;
import static java.util.Map.entry;

class A {
}
` },
  { name: 'no blank row at all', style: { IMPORT_LAYOUT_TABLE: '*|java.**|static *' }, code: "package demo;\n\nimport module java.base;\n\n\nimport org.w3c.dom.Node;\n\n\nimport javax.swing.JButton;\n\n\nimport java.io.File;\n\n\nimport java.util.List;\n\n\nimport java.util.concurrent.Future;\n\n\nimport static java.lang.Math.max;\n\n\nimport static java.util.Map.entry;\n\n\n\n\nclass A {\n}\n", to: `
package demo;

import module java.base;
import org.w3c.dom.Node;
import javax.swing.JButton;
import java.io.File;
import java.util.List;
import java.util.concurrent.Future;
import static java.lang.Math.max;
import static java.util.Map.entry;


class A {
}
` },
  { name: 'a table without a row for the static ones', style: { IMPORT_LAYOUT_TABLE: 'java.**||*' }, code: "package demo;\n\nimport module java.base;import org.w3c.dom.Node;import javax.swing.JButton;import java.io.File;import java.util.List;import java.util.concurrent.Future;import static java.lang.Math.max;import static java.util.Map.entry;\n\nclass A {\n}\n", to: `
package demo;

import module java.base;

import org.w3c.dom.Node;
import javax.swing.JButton;

import java.io.File;
import java.util.List;
import java.util.concurrent.Future;

import static java.lang.Math.max;
import static java.util.Map.entry;

class A {
}
` },
  { name: 'static ones of a package apart', style: { IMPORT_LAYOUT_TABLE: 'static java.lang.**||*||static *' }, code: "package demo;\n\nimport module java.base;import org.w3c.dom.Node;import javax.swing.JButton;import java.io.File;import java.util.List;import java.util.concurrent.Future;import static java.lang.Math.max;import static java.util.Map.entry;\n\nclass A {\n}\n", to: `
package demo;

import module java.base;

import org.w3c.dom.Node;
import javax.swing.JButton;
import java.io.File;
import java.util.List;
import java.util.concurrent.Future;

import static java.lang.Math.max;

import static java.util.Map.entry;

class A {
}
` },
  { name: 'static imports among the others', style: { LAYOUT_STATIC_IMPORTS_SEPARATELY: false }, code: "package demo;\n\nimport module java.base;import org.w3c.dom.Node;import javax.swing.JButton;import java.io.File;import java.util.List;import java.util.concurrent.Future;import static java.lang.Math.max;import static java.util.Map.entry;\n\nclass A {\n}\n", to: `
package demo;

import module java.base;
import org.w3c.dom.Node;

import javax.swing.JButton;
import java.io.File;
import java.util.List;
import java.util.concurrent.Future;
import static java.lang.Math.max;
import static java.util.Map.entry;

class A {
}
` },
  { name: 'comments between the lines', code: "package demo;\n\nimport org.w3c.dom.Node; // nodes\n// about the buttons\nimport javax.swing.JButton;\n/* files */ import java.io.File;\n\n\n// lists\n\nimport java.util.List;\nimport static java.lang.Math.max;\n\nclass A {\n}\n", to: `
package demo;

import org.w3c.dom.Node; // nodes
// about the buttons
import javax.swing.JButton;
/* files */ import java.io.File;


// lists

import java.util.List;

import static java.lang.Math.max;

class A {
}
` },
  { name: 'comments, and blank lines that stay', style: { KEEP_BLANK_LINES_BETWEEN_IMPORTS: true }, code: "package demo;\n\nimport org.w3c.dom.Node; // nodes\n// about the buttons\nimport javax.swing.JButton;\n/* files */ import java.io.File;\n\n\n// lists\n\nimport java.util.List;\nimport static java.lang.Math.max;\n\nclass A {\n}\n", to: `
package demo;

import org.w3c.dom.Node; // nodes
// about the buttons
import javax.swing.JButton;
/* files */ import java.io.File;


// lists

import java.util.List;

import static java.lang.Math.max;

class A {
}
` },
  { name: 'the lines around the package and the imports', code: "// Licence\npackage demo;import java.io.File;import java.util.List;class A {\n}\n", to: `
// Licence
package demo;

import java.io.File;
import java.util.List;

class A {
}
` },
  { name: 'their settings', style: { BLANK_LINES_BEFORE_PACKAGE: 2, BLANK_LINES_AFTER_PACKAGE: 2, BLANK_LINES_BEFORE_IMPORTS: 3, BLANK_LINES_AFTER_IMPORTS: 2 }, code: "// Licence\npackage demo;import java.io.File;import java.util.List;class A {\n}\n", to: `
// Licence


package demo;


import java.io.File;
import java.util.List;


class A {
}
` },
  { name: 'imports without a package', style: { BLANK_LINES_BEFORE_IMPORTS: 2, BLANK_LINES_AFTER_IMPORTS: 0 }, code: "// Licence\nimport java.io.File;import java.util.List;class A {\n}\n", to: `
// Licence


import java.io.File;
import java.util.List;
class A {
}
` },
  { name: 'no blank lines around them', style: { BLANK_LINES_AFTER_PACKAGE: 0, BLANK_LINES_AFTER_IMPORTS: 0 }, code: "package demo;\n\nimport module java.base;import org.w3c.dom.Node;import javax.swing.JButton;import java.io.File;import java.util.List;import java.util.concurrent.Future;import static java.lang.Math.max;import static java.util.Map.entry;\n\nclass A {\n}\n", to: `
package demo;

import module java.base;
import org.w3c.dom.Node;

import javax.swing.JButton;
import java.io.File;
import java.util.List;
import java.util.concurrent.Future;

import static java.lang.Math.max;
import static java.util.Map.entry;

class A {
}
` },
]);

layoutCases('comments and semicolons beside imports', [
  { name: 'two blank lines stay at most behind a comment between them', style: { KEEP_BLANK_LINES_IN_DECLARATIONS: 0 }, code: 'package demo;\n\nimport java.io.File;\n// lists\n\n\n\n\nimport java.util.List;\nclass A {\n}\n', to: `
package demo;

import java.io.File;
// lists


import java.util.List;

class A {
}
` },
  { name: 'also where more are kept elsewhere', style: { KEEP_BLANK_LINES_IN_DECLARATIONS: 4 }, code: 'package demo;\n\nimport java.io.File;\n// lists\n\n\n\n\nimport java.util.List;\nclass A {\n}\n', to: `
package demo;

import java.io.File;
// lists


import java.util.List;

class A {
}
` },
  { name: 'the lines behind a lonely semicolon', style: { BLANK_LINES_AFTER_IMPORTS: 2 }, code: 'import java.util.List;;\nclass A {\n}\n', to: `
import java.util.List;;


class A {
}
` },
  { name: 'the first comment of a file without a class', isUnstable: true, code: 'import java.util.List;\n// first\n// second\nvoid main() {\n}\n', to: `
import java.util.List;

// first

// second
void main() {
}
` },
  { name: 'it keeps the distance of the first member', isUnstable: true, style: { BLANK_LINES_AROUND_METHOD: 3 }, code: 'import java.util.List;\n\n// first\nvoid main() {\n}\n', to: `
import java.util.List;

// first



void main() {
}
` },
]);
