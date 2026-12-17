'use strict';

// A small world for src/java/type-flow.js: a few classes of a "library" and those of a test, without the Java engine. Names are found by
// their scope, members through the type before the dot.

const M = require('../../src/java/class-members');
const { partsAround } = require('../../src/java/java-syntax');
const { createTypeFlow, declared } = require('../../src/java/type-flow');

const LIBRARY = {
  'java.lang': `public class Object { public Object() {} public boolean equals(Object other) { return false; } public String toString() { return null; } public int hashCode() { return 0; } public final Class<?> getClass() { return null; } }
public final class Class<T> {}
public interface Comparable<T> { int compareTo(T other); }
public interface CharSequence { int length(); char charAt(int index); }
public interface AutoCloseable { void close(); }
public interface Runnable { void run(); }
public interface Iterable<T> { java.util.Iterator<T> iterator(); default void forEach(java.util.function.Consumer<? super T> action) {} }
public final class String implements Comparable<String>, CharSequence { public int length() { return 0; } public int compareTo(String other) { return 0; } public static String valueOf(Object value) { return null; } public static String valueOf(int value) { return null; } public String trim() { return null; } public char charAt(int index) { return 0; } }
public abstract class Number { public abstract int intValue(); public abstract long longValue(); }
public final class Integer extends Number implements Comparable<Integer> { public int intValue() { return 0; } public long longValue() { return 0; } public int compareTo(Integer other) { return 0; } public static Integer valueOf(int value) { return null; } public static int parseInt(String text) { return 0; } }
public final class Long extends Number implements Comparable<Long> { public int intValue() { return 0; } public long longValue() { return 0; } public int compareTo(Long other) { return 0; } public static Long valueOf(long value) { return null; } }
public final class Double extends Number implements Comparable<Double> { public int intValue() { return 0; } public long longValue() { return 0; } public int compareTo(Double other) { return 0; } }
public final class Boolean implements Comparable<Boolean> { public int compareTo(Boolean other) { return 0; } }
public final class Character implements Comparable<Character> { public int compareTo(Character other) { return 0; } }
public final class Short extends Number implements Comparable<Short> { public int intValue() { return 0; } public long longValue() { return 0; } public int compareTo(Short other) { return 0; } }
public final class Byte extends Number implements Comparable<Byte> { public int intValue() { return 0; } public long longValue() { return 0; } public int compareTo(Byte other) { return 0; } }
public final class Float extends Number implements Comparable<Float> { public int intValue() { return 0; } public long longValue() { return 0; } public int compareTo(Float other) { return 0; } }
public final class Math { public static int max(int a, int b) { return a; } public static long max(long a, long b) { return a; } public static double max(double a, double b) { return a; } }
public final class System { public static final java.io.PrintStream out = null; }
public class Throwable { public String getMessage() { return null; } }
public class Exception extends Throwable {}`,
  'java.io': 'public class PrintStream { public void println() {} public void println(int value) {} public void println(long value) {} public void println(String value) {} public void println(Object value) {} }',
  'java.util': `public interface Iterator<E> { boolean hasNext(); E next(); }
public interface Collection<E> extends Iterable<E> { int size(); boolean add(E element); boolean contains(Object element); boolean addAll(Collection<? extends E> others); java.util.stream.Stream<E> stream(); Iterator<E> iterator(); }
public interface List<E> extends Collection<E> { E get(int index); boolean add(E element); void add(int index, E element); E set(int index, E element); static <T> List<T> of(T first) { return null; } }
public interface Set<E> extends Collection<E> {}
public abstract class AbstractList<E> implements List<E> {}
public class ArrayList<E> extends AbstractList<E> implements List<E> { public ArrayList() {} public ArrayList(int size) {} public ArrayList(Collection<? extends E> others) {} public boolean add(E element) { return true; } public void add(int index, E element) {} public E get(int index) { return null; } public void ensureCapacity(int size) {} }
public interface Map<K, V> { V get(Object key); V put(K key, V value); Set<K> keySet(); Collection<V> values(); }
public class HashMap<K, V> implements Map<K, V> {}
public final class Optional<T> { public T get() { return null; } public T orElse(T other) { return null; } public <U> Optional<U> map(java.util.function.Function<? super T, ? extends U> mapper) { return null; } public static <T> Optional<T> of(T value) { return null; } }`,
  'java.util.function': `public interface Supplier<T> { T get(); }
public interface Consumer<T> { void accept(T value); }
public interface Function<T, R> { R apply(T value); }
public interface Predicate<T> { boolean test(T value); }
public interface IntSupplier { int getAsInt(); }`,
  'java.util.stream': 'public interface Stream<T> { <R> Stream<R> map(java.util.function.Function<? super T, ? extends R> mapper); Stream<T> filter(java.util.function.Predicate<? super T> test); void forEach(java.util.function.Consumer<? super T> action); java.util.List<T> toList(); long count(); }',
};
const SCOPES = new Set(['block', 'for', 'lambda', 'method', 'try', 'catch', 'case', 'type', 'initializer']);

