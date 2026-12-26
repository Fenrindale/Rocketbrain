'use strict';

// The refactorings that make an object or a function of a piece of a class (docs/desktop-03260-object-refactorings.md), from the command
// to the changed lines. The Java engine is played, so every name of the small project stands for one thing only. What the windows look
// like is tested in desktop-refactoring-window.test.js.

const assert = require('node:assert/strict');
const test = require('node:test');
const M = require('../src/java/class-members');
const D = require('../src/java/delegate-refactorings');
const { functionalTypes } = require('../src/java/functional-types');
const { splitType } = require('../src/java/introduce');
const O = require('../src/java/object-refactorings');
const { changedLines, classProject, engineFor, take: taken } = require('./helpers/class-project');

const own = {
  'kit/Cart.java': `package kit;

import java.io.IOException;
import java.util.ArrayList;
import java.util.List;

/** What a customer takes. */
public class Cart {
    static final int MOST = 9;
    private final List<String> lines = new ArrayList<>();
    private int total;
    protected int weight = 2;

    public Cart(String owner) {
        lines.add(owner);
    }

    /** One more. */
    public void put(String line, int price) {
        if (lines.size() >= MOST) return;
        lines.add(line);
        total += price * weight;
    }

    public int sum() {
        return total;
    }

    int same(Cart other) {
        return total + other.total;
    }
}
`,
  'kit/Shelf.java': `package kit;

public class Shelf extends Cart {
    private final String place;

    Shelf(String place) {
        super("shelf " + place);
        this.place = place;
    }

    @Override
    public void put(String line, int price) {
        super.put(line + MOST, price);
        weight++;
    }

    int half() {
        return sum() / 2;
    }
}
`,
  'till/Till.java': `package till;

import kit.Cart;
import kit.Shelf;

class Till {
    void fill(Cart cart, Shelf shelf) {
        cart.put("a", 1);
        shelf.sum();
        Cart kept = new Shelf("b");
    }
}
`
};
const methods = {
  'kit/Tools.java': `package kit;

import java.io.IOException;
import java.util.List;

public class Tools {
    private int weight = 2;

    /**
     * Both together.
     *
     * @param first the one
     * @param second the other
     */
    public int both(int first, int second) {
        return first * second + weight;
    }

    int used() {
        return both(1, 2) + both(both(3, 4), 5);
    }

    void fill(List<String> words, int limit) throws IOException {
        int low = 0, high = 0;
        for (String word : words) {
            low = Math.min(low, word.length());
            high += weight;
        }
        if (low < limit) throw new IOException("small " + high);
    }

    static boolean starts(String text, char letter) {
        return !text.isEmpty() && text.charAt(0) == letter;
    }
}
`,
  'kit/Pair.java': `package kit;

public class Pair {
    private final int left;
    private final int right;

    public Pair(int left, int right) {
        this.left = left;
        this.right = right;
    }

    public int getLeft() {
        return left;
    }
}
`
};
const loop = 'for (String word : words) {\n            low = Math.min(low, word.length());\n            high += weight;\n        }';
const cart = { own, file: 'kit/Cart.java', caret: 'class Cart', from: 7 }, shelf = { own, file: 'kit/Shelf.java', caret: 'class Shelf', from: 7 };
const at = caret => ({ own: methods, file: 'kit/Tools.java', caret, from: 1 }), whole = text => ({ own: methods, file: 'kit/Tools.java', caret: text, select: text });
const set = change => values => ({ ...values, ...change }), take = (labels, change = {}) => taken(labels, change);

async function changeOf(t, kind, place, ...replies) {
  const project = classProject(t, place), after = await project.run(kind, ...replies);
  return { seen: project.seen, after: after ? changedLines(place.own, after).join('\n') : '' };
}

test('a new class takes fields and methods, and methods that are called from elsewhere stay', async t => {
  const { seen, after } = await changeOf(t, 'extractDelegate', cart, take(['put', 'lines', 'total'], { name: 'Lines' }));
  assert.deepEqual(seen.asked, []);
  assert.deepEqual(seen.hints, []);
  assert.equal(after, `kit/Cart.java
-import java.util.ArrayList;
-import java.util.List;
-    private final List<String> lines = new ArrayList<>();
-    private int total;
+    private final Lines lines = new Lines(this);
-        lines.add(owner);
+        lines.lines.add(owner);
-        if (lines.size() >= MOST) return;
-        lines.add(line);
-        total += price * weight;
+        lines.put(line, price);
-        return total;
+        return lines.total;
-        return total + other.total;
+        return lines.total + other.lines.total;
kit/Lines.java
+package kit;
+import java.util.ArrayList;
+import java.util.List;
+public class Lines {
+    private final Cart cart;
+    final List<String> lines = new ArrayList<>();
+    int total;
+    public Lines(Cart cart) {
+        this.cart = cart;
+    }
+    /** One more. */
+    public void put(String line, int price) {
+        if (lines.size() >= Cart.MOST) return;
+        lines.add(line);
+        total += price * cart.weight;
+    }
+}`);
});

