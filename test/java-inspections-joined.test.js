'use strict';

// What all groups of Java inspections share: files the compiler is not content with, the lines of imports, packages, and settings outside of the file.

const { inspectionCases } = require('./helpers/java-inspection-cases');

inspectionCases('files with something odd', [
  { id: 'MissortedModifiers', name: 'a semicolon too many behind an import', code: 'import java.util.List;;\nimport java.util.Map;\n\nclass A {\n    «final static» int N = 1;\n}\n' },
  { id: 'MissortedModifiers', name: 'a semicolon too many behind the package', file: 'Spare', code: 'package semicolon;;\n\nclass A {\n    «final static» int N = 1;\n}\n' },
  { id: 'MissortedModifiers', name: 'code that does not end is left alone', code: 'class A {\n    final static int N = 1;\n    void a( {\n}\n' },
  { id: 'MissortedModifiers', name: 'a file without a class', bare: true, code: '«final static» int N = 1;\n\nvoid main() {\n    IO.println(N);\n}\n' },
  { id: 'ConfusingMainMethod', name: 'a main method that nobody starts', bare: true, code: 'void main() {\n    IO.println("a");\n}\n\nvoid «main»(int n) { }\n' },
  { id: 'ImplicitToExplicitClassBackwardMigration', name: 'a file without a class gets one', bare: true, file: 'Small', code: '«void main()» {\n    IO.println("a");\n}\n', fixes: { 'Convert into a regular class': 'public class Small {\n    void main() {\n        IO.println("a");\n    }\n}\n' } },
]);

inspectionCases('a package that is not the folder', [
  { id: 'WrongPackageStatement', name: 'the folder has another name', file: '../there/Moved', code: 'package «here»;\n\nclass Moved { }\n', fixes: { "Set package name to 'there'": 'package there;\n\nclass Moved { }\n' } },
  { id: 'WrongPackageStatement', name: 'a folder below it', file: 'deep/Below', code: 'package «upper»;\n\nclass Below { }\n', fixes: { "Set package name to 'upper.deep'": 'package upper.deep;\n\nclass Below { }\n' } },
  { id: 'WrongPackageStatement', name: 'where it belongs', code: 'package right.place;\n\nclass Here { }\n' },
]);

// The fix needs java.util.Objects.
const choice = (head, rest = '') => ({ code: `${head}class A {\n    String a(String s) { return «s != null ? s : "none"»; }\n${rest}}\n`, fixed: (now, name = 'Objects') => ({ "Replace conditional expression with 'Objects.requireNonNullElse()' call": `${now}class A {\n    String a(String s) { return ${name}.requireNonNullElse(s, "none"); }\n${rest}}\n` }) });
const imports = (name, head, now, { rest, called } = {}) => { const { code, fixed } = choice(head, rest); return { id: 'ReplaceNullCheck', name, code, fixes: fixed(now, called) }; };
const uses = '    ArrayList<String> a;\n    HashMap<String, String> b;\n    List<String> c;\n    Map<String, String> d;\n', four = 'import java.util.ArrayList;\nimport java.util.HashMap;\nimport java.util.List;\nimport java.util.Map;\n';
inspectionCases('the lines of imports after a fix', [
  imports('the first one', '', '\nimport java.util.Objects;\n\n'),
  imports('in the order of the names', 'import java.io.File;\nimport java.util.concurrent.Future;\n\n', 'import java.io.File;\nimport java.util.Objects;\nimport java.util.concurrent.Future;\n\n', { rest: '    File a;\n    Future<String> b;\n' }),
  imports('the fifth name of a package', `${four}\n`, 'import java.util.*;\n\n', { rest: uses }),
  imports('a name that two packages have keeps its line', `import java.awt.*;\n${four}\n`, 'import java.awt.*;\nimport java.util.*;\nimport java.util.List;\n\n', { rest: `    Button e;\n${uses}` }),
  imports('it is there already', 'import java.util.*;\n\n', 'import java.util.*;\n\n', { rest: '    List<String> a;\n' }),
  imports('another class has the name', '', '', { rest: '    static class Objects { }\n', called: 'java.util.Objects' }),
]);

inspectionCases('what others may do meanwhile', [
  { id: 'ConstantExpression', name: 'a lock lets others run', code: 'class A {\n    private Object one;\n    Object a() {\n        if (one == null) {\n            synchronized (this) {\n                if (one == null) one = new Object();\n            }\n        }\n        return one;\n    }\n}\n' },
  { id: 'ConstantExpression', name: 'without a lock nobody does', code: 'class A {\n    private Object one;\n    void a() {\n        if (one == null) {\n            if («one == null») one = new Object();\n        }\n    }\n}\n' },
]);

const given = { 'lombok/Data.java': 'package lombok;\n\npublic @interface Data { }\n', 'lombok/EqualsAndHashCode.java': 'package lombok;\n\npublic @interface EqualsAndHashCode { boolean callSuper() default false; }\n', 'lombok/RequiredArgsConstructor.java': 'package lombok;\n\npublic @interface RequiredArgsConstructor { }\n', 'lombok/extern/slf4j/Slf4j.java': 'package lombok.extern.slf4j;\n\npublic @interface Slf4j { }\n',
  'org/springframework/beans/factory/annotation/Qualifier.java': 'package org.springframework.beans.factory.annotation;\n\npublic @interface Qualifier { String value() default ""; }\n' };
const qualified = (mark, end) => `import lombok.*;\nimport org.springframework.beans.factory.annotation.Qualifier;\n\n@RequiredArgsConstructor\nclass A {\n    ${mark}@Qualifier("a")${end} private final String a;\n    @Deprecated private String b;\n}\n`;
inspectionCases('Lombok and its settings', [
  { id: 'Lombok', name: 'what about the class above?', code: 'import lombok.*;\n\nclass B { int b; }\n«@Data»\nclass A extends B {\n    int a;\n}\n', file: 'A' },
  { id: 'Lombok', name: 'said already', code: 'import lombok.*;\n\nclass B { int b; }\n@EqualsAndHashCode(callSuper = true)\nclass A extends B {\n    int a;\n}\n', file: 'A' },
  { id: 'Lombok', name: 'two things at one place', code: 'import lombok.*;\n\nclass B { B(int b) { } }\n««@Data»»\nclass A extends B {\n    int a;\n}\n', file: 'A' },
  { id: 'SpringQualifierCopyableLombok', name: 'nobody told Lombok to copy it', code: qualified('«', '»') },
  { id: 'SystemOutErr', name: 'the logger of Lombok', code: 'import lombok.extern.slf4j.Slf4j;\n\n@Slf4j\nclass A {\n    void a(int n) { «System.out.println("item " + n)»; }\n}\n', fixes: { "Convert 'System.out' call to log call": 'import lombok.extern.slf4j.Slf4j;\n\n@Slf4j\nclass A {\n    void a(int n) { log.info("item " + n); }\n}\n' } },
], { given });
