'use strict';

// Lines, blank lines, braces and blanks of the Java layout (runtime/java-layout: Blocks, Frame, Spaces, Braces). What is expected was seen in IntelliJ IDEA 2026.3; the code is
// Rocketbrain's own.

const { layoutCases } = require('./helpers/java-layout-cases');

layoutCases('declarations stand on lines of their own', [
  { name: 'a class on one line', code: 'class Shop{int open=1;String name;Shop(){this.open=2;}void sell(int count){if(count>0)open=count;else{close();}}}', to: `
class Shop {
    int open = 1;
    String name;

    Shop() {
        this.open = 2;
    }

    void sell(int count) {
        if (count > 0) open = count;
        else {
            close();
        }
    }
}` },
  { name: 'every blank is a line break', code: `class
Shop{
int
open=1;
String
name;
Shop(
){
this.open=2;
}
void
sell(
int
count){
if(
count>0)open=count;
else{
close(
);
}
}
}
`, to: `
class
Shop {
    int
            open = 1;
    String
            name;

    Shop(
    ) {
        this.open = 2;
    }

    void
    sell(
            int
                    count) {
        if (
                count > 0) open = count;
        else {
            close(
            );
        }
    }
}
` },
  { name: 'package, imports and classes', code: 'package shop;import java.util.List;import java.util.Map;class One{}class Two{}', to: `
package shop;

import java.util.List;
import java.util.Map;

class One {
}

class Two {
}` },
  { name: 'blank lines of the text, at most two', code: `class Shop {




    int open;




    int closed;




}
`, to: `
class Shop {


    int open;


    int closed;


}
` },
  { name: 'fields with and without annotations', code: 'class Shop {@Deprecated int old; @Deprecated @SuppressWarnings("x") private int older;int plain;}', to: `
class Shop {
    @Deprecated
    int old;
    @Deprecated
    @SuppressWarnings("x")
    private int older;
    int plain;
}` },
  { name: 'an interface', code: 'interface Goods{int COUNT=1;void sell();default int left(){return COUNT;}static void all(){}}', to: `
interface Goods {
    int COUNT = 1;

    void sell();

    default int left() {
        return COUNT;
    }

    static void all() {
    }
}` },
  { name: 'an enum with bodies', code: 'enum Size{SMALL(1),LARGE(2){int cm(){return 9;}};private final int cm;Size(int cm){this.cm=cm;}int cm(){return cm;}}', to: `
enum Size {
    SMALL(1), LARGE(2) {
        int cm() {
            return 9;
        }
    };
    private final int cm;

    Size(int cm) {
        this.cm = cm;
    }

    int cm() {
        return cm;
    }
}` },
  { name: 'an enum of one line stays on it', code: `enum Size { SMALL, MIDDLE, LARGE }
enum Kind { FOOD, DRINK; }
`, to: `
enum Size {SMALL, MIDDLE, LARGE}

enum Kind {FOOD, DRINK;}
` },
  { name: 'records', code: 'record Item(String name,int price){Item{if(price<0)throw new IllegalArgumentException();}static Item free(String name){return new Item(name,0);}}record Empty(){}', to: `
record Item(String name, int price) {
    Item {
        if (price < 0) throw new IllegalArgumentException();
    }

    static Item free(String name) {
        return new Item(name, 0);
    }
}

record Empty() {
}` },
  { name: 'sealed types', code: 'sealed interface Shape permits Circle,Square{}record Circle(double r)implements Shape{}non-sealed class Square implements Shape{}', to: `
sealed interface Shape permits Circle, Square {
}

record Circle(double r) implements Shape {
}

non-sealed class Square implements Shape {
}` },
  { name: 'annotation types', code: '@interface Price{int value()default 1;String[]names()default{};}', to: `
@interface Price {
    int value() default 1;

    String[] names() default {};
}` },
  { name: 'a module', code: 'open module shop.main{requires java.base;requires transitive java.sql;exports shop.api to a.b,c.d;provides shop.api.Goods with shop.Food,shop.Drink;uses shop.api.Goods;}', to: `
open module shop.main {
    requires java.base;
    requires transitive java.sql;
    exports shop.api to a.b, c.d;
    provides shop.api.Goods with shop.Food, shop.Drink;
    uses shop.api.Goods;
}` },
  { name: 'a file without a class', code: 'int count=0;void main(){IO.println(count++);}', to: `
int count = 0;

void main() {
    IO.println(count++);
}` },
  { name: 'initializers', code: 'class Shop{static int a;static{a=1;}{a=2;}int b;}', to: `
class Shop {
    static int a;

    static {
        a = 1;
    }

    {
        a = 2;
    }

    int b;
}` },
  { name: 'generic methods and arrays', code: 'class Shop{<T extends Comparable<T>&Runnable>T most(List<?super T>all,T...more){return all.<T>toArray(new T[ 0 ])[0];}int[]a[]={{1},{2,3}};}', to: `
class Shop {
    <T extends Comparable<T> & Runnable> T most(List<? super T> all, T... more) {
        return all.<T>toArray(new T[0])[0];
    }

    int[] a[] = {{1}, {2, 3}};
}` },
]);

layoutCases('statements', [
  { name: 'every kind of loop', code: 'class A{void a(){for(int i=0;i<3;i++)b();for(var x:all){c(x);}while(d())e();do{f();}while(g());do h();while(i());}}', to: `
class A {
    void a() {
        for (int i = 0; i < 3; i++) b();
        for (var x : all) {
            c(x);
        }
        while (d()) e();
        do {
            f();
        } while (g());
        do h(); while (i());
    }
}` },
  { name: 'if and else', code: 'class A{void a(){if(b)c();else if(d)e();else f();if(g){h();}else{i();}}}', to: `
class A {
    void a() {
        if (b) c();
        else if (d) e();
        else f();
        if (g) {
            h();
        } else {
            i();
        }
    }
}` },
  { name: 'a body on a line of its own', code: `class A{void a(){
if(b)
c();
else
d();
for(;;)
e();
while(f)
g();
}}`, to: `
class A {
    void a() {
        if (b)
            c();
        else
            d();
        for (; ; )
            e();
        while (f)
            g();
    }
}` },
  { name: 'try in all its forms', code: 'class A{void a()throws Exception{try{b();}catch(IllegalStateException|IllegalArgumentException e){c();}finally{d();}try(var in=e();var out=f()){g();}}}', to: `
class A {
    void a() throws Exception {
        try {
            b();
        } catch (IllegalStateException | IllegalArgumentException e) {
            c();
        } finally {
            d();
        }
        try (var in = e(); var out = f()) {
            g();
        }
    }
}` },
  { name: 'a switch with labels', code: 'class A{void a(){switch(b){case 1:case 2:c();break;case 3:{d();}default:e();}}}', to: `
class A {
    void a() {
        switch (b) {
            case 1:
            case 2:
                c();
                break;
            case 3: {
                d();
            }
            default:
                e();
        }
    }
}` },
  { name: 'a switch with arrows', code: 'class A{int a(Object b){return switch(b){case Integer i when i>3->i;case Item(var name,int price)->price;case null,default->{yield 1;}};}}', to: `
class A {
    int a(Object b) {
        return switch (b) {
            case Integer i when i > 3 -> i;
            case Item(var name, int price) -> price;
            case null, default -> {
                yield 1;
            }
        };
    }
}` },
  { name: 'lambdas', code: 'class A{Runnable a=()->{b();};Function<String,Integer>c=s->s.length();Object d=run((x,y)->{return x+y;},z);}', to: `
class A {
    Runnable a = () -> {
        b();
    };
    Function<String, Integer> c = s -> s.length();
    Object d = run((x, y) -> {
        return x + y;
    }, z);
}` },
  { name: 'anonymous classes', code: 'class A{Object a=new Object(){int b;void c(){}};void d(){run(new Runnable(){public void run(){e();}});}}', to: `
class A {
    Object a = new Object() {
        int b;

        void c() {
        }
    };

    void d() {
        run(new Runnable() {
            public void run() {
                e();
            }
        });
    }
}` },
  { name: 'labels, assert, synchronized, throw', code: 'class A{void a(){outer:for(;;){break outer;}assert b:"c";synchronized(this){d();}throw new Error();}}', to: `
class A {
    void a() {
        outer:
        for (; ; ) {
            break outer;
        }
        assert b : "c";
        synchronized (this) {
            d();
        }
        throw new Error();
    }
}` },
  { name: 'a text block keeps its text', code: `class A{String a="""
  one
    two
  """;}`, to: `
class A {
    String a = """
            one
              two
            """;
}` },
  { name: 'unnamed variables and patterns', code: 'class A{void a(Object o){for(var _:all)count++;if(o instanceof Item(String name,_))b(name);try{c();}catch(Error _){}}}', to: `
class A {
    void a(Object o) {
        for (var _ : all) count++;
        if (o instanceof Item(String name, _)) b(name);
        try {
            c();
        } catch (Error _) {
        }
    }
}` },
  { name: 'empty statements and blocks', code: 'class A{void a(){;{}{b();}if(c);while(d);}void e(){}}', to: `
class A {
    void a() {
        ;
        {
        }
        {
            b();
        }
        if (c) ;
        while (d) ;
    }

    void e() {
    }
}` },
]);

layoutCases('braces', [
  { name: 'next line', style: { BRACE_STYLE: 2, CLASS_BRACE_STYLE: 2, METHOD_BRACE_STYLE: 2 }, code: 'class Shop{int open=1;String name;Shop(){this.open=2;}void sell(int count){if(count>0)open=count;else{close();}}}', to: `
class Shop
{
    int open = 1;
    String name;

    Shop()
    {
        this.open = 2;
    }

    void sell(int count)
    {
        if (count > 0) open = count;
        else
        {
            close();
        }
    }
}` },
  { name: 'next line shifted', style: { BRACE_STYLE: 3, CLASS_BRACE_STYLE: 3, METHOD_BRACE_STYLE: 3 }, code: 'class Shop{int open=1;String name;Shop(){this.open=2;}void sell(int count){if(count>0)open=count;else{close();}}}', to: `
class Shop
    {
    int open = 1;
    String name;

    Shop()
        {
        this.open = 2;
        }

    void sell(int count)
        {
        if (count > 0) open = count;
        else
            {
            close();
            }
        }
    }` },
  { name: 'next line, each shifted', style: { BRACE_STYLE: 4, CLASS_BRACE_STYLE: 4, METHOD_BRACE_STYLE: 4 }, code: 'class Shop{int open=1;String name;Shop(){this.open=2;}void sell(int count){if(count>0)open=count;else{close();}}}', to: `
class Shop
    {
        int open = 1;
        String name;

        Shop()
            {
                this.open = 2;
            }

        void sell(int count)
            {
                if (count > 0) open = count;
                else
                    {
                        close();
                    }
            }
    }` },
  { name: 'next line if the head is broken', style: { METHOD_BRACE_STYLE: 5 }, code: `class A{void a(int b,
int c){d();}void e(int f){g();}}`, to: `
class A {
    void a(int b,
           int c)
    {
        d();
    }

    void e(int f) {
        g();
    }
}` },
  { name: 'a lambda with its brace on the next line', style: { LAMBDA_BRACE_STYLE: 2 }, code: 'class A{Runnable a=()->{b();};}', to: `
class A {
    Runnable a = () ->
    {
        b();
    };
}` },
  { name: 'else, catch, finally and while on lines of their own', style: { ELSE_ON_NEW_LINE: true, CATCH_ON_NEW_LINE: true, FINALLY_ON_NEW_LINE: true, WHILE_ON_NEW_LINE: true }, code: 'class A{void a(){if(b){c();}else{d();}try{e();}catch(Error f){g();}finally{h();}do{i();}while(j);}}', to: `
class A {
    void a() {
        if (b) {
            c();
        }
        else {
            d();
        }
        try {
            e();
        }
        catch (Error f) {
            g();
        }
        finally {
            h();
        }
        do {
            i();
        }
        while (j);
    }
}` },
  { name: 'braces are put around every statement', style: { IF_BRACE_FORCE: 3, FOR_BRACE_FORCE: 3, WHILE_BRACE_FORCE: 3, DOWHILE_BRACE_FORCE: 3 }, code: 'class A{void a(){if(b)c();else d();for(;;)e();while(f)g();do h();while(i);for(var x:y)if(z)z();}}', to: `
class A {
    void a() {
        if (b) {
            c();
        } else {
            d();
        }
        for (; ; ) {
            e();
        }
        while (f) {
            g();
        }
        do {
            h();
        } while (i);
        for (var x : y) {
            if (z) {
                z();
            }
        }
    }
}` },
  { name: 'braces only around what has more lines', style: { IF_BRACE_FORCE: 1, WHILE_BRACE_FORCE: 1 }, code: `class A{void a(){if(b)c();if(d)
e();while(f)g();while(h)
i();}}`, to: `
class A {
    void a() {
        if (b) c();
        if (d) {
            e();
        }
        while (f) g();
        while (h) {
            i();
        }
    }
}` },
  { name: 'else if gets braces without its special treatment', style: { IF_BRACE_FORCE: 3, SPECIAL_ELSE_IF_TREATMENT: false }, code: 'class A{void a(){if(b)c();else if(d)e();else f();}}', to: `
class A {
    void a() {
        if (b) {
            c();
        } else {
            if (d) {
                e();
            } else {
                f();
            }
        }
    }
}` },
  { name: 'simple things stay on one line', style: { KEEP_SIMPLE_BLOCKS_IN_ONE_LINE: true, KEEP_SIMPLE_METHODS_IN_ONE_LINE: true, KEEP_SIMPLE_LAMBDAS_IN_ONE_LINE: true, KEEP_SIMPLE_CLASSES_IN_ONE_LINE: true }, code: `class A{void a(){if(b){c();}run(()->{d();});}int e(){return 1;}class F{int g;}
void h()
{i();j();}}`, to: `
class A {
    void a() {
        if (b) {c();}
        run(() -> {d();});
    }

    int e() {return 1;}

    class F {
        int g;
    }

    void h() {
        i();
        j();
    }
}` },
  { name: 'blanks inside of the braces that stay on one line', style: { KEEP_SIMPLE_METHODS_IN_ONE_LINE: true, KEEP_SIMPLE_CLASSES_IN_ONE_LINE: true, SPACE_WITHIN_BRACES: true }, code: 'class A{int e(){return 1;}void f(){}class G{int h;}}', to: `
class A {
    int e() { return 1; }

    void f() { }

    class G {
        int h;
    }
}` },
]);

layoutCases('blank lines', [
  { name: 'more around classes, methods and fields', style: { BLANK_LINES_AROUND_FIELD: 1, BLANK_LINES_AROUND_METHOD: 2, BLANK_LINES_AROUND_CLASS: 3 }, code: 'class A{int a;int b;void c(){}void d(){}class E{}}class F{}', to: `
class A {
    int a;

    int b;


    void c() {
    }


    void d() {
    }


    class E {
    }
}



class F {
}` },
  { name: 'none around methods', style: { BLANK_LINES_AROUND_METHOD: 0, BLANK_LINES_AROUND_INITIALIZER: 0 }, code: 'class A{void a(){}void b(){}static{}{}}', to: `
class A {
    void a() {
    }
    void b() {
    }
    static {
    }
    {
    }
}` },
  { name: 'none are kept', style: { KEEP_BLANK_LINES_IN_DECLARATIONS: 0, KEEP_BLANK_LINES_IN_CODE: 0, KEEP_BLANK_LINES_BEFORE_RBRACE: 0 }, code: `class A{

int a;


int b;

void c(){

d();


e();

}

}`, to: `
class A {
    int a;
    int b;

    void c() {
        d();
        e();
    }
}` },
  { name: 'behind the head and before the end of a class', style: { BLANK_LINES_AFTER_CLASS_HEADER: 1, BLANK_LINES_BEFORE_CLASS_END: 2, BLANK_LINES_AFTER_ANONYMOUS_CLASS_HEADER: 1, BLANK_LINES_BEFORE_METHOD_BODY: 1 }, code: 'class A{int a;void b(){c();}Object d=new Object(){int e;};}', to: `
class A {

    int a;

    void b() {

        c();
    }

    Object d = new Object() {

        int e;
    };


}` },
  { name: 'around package and imports', style: { BLANK_LINES_BEFORE_PACKAGE: 1, BLANK_LINES_AFTER_PACKAGE: 2, BLANK_LINES_BEFORE_IMPORTS: 3, BLANK_LINES_AFTER_IMPORTS: 2 }, code: 'package a;import b.C;class D{}', to: `
package a;


import b.C;


class D {
}` },
  { name: 'in interfaces and records', style: { BLANK_LINES_AROUND_FIELD_IN_INTERFACE: 1, BLANK_LINES_AROUND_METHOD_IN_INTERFACE: 0, BLANK_LINES_BETWEEN_RECORD_COMPONENTS: 1 }, code: 'interface A{int a=1;int b=2;void c();void d();}record E(int f,int g){}', to: `
interface A {
    int a = 1;

    int b = 2;
    void c();
    void d();
}

record E(int f,

         int g) {
}` },
  { name: 'between annotated fields', style: { BLANK_LINES_AROUND_FIELD_WITH_ANNOTATIONS: 1 }, code: 'class A{@X int a;@X int b;int c;int d;}', to: `
class A {
    @X
    int a;

    @X
    int b;
    int c;
    int d;
}` },
]);