test('fields of the new class are read and set through methods', async t => {
  const { seen, after } = await changeOf(t, 'extractDelegate', cart, take(['total'], { name: 'Sum', accessors: true }));
  assert.deepEqual(seen.asked, []);
  assert.deepEqual(seen.hints, []);
  assert.equal(after, `kit/Cart.java
-    private int total;
+    private final Sum sum = new Sum();
-        total += price * weight;
+        sum.setTotal(sum.getTotal() + (price * weight));
-        return total;
+        return sum.getTotal();
-        return total + other.total;
+        return sum.getTotal() + other.sum.getTotal();
kit/Sum.java
+package kit;
+public class Sum {
+    private int total;
+    int getTotal() {
+        return total;
+    }
+    void setTotal(int total) {
+        this.total = total;
+    }
+}`);
});

test('a nested class sees the object around it', async t => {
  const { seen, after } = await changeOf(t, 'extractDelegate', cart, take(['MOST', 'put', 'lines', 'total'], { name: 'Lines', nested: true }));
  assert.deepEqual(seen.asked, []);
  assert.deepEqual(seen.hints, []);
  assert.equal(after, `kit/Cart.java
-    static final int MOST = 9;
-    private final List<String> lines = new ArrayList<>();
-    private int total;
+    private final Lines lines = new Lines();
-        lines.add(owner);
+        lines.lines.add(owner);
-        if (lines.size() >= MOST) return;
-        lines.add(line);
-        total += price * weight;
+        lines.put(line, price);
-        return total;
+        return lines.total;
-        return total + other.total;
+        return lines.total + other.lines.total;
+    class Lines {
+        static final int MOST = 9;
+        private final List<String> lines = new ArrayList<>();
+        private int total;
+        /** One more. */
+        public void put(String line, int price) {
+            if (lines.size() >= MOST) return;
+            lines.add(line);
+            total += price * weight;
+        }
+    }
kit/Shelf.java
-        super.put(line + MOST, price);
+        super.put(line + Cart.Lines.MOST, price);`);
});

test('a field that is used elsewhere is told before', async t => {
  const { seen, after } = await changeOf(t, 'extractDelegate', cart, take(['weight'], { name: 'Heavy', visibility: 'private' }));
  assert.deepEqual(seen.asked, ["'weight' is used in line 14 of Shelf.java, where the new object can't be reached.\n'weight' can't be seen where it is needed."]);
  assert.deepEqual(seen.hints, []);
  assert.equal(after, `kit/Cart.java
-    protected int weight = 2;
+    private final Heavy heavy = new Heavy();
-        total += price * weight;
+        total += price * heavy.weight;
kit/Heavy.java
+package kit;
+public class Heavy {
+    private int weight = 2;
+}`);
});

test('a class keeps an object of its class, and an inner class hands replaced methods back', async t => {
  const { seen, after } = await changeOf(t, 'delegation', shelf, take(['sum']));
  assert.deepEqual(seen.asked, ["An object of 'Shelf' is kept as 'Cart' in line 10 of Till.java."]);
  assert.deepEqual(seen.hints, []);
  assert.equal(after, `kit/Shelf.java
-public class Shelf extends Cart {
+public class Shelf {
+    private final MyCart cart;
-        super("shelf " + place);
+        cart = new MyCart("shelf " + place);
-    @Override
-        super.put(line + MOST, price);
-        weight++;
+        cart.superPut(line + Cart.MOST, price);
+        cart.weight++;
-        return sum() / 2;
+        return cart.sum() / 2;
+    public int sum() {
+        return cart.sum();
+    }
+    private class MyCart extends Cart {
+        MyCart(String owner) {
+            super(owner);
+        }
+        @Override
+        public void put(String line, int price) {
+            Shelf.this.put(line, price);
+        }
+        void superPut(String line, int price) {
+            super.put(line, price);
+        }
+    }`);
});

