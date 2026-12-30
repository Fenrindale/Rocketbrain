'use strict';

// Private and other fields that only the members use which Lombok makes, as IntelliJ IDEA 2026.3 marks them.
const { inspectionCases } = require('./helpers/java-inspection-cases');

const plain = ['Data', 'Value', 'Getter', 'Setter', 'Builder', 'With', 'NonNull', 'AllArgsConstructor', 'RequiredArgsConstructor', 'SneakyThrows', 'Synchronized'];
const given = {
  ...Object.fromEntries(plain.map(name => [`lombok/${name}.java`, `package lombok;\n\npublic @interface ${name} { }\n`])),
  'lombok/NoArgsConstructor.java': 'package lombok;\n\npublic @interface NoArgsConstructor { boolean force() default false; }\n',
  'lombok/ToString.java': 'package lombok;\n\npublic @interface ToString { boolean onlyExplicitlyIncluded() default false; @interface Include { } @interface Exclude { } }\n',
  'lombok/EqualsAndHashCode.java': 'package lombok;\n\npublic @interface EqualsAndHashCode { boolean onlyExplicitlyIncluded() default false; @interface Include { } @interface Exclude { } }\n',
  'lombok/experimental/Delegate.java': 'package lombok.experimental;\n\npublic @interface Delegate { }\n'
};
const type = (marks, members, name = '«A»') => `import lombok.*;\n\n${marks}\nclass ${name} {\n${members.split('; ').map(line => `    ${line.replace(/;?$/u, ';')}\n`).join('')}}\n`;
// The class itself is one that nothing uses, whatever stands in front of it.
const unused = (name, marks, members) => ({ id: 'unused', name, code: type(marks, members) });
inspectionCases('fields that only Lombok uses', [
  unused('@Getter reads', '@Getter', 'private String «a»; private String b = "x"; private static int «c»'),
  unused('@Setter writes', '@Setter', 'private String «a»; private final String «b» = "x"; private static int «c»'),
  unused('both together', '@Getter @Setter', 'private String a'),
  unused('at the field', '', '@Getter private String «a»; @Setter private String «b»; private String «c»; @With private String d; @lombok.experimental.Delegate private Runnable «e»'),
  unused('@Data does all', '@Data', 'private String a; private final int b; private static int c'),
  unused('@Value does all', '@Value', 'String a; private int b; private static int c; static int d'),
  unused('@Builder does all', '@Builder', 'private String a; private static int c'),
  unused('@With does all', '@With @AllArgsConstructor', 'private String a'),
  unused('@RequiredArgsConstructor writes what it needs', '@RequiredArgsConstructor', 'private final String «a»; private String «b»; @NonNull private String «c»'),
  unused('@AllArgsConstructor writes', '@AllArgsConstructor', 'private String «a»'),
  unused('@NoArgsConstructor writes nothing', '@NoArgsConstructor', 'private String «a»'),
  unused('unless it is forced', '@NoArgsConstructor(force = true)', 'private final String «a»'),
  unused('@ToString reads', '@ToString', 'private String a = "x"; @ToString.Exclude private String «b» = "x"; private static String «c» = "x"'),
  unused('@ToString reads what it is told', '@ToString(onlyExplicitlyIncluded = true)', '@ToString.Include private String a = "x"; private String «b» = "x"'),
  unused('@EqualsAndHashCode reads', '@EqualsAndHashCode', 'private String a = "x"; private transient String «b» = "x"; @EqualsAndHashCode.Exclude private String «c» = "x"'),
  unused('fields of the package', '@Getter', 'String a; @Setter String b; static int «c»'),
  unused('fields of the package that are only written', '@Setter', 'String «a»; String «b» = "x"'),
  { id: 'unused', name: 'methods and classes', code: 'import lombok.*;\n\nclass «A» {\n    @Data private static class «In» { private String a; }\n    @SneakyThrows private void «a»() { }\n    @Synchronized void «b»() { }\n    @SneakyThrows void «c»() { }\n    @Builder «A»(String a) { System.out.println(a); }\n}\n' },
  { id: 'FieldMayBeFinal', name: 'nothing writes it', code: type('@Getter', 'private String «a» = "x"', 'A') },
  { id: 'FieldMayBeFinal', name: 'the setter writes it', code: type('@Setter', 'private String a = "x"', 'A') },
  { id: 'FieldMayBeFinal', name: 'the setter of @Data writes it', code: type('@Data', 'private String a = "x"', 'A') },
  { id: 'FieldCanBeLocal', name: 'the getter reads it', code: 'import lombok.*;\n\n@Getter\nclass A {\n    private String a;\n    void take(String s) { a = s; System.out.println(a); }\n}\n' },
  { id: 'FieldCanBeLocal', name: 'the setter alone needs no field', code: 'import lombok.*;\n\n@Setter\nclass A {\n    private String «a» = "x";\n    String told() { return a; }\n}\n' }
], { given });