layoutCases('indents', [
  { name: 'two and four', style: { INDENT_SIZE: 2, CONTINUATION_INDENT_SIZE: 4 }, code: `class A{void a(){switch(b){case 1:c(d,
e);}}}`, to: `
class A {
  void a() {
    switch (b) {
      case 1:
        c(d,
            e);
    }
  }
}` },
  { name: 'tabs', style: { USE_TAB_CHARACTER: true }, code: `class A{void a(){b(c,
d);}void e(int f,
int g){}}`, to: `
class A {
	void a() {
		b(c,
				d);
	}

	void e(int f,
		   int g) {
	}
}` },
  { name: 'tabs only for the depth', style: { USE_TAB_CHARACTER: true, SMART_TABS: true }, code: `class A{void a(){b(c,
d);}void e(int f,
int g){}}`, to: `
class A {
	void a() {
		b(c,
				d);
	}

	void e(int f,
	       int g) {
	}
}` },
  { name: 'cases as deep as switch, members as deep as the class', style: { INDENT_CASE_FROM_SWITCH: false, DO_NOT_INDENT_TOP_LEVEL_CLASS_MEMBERS: true }, code: 'class A{void a(){switch(b){case 1:c();}}class B{int d;}}', to: `
class A {
void a() {
    switch (b) {
    case 1:
        c();
    }
}

class B {
    int d;
}
}` },
  { name: 'labels at the front', style: { LABEL_INDENT_SIZE: 1, LABEL_INDENT_ABSOLUTE: true }, code: 'class A{void a(){for(;;){inner:while(b){c();}}}}', to: `
class A {
    void a() {
        for (; ; ) {
 inner:
            while (b) {
                c();
            }
        }
    }
}` },
  { name: 'counted from the begin of an expression', style: { USE_RELATIVE_INDENTS: true }, code: `class A{int a=b+
c;void d(){return e.f()
.g();}}`, to: `
class A {
    int a = b +
                    c;

    void d() {
        return e.f()
                       .g();
    }
}` },
  { name: 'on empty lines too', style: { KEEP_INDENTS_ON_EMPTY_LINES: true }, code: `class A{int a;

void b(){c();

d();}}`, to: `
class A {
    int a;
    
    void b() {
        c();
        
        d();
    }
}` },
]);

layoutCases('blanks', [
  { name: 'the usual ones, whatever was there', code: 'class A{int a=1+2 *3-( - 4 );boolean b=!c&&d||e==f;int g = h [ 1 ] ;String i=( String )j;Object k=A :: new;int l=m?n:o;}', to: `
class A {
    int a = 1 + 2 * 3 - (-4);
    boolean b = !c && d || e == f;
    int g = h[1];
    String i = (String) j;
    Object k = A::new;
    int l = m ? n : o;
}` },
  { name: 'none around operators', style: { SPACE_AROUND_ADDITIVE_OPERATORS: false, SPACE_AROUND_MULTIPLICATIVE_OPERATORS: false, SPACE_AROUND_LOGICAL_OPERATORS: false, SPACE_AROUND_BITWISE_OPERATORS: false, SPACE_AROUND_SHIFT_OPERATORS: false, SPACE_AROUND_EQUALITY_OPERATORS: false, SPACE_AROUND_RELATIONAL_OPERATORS: false, SPACE_AROUND_ASSIGNMENT_OPERATORS: false }, code: 'class A{int a=1+2*3%4;boolean b=c&&d|e;int f=g<<1;boolean h=i==j&&k<l;void m(){n+=1;n=-n;}}', to: `
class A {
    int a=1+2*3%4;
    boolean b=c&&d|e;
    int f=g<<1;
    boolean h=i==j&&k<l;

    void m() {
        n+=1;
        n=-n;
    }
}` },
  { name: 'around signs before a value, arrows and double colons', style: { SPACE_AROUND_UNARY_OPERATOR: true, SPACE_AROUND_LAMBDA_ARROW: false, SPACE_AROUND_METHOD_REF_DBL_COLON: true }, code: 'class A{int a=-b;boolean c=!d;Runnable e=()->f();Object g=H::new;void i(){j++;}}', to: `
class A {
    int a = - b;
    boolean c = ! d;
    Runnable e = ()->f();
    Object g = H :: new;

    void i() {
        j++;
    }
}` },
  { name: 'inside of parentheses and brackets', style: { SPACE_WITHIN_METHOD_PARENTHESES: true, SPACE_WITHIN_IF_PARENTHESES: true, SPACE_WITHIN_METHOD_CALL_PARENTHESES: true, SPACE_WITHIN_FOR_PARENTHESES: true, SPACE_WITHIN_WHILE_PARENTHESES: true, SPACE_WITHIN_SWITCH_PARENTHESES: true, SPACE_WITHIN_TRY_PARENTHESES: true, SPACE_WITHIN_CATCH_PARENTHESES: true, SPACE_WITHIN_SYNCHRONIZED_PARENTHESES: true, SPACE_WITHIN_PARENTHESES: true, SPACE_WITHIN_CAST_PARENTHESES: true, SPACE_WITHIN_BRACKETS: true, SPACE_WITHIN_EMPTY_METHOD_PARENTHESES: true, SPACE_WITHIN_EMPTY_METHOD_CALL_PARENTHESES: true }, code: 'class A{void a(int b){if(c)d(e);for(;;)f();while(g)h();switch(i){}try(var j=k()){}catch(Error l){}synchronized(m){}int n=(1+2)*(int)3;o[1]=p();}void q(){}}', to: `
class A {
    void a( int b ) {
        if ( c ) d( e );
        for ( ; ; ) f( );
        while ( g ) h( );
        switch ( i ) {
        }
        try ( var j = k( ) ) {
        } catch ( Error l ) {
        }
        synchronized ( m ) {
        }
        int n = ( 1 + 2 ) * ( int ) 3;
        o[ 1 ] = p( );
    }

    void q( ) {
    }
}` },
  { name: 'before parentheses', style: { SPACE_BEFORE_METHOD_PARENTHESES: true, SPACE_BEFORE_METHOD_CALL_PARENTHESES: true, SPACE_BEFORE_IF_PARENTHESES: false, SPACE_BEFORE_FOR_PARENTHESES: false, SPACE_BEFORE_WHILE_PARENTHESES: false, SPACE_BEFORE_SWITCH_PARENTHESES: false, SPACE_BEFORE_TRY_PARENTHESES: false, SPACE_BEFORE_CATCH_PARENTHESES: false, SPACE_BEFORE_SYNCHRONIZED_PARENTHESES: false }, code: 'class A{void a(int b){if(c)d(e);for(;;)f();while(g)h();switch(i){}try(var j=k()){}catch(Error l){}synchronized(m){}}}', to: `
class A {
    void a (int b) {
        if(c) d (e);
        for(; ; ) f ();
        while(g) h ();
        switch(i) {
        }
        try(var j = k ()) {
        } catch(Error l) {
        }
        synchronized(m) {
        }
    }
}` },
  { name: 'before braces and keywords', style: { SPACE_BEFORE_CLASS_LBRACE: false, SPACE_BEFORE_METHOD_LBRACE: false, SPACE_BEFORE_IF_LBRACE: false, SPACE_BEFORE_ELSE_LBRACE: false, SPACE_BEFORE_DO_LBRACE: false, SPACE_BEFORE_TRY_LBRACE: false, SPACE_BEFORE_CATCH_LBRACE: false, SPACE_BEFORE_FINALLY_LBRACE: false, SPACE_BEFORE_FOR_LBRACE: false, SPACE_BEFORE_WHILE_LBRACE: false, SPACE_BEFORE_SWITCH_LBRACE: false, SPACE_BEFORE_SYNCHRONIZED_LBRACE: false, SPACE_BEFORE_ELSE_KEYWORD: false, SPACE_BEFORE_WHILE_KEYWORD: false, SPACE_BEFORE_CATCH_KEYWORD: false, SPACE_BEFORE_FINALLY_KEYWORD: false }, code: 'class A{void a(){if(b){}else{}do{}while(c);try{}catch(Error d){}finally{}for(;;){}while(e){}switch(f){}synchronized(g){}}}', to: `
class A{
    void a(){
        if (b){
        }else{
        }
        do{
        }while (c);
        try{
        }catch (Error d){
        }finally{
        }
        for (; ; ){
        }
        while (e){
        }
        switch (f){
        }
        synchronized (g){
        }
    }
}` },
  { name: 'commas, semicolons, colons and casts', style: { SPACE_BEFORE_COMMA: true, SPACE_AFTER_COMMA: false, SPACE_AFTER_COMMA_IN_TYPE_ARGUMENTS: false, SPACE_BEFORE_SEMICOLON: true, SPACE_AFTER_SEMICOLON: false, SPACE_BEFORE_QUEST: false, SPACE_AFTER_QUEST: false, SPACE_BEFORE_COLON: false, SPACE_AFTER_COLON: false, SPACE_BEFORE_COLON_IN_FOREACH: false, SPACE_AFTER_TYPE_CAST: false }, code: 'class A{int a=b?c:d;void e(int f,int g){for(int i=0,j=1;i<2;i++)h(f,g);for(var k:l){}Object m=(Object)n;}Map<String,Integer>o;}', to: `
class A {
    int a = b?c:d;

    void e(int f ,int g) {
        for (int i = 0, j = 1 ;i < 2 ;i++) h(f ,g);
        for (var k: l) {
        }
        Object m = (Object)n;
    }

    Map<String,Integer> o;
}` },
  { name: 'array initializers', style: { SPACE_WITHIN_ARRAY_INITIALIZER_BRACES: true, SPACE_WITHIN_EMPTY_ARRAY_INITIALIZER_BRACES: true, SPACE_BEFORE_ARRAY_INITIALIZER_LBRACE: true, SPACE_BEFORE_ANNOTATION_ARRAY_INITIALIZER_LBRACE: true }, code: 'class A{int[]a={1,2};int[]b={};int[]c=new int[]{3};@X({1,2})int d;}', to: `
class A {
    int[] a = { 1, 2 };
    int[] b = { };
    int[] c = new int[] { 3 };
    @X( { 1, 2 })
    int d;
}` },
  { name: 'annotations, records and patterns', style: { SPACE_BEFORE_ANOTATION_PARAMETER_LIST: true, SPACE_WITHIN_ANNOTATION_PARENTHESES: true, SPACE_AROUND_ANNOTATION_EQ: false, SPACE_WITHIN_RECORD_HEADER: true, SPACE_BEFORE_DECONSTRUCTION_LIST: true, SPACE_WITHIN_DECONSTRUCTION_LIST: true }, code: '@X(a=1)record A(int b){boolean c(Object d){return d instanceof A(int e);}}', to: `
@X ( a=1 )
record A( int b ) {
    boolean c(Object d) {
        return d instanceof A ( int e );
    }
}` },
  { name: 'angle brackets', style: { SPACES_WITHIN_ANGLE_BRACKETS: true, SPACE_BEFORE_TYPE_PARAMETER_LIST: true, SPACE_BEFORE_OPENING_ANGLE_BRACKET_IN_TYPE_PARAMETER: true, SPACE_AROUND_TYPE_BOUNDS_IN_TYPE_PARAMETERS: false, SPACE_AFTER_CLOSING_ANGLE_BRACKET_IN_TYPE_ARGUMENT: true }, code: 'class A<T extends B&C>{List<String>a;<U>void b(){this.<U>c();new D<String>();}}', to: `
class A < T extends B&C > {
    List < String > a;

    < U > void b() {
        this. < U > c();
        new D < String >();
    }
}` },
  { name: 'blank lines of text blocks', style: { STRIP_WHITESPACE_FROM_BLANK_LINES_IN_TEXT_BLOCKS: true }, code: `class A{String a="""
  one
     
  two
  """;}`, to: `
class A {
    String a = """
            one

            two
            """;
}` },
  { name: 'an enum on one line', style: { SPACE_INSIDE_ONE_LINE_ENUM_BRACES: true }, code: 'enum A { B, C }', to: `
enum A { B, C }` },
]);

layoutCases('blocks and comments at the braces of a class', [
  { name: 'double braces stay together', code: 'class Shop{List<String> goods=new ArrayList<>(){{add("tea");add("milk");}};}', to: `
class Shop {
    List<String> goods = new ArrayList<>() {{
        add("tea");
        add("milk");
    }};
}` },
  { name: 'a block with blanks around it does not', code: 'class Shop{List<String> goods=new ArrayList<>(){ {add("tea");} };}', to: `
class Shop {
    List<String> goods = new ArrayList<>() {
        {
            add("tea");
        }
    };
}` },
  { name: 'double braces with the brace on the next line', style: { CLASS_BRACE_STYLE: 2 }, code: 'class Shop{List<String> goods=new ArrayList<>(){{add("tea");}};}', to: `
class Shop
{
    List<String> goods = new ArrayList<>()
    {{
        add("tea");
    }};
}` },
  { name: 'the only block of a class ends on the line of its brace', isUnstable: true, code: 'class Shop{static{open();}}', to: `
class Shop {
    static {
        open();
    }}` },
  { name: 'a comment that touches the brace', code: `class Shop{// tea
void open(){}}`, to: `
class Shop {// tea

    void open() {
    }
}` },
  { name: 'a comment behind a blank', code: `class Shop{ // tea
void open(){}}`, to: `
class Shop { // tea
    void open() {
    }
}` },
  { name: 'no blank line before the end behind a block', style: { BLANK_LINES_BEFORE_CLASS_END: 1 }, code: 'class Shop{int open;{open();}}', to: `
class Shop {
    int open;

    {
        open();
    }
}` },
  { name: 'a blank line before the end behind a field', style: { BLANK_LINES_BEFORE_CLASS_END: 1 }, code: 'class Shop{int open;}', to: `
class Shop {
    int open;

}` },
  { name: 'the annotation of a field behind a comment does not count', style: { BLANK_LINES_AROUND_FIELD: 1 }, code: `class Shop{int open;
// tea
@Deprecated int old;}`, to: `
class Shop {
    int open;

    // tea
    @Deprecated
    int old;
}` },
]);

layoutCases('labels, signs and semicolons', [
  { name: 'labels that share a line', style: { CASE_STATEMENT_ON_NEW_LINE: false }, code: 'class Shop{void sell(int kind){switch(kind){case 1: case 2: tea();break;default:milk();}}}', to: `
class Shop {
    void sell(int kind) {
        switch (kind) {
            case 1: case 2: tea();
                break;
            default: milk();
        }
    }
}` },
  { name: 'labels on lines of their own', code: 'class Shop{void sell(int kind){switch(kind){case 1: case 2: tea();break;default:milk();}}}', to: `
class Shop {
    void sell(int kind) {
        switch (kind) {
            case 1:
            case 2:
                tea();
                break;
            default:
                milk();
        }
    }
}` },
  { name: 'a sign before the same sign', code: 'class Shop{int less=- -1,more=+ ++open,other=- +1;}', to: `
class Shop {
    int less = - -1, more = + ++open, other = -+1;
}` },
  { name: 'the semicolon of for on a line of its own', code: `class Shop{void sell(){for(int i=0
;i<2
;i++)next();int k=0
;}}`, to: `
class Shop {
    void sell() {
        for (int i = 0
             ; i < 2
                ; i++)
            next();
        int k = 0;
    }
}` },
  { name: 'blank lines behind a comment between JavaDoc and method', code: `class Shop{
/** Sells. */

//@Deprecated

public void sell(){}

/** Buys. */

public void buy(){}}`, to: `
class Shop {
    /**
     * Sells.
     */

//@Deprecated
    public void sell() {
    }

    /**
     * Buys.
     */

    public void buy() {
    }
}` },
  { name: 'a module', style: { CLASS_BRACE_STYLE: 3, DO_NOT_INDENT_TOP_LEVEL_CLASS_MEMBERS: true }, code: `module shop{requires java.base;exports shop.goods to till,
store;



// what others give

uses shop.Goods;provides shop.Goods with shop.Tea,shop.Milk;}`, to: `
module shop {
    requires java.base;
    exports shop.goods to till,
            store;


// what others give

    uses shop.Goods;
    provides shop.Goods with shop.Tea, shop.Milk;
}` },
  { name: 'semicolons behind the constants of an enum', code: 'enum Size{SMALL,LARGE;;int cm;;int inch;}', to: `
enum Size {
    SMALL, LARGE;;
    int cm;
    ;
    int inch;
}` },
  { name: 'JavaDoc that touches a module', code: '/** The shop. */module shop{requires java.base;}', to: `
/**
 * The shop.
 */module shop {
    requires java.base;
}` },
  { name: 'the last semicolon of try', code: 'class Shop{void sell()throws Exception{try(var a=open();var b=open();){a.sell(b);}}}', to: `
class Shop {
    void sell() throws Exception {
        try (var a = open(); var b = open();) {
            a.sell(b);
        }
    }
}` },
  { name: 'no blank behind the semicolons of for', style: { SPACE_AFTER_SEMICOLON: false }, code: 'class Shop{void sell(){for(open();isOpen();close())next();}}', to: `
class Shop {
    void sell() {
        for (open();isOpen();close()) next();
    }
}` },
  { name: 'the brace of a method that stood on the next line', style: { METHOD_BRACE_STYLE: 5 }, code: `class Shop{void sell()
{tea();}void buy(){tea();}}`, to: `
class Shop {
    void sell()
    {
        tea();
    }

    void buy() {
        tea();
    }
}` },
]);