test('the kept object can be asked for', async t => {
  const { seen, after } = await changeOf(t, 'delegation', shelf, take([], { getter: true, field: 'kept' }));
  assert.deepEqual(seen.asked, ["'sum' comes from 'Cart' and is used through 'Shelf' in line 9 of Till.java."]);
  assert.deepEqual(seen.hints, []);
  assert.equal(after, `kit/Shelf.java
-public class Shelf extends Cart {
+public class Shelf {
+    private final MyCart kept;
-        super("shelf " + place);
+        kept = new MyCart("shelf " + place);
-    @Override
-        super.put(line + MOST, price);
-        weight++;
+        kept.superPut(line + Cart.MOST, price);
+        kept.weight++;
-        return sum() / 2;
+        return kept.sum() / 2;
+    public Cart getKept() {
+        return kept;
+    }
+    private class MyCart extends Cart {
+        MyCart(String owner) {
+            super(owner);
+        }
+        @Override
+        public void put(String line, int price) {
+            Shelf.this.put(line, price);
+        }
+        void superPut(String line, int price) {
+            super.put(line, price);
+        }
+    }
till/Till.java
-        Cart kept = new Shelf("b");
+        Cart kept = new Shelf("b").getKept();`);
});

test('a class without another class above it says so', async t => {
  const { seen, after } = await changeOf(t, 'delegation', cart);
  assert.deepEqual(seen.asked, []);
  assert.deepEqual(seen.hints, ["'Cart' doesn't extend a class."]);
  assert.equal(after, '');
});

test('parameters become a record with their words of the JavaDoc', async t => {
  const { seen, after } = await changeOf(t, 'parameterObject', at('both(int'), set({ name: 'Range' }));
  assert.deepEqual(seen.asked, []);
  assert.deepEqual(seen.hints, []);
  assert.equal(after, `kit/Range.java
+package kit;
+/**
+ * @param first the one
+ * @param second the other
+ */
+public record Range(int first, int second) {
+}
kit/Tools.java
-     *
-     * @param first the one
-     * @param second the other
-    public int both(int first, int second) {
-        return first * second + weight;
+    public int both(Range range) {
+        return range.first() * range.second() + weight;
-        return both(1, 2) + both(both(3, 4), 5);
+        return both(new Range(1, 2)) + both(new Range(both(new Range(3, 4)), 5));`);
});

test('a class that is there takes the values, and gets what it misses', async t => {
  const { seen, after } = await changeOf(t, 'parameterObject', at('both(int'), set({ where: 'existing', existingName: 'kit.Pair' }));
  assert.deepEqual(seen.asked, []);
  assert.deepEqual(seen.hints, []);
  assert.equal(after, `kit/Pair.java
+    public int getRight() {
+        return right;
+    }
kit/Tools.java
-     *
-     * @param first the one
-     * @param second the other
-    public int both(int first, int second) {
-        return first * second + weight;
+    public int both(Pair pair) {
+        return pair.getLeft() * pair.getRight() + weight;
-        return both(1, 2) + both(both(3, 4), 5);
+        return both(new Pair(1, 2)) + both(new Pair(both(new Pair(3, 4)), 5));`);
});

test('code with several results becomes a class that keeps them', async t => {
  const { seen, after } = await changeOf(t, 'methodObject', whole(loop), set({ className: 'Limits' }));
  assert.deepEqual(seen.asked, []);
  assert.deepEqual(seen.hints, []);
  assert.equal(after, `kit/Tools.java
-        for (String word : words) {
-            low = Math.min(low, word.length());
-            high += weight;
-        }
+        Limits limits = new Limits(words, low, high).invoke();
+        low = limits.getLow();
+        high = limits.getHigh();
+    private class Limits {
+        private final List<String> words;
+        private int low;
+        private int high;
+        public Limits(List<String> words, int low, int high) {
+            this.words = words;
+            this.low = low;
+            this.high = high;
+        }
+        public int getLow() {
+            return low;
+        }
+        public int getHigh() {
+            return high;
+        }
+        public Limits invoke() throws IOException {
+            for (String word : words) {
+                low = Math.min(low, word.length());
+                high += weight;
+            }
+            return this;
+        }
+    }`);
});

