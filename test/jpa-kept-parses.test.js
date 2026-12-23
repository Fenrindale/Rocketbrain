'use strict';

// A full analysis of the JPA model reads the files that changed and no other, whichever part of it needs their types: the types of the
// queries (src/jpa/types.js), the expressions in them (src/jpa/spel.js) and the naming strategies (src/jpa/naming.js).

const assert = require('node:assert/strict');
const test = require('node:test');
// The real lexer and parser, with a list of the texts they were given.
const java = require('../src/spring/java'), parsed = [], lexed = [], { lexJava, parseJavaFile, parseJavaTokens } = java;
java.lexJava = text => { lexed.push(text); return lexJava(text); };
java.parseJavaFile = (file, ...rest) => { parsed.push(file.uri); return parseJavaFile(file, ...rest); };
java.parseJavaTokens = (file, ...rest) => { parsed.push(file.uri); return parseJavaTokens(file, ...rest); };
const { analyzeJPA } = require('../src/jpa/model');
const { createNamingResolver } = require('../src/jpa/naming');
const { environmentFor } = require('../src/jpa/types');

const file = (name, text) => ({ uri: `file:///p/demo/${name}.java`, text: `package demo;\n${text}` });
const project = () => [
  file('Person', 'import jakarta.persistence.*;\n@Entity public class Person {\n  @Id Long id;\n  String firstName;\n  Mode mode;\n}\n'),
  file('Mode', 'public enum Mode { ON { int size() { return 1; } }, OFF; int size() { return 2; } }\n'),
  file('Filter', 'public class Filter {\n  private String word;\n  public String getWord() { String own = word; return own; }\n  private int hidden;\n}\n'),
  file('People', 'import org.springframework.data.jpa.repository.*;\nimport org.springframework.data.repository.query.Param;\nimport java.util.List;\npublic interface People extends JpaRepository<Person, Long> {\n' +
    '  @Query("select p from #{#entityName} p where p.firstName = :#{#filter.word}") List<Person> by(@Param("filter") Filter filter);\n  @Query("select p from Person p where p.firstName = :#{#filter.hidden}") List<Person> without(@Param("filter") Filter filter);\n' +
    '  @Query("select p from Person p where p.mode = 3") List<Person> on();\n}\n'),
  file('Service', 'public class Service {\n  int count(int size) {\n    int total = 0;\n    return total + size;\n  }\n}\n'),
];
const edited = (files, name, from, to) => files.map(item => item.uri.endsWith(`/${name}.java`) ? { uri: item.uri, text: item.text.replace(from, () => to) } : item);
const afresh = files => files.map(item => ({ ...item }));
const during = run => { parsed.length = lexed.length = 0; const value = run(); return { value, parsed: parsed.map(uri => /(\w+)\.java$/u.exec(uri)[1]), lexed: [...lexed] }; };

test('the types of the queries and of the expressions in them come from the files that were parsed before', () => {
  const files = project(), first = during(() => analyzeJPA(files)); assert.deepEqual(first.parsed.sort(), ['Filter', 'Mode', 'People', 'Person', 'Service']);
  const [entity, hidden, mode] = first.value.queries; assert.deepEqual(first.value.queries.length, 3);
  assert.deepEqual([entity.text, entity.symbolicParameters[0].javaType, entity.status], ['select p from Person p where p.firstName = :rb_spel_0', 'java.lang.String', 'known']); assert.equal(mode.typeAnalysis.state, 'invalid', 'an enum is no number');
  assert.match(hidden.reason, /hidden is not declared/u, 'a private field without a getter');
  // An edit in a query, of a field, and of a type that a query or an expression goes by.
  for (const [name, from, to] of [['People', 'p.mode = 3', 'p.mode = 4'], ['Service', 'int count', 'long count'], ['Filter', 'private int hidden', 'public int hidden'], ['Mode', 'enum Mode', 'class Mode'], ['Person', 'String firstName', 'Integer firstName']]) {
    const next = edited(files, name, from, to), found = during(() => analyzeJPA(next)); assert.deepEqual(found.parsed, [name], `an edit in ${name}`); assert.deepEqual(found.value, analyzeJPA(afresh(next)));
  }
  assert.match(analyzeJPA(files).queries[1].reason, /hidden is not declared/u, 'and the first files still say what they said');
  const types = environmentFor({ files }), again = environmentFor({ files: edited(files, 'Mode', 'OFF;', 'OFF, LATE;') }); assert.equal(again.get('demo.Filter')[0].type, types.get('demo.Filter')[0].type); assert.notEqual(again.get('demo.Mode')[0].type, types.get('demo.Mode')[0].type);
});