layoutCases('braces that are wanted', [
  { name: 'around every statement', style: { IF_BRACE_FORCE: 3, FOR_BRACE_FORCE: 3, WHILE_BRACE_FORCE: 3, DOWHILE_BRACE_FORCE: 3 }, code: 'class Shop{void sell(){if(a)tea();else if(b)milk();else water();for(;;)tea();for(var x:all)tea();while(a)tea();do tea();while(a);}}', to: `
class Shop {
    void sell() {
        if (a) {
            tea();
        } else if (b) {
            milk();
        } else {
            water();
        }
        for (; ; ) {
            tea();
        }
        for (var x : all) {
            tea();
        }
        while (a) {
            tea();
        }
        do {
            tea();
        } while (a);
    }
}` },
  { name: 'around a statement of several lines only', style: { IF_BRACE_FORCE: 1, FOR_BRACE_FORCE: 1 }, code: `class Shop{void sell(){if(a)tea();if(b)
milk();for(;;)if(c)
tea();}}`, to: `
class Shop {
    void sell() {
        if (a) tea();
        if (b) {
            milk();
        }
        for (; ; ) {
            if (c) {
                tea();
            }
        }
    }
}` },
  { name: 'the block stays on one line', style: { IF_BRACE_FORCE: 3, WHILE_BRACE_FORCE: 3, KEEP_SIMPLE_BLOCKS_IN_ONE_LINE: true }, code: `class Shop{void sell(){if(a)tea();else milk();while(b)
water();}}`, to: `
class Shop {
    void sell() {
        if (a) {tea();} else {milk();}
        while (b) {water();}
    }
}` },
  { name: 'else comes back to the line of the brace', style: { IF_BRACE_FORCE: 3, KEEP_SIMPLE_BLOCKS_IN_ONE_LINE: true }, code: 'class Shop{void sell(){if(a)if(b)tea();else milk();}}', to: `
class Shop {
    void sell() {
        if (a) {if (b) {tea();} else {milk();}}
    }
}` },
  { name: 'the brace of the first branch makes one line of it', style: { IF_BRACE_FORCE: 1, KEEP_SIMPLE_BLOCKS_IN_ONE_LINE: true }, code: `class Shop{void sell(){if(
a)if(b)tea();else milk();}}`, to: `
class Shop {
    void sell() {
        if (
                a) {if (b) {tea();} else milk();}
    }
}` },
  { name: 'the brace stands below when the statement did', style: { WHILE_BRACE_FORCE: 3, KEEP_SIMPLE_BLOCKS_IN_ONE_LINE: true, BRACE_STYLE: 2 }, code: `class Shop{void sell(){while(a)
tea();while(a)tea();}}`, to: `
class Shop {
    void sell() {
        while (a)
        {tea();}
        while (a) {tea();}
    }
}` },
  { name: 'the brace stands below when nothing may share the line of the header', style: { FOR_BRACE_FORCE: 3, DOWHILE_BRACE_FORCE: 3, KEEP_SIMPLE_BLOCKS_IN_ONE_LINE: true, KEEP_CONTROL_STATEMENT_IN_ONE_LINE: false, BRACE_STYLE: 4 }, code: 'class Shop{void sell(){for(;;)tea();do milk();while(a);}}', to: `
class Shop {
    void sell() {
        for (; ; )
            {tea();}
        do
            {milk();} while (a);
    }
}` },
  { name: 'the tabs of the new lines', style: { FOR_BRACE_FORCE: 3, IF_BRACE_FORCE: 3, USE_TAB_CHARACTER: true, INDENT_SIZE: 3 }, isUnstable: true, code: 'class Shop{void sell(){{for(;;)tea();}for(;;)milk();if(a)tea();else milk();}}', to: `
class Shop {
   void sell() {
	  {
		 for (; ; ) {
		    tea();
	     }
	  }
	  for (; ; ) {
	     milk();
      }
	  if (a) {
		 tea();
	  } else {
	     milk();
      }
   }
}` },
  { name: 'only the statement is laid out again', style: { FOR_BRACE_FORCE: 3, USE_TAB_CHARACTER: true, BLANK_LINES_BETWEEN_RECORD_COMPONENTS: 2 }, isUnstable: true, code: 'record Tea(int leaves,int water){void sell(){for(;;)drink();}}', to: `
record Tea(int leaves,


           int water) {
	void sell() {
		for (; ; ) {
			drink();
		}
	}
}` },
  { name: 'the blank lines of the method body', style: { IF_BRACE_FORCE: 1, KEEP_SIMPLE_METHODS_IN_ONE_LINE: true, BLANK_LINES_BEFORE_METHOD_BODY: 2 }, code: 'class Shop{void sell(){if(a)tea();else{}}}', to: `
class Shop {
    void sell() {


        if (a) {
            tea();
        } else {
        }
    }
}` },
]);

layoutCases('bodies on one line', [
  { name: 'a block of try, catch and finally that began on a line of its own', style: { KEEP_SIMPLE_BLOCKS_IN_ONE_LINE: true }, code: `class Shop{void sell(){try
{tea();}catch(Spilt e)
{milk();}finally{water();}}}`, to: `
class Shop {
    void sell() {
        try {
            tea();
        } catch (Spilt e) {
            milk();
        } finally {water();}
    }
}` },
  { name: 'a block of synchronized and a switch that began on a line of its own', style: { KEEP_SIMPLE_BLOCKS_IN_ONE_LINE: true }, code: `class Shop{void sell(){synchronized(this)
{tea();}switch(a)
{}synchronized(this){tea();}switch(a){}}}`, to: `
class Shop {
    void sell() {
        synchronized (this) {
            tea();
        }
        switch (a) {
        }
        synchronized (this) {tea();}
        switch (a) {}
    }
}` },
  { name: 'the blocks of the other statements stay', style: { KEEP_SIMPLE_BLOCKS_IN_ONE_LINE: true }, code: `class Shop{void sell(){while(a)
{tea();}if(b)
{milk();}else
{water();}do
{tea();}while(a);}}`, to: `
class Shop {
    void sell() {
        while (a) {tea();}
        if (b) {milk();} else {water();}
        do {tea();} while (a);
    }
}` },
  { name: 'their braces stay below when that is the style', style: { KEEP_SIMPLE_BLOCKS_IN_ONE_LINE: true, BRACE_STYLE: 2 }, code: `class Shop{void sell(){while(a)
{tea();}for(;;)
{}for(;;){}}}`, to: `
class Shop {
    void sell() {
        while (a)
        {tea();}
        for (; ; )
        {}
        for (; ; ) {}
    }
}` },
  { name: 'a static block', style: { KEEP_SIMPLE_BLOCKS_IN_ONE_LINE: true }, code: `class Shop{static
{open();}static{close();}}`, to: `
class Shop {
    static {
        open();
    }

    static {close();}
}` },
  { name: 'a lambda with parameters on two lines', style: { KEEP_SIMPLE_LAMBDAS_IN_ONE_LINE: true }, code: `class Shop{void sell(){run((a,
b)->{tea();});run((a,b)->{tea();});run(
a->{tea();});}}`, to: `
class Shop {
    void sell() {
        run((a,
             b) -> {
            tea();
        });
        run((a, b) -> {tea();});
        run(
                a -> {tea();});
    }
}` },
  { name: 'a method with a long line', style: { KEEP_SIMPLE_METHODS_IN_ONE_LINE: true, RIGHT_MARGIN: 50 }, code: 'class Shop{void sellTeaToEverybodyWhoComesIn(){int cups=1;}}', to: `
class Shop {
    void sellTeaToEverybodyWhoComesIn() {int cups = 1;}
}` },
  { name: 'a block with a long line', style: { KEEP_SIMPLE_BLOCKS_IN_ONE_LINE: true, RIGHT_MARGIN: 50 }, code: 'class Shop{void sell(){if(isOpen){sellTeaToEverybodyWhoComes(cups);}}}', to: `
class Shop {
    void sell() {
        if (isOpen) {
            sellTeaToEverybodyWhoComes(cups);
        }
    }
}` },
  { name: 'a method with parameters on two lines and the brace below', style: { KEEP_SIMPLE_METHODS_IN_ONE_LINE: true, METHOD_BRACE_STYLE: 2 }, code: `class Shop{void sell(int tea,
int milk){pour();}void buy(int tea){pour();}@Old
void drink(){pour();}}`, to: `
class Shop {
    void sell(int tea,
              int milk)
    {pour();}

    void buy(int tea) {pour();}

    @Old
    void drink() {pour();}
}` },
  { name: 'blank lines before a body that has a line break', style: { KEEP_SIMPLE_METHODS_IN_ONE_LINE: true, BLANK_LINES_BEFORE_METHOD_BODY: 1 }, isUnstable: true, code: `class Shop{void sell(){pour();stir(
);}void buy(){pour();stir();}void drink(){pour();}}`, to: `
class Shop {
    void sell() {

        pour();
        stir(
        );
    }

    void buy() {
        pour();
        stir();
    }

    void drink() {pour();}
}` },
  { name: 'a class with the brace below if the header is wrapped', style: { KEEP_SIMPLE_CLASSES_IN_ONE_LINE: true, CLASS_BRACE_STYLE: 5 }, code: `class Shop extends House
implements Goods{}class Till extends House
implements Goods
{}class Tea
{}`, to: `
class Shop extends House
        implements Goods {}

class Till extends House
        implements Goods
{}

class Tea {}` },
  { name: 'a class with the brace below', style: { KEEP_SIMPLE_CLASSES_IN_ONE_LINE: true, CLASS_BRACE_STYLE: 2, KEEP_LINE_BREAKS: false }, code: `class Shop{}class Till
{}enum Size
{}`, to: `
class Shop {}

class Till
{}

enum Size
{}` },
  { name: 'blank lines in an empty class', style: { KEEP_SIMPLE_CLASSES_IN_ONE_LINE: true, KEEP_BLANK_LINES_IN_DECLARATIONS: 1 }, code: `class Shop{



}`, to: `
class Shop {

}` },
]);

layoutCases('comments behind a brace and in front of one', [
  { name: 'blank lines behind the header count for the comment', style: { BLANK_LINES_AFTER_CLASS_HEADER: 2 }, code: `class Shop{ // tea
}class Till{ /* milk */ ; }enum Size{ // small
SMALL}`, to: `
class Shop { // tea


}

class Till { /* milk */


    ;
}

enum Size { // small
    SMALL
}` },
  { name: 'but not when the comment touches the brace', style: { BLANK_LINES_AFTER_CLASS_HEADER: 2 }, code: `class Shop{// tea
}class Till{
// milk
}`, to: `
class Shop {// tea
}

class Till {
// milk
}` },
  { name: 'nor behind a second comment', style: { BLANK_LINES_AFTER_CLASS_HEADER: 2 }, code: 'class Shop{ /* tea */ /* milk */ }', to: `
class Shop { /* tea */ /* milk */
}` },
  { name: 'a comment behind the brace of an enum', code: `enum Size{ /* small */




SMALL}enum Kind{/* tea */;}`, to: `
enum Size { /* small */


    SMALL
}

enum Kind {/* tea */;}` },
  { name: 'comments before else, catch and the bodies', code: `class Shop{void sell(){if(a)tea();
/* one */ else /* two */milk();try{}/* three */catch(Spilt e){}while(a) /* four */tea();}}`, to: `
class Shop {
    void sell() {
        if (a) tea();
            /* one */
        else /* two */milk();
        try {
        }/* three */ catch (Spilt e) {
        }
        while (a) /* four */ tea();
    }
}` },
  { name: 'JavaDoc before a body on a line of its own', code: `class Shop{void sell(){while(a)
/** one */
tea();switch(b){case 1->
/** two */
milk();}}}`, to: `
class Shop {
    void sell() {
        while (a)
/** one */
            tea();
        switch (b) {
            case 1 ->
/** two */
                    milk();
        }
    }
}` },
  { name: 'a block comment at the beginning of the file', code: `

/* tea
 * milk */ package shop;`, to: `


/* tea
 * milk */
package shop;` },
  { name: 'comments before the package', style: { BLANK_LINES_BEFORE_PACKAGE: 2 }, code: `// tea
package shop;`, to: `
// tea


package shop;` },
  { name: 'a comment behind an inner enum counts for its lines', code: `class Shop{enum Size{SMALL}/* a
b */enum Kind{TEA}/* c */}`, to: `
class Shop {
    enum Size {SMALL}/* a
b */

    enum Kind {TEA}/* c */
}` },
]);

layoutCases('which blank lines stay', [
  { name: 'behind modifiers', style: { MODIFIER_LIST_WRAP: true, KEEP_BLANK_LINES_IN_CODE: 1 }, code: `class Shop{@Old



int tea;public



static



void sell(){}}`, to: `
class Shop {
    @Old

    int tea;

    public

    static

    void sell() {
    }
}` },
  { name: 'behind JavaDoc', style: { KEEP_BLANK_LINES_IN_DECLARATIONS: 0 }, code: `/** Tea. */



class Shop{/** Sells. */



public void sell(){}/** Milk. */



int milk;}`, to: `
/**
 * Tea.
 */
class Shop {
    /**
     * Sells.
     */
    public void sell() {
    }

    /**
     * Milk.
     */
    int milk;
}` },
  { name: 'before the semicolon of an enum', style: { KEEP_BLANK_LINES_IN_CODE: 0 }, code: `enum Size{SMALL,



;}`, to: `
enum Size {
    SMALL,
    ;
}` },
  { name: 'behind the comma of two fields', style: { KEEP_BLANK_LINES_IN_CODE: 1 }, code: `int tea,



milk;void main(){}`, to: `
int tea,

milk;

void main() {
}` },
  { name: 'behind else', style: { SPECIAL_ELSE_IF_TREATMENT: false }, code: `class Shop{void sell(){if(a)tea();else



if(b)milk();}}`, to: `
class Shop {
    void sell() {
        if (a) tea();
        else


            if (b) milk();
    }
}` },
]);

layoutCases('tabs', [
  { name: 'lines that are new and stand below something', style: { USE_TAB_CHARACTER: true, METHOD_PARAMETERS_WRAP: 2 }, isUnstable: true, code: `class Shop{void sell(int tea,int milk){run(new Till(){void open(){tea();}},
milk);}}`, to: `
class Shop {
	void sell(int tea,
	          int milk) {
		run(new Till() {
			    void open() {
				    tea();
			    }
		    },
				milk);
	}
}` },
  { name: 'lines that were there', style: { USE_TAB_CHARACTER: true }, code: `class Shop{void sell(int tea,
int milk){}}`, to: `
class Shop {
	void sell(int tea,
			  int milk) {
	}
}` },
  { name: 'only for the depth', style: { USE_TAB_CHARACTER: true, SMART_TABS: true }, code: `class Shop{void sell(int tea,
int milk){run(tea,
milk);}}`, to: `
class Shop {
	void sell(int tea,
	          int milk) {
		run(tea,
				milk);
	}
}` },
  { name: 'a depth of its own', style: { USE_TAB_CHARACTER: true, INDENT_SIZE: 2, TAB_SIZE: 8 }, code: 'class Shop{void sell(){if(a){tea();}}}', to: `
class Shop {
  void sell() {
    if (a) {
      tea();
    }
  }
}` },
  { name: 'on empty lines', style: { USE_TAB_CHARACTER: true, KEEP_INDENTS_ON_EMPTY_LINES: true }, code: `class Shop{int tea;

void sell(){

tea();

}}`, to: `
class Shop {
	int tea;
	
	void sell() {
		
		tea();
		
	}
}` },
  { name: 'relative to the block around', style: { USE_RELATIVE_INDENTS: true }, code: `class Shop{void sell(){int cups=pour(tea,
stir(milk,
water)).count(1,
2);}}`, to: `
class Shop {
    void sell() {
        int cups = pour(tea,
                stir(milk,
                        water)).count(1,
                2);
    }
}` },
  { name: 'labels', style: { LABEL_INDENT_SIZE: 2 }, code: 'class Shop{void sell(){outer:for(;;){inner:for(;;)break outer;}}}', to: `
class Shop {
    void sell() {
          outer:
        for (; ; ) {
              inner:
            for (; ; ) break outer;
        }
    }
}` },
  { name: 'labels at the left edge', style: { LABEL_INDENT_SIZE: 1, LABEL_INDENT_ABSOLUTE: true }, code: 'class Shop{void sell(){outer:for(;;){inner:for(;;)break outer;}}}', to: `
class Shop {
    void sell() {
 outer:
        for (; ; ) {
 inner:
            for (; ; ) break outer;
        }
    }
}` },
]);