test('an expression becomes a method of an object without a name', async t => {
  const { seen, after } = await changeOf(t, 'methodObject', { ...whole('first * second'), engine: engineFor('int', ['int first', 'int second']) }, set({ where: 'anonymous', methodName: 'product' }));
  assert.deepEqual(seen.asked, []);
  assert.deepEqual(seen.hints, []);
  assert.equal(after, `kit/Tools.java
-        return first * second + weight;
+        return new Object() {
+            private int product(int first, int second) {
+                return first * second;
+            }
+        }.product(first, second) + weight;`);
});

test('a caret alone chooses no code', async t => {
  const { seen, after } = await changeOf(t, 'methodObject', at('both(int'));
  assert.deepEqual(seen.asked, []);
  assert.deepEqual(seen.hints, ["Select whole statements or an expression first."]);
  assert.equal(after, '');
});

test('an expression becomes a function in a variable', async t => {
  const { seen, after } = await changeOf(t, 'functionalVariable', { ...whole('first * second'), engine: engineFor('int', ['int first', 'int second']) }, values => values, 'IntBinaryOperator');
  assert.deepEqual(seen.asked, []);
  assert.deepEqual(seen.hints, []);
  assert.equal(after, `kit/Tools.java
+import java.util.function.IntBinaryOperator;
-        return first * second + weight;
+        IntBinaryOperator intBinaryOperator = (first1, second1) -> first1 * second1;
+        return intBinaryOperator.applyAsInt(first, second) + weight;`);
});

test('a letter that comes as an object is compared as a letter', async t => {
  const { seen, after } = await changeOf(t, 'functionalVariable', { ...whole('text.charAt(0) == letter'), engine: engineFor('boolean', ['String text', 'char letter']) }, values => values, 'BiPredicate');
  assert.deepEqual(seen.asked, []);
  assert.deepEqual(seen.hints, []);
  assert.equal(after, `kit/Tools.java
+import java.util.function.BiPredicate;
-        return !text.isEmpty() && text.charAt(0) == letter;
+        BiPredicate<String, Character> stringCharacterBiPredicate = (text1, letter1) -> text1.charAt(0) == (char) letter1;
+        return !text.isEmpty() && stringCharacterBiPredicate.test(text, letter);`);
});

test('no interface of the JDK takes three numbers', async t => {
  const { seen, after } = await changeOf(t, 'functionalVariable', { ...whole('first * second + weight'), engine: engineFor('int', ['int first', 'int second']) }, set({ fields: true }));
  assert.deepEqual(seen.asked, []);
  assert.deepEqual(seen.hints, ["No functional interface of the JDK fits (int, int, int) -> int."]);
  assert.equal(after, '');
});

test('every caller hands over the function', async t => {
  const { seen, after } = await changeOf(t, 'functionalParameter', { ...whole('first * second'), engine: engineFor('int', ['int first', 'int second'], 'both') }, 'IntBinaryOperator');
  assert.deepEqual(seen.asked, []);
  assert.deepEqual(seen.hints, []);
  assert.equal(after, `kit/Tools.java
-    public int both(int first, int second) {
-        return first * second + weight;
+    public int both(int first, int second, java.util.function.IntBinaryOperator intBinaryOperator) {
+        return intBinaryOperator.applyAsInt(first, second) + weight;
-        return both(1, 2) + both(both(3, 4), 5);
+        return both(1, 2, (first, second) -> first * second) + both(both(3, 4, (first, second) -> first * second), 5, (first, second) -> first * second);`);
});

test('the rows of the project tree start with the class of the file', async t => {
  const now = classProject(t, { file: 'shop/Crate.java', caret: 'void fill', from: 6 });
  await now.execute('rocketbrain.project.refactor.extractDelegate', [now.row('shop/Crate.java')], () => undefined); assert.equal(now.seen.windows.at(-1).title, 'Extract Delegate');
  await now.execute('rocketbrain.project.refactor.replaceInheritanceWithDelegation', [now.row('shop/Sack.java')], () => undefined); assert.match(now.seen.windows.at(-1).title, /^Replace Inheritance/u); assert.deepEqual(now.seen.hints, []);
});

test('an error message that stays open does not hold up the next refactoring', { timeout: 5000 }, async t => {
  const now = classProject(t, { file: 'shop/Crate.java', caret: 'class Crate', from: 6 }), messages = [], { openTextDocument } = now.vscode.workspace;
  now.vscode.window.showErrorMessage = message => { messages.push(message); return new Promise(() => {}); };
  now.vscode.workspace.openTextDocument = async () => { throw Error('gone'); }; await now.execute('rocketbrain.project.refactor.extractDelegate', [now.row('shop/Crate.java')]); assert.deepEqual(messages, ['Refactoring: gone']);
  now.vscode.workspace.openTextDocument = openTextDocument; await now.run('extractDelegate', () => undefined); assert.equal(now.seen.windows.length, 1);
});