const NAMING = 'import org.hibernate.boot.model.naming.*;\nimport org.hibernate.engine.jdbc.env.spi.JdbcEnvironment;\n';
const strategies = () => [
  file('Names', `${NAMING}public class Names extends Base {\n  private static final String PRE = "x_";\n  public Identifier toPhysicalTableName(Identifier name, JdbcEnvironment env) { return Identifier.toIdentifier(PRE + cut(name.getText()), name.isQuoted()); }\n}\n`),
  file('Base', `${NAMING}public class Base extends PhysicalNamingStrategyStandardImpl {\n  public Identifier toPhysicalColumnName(Identifier name, JdbcEnvironment env) { return Identifier.toIdentifier("c_" + name.getText(), false); }\n  String cut(String text) { return text.substring(0, 3); }\n}\n`)];
const supplied = { namingStrategy: { physical: 'demo.Names' } }, tableOf = model => model.entities[0].table.physicalName, columnOf = model => model.entities[0].attributes[1].columns[0].physicalName;

test('a naming strategy is read from its own files, and the others are not read again for it', () => {
  // A generic class has something against it that the lexer has not.
  const files = [...project(), ...strategies(), file('Box', 'public class Box<T> {\n  T value;\n  T get() { return value; }\n}\n')], first = analyzeJPA(files, supplied); assert.deepEqual([tableOf(first), columnOf(first)], ['x_Per', 'c_firstName']);
  const own = files.slice(5, 7).map(item => item.text), named = names => during(() => analyzeJPA(names, supplied));
  let next = edited(files, 'Service', 'total = 0', 'total = 1'), found = named(next); assert.deepEqual(found.parsed, ['Service']); assert.deepEqual(found.lexed.sort(), [next[4].text, ...own].sort(), 'the edited file and the two of the strategy'); assert.deepEqual(found.value, analyzeJPA(afresh(next), supplied));
  // What counts of a strategy stands in the bodies of its methods.
  next = edited(files, 'Names', 'PRE + cut', '"y_" + cut'); assert.equal(tableOf(analyzeJPA(next, supplied)), 'y_Per'); next = edited(files, 'Base', 'substring(0, 3)', 'substring(0, 4)'); assert.equal(tableOf(analyzeJPA(next, supplied)), 'x_Pers'); assert.equal(tableOf(analyzeJPA(files, supplied)), 'x_Per');
});

test('a strategy that cannot be read, or that is there twice, names nothing', () => {
  const [names, base] = strategies(), at = files => createNamingResolver(files, supplied.namingStrategy, 'standard').physical('Person', 'table'); assert.equal(at([names, base]).physicalName, 'x_Per');
  const escaped = { ...names, text: names.text.replace('"x_"', '"\\u0078_"') }; for (let turn = 0; turn < 2; turn++) assert.equal(at([escaped, base]).certainty, 'unknown', 'an escape that the lexer does not know');
  assert.equal(at([names, { ...names, uri: 'file:///p/other/Names.java' }, base]).certainty, 'unknown'); assert.equal(at([names, base, { ...base, uri: 'file:///p/other/Base.java' }]).certainty, 'unknown');
  assert.deepEqual(createNamingResolver([names, escaped, base], {}).describe().sourceTypes, ['demo.Names', 'demo.Base']);
});