layoutCases('dots, brackets and types', [
  { name: 'a dot at the end of a line', code: `class Shop{void sell(){all
.
first();all.tea()
.
milk();all.tea()
.
<Milk>pour();}}`, to: `
class Shop {
    void sell() {
        all
                .
                first();
        all.tea()
                .
                milk();
        all.tea()
                .
                <Milk>pour();
    }
}` },
  { name: 'constructors that are called with types', code: 'class Shop{Shop(){<Tea>this(1);}Shop(int tea){super();}Shop(long tea){<Milk>super(tea);}}', to: `
class Shop {
    Shop() {
        <Tea>this(1);
    }

    Shop(int tea) {
        super();
    }

    Shop(long tea) {
        <Milk>super(tea);
    }
}` },
  { name: 'a blank behind the types of a call', style: { SPACE_AFTER_CLOSING_ANGLE_BRACKET_IN_TYPE_ARGUMENT: true }, code: 'class Shop{Shop(){<Tea>this(1);all.<Milk>pour();}Tea[]teas={all.<Milk>pour()};}', to: `
class Shop {
    Shop() {
        <Tea> this(1);
        all.<Milk> pour();
    }

    Tea[] teas = {all.<Milk> pour()};
}` },
  { name: 'brackets behind the name', style: { KEEP_LINE_BREAKS: false }, code: `class Shop{int teas[
];int[
]milks;void sell(int cups[
]){}}`, to: `
class Shop {
    int teas[
            ];
    int[] milks;

    void sell(int cups[
                      ]) {
    }
}` },
  { name: 'the colon of for', style: { KEEP_LINE_BREAKS: false, SPACE_BEFORE_COLON_IN_FOREACH: false }, code: `class Shop{void sell(){for(Tea t
:all)drink();for(Tea t:
all)drink();}}`, to: `
class Shop {
    void sell() {
        for (Tea t
                : all)
            drink();
        for (Tea t: all) drink();
    }
}` },
]);

layoutCases('statements of one line that is too long', [
  { name: 'the last one that helps is broken', style: { RIGHT_MARGIN: 60 }, code: 'class Shop{void sell(){while(isOpen)for(int tea=0;tea<9;tea++)if(isHot){drink();}}}', to: `
class Shop {
    void sell() {
        while (isOpen) for (int tea = 0; tea < 9; tea++)
            if (isHot) {
                drink();
            }
    }
}` },
  { name: 'the first one is broken when that is enough', style: { RIGHT_MARGIN: 60 }, code: 'class Shop{void sell(){while(isOpen)for(int tea=0;tea<9;tea++)if(isHot)drink();}}', to: `
class Shop {
    void sell() {
        while (isOpen) for (int tea = 0; tea < 9; tea++)
            if (isHot) drink();
    }
}` },
]);

layoutCases('labels of switch and shifted braces', [
  { name: 'a statement behind its label', style: { CASE_STATEMENT_ON_NEW_LINE: false, KEEP_LINE_BREAKS: false }, code: `class Shop{void sell(){switch(a){case 1:tea();case 2:
milk();case 3:case 4:
water();}}}`, to: `
class Shop {
    void sell() {
        switch (a) {
            case 1: tea();
            case 2:
                milk();
            case 3: case 4:
                water();
        }
    }
}` },
  { name: 'if behind else below shifted braces', style: { BRACE_STYLE: 3, SPECIAL_ELSE_IF_TREATMENT: false }, code: 'class Shop{void sell(){if(a){}else if(b){}else milk();}}', to: `
class Shop {
    void sell() {
        if (a)
            {
            } else
        if (b)
            {
            } else milk();
    }
}` },
  { name: 'an enum that begins with a comma', style: { CLASS_BRACE_STYLE: 3 }, code: 'enum Size{,;}enum Kind{TEA,;}', to: `
enum Size
    {
    ,
    ;
    }

enum Kind
    {
        TEA,
        ;
    }` },
]);

layoutCases('comments in a header', [
  { name: 'a block comment before a brace is one level deeper', code: `class Shop{void sell(){if(a)
/* one */ {}else
/* two */ {}try
/* three */ {}
/* four */ finally
/* five */ {}for(;;)
/* six */ {}}}`, to: `
class Shop {
    void sell() {
        if (a)
            /* one */ {
        } else
            /* two */ {
        }
        try
            /* three */ {
        }
        /* four */ finally
            /* five */ {
        }
        for (; ; )
            /* six */ {
        }
    }
}` },
  { name: 'a line comment before a brace stands where the brace does', code: `class Shop{void sell(){if(a)
// one
{}else
// two
{}try
// three
{}
// four
finally
// five
{}for(;;)
// six
{}}}`, to: `
class Shop {
    void sell() {
        if (a)
// one
        {
        } else
// two
        {
        }
        try
// three
        {
        }
// four
        finally
// five
        {
        }
        for (; ; )
// six
        {
        }
    }
}` },
  { name: 'the same with shifted braces', style: { BRACE_STYLE: 3, METHOD_BRACE_STYLE: 3 }, code: `class Shop{void sell(){if(a)
/* one */ {}while(b)
// two
{}}void buy()
/* three */ {}void drink()
// four
{}static
// five
{}}`, to: `
class Shop {
    void sell()
        {
        if (a)
        /* one */
            {
            }
        while (b)
// two
            {
            }
        }

    void buy()
    /* three */
    {
    }

    void drink()
// four
    {
    }

    static
// five
        {
        }
}` },
  { name: 'the same with shifted braces and a shifted body', style: { BRACE_STYLE: 4, METHOD_BRACE_STYLE: 4 }, code: `class Shop{void sell(){if(a)
/* one */ {}while(b)
// two
{}}void buy()
/* three */ {}void drink()
// four
{}static
/** Five. */ {}}`, to: `
class Shop {
    void sell()
        {
            if (a)
                /* one */
                {
                }
            while (b)
// two
                {
                }
        }

    void buy()
        /* three */
    {
    }

    void drink()
// four
    {
    }

    static
/** Five. */
        {
        }
}` },
  { name: 'between a word and its parenthesis', code: `class Shop{void sell(){switch
/* one */ (a){}synchronized
// two
(b){}try
// three
(Tea t=pour()){}catch
// four
(Spilt e){}}}`, to: `
class Shop {
    void sell() {
        switch
            /* one */ (a) {
        }
        synchronized
// two
        (b) {
        }
        try
// three
                (Tea t = pour()) {
        } catch
// four
        (Spilt e) {
        }
    }
}` },
  { name: 'in a statement without braces around it', code: `class Shop{void sell(){if(a)try
// one
{}
// two
catch(Spilt e)
// three
{}if(b)switch(
/* four */ c
/* five */ ){}while(a)synchronized(b)
// six
{}}}`, to: `
class Shop {
    void sell() {
        if (a) try
// one
        {
        }
// two
        catch (Spilt e)
// three
        {
        }
        if (b) switch (
            /* four */ c
            /* five */) {
        }
        while (a) synchronized (b)
// six
        {
        }
    }
}` },
  { name: 'the parts of a method', code: `class Shop{int
/* one */ sell(){}int sell
/* two */ (){}int sell()
/* three */ throws Spilt{}int sell() throws Spilt
/* four */ {}@Old
/* five */ int sell(){}<T>
// six
int sell(){}}`, to: `
class Shop {
    int
        /* one */ sell() {
    }

    int sell
        /* two */() {
    }

    int sell()
        /* three */ throws Spilt {
    }

    int sell() throws Spilt
        /* four */ {
    }

    @Old
        /* five */ int sell() {
    }

    <T>
// six
    int sell() {
    }
}` },
  { name: 'behind the first comment of a method nothing is deeper', code: `class Shop{int
/* one */ sell
/* two */ ()
/* three */ {}int
// four
sell
(){}int sell()
// five
;}`, to: `
class Shop {
    int
        /* one */ sell
    /* two */()
    /* three */ {
    }

    int
// four
    sell
    () {
    }

    int sell()
// five
    ;
}` },
  { name: 'a rule of a switch', code: `class Shop{void sell(){switch(a){case 1->
/* one */ {}case 2->
// two
{}case 3->/* three */ {}case 4->/* four */
{}case 5->/** Five. */ {}}}}`, to: `
class Shop {
    void sell() {
        switch (a) {
            case 1 ->
                /* one */ {
            }
            case 2 ->
// two
            {
            }
            case 3 ->/* three */ {
            }
            case 4 ->/* four */
            {
            }
            case 5 ->/** Five. */{
            }
        }
    }
}` },
  { name: 'a rule of a switch with braces below', style: { BRACE_STYLE: 4 }, code: `class Shop{void sell(){switch(a){case 1->
/* one */ {}case 2->
// two
{}case 3->/* three */ {}case 4->/* four */
{}}}}`, to: `
class Shop {
    void sell() {
        switch (a)
            {
                case 1 ->
                    /* one */ {
                }
                case 2 ->
// two
                    {
                    }
                case 3 ->/* three */ {
                }
                case 4 ->/* four */
                    {
                    }
            }
    }
}` },
  { name: 'no blank between a comment and the parameters', code: 'class Shop{int sell /* tea */ (){}int buy /* milk */(){}}', to: `
class Shop {
    int sell /* tea */() {
    }

    int buy /* milk */() {
    }
}` },
  { name: 'a blank there with the setting', style: { SPACE_BEFORE_METHOD_PARENTHESES: true }, code: 'class Shop{int sell /* tea */(){}}', to: `
class Shop {
    int sell /* tea */ () {
    }
}` },
  { name: 'JavaDoc before an annotation of a constant', code: `enum Size{/** Small. */ @Old SMALL,/** Big. */
@Old BIG,/** None. */ NONE}`, to: `
enum Size {
    /**
     * Small.
     */@Old SMALL,
    /**
     * Big.
     */
    @Old BIG,
    /**
     * None.
     */
    NONE
}` },
  { name: 'an enum with nothing but a comment', code: `enum Size{ /* none */ }enum Kind{ /* none */
}`, to: `
enum Size { /* none */}

enum Kind { /* none */
}` },
  { name: 'JavaDoc between the modifiers and the type of a field', code: 'class Shop{@Old /** Tea. */ int tea;}', to: `
class Shop {
    @Old /** Tea. */
            int tea;
}` },
]);

layoutCases('comments of several lines', [
  { name: 'one at the beginning of the file moves to the left', code: `   /* tea
      milk */

class Shop{}`, to: `
/* tea
   milk */

class Shop {
}` },
  { name: 'tabs go only into the lines of a comment that moves', style: { USE_TAB_CHARACTER: true }, code: `class Shop{
    /* tea
        milk */
    int tea;
  /* tea
        milk */
    int milk;}`, to: `
class Shop {
	/* tea
        milk */
	int tea;
	/* tea
		  milk */
	int milk;
}` },
  { name: 'a comment that stands alone keeps its blanks', style: { USE_TAB_CHARACTER: true }, code: `class Shop{
    /* tea
        milk */

    int tea;void sell(){
        /* tea
            milk */
        pour();}}`, to: `
class Shop {
    /* tea
        milk */

	int tea;

	void sell() {
        /* tea
            milk */
		pour();
	}
}` },
  { name: 'with smart tabs its lines get blanks', style: { USE_TAB_CHARACTER: true, SMART_TABS: true }, code: `class Shop{
  /* tea
	   milk */
    int tea;}`, to: `
class Shop {
	/* tea
	     milk */
	int tea;
}` },
  { name: 'tabs of a comment count as many columns', code: `class Shop{
	/* tea
		milk */ int tea;class Till{
	/* tea
		milk */ int tea;}}`, to: `
class Shop {
    /* tea
		milk */ int tea;

    class Till {
        /* tea
            milk */ int tea;
    }
}` },
]);

layoutCases('an initializer and its neighbours', [
  { name: 'the blank lines between a field and an initializer', style: { KEEP_BLANK_LINES_BEFORE_RBRACE: 0 }, code: `class Shop{int tea;




static{}




int milk;}`, to: `
class Shop {
    int tea;

    static {
    }


    int milk;
}` },
  { name: 'the blank lines between an initializer and a method', style: { KEEP_BLANK_LINES_BEFORE_RBRACE: 4 }, code: `class Shop{static{}




void sell(){}




static{}}`, to: `
class Shop {
    static {
    }




    void sell() {
    }


    static {
    }
}` },
]);

layoutCases('the brace of a method that is wrapped, with bodies on one line', [
  { name: 'only the header counts', style: { METHOD_BRACE_STYLE: 5, KEEP_SIMPLE_METHODS_IN_ONE_LINE: true }, code: `class Shop{void sell(){pour(
tea);}void buy(int tea,
int milk){}void drink(){pour();stir();}}`, to: `
class Shop {
    void sell() {
        pour(
                tea);
    }

    void buy(int tea,
             int milk)
    {}

    void drink() {
        pour();
        stir();
    }
}` },
  { name: 'braces that are wanted make one line of nested statements', style: { KEEP_CONTROL_STATEMENT_IN_ONE_LINE: false, KEEP_SIMPLE_BLOCKS_IN_ONE_LINE: true, IF_BRACE_FORCE: 1, FOR_BRACE_FORCE: 1, WHILE_BRACE_FORCE: 1 }, code: `class Shop{void sell(){if(a)
if(b)
pour();for(;;)while(a)stir();}}`, to: `
class Shop {
    void sell() {
        if (a) {if (b) {pour();}}
        for (; ; ) {while (a) {stir();}}
    }
}` },
]);

layoutCases('tabs inside braces that are new', [
  { name: 'smart tabs count the depth around the statement by itself', style: { USE_TAB_CHARACTER: true, SMART_TABS: true, INDENT_SIZE: 5, FOR_BRACE_FORCE: 3 }, isUnstable: true, code: `class Shop{void sell(){for(;;)for(;;)for(;;)tea();{while(a)for(;;){pour(b,
c);}}}}`, to: `
class Shop {
	 void sell() {
		  for (; ; ) {
			   for (; ; ) {
				    for (; ; ) {
						 tea();
				    }
			   }
		  }
		  {
			   while (a) for (; ; ) {
					pour(b,
							c);
			   }
		  }
	 }
}` },
  { name: 'a statement behind a label or in one without braces', style: { USE_TAB_CHARACTER: true, INDENT_SIZE: 5, FOR_BRACE_FORCE: 3, WHILE_BRACE_FORCE: 3 }, isUnstable: true, code: 'class Shop{void sell(){outer:for(;;)tea();while(a)for(;;)milk();{do while(b)tea();while(a);}}}', to: `
class Shop {
	 void sell() {
		  outer:
		  for (; ; ) {
			   tea();
		  }
		  while (a) {
			   for (; ; ) {
					milk();
			   }
		  }
		  {
			   do while (b) {
				    tea();
			   } while (a);
		  }
	 }
}` },
  { name: "a statement with braces already isn't counted anew", style: { USE_TAB_CHARACTER: true, SMART_TABS: true, INDENT_SIZE: 5, FOR_BRACE_FORCE: 3 }, isUnstable: true, code: 'class Shop{void sell(){{{for(;;){tea();}for(;;)tea();}}}}', to: `
class Shop {
	 void sell() {
		  {
			   {
					for (; ; ) {
						 tea();
					}
				    for (; ; ) {
					     tea();
				    }
			   }
		  }
	 }
}` },
]);

layoutCases('comments behind a label', [
  { name: 'a line comment begins a line', code: `class Shop{void sell(){outer: // tea
for(;;)break outer;}}`, to: `
class Shop {
    void sell() {
        outer:
        // tea
        for (; ; ) break outer;
    }
}` },
  { name: 'JavaDoc too, a block comment does not', style: { LABEL_INDENT_SIZE: 2 }, code: 'class Shop{void sell(){one: /** Tea. */ tea();two: /* milk */ milk();}}', to: `
class Shop {
    void sell() {
          one:
        /** Tea. */
        tea();
          two: /* milk */
        milk();
    }
}` },
]);