test('the engine is asked to read the newest text before it begins', async t => {
  const { seen } = await changeOf(t, 'functionalParameter', { ...whole('first * second'), engine: engineFor('int', ['int first', 'int second'], 'both') }, 'IntBinaryOperator');
  assert.equal(seen.requests[seen.requests.findIndex(name => name.startsWith('java/')) - 1], 'textDocument/definition');
});

test('the windows begin as the originals do', async t => {
  const first = async (kind, place, ...before) => { let seen; await classProject(t, place).run(kind, ...before, async (values, request, check) => { seen = { values, title: request.title, width: request.width, state: await check(values) }; return undefined; }); return seen; };
  const { members, ...delegate } = (await first('extractDelegate', cart)).values; assert.deepEqual(members, { on: [], second: [] });
  assert.deepEqual(delegate, { name: '', nested: false, package: 'kit', folder: delegate.folder, visibility: 'escalate', accessors: false });
  const away = await first('delegation', shelf); assert.equal(away.width, 446); assert.deepEqual({ ...away.values, members: undefined }, { base: 'kit.Cart', field: 'cart', inner: 'MyCart', members: undefined, getter: false }); assert.equal(away.state.error, undefined);
  const object = await first('parameterObject', at('both(int')); assert.equal(object.width, 440); assert.equal(object.values.where, 'new'); assert.equal(object.state.block, true);
  const method = await first('methodObject', whole(loop)); assert.equal(method.width, 540); assert.equal(method.values.where, 'inner'); assert.equal(method.values.visibility, 'private');
});

test('functional interfaces of the JDK for a head', () => {
  const names = (...head) => functionalTypes(...head).map(item => item.type);
  assert.deepEqual(names(['int'], 'int'), ['Function<Integer, Integer>', 'IntFunction<Integer>', 'IntUnaryOperator', 'ToIntFunction<Integer>']);
  assert.deepEqual(names([], 'void'), ['Runnable']); assert.deepEqual(names([], 'boolean'), ['BooleanSupplier', 'Supplier<Boolean>']);
  assert.deepEqual(names(['String'], 'void'), ['Consumer<String>']); assert.deepEqual(names(['int', 'int', 'int'], 'int'), []);
});

test('variables that are declared together are all known', () => {
  const text = 'class A {\n    void a() {\n        int low = 0, high = low + 1, many[] = { 1, 2 };\n        List<Map<String, Integer>> all = null, none;\n        show(high);\n    }\n}\n', file = M.source(text);
  for (const [name, type] of [['low', 'int'], ['high', 'int'], ['all', 'List<Map<String, Integer>>'], ['none', 'List<Map<String, Integer>>']]) assert.equal(O.typeOfVariable(file, text.search(new RegExp(`\\b${name}\\b`, 'u'))), type, name);
  assert.deepEqual(splitType('<T extends Comparable<T>> List<T>'), { generics: '<T extends Comparable<T>>', type: 'List<T>' }); assert.deepEqual(splitType('int'), { generics: '', type: 'int' });
});

test('a type of the class above is written with the words of the class below', () => {
  const box = 'package a;\n\npublic class Box<T> {\n    protected T value;\n    void set(T next) { value = next; }\n}\n', text = 'package a;\n\nclass Word extends Box<String> {\n    int size() { return value.length(); }\n}\n', file = M.source(text), base = M.classNamed(box, 'Box', M.source(box)), word = Object.assign(M.classNamed(text, 'Word', file), { uri: 'a/Word.java' });
  const made = D.replaceInheritance(word, { chain: [{ own: base, siblings: new Set() }], inherited: new Set([text.indexOf('value')]), members: [{ own: base, siblings: new Set(), member: base.members[1] }], field: 'box', options: { insertSpaces: true, tabSize: 4 } });
  assert.equal(M.changed(text, made.files[0].edits), 'package a;\n\nclass Word {\n    private final Box<String> box = new Box<>();\n\n    int size() { return box.value.length(); }\n\n    void set(String next) {\n        box.set(next);\n    }\n}\n'); assert.deepEqual(made.conflicts, []);
});