/** sources: {'demo/Types.java': text}. Returns {world, flow, file(name), at(name, text, from)}. */
function typeWorld(sources, { isVague = false } = {}) {
  const files = [], add = (uri, text, isOwn) => { const file = M.source(text); Object.assign(file, { uri, isOwn }); files.push(file); return file; };
  for (const [name, text] of Object.entries(LIBRARY)) for (const line of text.split('\n')) add(`jdt://${name}/${/(?:class|interface) (\w+)/u.exec(line)[1]}`, `package ${name};\n${line}\n`, false);
  for (const [name, text] of Object.entries(sources)) add(`file:///${name}`, text, true);
  const classes = files.flatMap(file => file.parts.filter(node => node.type === 'type' && node.body).map(node => M.classIn(file, node.name[0]))), byName = new Map(classes.map(own => [own.fullName, own])), simple = new Map(classes.map(own => [own.name, own]));
  let flow;
  const meaning = (own, member) => ({ file: own.file, offset: (member ?? { nameAt: own.node.name }).nameAt[0], own, member, isType: !member });
  const isCall = (file, index) => file.tokens[index + 1]?.value === '(';
  async function pick(list, file, offset) {
    const call = partsAround(file.parts, offset).find(node => ['call', 'creation'].includes(node.type)), isOpen = member => /\.\.\.$/u.test(member.parameters.at(-1)?.type ?? ''), fits = list.filter(item => isOpen(item.member) ? call.args.length >= item.member.parameters.length - 1 : item.member.parameters.length === call.args.length); if (fits.length < 2) return fits[0];
    const types = []; for (const node of call.args) types.push(node.type === 'lambda' ? undefined : await flow.typeOf(file, node));
    for (const isStrict of [true, false]) for (const item of fits) { let isFit = true; if (!isOpen(item.member)) for (const [index, one] of item.member.parameters.entries()) { const target = await flow.declaredType(declared(item.own.file, one.name[0])); if (target.kind !== 'variable' && !await flow.assignable(types[index], target, { isStrict })) isFit = false; } if (isFit) return item; }
    return undefined;
  }
  async function define(file, offset) {
    const index = file.tokens.findIndex(token => token.start === offset), word = file.tokens[index].value, before = file.tokens[index - 1]?.value, own = M.classIn(file, offset);
    const member = classes.filter(item => item.file === file).flatMap(item => item.members.map(one => [item, one])).find(([, one]) => one.nameAt?.[0] === offset); if (member) return meaning(...member);
    if (before === '.' || before === '::') {
      const expression = partsAround(file.parts, offset).find(node => node.type === 'value' || node.type === 'call' || node.type === 'creation'), left = expression && file.parts.find(node => node.parent === expression && node.start === expression.start && node.end <= offset);
      let type, isType = false; const name = left && file.tokens.find(token => token.end === left.end), known = name && left.type === 'value' && await define(file, name.start); if (known?.isType) { type = flow.itself(known.own); isType = true; } else if (left) type = await flow.typeOf(file, left);
      if (type) { const list = await flow.membersOf(type, word, isCall(file, index) || before === '::' ? 'method' : 'field'), found = isCall(file, index) ? await pick(list, file, offset) : list[0]; if (found) return meaning(found.own, found.member); }
      const own = known?.isType ? known.own : undefined, constant = own?.file.parts.find(node => node.type === 'constant' && node.parent === own.node.body && own.file.text.slice(...node.name) === word); if (constant) return { file: own.file, offset: constant.name[0], own, member: undefined, isType: false };
      return simple.has(word) ? meaning(simple.get(word)) : undefined;
    }
    if (isCall(file, index) && before !== 'new') { for (let around = own; around; around = around.node.parent && M.classIn(file, around.node.start - 1)) { const found = await pick(await flow.membersOf(flow.itself(around), word, 'method'), file, offset); if (found) return meaning(found.own, found.member); if (around === M.classIn(file, around.node.start - 1)) break; } return undefined; }
    const scope = start => partsAround(file.parts, start).find(node => SCOPES.has(node.type));
    const names = [...M.localPlaces(file, 0, file.text.length).filter(item => declared(file, item.start)), ...file.parts.flatMap(node => node.type === 'method' ? node.parameters.filter(item => item.name).map(item => ({ name: file.text.slice(...item.name), start: item.name[0], isParameter: node })) : [])];
    const local = names.filter(item => item.name === word && item.start <= offset && !classes.some(one => one.file === file && one.members.some(other => other.kind === 'field' && other.nameAt[0] === item.start))).filter(item => { const node = item.isParameter ?? scope(item.start); return node && node.type !== 'type' && node.start <= offset && offset < node.end; }).sort((a, b) => b.start - a.start)[0];
    if (local) return { file, offset: local.start, own, member: undefined, isType: false };
    // A name with a capital letter is a class here, unless there is a field of that name.
    if (!simple.has(word)) for (const around of partsAround(file.parts, offset).filter(node => node.type === 'type')) { const [found] = await flow.membersOf(flow.itself(M.classIn(file, around.name[0])), word, 'field'); if (found) return meaning(found.own, found.member); }
    if (!simple.has(word)) return undefined; const type = simple.get(word); if (before === 'new' && partsAround(file.parts, offset)[0].type === 'creation') { const found = type.members.filter(item => item.kind === 'constructor'); if (found.length) { const one = await pick(found.map(item => ({ own: type, member: item })), file, offset); if (one) return meaning(one.own, one.member); } }
    return meaning(type);
  }
  async function uses(target, offset) {
    const word = target.tokens.find(token => token.start === offset).value, list = [];
    for (const file of files.filter(item => item.isOwn)) for (const token of file.tokens) if (token.value === word) { const found = await define(file, token.start); if (found && found.file === target && found.offset === offset) list.push({ file, offset: token.start }); }
    return list;
  }
  async function family(file, offset) {
    const own = M.classIn(file, offset), member = own.members.find(item => item.nameAt?.[0] === offset), list = [{ file, offset }]; let isOpen = false; if (member && (member.kind === 'constructor' || member.isStatic)) return { declarations: list, lambdas: [], isOpen };
    const body = partsAround(file.parts, offset).find(node => node.type === 'class-body'); if (body?.parent?.type === 'creation') { for (const twin of await flow.membersOf(await flow.typeOf(file, body.parent), member?.name ?? file.tokens.find(token => token.start === offset).value, 'method')) if (twin.own.file.isOwn) list.push({ file: twin.own.file, offset: twin.member.nameAt[0], isAbove: true }); else isOpen = true; return { declarations: list, lambdas: [], isOpen }; }
    for (const other of classes) { if (other === own) continue; const isAbove = !!await flow.asSuper(flow.itself(own), other.fullName), isBelow = !!await flow.asSuper(flow.itself(other), own.fullName); if (!isAbove && !isBelow) continue; const twin = other.members.find(item => item.kind === 'method' && item.name === member.name && item.parameters.length === member.parameters.length); if (twin) { if (other.file.isOwn) list.push({ file: other.file, offset: twin.nameAt[0], isAbove }); else isOpen = true; } }
    const lambdas = []; if (own.isInterface) for (const one of files.filter(item => item.isOwn)) for (const node of one.parts) if (node.type === 'lambda') { const type = await flow.targetOf(one, node); if (type?.name === own.fullName) lambdas.push({ file: one, offset: node.start }); }
    return { declarations: list, lambdas, isOpen };
  }
  /** The Java engine can't say where a method of a library stands that names a type variable: it answers the beginning of the file. */
  async function vague(file, offset) {
    const found = await define(file, offset); if (!isVague || !found?.member?.parameters?.length || found.file.isOwn) return found; const names = new Set(found.file.parts.flatMap(node => node.type === 'type' || node === found.member.node ? [...found.file.text.slice(node.name[1], node.body?.start ?? node.name[1]).matchAll(/\b[A-Z]\b/gu), ...found.file.text.slice(node.start, node.name[0]).matchAll(/\b[A-Z]\b/gu)].map(String) : []));
    return found.member.parameters?.some(item => item.type.split(/[^\p{L}\p{N}_$]+/u).some(word => names.has(word))) ? { file: found.file, offset: 0, own: M.classIn(found.file, found.file.parts.find(node => node.type === 'type').name[0]), isUnsure: true } : found;
  }
  const world = { define: vague, uses, family, classNamed: async name => byName.get(name), isOwn: file => file.isOwn };
  flow = createTypeFlow(world); const file = name => files.find(item => item.uri === `file:///${name}`);
  return { world, flow, files, file, at: (name, text, from = 0) => { const one = file(name), index = one.text.indexOf(text); if (index < 0) throw Error(`${text} isn't in ${name}`); return { file: one, offset: index + from }; } };
}
module.exports = { typeWorld };