layoutCases('smart tabs in lists', [
  { name: 'a comma that begins a line deeper than the elements', style: { USE_TAB_CHARACTER: true, SMART_TABS: true, ALIGN_MULTILINE_PARAMETERS_IN_CALLS: true }, code: `class Shop{int sell(Tea tea
,
Milk
milk,
int cups){pour(1
,
2);for(a=0;
;
a++)tea();}}`, to: `
class Shop {
	int sell(Tea tea
			,
			 Milk
			         milk,
			 int cups) {
		pour(1
				,
             2);
		for (a = 0;
				;
             a++)
			tea();
	}
}` },
  { name: "a comma that isn't deeper", style: { USE_TAB_CHARACTER: true, SMART_TABS: true }, code: `class Shop{int sellToEverybody(Tea tea
,
Milk
milk,
int cups){int[]all={1
,
2};}}`, to: `
class Shop {
	int sellToEverybody(Tea tea
			,
			            Milk
			                    milk,
			            int cups) {
		int[] all = {1
				,
				2};
	}
}` },
  { name: 'inside an element behind such a comma', style: { USE_TAB_CHARACTER: true, SMART_TABS: true, ALIGN_MULTILINE_PARAMETERS_IN_CALLS: true }, code: `class Shop{int sell(Tea tea
,
Milk<
Hot> milk,Cup
cup){pour(1
,
sum(
2));}void sell(
Tea tea
,
Milk
milk){}}`, to: `
class Shop {
	int sell(Tea tea
			,
			 Milk<
					 Hot> milk, Cup
			         cup) {
		pour(1
				,
             sum(
		             2));
	}

	void sell(
			Tea tea
			,
			Milk
					milk) {
	}
}` },
  { name: 'behind a type on two lines', style: { USE_TAB_CHARACTER: true, SMART_TABS: true, ALIGN_MULTILINE_PARAMETERS_IN_CALLS: true }, code: `class Shop{Map<Tea,
Milk>sell(Tea tea
,
Milk
milk){pour(
1).fill(2
,
size
+1);}}`, to: `
class Shop {
	Map<Tea,
			Milk> sell(Tea tea
			,
			           Milk
					           milk) {
		pour(
				1).fill(2
				,
				        size
						        + 1);
	}
}` },
  { name: 'an annotated parameter on two lines', code: `class Shop{void sell(@Old(
1)
@Hot long tea,int cups
){}void buy(@Old
@Hot long[
]teas
){}}`, to: `
class Shop {
    void sell(@Old(
            1)
              @Hot long tea, int cups
    ) {
    }

    void buy(@Old
             @Hot long[
            ] teas
    ) {
    }
}` },
  { name: 'the brace of a new block below', style: { USE_TAB_CHARACTER: true, INDENT_SIZE: 3, IF_BRACE_FORCE: 3, BRACE_STYLE: 2 }, isUnstable: true, code: `class Shop{void sell(){{{if(a)tea();if(b)
milk();}}}}`, to: `
class Shop {
   void sell() {
	  {
		 {
			if (a)
		    {
			   tea();
		    }
			if (b)
			{
			   milk();
		    }
		 }
	  }
   }
}` },
]);

layoutCases('small things behind comments', [
  { name: 'blank lines behind a comment and before a comma', code: `enum Size{SMALL// tea


,BIG// milk


;int size;}class Shop{int a// tea


,b;}`, to: `
enum Size {
    SMALL// tea


    , BIG// milk


    ;
    int size;
}

class Shop {
    int a// tea


            , b;
}` },
  { name: 'two comments before a brace', code: `class Shop{void sell(){if(a)
// tea
// milk
{tea();}else
// tea

// milk
{milk();}}}class Cup
// tea
// milk
{int size;}`, to: `
class Shop {
    void sell() {
        if (a)
// tea
// milk
        {
            tea();
        } else
// tea

// milk
        {
            milk();
        }
    }
}

class Cup
// tea
// milk
{
    int size;
}` },
  { name: 'two comments before a new brace', style: { IF_BRACE_FORCE: 3 }, code: `class Shop{void sell(){if(a)
// tea
// milk
tea();if(b)
/* tea */
// milk
milk();}}`, to: `
class Shop {
    void sell() {
        if (a)
// tea
// milk
        {
            tea();
        }
        if (b)
            /* tea */
// milk
        {
            milk();
        }
    }
}` },
  { name: 'a comment and a comma in an enum', code: `enum Size{ /* none */, ;}enum Kind{ /* no
ne */, ;}enum Cup{ /* none */
, ;}`, to: `
enum Size { /* none */,;}

enum Kind { /* no
ne */
    ,
    ;
}

enum Cup { /* none */
    ,
    ;
}` },
  { name: 'the default of an annotation', code: `@interface Shop{
// tea
Tea tea()default
@Hot;Milk milk()default
@Hot;}`, to: `
@interface Shop {
    // tea
    Tea tea() default
            @Hot;

    Milk milk() default
    @Hot;
}` },
  { name: 'a comment before a member of an annotation', code: `@interface Shop{
/* tea */ @Old Tea tea();
/* milk */ Milk milk();}`, to: `
@interface Shop {
    /* tea */
    @Old Tea tea();

    /* milk */ Milk milk();
}` },
  { name: 'a comment at the beginning of a class without a name', code: 'class Shop{void sell(){run(new Shop(){ /* tea */ ;int tea;});}}', to: `
class Shop {
    void sell() {
        run(new Shop() { /* tea */
            ;
            int tea;
        });
    }
}` },
]);

layoutCases('text blocks', [
  { name: 'empty lines in it', code: `class Shop{String help="""
  Tea is hot.

    Milk is not.
  
  """;}`, to: `
class Shop {
    String help = """
            Tea is hot.
            
              Milk is not.
            
            """;
}` },
  { name: 'empty lines in it, stripped', style: { STRIP_WHITESPACE_FROM_BLANK_LINES_IN_TEXT_BLOCKS: true }, code: `class Shop{String help="""
  Tea is hot.

    Milk is not.
  """;}`, to: `
class Shop {
    String help = """
            Tea is hot.

              Milk is not.
            """;
}` },
  { name: 'empty lines in it, with tabs', style: { USE_TAB_CHARACTER: true }, code: `class Shop{
	String help="""
		Tea is hot.

			Milk is not.
		""";}`, to: `
class Shop {
	String help = """
			Tea is hot.
			
				Milk is not.
			""";
}` },
  { name: 'closed further right than its text', code: `class Shop{void sell(){run("""
  tea
    milk
      """);}}`, to: `
class Shop {
    void sell() {
        run("""
                tea
                  milk
                """);
    }
}` },
  { name: 'closed further left than its text', code: `class Shop{void sell(){run("""
      tea
        milk
  """);}}`, to: `
class Shop {
    void sell() {
        run("""
                    tea
                      milk
                """);
    }
}` },
  { name: 'closed behind its text', code: `class Shop{String help="""
   tea

   milk""";}`, to: `
class Shop {
    String help = """
            tea
            
            milk""";
}` },
]);

layoutCases('comments beside the braces and the members', [
  { name: 'two documents behind each other', code: 'class Shop{int tea;/** Tea. */ /** Milk. */ int milk;/** Sells. */ /** Buys. */ void buy(){}}', to: `
class Shop {
    int tea;/** Tea. */
    /**
     * Milk.
     */
    int milk;/** Sells. */
    /**
     * Buys.
     */
    void buy() {
    }
}` },
  { name: 'two documents before a class', style: { ENABLE_JAVADOC_FORMATTING: false }, code: '/** Tea. */ /** Milk. */ class Shop{}', to: `
/** Tea. */

/** Milk. */
class Shop {
}` },
  { name: 'two documents in a file without a class', style: { ENABLE_JAVADOC_FORMATTING: false }, code: '/** Tea. */ /** Milk. */ void main(){}', to: `
/** Tea. *//** Milk. */
void main() {
}` },
  { name: 'several comments on the line of a brace', code: `class Shop{ /* tea */ /* milk */ int tea;}class Cup{ // tea
// milk
int size;}`, to: `
class Shop { /* tea */ /* milk */
    int tea;
}

class Cup { // tea
    // milk
    int size;
}` },
  { name: 'a comment and a document in a class without a name', code: `class Shop{void sell(){run(new Till(){ // tea
/** Runs. */ public void run(){} /* milk */ {open();}});}}`, to: `
class Shop {
    void sell() {
        run(new Till() { // tea
            /** Runs. */
            public void run() {
            } /* milk */

            {
                open();
            }
        });
    }
}` },
  { name: 'a block behind a comment', style: { BLANK_LINES_AROUND_METHOD: 2, BLANK_LINES_AROUND_INITIALIZER: 0 }, code: `class Shop{
// milk
/** Cup. */
static{open();}void sell(){run(new Till(){
// tea

{open();}});}}`, to: `
class Shop {
// milk


    /** Cup. */
    static {
        open();
    }
    void sell() {
        run(new Till() {
// tea


            {
                open();
            }
        });
    }
}` },
  { name: 'a class with a comment alone', style: { KEEP_SIMPLE_CLASSES_IN_ONE_LINE: true, SPACE_WITHIN_BRACES: true, KEEP_BLANK_LINES_BEFORE_RBRACE: 0 }, code: `class Shop{ /* tea */ }class Cup{/* milk */}enum Size{ // none


}`, to: `
class Shop { /* tea */ }

class Cup {/* milk */
}

enum Size { // none


}` },
  { name: 'a comment moves to the left with smart tabs', style: { USE_TAB_CHARACTER: true, SMART_TABS: true }, code: `class Shop{
			/* tea
			   milk
		  cup */
			int tea;}`, to: `
class Shop {
	/* tea
			milk
		cup */
	int tea;
}` },
  { name: 'comments between a document and a member', style: { KEEP_BLANK_LINES_IN_CODE: 1 }, code: `class Shop{
/** Tea. */


// old


public void tea(){}
/** Milk. */


// old


void milk(){}
/** Cup. */
// old


{open();}}`, to: `
class Shop {
    /**
     * Tea.
     */

// old
    public void tea() {
    }

    /**
     * Milk.
     */

// old

    void milk() {
    }

    /** Cup. */
// old

    {
        open();
    }
}` },
  { name: 'a comment in the first column of a chain', code: `class Shop{void sell(){open(till->till
.tea()
// milk
.milk()
);}}`, to: `
class Shop {
    void sell() {
        open(till -> till
                        .tea()
// milk
                        .milk()
        );
    }
}` },
  { name: 'a comment in the first column below a lambda', code: `class Shop{void sell(){shop
.open(till
->
till.tea()
// milk
.milk()
);}}`, to: `
class Shop {
    void sell() {
        shop
                .open(till
                                ->
                                till.tea()
// milk
                                        .milk()
                );
    }
}` },
  { name: 'a comment in an array', code: `class Shop{int[] sizes={
   1, /* small */
     /*
      * middle
     */
   2};}`, to: `
class Shop {
    int[] sizes = {
            1, /* small */
            /*
             * middle
            */
            2};
}` },
  { name: 'a comment of several lines behind code', code: `class Shop{void sell(){add(tea, /*
 * milk
 */ cup);add(tea,
cup /*
 * milk
 */);}void buy(String  /*
 * milk
 */ tea){}}`, to: `
class Shop {
    void sell() {
        add(tea, /*
         * milk
         */ cup);
        add(tea,
                cup /*
                 * milk
                 */);
    }

    void buy(String  /*
     * milk
     */ tea) {
    }
}` },
  { name: 'a comment with an empty line', code: `class Shop{
  /*
  * tea

  * milk
  */
int tea;}`, to: `
class Shop {
    /*
     * tea

     * milk
     */
    int tea;
}` },
]);

layoutCases('white space behind a comment', [
  { name: 'stays where nothing says how much it is', code: 'class Shop{int /* a */tea;void /* b */sell(int /* c */tea,final /* d */Cup cup){int /* e */milk=(/* f */Cup) cup;for/* g */(Cup c:cups)shop:: /* h */ sell;do/* i */{sell();}while/* k */(a) /* l */;}}', to: `
class Shop {
    int /* a */tea;

    void /* b */sell(int /* c */tea, final /* d */Cup cup) {
        int /* e */milk = (/* f */Cup) cup;
        for/* g */(Cup c : cups) shop:: /* h */ sell;
        do/* i */ {
            sell();
        } while/* k */(a) /* l */;
    }
}` },
  { name: 'is made as without it before these', code: 'class Shop/* a */<T/* b */extends Tea>/* c */extends Milk{void sell(){assert a/* d */: b;c=a/* e */? b/* f */: c;run(d/* g */->d);e/* h */+=1;a=new int[1/* i */ ];a=new Cup/* k */ (2);try/* l */(a;b){}if(a instanceof/* m */Cup c){}for/* n */(;;){}}}', to: `
class Shop/* a */<T/* b */ extends Tea>/* c */ extends Milk {
    void sell() {
        assert a/* d */ : b;
        c = a/* e */ ? b/* f */ : c;
        run(d/* g */ -> d);
        e/* h */ += 1;
        a = new int[1/* i */];
        a = new Cup/* k */(2);
        try/* l */ (a; b) {
        }
        if (a instanceof/* m */ Cup c) {
        }
        for/* n */ (; ; ) {
        }
    }
}` },
  { name: 'a document before an operand', code: `class Shop{void sell(){final/** a */Tea tea=b;if(a instanceof/** b */Tea c){}for/** c */(int i=1;i<2;/** d */i++){}switch(a){case 1/** e */
:sell();}new Till(1)/** f */{};}}`, to: `
class Shop {
    void sell() {
        final/** a */ Tea tea = b;
        if (a instanceof/** b */ Tea c) {
        }
        for/** c */ (int i = 1; i < 2;/** d */i++) {
        }
        switch (a) {
            case 1/** e */:
                sell();
        }
        new Till(1)/** f */
        {
        };
    }
}` },
  { name: 'in packages and imports', code: 'package shop/* a */ .tea/* b */ ;import shop/* c */ .Milk;import shop./* d */*;class Shop{}', to: `
package shop/* a */.tea/* b */ ;

import shop/* c */.Milk;
import shop./* d */*;

class Shop {
}` },
  { name: 'in a module', code: 'module shop{requires transitive/* a */ tea/* b */ ;exports milk to/* c */cup;}', to: `
module shop {
    requires transitive/* a */ tea/* b */ ;
    exports milk to/* c */ cup;
}` },
]);

layoutCases('chosen lines of comments', [
  { name: 'only the lines that are chosen', code: `class Shop {
        /*
   * tea
 «* milk
» * cup
 */
    int tea;
}`, to: `
class Shop {
        /*
   * tea
         * milk
         * cup
 */
    int tea;
}` },
  { name: 'its first line alone', code: `class Shop {
« /»*
   * tea
 * cup
 */
    int tea;
}`, to: `
class Shop {
    /*
   * tea
 * cup
 */
    int tea;
}` },
  { name: 'a document', style: { ENABLE_JAVADOC_FORMATTING: false }, code: `class Shop {
        /**
   * tea
   * m«ilk
   *» cup
   */
    int tea;
}`, to: `
class Shop {
        /**
   * tea
   * milk
         * cup
   */
    int tea;
}` },
  { name: 'with tabs', style: { USE_TAB_CHARACTER: true }, code: `class Shop {
        /*
   * tea
 «* milk
» * cup
 */
    int tea;
}`, to: `
class Shop {
        /*
   * tea
		 * milk
		 * cup
 */
    int tea;
}` },
]);

layoutCases('bodies kept on one line that are too long', [
  { name: 'a method stays, a block in it opens', style: { KEEP_SIMPLE_METHODS_IN_ONE_LINE: true, KEEP_SIMPLE_BLOCKS_IN_ONE_LINE: true, RIGHT_MARGIN: 45 }, code: `class Shop{
void sell(){sellTheTeaOfTheMorning(cup,milk);}
void buy(){
if(isMorning){sellTheTeaOfTheMorning(cup,milk);}
}}`, to: `
class Shop {
    void sell() {sellTheTeaOfTheMorning(cup, milk);}

    void buy() {
        if (isMorning) {
            sellTheTeaOfTheMorning(cup, milk);
        }
    }
}` },
  { name: 'a lambda opens', style: { KEEP_SIMPLE_LAMBDAS_IN_ONE_LINE: true, KEEP_SIMPLE_BLOCKS_IN_ONE_LINE: true, RIGHT_MARGIN: 45 }, code: `class Shop{void sell(){
run(()->{sellTheTeaOfTheMorning(cup,milk);});}}`, to: `
class Shop {
    void sell() {
        run(() -> {
            sellTheTeaOfTheMorning(cup, milk);
        });
    }
}` },
  { name: 'a statement behind a document', style: { RIGHT_MARGIN: 60 }, code: 'class Shop{void sellTheTea(Cup cup,Milk milk){/** All. */ sellTheTea(cup);}}', to: `
class Shop {
    void sellTheTea(Cup cup, Milk milk) {/** All. */
        sellTheTea(cup);
    }
}` },
]);

layoutCases('more places of comments', [
  { name: 'between the modifiers and the type', code: `class Shop{public
/* a */
// b
int tea;
public
// c
int milk;void sell(){final /* d */ // e
Cup cup;}}`, to: `
class Shop {
    public
    /* a */
// b
            int tea;
    public
// c
    int milk;

    void sell() {
        final /* d */ // e
                Cup cup;
    }
}` },
  { name: 'in an array with an element on each line', style: { ARRAY_INITIALIZER_WRAP: 2 }, code: 'class Shop{int[] sizes={/* small */ 1,/* middle */2,3 /* large */};}', to: `
class Shop {
    int[] sizes = {/* small */
            1,
/* middle */
            2,
            3
            /* large */};
}` },
  { name: 'between the exceptions of a catch', style: { MULTI_CATCH_TYPES_WRAP: 2 }, code: 'class Shop{void sell(){try{open();}catch(TeaException /* a */ | MilkException | /* b */ CupException e){}}}', to: `
class Shop {
    void sell() {
        try {
            open();
        } catch (TeaException /* a */ |
                 MilkException | /* b */
                 CupException e) {
        }
    }
}` },
  { name: 'a header with a comment of several lines', style: { METHOD_BRACE_STYLE: 5 }, code: `class Shop{private /*
 * tea
 */ void sell(){open();}/** Buys. */ private /*
 * milk
 */ void buy(){open();}/** Goes. */ private void go(){open();}}`, to: `
class Shop {
    private /*
     * tea
     */ void sell()
    {
        open();
    }

    /**
     * Buys.
     */
    private /*
     * milk
     */ void buy()
    {
        open();
    }

    /**
     * Goes.
     */
    private void go() {
        open();
    }
}` },
  { name: 'a document before the star of an import', style: { ENABLE_JAVADOC_FORMATTING: false }, code: 'import shop./** Tea. */*;class Shop{}', to: `
import shop./** Tea. */*;

class Shop {
}` },
  { name: 'behind the modifiers of a method with a document', code: 'class Shop{/** Tea. */ public /* a */void sell(){}}', to: `
class Shop {
    /**
     * Tea.
     */
    public /* a */void sell() {
    }
}` },
  { name: 'a document before a comma', style: { SPACE_BEFORE_COMMA: true, ENABLE_JAVADOC_FORMATTING: false }, code: 'class Shop{void sell(){pour(tea/** Tea. */,milk);}}', to: `
class Shop {
    void sell() {
        pour(tea/** Tea. */ , milk);
    }
}` },
  { name: 'documents in the first column of a list', style: { ENABLE_JAVADOC_FORMATTING: false }, code: `class Shop{void sell(
/** Tea. */Tea
tea,int milk){run(
/** Runs. */new Till(){void open(){}});run(
/** Closes. */()->{close();});}}`, to: `
class Shop {
    void sell(
/** Tea. */Tea
                    tea, int milk) {
        run(
/** Runs. */new Till() {
                    void open() {
                    }
                });
        run(
/** Closes. */() -> {
                    close();
                });
    }
}` },
  { name: 'breaks behind a document stay without the breaks of the user', style: { ENABLE_JAVADOC_FORMATTING: false, KEEP_LINE_BREAKS: false }, code: `import /** a */
shop.Tea;/** b */
import shop.Milk;class Shop{@Fresh /** c */
public
int tea;void sell(){pour(/** d */
tea,milk /** e */
);int cup=/** f */
1 /** g */
+2;}}`, to: `
import /** a */
        shop.Tea;/** b */
import shop.Milk;

class Shop {
    @Fresh
    /** c */ public int tea;

    void sell() {
        pour(/** d */
                tea, milk /** e */);
        int cup =/** f */
                1 /** g */ + 2;
    }
}` },
  { name: 'a document before a parenthesis and an array', style: { ENABLE_JAVADOC_FORMATTING: false, SPACE_WITHIN_METHOD_CALL_PARENTHESES: true, SPACE_BEFORE_METHOD_CALL_PARENTHESES: true, SPACE_BEFORE_ARRAY_INITIALIZER_LBRACE: true, SPACE_WITHIN_ARRAY_INITIALIZER_BRACES: true }, code: 'class Shop{void sell(){pour /** a */(tea/** b */);int[] sizes=new int[]/** c */{1/** d */};for(;;/** e */){}}}', to: `
class Shop {
    void sell() {
        pour /** a */ ( tea/** b */ );
        int[] sizes = new int[]/** c */ { 1/** d */ };
        for (; ;/** e */) {
        }
    }
}` },
  { name: 'the commas of a method in a document', style: { SPACE_BEFORE_COMMA: true, SPACE_AFTER_COMMA: false }, code: `class Shop{
/**
 * See {@link Till#open(Tea, Milk)}, or not.
 *
 * @see Till#close(Tea, Milk) the end, at last
 */
int tea;}`, to: `
class Shop {
    /**
     * See {@link Till#open(Tea ,Milk)}, or not.
     *
     * @see Till#close(Tea ,Milk) the end, at last
     */
    int tea;
}` },
  { name: 'the blanks before the types of a method in a document', style: { ENABLE_JAVADOC_FORMATTING: false }, code: `class Shop{
/**
 * See {@link Till#open(
 *        Tea)}.
 *
 * @see     shop.till/Till#close(Tea)
 * @see     Till
 */
int tea;}`, to: `
class Shop {
    /**
     * See {@link Till#open(
     *Tea)}.
     *
     * @see shop.till/Till#close(Tea)
     * @see     Till
     */
    int tea;
}` },
  { name: 'comments behind statements with shifted braces', style: { BRACE_STYLE: 3 }, code: `class Shop{void sell(){if(open)
/* a */
pour();while(open)
// b
pour();for(Tea tea:teas)
// c
pour();do
// d
pour();while(open);if(open){}
// e
else pour();}}`, to: `
class Shop {
    void sell() {
        if (open)
        /* a */
            pour();
        while (open)
// b
            pour();
        for (Tea tea : teas)
// c
            pour();
        do
// d
            pour(); while (open);
        if (open)
            {
            }
// e
        else pour();
    }
}` },
  { name: 'documents among wrapped arguments', style: { ENABLE_JAVADOC_FORMATTING: false, CALL_PARAMETERS_WRAP: 2, ALIGN_MULTILINE_PARAMETERS_IN_CALLS: true }, code: 'class Shop{void sell(){pour(/** a */ tea);pour(tea, /** b */ milk);pour(tea, milk /** c */);}}', to: `
class Shop {
    void sell() {
        pour(/** a */
             tea);
        pour(tea,
             /** b */
             milk);
        pour(tea,
             milk
             /** c */);
    }
}` },
  { name: 'a closing parenthesis on the next line behind a comment', style: { ENABLE_JAVADOC_FORMATTING: false, CALL_PARAMETERS_RPAREN_ON_NEXT_LINE: true, METHOD_PARAMETERS_RPAREN_ON_NEXT_LINE: true, FOR_STATEMENT_RPAREN_ON_NEXT_LINE: true, RPAREN_ON_NEW_LINE_IN_ANNOTATION: true, ARRAY_INITIALIZER_RBRACE_ON_NEXT_LINE: true }, code: `class Shop{void sell(int tea,
int milk /** a */){pour(tea,
milk /** b */);pour(/* c */
tea,milk);pour(tea,milk
/* d */);for(int i=0;i<3;
i++ /* e */){}}@Fresh(day=1,
hour=2 /* f */)int[] cups={1,
2 /** g */};}`, to: `
class Shop {
    void sell(int tea,
              int milk /** a */
    ) {
        pour(tea,
                milk /** b */
        );
        pour(/* c */
                tea, milk);
        pour(tea, milk
                /* d */);
        for (int i = 0; i < 3;
             i++ /* e */
        ) {
        }
    }

    @Fresh(day = 1,
            hour = 2 /* f */)
    int[] cups = {1,
            2 /** g */
    };
}` },
  { name: 'a dot without a name behind it', code: `class Shop{void sell(){pour(tea.());if(tea.()){pour();}tea. .pour();tea.
int cup=1;}}`, to: `
class Shop {
    void sell() {
        pour(tea. ());
        if (tea. ()){
            pour();
        }
        tea. .pour();
        tea.
        int cup = 1;
    }
}` },
  { name: 'a declaration without its name', code: 'class Shop{private Tea=milk;void sell(int cup,,int tea){final Tea=pour();int=1;int;List<Tea>=milk;List<Tea>}}', to: `
class Shop {
    private Tea=milk;

    void sell(int cup,, int tea) {
        final Tea=pour();
        int=1;
        int ;
        List<Tea>=milk;
        List<Tea>
    }
}` },
  { name: 'a member that is only begun', code: `class Shop{void sell(){}

public

}class Till{@Fresh }class Door{int tea;private Tea}`, to: `
class Shop {
    void sell() {
    }

    public
}

class Till {
    @Fresh }

class Door {
    int tea;
    private Tea
}` },
  { name: 'a word too much', code: `import shop.Tea Tea;
import shop.Milk;class Shop extends Till Till{int tea;}class Till Till implements Door{void sell()) throws Cold{}}`, to: `
import shop.Tea Tea;
import shop.Milk;

class Shop extends Till Till {
    int tea;
}

class Till Till implements Door {
    void sell())throws

    Cold {
    }
}` },
  { name: 'two dots', code: 'class Shop{void sell(){pour(tea. .cup());till..pour();while(tea.){pour();}}}', to: `
class Shop {
    void sell() {
        pour(tea..cup());
        till..pour();
        while (tea.) {
            pour();
        }
    }
}` },
  { name: 'types and brackets behind a document', style: { ENABLE_JAVADOC_FORMATTING: false, SPACE_BEFORE_TYPE_PARAMETER_LIST: true, SPACE_WITHIN_BRACKETS: true }, code: 'class Shop{List/** a */<Tea>teas=cup.<Tea>pour();Tea[]all={cup.<Tea>pour()};void sell(){this./** b */<Tea>pour(cups[1/** c */],new int[2/** d */]);}}', to: `
class Shop {
    List/** a */ <Tea> teas = cup. <Tea>pour();
    Tea[] all = {cup. <Tea>pour()};

    void sell() {
        this./** b */ <Tea>pour(cups[ 1/** c */ ], new int[ 2/** d */ ]);
    }
}` },
  { name: 'comments among the values of annotations and before nameless classes', style: { ANNOTATION_PARAMETER_WRAP: 2, CALL_PARAMETERS_RPAREN_ON_NEXT_LINE: true }, code: '@Fresh(day=1, /* a */ hour=2)class Shop{void sell(){run(/* b */ new Till(){},()->{});}}', to: `
@Fresh(day = 1,
        /* a */
        hour = 2)
class Shop {
    void sell() {
        run(/* b */ new Till() {
                }, () -> {
                }
        );
    }
}` },
  { name: 'columns of fields behind an annotation of its own line', style: { ALIGN_GROUP_FIELD_DECLARATIONS: true }, code: `class Shop{
@Fresh
long tea;
public int milk;
private boolean open;
@Fresh
int cup;
@Fresh
boolean hot;
}`, to: `
class Shop {
    @Fresh
    long tea;
    public  int     milk;
    private boolean open;
    @Fresh
    int     cup;
    @Fresh
    boolean hot;
}` },
  { name: 'columns of fields on one line', style: { ALIGN_GROUP_FIELD_DECLARATIONS: true }, isUnstable: true, code: `class
Shop{int tea=1;boolean open=true;int cup=2;}class Till{int tea=
1;boolean open;int cup;}class Door{int tea,
cup;boolean open;public int milk;;boolean shut;}`, to: `
class
Shop {
    int tea = 1;
    boolean open = true;
    int     cup  = 2;
}

class Till {
    int tea =
            1;
    boolean open;
    int cup;
}

class Door {
    int tea,
            cup;
    boolean open;
    public int milk;
    ;
    boolean shut;
}` },
  { name: 'a condition that ends with a comment', style: { BRACE_STYLE: 5 }, code: `class Shop{void sell(){if(tea
&&milk /* a */){pour();}else if(tea
/* b */){pour();}}}`, to: `
class Shop {
    void sell() {
        if (tea
                && milk /* a */)
        {
            pour();
        } else if (tea
            /* b */) {
            pour();
        }
    }
}` },
  { name: 'else without a statement before it', code: 'class Shop{void sell(){if(open)else pour();}}', to: `
class Shop {
    void sell() {
        if (open)else pour();
    }
}` },
  { name: 'a document before a shifted brace', style: { METHOD_BRACE_STYLE: 3 }, code: 'class Shop{long /* a */ sell() /** b */{return 1;}long buy() /** c */{return 2;}}', to: `
class Shop {
    long /* a */ sell() /** b */
        {
        return 1;
        }

    long buy() /** c */
    {
    return 2;
    }
}` },
]);

layoutCases('a comment in front of what may stay on one line', [
  { name: 'an initializer', style: { KEEP_SIMPLE_BLOCKS_IN_ONE_LINE: true }, code: `class Shop{int tea;
// a
{open();}int milk;
/** b */
{open();}int cup;
/* c */
{ }int pot;
// d
// e
{open();}}`, to: `
class Shop {
    int tea;

    // a
    {open();}

    int milk;

    /** b */ {open();}

    int cup;

    /* c */ {}

    int pot;

    // d
// e
    {open();}
}` },
  { name: 'an initializer, brace on the next line', style: { KEEP_SIMPLE_BLOCKS_IN_ONE_LINE: true, BRACE_STYLE: 2 }, code: `class Shop{int tea;
// a
{open();}int milk;
/** b */
{open();}int cup;
/** c */
{
open();}}`, to: `
class Shop {
    int tea;

    // a
    {open();}

    int milk;

    /** b */ {open();}

    int cup;

    /** c */
    {
        open();
    }
}` },
  { name: 'a block of a case', style: { KEEP_BLANK_LINES_IN_CODE: 1 }, code: `class Shop{void sell(){switch(tea){case 1-> /* a */   {open();}case 2-> /* b */



{close();}}}}`, to: `
class Shop {
    void sell() {
        switch (tea) {
            case 1 -> /* a */   {
                open();
            }
            case 2 -> /* b */



            {
                close();
            }
        }
    }
}` },
  { name: 'a statement behind its label', code: `class Shop{void sell(){day: /* a */ // b
for(;;){}night: /** c */ /** d */ for(;;){}}}`, to: `
class Shop {
    void sell() {
        day: /* a */
        // b
        for (; ; ) {
        }
        night:
        /** c */
        /** d */
        for (; ; ) {
        }
    }
}` },
  { name: 'an enum with a comment alone', style: { BLANK_LINES_AFTER_CLASS_HEADER: 2 }, code: `enum Shop{ // tea
} enum Till{ /* cup
 pot */ } class Cup{ // tea
}`, to: `
enum Shop { // tea
}

enum Till { /* cup
 pot */
}

class Cup { // tea


}` },
  { name: 'a comma of type parameters', code: `class Shop<Tea /* a */ , Milk extends Cup
/* b */   , Pot>{}`, to: `
class Shop<Tea /* a */ , Milk extends Cup
        /* b */   , Pot> {
}` },
  { name: 'arguments of a constant', style: { ENABLE_JAVADOC_FORMATTING: false, KEEP_LINE_BREAKS: false }, code: `enum Shop{TEA /** a */
(1),MILK /** b */


(2)}`, to: `
enum Shop {
    TEA /** a */(1), MILK /** b */


            (2)
}` },
  { name: 'a new closing brace', style: { USE_TAB_CHARACTER: true, INDENT_SIZE: 2, IF_BRACE_FORCE: 3, WHILE_BRACE_FORCE: 3 }, isUnstable: true, code: `class Shop{void sell(){while(isOpen)open(); // a
if(isOpen)while(isWarm)pour(); // b
}}`, to: `
class Shop {
  void sell() {
	while (isOpen) {
	  open(); // a
	}
	if (isOpen) {
	  while (isWarm) {
		pour(); // b
	  }
    }
  }
}` },
]);

layoutCases('blank lines behind the first comments', [
  { name: 'before a file without a class', style: { KEEP_BLANK_LINES_IN_DECLARATIONS: 1, KEEP_BLANK_LINES_IN_CODE: 2 }, code: `// tea



// milk



int cup;



int pot;`, to: `
// tea


// milk


int cup;

int pot;` },
  { name: 'of a kind each before a file without a class', style: { ENABLE_JAVADOC_FORMATTING: false, KEEP_BLANK_LINES_IN_DECLARATIONS: 0, KEEP_BLANK_LINES_IN_CODE: 2 }, code: `/** tea */



/** milk */



void sell(){}`, to: `
/** tea */


/** milk */
void sell() {
}` },
  { name: 'a block comment behind a line comment', style: { KEEP_BLANK_LINES_IN_DECLARATIONS: 1, KEEP_BLANK_LINES_IN_CODE: 0 }, code: `// tea



/* milk */ int cup;`, to: `
// tea



/* milk */ int cup;` },
  { name: 'a line comment behind a block comment', style: { KEEP_BLANK_LINES_IN_DECLARATIONS: 1, KEEP_BLANK_LINES_IN_CODE: 2 }, code: `/* tea */



// milk
int cup;`, to: `
/* tea */


// milk
int cup;` },
  { name: 'before a module', style: { KEEP_BLANK_LINES_IN_DECLARATIONS: 1, KEEP_BLANK_LINES_IN_CODE: 2 }, code: `// tea



module shop{requires tea;}`, to: `
// tea


module shop {
    requires tea;
}` },
  { name: 'two before a module', style: { ENABLE_JAVADOC_FORMATTING: false, KEEP_BLANK_LINES_IN_DECLARATIONS: 0, KEEP_BLANK_LINES_IN_CODE: 2 }, code: `/** tea */



/** milk */



module shop{requires tea;}`, to: `
/** tea */


/** milk */


module shop {
    requires tea;
}` },
  { name: 'in the first part of a for', code: `class Shop{void sell(){for(int
 /* a */
tea=1
 /* b */
,milk=2;tea<3;tea++){}for(int
/* a */
tea=1;tea<3;tea++){}}}`, to: `
class Shop {
    void sell() {
        for (int
                     /* a */
             tea = 1
                     /* b */, milk = 2; tea < 3; tea++) {
        }
        for (int
                     /* a */
             tea = 1; tea < 3; tea++) {
        }
    }
}` },
]);

layoutCases('code that lacks something', [
  { name: 'a semicolon on the same line', code: 'class Shop{void sell(){open() close();int tea=1 pour();if(isOpen) go() stay();class Cup{}open();}}', to: `
class Shop {
    void sell() {
        open() close();
        int tea = 1 pour();
        if (isOpen) go() stay();
        class Cup {
        }
        open();
    }
}` },
  { name: 'a semicolon at the end of a line', code: `class Shop{void sell(){open()
close();int tea=1
pour();return milk
}}`, to: `
class Shop {
    void sell() {
        open()
        close();
        int tea = 1
        pour();
        return milk
    }
}` },
  { name: 'a semicolon before a comment', code: `class Shop{void sell(){open() /* a */ close();go() // b
stay();}}`, to: `
class Shop {
    void sell() {
        open() /* a */ close();
        go() // b
        stay();
    }
}` },
  { name: 'a semicolon before a block and a case', code: 'class Shop{void sell(){open(){close();}switch(tea){case 1:go() stay();case 2->run() case 3->stop();}}}', to: `
class Shop {
    void sell() {
        open() {
            close();
        }
        switch (tea) {
            case 1:
                go() stay();
                case 2 -> run() case 3 -> stop();
        }
    }
}` },
  { name: 'a semicolon in a block on one line', style: { KEEP_SIMPLE_BLOCKS_IN_ONE_LINE: true }, code: 'class Shop{void sell(){if(isOpen){go() stay();}}}', to: `
class Shop {
    void sell() {
        if (isOpen) {go() stay();}
    }
}` },
  { name: 'a value before a method or a declaration', code: `class Shop{int tea=
void sell(){int milk=
int cup=1;pour(milk,
int size=2;}}`, to: `
class Shop {
    int tea =

    void sell() {
        int milk =
        int cup = 1;
        pour(milk,
        int size = 2;
    }
}` },
]);

layoutCases('methods in a method whose brace lacks', [
  { name: 'with annotations and parameters', code: `class Shop {
  void sell() {
    open();

  @Override
  public Cup pour(Tea tea, Milk milk) {
    close();
  }

  @Hot
  private static void fill(int size, boolean isHot, Tea tea) throws Spill {
  }

  /** a */
  public Cup find(Tea tea, int size, final Milk milk) {
    return null;
  }

  private final Cup cup = new Cup();
}`, to: `
class Shop {
    void sell() {
        open();

        @Override
        public Cup pour (Tea tea, Milk milk){
            close();
        }

        @Hot
        private static void fill ( int size, boolean isHot, Tea tea) throws Spill {
        }

        /** a */
        public Cup find (Tea tea,int size, final Milk milk){
            return null;
        }

        private final Cup cup = new Cup();
    }` },
  { name: 'with parameters on lines of their own', code: `class Shop {
  void sell() {
    open();

  public Cup pour(Tea tea,
      Milk milk) {
  }

  Cup fill(int size,
    Tea tea,
    Map<Tea, Cup> cups) {
  }
}`, to: `
class Shop {
    void sell() {
        open();

        public Cup pour (Tea tea,
                Milk milk){
        }

        Cup fill ( int size,
        Tea tea,
        Map<Tea, Cup> cups){
        }
    }` },
  { name: 'with types of every kind', code: `class Shop {
  void sell() {
    open();

  void pour(Tea[] teas, List<Cup> cups, Milk... milks) {
  }

  void fill(final Tea tea, int[] sizes, Map<Tea, Cup> cups, final Milk... milks) {
  }

  boolean has(Class<?> kind) {
  }

  void set(@Hot Tea tea, @Hot int size) {
  }
}`, to: `
class Shop {
    void sell() {
        open();

        void pour (Tea[]teas, List < Cup > cups, Milk...milks){
        }

        void fill ( final Tea tea, int[] sizes, Map<Tea, Cup > cups,final Milk...milks){
        }

        boolean has (Class < ? > kind) {
        }

        void set (@Hot Tea tea,@Hot int size){
        }
    }` },
  { name: 'constructors', code: `class Shop {
  void sell() {
    open();

  public Shop(Tea tea, int size) {
  }

  Shop(Tea... teas) {
  }

  @Hot Shop(int size) {
  }
}`, to: `
class Shop {
    void sell() {
        open();

  public Shop(Tea tea, int size){
        }

        Shop(Tea...teas){
        }

        @Hot Shop( int size){
        }
    }` },
  { name: 'with type parameters', code: `class Shop {
  void sell() {
    open();

  <T> T pour(T tea) {
  }

  public static <T extends Tea> T fill(T tea) {
  }

  static {
    close();
  }
}`, to: `
class Shop {
    void sell() {
        open();

  <T > T pour(T tea) {
        }

        public static <T extends Tea > T fill(T tea) {
        }

        static {
            close();
        }
    }` },
  { name: 'modifiers on lines of their own', code: `class Shop{void sell(){@Hot
final int size=1;@Hot
public int cup;public
final
int pot;public
static
Tea pour(){}}}`, to: `
class Shop {
    void sell() {
        @Hot final int size = 1;
        @Hot
        public int cup;
        public
        final int pot;
        public
        static
        Tea pour () {
        }
    }
}` },
]);

layoutCases('a document above a module', [
  { name: 'the line stays', style: { ENABLE_JAVADOC_FORMATTING: false, KEEP_LINE_BREAKS: false }, code: `/** a */
module tea { }`, to: `
/** a */
module tea {
}` },
  { name: 'above a lone semicolon', style: { ENABLE_JAVADOC_FORMATTING: false, KEEP_LINE_BREAKS: false }, code: `/** a */
;
class Tea{}`, to: `
/** a */
;

class Tea {
}` },
]);

layoutCases('a comment before the type of a value', [
  { name: 'before the arrow', code: `class Shop{Till till=tea
  // a
->pour(tea);Till door=tea
  /* b */
->pour(tea);}`, to: `
class Shop {
    Till till = tea
            // a
            -> pour(tea);
    Till door = tea
            /* b */
            -> pour(tea);
}` },
  { name: 'the blanks stay', code: `@interface Hot{
/* a */int size();
/* b */  String cup();
/* c */
int tea();
@Fresh /* d */   int milk();}`, to: `
@interface Hot {
    /* a */int size();

    /* b */  String cup();

    /* c */
    int tea();

    @Fresh /* d */   int milk();
}` },
]);

layoutCases('a long comment behind a block on one line', [
  { name: 'behind a statement', style: { KEEP_SIMPLE_BLOCKS_IN_ONE_LINE: true, BRACE_STYLE: 2 }, code: `class Shop{void sell(){if(tea){pour();} /* a
 b */ else{fill();} /* c
 d */ while(tea){pour();} /* e
 * f */ open();try{pour();} /* g
 h */ finally{}}}`, to: `
class Shop {
    void sell() {
        if (tea)
        {pour();} /* a
 b */ else
        {fill();} /* c
 d */
        while (tea)
        {pour();} /* e
         * f */
        open();
        try {pour();} /* g
 h */ finally {}
    }
}` },
  { name: 'behind a method', style: { KEEP_SIMPLE_METHODS_IN_ONE_LINE: true, METHOD_BRACE_STYLE: 2 }, code: `class Shop{void sell(){pour();} /* a
 * b */ void fill(){pour();} /* c
 d */ Shop(){pour();} /* e
 * f */ void open(){pour();}}`, to: `
class Shop {
    void sell()
    {pour();} /* a
     * b */

    void fill() {pour();} /* c
 d */

    Shop()
    {pour();} /* e
     * f */

    void open() {pour();}
}` },
]);

layoutCases('annotations without a wrap', [
  { name: 'final and a constructor go up to them', style: { METHOD_ANNOTATION_WRAP: 0, CLASS_ANNOTATION_WRAP: 0, FIELD_ANNOTATION_WRAP: 0 }, code: `@Hot
final class Shop{@Hot
final int size;@Hot
int cup;@Hot
public int tea;@Hot
Shop(){}@Hot

Shop(int tea){}@Hot
protected Shop(Cup cup){}@Hot
final void sell(){}@Hot
void pour(){}}`, to: `
@Hot final class Shop {
    @Hot final int size;
    @Hot
    int cup;
    @Hot
    public int tea;

    @Hot Shop() {
    }

    @Hot Shop(int tea) {
    }

    @Hot
    protected Shop(Cup cup) {
    }

    @Hot final void sell() {
    }

    @Hot
    void pour() {
    }
}` },
]);

layoutCases('breaks that go, with tabs one column wide', [
  { name: 'a tab stands in their place', style: { USE_TAB_CHARACTER: true, TAB_SIZE: 1 }, isUnstable: true, code: `enum Cup
{TEA}
class Shop{void sell(int tea)
{try{}
finally
{}if (tea) {}}}`, to: `
enum Cup	{TEA}

class Shop {
				void sell(int tea)	{
								try {
								}	finally	{
								}
								if (tea) {
								}
				}
}` },
]);

layoutCases('labels that stand further in', [
  { name: 'with new braces', style: { LABEL_INDENT_SIZE: 2, IF_BRACE_FORCE: 3, FOR_BRACE_FORCE: 3 }, code: 'class Shop{void sell(){open:if(tea)pour();while(cup){close:for(;;)pour();}}}', to: `
class Shop {
    void sell() {
          open:
        if (tea) {
            pour();
        }
        while (cup) {
              close:
            for (; ; ) {
                pour();
            }
        }
    }
}` },
  { name: 'a chosen statement behind one', style: { LABEL_INDENT_SIZE: 2 }, code: `class Shop {
    void sell() {
  open:
«if (tea) pour();»
    }
}`, to: `
class Shop {
    void sell() {
  open:
        if (tea) pour();
    }
}` },
]);

layoutCases('a list without its end above a member', [
  { name: 'an annotated method', code: `class Shop{
public void sell(int tea

@Hot
public List<Tea> pour(List<Cup> cup,
int size){}
}`, to: `
class Shop {
    public void sell(int tea

@Hot
        public List<Tea>pour(List<Cup>cup,
                     int size) {
    }
}` },
  { name: 'behind a type without a name', code: `class Shop{
public void sell(int

@Hot
public List<Tea> pour(List<Cup> cup,
int size){}
}`, to: `
class Shop {
    public void sell(int

                     @Hot
public List<Tea>pour(List<Cup>cup,
                     int size) {
    }
}` },
  { name: 'behind a comma', code: `class Shop{
public void sell(int tea,

@Hot
public void pour(List<Cup> cup){}
}`, to: `
class Shop {
    public void sell(int tea,

                     @Hot
                     public void pour(List<Cup>cup) {
    }
}` },
  { name: 'of a record', code: `class Shop{
record Cup(int tea

@Hot public void pour(List<Cup> cup){}
}`, to: `
class Shop {
    record Cup(int tea

@Hot public void pour(List<Cup>cup) {
    }
}` },
  { name: 'above a field', code: `class Shop{
void sell(int tea

private List<Tea> cups=all();
int size;}`, to: `
class Shop {
    void sell(int tea

private List<Tea>cups=all();

    int size;
}` },
  { name: 'above a class', code: `class Shop{
void sell(int tea

@Hot
class Cup{int size;}}`, to: `
class Shop {
    void sell(int tea

@Hot
        class Cup {
        int size;
    }
}` },
]);

layoutCases('enum constants without their end', [
  { name: 'above a constructor', code: `enum Cup{TEA,MILK

Cup(int size){}
int size;}`, to: `
enum Cup {
    TEA, MILK

    Cup(int size) {
    }

    int size;
    }` },
  { name: 'above a field', code: `enum Cup{TEA

private int size;

int size(){return size;}}`, to: `
enum Cup {
    TEA

    private int size;

    int size() {
        return size;
    }
    }` },
  { name: 'a head that was typed above a method', code: `class Shop{
enum Cup{

@Hot
public static Tea pour(Milk milk){
stir();}

void stir(){}}`, to: `
class Shop {
    enum Cup {

        @Hot
        public static Tea

        pour(Milk milk) {
            stir();
        }

        void stir() {
        }
        }` },
  { name: 'a field with a value', code: 'enum Cup{String name = "tea";int size;}', to: `
enum Cup {
    String name ="tea";
    int size;
    }` },
  { name: 'a field of a generic type', code: 'enum Cup{Map<Tea, Milk> cups = all;int size;}', to: `
enum Cup {
    Map<Tea, Milk>cups =all;
    int size;
    }` },
  { name: 'a value behind a constant', code: 'enum Cup{tea = 1;int size;}', to: `
enum Cup {
    tea =1;
    int size;
}` },
  { name: 'a word before a class', code: 'enum Cup{HOT warm  extends Tea;int size;}', to: `
enum Cup {
    HOT warm  extends Tea;
    int size;
    }` },
  { name: 'a comment close to the brace', style: { KEEP_BLANK_LINES_BEFORE_RBRACE: 1 }, code: `class Tea {// hot


}
class Cup { // cold


}
enum Milk {// warm


}`, to: `
class Tea {// hot

}

class Cup { // cold


}

enum Milk {// warm

}` },
  { name: 'a generic type without a value', code: 'enum Cup{Map<Tea, Milk> cups;int size;}', to: `
enum Cup {
    Map<Tea, Milk>cups;
    int size;
    }` },
  { name: 'two names', code: 'enum Cup{HOT  warm;int size;}', to: `
enum Cup {
    HOT warm;
    int size;
    }` },
  { name: 'a call behind a constant', code: 'enum Cup{tea  .pour;int size;}', to: `
enum Cup {
    tea  .pour;
    int size;
}` },
  { name: 'a private member', code: 'enum Cup{private Tea tea;int size;}', to: `
enum Cup {
    private Tea tea;
    int size;
}` },
  { name: 'a sealed interface', code: 'enum Cup{sealed interface Lid{}int size;}', to: `
enum Cup {
    sealed interface Lid {
    }

    int size;
}` },
  { name: 'no constants at all', code: `enum Cup{
String name;

int size;}`, to: `
enum Cup {
    String name;

    int size;
    }` },
]);

layoutCases('a modifier without its variable', [
  { name: 'above a value that is set', code: `class Shop{void sell(){
final
tea=milk;
pour();}}`, to: `
class Shop {
    void sell() {
        final
        tea=milk;
        pour();
    }
}` },
]);

layoutCases('document comments beside shifted braces', [
  { name: 'before the parts of a statement', style: { ENABLE_JAVADOC_FORMATTING: false, BRACE_STYLE: 4 }, code: `class Shop{void sell(){if
 /** a */
(tea){open();}
 /** a */
else
 /** a */
open();while(tea)
 /** a */
;while(tea)
 /** a */
open();do{open();}
 /** a */
while
 /** a */
(tea);switch(tea
 /** a */
){case 1->
 /** a */
open();}}}`, to: `
class Shop {
    void sell() {
        if
            /** a */
        (tea)
            {
                open();
            }
        /** a */
        else
            /** a */
            open();
        while (tea)
            /** a */
            ;
        while (tea)
            /** a */
            open();
        do
            {
                open();
            }
        /** a */
        while
            /** a */
        (tea);
        switch (tea
            /** a */
        )
            {
                case 1 ->
                    /** a */
                        open();
            }
    }
}` },
  { name: 'before the parts of a statement, the rest shifted too', style: { ENABLE_JAVADOC_FORMATTING: false, BRACE_STYLE: 3 }, code: `class Shop{void sell(){if
 /** a */
(tea){open();}
 /** a */
else
 /** a */
open();synchronized
 /** a */
(tea){open();}switch(tea){case 1->
 // a
open();case 2
 // a
->{open();}}}}`, to: `
class Shop {
    void sell() {
        if
            /** a */
        (tea)
            {
            open();
            }
        /** a */
        else
            /** a */
            open();
        synchronized
            /** a */
        (tea)
            {
            open();
            }
        switch (tea)
            {
            case 1 ->
            // a
                    open();
            case 2
            // a
                    ->
                {
                open();
                }
            }
    }
}` },
  { name: 'in the head of a method', style: { ENABLE_JAVADOC_FORMATTING: false, METHOD_BRACE_STYLE: 4 }, code: `class Shop{void
 /** a */
sell(){}
public
 /** a */
void open(){}}`, to: `
class Shop {
    void
        /** a */
    sell()
        {
        }

    public
        /** a */
    void open()
        {
        }
}` },
]);

layoutCases('comments between constants with a shifted brace', [
  { name: 'on lines of their own', style: { CLASS_BRACE_STYLE: 3 }, code: `enum Shop{TEA
// a
,MILK,
// a
CUP
/* a */
;
// a
int size;}
enum Cup{TEA,MILK
// a
}`, to: `
enum Shop
    {
        TEA
// a
        , MILK,
        // a
        CUP
        /* a */;
    // a
    int size;
    }

enum Cup
    {
        TEA, MILK
// a
    }` },
]);

layoutCases('a comment before the comma of fields apart from each other', [
  { name: 'a line comment and a document', style: { ENABLE_JAVADOC_FORMATTING: false, BLANK_LINES_AROUND_FIELD: 1 }, code: `class Shop{int size
// a
,count;int cup=1 /** a */,pot;}`, to: `
class Shop {
    int size
// a
            , count;

    int cup = 1 /** a */
            , pot;
}` },
]);

layoutCases('what is being typed', [
  { name: 'a line without its end above another statement', code: `class Shop{void sell(){Tea
open();tea.cup
pour();final Tea
open();int
pour();List<Cup>
open();Tea
Cup cup=milk;Tea
cup=milk;Tea
cups[]=milk;Tea
cup++;List<Tea
cup=milk;
List<Tea cup=milk;
return new
open();}}`, to: `
class Shop {
    void sell() {
        Tea
        open();
        tea.cup
        pour();
        final Tea
        open();
        int
        pour();
        List<Cup>
        open();
        Tea
        Cup cup = milk;
        Tea
                cup = milk;
        Tea
                cups[] = milk;
        Tea
        cup++;
        List<Tea
                cup = milk;
        List<Tea cup = milk;
        return new
                open();
    }
}` },
  { name: 'an annotation above a statement', code: `class Shop{void sell(){@Hot
open();@Hot
tea.pour();@Hot
cups++;@Hot
(tea).pour();@Hot
return;}}`, to: `
class Shop {
    void sell() {
        @Hot
                open();
        @Hot
                tea.pour();
        @Hot
                cups++;
        @Hot
                (tea).pour();
        @Hot
        return;
    }
}` },
  { name: 'the head of a loop without its end', code: `class Shop{void sell(){for(int i=0;
i<size;
pour();for(;;
i++;for(;;i++,
pour();open();}}`, to: `
class Shop {
    void sell() {
        for (int i = 0;
             i < size;
             pour() ;
        for (; ;
             i++ ;
        for (; ; i++,
                pour() ;
        open();
    }
}` },
  { name: 'a case outside a switch', code: 'class Shop{void sell(){case 1:open();case 2:{close();}default:pour();if(tea){case 1:open();}}}', to: `
class Shop {
    void sell() {
        case 1:
        open();
        case 2: {
            close();
        }
        default:
        pour();
        if (tea) {
            case 1:
                open();
        }
    }
}` },
  { name: 'a field without its end above a member', code: `class Shop{Tea

@Hot
public Cup pour(){}
Tea tea

@Hot
public Cup fill(){}
int size=

@Hot private Cup cup;
Tea

Cup pot;
Tea

Cup find(){}}`, to: `
class Shop {
    Tea

    @Hot

    public Cup pour() {
    }

    Tea tea

    @Hot
    public Cup fill() {
    }

    int size =

    @Hot
    private Cup cup;
    Tea

    Cup pot;
    Tea

    Cup find() {
    }
}` },
  { name: 'a type without its end above an annotated member', code: `class Shop{List<

@Hot
public Cup pour(){}

class Till extends

@Hot
public Cup fill(){}

Tea;

@Hot
public Cup find(){}}`, to: `
class Shop {
    List<

    @Hot

    public Cup pour() {
    }

    class Till extends

    @Hot
    public Cup fill() {
    }

    Tea;

    @Hot
    public Cup find() {
    }
}` },
  { name: 'what no parameter can be', code: `class Shop{void sell(int tea  =  1,int cup  =  "a"  +  2){}void pour(1  ,  2){}void fill(int tea  =
  3){}void open(int tea  -  size  ){}}record Tea(int cup  =  !true){}`, to: `
class Shop {
    void sell(int tea  =1, int cup  ="a"+2) {
    }

    void pour(1,2) {
    }

    void fill(int tea  =
            3) {
    }

    void open(int tea  -size) {
    }
}

record Tea(int cup  =!true) {
}` },
  { name: 'a comment below a list without its end', style: { ENABLE_JAVADOC_FORMATTING: false }, code: `class Shop{void sell(){pour(tea,()->{open();}

/** a */
public void open(){}}void fill(int tea

// b
void close(){}

void find(int tea
// c
}`, to: `
class Shop {
    void sell() {
        pour(tea, () -> {
                    open();
                }

/** a */
        public void open () {
        }
    }

    void fill(int tea

// b
void close() {
    }

    void find(int tea
// c
}` },
  { name: 'members behind a brace too many', code: `class Shop{int size;}
}
void sell(){}
}
class Till{}
}`, to: `
class Shop {
    int size;
}
}

void sell() {
}
}

class Till {
}
}` },
  { name: 'an annotation without its end above another', code: `class Shop{@Hot("a"
@Fresh
public void sell(){}

@Hot(@Cup
@Fresh
public void pour(){}}`, to: `
class Shop {
    @Hot("a"
    @Fresh
    public void sell() {
    }

    @Hot(@Cup
    @Fresh
    public void pour() {
    }
}` },
  { name: 'a method without its end above a member', code: `class Shop{public void pour(Tea tea

void open(){}

public void fill(int

class Cup{}}`, to: `
class Shop {
    public void pour(Tea tea

void open() {
    }

    public void fill(int

class Cup {
    }
}` },
  { name: 'annotations and type parameters without their member', code: `class Shop{@Hot(

public List<Cup> pour(List<Tea> teas){}

@Hot(size=

public Cup[] find(){}

@

void open(){}

<T>

public void close(){}

<T>

int size;

<T> void

int cup;}`, to: `
class Shop {
    @Hot(

    public List<Cup> pour(List<Tea> teas) {
    }

    @Hot(size =

    public Cup[] find() {
    }

@

    void open() {
    }

<T>

    public void close() {
    }

    <T>

            int size;

<T>void

    int cup;
}` },
  { name: 'a statement in which something lacks keeps the next one on its line', code: 'class Shop{void sell(){pour((tea);open();close();cup=;open();close();cup=tea+;open();close();cup=tea?milk;open();close();cup=tea[1;open();close();new Cup;open();close();pour(tea,);open();close();pour(()->{open(});open();close();if(tea){pour(milk;}open();close();while(tea)pour(milk;open();close();return pour(tea.);open();close();}}', to: `
class Shop {
    void sell() {
        pour((tea); open();
        close();
        cup =; open();
        close();
        cup = tea +; open();
        close();
        cup = tea ? milk; open();
        close();
        cup = tea[1; open();
        close();
        new Cup; open();
        close();
        pour(tea, ); open();
        close();
        pour(() -> {
            open(
        }); open();
        close();
        if (tea) {
            pour(milk;
        } open();
        close();
        while (tea) pour(milk; open();
        close();
        return pour(tea.); open();
        close();
    }
}` },
  { name: 'a statement in which something lacks, in a switch', code: 'class Shop{void sell(){switch(tea){case 1:pour(milk;open();break;default:pour(tea;close();}switch(tea){case 1->pour(milk;case 2->open();default->{pour(tea;close();}}pour((tea);/* a */open();close();pour((tea);{open();}}}', to: `
class Shop {
    void sell() {
        switch (tea) {
            case 1:
                pour(milk; open();
                break;
            default:
                pour(tea; close();
        } switch (tea) {
            case 1 -> pour(milk; case 2 -> open();
            default -> {
                pour(tea; close();
            }
        } pour((tea);/* a */ open();
        close();
        pour((tea); {
            open();
        }
    }
}` },
  { name: 'a word without what it asks for', code: 'class Shop{void sell(){throw;open();assert;open();if(tea)){open();}pour(tea]);open();pour(tea));open();}}', to: `
class Shop {
    void sell() {
        throw ;
        open();
        assert ;
        open();
        if (tea)){
            open();
        }
        pour(tea]);
        open();
        pour(tea));
        open();
    }
}` },
  { name: 'a list without its commas', code: 'class Shop{void sell(){pour("a" "b");pour(tea "b");pour(tea() milk());pour("a" milk 1);pour("a" (tea));open();pour("a" new Tea());open();int[] cups={1 2,"a" "b",tea milk,"a" (tea)};int[][] pots={{1} {2}};}}', to: `
class Shop {
    void sell() {
        pour("a""b"); pour(tea"b"); pour(tea()milk()); pour("a"milk 1); pour("a" (tea));
        open();
        pour("a" new Tea());
        open();
        int[] cups = {1 2, "a""b", tea milk, "a" (tea)}; int[][] pots = {{1}{2}};
    }
}` },
  { name: 'a list in braces without its end', code: `class Shop{void sell(){int[] cups={tea,milk;open();}

public void pour(){open();}
int size;}

static{int[] cups={tea;open();}}}`, to: `
class Shop {
    void sell() {
        int[] cups = {tea, milk; open();}

        public void pour () {
            open();
        }
        int size;
    }

    static {
        int[] cups = {tea; open();}}
}` },
  { name: 'a list in braces without its end in a class', code: `class Shop{int[] cups={1,
2

int size;
}
class Cup{int[] cups={1,2,

@Hot
void pour(){open();}}`, to: `
class Shop {
    int[] cups = {1,
            2

    int size;
}

class Cup {
    int[] cups = {1, 2,

    @Hot
    void pour() {
        open();
    }
}` },
  { name: 'words behind the head of a method', code: `class Shop{void sell() tea{open();}int pour() tea milk{open();}Shop(int size) tea{}void close() tea;void open()
tea{}void fill() throws Spill tea{}}`, to: `
class Shop {
    void sell() tea {
        open();
    }

    int pour() tea milk {
        open();
    }

    Shop(int size) tea {
    }

    void close() tea;

    void open()

    tea {
    }

    void fill() throws Spill tea {
    }
}` },
  { name: 'a condition without its end', code: `class Shop{void sell(){if(
open();if(isOpen
close();while(isOpen
pour();for(Tea tea:teas
pour();if(isOpen){close();}else if(
open();if(tea&&
open();close();}}`, to: `
class Shop {
    void sell() {
        if (
        open();
        if (isOpen
        close();
        while (isOpen
        pour();
        for (Tea tea : teas
        pour();
        if (isOpen) {
            close();
        } else if (
        open();
        if ( tea &&
                open();
        close();
    }
}` },
  { name: 'constants without their end', code: `enum Shop{TEA,MILK
private final int size;
Shop(int size){}
}
enum Cup{TEA,
void pour(){}
}`, to: `
enum Shop {
    TEA, MILK
    private final int size;

    Shop(int size) {
    }
    }

enum Cup {
    TEA,

    void pour() {
    }
    }` },
  { name: 'words that lack their end', code: `class Shop{void sell(){if(tea)
}void pour(){tea.
}void open(){tea.cup(milk,
}void close(){return
}int size}`, to: `
class Shop {
    void sell() {
        if (tea)
    }

    void pour() {
        tea.
    }

    void open() {
        tea.cup(milk,
    }

    void close() {
        return
    }

    int size
}` },
]);

layoutCases('chosen names of a header', [
  { name: 'behind extends', code: `class Shop
extends
«Room{}»`, to: `
class Shop
extends
        Room {
}` },
  { name: 'the second behind implements', code: `class Till{
    class Shop
implements Room,
«House{
}»}`, to: `
class Till{
    class Shop
implements Room,
            House {
    }}` },
  { name: 'behind throws', code: `class Shop{
    void sell()
         throws
«TeaException{}»}`, to: `
class Shop{
    void sell()
         throws
            TeaException {
    }}` },
]);

layoutCases('braces in a chosen range', [
  { name: 'the whole statement inside is chosen: the outer one is laid out with it', style: { IF_BRACE_FORCE: 3, WHILE_BRACE_FORCE: 3 }, code: `class Shop{
void sell(){
if(tea)
«open();»
}
}`, to: `
class Shop{
void sell(){
    if (tea) {
        open();
    }
}
}` },
  { name: 'a part of it is chosen', style: { IF_BRACE_FORCE: 3, WHILE_BRACE_FORCE: 3 }, code: `class Shop{
void sell(){
if(tea)
«open»();
}
}`, to: `
class Shop{
void sell(){
if(tea)
    open();
}
}` },
  { name: 'the range only touches its end', style: { IF_BRACE_FORCE: 3, WHILE_BRACE_FORCE: 3 }, code: `class Shop{
void sell(){
if(tea)
open(«);
close»();
}
}`, to: `
class Shop{
void sell(){
if(tea)
open();
    close();
}
}` },
  { name: 'the head is chosen', style: { IF_BRACE_FORCE: 3, WHILE_BRACE_FORCE: 3 }, code: `class Shop{
void sell(){
«while(tea»)
open();
}
}`, to: `
class Shop{
void sell(){
    while (tea)
open();
}
}` },
  { name: 'the statement behind else', style: { IF_BRACE_FORCE: 3, WHILE_BRACE_FORCE: 3 }, code: `class Shop{
void sell(){
if(tea)open();else
«close();»
}
}`, to: `
class Shop{
void sell(){
    if (tea) open();
    else {
        close();
    }
}
}` },
  { name: 'the statement of an if behind else', style: { IF_BRACE_FORCE: 3, WHILE_BRACE_FORCE: 3 }, code: `class Shop{
void sell(){
if(tea)open();else
if(milk)
«close();»else{
sell();}
}
}`, to: `
class Shop{
void sell(){
if(tea)open();else if (milk) {
    close();
} else {
    sell();
}
}
}` },
]);

layoutCases('new braces and the ends of a chosen range', [
  { name: 'a range that begins inside the first word of the statement', style: { IF_BRACE_FORCE: 3 }, code: `class Shop {
    void sell() {
        if (tea)
            po«ur();
        close()»;
        open();
    }
}
`, to: `
class Shop {
    void sell() {
        if (tea) {
            pour();
        }
        close();
        open();
    }
}
` },
  { name: 'a range that begins behind the first word of the statement', style: { IF_BRACE_FORCE: 3 }, code: `class Shop {
    void sell() {
        if (tea)
            pour«();
        close()»;
        open();
    }
}
`, to: `
class Shop {
    void sell() {
        if (tea)
            pour();
        close();
        open();
    }
}
` },
  { name: 'a range that ends before the last sign of the statement', style: { IF_BRACE_FORCE: 3 }, code: `class Shop {
    void sell() {
        «if (tea)
            pour()»;
        close();
    }
}
`, to: `
class Shop {
    void sell() {
        if (tea) {
            pour();
        }
        close();
    }
}
` },
  { name: 'a comment that the range ends in, below new braces', style: { IF_BRACE_FORCE: 3 }, code: `class Shop {
  «void sell() {
    if (tea)
      pour();
  }

  /**
   * one
   *» two
   * three
   */
  int size;
}
`, to: `
class Shop {
    void sell() {
        if (tea) {
            pour();
        }
    }

    /**
     * one
     * two
   * three
   */
  int size;
}
` },
  { name: 'a comment that the range ends in, without new braces', style: { IF_BRACE_FORCE: 3 }, code: `class Shop {
  «void sell() {
    if (tea) {
      pour();
    }
  }

  /**
   * one
   *» two
   * three
   */
  int size;
}
`, to: `
class Shop {
    void sell() {
        if (tea) {
            pour();
        }
    }

    /**
     * one
     * two
   * three
   */
  int size;
}
` },
]);
